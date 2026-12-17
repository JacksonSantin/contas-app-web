import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import * as core from '../site/js/core.js';

// ---------- helpers ----------

const ym = (y, m, d) => core.epochDayDeYMD(y, m, d);
const COR_ARGB_VERDE = 0xff1b5e4b; // 4279983691

function contaBase(over = {}) {
  return {
    id: 0,
    nome: 'Conta',
    categoria: 'Moradia',
    tipo: 'UNICA',
    valorParcela: 100,
    numeroParcelas: 1,
    diaVencimento: 10,
    dataInicio: ym(2026, 0, 10),
    lembreteDiasAntes: 3,
    observacao: '',
    cor: core.CORES[0],
    ativa: true,
    ...over
  };
}

function estadoDe({ contas = [], parcelas = [] }) {
  return {
    contas: contas.map((c) => contaBase(c)),
    parcelas: parcelas.map((p, i) => ({
      id: 1000 + i,
      contaId: 0,
      numero: 1,
      vencimento: 0,
      valor: 100,
      pago: false,
      dataPagamento: null,
      valorPago: null,
      ...p
    }))
  };
}

// ---------- datas ----------

describe('datas (epochDay igual ao LocalDate do Android)', () => {
  test('converte entre ymd e epochDay', () => {
    assert.equal(core.epochDayDeYMD(1970, 0, 1), 0);
    assert.deepEqual(core.ymdDeEpochDay(0), { y: 1970, m: 0, d: 1 });
    const dias = [ym(2024, 1, 29), ym(2026, 11, 16), ym(2030, 6, 4)];
    for (const dia of dias) {
      const { y, m, d } = core.ymdDeEpochDay(dia);
      assert.equal(core.epochDayDeYMD(y, m, d), dia);
    }
    assert.equal(core.ymdParaInput(ym(2026, 11, 5)), '2026-12-05');
    assert.equal(core.inputParaEpochDay('2026-12-05'), ym(2026, 11, 5));
    assert.equal(core.inputParaEpochDay(''), null);
    assert.equal(core.inputParaEpochDay('2026-12'), null);
  });

  test('addMonthsClamped limita o dia ao último dia do mês', () => {
    const inicio = ym(2026, 0, 31); // 31/01/2026
    assert.equal(core.addMonthsClamped(inicio, 0, 31), ym(2026, 0, 31));
    assert.equal(core.addMonthsClamped(inicio, 1, 31), ym(2026, 1, 28)); // fev/2026
    assert.equal(core.addMonthsClamped(inicio, 2, 31), ym(2026, 2, 31)); // mar/2026
    assert.equal(core.addMonthsClamped(inicio, 3, 31), ym(2026, 3, 30)); // abr/2026
    assert.equal(core.addMonthsClamped(ym(2024, 0, 31), 1, 31), ym(2024, 1, 29)); // bissexto
    assert.equal(core.addMonthsClamped(ym(2026, 10, 15), 3, 15), ym(2027, 1, 15)); // vira o ano
    assert.equal(core.addMonthsClamped(ym(2026, 0, 10), 1, 31), ym(2026, 1, 28)); // dia 31 em conta começando dia 10
    assert.equal(core.addMonthsClamped(ym(2026, 0, 10), 0, 0), ym(2026, 0, 1)); // dia mínimo 1
  });

  test('somarMeses, anoMes e nomeMes', () => {
    assert.deepEqual(core.somarMeses({ y: 2026, m: 0 }, -1), { y: 2025, m: 11 });
    assert.deepEqual(core.somarMeses({ y: 2026, m: 11 }, 1), { y: 2027, m: 0 });
    assert.deepEqual(core.somarMeses({ y: 2026, m: 5 }, -18), { y: 2024, m: 11 });
    assert.deepEqual(core.anoMesDeEpochDay(ym(2026, 11, 31)), { y: 2026, m: 11 });
    assert.equal(core.mesmoAnoMes({ y: 2026, m: 3 }, { y: 2026, m: 3 }), true);
    assert.equal(core.mesmoAnoMes({ y: 2026, m: 3 }, { y: 2027, m: 3 }), false);
    assert.equal(core.nomeMes({ y: 2026, m: 11 }), 'Dezembro 2026');
    assert.equal(core.nomeMes({ y: 2026, m: 2 }), 'Março 2026');
    assert.equal(core.nomeMes({ y: 2026, m: 0 }), 'Janeiro 2026');
    assert.equal(core.nomeMes({ y: 2026, m: 2 }, true), 'Mar');
    assert.equal(core.nomeMes({ y: 2026, m: 11 }, true), 'Dez');
    assert.deepEqual(core.anoMesAtual(), core.anoMesDeEpochDay(core.hojeEpochDay()));
    assert.match(core.hojeIso(), /^\d{4}-\d{2}-\d{2}$/);
  });
});

