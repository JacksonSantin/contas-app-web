// API do Minhas Contas: autenticação (e-mail + senha) e sincronização por snapshot.
// Roda em Cloudflare Workers com D1. Sem cookies: usa token Bearer (web e Android).

import { mesclarEstadoSync } from '../../site/js/sync-merge.js';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type',
  'Access-Control-Max-Age': '86400'
};

const SESSION_SECS = 180 * 24 * 60 * 60;
const PBKDF2_ITERACOES = 100000;
const LIMITE_BYTES = 4 * 1024 * 1024;
const TIPOS = new Set(['UNICA', 'PARCELADA', 'RECORRENTE']);

function responder(dados, status = 200) {
  return new Response(JSON.stringify(dados), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...CORS }
  });
}

function erro(mensagem, status = 400) {
  return responder({ error: mensagem }, status);
}

function bytesParaB64(bytes) {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

function b64ParaBytes(b64) {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

function bytesParaHex(bytes) {
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function iguaisTempoConstante(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function hashSenha(senha, saltB64) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(senha), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: b64ParaBytes(saltB64), iterations: PBKDF2_ITERACOES },
    key,
    256
  );
  return bytesParaB64(new Uint8Array(bits));
}

async function hashToken(token) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return bytesParaHex(new Uint8Array(digest));
}

function tokenAleatorio() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return bytesParaB64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function hojeIso() {
  return new Date().toISOString().slice(0, 10);
}

function estadoVazio() {
  return { app: 'MinhasContas', versao: 1, geradoEm: hojeIso(), contas: [], parcelas: [] };
}

function normalizarEmail(valor) {
  return String(valor ?? '').trim().toLowerCase();
}

