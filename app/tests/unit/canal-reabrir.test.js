// Área: conversa (a sessão com texto de fora continua presa ao modo Perguntar por qualquer caminho que a reabra)
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { casaTemporaria, escrever } = require('../ajuda');

const T = process.env.ORQ_APP_TESTE === '1' ? '-teste' : '';
const LISTA = `.cache/orq-app/conversas${T}.json`;
const LIVRO = `.cache/orq-app/sessoes-de-fora${T}.json`;
const casa = casaTemporaria({});
const conversa = require('../../conversa');
conversa.ligar(() => {});
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

let n = 0;
// Uma conversa que recebeu recado de fora na sessão devolvida.
async function comRecado() {
  await espera(3); // o id da conversa vem do relógio
  const sessao = `sessao-de-fora-${++n}`;
  const c = conversa._pegar(conversa.retomar(sessao));
  c.controle = () => Promise.resolve();
  assert.strictEqual(c.deFora, false);
  c.protegerDeFora();
  assert.strictEqual(c.deFora, true);
  await espera(3);
  return { c, sessao };
}
async function presa(c) {
  assert.strictEqual(c.deFora, true, 'perdeu a marca');
  assert.strictEqual(c.argumentos()[c.argumentos().indexOf('--permission-mode') + 1], 'default', 'sobe num modo solto');
  await assert.rejects(c.definirModo('auto'), /modo Perguntar/);
}

test('fechar e reabrir pela sessão mantém a trava', async () => {
  const { c, sessao } = await comRecado();
  conversa.fechar(c.id);
  await presa(conversa._pegar(conversa.retomar(sessao)));
});

test('arquivar e reabrir por Anteriores mantém a trava', async () => {
  const { c, sessao } = await comRecado();
  conversa.arquivarConversa(c.id);
  const { id } = await conversa.reabrirDeAnteriores(sessao);
  await presa(conversa._pegar(id));
});

test('reabrir a sessão de antes do /clear mantém a trava; a conversa limpa fica livre', async () => {
  const { c, sessao } = await comRecado();
  c.tratar({ type: 'conversation_reset' });
  c.tratar({ type: 'system', subtype: 'init', session_id: `limpa-${sessao}` });
  assert.strictEqual(c.deFora, false);
  await espera(3);
  await presa(conversa._pegar(conversa.retomar(sessao)));
  conversa.fechar(c.id);
  await espera(3);
  assert.strictEqual(conversa._pegar(conversa.retomar(`limpa-${sessao}`)).deFora, false);
});

test('ramificar mantém a trava, e a sessão do ramo também fica marcada', async () => {
  const { c } = await comRecado();
  const ramo = conversa._pegar(await conversa.ramificar(c.id));
  await presa(ramo);
  ramo.tratar({ type: 'system', subtype: 'init', session_id: 'sessao-do-ramo' });
  conversa.fechar(ramo.id);
  conversa.fechar(c.id);
  await espera(3);
  await presa(conversa._pegar(conversa.retomar('sessao-do-ramo')));
});

test('voltar ao Claude depois de trocar a IA do orquestrador mantém a trava', async () => {
  const { c, sessao } = await comRecado();
  conversa.fechar(c.id);
  const o = new conversa._Conversa({ id: 'orq-x', titulo: 'x', orquestrador: true, motor: 'codex', sessoesMotor: { claude: sessao } });
  assert.strictEqual(o.deFora, false);
  o.acertarMotor();
  assert.strictEqual(o.sessao, sessao);
  await presa(o);
});

test('conversa sem recado de fora reabre e ramifica no modo do app', async () => {
  await espera(3);
  const c = conversa._pegar(conversa.retomar('sessao-comum-1'));
  await espera(3);
  const ramo = conversa._pegar(await conversa.ramificar(c.id));
  for (const x of [c, ramo]) {
    assert.strictEqual(x.deFora, false);
    assert.strictEqual(x.argumentos()[x.argumentos().indexOf('--permission-mode') + 1], 'auto');
  }
});

// Num processo novo, como o app reiniciando: abre a sessão e diz se ela veio com a marca.
function reiniciarERetomar(onde, sessao) {
  const codigo = `const c = require(${JSON.stringify(path.join(__dirname, '..', '..', 'conversa.js'))}); c.ligar(() => {});
    process.stdout.write('DEFORA=' + c._pegar(c.retomar(${JSON.stringify(sessao)})).deFora); process.exit(0);`;
  return /DEFORA=true/.test(execFileSync(process.execPath, ['-e', codigo], { env: { ...process.env, HOME: onde }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 20000 }));
}

test('a trava vale depois de reiniciar o app, mesmo com a lista de conversas estragada', async () => {
  const { c, sessao } = await comRecado();
  conversa.fechar(c.id);
  assert.strictEqual(reiniciarERetomar(casa, sessao), true);
  escrever(casa, LISTA, '[{"id": "orq');
  assert.strictEqual(reiniciarERetomar(casa, sessao), true);
});

test('lista das sessões estragada: as do orquestrador contam como tendo texto de fora, e o original fica guardado', () => {
  const outra = casaTemporaria({});
  escrever(outra, LISTA, JSON.stringify([{ id: 'orquestrador', titulo: 'Orquestrador', sessao: 'sessao-atual', orquestrador: true, anteriores: ['sessao-antiga'] }]));
  escrever(outra, LIVRO, '{"sessoes": ["sess');
  assert.strictEqual(reiniciarERetomar(outra, 'sessao-antiga'), true);
  assert.strictEqual(reiniciarERetomar(outra, 'sessao-atual'), true);
  assert.strictEqual(reiniciarERetomar(outra, 'sessao-alheia'), false);
  assert.ok(fs.readdirSync(path.join(outra, '.cache/orq-app')).some((f) => f.startsWith(path.basename(LIVRO) + '.estragado-')));
});
