import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { estadoSyncVazio, mesclarEstadoSync } from '../site/js/sync-merge.js';

function conta(over = {}) {
  return {
    id: 1,
    nome: 'Aluguel',
    categoria: 'Moradia',
    tipo: 'RECORRENTE',
    valorParcela: 1000,
    numeroParcelas: 1,
    diaVencimento: 10,
    dataInicio: 20000,
    lembreteDiasAntes: 3,
    observacao: '',
    cor: 0xFF1B5E4B,
    ativa: true,
    ...over
  };
}

function parcela(over = {}) {
  return {
    id: 101,
    contaId: 1,
    numero: 1,
    vencimento: 20000,
    valor: 1000,
    pago: false,
    dataPagamento: null,
    valorPago: null,
    ...over
  };
}

function estado(contas = [], parcelas = []) {
  return { app: 'MinhasContas', versao: 1, geradoEm: '2026-12-16', contas, parcelas };
}

function porId(lista) {
  return new Map(lista.map((x) => [x.id, x]));
}

describe('mesclagem de sincronização', () => {
  test('primeira vinculação junta contas diferentes dos dois lados', () => {
    const servidor = estado([conta({ id: 1, nome: 'Luz' })], [parcela({ id: 1, contaId: 1, valor: 1000 })]);
    const local = estado([conta({ id: 2, nome: 'Água', dataInicio: 20001 })], [parcela({ id: 2, contaId: 2, vencimento: 20001, valor: 1000 })]);

    const r = mesclarEstadoSync(servidor, local, null);
    assert.deepEqual(r.contas.map((c) => c.nome), ['Luz', 'Água']);
    assert.equal(r.parcelas.length, 2);
    assert.equal(r.app, 'MinhasContas');
    assert.equal(r.versao, 1);
  });

  test('primeira vinculação com estados iguais não duplica nada', () => {
    const s = estado([conta()], [parcela()]);
    const r = mesclarEstadoSync(s, structuredClone(s), null);
    assert.equal(r.contas.length, 1);
    assert.equal(r.parcelas.length, 1);
    assert.deepEqual(r.parcelas[0], parcela());
  });

  test('primeira vinculação combina pagamentos da mesma conta', () => {
    const servidor = estado([conta()], [parcela({ pago: false })]);
    const local = estado([conta()], [parcela({ pago: true, dataPagamento: 20005, valorPago: 1000 })]);
    const r = mesclarEstadoSync(servidor, local, null);
    assert.equal(r.parcelas.length, 1);
    assert.equal(r.parcelas[0].pago, true);
    assert.equal(r.parcelas[0].dataPagamento, 20005);
  });

  test('primeira vinculação trata colisão de IDs como contas distintas', () => {
    const servidor = estado([conta({ id: 1, nome: 'Luz' })], [parcela({ id: 1, contaId: 1, valor: 1000 })]);
    const local = estado([conta({ id: 1, nome: 'Internet', categoria: 'Internet' })], [parcela({ id: 1, contaId: 1, valor: 1000 })]);
    const r = mesclarEstadoSync(servidor, local, null);
    assert.equal(r.contas.length, 2);
    assert.deepEqual(r.contas.map((c) => c.nome), ['Luz', 'Internet']);
    const internet = r.contas.find((c) => c.nome === 'Internet');
    assert.notEqual(internet.id, 1);
    assert.equal(r.parcelas.length, 2);
    const pInternet = r.parcelas.find((p) => p.contaId === internet.id);
    assert.ok(pInternet);
    assert.notEqual(pInternet.id, 1);
  });

  test('três vias: adições locais e remotas são preservadas', () => {
    const base = estado([conta({ id: 1 })], [parcela({ id: 11, contaId: 1 })]);
    const servidor = estado(
      [conta({ id: 1 }), conta({ id: 3, nome: 'Remota' })],
      [parcela({ id: 11, contaId: 1 }), parcela({ id: 13, contaId: 3 })]
    );
    const local = estado(
      [conta({ id: 1 }), conta({ id: 2, nome: 'Local' })],
      [parcela({ id: 11, contaId: 1 }), parcela({ id: 12, contaId: 2 })]
    );
    const r = mesclarEstadoSync(servidor, local, base);
    assert.deepEqual(r.contas.map((c) => c.id), [1, 2, 3]);
    assert.deepEqual(r.parcelas.map((p) => p.id), [11, 12, 13]);
  });

  test('três vias: pagamento local é aplicado sobre o servidor', () => {
    const base = estado([conta()], [parcela({ id: 11, pago: false })]);
    const local = estado([conta()], [parcela({ id: 11, pago: true, dataPagamento: 20010, valorPago: 1000 })]);
    const servidor = structuredClone(base);
    const r = mesclarEstadoSync(servidor, local, base);
    assert.equal(r.parcelas.length, 1);
    assert.equal(r.parcelas[0].pago, true);
    assert.equal(r.parcelas[0].dataPagamento, 20010);
    assert.equal(r.parcelas[0].valorPago, 1000);
  });

  test('três vias: pagamento remoto é preservado quando local não mexeu', () => {
    const base = estado([conta()], [parcela({ id: 11, pago: false })]);
    const local = structuredClone(base);
    const servidor = estado([conta()], [parcela({ id: 11, pago: true, dataPagamento: 20008, valorPago: 1000 })]);
    const r = mesclarEstadoSync(servidor, local, base);
    assert.equal(r.parcelas[0].pago, true);
    assert.equal(r.parcelas[0].dataPagamento, 20008);
  });

  test('três vias: desmarcar pagamento local funciona', () => {
    const base = estado([conta()], [parcela({ id: 11, pago: true, dataPagamento: 20005, valorPago: 1000 })]);
    const local = estado([conta()], [parcela({ id: 11, pago: false, dataPagamento: null, valorPago: null })]);
    const r = mesclarEstadoSync(structuredClone(base), local, base);
    assert.equal(r.parcelas[0].pago, false);
    assert.equal(r.parcelas[0].dataPagamento, null);
    assert.equal(r.parcelas[0].valorPago, null);
  });

  test('três vias: exclusão local remove conta e parcelas do servidor', () => {
    const base = estado(
      [conta({ id: 1 }), conta({ id: 2, nome: 'IPTU' })],
      [parcela({ id: 11, contaId: 1 }), parcela({ id: 12, contaId: 2 })]
    );
    const local = estado([conta({ id: 1 })], [parcela({ id: 11, contaId: 1 })]);
    const r = mesclarEstadoSync(structuredClone(base), local, base);
    assert.deepEqual(r.contas.map((c) => c.id), [1]);
    assert.deepEqual(r.parcelas.map((p) => p.id), [11]);
  });

  test('três vias: exclusão remota é respeitada quando local não mudou', () => {
    const base = estado(
      [conta({ id: 1 }), conta({ id: 2, nome: 'IPTU' })],
      [parcela({ id: 11, contaId: 1 }), parcela({ id: 12, contaId: 2 })]
    );
    const local = structuredClone(base);
    const servidor = estado([conta({ id: 1 })], [parcela({ id: 11, contaId: 1 })]);
    const r = mesclarEstadoSync(servidor, local, base);
    assert.deepEqual(r.contas.map((c) => c.id), [1]);
    assert.deepEqual(r.parcelas.map((p) => p.id), [11]);
  });

  test('três vias: edição de conta local vence e preserva pagamento remoto por número', () => {
    const base = estado(
      [conta({ id: 1, valorParcela: 100 })],
      [parcela({ id: 11, contaId: 1, numero: 1, valor: 100 }), parcela({ id: 12, contaId: 1, numero: 2, vencimento: 20030, valor: 100 })]
    );
    // local editou nome/valor (parcelas regeneradas com novos IDs)
    const local = estado(
      [conta({ id: 1, nome: 'Aluguel 2027', valorParcela: 150 })],
      [parcela({ id: 501, contaId: 1, numero: 1, valor: 150 }), parcela({ id: 502, contaId: 1, numero: 2, vencimento: 20030, valor: 150 })]
    );
    // servidor teve pagamento remoto da parcela 1 (com IDs regenerados pela edição)
    const servidor = estado(
      [conta({ id: 1, valorParcela: 150 })],
      [parcela({ id: 900, contaId: 1, numero: 1, valor: 150, pago: true, dataPagamento: 20012, valorPago: 150 }), parcela({ id: 901, contaId: 1, numero: 2, vencimento: 20030, valor: 150 })]
    );
    const r = mesclarEstadoSync(servidor, local, base);
    assert.equal(r.contas[0].nome, 'Aluguel 2027');
    assert.equal(r.contas[0].valorParcela, 150);
    assert.equal(r.parcelas.length, 2);
    const p1 = r.parcelas.find((p) => p.numero === 1);
    const p2 = r.parcelas.find((p) => p.numero === 2);
    assert.equal(p1.valor, 150);
    assert.equal(p1.pago, true);
    assert.equal(p1.dataPagamento, 20012);
    assert.equal(p2.valor, 150);
    assert.equal(p2.pago, false);
  });

  test('três vias: pagamento local sobrevive a edição remota da conta (parcelas com novos IDs)', () => {
    const base = estado(
      [conta({ id: 1, valorParcela: 100 })],
      [parcela({ id: 11, contaId: 1, numero: 1, valor: 100 }), parcela({ id: 12, contaId: 1, numero: 2, vencimento: 20030, valor: 100 })]
    );
    const local = estado(
      [conta({ id: 1, valorParcela: 100 })],
      [parcela({ id: 11, contaId: 1, numero: 1, valor: 100, pago: true, dataPagamento: 20011, valorPago: 100 }), parcela({ id: 12, contaId: 1, numero: 2, vencimento: 20030, valor: 100 })]
    );
    const servidor = estado(
      [conta({ id: 1, nome: 'Aluguel novo', valorParcela: 100 })],
      [parcela({ id: 811, contaId: 1, numero: 1, valor: 100 }), parcela({ id: 812, contaId: 1, numero: 2, vencimento: 20030, valor: 100 })]
    );
    const r = mesclarEstadoSync(servidor, local, base);
    assert.equal(r.contas[0].nome, 'Aluguel novo');
    const p1 = r.parcelas.find((p) => p.numero === 1);
    assert.equal(p1.pago, true);
    assert.equal(p1.dataPagamento, 20011);
    assert.equal(p1.id, 811);
  });

  test('três vias: colisão de ID entre adição local e conta remota reidentifica a local', () => {
    const base = estado([], []);
    const servidor = estado([conta({ id: 1, nome: 'Remota' })], [parcela({ id: 1, contaId: 1 })]);
    const local = estado([conta({ id: 1, nome: 'Local' })], [parcela({ id: 1, contaId: 1 })]);
    const r = mesclarEstadoSync(servidor, local, base);
    assert.equal(r.contas.length, 2);
    assert.deepEqual(r.contas.map((c) => c.nome).sort(), ['Local', 'Remota']);
    const localMesclada = r.contas.find((c) => c.nome === 'Local');
    assert.notEqual(localMesclada.id, 1);
    assert.equal(r.parcelas.length, 2);
    assert.ok(r.parcelas.some((p) => p.contaId === localMesclada.id));
  });

  test('três vias: mesclagem é idempotente sobre estado já mesclado', () => {
    const base = estado([conta({ id: 1 })], [parcela({ id: 11, contaId: 1 })]);
    const servidor = estado(
      [conta({ id: 1 }), conta({ id: 3, nome: 'Remota' })],
      [parcela({ id: 11, contaId: 1, pago: true, dataPagamento: 20009, valorPago: 1000 }), parcela({ id: 13, contaId: 3 })]
    );
    const local = estado(
      [conta({ id: 1 }), conta({ id: 2, nome: 'Local' })],
      [parcela({ id: 11, contaId: 1 }), parcela({ id: 12, contaId: 2 })]
    );
    const uma = mesclarEstadoSync(servidor, local, base);
    const duas = mesclarEstadoSync(uma, uma, uma);
    assert.deepEqual(duas.contas, uma.contas);
    assert.deepEqual(duas.parcelas, uma.parcelas);
  });

  test('aceita estados vazios e ignora prefs', () => {
    const vazio = estadoSyncVazio();
    assert.deepEqual(vazio.contas, []);
    assert.deepEqual(vazio.parcelas, []);
    const r = mesclarEstadoSync(vazio, { contas: [], parcelas: [], prefs: { tema: 'escuro' } }, null);
    assert.deepEqual(r.contas, []);
    assert.equal('prefs' in r, false);
  });
});
