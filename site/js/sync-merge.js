// Mesclagem de estados do Minhas Contas para sincronização entre web e Android.
// Puro (sem DOM nem APIs do Cloudflare): usado pelo Worker (API) e pelos testes.

const CAMPOS_CONTA = [
  'nome', 'categoria', 'tipo', 'valorParcela', 'numeroParcelas', 'diaVencimento',
  'dataInicio', 'lembreteDiasAntes', 'observacao', 'cor', 'ativa'
];

function hojeIso() {
  return new Date().toISOString().slice(0, 10);
}

export function estadoSyncVazio() {
  return { app: 'MinhasContas', versao: 1, geradoEm: hojeIso(), contas: [], parcelas: [] };
}

function clonarConta(c) {
  return {
    id: Math.trunc(Number(c.id)),
    nome: String(c.nome ?? ''),
    categoria: String(c.categoria ?? 'Outros'),
    tipo: String(c.tipo),
    valorParcela: Number(c.valorParcela) || 0,
    numeroParcelas: Math.max(1, Math.trunc(Number(c.numeroParcelas) || 1)),
    diaVencimento: Math.min(31, Math.max(1, Math.trunc(Number(c.diaVencimento) || 1))),
    dataInicio: Math.trunc(Number(c.dataInicio) || 0),
    lembreteDiasAntes: Math.max(0, Math.trunc(Number(c.lembreteDiasAntes) || 0)),
    observacao: String(c.observacao ?? ''),
    cor: Number(c.cor) || 0xFF1B5E4B,
    ativa: c.ativa !== false
  };
}

function clonarParcela(p) {
  return {
    id: Math.trunc(Number(p.id)),
    contaId: Math.trunc(Number(p.contaId)),
    numero: Math.trunc(Number(p.numero) || 1),
    vencimento: Math.trunc(Number(p.vencimento) || 0),
    valor: Number(p.valor) || 0,
    pago: p.pago === true,
    dataPagamento: p.dataPagamento == null ? null : Math.trunc(Number(p.dataPagamento)),
    valorPago: p.valorPago == null ? null : Number(p.valorPago)
  };
}

function normalizar(raw) {
  const contas = Array.isArray(raw?.contas) ? raw.contas.filter((c) => c && typeof c === 'object').map(clonarConta) : [];
  const ids = new Set(contas.map((c) => c.id));
  const parcelas = Array.isArray(raw?.parcelas)
    ? raw.parcelas.filter((p) => p && typeof p === 'object').map(clonarParcela).filter((p) => ids.has(p.contaId))
    : [];
  return { contas, parcelas };
}

function mesmaConta(a, b) {
  return CAMPOS_CONTA.every((campo) => a[campo] === b[campo]);
}

function mesmoPagamento(a, b) {
  return a.pago === b.pago &&
    a.dataPagamento === b.dataPagamento &&
    a.valorPago === b.valorPago;
}

function agruparParcelasPorConta(parcelas) {
  const mapa = new Map();
  for (const p of parcelas) {
    if (!mapa.has(p.contaId)) mapa.set(p.contaId, new Map());
    mapa.get(p.contaId).set(p.numero, p);
  }
  return mapa;
}

function resultado(contas, parcelas) {
  contas.sort((a, b) => a.id - b.id);
  parcelas.sort((a, b) => a.id - b.id);
  return { app: 'MinhasContas', versao: 1, geradoEm: hojeIso(), contas, parcelas };
}

function criarAlocadores(server, local, base) {
  let maxConta = 0;
  let maxParcela = 0;
  for (const estado of [server, local, base].filter(Boolean)) {
    for (const c of estado.contas) maxConta = Math.max(maxConta, c.id);
    for (const p of estado.parcelas) maxParcela = Math.max(maxParcela, p.id);
  }
  return {
    conta: () => ++maxConta,
    parcela: () => ++maxParcela
  };
}

function aplicarPagamento(alvo, origem) {
  alvo.pago = origem.pago;
  alvo.dataPagamento = origem.dataPagamento;
  alvo.valorPago = origem.valorPago;
}

