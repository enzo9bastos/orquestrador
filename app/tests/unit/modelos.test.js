// Área: conversa (lista de modelos vinda do Claude: modelos.js)
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { pastaTemporaria } = require('../temporarias');

process.env.HOME = pastaTemporaria('orq-modelos-');
const modelos = require('../../modelos');
const falso = path.join(__dirname, 'claude-falso.js');
const x = (value, resolvedModel, displayName, extra = {}) => ({ value, resolvedModel, displayName, supportsEffort: true, supportedEffortLevels: ['low', 'high'], ...extra });
const RESPOSTA = [x('default', 'claude-opus-9-1', 'Default (recommended)'), x('opus', 'claude-opus-9-1', 'Opus 9.1', { supportsFastMode: true }), x('sonnet', 'claude-sonnet-9', 'Sonnet 9'),
  x('claude-opus-5-6', 'claude-opus-5-6', 'Opus 5.6', { overflow: true }), { value: 'claude-antigo-1', displayName: 'Antigo 1', overflow: true }, { value: '--ruim x', displayName: '<b>' }];

test('sem resposta ainda, vale a lista de fábrica, com os modelos atuais', () => {
  assert.strictEqual(modelos.idDe('opus'), 'claude-opus-5-6');
  assert.strictEqual(modelos.idDe('sonnet'), 'claude-sonnet-5-6');
  assert.ok(modelos.tem('opusplan') && modelos.tem('claude-opus-5-5') && !modelos.tem('nada'));
  assert.ok(modelos.velha());
});

test('a resposta do Claude vira a lista: atuais, opusplan, anteriores; o que veio estranho fica de fora', () => {
  const l = modelos.traduzir(RESPOSTA);
  assert.deepStrictEqual(l.map((m) => [m.chave, m.id, m.antigo, m.rapido, m.esforcos.length]), [
    ['opus', 'claude-opus-9-1', false, true, 2], ['sonnet', 'claude-sonnet-9', false, false, 2], ['opusplan', 'opusplan', false, false, 5],
    ['claude-opus-5-6', 'claude-opus-5-6', true, false, 2], ['claude-antigo-1', 'claude-antigo-1', true, false, 0]]);
  for (const ruim of [null, {}, [], [{ value: 'default' }]]) assert.strictEqual(modelos.traduzir(ruim), null);
});

test('pergunta ao Claude, guarda e diz se mudou; Claude que não responde deixa a lista como estava', async () => {
  const env = { ...process.env, CLAUDE_FALSO_MODELOS: JSON.stringify(RESPOSTA) };
  assert.strictEqual(await modelos.atualizar({ comando: falso, env }), true);
  assert.strictEqual(modelos.idDe('opus'), 'claude-opus-9-1');
  assert.strictEqual(modelos.velha(), false);
  assert.strictEqual(JSON.parse(fs.readFileSync(modelos.ARQ, 'utf8')).modelos[0].nome, 'Opus 9.1');
  assert.strictEqual(await modelos.atualizar({ comando: falso, env }), false, 'igual: nada mudou');
  assert.strictEqual(await modelos.atualizar({ comando: '/nao/existe', env }), false);
  assert.strictEqual(modelos.idDe('opus'), 'claude-opus-9-1');
});

// Pedido de 2026-12-22: "se o chat rodar no codex ele precisa puxar os modelos do codex".
test('codex: pergunta a lista ao app-server; o padrão é o da configuração dele; escondido fica de fora', async () => {
  const cx = (id, extra = {}) => ({ id, model: id, displayName: id.toUpperCase(), hidden: false, isDefault: false, supportedReasoningEfforts: [{ reasoningEffort: 'low' }, { reasoningEffort: 'max' }], ...extra });
  const env = { ...process.env, CODEX_FALSO_LOG: path.join(process.env.HOME, 'codex.log'), CODEX_FALSO_MODELOS: JSON.stringify([cx('gpt-9', { isDefault: true }), cx('gpt-falso'), cx('gpt-oculto', { hidden: true })]) };
  assert.ok(modelos.codex.tem('gpt-6-luna'), 'antes da resposta, a lista de fábrica');
  assert.strictEqual(await modelos.codex.atualizar({ comando: path.join(__dirname, 'codex-falso.js'), env }), true);
  assert.deepStrictEqual(modelos.codex.lista().map((x) => [x.chave, x.nome, x.padrao, x.esforcos]), [['gpt-9', 'GPT-9', false, ['low', 'max']], ['gpt-falso', 'GPT-FALSO', true, ['low', 'max']]]);
  assert.ok(!modelos.tem('gpt-9'), 'uma lista não entra na outra');
  assert.ok(!fs.readFileSync(env.CODEX_FALSO_LOG, 'utf8').includes('thread/start'), 'perguntar não abre conversa');
  assert.strictEqual(modelos.codex.traduzir({ data: [] }), null);
});

test('Claude Code de versão antiga demais para os modelos novos: diz a versão e a que precisa', () => {
  const novos = { minima: '2.1.354', modelos: 'Opus 5.6, Sonnet 5.6' };
  assert.deepStrictEqual(modelos.antigo('2.1.352'), { versao: '2.1.352', ...novos }); // o canal "stable" em 30/12/2026
  assert.deepStrictEqual(modelos.antigo('2.0.999'), { versao: '2.0.999', ...novos });
  for (const v of ['2.1.354', '2.1.358', '2.2.0', '3.0.0', '9.9.9', null, '', 'estranha']) assert.strictEqual(modelos.antigo(v), null, String(v));
});
