// A conversa do orquestrador com texto de fora fica no modo Perguntar.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'orq-modo-'));
const conversa = require('../../conversa');

test('protegerDeFora pede o modo Perguntar e trava os modos soltos', async () => {
  const c = new conversa._Conversa({ id: 'orquestrador', titulo: 'Orquestrador', orquestrador: true });
  const pedidos = [];
  c.controle = (subtipo, extra) => { pedidos.push([subtipo, extra.mode]); return Promise.resolve(); };
  c.proc = {};
  assert.strictEqual(c.protegerDeFora(), false);
  assert.deepStrictEqual(pedidos, [['set_permission_mode', 'default']]);
  c.guardarModo('default');
  assert.strictEqual(c.protegerDeFora(), true);
  await assert.rejects(c.definirModo('auto'), /modo Perguntar/);
  c.guardarModo('acceptEdits'); // "sempre permitir" tentando afrouxar
  assert.strictEqual(c.modo, 'default');
  assert.strictEqual(pedidos.length, 2);
  c.limparDeFora();
  await c.definirModo('auto');
});

test('a pessoa volta ao Auto confirmando; o próximo recado de fora prende de novo', async () => {
  const c = new conversa._Conversa({ id: 'orq-solta', titulo: 'x', orquestrador: true });
  const pedidos = [];
  c.controle = (_s, extra) => { pedidos.push(extra.mode); return Promise.resolve(); };
  c.proc = {};
  assert.strictEqual(c.protegerDeFora(), false);
  assert.match(c.eventos.at(-1).texto, /Entrou um recado de fora/);
  c.guardarModo('default');
  assert.strictEqual(c.info.presa, true);
  await c.definirModo('auto', { ciente: true });
  assert.strictEqual(c.info.presa, false);
  // Recado que chega com a troca a caminho: não entra antes de o modo voltar.
  assert.strictEqual(c.protegerDeFora(), false, 'entrou com o Auto a caminho');
  c.guardarModo('auto');
  assert.strictEqual(pedidos.at(-1), 'default');
  assert.strictEqual(c.protegerDeFora(), false);
  c.guardarModo('default');
  assert.strictEqual(c.protegerDeFora(), true);
  await assert.rejects(c.definirModo('auto'), /modo Perguntar/);
  // Solta: fica no Auto, sem voltar sozinha.
  await c.definirModo('auto', { ciente: true });
  c.guardarModo('auto');
  assert.strictEqual(pedidos.at(-1), 'auto');
  assert.strictEqual(c.info.modo, 'auto');
  // De volta ao Perguntar por escolha: sair dele pede confirmação de novo.
  await c.definirModo('default');
  c.guardarModo('default');
  await assert.rejects(c.definirModo('auto'), /modo Perguntar/);
  // O Claude recusou a troca: continua presa.
  c.controle = () => Promise.reject(new Error('recusado'));
  await assert.rejects(c.definirModo('auto', { ciente: true }), /recusado/);
  assert.strictEqual(c.presa(), true);
  await assert.rejects(c.definirModo('bypassPermissions', { ciente: true }), /modo Perguntar/);
});

test('solta sobrevive ao reinício do app; reaberta de outro jeito, a conversa volta presa', () => {
  const o = { id: 's1', titulo: 'x', orquestrador: true, sessao: 'sessao-solta', deFora: true };
  assert.strictEqual(new conversa._Conversa({ ...o, solta: true }).info.modo, 'auto');
  assert.strictEqual(new conversa._Conversa(o).info.modo, 'default');
});

test('"Segurar recados de fora" desligado solta a conversa; religado, prende de novo', async () => {
  const config = require('../../config');
  const o = { id: 's2', titulo: 'x', orquestrador: true, sessao: 'sessao-desligada', deFora: true };
  config.gravar({ canalSegurar: false });
  const c = new conversa._Conversa(o);
  assert.deepStrictEqual([c.info.modo, c.info.presa, c.deFora], ['auto', false, true]);
  c.controle = () => Promise.resolve();
  await c.definirModo('acceptEdits');
  await c.definirModo('default');
  config.gravar({ canalSegurar: true });
  c.avisarPresa();
  assert.strictEqual(c.info.presa, true);
  await assert.rejects(c.definirModo('auto'), /modo Perguntar/);
});

test('no Codex não há como garantir', () => {
  const c = new conversa._Conversa({ id: 'o2', titulo: 'x', orquestrador: true, motor: 'codex' });
  assert.strictEqual(c.protegerDeFora(), 'motor');
});
