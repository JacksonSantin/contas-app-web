// Regras de dados do Minhas Contas — compatíveis com o app Android (Room/SQLite).
// Tudo é puro (sem DOM) para poder ser testado com Node e reaproveitado no navegador.

export const TIPOS = Object.freeze({
  UNICA: 'Única',
  PARCELADA: 'Parcelada',
  RECORRENTE: 'Mensal'
});
export const TIPOS_ORDEM = Object.freeze(['UNICA', 'PARCELADA', 'RECORRENTE']);

export const CATEGORIAS = Object.freeze([
  'Moradia', 'Energia', 'Água', 'Internet', 'Telefone', 'Cartão',
  'Empréstimo', 'Carro', 'Saúde', 'Educação', 'Lazer', 'Assinaturas', 'Outros'
]);

// Mesmos valores ARGB (Long) do app Android.
export const CORES = Object.freeze([
  0xFF1B5E4B, 0xFF2962FF, 0xFFD81B60, 0xFFF4511E,
  0xFF6D4C41, 0xFF7B1FA2, 0xFF00838F, 0xFFF9A825
]);

export const MS_DIA = 86400000;
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const MESES_CURTOS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

const pad2 = (n) => String(n).padStart(2, '0');

// ---------- Datas (epochDay, igual a LocalDate.toEpochDay()) ----------

export function ymdDeEpochDay(day) {
  const d = new Date(day * MS_DIA);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth(), d: d.getUTCDate() };
}

export function epochDayDeYMD(y, m, d) {
  return Math.floor(Date.UTC(y, m, d) / MS_DIA);
}

export function hojeEpochDay() {
  const n = new Date();
  return epochDayDeYMD(n.getFullYear(), n.getMonth(), n.getDate());
}

export function anoMesDeEpochDay(day) {
  const { y, m } = ymdDeEpochDay(day);
  return { y, m };
}

export function anoMesAtual() {
  const n = new Date();
  return { y: n.getFullYear(), m: n.getMonth() };
}

export function somarMeses(ym, delta) {
  const t = ym.y * 12 + ym.m + delta;
  return { y: Math.floor(t / 12), m: ((t % 12) + 12) % 12 };
}

export function mesmoAnoMes(a, b) {
  return a.y === b.y && a.m === b.m;
}

export function ymdParaInput(day) {
  const { y, m, d } = ymdDeEpochDay(day);
  return `${String(y).padStart(4, '0')}-${pad2(m + 1)}-${pad2(d)}`;
}

export function inputParaEpochDay(str) {
  const partes = String(str || '').split('-').map(Number);
  if (partes.length !== 3 || partes.some((n) => !Number.isFinite(n))) return null;
  return epochDayDeYMD(partes[0], partes[1] - 1, partes[2]);
}

/**
 * Reproduz LocalDate.plusMonths(months) + withDayOfMonth(dia limitado ao mês).
 */
export function addMonthsClamped(startEpochDay, months, diaVencimento) {
  const s = ymdDeEpochDay(startEpochDay);
  const t = s.y * 12 + s.m + months;
  const y = Math.floor(t / 12);
  const m = ((t % 12) + 12) % 12;
  const ultimoDia = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  const dia = Math.min(Math.max(1, Number(diaVencimento) || 1), ultimoDia);
  return epochDayDeYMD(y, m, dia);
}

// ---------- Formatação / entrada ----------

const fmtMoeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

export function formatarMoeda(v) {
  return fmtMoeda.format(Number(v) || 0);
}

export function formatarData(day) {
  const { y, m, d } = ymdDeEpochDay(day);
  return `${pad2(d)}/${pad2(m + 1)}/${String(y).padStart(4, '0')}`;
}

export function formatarDataCurta(day) {
  const { m, d } = ymdDeEpochDay(day);
  return `${pad2(d)}/${pad2(m + 1)}`;
}

export function nomeMes(ym, curto = false) {
  const nome = curto ? MESES_CURTOS[ym.m] : MESES[ym.m];
  const cap = nome.charAt(0).toUpperCase() + nome.slice(1);
  return curto ? cap : `${cap} ${ym.y}`;
}

export function parseValor(texto) {
  let s = String(texto ?? '').replace(/R\$/gi, '').replace(/\s/g, '').trim();
  if (!s) return 0;
  if (s.includes(',')) {
    s = s.replace(/\./g, '').replace(/,/g, '.');
  } else if (/^\d{1,3}(\.\d{3})+$/.test(s)) {
    s = s.replace(/\./g, '');
  }
  const v = parseFloat(s);
  return Number.isFinite(v) ? v : 0;
}