// ---------- formatação e entrada ----------

describe('formatação e entrada de valores', () => {
  test('parseValor aceita formatos brasileiros e decimais com ponto', () => {
    assert.equal(core.parseValor('R$ 1.234,56'), 1234.56);
    assert.equal(core.parseValor('180,5'), 180.5);
    assert.equal(core.parseValor(' 99,90 '), 99.9);
    assert.equal(core.parseValor('1.234'), 1234);
    assert.equal(core.parseValor('1.234.567'), 1234567);
    assert.equal(core.parseValor('12.50'), 12.5);
    assert.equal(core.parseValor('1234.56'), 1234.56);
    assert.equal(core.parseValor(''), 0);
    assert.equal(core.parseValor('abc'), 0);
    assert.equal(core.parseValor(null), 0);
  });

  test('formatação de moeda, data e cor', () => {
    assert.match(core.formatarMoeda(1234.5), /^R\$\s1\.234,50$/);
    assert.match(core.formatarMoeda(0), /^R\$\s0,00$/);
    assert.equal(core.valorParaInput(1234.5), '1234,50');
    assert.equal(core.valorParaInput(12), '12,00');
    assert.equal(core.formatarData(ym(2026, 11, 5)), '05/12/2026');
    assert.equal(core.formatarDataCurta(ym(2026, 11, 5)), '05/12');
    assert.equal(core.corHex(COR_ARGB_VERDE), '#1B5E4B');
    assert.equal(core.corHex(core.CORES[0]), '#1B5E4B');
  });
});

// ---------- contas e parcelas ----------

describe('salvarConta: geração de parcelas', () => {
  test('RECORRENTE gera 36 parcelas mensais seguidas', () => {
    const st = core.estadoInicial();
    const id = core.salvarConta(st, contaBase({
      nome: 'Aluguel',
      categoria: 'Moradia',
      tipo: 'RECORRENTE',
      valorParcela: 1200,
      numeroParcelas: 1,
      diaVencimento: 31,
      dataInicio: ym(2026, 0, 31),
      lembreteDiasAntes: 4,
      observacao: 'imóvel',
      cor: core.CORES[3]
    }));
    assert.equal(id, 1);
    assert.equal(st.contas.length, 1);
    assert.equal(st.parcelas.length, 36);

    const ps = st.parcelas;
    assert.deepEqual(ps.map((p) => p.id), Array.from({ length: 36 }, (_, i) => i + 1));
    assert.deepEqual(ps.map((p) => p.numero), Array.from({ length: 36 }, (_, i) => i + 1));
    assert.ok(ps.every((p) => p.contaId === 1 && p.valor === 1200 && p.pago === false && p.dataPagamento === null && p.valorPago === null));
    assert.deepEqual(ps.slice(0, 4).map((p) => p.vencimento), [
      ym(2026, 0, 31), ym(2026, 1, 28), ym(2026, 2, 31), ym(2026, 3, 30)
    ]);
    assert.deepEqual(ps.slice(0, 3).map((p) => core.ymdDeEpochDay(p.vencimento)), [
      { y: 2026, m: 0, d: 31 }, { y: 2026, m: 1, d: 28 }, { y: 2026, m: 2, d: 31 }
    ]);
  });

  test('UNICA gera 1 parcela; PARCELADA gera numeroParcelas (mínimo 1)', () => {
    const st = core.estadoInicial();
    const idUnica = core.salvarConta(st, contaBase({ nome: 'IPTU', tipo: 'UNICA', numeroParcelas: 12, valorParcela: 600, diaVencimento: 20, dataInicio: ym(2026, 11, 20) }));
    assert.equal(idUnica, 1);
    assert.equal(st.parcelas.filter((p) => p.contaId === idUnica).length, 1);
    assert.equal(st.parcelas[0].vencimento, ym(2026, 11, 20));
    assert.equal(st.parcelas[0].numero, 1);

    const idParcelada = core.salvarConta(st, contaBase({ nome: 'Sofá', tipo: 'PARCELADA', numeroParcelas: 5, valorParcela: 200, diaVencimento: 10, dataInicio: ym(2026, 0, 10) }));
    assert.equal(idParcelada, 2);
    const ps = st.parcelas.filter((p) => p.contaId === idParcelada);
    assert.equal(ps.length, 5);
    assert.deepEqual(ps.map((p) => p.numero), [1, 2, 3, 4, 5]);
    assert.deepEqual(ps.map((p) => p.vencimento), [0, 1, 2, 3, 4].map((i) => ym(2026, i, 10)));
    assert.ok(ps.every((p) => p.valor === 200 && p.contaId === idParcelada));
    // ids das parcelas continuam depois das anteriores
    assert.equal(ps[0].id, 2);
    assert.equal(ps[4].id, 6);

    const idMin = core.salvarConta(st, contaBase({ nome: 'Zero', tipo: 'PARCELADA', numeroParcelas: 0 }));
    assert.equal(st.parcelas.filter((p) => p.contaId === idMin).length, 1);
  });
});