// Primeira vinculação (sem base): junta os dados locais aos do servidor sem perder nada.
function mesclarPrimeiraVinculacao(server, local, ids) {
  const contas = new Map(server.contas.map((c) => [c.id, c]));
  const parcelas = new Map(server.parcelas.map((p) => [p.id, p]));
  const parcelasServerPorConta = agruparParcelasPorConta(server.parcelas);

  function inserirParcela(contaId, p, forcarNovoId = false) {
    const nova = { ...p, contaId };
    if (forcarNovoId || parcelas.has(nova.id)) nova.id = ids.parcela();
    parcelas.set(nova.id, nova);
    return nova;
  }

  for (const c of local.contas) {
    const existente = contas.get(c.id);
    if (!existente) {
      const novaConta = { ...c };
      contas.set(novaConta.id, novaConta);
      for (const p of local.parcelas.filter((x) => x.contaId === c.id)) {
        inserirParcela(novaConta.id, p, parcelas.has(p.id));
      }
      continue;
    }
    if (mesmaConta(existente, c)) {
      // Mesma conta nos dois lados: combina o status de pagamento por número da parcela.
      const doServidor = parcelasServerPorConta.get(existente.id) || new Map();
      for (const p of local.parcelas.filter((x) => x.contaId === c.id)) {
        const sp = doServidor.get(p.numero);
        if (!sp) {
          const existentes = [...parcelas.values()].filter((x) => x.contaId === existente.id);
          if (!existentes.some((x) => x.numero === p.numero)) {
            inserirParcela(existente.id, p, parcelas.has(p.id));
          }
        } else if (p.pago && !sp.pago) {
          aplicarPagamento(sp, p);
        } else if (p.pago && sp.pago && (p.dataPagamento ?? 0) > (sp.dataPagamento ?? 0)) {
          aplicarPagamento(sp, p);
        }
      }
      continue;
    }
    // Mesmo ID com conteúdo diferente: são contas distintas criadas em cada aparelho.
    const novoId = ids.conta();
    const novaConta = { ...c, id: novoId };
    contas.set(novoId, novaConta);
    for (const p of local.parcelas.filter((x) => x.contaId === c.id)) {
      inserirParcela(novoId, p, true);
    }
  }

  return resultado([...contas.values()], [...parcelas.values()]);
}