export function valorParaInput(v) {
  return (Number(v) || 0).toFixed(2).replace('.', ',');
}

export function corHex(cor) {
  return '#' + (Number(cor) >>> 0).toString(16).padStart(8, '0').slice(-6).toUpperCase();
}

export function hojeIso() {
  const n = new Date();
  return `${n.getFullYear()}-${pad2(n.getMonth() + 1)}-${pad2(n.getDate())}`;
}

// ---------- Estado ----------

export function estadoInicial() {
  return {
    contas: [],
    parcelas: [],
    prefs: {
      notificacoesAtivas: true,
      horaNotificacao: 9,
      tema: 'sistema',
      ultimoAviso: null
    }
  };
}

export function normalizarEstado(raw) {
  const base = estadoInicial();
  if (!raw || typeof raw !== 'object') return base;

  const contas = Array.isArray(raw.contas) ? raw.contas.filter((c) => c && typeof c === 'object').map((c) => ({
    id: Math.trunc(Number(c.id) || 0),
    nome: String(c.nome ?? ''),
    categoria: CATEGORIAS.includes(c.categoria) ? c.categoria : CATEGORIAS[CATEGORIAS.length - 1],
    tipo: Object.prototype.hasOwnProperty.call(TIPOS, c.tipo) ? c.tipo : 'RECORRENTE',
    valorParcela: Number(c.valorParcela) || 0,
    numeroParcelas: Math.max(1, Math.trunc(Number(c.numeroParcelas) || 1)),
    diaVencimento: Math.min(31, Math.max(1, Math.trunc(Number(c.diaVencimento) || 1))),
    dataInicio: Math.trunc(Number(c.dataInicio) || 0),
    lembreteDiasAntes: Math.max(0, Math.trunc(Number(c.lembreteDiasAntes ?? 3) || 0)),
    observacao: String(c.observacao ?? ''),
    cor: Number.isFinite(Number(c.cor)) ? Number(c.cor) : CORES[0],
    ativa: c.ativa !== false
  })) : [];

  const idsContas = new Set(contas.map((c) => c.id));
  const parcelas = Array.isArray(raw.parcelas) ? raw.parcelas.filter((p) => p && typeof p === 'object').map((p) => ({
    id: Math.trunc(Number(p.id) || 0),
    contaId: Math.trunc(Number(p.contaId) || 0),
    numero: Math.trunc(Number(p.numero) || 1),
    vencimento: Math.trunc(Number(p.vencimento) || 0),
    valor: Number(p.valor) || 0,
    pago: p.pago === true,
    dataPagamento: p.dataPagamento == null ? null : Math.trunc(Number(p.dataPagamento)),
    valorPago: p.valorPago == null ? null : Number(p.valorPago)
  })).filter((p) => idsContas.has(p.contaId)) : [];

  const pr = raw.prefs && typeof raw.prefs === 'object' ? raw.prefs : {};
  const prefs = {
    notificacoesAtivas: pr.notificacoesAtivas !== false,
    horaNotificacao: Math.min(23, Math.max(0, Math.trunc(Number(pr.horaNotificacao ?? 9) || 0))),
    tema: ['sistema', 'claro', 'escuro'].includes(pr.tema) ? pr.tema : 'sistema',
    ultimoAviso: typeof pr.ultimoAviso === 'string' ? pr.ultimoAviso : null
  };

  return { contas, parcelas, prefs };
}

// ---------- Operações nas contas ----------

export function proximoId(lista) {
  return lista.reduce((max, item) => Math.max(max, Number(item.id) || 0), 0) + 1;
}

export function gerarParcelas(conta) {
  const qtd = conta.tipo === 'UNICA' ? 1 : conta.tipo === 'PARCELADA' ? Math.max(1, conta.numeroParcelas) : 36;
  const parcelas = [];
  for (let i = 0; i < qtd; i++) {
    parcelas.push({
      id: 0,
      contaId: conta.id,
      numero: i + 1,
      vencimento: addMonthsClamped(conta.dataInicio, i, conta.diaVencimento),
      valor: conta.valorParcela,
      pago: false,
      dataPagamento: null,
      valorPago: null
    });
  }
  return parcelas;
}

