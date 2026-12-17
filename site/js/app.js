// Minhas Contas — versão web (PWA). Dados 100% locais no navegador.

import * as core from './core.js';
import { icon, iconeCategoria } from './icons.js';
import { anelProgresso, graficoBarras, graficoRosca } from './charts.js';

const APK_URL = 'https://github.com/JacksonSantin/contas-app-web/releases/latest/download/ContasApp-release.apk';
const API_URL = 'https://contas.jackson-santin.dev.br/api';
const STORAGE_KEY = 'minhas-contas-web-v1';
const AUTH_KEY = 'minhas-contas-web-auth-v1';
const SYNC_META_KEY = 'minhas-contas-web-sync-v1';
const APP_VERSION = '1.1.1';
const APK_VERSION = '1.2.1';

const TABS = [
  { rota: 'home', href: '#/home', titulo: 'Início', icone: 'home' },
  { rota: 'contas', href: '#/contas', titulo: 'Contas', icone: 'receipt' },
  { rota: 'graficos', href: '#/graficos', titulo: 'Gráficos', icone: 'pie' },
  { rota: 'ajustes', href: '#/ajustes', titulo: 'Ajustes', icone: 'settings' }
];

const DESC_TIPO = {
  UNICA: 'Pagamento único, só uma vez.',
  PARCELADA: 'Compra parcelada com número fixo de parcelas.',
  RECORRENTE: 'Repete todo mês (aluguel, luz, assinaturas...).'
};

// ---------- Estado ----------

function carregarEstado() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return core.estadoInicial();
    return core.normalizarEstado(JSON.parse(raw));
  } catch {
    return core.estadoInicial();
  }
}

function snapshotDados(origem) {
  const contas = (origem.contas || []).map((c) => ({
    id: c.id, nome: c.nome, categoria: c.categoria, tipo: c.tipo,
    valorParcela: c.valorParcela, numeroParcelas: c.numeroParcelas,
    diaVencimento: c.diaVencimento, dataInicio: c.dataInicio,
    lembreteDiasAntes: c.lembreteDiasAntes, observacao: c.observacao,
    cor: c.cor, ativa: c.ativa
  })).sort((a, b) => a.id - b.id);
  const parcelas = (origem.parcelas || []).map((p) => ({
    id: p.id, contaId: p.contaId, numero: p.numero, vencimento: p.vencimento,
    valor: p.valor, pago: p.pago, dataPagamento: p.dataPagamento ?? null,
    valorPago: p.valorPago ?? null
  })).sort((a, b) => a.id - b.id);
  return { contas, parcelas };
}

function serializarDados(origem) {
  return JSON.stringify(snapshotDados(origem));
}

function estadosIguais(a, b) {
  return serializarDados(a) === serializarDados(b);
}

function snapshotLocal() {
  return JSON.parse(core.exportarBackup(state));
}

function carregarJsonStorage(chave) {
  try {
    const raw = localStorage.getItem(chave);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

let state = carregarEstado();
let auth = (() => {
  const a = carregarJsonStorage(AUTH_KEY);
  return a && typeof a.token === 'string' && typeof a.email === 'string' ? { token: a.token, email: a.email } : null;
})();
let syncMeta = (() => {
  const m = carregarJsonStorage(SYNC_META_KEY);
  if (!m || typeof m.email !== 'string' || !Number.isSafeInteger(Number(m.revision)) || !m.base || typeof m.base !== 'object') return null;
  return { email: m.email, revision: Number(m.revision), base: m.base };
})();
let ultimoDadosJson = serializarDados(state);
let localVersion = 0;
let syncEmAndamento = false;
let syncPendente = false;
let syncDebounceTimer = null;
let syncUltimoErro = '';
let syncFormModo = 'entrar';
let syncFormOcupado = false;

const ui = { mes: core.anoMesAtual() };
let rotaChaveAtual = null;
let rotaChaveAnterior = null;
let formState = null;
let deferredPrompt = null;
let snackbarTimer = null;
let verificandoLembretes = false;

// ---------- Utilidades de UI ----------

function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function snackbar(msg) {
  const el = document.getElementById('snackbar');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(snackbarTimer);
  snackbarTimer = setTimeout(() => el.classList.remove('show'), 3800);
}

function abrirModal({ titulo, texto, confirmarTexto, risco = false, onConfirmar }) {
  const root = document.getElementById('modal-root');
  root.innerHTML = `<div class="modal-backdrop">
    <div class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-titulo">
      <h2 id="modal-titulo">${esc(titulo)}</h2>
      <p>${esc(texto)}</p>
      <div class="modal-actions">
        <button type="button" class="btn text" data-cancelar>Cancelar</button>
        <button type="button" class="btn text${risco ? ' danger' : ''}" data-confirmar>${esc(confirmarTexto)}</button>
      </div>
    </div>
  </div>`;
  const backdrop = root.querySelector('.modal-backdrop');
  backdrop.addEventListener('click', (e) => { if (e.target === backdrop) fecharModal(); });
  root.querySelector('[data-cancelar]').addEventListener('click', fecharModal);
  root.querySelector('[data-confirmar]').addEventListener('click', () => { fecharModal(); onConfirmar(); });
}

function fecharModal() {
  const root = document.getElementById('modal-root');
  if (root) root.innerHTML = '';
}

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') fecharModal();
});

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredPrompt = e;
});

window.addEventListener('appinstalled', () => {
  deferredPrompt = null;
  snackbar('App instalado na web');
  render();
});

function salvarEstado(opcoes = {}) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    /* sem armazenamento disponível (modo privado etc.) */
  }
  const dadosJson = serializarDados(state);
  const mudouDados = dadosJson !== ultimoDadosJson;
  ultimoDadosJson = dadosJson;
  if (mudouDados && !opcoes.remoto) {
    localVersion += 1;
    agendarSync();
  }
}

// ---------- Conta e sincronização (API em contas.jackson-santin.dev.br/api) ----------

function salvarAuth() {
  try {
    if (auth) localStorage.setItem(AUTH_KEY, JSON.stringify(auth));
    else localStorage.removeItem(AUTH_KEY);
  } catch { /* armazenamento indisponível */ }
}

function salvarSyncMeta(meta) {
  syncMeta = { email: meta.email, revision: meta.revision, base: meta.base };
  try {
    localStorage.setItem(SYNC_META_KEY, JSON.stringify(syncMeta));
  } catch {
    /* se não couber, a próxima sincronização faz uma mesclagem segura */
  }
}

