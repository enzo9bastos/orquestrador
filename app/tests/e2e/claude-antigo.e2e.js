// Área: conversa (Claude Code antigo demais para os modelos novos)
// Pedido de 30/12, com foto do menu sem o Opus 5.6: "outras pessoas não estão vendo o Opus 5.6,
// mesmo com a mesma versão do app. Temos como avisar que o Claude precisa ser atualizado?"
const test = require('node:test');
const assert = require('node:assert');
const { abrirApp } = require('./app');

async function abrir(t, versao, config = {}) {
  process.env.ORQ_MODELOS_SONDA = '1';
  process.env.CLAUDE_FALSO_VERSAO = versao;
  const m = (value, id, nome) => ({ value, resolvedModel: id, displayName: nome });
  process.env.CLAUDE_FALSO_MODELOS = JSON.stringify([m('opus', 'claude-opus-5-5', 'Opus 5.5'), m('sonnet', 'claude-sonnet-5-5', 'Sonnet 5.5')]);
  const app = await abrirApp({ config: { mostrarBichinho: false, ...config } });
  t.after(() => { for (const k of ['ORQ_MODELOS_SONDA', 'CLAUDE_FALSO_VERSAO', 'CLAUDE_FALSO_MODELOS']) delete process.env[k]; return app.fechar(); });
  await app.esperar('!!window.__orqTeste');
  await app.avaliar("document.getElementById('botao-modelo').click()");
  await app.esperar("/Opus 5\\.5/.test(document.getElementById('opcoes-modelo').textContent)", 15000); // a lista do Claude chegou
  return app;
}
const AVISO = "(() => { const e = document.getElementById('claude-antigo'); return { aVista: e.offsetParent !== null, texto: e.innerText.replace(/\\s+/g, ' ').trim(), ponto: document.getElementById('botao-modelo').classList.contains('pede-atualizar') }; })()";

test('versão antiga: o botão do modelo ganha um ponto, e o menu diz o que falta e como atualizar', async (t) => {
  const app = await abrir(t, '2.1.352');
  await app.esperar("!document.getElementById('claude-antigo').hidden", 10000);
  assert.deepStrictEqual(await app.avaliar(AVISO), { aVista: true, ponto: true,
    texto: 'Atualize o Claude Code Modelos novos que faltam aqui: Opus 5.6, Sonnet 5.6. Sua versão: 2.1.352. Precisa da 2.1.354 ou mais nova. No terminal, rode: claude update Copiar Se ele disser que já está em dia, rode: claude install latest Copiar Depois, feche e abra o app.' });
  // Numa conversa do Codex o aviso não se aplica.
  await app.avaliar("window.orq.conversa.nova({ pasta: null, motor: 'codex' }).then((i) => window.__orqTeste.trocar(i))");
  await app.esperar("!document.getElementById('botao-modelo').classList.contains('pede-atualizar')", 5000);
  assert.deepStrictEqual(app.erros, []);
});

test('em inglês, o aviso sai traduzido', async (t) => {
  const app = await abrir(t, '2.1.352', { idioma: 'en' });
  await app.esperar("!document.getElementById('claude-antigo').hidden", 10000);
  assert.strictEqual((await app.avaliar(AVISO)).texto, 'Update Claude Code New models missing here: Opus 5.6, Sonnet 5.6. Your version: 2.1.352. You need 2.1.354 or newer. In the terminal, run: claude update Copy If it says it is up to date, run: claude install latest Copy Then close and reopen the app.');
});

test('versão em dia sem o modelo novo (a conta não o tem): não acusa a versão', async (t) => {
  const app = await abrir(t, '2.1.358');
  await app.espera(1500);
  assert.deepStrictEqual(await app.avaliar("[document.getElementById('claude-antigo').hidden, document.getElementById('botao-modelo').classList.contains('pede-atualizar')]"), [true, false]);
});