export function salvarConta(state, dados) {
  const novo = !dados.id;
  if (novo) {
    const conta = {
      id: proximoId(state.contas),
      nome: dados.nome,
      categoria: dados.categoria,
      tipo: dados.tipo,
      valorParcela: dados.valorParcela,
      numeroParcelas: dados.numeroParcelas,
      diaVencimento: dados.diaVencimento,
      dataInicio: dados.dataInicio,
      lembreteDiasAntes: dados.lembreteDiasAntes,
      observacao: dados.observacao,
      cor: dados.cor,
      ativa: dados.ativa !== false
    };
    state.contas.push(conta);
    let pid = proximoId(state.parcelas);
    for (const p of gerarParcelas(conta)) {
      p.id = pid++;
      state.parcelas.push(p);
    }
    return conta.id;
  }

  const idx = state.contas.findIndex((c) => c.id === dados.id);
  if (idx < 0) return dados.id;
  const conta = {
    ...state.contas[idx],
    ...dados,
    id: dados.id,
    ativa: dados.ativa !== false
  };
  // Mantém o status de pagamento das parcelas já pagas (mesmos números).
  const pagas = new Map(
    state.parcelas
      .filter((p) => p.contaId === conta.id && p.pago)
      .map((p) => [p.numero, p])
  );
  state.contas[idx] = conta;
  state.parcelas = state.parcelas.filter((p) => p.contaId !== conta.id);
  let pid = proximoId(state.parcelas);
  for (const p of gerarParcelas(conta)) {
    p.id = pid++;
    const antiga = pagas.get(p.numero);
    if (antiga) {
      p.pago = true;
      p.dataPagamento = antiga.dataPagamento ?? null;
      p.valorPago = antiga.valorPago ?? null;
    }
    state.parcelas.push(p);
  }
  return conta.id;
}

export function excluirConta(state, contaId) {
  state.contas = state.contas.filter((c) => c.id !== contaId);
  state.parcelas = state.parcelas.filter((p) => p.contaId !== contaId);
}

export function alternarPago(state, parcelaId) {
  const idx = state.parcelas.findIndex((p) => p.id === parcelaId);
  if (idx < 0) return;
  const p = state.parcelas[idx];
  state.parcelas[idx] = p.pago
    ? { ...p, pago: false, dataPagamento: null, valorPago: null }
    : { ...p, pago: true, dataPagamento: hojeEpochDay(), valorPago: p.valor };
}

// ---------- Backup JSON (mesmo formato do app Android) ----------

export function exportarBackup(state, agora = new Date()) {
  const contas = state.contas.map((c) => ({
    id: c.id,
    nome: c.nome,
    categoria: c.categoria,
    tipo: c.tipo,
    valorParcela: c.valorParcela,
    numeroParcelas: c.numeroParcelas,
    diaVencimento: c.diaVencimento,
    dataInicio: c.dataInicio,
    lembreteDiasAntes: c.lembreteDiasAntes,
    observacao: c.observacao,
    cor: c.cor,
    ativa: c.ativa
  }));
  const parcelas = state.parcelas.map((p) => ({
    id: p.id,
    contaId: p.contaId,
    numero: p.numero,
    vencimento: p.vencimento,
    valor: p.valor,
    pago: p.pago,
    dataPagamento: p.dataPagamento ?? null,
    valorPago: p.valorPago ?? null
  }));
  const geradoEm = `${agora.getFullYear()}-${pad2(agora.getMonth() + 1)}-${pad2(agora.getDate())}`;
  return JSON.stringify({ app: 'MinhasContas', versao: 1, geradoEm, contas, parcelas }, null, 2);
}

function numeroObrigatorio(o, campo) {
  const v = Number(o[campo]);
  if (o[campo] === undefined || o[campo] === null || !Number.isFinite(v)) {
    throw new Error(`Campo inválido no backup: ${campo}`);
  }
  return v;
}