async function apiFetch(caminho, { method = 'GET', token = auth?.token, body } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  let resp;
  try {
    resp = await fetch(`${API_URL}${caminho}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      cache: 'no-store'
    });
  } catch {
    return { ok: false, status: 0, dados: null, erro: 'Sem conexão com a internet.' };
  }
  let dados = null;
  try { dados = await resp.json(); } catch { /* resposta sem JSON */ }
  return {
    ok: resp.ok,
    status: resp.status,
    dados,
    erro: (dados && dados.error) || `Erro ${resp.status}`
  };
}

function statusSyncInfo() {
  if (!auth || !auth.token) return { texto: 'Sincronização desligada', estado: 'off' };
  if (syncEmAndamento) return { texto: 'Sincronizando…', estado: 'syncing' };
  if (syncUltimoErro) return { texto: syncUltimoErro, estado: 'erro' };
  if (syncMeta && syncMeta.email === auth.email) {
    if (!estadosIguais(snapshotLocal(), syncMeta.base)) {
      return { texto: 'Alterações aguardando sincronização', estado: 'syncing' };
    }
    return { texto: `Sincronizado • revisão ${syncMeta.revision}`, estado: 'ok' };
  }
  return { texto: 'Conectado • aguardando sincronização', estado: 'off' };
}

function atualizarUiSync() {
  const info = statusSyncInfo();
  document.querySelectorAll('[data-sync-status]').forEach((el) => {
    el.textContent = info.texto;
    el.dataset.estado = info.estado;
  });
  document.querySelectorAll('[data-sync-agora]').forEach((btn) => {
    btn.disabled = syncEmAndamento;
  });
}

function agendarSync(atraso = 600) {
  if (!auth || !auth.token) return;
  clearTimeout(syncDebounceTimer);
  syncDebounceTimer = setTimeout(() => { sincronizar(); }, atraso);
}

function aplicarEstadoRemoto(estadoRemoto) {
  try {
    core.importarBackupJson(state, JSON.stringify(estadoRemoto));
  } catch {
    return false;
  }
  ultimoDadosJson = serializarDados(state);
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch { /* sem armazenamento */ }
  render();
  return true;
}

function tratarSessaoExpirada(tokenUsado) {
  if (auth && auth.token === tokenUsado) {
    auth = null;
    syncFormModo = 'entrar';
    salvarAuth();
    snackbar('Sessão expirada. Entre novamente para sincronizar.');
    if (parseRota().nome === 'ajustes') render();
  }
  return 'Sessão expirada. Entre novamente.';
}

async function sincronizar() {
  if (!auth || !auth.token) return false;
  if (syncEmAndamento) { syncPendente = true; return false; }
  syncEmAndamento = true;
  syncUltimoErro = '';
  const tokenUsado = auth.token;
  const emailUsado = auth.email;
  const versao = localVersion;
  atualizarUiSync();
  let sucesso = false;
  try {
    const got = await apiFetch('/sync', { token: tokenUsado });
    if (!got.ok) {
      syncUltimoErro = got.status === 401 ? tratarSessaoExpirada(tokenUsado) : got.erro;
    } else if (localVersion !== versao) {
      syncPendente = true;
      sucesso = true;
    } else {
      const serverRev = got.dados.revision;
      const serverState = got.dados.state;
      const meta = syncMeta && syncMeta.email === emailUsado && Number.isSafeInteger(syncMeta.revision) && syncMeta.base
        ? syncMeta
        : null;
      const localSnap = snapshotLocal();
      const localVazio = state.contas.length === 0 && state.parcelas.length === 0;
      const localIgualBase = !!meta && estadosIguais(localSnap, meta.base);

      if (localVazio && (!meta || localIgualBase)) {
        // Navegador novo (ou vazio): adota o estado da nuvem.
        if (!estadosIguais(localSnap, serverState)) aplicarEstadoRemoto(serverState);
        salvarSyncMeta({ email: emailUsado, revision: serverRev, base: snapshotLocal() });
        sucesso = true;
      } else if (meta && localIgualBase) {
        // Nada mudou localmente: se a nuvem mudou, baixa.
        if (serverRev !== meta.revision || !estadosIguais(meta.base, serverState)) {
          if (!estadosIguais(localSnap, serverState)) aplicarEstadoRemoto(serverState);
          salvarSyncMeta({ email: emailUsado, revision: serverRev, base: snapshotLocal() });
        }
        sucesso = true;
      } else {
        let resolvido = false;
        if (meta && meta.revision === serverRev) {
          const put = await apiFetch('/sync', {
            method: 'PUT',
            token: tokenUsado,
            body: { revision: serverRev, state: localSnap }
          });
          if (put.ok) {
            resolvido = true;
            if (localVersion !== versao) {
              syncPendente = true;
            } else {
              if (!estadosIguais(localSnap, put.dados.state)) aplicarEstadoRemoto(put.dados.state);
              salvarSyncMeta({ email: emailUsado, revision: put.dados.revision, base: snapshotLocal() });
            }
            sucesso = true;
          } else if (put.status === 401) {
            syncUltimoErro = tratarSessaoExpirada(tokenUsado);
          } else if (put.status !== 409) {
            syncUltimoErro = put.erro || 'Não foi possível sincronizar.';
          }
        }
        if (!resolvido && !syncUltimoErro && auth && auth.token === tokenUsado) {
          // Primeira vinculação, alterações antigas ou conflito: o servidor mescla.
          const merge = await apiFetch('/sync/merge', {
            method: 'POST',
            token: tokenUsado,
            body: { state: localSnap, base: meta ? meta.base : null }
          });
          if (!merge.ok) {
            syncUltimoErro = merge.status === 401 ? tratarSessaoExpirada(tokenUsado) : (merge.erro || 'Não foi possível sincronizar.');
          } else if (localVersion !== versao) {
            syncPendente = true;
            sucesso = true;
          } else {
            aplicarEstadoRemoto(merge.dados.state);
            salvarSyncMeta({ email: emailUsado, revision: merge.dados.revision, base: snapshotLocal() });
            sucesso = true;
          }
        }
      }
    }
  } catch {
    syncUltimoErro = 'Falha ao sincronizar. Tente novamente.';
  } finally {
    syncEmAndamento = false;
    atualizarUiSync();
    if (syncPendente) {
      syncPendente = false;
      agendarSync(300);
    }
  }
  return sucesso;
}

async function autenticar(modo, email, senha) {
  const snap = snapshotLocal();
  const res = modo === 'criar'
    ? await apiFetch('/auth/register', { method: 'POST', body: { email, senha, state: snap } })
    : await apiFetch('/auth/login', { method: 'POST', body: { email, senha } });
  if (!res.ok) return { ok: false, erro: res.erro || 'Não foi possível entrar.' };

  auth = { token: res.dados.token, email: res.dados.user.email };
  salvarAuth();
  syncUltimoErro = '';

  if (modo === 'criar') {
    if (res.dados.state && typeof res.dados.state === 'object' && !estadosIguais(snap, res.dados.state)) {
      aplicarEstadoRemoto(res.dados.state);
    }
    salvarSyncMeta({ email: auth.email, revision: Number(res.dados.revision) || 0, base: snapshotLocal() });
    snackbar('Conta criada e sincronização ativada');
    render();
    return { ok: true };
  }

  const ok = await sincronizar();
  snackbar(ok
    ? 'Login realizado • dados sincronizados'
    : `Login realizado, mas não sincronizou agora: ${syncUltimoErro || 'tente novamente'}`);
  render();
  return { ok: true };
}

function sairDaConta() {
  const token = auth?.token;
  auth = null;
  syncFormModo = 'entrar';
  salvarAuth();
  syncUltimoErro = '';
  if (token) apiFetch('/auth/logout', { method: 'POST', token }).catch(() => {});
  snackbar('Você saiu da conta. Os dados continuam neste aparelho.');
  render();
}

function aplicarTema() {
  const tema = state.prefs.tema;
  if (tema === 'claro') document.documentElement.setAttribute('data-theme', 'claro');
  else if (tema === 'escuro') document.documentElement.setAttribute('data-theme', 'escuro');
  else document.documentElement.removeAttribute('data-theme');
}

function mutar(fn) {
  fn();
  salvarEstado();
  render();
}

function voltarPara(fallback) {
  if (rotaChaveAnterior && rotaChaveAnterior !== rotaChaveAtual) history.back();
  else location.hash = fallback;
}

// ---------- Roteador ----------

function parseRota() {
  const raw = (location.hash || '').replace(/^#\/?/, '');
  const [path] = raw.split('?');
  const partes = path.split('/').filter(Boolean);
  if (partes.length === 0) return { nome: 'home' };
  const p = partes[0];
  if (p === 'home') return { nome: 'home' };
  if (p === 'contas') return { nome: 'contas' };
  if (p === 'graficos') return { nome: 'graficos' };
  if (p === 'ajustes') return { nome: 'ajustes' };
  if (p === 'form') return { nome: 'form', contaId: partes[1] ? Number(partes[1]) : null };
  if (p === 'conta') return { nome: 'conta', contaId: Number(partes[1]) };
  return { nome: 'home' };
}

function renderNav(ativo) {
  const nav = document.getElementById('bottom-nav');
  nav.innerHTML = TABS.map((t) => `<a class="nav-item${t.rota === ativo ? ' active' : ''}" href="${t.href}"${t.rota === ativo ? ' aria-current="page"' : ''}>
    <span class="nav-ic">${icon(t.icone, 22)}</span><span>${t.titulo}</span>
  </a>`).join('');
}

function render({ scrollTop = false } = {}) {
  const scrollSalvo = window.scrollY;
  const rota = parseRota();
  const chave = location.hash || '#/home';
  if (chave !== rotaChaveAtual) {
    rotaChaveAnterior = rotaChaveAtual;
    rotaChaveAtual = chave;
  }
  aplicarTema();

  const view = document.getElementById('view');
  const nav = document.getElementById('bottom-nav');
  const ehAba = ['home', 'contas', 'graficos', 'ajustes'].includes(rota.nome);
  document.body.classList.toggle('has-nav', ehAba);
  nav.classList.toggle('hidden', !ehAba);
  renderNav(rota.nome);

  const titulos = { home: 'Início', contas: 'Contas', graficos: 'Gráficos', ajustes: 'Ajustes' };
  let tituloPagina = titulos[rota.nome] || 'Minhas Contas';
  if (rota.nome === 'conta') {
    const contaRota = state.contas.find((c) => c.id === rota.contaId);
    tituloPagina = contaRota ? contaRota.nome : 'Conta não encontrada';
  } else if (rota.nome === 'form') {
    tituloPagina = rota.contaId ? 'Editar conta' : 'Nova conta';
  }
  document.title = rota.nome === 'home' ? 'Minhas Contas' : `${tituloPagina} • Minhas Contas`;

  let html = '';
  if (rota.nome === 'home') html = brandBar() + viewHome();
  else if (rota.nome === 'contas') html = brandBar() + viewContas();
  else if (rota.nome === 'graficos') html = brandBar() + viewGraficos();
  else if (rota.nome === 'ajustes') html = brandBar() + viewAjustes();
  else if (rota.nome === 'form') html = viewForm(rota);
  else if (rota.nome === 'conta') html = viewDetalhe(rota);

  view.innerHTML = html;
  bindView(rota);
  if (scrollTop) window.scrollTo(0, 0);
  else window.scrollTo(0, scrollSalvo);
}

function brandBar() {
  return `<header class="brand-bar">
    <div class="brand-logo">${icon('wallet', 19)}</div>
    <span class="brand-name">Minhas Contas</span>
    <a class="apk-pill" href="${APK_URL}" target="_blank" rel="noopener">${icon('smartphone', 16)} Baixar APK</a>
  </header>`;
}

function appBar(titulo, acoes = '') {
  return `<header class="app-bar">
    <button type="button" class="icon-btn" data-voltar aria-label="Voltar">${icon('arrow-left', 24)}</button>
    <h1>${esc(titulo)}</h1>
    ${acoes}
  </header>`;
}

// ---------- Home ----------

function statusHome(p, hoje) {
  const atrasada = !p.pago && p.vencimento < hoje;
  const dias = p.vencimento - hoje;
  if (p.pago) return { texto: `Pago em ${p.dataPagamento != null ? core.formatarData(p.dataPagamento) : '-'}`, classe: 'status-primary' };
  if (atrasada) return { texto: `Atrasada há ${-dias} dia(s)`, classe: 'status-error' };
  if (dias === 0) return { texto: 'Vence hoje', classe: 'status-warn' };
  if (dias <= 3) return { texto: `Vence em ${dias} dia(s)`, classe: 'status-warn' };
  return { texto: 'Em dia', classe: 'status-muted' };
}

function itemParcelaHome(item, hoje) {
  const p = item.parcela;
  const c = item.conta;
  const st = statusHome(p, hoje);
  const sub = `Vence ${core.formatarData(p.vencimento)}${c.tipo === 'PARCELADA' ? ` • ${p.numero}/${c.numeroParcelas}` : ''}`;
  return `<article class="card item-card" data-abrir-conta="${c.id}" role="button" tabindex="0" aria-label="Abrir conta ${esc(c.nome)}">
    <div class="bolinha" style="background:${core.corHex(c.cor)}">${icon(iconeCategoria(c.categoria), 22)}</div>
    <div class="item-main">
      <div class="item-title${p.pago ? ' done' : ''}">${esc(c.nome)}</div>
      <div class="item-sub">${esc(sub)}</div>
      <div class="item-status ${st.classe}">${esc(st.texto)}</div>
    </div>
    <div class="item-right">
      <div class="item-val">${core.formatarMoeda(p.valor)}</div>
      <button type="button" class="chip-btn${p.pago ? ' pago' : ''}" data-toggle-pago="${p.id}" aria-label="${p.pago ? 'Marcar como não pago' : 'Marcar como pago'}: ${esc(c.nome)}">
        ${icon(p.pago ? 'check-circle' : 'circle', 16)} ${p.pago ? 'Pago' : 'Pagar'}
      </button>
    </div>
  </article>`;
}

function viewHome() {
  const resumo = core.calcularResumo(state, ui.mes);
  const geral = core.calcularVisaoGeral(state);
  const hoje = core.hojeEpochDay();
  const temAtraso = resumo.atrasadasQtd > 0;
  const progPct = Math.max(0, Math.min(100, resumo.progresso * 100)).toFixed(1);
  const geralPct = Math.max(0, Math.min(100, geral.progresso * 100)).toFixed(1);

  const itensHtml = resumo.itens.length === 0
    ? `<div class="empty">${icon('inbox', 56)}<div class="empty-title">Nenhuma conta neste mês</div><div class="empty-sub">Cadastre contas na aba Contas</div></div>`
    : resumo.itens.map((item) => itemParcelaHome(item, hoje)).join('');

  return `
  <div class="month-nav">
    <button type="button" class="icon-btn" data-mes="-1" aria-label="Mês anterior">${icon('chevron-left', 24)}</button>
    <div class="month-title">${core.nomeMes(resumo.mes)}</div>
    <button type="button" class="icon-btn" data-mes="1" aria-label="Próximo mês">${icon('chevron-right', 24)}</button>
    <button type="button" class="icon-btn" data-mes="0" aria-label="Ir para hoje">${icon('today', 22)}</button>
  </div>
  <div class="stack">
    <section class="card card-resumo">
      <div class="resumo-info">
        <div class="resumo-label">Total do mês</div>
        <div class="resumo-total">${core.formatarMoeda(resumo.total)}</div>
        <div class="resumo-pago-label">Pago</div>
        <div class="resumo-pago">${core.formatarMoeda(resumo.pago)}</div>
      </div>
      <div class="ring-wrap">${anelProgresso(resumo.progresso, `${Math.trunc(resumo.progresso * 100)}%`)}</div>
    </section>

    <div class="grid-2">
      <section class="card card-valor">
        <div class="label">Pendente</div>
        <div class="value cor-laranja">${core.formatarMoeda(resumo.pendente)}</div>
      </section>
      <section class="card card-valor">
        <div class="label">Vencido</div>
        <div class="value cor-vermelho">${core.formatarMoeda(resumo.vencido)}</div>
      </section>
    </div>

    <section class="card card-atrasadas${temAtraso ? ' tem' : ''}">
      <span class="warning-ic">${icon('warning', 28)}</span>
      <div class="atrasadas-info">
        <div class="atrasadas-title">Atrasadas</div>
        <div class="atrasadas-sub">${temAtraso ? `${resumo.atrasadasQtd} parcela(s) em atraso, de qualquer mês` : 'Nada em atraso 🎉'}</div>
      </div>
      <div class="atrasadas-valor${temAtraso ? ' tem' : ' muted'}">${core.formatarMoeda(resumo.atrasadasValor)}</div>
    </section>

    <section class="card">
      <div class="total-geral-head">${icon('wallet', 22)} <span>Total geral • quanto ainda devo</span></div>
      <div class="label-muted">Falta pagar (todas as parcelas)</div>
      <div class="big-primary">${core.formatarMoeda(geral.dividaRestante)}</div>
      <div class="muted-small">de ${core.formatarMoeda(geral.dividaTotal)} no total • ${geral.dividaParcelasRestantes} de ${geral.dividaParcelasTotal} parcelas restantes • ${geral.qtdContasDivida} conta(s)</div>
      <div class="spacer-8"></div>
      <div class="progress"><span style="width:${geralPct}%"></span></div>
      <div class="progress-label">${Math.trunc(geral.progresso * 100)}% quitado • já pago ${core.formatarMoeda(geral.dividaPaga)}</div>
      ${geral.qtdContasMensais > 0 ? `<div class="mensais-row"><span>+ ${geral.qtdContasMensais} conta(s) mensal(is)</span><strong>${core.formatarMoeda(geral.mensalPorMes)}/mês</strong></div>` : ''}
    </section>

    <h2 class="section-title">Contas do mês (${resumo.qtdPagas}/${resumo.itens.length} pagas)</h2>
    ${itensHtml}
  </div>`;
}

// ---------- Contas ----------

function viewContas() {
  const contas = [...state.contas].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR', { sensitivity: 'base' }));
  const itens = contas.map((c) => {
    const ps = state.parcelas.filter((p) => p.contaId === c.id);
    const pagas = ps.filter((p) => p.pago).length;
    const total = ps.length;
    const prog = total > 0 ? pagas / total : 0;
    return `<article class="card item-card" data-abrir-conta="${c.id}" role="button" tabindex="0" aria-label="Abrir conta ${esc(c.nome)}">
      <div class="bolinha lg" style="background:${core.corHex(c.cor)}">${icon(iconeCategoria(c.categoria), 24)}</div>
      <div class="item-main">
        <div class="item-title">${esc(c.nome)}</div>
        <div class="item-sub">${esc(c.categoria)} • dia ${c.diaVencimento}</div>
        <div class="row" style="gap:8px;margin-top:5px;flex-wrap:wrap">
          <span class="tipo-chip">${core.TIPOS[c.tipo]}</span>
          ${c.tipo !== 'RECORRENTE' ? `<span class="small muted">${pagas}/${total} pagas</span>` : ''}
        </div>
        ${c.tipo === 'PARCELADA' && total > 0 ? `<div class="progress small" style="margin-top:7px;width:92%"><span style="width:${(prog * 100).toFixed(1)}%"></span></div>` : ''}
      </div>
      <div class="item-right">
        <div class="item-val">${core.formatarMoeda(c.valorParcela)}</div>
        ${c.tipo === 'PARCELADA' ? `<div class="item-note">${c.numeroParcelas}x</div><div class="item-note">total ${core.formatarMoeda(c.valorParcela * c.numeroParcelas)}</div>` : ''}
        ${c.tipo === 'RECORRENTE' ? `<div class="item-note">por mês</div>` : ''}
      </div>
    </article>`;
  }).join('');

  return `
  <div class="stack" style="padding-top:4px">
    <div>
      <h1 style="font-size:24px;font-weight:750;letter-spacing:-.01em">Minhas contas</h1>
      <div class="muted small" style="margin-top:2px">${contas.length} conta(s) cadastrada(s)</div>
    </div>
    ${contas.length === 0
      ? `<div class="empty">${icon('receipt', 64)}<div class="empty-title">Nenhuma conta ainda</div><div class="empty-sub">Toque em "Nova conta" para começar</div></div>`
      : itens}
  </div>
  <a class="fab" href="#/form">${icon('plus', 22)} Nova conta</a>`;
}

// ---------- Detalhe ----------

function viewDetalhe(rota) {
  const c = state.contas.find((x) => x.id === rota.contaId);
  if (!c) {
    return `${appBar('Conta não encontrada')}<div class="empty">${icon('receipt', 56)}<div class="empty-title">Conta não encontrada</div><div class="empty-sub">Ela pode ter sido excluída.</div></div>`;
  }

  const parcelas = core.parcelasDaConta(state, c.id);
  const hoje = core.hojeEpochDay();
  const pagas = parcelas.filter((p) => p.pago).length;
  const totalPago = parcelas.filter((p) => p.pago).reduce((s, p) => s + p.valor, 0);
  const totalGeral = parcelas.reduce((s, p) => s + p.valor, 0);
  const prog = parcelas.length ? (pagas / parcelas.length) * 100 : 0;
  const acoes = `<button type="button" class="icon-btn" data-editar aria-label="Editar">${icon('edit', 22)}</button>
    <button type="button" class="icon-btn danger" data-excluir aria-label="Excluir">${icon('trash', 22)}</button>`;

  const lista = parcelas.map((p) => {
    const atrasada = !p.pago && p.vencimento < hoje;
    let texto, classe;
    if (p.pago) { texto = `Pago em ${p.dataPagamento != null ? core.formatarData(p.dataPagamento) : '-'}`; classe = 'status-primary'; }
    else if (atrasada) { texto = 'Atrasada'; classe = 'status-error'; }
    else if (p.vencimento === hoje) { texto = 'Vence hoje'; classe = 'status-warn'; }
    else { texto = 'Pendente'; classe = 'status-muted'; }
    const titulo = `${c.tipo === 'PARCELADA' ? `Parcela ${p.numero}/${c.numeroParcelas} • ` : ''}${core.formatarData(p.vencimento)}`;
    return `<article class="card parcela-card">
      <label class="parcela-check">
        <input type="checkbox" data-toggle-pago="${p.id}" ${p.pago ? 'checked' : ''} aria-label="Marcar ${esc(c.nome)} como paga">
      </label>
      <div class="parcela-main">
        <div class="parcela-title${p.pago ? ' done' : ''}">${esc(titulo)}</div>
        <div class="parcela-sub ${classe}">${esc(texto)}</div>
      </div>
      <div class="parcela-val">${core.formatarMoeda(p.valor)}</div>
    </article>`;
  }).join('');

  return `${appBar(c.nome, acoes)}
  <div class="stack">
    <section class="card">
      <div class="detail-head">
        <div class="bolinha xl" style="background:${core.corHex(c.cor)}">${icon(iconeCategoria(c.categoria), 26)}</div>
        <div style="min-width:0">
          <div class="detail-name">${esc(c.nome)}</div>
          <div class="detail-sub">${esc(c.categoria)} • ${core.TIPOS[c.tipo]} • vence dia ${c.diaVencimento}</div>
        </div>
      </div>
      <div class="spacer-12"></div>
      <div class="info-row">
        <div class="info"><div class="info-k">Valor</div><div class="info-v">${core.formatarMoeda(c.valorParcela)}</div></div>
        ${c.tipo === 'RECORRENTE'
          ? `<div class="info"><div class="info-k">Pago até hoje</div><div class="info-v">${core.formatarMoeda(totalPago)}</div></div>`
          : `<div class="info"><div class="info-k">Total</div><div class="info-v">${core.formatarMoeda(totalGeral)}</div></div>`}
        <div class="info"><div class="info-k">Lembrete</div><div class="info-v">${c.lembreteDiasAntes} dia(s) antes</div></div>
      </div>
      ${c.tipo !== 'RECORRENTE' ? `<div class="spacer-12"></div>
        <div class="progress"><span style="width:${prog.toFixed(1)}%"></span></div>
        <div class="progress-label" style="margin-top:6px;font-size:12.5px">${pagas} de ${parcelas.length} parcelas pagas • restam ${core.formatarMoeda(totalGeral - totalPago)}</div>` : ''}
      ${c.observacao && c.observacao.trim() ? `<div class="detail-obs">${esc(c.observacao)}</div>` : ''}
    </section>

    <h2 class="section-title">Parcelas / vencimentos</h2>
    ${lista || `<div class="empty"><div class="empty-title">Nenhuma parcela gerada</div></div>`}
  </div>`;
}

// ---------- Formulário ----------

function novoFormState(contaId) {
  if (contaId) {
    const c = state.contas.find((x) => x.id === contaId);
    if (!c) return null;
    return {
      contaId,
      draft: {
        nome: c.nome,
        categoria: c.categoria,
        tipo: c.tipo,
        valor: core.valorParaInput(c.valorParcela),
        parcelas: String(c.numeroParcelas),
        dataInicio: c.dataInicio,
        lembrete: c.lembreteDiasAntes,
        obs: c.observacao,
        cor: c.cor
      }
    };
  }
  return {
    contaId: null,
    draft: {
      nome: '',
      categoria: core.CATEGORIAS[0],
      tipo: 'RECORRENTE',
      valor: '',
      parcelas: '12',
      dataInicio: core.hojeEpochDay(),
      lembrete: 3,
      obs: '',
      cor: core.CORES[0]
    }
  };
}

function viewForm(rota) {
  const editando = !!rota.contaId;
  if (editando && !state.contas.some((c) => c.id === rota.contaId)) {
    return `${appBar('Editar conta')}<div class="empty">${icon('receipt', 56)}<div class="empty-title">Conta não encontrada</div></div>`;
  }
  if (!formState || formState.contaId !== (rota.contaId || null)) {
    formState = novoFormState(rota.contaId || null);
  }
  const d = formState.draft;
  const dataYmd = core.ymdParaInput(d.dataInicio);
  const diaInicio = core.ymdDeEpochDay(d.dataInicio).d;

  return `${appBar(editando ? 'Editar conta' : 'Nova conta')}
  <form class="form-stack" id="form-conta" novalidate>
    <div class="field">
      <label class="field-label" for="f-nome">Nome da conta</label>
      <input id="f-nome" class="input" type="text" autocomplete="off" placeholder="Ex.: Aluguel, Cartão Nubank" value="${esc(d.nome)}" maxlength="120">
    </div>

    <div class="field">
      <span class="field-label">Tipo</span>
      <div class="segmented" role="group" aria-label="Tipo de conta">
        ${core.TIPOS_ORDEM.map((t) => `<button type="button" class="seg-btn${d.tipo === t ? ' sel' : ''}" data-tipo="${t}" aria-pressed="${d.tipo === t}">${core.TIPOS[t]}</button>`).join('')}
      </div>
      <div class="help-text" id="f-tipo-desc">${DESC_TIPO[d.tipo]}</div>
    </div>

    <div class="form-two${d.tipo === 'PARCELADA' ? '' : ' single'}" id="f-valores-row">
      <div class="field">
        <label class="field-label" for="f-valor" id="f-valor-label">${d.tipo === 'PARCELADA' ? 'Valor da parcela' : 'Valor'}</label>
        <div class="input-affix"><span>R$</span><input id="f-valor" type="text" inputmode="decimal" autocomplete="off" placeholder="0,00" value="${esc(d.valor)}"></div>
      </div>
      <div class="field${d.tipo === 'PARCELADA' ? '' : ' hidden'}" id="f-parcelas-field">
        <label class="field-label" for="f-parcelas">Parcelas</label>
        <input id="f-parcelas" class="input" type="text" inputmode="numeric" autocomplete="off" value="${esc(d.parcelas)}">
      </div>
    </div>
    <div class="help-text total${d.tipo === 'PARCELADA' ? '' : ' hidden'}" id="f-total"></div>

    <div class="field">
      <label class="field-label" for="f-data" id="f-data-label">${d.tipo === 'UNICA' ? 'Data de vencimento' : 'Primeiro vencimento'}</label>
      <input id="f-data" class="input" type="date" value="${dataYmd}">
      <div class="help-text${d.tipo === 'UNICA' ? ' hidden' : ''}" id="f-data-help">As próximas vencem sempre no dia ${diaInicio}</div>
    </div>

    <div class="field">
      <span class="field-label">Categoria</span>
      <div class="chips" id="f-categorias">
        ${core.CATEGORIAS.map((cat) => `<button type="button" class="filter-chip${d.categoria === cat ? ' sel' : ''}" data-categoria="${esc(cat)}" aria-pressed="${d.categoria === cat}">${icon(iconeCategoria(cat), 17)}<span>${esc(cat)}</span></button>`).join('')}
      </div>
    </div>

    <div class="field">
      <span class="field-label">Cor</span>
      <div class="swatches" id="f-cores">
        ${core.CORES.map((cor) => `<button type="button" class="swatch${d.cor === cor ? ' sel' : ''}" data-cor="${cor}" style="background:${core.corHex(cor)}" aria-label="Cor ${core.corHex(cor)}" aria-pressed="${d.cor === cor}">${d.cor === cor ? icon('check', 18) : ''}</button>`).join('')}
      </div>
    </div>

    <div class="field">
      <label class="field-label" for="f-lembrete">Lembrete: <span id="f-lembrete-val">${d.lembrete}</span> dia(s) antes do vencimento</label>
      <input id="f-lembrete" class="range" type="range" min="0" max="15" step="1" value="${d.lembrete}">
    </div>

    <div class="field">
      <label class="field-label" for="f-obs">Observação (opcional)</label>
      <textarea id="f-obs" class="textarea" rows="2">${esc(d.obs)}</textarea>
    </div>

    <div class="error-text hidden" id="f-erro" role="alert"></div>
    <button type="submit" class="btn full" id="f-salvar">${editando ? 'Salvar alterações' : 'Cadastrar conta'}</button>
  </form>`;
}

function bindForm() {
  const d = formState.draft;
  const $ = (id) => document.getElementById(id);

  const atualizar = () => {
    $('f-tipo-desc').textContent = DESC_TIPO[d.tipo];
    document.querySelectorAll('.seg-btn').forEach((b) => {
      const sel = b.dataset.tipo === d.tipo;
      b.classList.toggle('sel', sel);
      b.setAttribute('aria-pressed', sel ? 'true' : 'false');
    });
    $('f-valores-row').classList.toggle('single', d.tipo !== 'PARCELADA');
    $('f-parcelas-field').classList.toggle('hidden', d.tipo !== 'PARCELADA');
    $('f-valor-label').textContent = d.tipo === 'PARCELADA' ? 'Valor da parcela' : 'Valor';
    $('f-data-label').textContent = d.tipo === 'UNICA' ? 'Data de vencimento' : 'Primeiro vencimento';
    $('f-data-help').classList.toggle('hidden', d.tipo === 'UNICA');
    $('f-data-help').textContent = `As próximas vencem sempre no dia ${core.ymdDeEpochDay(d.dataInicio).d}`;
    const totalEl = $('f-total');
    if (d.tipo === 'PARCELADA') {
      totalEl.classList.remove('hidden');
      const v = core.parseValor(d.valor);
      const n = parseInt(d.parcelas, 10) || 0;
      totalEl.textContent = `Total: ${core.formatarMoeda(v * n)}`;
    } else {
      totalEl.classList.add('hidden');
    }
  };

  $('f-nome').addEventListener('input', (e) => { d.nome = e.target.value; });
  document.querySelectorAll('.seg-btn').forEach((b) => b.addEventListener('click', () => { d.tipo = b.dataset.tipo; atualizar(); }));
  $('f-valor').addEventListener('input', (e) => { d.valor = e.target.value; atualizar(); });
  $('f-parcelas').addEventListener('input', (e) => {
    const limpo = e.target.value.replace(/\D/g, '');
    if (e.target.value !== limpo) e.target.value = limpo;
    d.parcelas = limpo;
    atualizar();
  });
  $('f-data').addEventListener('change', (e) => {
    const day = core.inputParaEpochDay(e.target.value);
    if (day != null) { d.dataInicio = day; atualizar(); }
  });
  document.querySelectorAll('#f-categorias .filter-chip').forEach((b) => b.addEventListener('click', () => {
    d.categoria = b.dataset.categoria;
    document.querySelectorAll('#f-categorias .filter-chip').forEach((x) => {
      const sel = x.dataset.categoria === d.categoria;
      x.classList.toggle('sel', sel);
      x.setAttribute('aria-pressed', sel ? 'true' : 'false');
    });
  }));
  document.querySelectorAll('#f-cores .swatch').forEach((b) => b.addEventListener('click', () => {
    d.cor = Number(b.dataset.cor);
    document.querySelectorAll('#f-cores .swatch').forEach((x) => {
      const sel = Number(x.dataset.cor) === d.cor;
      x.classList.toggle('sel', sel);
      x.setAttribute('aria-pressed', sel ? 'true' : 'false');
      x.innerHTML = sel ? icon('check', 18) : '';
    });
  }));
  $('f-lembrete').addEventListener('input', (e) => {
    d.lembrete = Number(e.target.value);
    $('f-lembrete-val').textContent = String(d.lembrete);
  });
  $('f-obs').addEventListener('input', (e) => { d.obs = e.target.value; });
  $('form-conta').addEventListener('submit', (e) => {
    e.preventDefault();
    salvarFormulario();
  });

  atualizar();
}

function salvarFormulario() {
  if (!formState) return;
  const d = formState.draft;
  const v = core.parseValor(d.valor);
  const n = parseInt(d.parcelas, 10) || 0;
  const erroEl = document.getElementById('f-erro');
  const mostrarErro = (msg) => {
    erroEl.textContent = msg;
    erroEl.classList.remove('hidden');
    erroEl.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  };
  if (!d.nome.trim()) return mostrarErro('Informe o nome da conta.');
  if (!(v > 0)) return mostrarErro('Informe um valor válido.');
  if (d.tipo === 'PARCELADA' && n < 1) return mostrarErro('Número de parcelas inválido.');

  const contaId = formState.contaId;
  core.salvarConta(state, {
    id: contaId || 0,
    nome: d.nome.trim(),
    categoria: d.categoria,
    tipo: d.tipo,
    valorParcela: v,
    numeroParcelas: d.tipo === 'PARCELADA' ? n : 1,
    diaVencimento: core.ymdDeEpochDay(d.dataInicio).d,
    dataInicio: d.dataInicio,
    lembreteDiasAntes: Math.trunc(Number(d.lembrete) || 0),
    observacao: d.obs.trim(),
    cor: d.cor,
    ativa: true
  });
  salvarEstado();
  formState = null;
  if (rotaChaveAnterior && rotaChaveAnterior !== rotaChaveAtual) history.back();
  else location.hash = contaId ? `#/conta/${contaId}` : '#/contas';
}

// ---------- Gráficos ----------

function viewGraficos() {
  const resumo = core.calcularResumo(state, ui.mes);
  const geral = core.calcularVisaoGeral(state);
  const contas = new Map(state.contas.map((c) => [c.id, c]));
  const parcelas = state.parcelas.filter((p) => contas.has(p.contaId));
  const mesNome = core.nomeMes(resumo.mes);

  const meses = [5, 4, 3, 2, 1, 0].map((i) => core.somarMeses(ui.mes, -i));
  const barras = meses.map((m) => {
    const ps = parcelas.filter((p) => core.mesmoAnoMes(core.anoMesDeEpochDay(p.vencimento), m));
    return {
      rotulo: core.nomeMes(m, true),
      pago: ps.filter((p) => p.pago).reduce((s, p) => s + p.valor, 0),
      pendente: ps.filter((p) => !p.pago).reduce((s, p) => s + p.valor, 0)
    };
  });
  const totais = barras.map((b) => b.pago + b.pendente).filter((v) => v > 0);
  const media = totais.length ? totais.reduce((a, b) => a + b, 0) / totais.length : 0;

  const porCategoria = new Map();
  for (const item of resumo.itens) {
    const cat = item.conta.categoria;
    porCategoria.set(cat, (porCategoria.get(cat) || 0) + item.parcela.valor);
  }
  const fatias = [...porCategoria.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([rotulo, valor], i) => ({ rotulo, valor, cor: core.corHex(core.CORES[i % core.CORES.length]) }));

  const fatiasHtml = fatias.length === 0
    ? `<div class="muted small">Nenhuma despesa neste mês.</div>`
    : fatias.map((f) => {
      const pct = resumo.total > 0 ? Math.trunc((f.valor / resumo.total) * 100) : 0;
      return `<div class="donut-legend-item">
        <span class="legend-dot" style="background:${f.cor}"></span>
        <div class="donut-legend-main">
          <div class="donut-legend-row">
            <span class="donut-legend-name">${esc(f.rotulo)}</span>
            <span class="donut-legend-value">${core.formatarMoeda(f.valor)} <span class="donut-legend-pct">${pct}%</span></span>
          </div>
          <div class="legend-track"><span style="width:${pct}%;background:${f.cor}"></span></div>
        </div>
      </div>`;
    }).join('');

  const gruposConta = core.agruparContasDoMes(resumo.itens);
  const gruposHtml = gruposConta.length === 0
    ? `<div class="muted small">Nenhuma conta cadastrada para ${esc(mesNome)}.</div>`
    : gruposConta.map((g) => {
      const pct = resumo.total > 0 ? Math.trunc((g.total / resumo.total) * 100) : 0;
      const pctPago = g.total > 0 ? (g.pago / g.total) * 100 : 0;
      const qtdRotulo = `${g.qtdContas} ${g.qtdContas === 1 ? 'conta' : 'contas'}`;
      let pagoRotulo;
      if (g.qtdContas === 1) pagoRotulo = g.qtdPagas === 1 ? 'paga' : 'em aberto';
      else if (g.qtdPagas === 0) pagoRotulo = 'nenhuma paga';
      else if (g.qtdPagas === g.qtdContas) pagoRotulo = 'todas pagas';
      else pagoRotulo = `${g.qtdPagas} pagas`;
      return `<div class="account-group-row">
        <div class="bolinha account-group-icon" style="background:${core.corHex(g.cor)}">${icon(iconeCategoria(g.categoria), 20)}</div>
        <div class="account-group-main">
          <div class="account-group-top">
            <div class="account-group-name">${esc(g.nome)}</div>
            <div class="account-group-total">${core.formatarMoeda(g.total)}</div>
          </div>
          <div class="account-group-meta">
            <span>${qtdRotulo} • ${pagoRotulo}</span>
            <span>${pct}% do mês</span>
          </div>
          <div class="account-group-bar" title="${esc(core.formatarMoeda(g.pago))} pago • ${esc(core.formatarMoeda(g.pendente))} em aberto">
            <span style="width:${pctPago.toFixed(1)}%"></span>
          </div>
        </div>
      </div>`;
    }).join('');

  const pctPago = Math.trunc(resumo.progresso * 100);
  const pctPend = resumo.total > 0 ? Math.trunc((resumo.pendente / resumo.total) * 100) : 0;
  const geralPct = Math.trunc(geral.progresso * 100);
  const qtdItens = resumo.itens.length;
  const qtdPagas = resumo.qtdPagas;
  const atrasoTexto = resumo.atrasadasQtd === 0
    ? 'Nada em atraso 🎉'
    : `${resumo.atrasadasQtd} ${resumo.atrasadasQtd === 1 ? 'parcela' : 'parcelas'} em atraso • todos os meses`;

  return `<div class="stack graficos-page" style="padding-top:4px">
    <header class="graficos-head">
      <div class="eyebrow">Resumo financeiro</div>
      <div class="page-head-row">
        <h1 class="page-title">Gráficos</h1>
        <span class="month-badge">${icon('today', 16)} ${esc(mesNome)}</span>
      </div>
      <p class="page-sub">Acompanhe seus gastos por período, categoria e conta em <strong>${esc(mesNome)}</strong>.</p>
    </header>

    <section class="card summary-card">
      <div class="summary-head">
        <div>
          <div class="summary-eyebrow">Resumo de ${esc(mesNome)}</div>
          <div class="summary-total">${core.formatarMoeda(resumo.total)}</div>
          <div class="summary-sub">${qtdItens} ${qtdItens === 1 ? 'conta' : 'contas'} no mês • ${qtdPagas} ${qtdPagas === 1 ? 'paga' : 'pagas'}</div>
        </div>
        <div class="summary-ring">${anelProgresso(resumo.progresso, `${pctPago}%`)}</div>
      </div>
      <div class="summary-metrics">
        <div class="metric-tile pago">
          <div class="tile-label">Pago</div>
          <div class="tile-value">${core.formatarMoeda(resumo.pago)}</div>
          <div class="tile-sub">${pctPago}% do total do mês</div>
        </div>
        <div class="metric-tile pendente">
          <div class="tile-label">Pendente</div>
          <div class="tile-value">${core.formatarMoeda(resumo.pendente)}</div>
          <div class="tile-sub">${pctPend}% do total do mês</div>
        </div>
        <div class="metric-tile vencido">
          <div class="tile-label">Vencido no mês</div>
          <div class="tile-value">${core.formatarMoeda(resumo.vencido)}</div>
          <div class="tile-sub">ainda não pago após o vencimento</div>
        </div>
        <div class="metric-tile atraso">
          <div class="tile-label">Atrasadas</div>
          <div class="tile-value">${core.formatarMoeda(resumo.atrasadasValor)}</div>
          <div class="tile-sub">${atrasoTexto}</div>
        </div>
      </div>
    </section>

    <section class="card chart-card">
      <div class="chart-card-head">
        <div>
          <div class="chart-card-title">Últimos 6 meses</div>
          <div class="chart-card-sub">Média mensal: ${core.formatarMoeda(media)} • valores pagos e pendentes em cada mês</div>
        </div>
      </div>
      ${graficoBarras(barras)}
      <div class="legend-row">
        <span class="legend-item"><span class="legend-dot" style="background:var(--primary)"></span> Pago</span>
        <span class="legend-item"><span class="legend-dot" style="background:var(--tertiary)"></span> Pendente</span>
      </div>
    </section>

    <section class="card chart-card">
      <div class="chart-card-head">
        <div>
          <div class="chart-card-title">Gastos por categoria</div>
          <div class="chart-card-sub">Participação de cada categoria no total de ${esc(mesNome)}</div>
        </div>
        <span class="chart-month-tag">${esc(mesNome)}</span>
      </div>
      <div class="donut-row">
        <div class="donut-wrap">${graficoRosca(fatias, `${fatias.length} ${fatias.length === 1 ? 'categoria' : 'categorias'}`)}</div>
        <div class="donut-legend">${fatiasHtml}</div>
      </div>
    </section>

    <section class="card chart-card accounts-card">
      <div class="chart-card-head">
        <div>
          <div class="chart-card-title">Gastos por conta</div>
          <div class="chart-card-sub">Total de cada conta em ${esc(mesNome)}, somando contas com o mesmo nome (ex.: compras na mesma loja).</div>
        </div>
        <span class="chart-month-tag">${gruposConta.length} ${gruposConta.length === 1 ? 'grupo' : 'grupos'}</span>
      </div>
      <div class="account-group-list">${gruposHtml}</div>
    </section>

    <section class="card overview-card">
      <div class="card-head">
        <div class="summary-icon">${icon('wallet', 20)}</div>
        <div>
          <div class="chart-card-title">Visão geral • todas as contas</div>
          <div class="chart-card-sub">Soma das parcelas das contas únicas e parceladas cadastradas</div>
        </div>
      </div>
      <div class="overview-hero">
        <div class="summary-caption">Falta pagar</div>
        <div class="big-primary">${core.formatarMoeda(geral.dividaRestante)}</div>
        <div class="overview-sub">de ${core.formatarMoeda(geral.dividaTotal)} em ${geral.dividaParcelasTotal} ${geral.dividaParcelasTotal === 1 ? 'parcela' : 'parcelas'} • ${geral.qtdContasDivida} ${geral.qtdContasDivida === 1 ? 'conta' : 'contas'}</div>
        <div class="progress"><span style="width:${(geral.progresso * 100).toFixed(1)}%"></span></div>
        <div class="progress-label">${geralPct}% quitado • já pago ${core.formatarMoeda(geral.dividaPaga)}</div>
      </div>
      <div class="summary-metrics">
        <div class="metric-tile">
          <div class="tile-label">Valor total contratado</div>
          <div class="tile-value">${core.formatarMoeda(geral.dividaTotal)}</div>
        </div>
        <div class="metric-tile">
          <div class="tile-label">Já pago</div>
          <div class="tile-value">${core.formatarMoeda(geral.dividaPaga)}</div>
        </div>
        <div class="metric-tile">
          <div class="tile-label">Parcelas pagas</div>
          <div class="tile-value">${geral.dividaParcelasPagas} de ${geral.dividaParcelasTotal}</div>
        </div>
        <div class="metric-tile">
          <div class="tile-label">Quitado</div>
          <div class="tile-value">${geralPct}%</div>
        </div>
      </div>
      ${geral.qtdContasMensais > 0 ? `<div class="overview-monthly">
        <div class="overview-block-title">Contas mensais</div>
        <div class="overview-line">
          <span>${geral.qtdContasMensais} ${geral.qtdContasMensais === 1 ? 'conta recorrente' : 'contas recorrentes'}</span>
          <strong>${core.formatarMoeda(geral.mensalPorMes)}/mês</strong>
        </div>
        <div class="overview-line">
          <span>Mensais em aberto até hoje</span>
          <strong>${core.formatarMoeda(geral.mensalEmAbertoAteHoje)}</strong>
        </div>
      </div>` : ''}
      <div class="overview-open">
        <div>
          <div class="overview-open-label">Total em aberto hoje</div>
          <div class="overview-open-sub">Dívidas em aberto + mensais já vencidas</div>
        </div>
        <div class="overview-open-value">${core.formatarMoeda(geral.totalEmAberto)}</div>
      </div>
    </section>
  </div>`;
}

// ---------- Ajustes ----------

function cardSyncHtml() {
  if (auth && auth.token) {
    const info = statusSyncInfo();
    return `<section class="card sync-card">
      <div class="settings-head">${icon('cloud', 24)}<div>
        <div class="settings-title">Conta e sincronização</div>
        <div class="settings-desc">Conectado como <strong>${esc(auth.email)}</strong></div>
      </div></div>
      <div class="sync-status" data-sync-status data-estado="${info.estado}">${esc(info.texto)}</div>
      <div class="settings-desc" style="margin-top:8px">Contas e parcelas são sincronizadas automaticamente com o app Android e com outros navegadores usando a mesma conta.</div>
      <div class="settings-body grid-2">
        <button type="button" class="btn" data-sync-agora${syncEmAndamento ? ' disabled' : ''}>${icon('refresh', 18)} Sincronizar</button>
        <button type="button" class="btn outline" data-sair>${icon('logout', 18)} Sair</button>
      </div>
    </section>`;
  }
  const modo = syncFormModo;
  return `<section class="card sync-card">
    <div class="settings-head">${icon('cloud', 24)}<div>
      <div class="settings-title">Conta e sincronização</div>
      <div class="settings-desc">Entre com e-mail e senha para sincronizar automaticamente entre este site e o app Android.</div>
    </div></div>
    <div class="segmented" style="margin-top:12px" role="group" aria-label="Acesso">
      <button type="button" class="seg-btn${modo === 'entrar' ? ' sel' : ''}" data-auth-modo="entrar" aria-pressed="${modo === 'entrar'}">Entrar</button>
      <button type="button" class="seg-btn${modo === 'criar' ? ' sel' : ''}" data-auth-modo="criar" aria-pressed="${modo === 'criar'}">Criar conta</button>
    </div>
    <form id="form-auth" class="form-stack" style="margin-top:12px" novalidate>
      <div class="field">
        <label class="field-label" for="auth-email">E-mail</label>
        <input id="auth-email" class="input" type="email" autocomplete="email" placeholder="voce@exemplo.com" maxlength="254">
      </div>
      <div class="field">
        <label class="field-label" for="auth-senha">Senha</label>
        <input id="auth-senha" class="input" type="password" autocomplete="${modo === 'criar' ? 'new-password' : 'current-password'}" placeholder="${modo === 'criar' ? 'Mínimo de 8 caracteres' : 'Sua senha'}" maxlength="200">
      </div>
      <div class="help-text">${modo === 'criar'
        ? 'Os dados já cadastrados neste navegador serão enviados para sua nova conta.'
        : 'Seus dados atuais serão combinados com os dados salvos na sua conta.'}</div>
      <div class="error-text hidden" id="auth-erro" role="alert"></div>
      <button type="submit" class="btn full" id="auth-submit">${modo === 'criar' ? 'Criar conta e sincronizar' : 'Entrar e sincronizar'}</button>
    </form>
  </section>`;
}

function viewAjustes() {
  const prefs = state.prefs;
  const notifSuportada = 'Notification' in window;
  const standalone = window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true;
  const hora = prefs.horaNotificacao;

  return `<div class="stack" style="padding-top:4px">
    <h1 style="font-size:24px;font-weight:750;letter-spacing:-.01em">Ajustes</h1>

    ${cardSyncHtml()}

    <section class="card">
      <div class="settings-head">${icon('backup', 24)}<div>
        <div class="settings-title">Backup dos dados</div>
        <div class="settings-desc">Salve um arquivo com todas as contas e parcelas. Use antes de reinstalar ou trocar de aparelho. O arquivo é compatível com o APK Android.</div>
      </div></div>
      <div class="settings-body grid-2">
        <button type="button" class="btn" id="btn-exportar">${icon('upload', 18)} Exportar</button>
        <button type="button" class="btn outline" id="btn-importar">${icon('download', 18)} Restaurar</button>
      </div>
    </section>

    <section class="card">
      <div class="settings-head">${icon('bell', 24)}<div class="settings-text">
        <div class="settings-title">Lembretes de vencimento</div>
        <div class="settings-desc">Aviso diário das contas que vencem em breve e das atrasadas</div>
      </div>
      <label class="switch" aria-label="Ativar lembretes">
        <input type="checkbox" id="sw-notificacoes" ${prefs.notificacoesAtivas ? 'checked' : ''}>
        <span class="track"></span><span class="thumb"></span>
      </label></div>
      <div class="settings-body">
        <label class="field-label" for="range-hora">Horário do aviso: <span id="hora-label">${String(hora).padStart(2, '0')}:00</span></label>
        <input class="range" id="range-hora" type="range" min="0" max="23" step="1" value="${hora}" ${prefs.notificacoesAtivas ? '' : 'disabled'}>
        <button type="button" class="btn outline full small" id="btn-testar-notificacao" style="margin-top:6px">Testar notificação</button>
        ${!notifSuportada ? `<div class="help-text" style="margin-top:8px">Este navegador não suporta notificações.</div>` : ''}
      </div>
    </section>

    <section class="card">
      <div class="settings-title">Como funcionam os lembretes</div>
      <div class="settings-desc" style="margin-top:8px;line-height:1.55">• Cada conta tem seu próprio prazo de aviso (ex.: 3 dias antes).<br>• Todo dia, no horário escolhido, o site verifica suas contas e envia uma notificação para cada vencimento próximo ou atrasado.<br>• Marque a conta como paga para parar os avisos daquele mês.<br>• No navegador, os avisos funcionam enquanto o site ou o app instalado (PWA) estiver aberto. Para avisos garantidos com o app fechado, use o APK Android.<br>• Permita notificações para este site quando o navegador perguntar.</div>
    </section>

    <section class="card">
      <div class="settings-head">${icon('smartphone', 24)}<div>
        <div class="settings-title">Aplicativo Android (APK)</div>
        <div class="settings-desc">Versão ${APK_VERSION} • Android 8.0 ou superior • dados salvos no aparelho</div>
      </div></div>
      <div class="settings-desc" style="margin-top:8px">Use a mesma conta no celular: o que você cadastrar no site ou no APK aparece no outro automaticamente. O backup JSON também continua compatível entre os dois.</div>
      <a class="btn full" style="margin-top:12px" href="${APK_URL}" target="_blank" rel="noopener">${icon('download', 18)} Baixar APK</a>
    </section>

    <section class="card">
      <div class="settings-head">${icon('globe', 24)}<div>
        <div class="settings-title">Instalar na web</div>
        <div class="settings-desc">${standalone ? 'App já instalado neste dispositivo.' : 'Adicione à tela inicial e use como aplicativo, inclusive offline.'}</div>
      </div></div>
      ${!standalone ? `<button type="button" class="btn outline full small" id="btn-instalar" style="margin-top:12px">${icon('download', 18)} Instalar app na web</button>` : ''}
    </section>

    <section class="card">
      <div class="settings-title">Tema</div>
      <div class="theme-options" style="margin-top:10px" role="group" aria-label="Tema">
        ${[['sistema', 'Sistema', 'monitor'], ['claro', 'Claro', 'sun'], ['escuro', 'Escuro', 'moon']].map(([val, rot, ic]) => `<button type="button" class="theme-btn${prefs.tema === val ? ' sel' : ''}" data-tema="${val}" aria-pressed="${prefs.tema === val}">${icon(ic, 17)} ${rot}</button>`).join('')}
      </div>
    </section>

    <section class="card">
      <div class="settings-title">Minhas Contas</div>
      <div class="settings-desc" style="margin-top:4px">Versão web ${APP_VERSION} • dados salvos neste navegador${auth && auth.token ? ' e sincronizados na sua conta' : ''}<br>Compatível com o app Android ${APK_VERSION}</div>
    </section>
  </div>`;
}

function exportarBackupWeb() {
  try {
    const json = core.exportarBackup(state);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `minhas-contas-backup-${core.hojeIso()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    snackbar('Backup salvo com sucesso');
  } catch (e) {
    snackbar(`Falha ao exportar: ${e.message}`);
  }
}

function escolherArquivoBackup() {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.json,application/json,application/octet-stream,text/plain,*/*';
  input.style.display = 'none';
  document.body.appendChild(input);
  input.addEventListener('change', async () => {
    const file = input.files && input.files[0];
    input.remove();
    if (!file) return;
    try {
      const texto = await file.text();
      let res;
      try {
        res = core.importarBackupJson(state, texto);
      } catch (e) {
        snackbar(`Falha ao importar: ${e.message}`);
        return;
      }
      salvarEstado();
      formState = null;
      ui.mes = core.anoMesAtual();
      render();
      snackbar(`Restaurado: ${res.contas} conta(s) e ${res.parcelas} parcela(s)`);
    } catch (e) {
      snackbar(`Falha ao importar: ${e.message || 'não foi possível ler o arquivo'}`);
    }
  });
  input.click();
}

// ---------- Notificações / PWA ----------

async function garantirPermissaoNotificacao() {
  if (!('Notification' in window)) return 'unsupported';
  if (Notification.permission === 'granted') return 'granted';
  if (Notification.permission === 'denied') return 'denied';
  try {
    return await Notification.requestPermission();
  } catch {
    return 'denied';
  }
}

async function mostrarNotificacao(titulo, opcoes = {}) {
  if (!('Notification' in window) || Notification.permission !== 'granted') return false;
  const opts = { icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', ...opcoes };
  try {
    if ('serviceWorker' in navigator) {
      const reg = await Promise.race([
        navigator.serviceWorker.ready,
        new Promise((resolve) => setTimeout(() => resolve(null), 1200))
      ]);
      if (reg && reg.showNotification) {
        await reg.showNotification(titulo, opts);
        return true;
      }
    }
  } catch { /* tenta o construtor direto */ }
  try {
    new Notification(titulo, opts);
    return true;
  } catch {
    return false;
  }
}

async function testarNotificacao() {
  if (!('Notification' in window)) {
    snackbar('Este navegador não suporta notificações.');
    return;
  }
  const perm = await garantirPermissaoNotificacao();
  if (perm !== 'granted') {
    snackbar('Permissão de notificação negada pelo navegador.');
    return;
  }
  const ok = await mostrarNotificacao('🔔 Notificações funcionando!', {
    body: 'Você receberá avisos de vencimento das suas contas neste horário.',
    tag: 'teste-notificacao'
  });
  snackbar(ok ? 'Notificação de teste enviada' : 'Não foi possível enviar a notificação');
}

async function verificarLembretes() {
  if (verificandoLembretes) return;
  if (!state.prefs.notificacoesAtivas) return;
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  const agora = new Date();
  const hojeStr = core.hojeIso();
  if (state.prefs.ultimoAviso === hojeStr) return;
  if (agora.getHours() < state.prefs.horaNotificacao) return;
  verificandoLembretes = true;
  try {
    const itens = core.pendentesParaLembrete(state);
    for (const item of itens) {
      await mostrarNotificacao(core.tituloLembrete(item), {
        body: core.textoLembrete(item),
        tag: `parcela-${item.parcela.id}`
      });
    }
    state.prefs.ultimoAviso = hojeStr;
    salvarEstado();
  } finally {
    verificandoLembretes = false;
  }
}

const MSG_INSTALAR = 'Use o menu do navegador → "Adicionar à tela inicial" / "Instalar app".';

async function instalarPwa() {
  const prompt = deferredPrompt;
  deferredPrompt = null;
  if (!prompt) {
    snackbar(MSG_INSTALAR);
    return;
  }
  try {
    await prompt.prompt();
    const escolha = await prompt.userChoice;
    if (escolha && escolha.outcome === 'accepted') snackbar('Instalando o app…');
  } catch {
    snackbar(MSG_INSTALAR);
  }
  render();
}

// ---------- Eventos por tela ----------

function ligarAberturaDeContas(root) {
  root.querySelectorAll('[data-abrir-conta]').forEach((el) => {
    const abrir = () => { location.hash = `#/conta/${el.dataset.abrirConta}`; };
    el.addEventListener('click', (e) => {
      if (e.target.closest('[data-toggle-pago]')) return;
      abrir();
    });
    el.addEventListener('keydown', (e) => {
      if (e.target !== el) return; // deixa os botões internos (Pagar) tratarem o teclado
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        abrir();
      }
    });
  });
}