function emailValido(email) {
  return email.length >= 5 && email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function textoEstadoValido(state) {
  if (!state || typeof state !== 'object' || Array.isArray(state)) return 'Estado inválido.';
  const { contas, parcelas } = state;
  if (!Array.isArray(contas) || !Array.isArray(parcelas)) return 'Estado inválido: contas/parcelas.';
  if (contas.length > 2000 || parcelas.length > 100000) return 'Estado muito grande.';
  const contasIds = new Set();
  for (const c of contas) {
    if (!c || typeof c !== 'object' || Array.isArray(c)) return 'Conta inválida na sincronização.';
    const id = Number(c.id);
    if (!Number.isSafeInteger(id) || id <= 0 || contasIds.has(id)) return 'ID de conta inválido.';
    if (typeof c.nome !== 'string' || typeof c.categoria !== 'string' || !TIPOS.has(String(c.tipo))) {
      return 'Dados de conta inválidos.';
    }
    for (const campo of ['valorParcela', 'dataInicio']) {
      if (!Number.isFinite(Number(c[campo]))) return `Campo inválido na conta: ${campo}.`;
    }
    if (!Number.isSafeInteger(Number(c.numeroParcelas)) || Number(c.numeroParcelas) < 1) return 'numeroParcelas inválido.';
    if (!Number.isSafeInteger(Number(c.diaVencimento)) || Number(c.diaVencimento) < 1 || Number(c.diaVencimento) > 31) {
      return 'diaVencimento inválido.';
    }
    if (!Number.isFinite(Number(c.lembreteDiasAntes)) || Number(c.lembreteDiasAntes) < 0) return 'lembreteDiasAntes inválido.';
    if (!Number.isFinite(Number(c.cor))) return 'cor inválida.';
    if (typeof c.ativa !== 'boolean') return 'ativa inválido.';
    if (c.observacao !== undefined && typeof c.observacao !== 'string') return 'observacao inválida.';
    contasIds.add(id);
  }
  const parcelasIds = new Set();
  for (const p of parcelas) {
    if (!p || typeof p !== 'object' || Array.isArray(p)) return 'Parcela inválida na sincronização.';
    const id = Number(p.id);
    const contaId = Number(p.contaId);
    if (!Number.isSafeInteger(id) || id <= 0 || parcelasIds.has(id)) return 'ID de parcela inválido.';
    if (!Number.isSafeInteger(contaId) || !contasIds.has(contaId)) return 'Parcela sem conta válida.';
    if (!Number.isSafeInteger(Number(p.numero)) || Number(p.numero) < 1) return 'numero inválido.';
    if (!Number.isFinite(Number(p.vencimento))) return 'vencimento inválido.';
    if (!Number.isFinite(Number(p.valor))) return 'valor inválido.';
    if (typeof p.pago !== 'boolean') return 'pago inválido.';
    if (p.dataPagamento !== null && p.dataPagamento !== undefined && !Number.isFinite(Number(p.dataPagamento))) {
      return 'dataPagamento inválida.';
    }
    if (p.valorPago !== null && p.valorPago !== undefined && !Number.isFinite(Number(p.valorPago))) {
      return 'valorPago inválido.';
    }
    parcelasIds.add(id);
  }
  return null;
}

async function autenticar(request, env) {
  const cabecalho = request.headers.get('Authorization') || '';
  const m = cabecalho.match(/^Bearer\s+(.+)$/i);
  if (!m) return null;
  const token = m[1].trim();
  if (token.length < 20 || token.length > 200) return null;
  const tokenHash = await hashToken(token);
  const agora = Math.floor(Date.now() / 1000);
  const sessao = await env.DB.prepare(
    'SELECT u.id AS user_id, u.email FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expira_em > ?'
  ).bind(tokenHash, agora).first();
  if (!sessao) return null;
  return { userId: sessao.user_id, email: sessao.email, tokenHash };
}

async function criarSessao(env, userId) {
  const token = tokenAleatorio();
  const tokenHash = await hashToken(token);
  const agora = Math.floor(Date.now() / 1000);
  await env.DB.prepare('DELETE FROM sessions WHERE user_id = ? AND expira_em <= ?').bind(userId, agora).run();
  await env.DB.prepare('DELETE FROM sessions WHERE expira_em <= ?').bind(agora).run();
  await env.DB.prepare(
    'INSERT INTO sessions (token_hash, user_id, criado_em, expira_em) VALUES (?, ?, ?, ?)'
  ).bind(tokenHash, userId, new Date().toISOString(), agora + SESSION_SECS).run();
  return token;
}

async function lerJson(request) {
  const tamanho = Number(request.headers.get('Content-Length') || 0);
  if (tamanho > LIMITE_BYTES) throw new ErroHttp('Dados muito grandes.', 413);
  const texto = await request.text();
  if (texto.length > LIMITE_BYTES) throw new ErroHttp('Dados muito grandes.', 413);
  try {
    return JSON.parse(texto || '{}');
  } catch {
    throw new ErroHttp('JSON inválido.', 400);
  }
}

class ErroHttp extends Error {
  constructor(mensagem, status = 400) {
    super(mensagem);
    this.status = status;
  }
}

async function tratarRegistro(request, env) {
  const body = await lerJson(request);
  const email = normalizarEmail(body.email);
  const senha = String(body.senha ?? '');
  if (!emailValido(email)) throw new ErroHttp('Informe um e-mail válido.', 400);
  if (senha.length < 8 || senha.length > 200) throw new ErroHttp('A senha precisa ter pelo menos 8 caracteres.', 400);

  let estadoInicial = estadoVazio();
  if (body.state !== undefined && body.state !== null) {
    const problema = textoEstadoValido(body.state);
    if (problema) throw new ErroHttp(problema, 400);
    estadoInicial = body.state;
  }

  const existente = await env.DB.prepare('SELECT id FROM users WHERE email = ?').bind(email).first();
  if (existente) throw new ErroHttp('E-mail já cadastrado.', 409);

  const salt = bytesParaB64(crypto.getRandomValues(new Uint8Array(16)));
  const hash = await hashSenha(senha, salt);
  let userId;
  try {
    const info = await env.DB.prepare(
      'INSERT INTO users (email, senha_hash, senha_salt, criado_em) VALUES (?, ?, ?, ?)'
    ).bind(email, hash, salt, new Date().toISOString()).run();
    userId = info.meta.last_row_id;
  } catch (e) {
    if (String(e.message || e).includes('UNIQUE')) throw new ErroHttp('E-mail já cadastrado.', 409);
    throw e;
  }
  const agoraIso = new Date().toISOString();
  await env.DB.prepare(
    'INSERT INTO sync_state (user_id, revision, state_json, updated_at) VALUES (?, ?, ?, ?)'
  ).bind(userId, 0, JSON.stringify(estadoInicial), agoraIso).run();
  const token = await criarSessao(env, userId);
  return responder({ token, user: { email }, revision: 0, state: estadoInicial }, 201);
}

async function tratarLogin(request, env) {
  const body = await lerJson(request);
  const email = normalizarEmail(body.email);
  const senha = String(body.senha ?? '');
  if (!email || !senha) throw new ErroHttp('Informe e-mail e senha.', 400);
  const usuario = await env.DB.prepare('SELECT id, email, senha_hash, senha_salt FROM users WHERE email = ?').bind(email).first();
  const hash = usuario ? await hashSenha(senha, usuario.senha_salt) : await hashSenha(senha, 'AAAAAAAAAAAAAAAAAAAAAA==');
  if (!usuario || !iguaisTempoConstante(hash, usuario.senha_hash)) {
    throw new ErroHttp('E-mail ou senha inválidos.', 401);
  }
  const token = await criarSessao(env, usuario.id);
  return responder({ token, user: { email: usuario.email } });
}

async function tratarGetSync(auth, env) {
  const linha = await env.DB.prepare(
    'SELECT revision, state_json, updated_at FROM sync_state WHERE user_id = ?'
  ).bind(auth.userId).first();
  if (!linha) {
    const estado = estadoVazio();
    return responder({ revision: 0, state: estado, updatedAt: new Date().toISOString() });
  }
  return responder({
    revision: linha.revision,
    state: JSON.parse(linha.state_json),
    updatedAt: linha.updated_at
  });
}

async function tratarPutSync(request, auth, env) {
  const body = await lerJson(request);
  const revisao = Number(body.revision);
  if (!Number.isSafeInteger(revisao) || revisao < 0) throw new ErroHttp('Revisão inválida.', 400);
  const problema = textoEstadoValido(body.state);
  if (problema) throw new ErroHttp(problema, 400);

  const atual = await env.DB.prepare(
    'SELECT revision, state_json, updated_at FROM sync_state WHERE user_id = ?'
  ).bind(auth.userId).first();
  if (!atual) {
    const agora = new Date().toISOString();
    await env.DB.prepare(
      'INSERT INTO sync_state (user_id, revision, state_json, updated_at) VALUES (?, ?, ?, ?)'
    ).bind(auth.userId, 1, JSON.stringify(body.state), agora).run();
    return responder({ revision: 1, state: body.state, updatedAt: agora });
  }
  if (atual.revision !== revisao) {
    return responder({
      error: 'Conflito de sincronização.',
      revision: atual.revision,
      state: JSON.parse(atual.state_json),
      updatedAt: atual.updated_at
    }, 409);
  }
  const agora = new Date().toISOString();
  const novoStateJson = JSON.stringify(body.state);
  const info = await env.DB.prepare(
    'UPDATE sync_state SET revision = ?, state_json = ?, updated_at = ? WHERE user_id = ? AND revision = ?'
  ).bind(revisao + 1, novoStateJson, agora, auth.userId, revisao).run();
  if (!info.meta.changes) {
    const agoraLinha = await env.DB.prepare(
      'SELECT revision, state_json, updated_at FROM sync_state WHERE user_id = ?'
    ).bind(auth.userId).first();
    return responder({
      error: 'Conflito de sincronização.',
      revision: agoraLinha.revision,
      state: JSON.parse(agoraLinha.state_json),
      updatedAt: agoraLinha.updated_at
    }, 409);
  }
  return responder({ revision: revisao + 1, state: body.state, updatedAt: agora });
}

async function tratarMergeSync(request, auth, env) {
  const body = await lerJson(request);
  const problema = textoEstadoValido(body.state);
  if (problema) throw new ErroHttp(problema, 400);
  if (body.base !== undefined && body.base !== null) {
    const problemaBase = textoEstadoValido(body.base);
    if (problemaBase) throw new ErroHttp(`Base inválida na sincronização: ${problemaBase}`, 400);
  }

  for (let tentativa = 0; tentativa < 5; tentativa++) {
    const atual = await env.DB.prepare(
      'SELECT revision, state_json, updated_at FROM sync_state WHERE user_id = ?'
    ).bind(auth.userId).first();
    const estadoServidor = atual ? JSON.parse(atual.state_json) : estadoVazio();
    const revisao = atual ? atual.revision : 0;
    const mesclado = mesclarEstadoSync(estadoServidor, body.state, body.base ?? null);
    const mescladoJson = JSON.stringify(mesclado);
    const agora = new Date().toISOString();

    if (atual && mescladoJson === atual.state_json) {
      return responder({ revision: revisao, state: mesclado, updatedAt: atual.updated_at });
    }
    if (!atual) {
      try {
        await env.DB.prepare(
          'INSERT INTO sync_state (user_id, revision, state_json, updated_at) VALUES (?, ?, ?, ?)'
        ).bind(auth.userId, 1, mescladoJson, agora).run();
        return responder({ revision: 1, state: mesclado, updatedAt: agora });
      } catch (e) {
        if (/UNIQUE|PRIMARY/i.test(String(e.message || e))) continue;
        throw e;
      }
    }
    const info = await env.DB.prepare(
      'UPDATE sync_state SET revision = ?, state_json = ?, updated_at = ? WHERE user_id = ? AND revision = ?'
    ).bind(revisao + 1, mescladoJson, agora, auth.userId, revisao).run();
    if (info.meta.changes) {
      return responder({ revision: revisao + 1, state: mesclado, updatedAt: agora });
    }
  }
  throw new ErroHttp('Não foi possível sincronizar agora. Tente novamente.', 409);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS });
    }
    const caminho = url.pathname.replace(/\/+$/, '') || '/';
    try {
      if (caminho === '/api' || caminho === '/api/health') {
        return responder({ ok: true, app: 'MinhasContas', servico: 'sync', versao: 1 });
      }
      if (request.method === 'POST' && caminho === '/api/auth/register') return await tratarRegistro(request, env);
      if (request.method === 'POST' && caminho === '/api/auth/login') return await tratarLogin(request, env);
      if (caminho.startsWith('/api/auth/') || caminho === '/api/sync' || caminho === '/api/sync/merge') {
        const auth = await autenticar(request, env);
        if (!auth) return erro('Não autenticado ou sessão expirada.', 401);
        if (request.method === 'GET' && caminho === '/api/auth/me') {
          return responder({ user: { email: auth.email } });
        }
        if (request.method === 'POST' && caminho === '/api/auth/logout') {
          await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(auth.tokenHash).run();
          return responder({ ok: true });
        }
        if (request.method === 'GET' && caminho === '/api/sync') return await tratarGetSync(auth, env);
        if (request.method === 'PUT' && caminho === '/api/sync') return await tratarPutSync(request, auth, env);
        if (request.method === 'POST' && caminho === '/api/sync/merge') return await tratarMergeSync(request, auth, env);
      }
      return erro('Rota não encontrada.', 404);
    } catch (e) {
      if (e instanceof ErroHttp) return erro(e.message, e.status);
      console.error('Erro na API:', e && e.stack ? e.stack : e);
      return erro('Erro interno do servidor.', 500);
    }
  }
};