describe('editar e excluir conta', () => {
  test('editar preserva pagamentos por número, com valores e datas antigos', () => {
    const st = core.estadoInicial();
    const id = core.salvarConta(st, contaBase({
      nome: 'Sofá', tipo: 'PARCELADA', valorParcela: 100, numeroParcelas: 3,
      diaVencimento: 10, dataInicio: ym(2026, 0, 10), lembreteDiasAntes: 5
    }));
    const p2 = st.parcelas.find((p) => p.contaId === id && p.numero === 2);
    core.alternarPago(st, p2.id);
    const pagoAntes = { ...st.parcelas.find((p) => p.id === p2.id) };

    core.salvarConta(st, { ...st.contas[0], valorParcela: 150, numeroParcelas: 4, observacao: 'sala' });
    assert.equal(st.contas.length, 1);
    assert.equal(st.contas[0].valorParcela, 150);
    assert.equal(st.contas[0].observacao, 'sala');
    const ps = st.parcelas.filter((p) => p.contaId === id).sort((a, b) => a.numero - b.numero);
    assert.equal(ps.length, 4);
    assert.deepEqual(ps.map((p) => p.numero), [1, 2, 3, 4]);
    assert.ok(ps.every((p) => p.valor === 150));
    assert.equal(ps[1].pago, true);
    assert.equal(ps[1].valorPago, pagoAntes.valorPago);
    assert.equal(ps[1].dataPagamento, pagoAntes.dataPagamento);
    assert.deepEqual(ps.map((p) => p.pago), [false, true, false, false]);

    // reduzir para 1 parcela descarta o pagamento da parcela 2
    core.salvarConta(st, { ...st.contas[0], numeroParcelas: 1 });
    const ps2 = st.parcelas.filter((p) => p.contaId === id);
    assert.equal(ps2.length, 1);
    assert.equal(ps2[0].numero, 1);
    assert.equal(ps2[0].pago, false);
    assert.equal(ps2[0].valorPago, null);
  });

  test('editar id inexistente não altera o estado', () => {
    const st = core.estadoInicial();
    core.salvarConta(st, contaBase({ nome: 'Luz', id: 0 }));
    const antes = structuredClone(st);
    assert.equal(core.salvarConta(st, contaBase({ id: 999, nome: 'Fantasma' })), 999);
    assert.deepEqual(st, antes);
  });

  test('alternarPago marca e desmarca; excluirConta remove em cascata', () => {
    const st = core.estadoInicial();
    const a = core.salvarConta(st, contaBase({ nome: 'A', tipo: 'PARCELADA', numeroParcelas: 2 }));
    const b = core.salvarConta(st, contaBase({ nome: 'B', tipo: 'UNICA' }));
    const pa = st.parcelas.find((p) => p.contaId === a);
    const hoje = core.hojeEpochDay();

    core.alternarPago(st, pa.id);
    assert.deepEqual(
      (({ pago, dataPagamento, valorPago }) => ({ pago, dataPagamento, valorPago }))(st.parcelas.find((p) => p.id === pa.id)),
      { pago: true, dataPagamento: hoje, valorPago: pa.valor }
    );
    core.alternarPago(st, pa.id);
    assert.deepEqual(
      (({ pago, dataPagamento, valorPago }) => ({ pago, dataPagamento, valorPago }))(st.parcelas.find((p) => p.id === pa.id)),
      { pago: false, dataPagamento: null, valorPago: null }
    );
    const antes = structuredClone(st);
    core.alternarPago(st, 123456);
    assert.deepEqual(st, antes);

    core.excluirConta(st, a);
    assert.deepEqual(st.contas.map((c) => c.id), [b]);
    assert.ok(st.parcelas.every((p) => p.contaId === b));
    assert.equal(st.parcelas.length, 1);
  });
});

// ---------- backup ----------