export function importarBackupJson(state, json) {
  let raiz;
  try {
    raiz = JSON.parse(json);
  } catch (e) {
    throw new Error('Arquivo não é um backup válido (JSON inválido)');
  }
  if (!raiz || raiz.app !== 'MinhasContas') {
    throw new Error('Arquivo não é um backup do Minhas Contas');
  }
  if (!Array.isArray(raiz.contas) || !Array.isArray(raiz.parcelas)) {
    throw new Error('Arquivo não é um backup do Minhas Contas');
  }

  const contas = raiz.contas.map((o) => {
    if (!o || typeof o !== 'object') throw new Error('Conta inválida no backup');
    const tipo = String(o.tipo);
    if (!Object.prototype.hasOwnProperty.call(TIPOS, tipo)) throw new Error('Tipo de conta inválido no backup');
    if (o.nome === undefined || o.nome === null) throw new Error('Campo inválido no backup: nome');
    if (o.categoria === undefined || o.categoria === null) throw new Error('Campo inválido no backup: categoria');
    return {
      id: Math.trunc(numeroObrigatorio(o, 'id')),
      nome: String(o.nome),
      categoria: String(o.categoria),
      tipo,
      valorParcela: numeroObrigatorio(o, 'valorParcela'),
      numeroParcelas: o.numeroParcelas !== undefined ? Math.trunc(Number(o.numeroParcelas)) : 1,
      diaVencimento: Math.trunc(numeroObrigatorio(o, 'diaVencimento')),
      dataInicio: Math.trunc(numeroObrigatorio(o, 'dataInicio')),
      lembreteDiasAntes: o.lembreteDiasAntes !== undefined ? Math.trunc(Number(o.lembreteDiasAntes)) : 3,
      observacao: o.observacao !== undefined && o.observacao !== null ? String(o.observacao) : '',
      cor: o.cor !== undefined && o.cor !== null ? Number(o.cor) : CORES[0],
      ativa: o.ativa !== undefined ? Boolean(o.ativa) : true
    };
  });

  const parcelas = raiz.parcelas.map((o) => {
    if (!o || typeof o !== 'object') throw new Error('Parcela inválida no backup');
    return {
      id: Math.trunc(numeroObrigatorio(o, 'id')),
      contaId: Math.trunc(numeroObrigatorio(o, 'contaId')),
      numero: Math.trunc(numeroObrigatorio(o, 'numero')),
      vencimento: Math.trunc(numeroObrigatorio(o, 'vencimento')),
      valor: numeroObrigatorio(o, 'valor'),
      pago: o.pago === true,
      dataPagamento: o.dataPagamento === undefined || o.dataPagamento === null ? null : Math.trunc(Number(o.dataPagamento)),
      valorPago: o.valorPago === undefined || o.valorPago === null ? null : Number(o.valorPago)
    };
  });

  state.contas = contas;
  state.parcelas = parcelas;
  return { contas: contas.length, parcelas: parcelas.length };
}

// ---------- Cálculos (espelham ContasViewModel) ----------

function mapaContas(state) {
  return new Map(state.contas.map((c) => [c.id, c]));
}

export function calcularResumo(state, mes) {
  const hoje = hojeEpochDay();
  const contas = mapaContas(state);
  const parcelas = state.parcelas.filter((p) => contas.has(p.contaId));

  const atrasadas = parcelas.filter((p) => !p.pago && p.vencimento < hoje);
  const itens = parcelas
    .filter((p) => mesmoAnoMes(anoMesDeEpochDay(p.vencimento), mes))
    .map((p) => ({ parcela: p, conta: contas.get(p.contaId) }))
    .sort((a, b) => (Number(a.parcela.pago) - Number(b.parcela.pago)) || (a.parcela.vencimento - b.parcela.vencimento));

  const soma = (lista, fn) => lista.reduce((s, x) => s + fn(x), 0);
  const total = soma(itens, (i) => i.parcela.valor);
  const pago = soma(itens.filter((i) => i.parcela.pago), (i) => i.parcela.valor);
  const vencido = soma(itens.filter((i) => !i.parcela.pago && i.parcela.vencimento < hoje), (i) => i.parcela.valor);

  return {
    mes,
    total,
    pago,
    pendente: total - pago,
    vencido,
    atrasadasValor: soma(atrasadas, (p) => p.valor),
    atrasadasQtd: atrasadas.length,
    itens,
    progresso: total > 0 ? pago / total : 0,
    qtdPagas: itens.filter((i) => i.parcela.pago).length
  };
}

export function calcularVisaoGeral(state) {
  const hoje = hojeEpochDay();
  const contas = mapaContas(state);
  const parcelas = state.parcelas.filter((p) => contas.has(p.contaId));
  const divida = parcelas.filter((p) => contas.get(p.contaId).tipo !== 'RECORRENTE');
  const mensais = parcelas.filter((p) => contas.get(p.contaId).tipo === 'RECORRENTE');

  const soma = (lista, fn) => lista.reduce((s, x) => s + fn(x), 0);
  const dividaTotal = soma(divida, (p) => p.valor);
  const dividaPaga = soma(divida.filter((p) => p.pago), (p) => p.valor);
  const contasMensais = new Map();
  for (const p of mensais) contasMensais.set(p.contaId, contas.get(p.contaId));
  const listaMensais = [...contasMensais.values()];
  const mensalPorMes = soma(listaMensais, (c) => c.valorParcela);
  const mensalEmAbertoAteHoje = soma(
    mensais.filter((p) => !p.pago && p.vencimento <= hoje),
    (p) => p.valor
  );

  const dividaRestante = dividaTotal - dividaPaga;
  const dividaParcelasTotal = divida.length;
  const dividaParcelasPagas = divida.filter((p) => p.pago).length;

  return {
    dividaTotal,
    dividaPaga,
    dividaRestante,
    dividaParcelasTotal,
    dividaParcelasPagas,
    dividaParcelasRestantes: dividaParcelasTotal - dividaParcelasPagas,
    qtdContasDivida: new Set(divida.map((p) => p.contaId)).size,
    mensalPorMes,
    qtdContasMensais: listaMensais.length,
    mensalEmAbertoAteHoje,
    progresso: dividaTotal > 0 ? dividaPaga / dividaTotal : 0,
    totalEmAberto: dividaRestante + mensalEmAbertoAteHoje
  };
}