function bindView(rota) {
  const view = document.getElementById('view');

  // Botão voltar genérico (detalhe / conta não encontrada)
  view.querySelectorAll('[data-voltar]').forEach((btn) => {
    if (rota.nome === 'form') {
      btn.addEventListener('click', () => voltarPara(rota.contaId ? `#/conta/${rota.contaId}` : '#/contas'));
    } else if (rota.nome === 'conta') {
      btn.addEventListener('click', () => voltarPara('#/contas'));
    } else {
      btn.addEventListener('click', () => voltarPara('#/home'));
    }
  });

  if (rota.nome === 'home') {
    view.querySelectorAll('[data-mes]').forEach((btn) => btn.addEventListener('click', () => {
      const delta = Number(btn.dataset.mes);
      ui.mes = delta === 0 ? core.anoMesAtual() : core.somarMeses(ui.mes, delta);
      render();
    }));
    ligarAberturaDeContas(view);
    view.querySelectorAll('button[data-toggle-pago]').forEach((btn) => btn.addEventListener('click', (e) => {
      e.stopPropagation();
      mutar(() => core.alternarPago(state, Number(btn.dataset.togglePago)));
    }));
  }

  if (rota.nome === 'contas') {
    ligarAberturaDeContas(view);
  }

  if (rota.nome === 'conta') {
    const conta = state.contas.find((c) => c.id === rota.contaId);
    view.querySelectorAll('input[data-toggle-pago]').forEach((cb) => cb.addEventListener('change', () => {
      mutar(() => core.alternarPago(state, Number(cb.dataset.togglePago)));
    }));
    const btnEditar = view.querySelector('[data-editar]');
    if (btnEditar) btnEditar.addEventListener('click', () => { location.hash = `#/form/${rota.contaId}`; });
    const btnExcluir = view.querySelector('[data-excluir]');
    if (btnExcluir && conta) btnExcluir.addEventListener('click', () => {
      abrirModal({
        titulo: 'Excluir conta?',
        texto: `"${conta.nome}" e todas as suas parcelas serão removidas. Essa ação não pode ser desfeita.`,
        confirmarTexto: 'Excluir',
        risco: true,
        onConfirmar: () => {
          core.excluirConta(state, conta.id);
          salvarEstado();
          formState = null;
          voltarPara('#/contas');
        }
      });
    });
  }

  if (rota.nome === 'form') {
    if (document.getElementById('form-conta')) bindForm();
  }

  if (rota.nome === 'ajustes') {
    view.querySelectorAll('[data-auth-modo]').forEach((btn) => btn.addEventListener('click', () => {
      if (syncFormOcupado || btn.dataset.authModo === syncFormModo) return;
      const emailAtual = document.getElementById('auth-email')?.value || '';
      syncFormModo = btn.dataset.authModo;
      render();
      const emailInput = document.getElementById('auth-email');
      if (emailInput && emailAtual) emailInput.value = emailAtual;
    }));

    const formAuth = document.getElementById('form-auth');
    if (formAuth) {
      formAuth.addEventListener('submit', async (e) => {
        e.preventDefault();
        const erroEl = document.getElementById('auth-erro');
        const btn = document.getElementById('auth-submit');
        const mostrarErro = (msg) => {
          erroEl.textContent = msg;
          erroEl.classList.remove('hidden');
        };
        if (syncFormOcupado) return;
        const email = document.getElementById('auth-email').value.trim().toLowerCase();
        const senha = document.getElementById('auth-senha').value;
        erroEl.textContent = '';
        erroEl.classList.add('hidden');
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return mostrarErro('Informe um e-mail válido.');
        if (senha.length < 8) return mostrarErro('A senha precisa ter pelo menos 8 caracteres.');
        syncFormOcupado = true;
        const textoOriginal = btn.textContent;
        btn.disabled = true;
        btn.textContent = syncFormModo === 'criar' ? 'Criando conta…' : 'Entrando…';
        try {
          const res = await autenticar(syncFormModo, email, senha);
          if (!res.ok) {
            mostrarErro(res.erro);
            btn.disabled = false;
            btn.textContent = textoOriginal;
          }
        } catch {
          mostrarErro('Não foi possível conectar. Tente novamente.');
          btn.disabled = false;
          btn.textContent = textoOriginal;
        } finally {
          syncFormOcupado = false;
        }
      });
    }

    const btnSyncAgora = view.querySelector('[data-sync-agora]');
    if (btnSyncAgora) btnSyncAgora.addEventListener('click', async () => {
      const ok = await sincronizar();
      snackbar(ok ? 'Dados sincronizados' : `Não foi possível sincronizar: ${syncUltimoErro || 'tente novamente'}`);
      atualizarUiSync();
    });

    const btnSair = view.querySelector('[data-sair]');
    if (btnSair) btnSair.addEventListener('click', sairDaConta);

    const btnExportar = document.getElementById('btn-exportar');
    if (btnExportar) btnExportar.addEventListener('click', exportarBackupWeb);

    const btnImportar = document.getElementById('btn-importar');
    if (btnImportar) btnImportar.addEventListener('click', () => {
      abrirModal({
        titulo: 'Restaurar backup?',
        texto: 'Todas as contas e parcelas atuais serão substituídas pelas do arquivo de backup. Essa ação não pode ser desfeita.',
        confirmarTexto: 'Restaurar',
        onConfirmar: escolherArquivoBackup
      });
    });

    const sw = document.getElementById('sw-notificacoes');
    if (sw) sw.addEventListener('change', () => {
      const ativas = sw.checked;
      state.prefs.notificacoesAtivas = ativas;
      salvarEstado();
      if (ativas) {
        garantirPermissaoNotificacao().then((perm) => {
          if (perm === 'granted') {
            snackbar('Lembretes ativados');
            verificarLembretes();
          } else if (perm === 'denied') {
            snackbar('Permissão de notificação negada pelo navegador.');
          }
          render();
        });
      }
      render();
    });

    const rangeHora = document.getElementById('range-hora');
    if (rangeHora) {
      rangeHora.addEventListener('input', () => {
        document.getElementById('hora-label').textContent = `${String(rangeHora.value).padStart(2, '0')}:00`;
      });
      rangeHora.addEventListener('change', () => {
        state.prefs.horaNotificacao = Number(rangeHora.value);
        salvarEstado();
      });
    }

    const btnTestar = document.getElementById('btn-testar-notificacao');
    if (btnTestar) btnTestar.addEventListener('click', testarNotificacao);

    const btnInstalar = document.getElementById('btn-instalar');
    if (btnInstalar) btnInstalar.addEventListener('click', instalarPwa);

    view.querySelectorAll('.theme-btn').forEach((btn) => btn.addEventListener('click', () => {
      state.prefs.tema = btn.dataset.tema;
      salvarEstado();
      aplicarTema();
      render();
    }));
  }
}

// ---------- Inicialização ----------

if (!location.hash) history.replaceState(null, '', '#/home');

window.addEventListener('hashchange', () => {
  fecharModal();
  formState = null;
  render({ scrollTop: true });
});

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    verificarLembretes();
    if (auth && auth.token) sincronizar();
  }
});

window.addEventListener('online', () => {
  if (auth && auth.token) sincronizar();
});

render();

if (auth && auth.token) setTimeout(() => { sincronizar(); }, 900);
setTimeout(verificarLembretes, 1500);
setInterval(verificarLembretes, 30000);
setInterval(() => {
  if (auth && auth.token && document.visibilityState === 'visible' && !syncEmAndamento) sincronizar();
}, 20000);

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => { /* sem SW (ex.: file://) */ });
  });
}