describe('backup JSON compatível com o app Android', () => {
  function estadoExemplo() {
    const st = core.estadoInicial();
    const id1 = core.salvarConta(st, contaBase({
      nome: 'Geladeira', categoria: 'Cartão', tipo: 'PARCELADA', valorParcela: 250.5,
      numeroParcelas: 6, diaVencimento: 5, dataInicio: ym(2026, 9, 5),
      lembreteDiasAntes: 5, observacao: 'Loja X', cor: core.CORES[2]
    }));
    core.salvarConta(st, contaBase({
      nome: 'Luz', categoria: 'Energia', tipo: 'RECORRENTE', valorParcela: 180.5,
      numeroParcelas: 1, diaVencimento: 16, dataInicio: ym(2026, 11, 16),
      lembreteDiasAntes: 3, observacao: '', cor: core.CORES[0]
    }));
    const p = st.parcelas.find((x) => x.contaId === id1 && x.numero === 2);
    core.alternarPago(st, p.id);
    return st;
  }

  test('exporta exatamente os campos e a ordem do Android', () => {
    const st = estadoExemplo();
    const json = core.exportarBackup(st, new Date(2026, 11, 16));
    const raiz = JSON.parse(json);

    assert.deepEqual(Object.keys(raiz), ['app', 'versao', 'geradoEm', 'contas', 'parcelas']);
    assert.equal(raiz.app, 'MinhasContas');
    assert.equal(raiz.versao, 1);
    assert.equal(raiz.geradoEm, '2026-12-16');
    assert.equal(raiz.contas.length, 2);
    assert.equal(raiz.parcelas.length, 42); // 6 + 36

    assert.deepEqual(Object.keys(raiz.contas[0]), [
      'id', 'nome', 'categoria', 'tipo', 'valorParcela', 'numeroParcelas', 'diaVencimento',
      'dataInicio', 'lembreteDiasAntes', 'observacao', 'cor', 'ativa'
    ]);
    assert.deepEqual(Object.keys(raiz.parcelas[0]), [
      'id', 'contaId', 'numero', 'vencimento', 'valor', 'pago', 'dataPagamento', 'valorPago'
    ]);

    const gel = raiz.contas[0];
    assert.deepEqual(gel, {
      id: 1, nome: 'Geladeira', categoria: 'Cartão', tipo: 'PARCELADA', valorParcela: 250.5,
      numeroParcelas: 6, diaVencimento: 5, dataInicio: ym(2026, 9, 5), lembreteDiasAntes: 5,
      observacao: 'Loja X', cor: 0xffd81b60, ativa: true
    });
    assert.equal(raiz.contas[1].cor, COR_ARGB_VERDE); // Long ARGB, como no Android

    const paga = raiz.parcelas.find((p) => p.pago);
    assert.equal(paga.numero, 2);
    assert.equal(paga.valorPago, 250.5);
    assert.equal(paga.dataPagamento, core.hojeEpochDay());
    const aberta = raiz.parcelas.find((p) => !p.pago);
    assert.equal(aberta.dataPagamento, null);
    assert.equal(aberta.valorPago, null);
  });

  test('roundtrip: exportar e importar mantém os dados idênticos', () => {
    const st = estadoExemplo();
    const json = core.exportarBackup(st, new Date(2026, 11, 16));
    const destino = core.estadoInicial();
    // simula dados antigos que serão substituídos
    core.salvarConta(destino, contaBase({ nome: 'Antiga' }));
    const res = core.importarBackupJson(destino, json);
    assert.deepEqual(res, { contas: 2, parcelas: 42 });
    assert.deepEqual(destino.contas, st.contas);
    assert.deepEqual(destino.parcelas, st.parcelas);
  });

  test('importa backup no formato gerado pelo Android (JSONObject.toString(2))', () => {
    const backupAndroid = `{
  "app": "MinhasContas",
  "versao": 1,
  "geradoEm": "2026-12-16",
  "contas": [
    {
      "id": 7,
      "nome": "Internet",
      "categoria": "Internet",
      "tipo": "RECORRENTE",
      "valorParcela": 99.9,
      "numeroParcelas": 1,
      "diaVencimento": 12,
      "dataInicio": 20465,
      "lembreteDiasAntes": 4,
      "observacao": "Fibra 500MB",
      "cor": 4280902399,
      "ativa": true
    }
  ],
  "parcelas": [
    {
      "id": 70,
      "contaId": 7,
      "numero": 1,
      "vencimento": 20465,
      "valor": 99.9,
      "pago": true,
      "dataPagamento": 20460,
      "valorPago": 99.9
    },
    {
      "id": 71,
      "contaId": 7,
      "numero": 2,
      "vencimento": 20495,
      "valor": 99.9,
      "pago": false,
      "dataPagamento": null,
      "valorPago": null
    }
  ]
}`;
    const st = core.estadoInicial();
    const res = core.importarBackupJson(st, backupAndroid);
    assert.deepEqual(res, { contas: 1, parcelas: 2 });
    assert.equal(st.contas[0].nome, 'Internet');
    assert.equal(st.contas[0].cor, 4280902399);
    assert.equal(st.contas[0].tipo, 'RECORRENTE');
    assert.equal(st.parcelas[0].pago, true);
    assert.equal(st.parcelas[0].dataPagamento, 20460);
    assert.equal(st.parcelas[1].pago, false);
    assert.equal(st.parcelas[1].dataPagamento, null);

    // e o que o site exporta a partir desse backup tem os mesmos dados que o Android gravou
    const reexportado = JSON.parse(core.exportarBackup(st, new Date(2026, 11, 16)));
    assert.deepEqual(reexportado.contas, JSON.parse(backupAndroid).contas);
    assert.deepEqual(reexportado.parcelas, JSON.parse(backupAndroid).parcelas);
  });

  test('campos opcionais usam os mesmos padrões do Android', () => {
    const minimo = JSON.stringify({
      app: 'MinhasContas', versao: 1, geradoEm: '2026-01-01',
      contas: [{ id: 3, nome: 'Mínima', categoria: 'Outros', tipo: 'UNICA', valorParcela: 10, diaVencimento: 1, dataInicio: 20500 }],
      parcelas: [{ id: 9, contaId: 3, numero: 1, vencimento: 20500, valor: 10 }]
    });
    const st = core.estadoInicial();
    core.importarBackupJson(st, minimo);
    assert.equal(st.contas[0].numeroParcelas, 1);
    assert.equal(st.contas[0].lembreteDiasAntes, 3);
    assert.equal(st.contas[0].observacao, '');
    assert.equal(st.contas[0].cor, core.CORES[0]);
    assert.equal(st.contas[0].ativa, true);
    assert.equal(st.parcelas[0].pago, false);
    assert.equal(st.parcelas[0].dataPagamento, null);
    assert.equal(st.parcelas[0].valorPago, null);
  });

  test('arquivos inválidos geram erro e não alteram os dados atuais', () => {
    const st = estadoExemplo();
    const antes = structuredClone(st);
    const casos = [
      ['{oops', /não é um backup válido/],
      ['null', /não é um backup do Minhas Contas/],
      ['{"app":"Outro","contas":[],"parcelas":[]}', /não é um backup do Minhas Contas/],
      ['{"app":"MinhasContas"}', /não é um backup do Minhas Contas/],
      ['{"app":"MinhasContas","contas":{},"parcelas":[]}', /não é um backup do Minhas Contas/],
      ['{"app":"MinhasContas","contas":[{"id":1,"nome":"X","categoria":"Outros","tipo":"INVALIDO","valorParcela":1,"diaVencimento":1,"dataInicio":1}],"parcelas":[]}', /Tipo de conta inválido/],
      ['{"app":"MinhasContas","contas":[{"id":1,"categoria":"Outros","tipo":"UNICA","valorParcela":1,"diaVencimento":1,"dataInicio":1}],"parcelas":[]}', /Campo inválido no backup: nome/],
      ['{"app":"MinhasContas","contas":[{"id":1,"nome":"X","categoria":"Outros","tipo":"UNICA","valorParcela":1,"dataInicio":1}],"parcelas":[]}', /Campo inválido no backup: diaVencimento/],
      ['{"app":"MinhasContas","contas":[{"id":1,"nome":"X","categoria":"Outros","tipo":"UNICA","valorParcela":"abc","diaVencimento":1,"dataInicio":1}],"parcelas":[]}', /Campo inválido no backup: valorParcela/],
      ['{"app":"MinhasContas","contas":[],"parcelas":[{"id":1,"contaId":1,"numero":1,"vencimento":1}]}', /Campo inválido no backup: valor/]
    ];
    for (const [json, erro] of casos) {
      assert.throws(() => core.importarBackupJson(st, json), erro, json);
      assert.deepEqual(st, antes, `estado alterado por ${json}`);
    }
  });
});