export function normalizarNomeConta(nome) {
  return String(nome ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
}

/**
 * Agrupa as parcelas de um mês pelo nome da conta (ex.: todas as compras da
 * "Loja X" viram uma linha só com o total do mês). Ignora maiúsculas/minúsculas
 * e espaços extras para juntar o mesmo estabelecimento.
 */
export function agruparContasDoMes(itens) {
  const mapa = new Map();
  for (const item of itens || []) {
    const conta = item.conta;
    const parcela = item.parcela;
    const nome = String(conta?.nome ?? '').trim().replace(/\s+/g, ' ') || 'Sem nome';
    const chave = normalizarNomeConta(nome);
    let g = mapa.get(chave);
    if (!g) {
      g = {
        nome,
        total: 0,
        pago: 0,
        pendente: 0,
        cor: conta?.cor ?? CORES[0],
        categoria: conta?.categoria ?? 'Outros',
        _ids: new Set(),
        _idsPagas: new Set()
      };
      mapa.set(chave, g);
    }
    const valor = Number(parcela?.valor) || 0;
    g.total += valor;
    if (parcela?.pago) {
      g.pago += valor;
      g._idsPagas.add(conta?.id);
    } else {
      g.pendente += valor;
    }
    g._ids.add(conta?.id);
  }
  return [...mapa.values()]
    .map(({ _ids, _idsPagas, ...g }) => ({
      ...g,
      qtdContas: _ids.size,
      qtdPagas: _idsPagas.size
    }))
    .sort((a, b) => (b.total - a.total) || a.nome.localeCompare(b.nome, 'pt-BR', { sensitivity: 'base' }));
}

export function parcelasDaConta(state, contaId) {
  return state.parcelas
    .filter((p) => p.contaId === contaId)
    .sort((a, b) => a.numero - b.numero);
}

/**
 * Pendências que geram lembrete, igual ao LembreteWorker do Android:
 * contas já vencidas + contas vencendo nos próximos 31 dias dentro do prazo
 * de lembrete configurado em cada conta.
 */
export function pendentesParaLembrete(state) {
  const hoje = hojeEpochDay();
  const contas = mapaContas(state);
  const abertas = state.parcelas
    .filter((p) => contas.has(p.contaId) && !p.pago)
    .sort((a, b) => a.vencimento - b.vencimento);

  const vencidas = abertas.filter((p) => p.vencimento < hoje);
  const proximas = abertas.filter((p) => {
    const c = contas.get(p.contaId);
    const dias = p.vencimento - hoje;
    return p.vencimento >= hoje && dias <= 31 && dias <= c.lembreteDiasAntes;
  });

  const vistos = new Set();
  const resultado = [];
  for (const p of [...vencidas, ...proximas]) {
    if (vistos.has(p.id)) continue;
    vistos.add(p.id);
    resultado.push({ parcela: p, conta: contas.get(p.contaId) });
  }
  return resultado;
}

export function tituloLembrete(item, hoje = hojeEpochDay()) {
  const dias = item.parcela.vencimento - hoje;
  if (dias < 0) return `⚠️ Conta atrasada: ${item.conta.nome}`;
  if (dias === 0) return `📅 Vence hoje: ${item.conta.nome}`;
  if (dias === 1) return `⏰ Vence amanhã: ${item.conta.nome}`;
  return `⏰ Vence em ${dias} dias: ${item.conta.nome}`;
}

export function textoLembrete(item) {
  let texto = `${formatarMoeda(item.parcela.valor)} • vencimento ${formatarData(item.parcela.vencimento)}`;
  if (item.conta.tipo === 'PARCELADA') {
    texto += ` • parcela ${item.parcela.numero}/${item.conta.numeroParcelas}`;
  }
  return texto;
}
