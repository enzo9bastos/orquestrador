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

test('no Codex não há como garantir', () => {
  const c = new conversa._Conversa({ id: 'o2', titulo: 'x', orquestrador: true, motor: 'codex' });
  assert.strictEqual(c.protegerDeFora(), 'motor');
});