// ---------- estado local ----------

describe('normalizarEstado (dados do localStorage)', () => {
  test('estado ausente ou inválido vira o estado inicial', () => {
    assert.deepEqual(core.normalizarEstado(null), core.estadoInicial());
    assert.deepEqual(core.normalizarEstado('nada'), core.estadoInicial());
    assert.deepEqual(core.normalizarEstado({}), core.estadoInicial());
  });

  test('descarta parcelas órfãs e corrige preferências', () => {
    const bruto = {
      contas: [
        { id: 1, nome: 'X', categoria: 'Categoria Nova', tipo: 'DESCONHECIDO', valorParcela: '12.5', numeroParcelas: 0, diaVencimento: 99, dataInicio: 100, lembreteDiasAntes: -5, cor: 'abc' },
        null
      ],
      parcelas: [
        { id: 10, contaId: 1, numero: 1, vencimento: 100, valor: 12.5, pago: true, dataPagamento: 101, valorPago: 12.5 },
        { id: 11, contaId: 2, numero: 1, vencimento: 100, valor: 5, pago: false }
      ],
      prefs: { notificacoesAtivas: false, horaNotificacao: 99, tema: 'azul', ultimoAviso: '2026-12-16' }
    };
    const st = core.normalizarEstado(bruto);
    assert.equal(st.contas.length, 1);
    assert.equal(st.contas[0].categoria, 'Outros');
    assert.equal(st.contas[0].tipo, 'RECORRENTE');
    assert.equal(st.contas[0].numeroParcelas, 1);
    assert.equal(st.contas[0].diaVencimento, 31);
    assert.equal(st.contas[0].lembreteDiasAntes, 0);
    assert.equal(st.contas[0].cor, core.CORES[0]);
    assert.equal(st.parcelas.length, 1);
    assert.equal(st.parcelas[0].pago, true);
    assert.equal(st.parcelas[0].dataPagamento, 101);
    assert.equal(st.parcelas[0].valorPago, 12.5);
    assert.deepEqual(st.prefs, {
      notificacoesAtivas: false, horaNotificacao: 23, tema: 'sistema', ultimoAviso: '2026-12-16'
    });
    const st2 = core.normalizarEstado({ prefs: { horaNotificacao: -3, tema: 'escuro', notificacoesAtivas: true } });
    assert.equal(st2.prefs.horaNotificacao, 0);
    assert.equal(st2.prefs.tema, 'escuro');
    assert.equal(st2.prefs.notificacoesAtivas, true);
    assert.equal(st2.prefs.ultimoAviso, null);
  });
});

