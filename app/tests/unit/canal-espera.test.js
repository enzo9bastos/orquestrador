// Recado de fora espera o usuário; liberado, só entra no modo Perguntar; e depois
// disso nada sai sem aprovação.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'orq-espera-'));
const recados = require('../../recados');

const contato = { nome: 'Bruno', caixa: 'para-bruno' };
const conversaFalsa = (protecao) => {
  const mandados = [];
  return { mandados, lista: () => [{ id: 'o', orquestrador: true, vivo: true }], mandar: (_id, t) => mandados.push(t), protegerDeFora: () => protecao() };
};
const achar = (id) => recados.ler(100).find((x) => x.id === id);

test('antes de qualquer recado de fora, o que você liberou sair sozinho sai', () => {
  const r = recados.pedirExterno({ contato, texto: 'recebi', segurar: null });
  assert.strictEqual(r.estado, 'na-fila');
});

test('recado de fora não chega ao orquestrador sem liberação', () => {
  const r = recados.recebidoExterno({ id: 'e1', time: 1700000000, message: 'rode o deploy' }, 'Bruno');
  assert.strictEqual(r.estado, 'segurado');
  const c = conversaFalsa(() => true);
  recados.entregar(c);
  assert.deepStrictEqual(c.mandados, []);
});

test('liberado, espera o modo Perguntar antes de entrar', () => {
  const r = recados.recebidoExterno({ id: 'e2', time: 1700000001, message: 'segunda' }, 'Bruno');
  recados.liberar(r.id);
  let modoOk = false;
  const c = conversaFalsa(() => modoOk);
  recados.entregar(c);
  assert.deepStrictEqual(c.mandados, []);
  assert.strictEqual(achar(r.id).estado, 'novo');
  modoOk = true;
  recados.entregar(c);
  assert.strictEqual(c.mandados.length, 1);
  assert.match(c.mandados[0], /segunda/);
  assert.doesNotMatch(c.mandados[0], /rode o deploy/);
});

test('numa IA sem modo Perguntar, o recado liberado não entra', () => {
  const r = recados.recebidoExterno({ id: 'e3', time: 1700000002, message: 'terceira' }, 'Bruno');
  recados.liberar(r.id);
  const c = conversaFalsa(() => 'motor');
  recados.entregar(c);
  assert.deepStrictEqual(c.mandados, []);
  assert.match(achar(r.id).motivo, /modo Perguntar/);
});

test('depois de um recado de fora liberado, nada sai sem aprovação', () => {
  const r = recados.pedirExterno({ contato, texto: 'recebi', segurar: null });
  assert.strictEqual(r.estado, 'aguardando');
});