// Mesclagem de três vias por conta/parcela. Local = o que este aparelho tem;
// servidor = estado atual na nuvem; base = último estado sincronizado neste aparelho.
function mesclarTresVias(server, local, base, ids) {
  const contas = new Map(server.contas.map((c) => [c.id, c]));
  const parcelas = new Map(server.parcelas.map((p) => [p.id, p]));
  const baseContas = new Map(base.contas.map((c) => [c.id, c]));
  const localContas = new Map(local.contas.map((c) => [c.id, c]));

  const baseParcelasPorConta = agruparParcelasPorConta(base.parcelas);
  const localParcelasPorConta = agruparParcelasPorConta(local.parcelas);

  function removerParcelasDaConta(contaId) {
    for (const [id, p] of [...parcelas]) {
      if (p.contaId === contaId) parcelas.delete(id);
    }
  }

  function inserirParcela(contaId, p, forcarNovoId = false) {
    const nova = { ...p, contaId };
    if (forcarNovoId || parcelas.has(nova.id)) nova.id = ids.parcela();
    parcelas.set(nova.id, nova);
    return nova;
  }

  function mesclarParcelasDaConta(contaId, contaAlterada) {
    const bp = baseParcelasPorConta.get(contaId) || new Map();
    const lp = localParcelasPorConta.get(contaId) || new Map();
    const atuais = [...parcelas.values()].filter((p) => p.contaId === contaId);
    const sp = new Map(atuais.map((p) => [p.numero, p]));
    const numeros = new Set([...bp.keys(), ...lp.keys(), ...sp.keys()]);

    for (const numero of [...numeros].sort((a, b) => a - b)) {
      const b = bp.get(numero);
      const l = lp.get(numero);
      const s = sp.get(numero);

      if (b) {
        if (!l) {
          if (s) parcelas.delete(s.id);
          continue;
        }
        const pagLocalMudou = !mesmoPagamento(l, b);
        const camposMudaram = l.vencimento !== b.vencimento || l.valor !== b.valor;
        if (s) {
          if (contaAlterada || camposMudaram) {
            s.vencimento = l.vencimento;
            s.valor = l.valor;
          }
          if (pagLocalMudou) aplicarPagamento(s, l);
        } else if (contaAlterada || pagLocalMudou || camposMudaram) {
          inserirParcela(contaId, l, parcelas.has(l.id));
        }
        continue;
      }

      // Não existia na base (parcela nova dos dois lados ou gerada por edição de conta).
      if (l) {
        if (s) {
          s.vencimento = l.vencimento;
          s.valor = l.valor;
          if (!s.pago && l.pago) aplicarPagamento(s, l);
        } else {
          inserirParcela(contaId, l, parcelas.has(l.id));
        }
      } else if (s && contaAlterada) {
        parcelas.delete(s.id);
      }
    }
  }

  // Contas excluídas localmente (estavam na base e sumiram do estado local).
  for (const idBase of baseContas.keys()) {
    if (!localContas.has(idBase)) {
      contas.delete(idBase);
      removerParcelasDaConta(idBase);
    }
  }

  for (const c of local.contas) {
    const b = baseContas.get(c.id) || null;
    const existente = contas.get(c.id) || null;

    if (!b) {
      // Conta adicionada localmente desde a última sincronização.
      if (!existente) {
        contas.set(c.id, { ...c });
        for (const p of local.parcelas.filter((x) => x.contaId === c.id)) {
          inserirParcela(c.id, p, parcelas.has(p.id));
        }
      } else if (mesmaConta(existente, c)) {
        // Já existe igual no servidor (ex.: sincronização repetida): só combina pagamentos.
        for (const p of local.parcelas.filter((x) => x.contaId === c.id)) {
          const sp = [...parcelas.values()].find((x) => x.contaId === c.id && x.numero === p.numero);
          if (!sp) inserirParcela(c.id, p, parcelas.has(p.id));
          else if (p.pago && (!sp.pago || (p.dataPagamento ?? 0) > (sp.dataPagamento ?? 0))) aplicarPagamento(sp, p);
        }
      } else {
        // ID igual, conta diferente: criada separadamente em cada aparelho.
        const novoId = ids.conta();
        contas.set(novoId, { ...c, id: novoId });
        for (const p of local.parcelas.filter((x) => x.contaId === c.id)) {
          inserirParcela(novoId, p, true);
        }
      }
      continue;
    }

    const alteradaLocalmente = !mesmaConta(b, c);
    if (!alteradaLocalmente) {
      // Conta em si não mudou aqui; mantém a versão do servidor (se ainda existir)
      // e mescla apenas pagamentos/parcelas.
      if (existente) mesclarParcelasDaConta(c.id, false);
      continue;
    }

    if (existente) {
      // Edição local da conta vence os campos da conta.
      contas.set(c.id, { ...c });
      mesclarParcelasDaConta(c.id, true);
    } else {
      // Servidor excluiu enquanto o aparelho editava: restaura a conta editada localmente.
      contas.set(c.id, { ...c });
      for (const p of local.parcelas.filter((x) => x.contaId === c.id)) {
        inserirParcela(c.id, p, parcelas.has(p.id));
      }
    }
  }

  return resultado([...contas.values()], [...parcelas.values()]);
}

/**
 * Mescla o estado local com o estado atual do servidor.
 * @param {object} server Estado atual na nuvem.
 * @param {object} local Estado deste aparelho.
 * @param {object|null} base Último estado sincronizado neste aparelho (null na primeira vinculação).
 */
export function mesclarEstadoSync(serverRaw, localRaw, baseRaw = null) {
  const server = normalizar(serverRaw);
  const local = normalizar(localRaw);
  const base = baseRaw ? normalizar(baseRaw) : null;
  const ids = criarAlocadores(server, local, base);
  return base ? mesclarTresVias(server, local, base, ids) : mesclarPrimeiraVinculacao(server, local, ids);
}