// ---------- cálculos ----------

describe('cálculos (ContasViewModel)', () => {
  const hoje = core.hojeEpochDay();
  const mesAtual = core.anoMesDeEpochDay(hoje);
  const mesAnterior = core.somarMeses(mesAtual, -1);
  const mesSeguinte = core.somarMeses(mesAtual, 1);
  const ultimoDia = (m) => new Date(Date.UTC(m.y, m.m + 1, 0)).getUTCDate();
  const diaDoMes = (m, d) => core.epochDayDeYMD(m.y, m.m, Math.min(d, ultimoDia(m)));

  test('resumo do mês: totais, vencido, atrasadas e ordenação', () => {
    const st = estadoDe({
      contas: [
        { id: 1, nome: 'IPTU', tipo: 'UNICA', valorParcela: 100 },
        { id: 2, nome: 'Luz', tipo: 'UNICA', valorParcela: 50 },
        { id: 3, nome: 'Água', tipo: 'RECORRENTE', valorParcela: 30 }
      ],
      parcelas: [
        { id: 1, contaId: 1, vencimento: diaDoMes(mesAnterior, 28), valor: 100 },
        { id: 2, contaId: 2, vencimento: diaDoMes(mesAnterior, 15), valor: 50, pago: true, dataPagamento: diaDoMes(mesAnterior, 14), valorPago: 50 },
        { id: 3, contaId: 3, vencimento: diaDoMes(mesAnterior, 5), valor: 30 },
        // parcela órfã não deve contar em nada
        { id: 4, contaId: 99, vencimento: diaDoMes(mesAnterior, 1), valor: 999 },
        // parcela do mês seguinte não entra no resumo do mês anterior
        { id: 5, contaId: 1, vencimento: diaDoMes(mesSeguinte, 1), valor: 777 }
      ]
    });

    const r = core.calcularResumo(st, mesAnterior);
    assert.equal(r.mes, mesAnterior);
    assert.equal(r.total, 180);
    assert.equal(r.pago, 50);
    assert.equal(r.pendente, 130);
    assert.equal(r.vencido, 130);
    assert.equal(r.atrasadasValor, 130);
    assert.equal(r.atrasadasQtd, 2);
    assert.equal(r.qtdPagas, 1);
    assert.ok(Math.abs(r.progresso - 50 / 180) < 1e-12);
    // não pagas primeiro (por vencimento), pagas depois
    assert.deepEqual(r.itens.map((i) => i.parcela.id), [3, 1, 2]);
    assert.deepEqual(r.itens.map((i) => i.conta.nome), ['Água', 'IPTU', 'Luz']);

    // mês vazio: atrasadas continuam sendo de qualquer mês
    const vazio = core.calcularResumo(st, mesSeguinte);
    assert.equal(vazio.total, 777);
    assert.equal(vazio.pago, 0);
    assert.equal(vazio.vencido, 0);
    assert.equal(vazio.atrasadasQtd, 2);
    assert.equal(vazio.atrasadasValor, 130);
    assert.equal(vazio.itens.length, 1);

    const mesSemNada = core.somarMeses(mesSeguinte, 24);
    const nada = core.calcularResumo(st, mesSemNada);
    assert.equal(nada.total, 0);
    assert.equal(nada.pago, 0);
    assert.equal(nada.pendente, 0);
    assert.equal(nada.vencido, 0);
    assert.equal(nada.progresso, 0);
    assert.deepEqual(nada.itens, []);
    assert.equal(nada.atrasadasQtd, 2);
  });

  test('visão geral: dívida exclui recorrentes e mensais entram à parte', () => {
    const st = estadoDe({
      contas: [
        { id: 1, nome: 'Notebook', tipo: 'PARCELADA', valorParcela: 100 },
        { id: 2, nome: 'Curso', tipo: 'UNICA', valorParcela: 200 },
        { id: 3, nome: 'Internet', tipo: 'RECORRENTE', valorParcela: 50 },
        { id: 4, nome: 'Academia', tipo: 'RECORRENTE', valorParcela: 70 }
      ],
      parcelas: [
        { id: 11, contaId: 1, numero: 1, vencimento: hoje - 10, valor: 100, pago: true, dataPagamento: hoje - 10, valorPago: 100 },
        { id: 12, contaId: 1, numero: 2, vencimento: hoje - 1, valor: 100 },
        { id: 13, contaId: 1, numero: 3, vencimento: hoje + 10, valor: 100 },
        { id: 21, contaId: 2, numero: 1, vencimento: hoje + 5, valor: 200 },
        { id: 31, contaId: 3, numero: 1, vencimento: hoje - 1, valor: 50 },
        { id: 32, contaId: 3, numero: 2, vencimento: hoje, valor: 50, pago: true, dataPagamento: hoje, valorPago: 50 },
        { id: 33, contaId: 3, numero: 3, vencimento: hoje + 30, valor: 50 },
        { id: 41, contaId: 4, numero: 1, vencimento: hoje, valor: 70 },
        { id: 42, contaId: 4, numero: 2, vencimento: hoje + 31, valor: 70 },
        { id: 99, contaId: 99, numero: 1, vencimento: hoje, valor: 999 }
      ]
    });
    const g = core.calcularVisaoGeral(st);
    assert.equal(g.dividaTotal, 500);
    assert.equal(g.dividaPaga, 100);
    assert.equal(g.dividaRestante, 400);
    assert.equal(g.dividaParcelasTotal, 4);
    assert.equal(g.dividaParcelasPagas, 1);
    assert.equal(g.dividaParcelasRestantes, 3);
    assert.equal(g.qtdContasDivida, 2);
    assert.ok(Math.abs(g.progresso - 0.2) < 1e-12);
    assert.equal(g.qtdContasMensais, 2);
    assert.equal(g.mensalPorMes, 120);
    assert.equal(g.mensalEmAbertoAteHoje, 120); // 50 vencendo ontem + 70 vencendo hoje
    assert.equal(g.totalEmAberto, 520);

    const vazio = core.calcularVisaoGeral(core.estadoInicial());
    assert.equal(vazio.dividaTotal, 0);
    assert.equal(vazio.progresso, 0);
    assert.equal(vazio.qtdContasMensais, 0);
    assert.equal(vazio.totalEmAberto, 0);
  });

  test('parcelasDaConta ordena por número', () => {
    const st = core.estadoInicial();
    const id = core.salvarConta(st, contaBase({ nome: 'Moto', tipo: 'PARCELADA', numeroParcelas: 4 }));
    st.parcelas.reverse();
    assert.deepEqual(core.parcelasDaConta(st, id).map((p) => p.numero), [1, 2, 3, 4]);
    assert.deepEqual(core.parcelasDaConta(st, 999), []);
  });
});

// ---------- lembretes ----------

describe('agrupamento dos gráficos por conta/estabelecimento', () => {
  const item = (id, nome, valor, pago, extra = {}) => ({
    conta: {
      id,
      nome,
      categoria: extra.categoria ?? 'Outros',
      cor: extra.cor ?? core.CORES[(id - 1) % core.CORES.length]
    },
    parcela: { id: id * 10, contaId: id, valor, pago }
  });

  test('junta contas com o mesmo nome ignorando caixa e espaços', () => {
    assert.equal(core.normalizarNomeConta('  Loja   X  '), 'loja x');
    const g = core.agruparContasDoMes([
      item(1, 'Loja X', 100, true, { cor: core.CORES[0], categoria: 'Lazer' }),
      item(2, '  loja   x ', 50, false, { cor: core.CORES[1] }),
      item(3, 'Padaria', 40, false),
      item(4, 'LOJA X', 25, true),
      item(5, 'Loja X', 75, false)
    ]);

    assert.deepEqual(g.map((x) => x.nome), ['Loja X', 'Padaria']);
    const loja = g[0];
    assert.equal(loja.total, 250);
    assert.equal(loja.pago, 125);
    assert.equal(loja.pendente, 125);
    assert.equal(loja.qtdContas, 4);
    assert.equal(loja.qtdPagas, 2);
    assert.equal(loja.cor, core.CORES[0]);
    assert.equal(loja.categoria, 'Lazer');
    assert.equal(g[1].total, 40);
    assert.equal(g[1].qtdContas, 1);
    assert.equal(g[1].qtdPagas, 0);
  });

  test('desempata por nome e trata conta sem nome', () => {
    const g = core.agruparContasDoMes([
      item(1, 'Zebra', 50, false),
      item(2, '   ', 10, false),
      item(3, 'Abacaxi', 50, false),
      item(4, 'Sem nome', 5, true)
    ]);
    assert.deepEqual(g.map((x) => x.nome), ['Abacaxi', 'Zebra', 'Sem nome']);
    const semNome = g[2];
    assert.equal(semNome.total, 15);
    assert.equal(semNome.pago, 5);
    assert.equal(semNome.pendente, 10);
    assert.equal(semNome.qtdContas, 2);
    assert.equal(semNome.qtdPagas, 1);
    assert.deepEqual(core.agruparContasDoMes([]), []);
  });
});

describe('lembretes (LembreteWorker)', () => {
  const hoje = core.hojeEpochDay();

  test('seleciona vencidas e próximas dentro do prazo de cada conta', () => {
    const st = estadoDe({
      contas: [
        { id: 1, nome: 'Aluguel', tipo: 'RECORRENTE', lembreteDiasAntes: 3, valorParcela: 1000 },
        { id: 2, nome: 'Sofá', tipo: 'PARCELADA', numeroParcelas: 4, lembreteDiasAntes: 5, valorParcela: 250 },
        { id: 3, nome: 'IPTU', tipo: 'UNICA', lembreteDiasAntes: 0, valorParcela: 600 },
        { id: 4, nome: 'Seguro', tipo: 'RECORRENTE', lembreteDiasAntes: 0, valorParcela: 90 },
        { id: 5, nome: 'Longe', tipo: 'UNICA', lembreteDiasAntes: 31, valorParcela: 10 },
        { id: 6, nome: 'Atrasada', tipo: 'RECORRENTE', lembreteDiasAntes: 3, valorParcela: 75 }
      ],
      parcelas: [
        { id: 101, contaId: 1, numero: 1, vencimento: hoje + 2, valor: 1000 },
        { id: 102, contaId: 1, numero: 2, vencimento: hoje + 10, valor: 1000 }, // fora do prazo (3)
        { id: 201, contaId: 2, numero: 2, vencimento: hoje + 1, valor: 250 },
        { id: 301, contaId: 3, numero: 1, vencimento: hoje, valor: 600 },
        { id: 401, contaId: 4, numero: 1, vencimento: hoje + 1, valor: 90 }, // lembrete 0
        { id: 501, contaId: 5, numero: 1, vencimento: hoje + 32, valor: 10 }, // limite de 31 dias
        { id: 502, contaId: 5, numero: 1, vencimento: hoje + 31, valor: 10 },
        { id: 601, contaId: 6, numero: 1, vencimento: hoje - 5, valor: 75 },
        { id: 602, contaId: 6, numero: 2, vencimento: hoje - 1, valor: 75 },
        { id: 603, contaId: 6, numero: 3, vencimento: hoje - 3, valor: 75, pago: true, dataPagamento: hoje - 4, valorPago: 75 },
        { id: 700, contaId: 99, numero: 1, vencimento: hoje - 1, valor: 999 } // órfã
      ]
    });

    const itens = core.pendentesParaLembrete(st);
    assert.deepEqual(itens.map((i) => i.parcela.id), [601, 602, 301, 201, 101, 502]);
    assert.equal(new Set(itens.map((i) => i.parcela.id)).size, itens.length);

    const porId = new Map(itens.map((i) => [i.parcela.id, i]));
    assert.equal(core.tituloLembrete(porId.get(601), hoje), '⚠️ Conta atrasada: Atrasada');
    assert.equal(core.tituloLembrete(porId.get(301), hoje), '📅 Vence hoje: IPTU');
    assert.equal(core.tituloLembrete(porId.get(201), hoje), '⏰ Vence amanhã: Sofá');
    assert.equal(core.tituloLembrete(porId.get(101), hoje), '⏰ Vence em 2 dias: Aluguel');
    assert.equal(core.tituloLembrete(porId.get(502), hoje), '⏰ Vence em 31 dias: Longe');

    assert.equal(
      core.textoLembrete(porId.get(101)),
      `${core.formatarMoeda(1000)} • vencimento ${core.formatarData(hoje + 2)}`
    );
    assert.equal(
      core.textoLembrete(porId.get(201)),
      `${core.formatarMoeda(250)} • vencimento ${core.formatarData(hoje + 1)} • parcela 2/4`
    );
    // única/recorrente não levam o sufixo de parcela
    assert.ok(!core.textoLembrete(porId.get(301)).includes('parcela'));
    assert.ok(!core.textoLembrete(porId.get(601)).includes('parcela'));
  });

  test('sem pendências não retorna nada', () => {
    const st = estadoDe({
      contas: [{ id: 1, nome: 'Paga', tipo: 'UNICA', lembreteDiasAntes: 3 }],
      parcelas: [{ id: 1, contaId: 1, vencimento: hoje + 1, pago: true, dataPagamento: hoje, valorPago: 100 }]
    });
    assert.deepEqual(core.pendentesParaLembrete(st), []);
  });
});
