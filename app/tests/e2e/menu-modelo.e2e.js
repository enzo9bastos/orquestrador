// Área: conversa (menu de modelo completo do P1: opusplan, Outros recolhido, esforço em uma linha, modo rápido)
// Plano 2.1 e 2.4. Conferido na documentação do Claude Code (model-config e
// fast-mode, 17/11/2026): os apelidos opusplan, fable e default existem; os
// modelos atuais já têm contexto de 1 milhão (o sufixo [1m] não muda nada,
// por isso o menu não tem esse interruptor); o modo rápido só existe em Opus e
// Fable e é cobrado à parte, em créditos de uso.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { pastaTemporaria } = require('../temporarias');
const { abrirApp } = require('./app');

const linhas = (arq) => { try { return fs.readFileSync(arq, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch { return []; } };

test('menu de modelo completo', async (t) => {
  const log = path.join(pastaTemporaria('orq-claude-falso-'), 'log.jsonl');
  process.env.CLAUDE_FALSO_LOG = log;
  const app = await abrirApp({ config: { mostrarBichinho: false } });
  t.after(() => { delete process.env.CLAUDE_FALSO_LOG; return app.fechar(); });
  await app.esperar('!!window.__orqTeste');
  await app.avaliar("window.orq.conversa.mandar('orquestrador', 'oi')");
  await app.esperar("[...document.querySelectorAll('#mensagens .texto-claude')].length > 0", 10000);
  const controles = (sub) => linhas(log).filter((o) => o.type === 'control_request' && o.request && o.request.subtype === sub).map((o) => o.request);
  const abrir = async () => { if (await app.avaliar("document.getElementById('menu-modelo').hidden")) await app.avaliar("document.getElementById('botao-modelo').click()"); await app.esperar("!document.getElementById('menu-modelo').hidden"); };
  const fechar = () => app.avaliar("document.getElementById('mensagens').click()");
  const modeloNoChip = () => app.avaliar("document.getElementById('info-modelo').textContent");
  const tecla = (key, vk) => app.tecla(key, key, vk);
  const escondido = (sel) => app.avaliar(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); return !e || e.hidden || e.offsetParent === null; })()`);

  await t.test('os modelos atuais à vista, com o nome técnico; "Outros modelos" começa recolhido', async () => {
    await abrir();
    assert.deepStrictEqual(await app.avaliar("[...document.querySelectorAll('#opcoes-modelo [data-modelo]')].map((b) => [b.dataset.modelo, b.querySelector('.nome-tecnico').textContent])"),
      [['opus', 'opus'], ['fable', 'fable'], ['sonnet', 'sonnet'], ['haiku', 'haiku'], ['opusplan', 'opusplan']]);
    assert.match(await app.avaliar("document.querySelector('#opcoes-modelo [data-modelo=opusplan]').innerText"), /Opus planeja, Sonnet executa/);
    assert.strictEqual(await app.avaliar("document.querySelector('#menu-modelo .menu-outros').open"), false);
    assert.deepStrictEqual(await app.avaliar("[...document.querySelectorAll('#menu-modelo .menu-outros [data-modelo]')].map((b) => b.dataset.modelo)"), ['claude-opus-5-5', 'claude-sonnet-5-5', '']);
    assert.strictEqual(await app.avaliar("document.getElementById('titulo-modelo').textContent"), 'Modelo do orquestrador');
    assert.ok(await app.avaliar("!document.querySelector('#menu-modelo [data-chave=\"1m\"]')"), 'sem interruptor de 1M: os modelos atuais já têm');
  });

  await t.test('"Opus planeja, Sonnet executa" troca por set_model com opusplan, sem reiniciar', async () => {
    const subidas = linhas(log).filter((o) => o.args).length;
    await app.avaliar("document.querySelector('#opcoes-modelo [data-modelo=opusplan]').click()");
    await app.esperar("document.getElementById('info-modelo').textContent === 'Opus + Sonnet'", 8000);
    assert.strictEqual(controles('set_model').at(-1).model, 'opusplan');
    assert.strictEqual(linhas(log).filter((o) => o.args).length, subidas, 'nada de reinício');
    await abrir();
    assert.strictEqual(await app.avaliar("document.querySelector('#opcoes-modelo [data-modelo=opusplan]').getAttribute('aria-checked')"), 'true');
    // Visto pelo usuário em 17/11/2026: o Claude informa o modelo em uso (Sonnet, fora do modo
    // plano) e o app pulava para "Sonnet 5.5". A escolha tem de continuar a mesma, também
    // depois de um turno (o init de cada turno vem com o modelo em uso).
    assert.strictEqual(await app.avaliar("document.querySelector('#opcoes-modelo [data-modelo=sonnet]').getAttribute('aria-checked')"), 'false');
    await app.avaliar("window.orq.conversa.mandar('orquestrador', 'oi')");
    await app.esperar("[...document.querySelectorAll('#mensagens .texto-claude')].length > 0 && document.getElementById('parar').hidden", 10000);
    assert.strictEqual(await app.avaliar("document.getElementById('info-modelo').textContent"), 'Opus + Sonnet');
    await abrir();
    assert.deepStrictEqual(await app.avaliar("['opusplan', 'sonnet'].map((m) => document.querySelector(`#opcoes-modelo [data-modelo=${m}]`).getAttribute('aria-checked'))"), ['true', 'false']);
  });

  await t.test('Outros modelos: uma versão anterior pelo id; "Padrão da conta" tira a escolha (set_model sem modelo)', async () => {
    await app.avaliar("document.querySelector('#menu-modelo .menu-outros summary').click()");
    await app.avaliar("document.querySelector('#menu-modelo .menu-outros [data-modelo=claude-opus-5-5]').click()");
    await app.esperar("document.getElementById('info-modelo').textContent === 'Opus 5.5'", 8000);
    assert.strictEqual(controles('set_model').at(-1).model, 'claude-opus-5-5');
    await abrir();
    assert.strictEqual(await app.avaliar("document.querySelector('#menu-modelo .menu-outros').open"), true, 'com um modelo de lá escolhido, "Outros" já abre');
    const n = controles('set_model').length;
    await app.avaliar("document.querySelector('#menu-modelo .menu-outros [data-modelo=\"\"]').click()");
    for (let i = 0; i < 50 && controles('set_model').length === n; i++) await app.espera(100);
    assert.strictEqual(controles('set_model').at(-1).model, undefined, 'sem modelo no pedido: volta ao padrão');
  });

  await t.test('esforço numa linha: ◂ ▸ e as setas ← → mudam um nível; clicar numa barrinha vai direto', async () => {
    await abrir();
    await app.avaliar("document.querySelector('#opcoes-esforco [data-esforco=medium]').click()");
    await app.esperar("/Médio/.test(document.getElementById('info-esforco').textContent)", 8000);
    await abrir();
    await tecla('ArrowRight', 39);
    await app.esperar("/Alto/.test(document.getElementById('info-esforco').textContent)", 8000);
    assert.ok(await app.avaliar("!document.getElementById('menu-modelo').hidden"), 'as setas não fecham o menu');
    await app.avaliar("document.querySelector('#opcoes-esforco [data-passo=\"-1\"]').click()");
    await app.esperar("/Médio/.test(document.getElementById('info-esforco').textContent)", 8000);
    await tecla('ArrowLeft', 37);
    await app.esperar("/Baixo/.test(document.getElementById('info-esforco').textContent)", 8000);
    assert.ok(await app.avaliar("document.querySelector('#opcoes-esforco [data-passo=\"-1\"]').disabled"), 'no mais baixo, o ◂ fica desligado');
    assert.deepStrictEqual(controles('apply_flag_settings').map((r) => r.settings.effortLevel).filter(Boolean), ['medium', 'high', 'medium', 'low']);
    await fechar();
  });

  await t.test('modo rápido: interruptor só em modelo que tem; liga ao vivo e o chip ganha o selo', async () => {
    await abrir();
    await app.avaliar("document.querySelector('#opcoes-modelo [data-modelo=sonnet]').click()");
    await app.esperar("document.getElementById('info-modelo').textContent === 'Sonnet 5.6'", 8000);
    await abrir();
    assert.ok(await escondido('#menu-modelo [data-chave=rapido]'), 'Sonnet não tem modo rápido');
    await app.avaliar("document.querySelector('#opcoes-modelo [data-modelo=fable]').click()");
    await app.esperar("document.getElementById('info-modelo').textContent === 'Fable 5.2'", 8000);
    await abrir();
    assert.strictEqual(await app.visivel('#menu-modelo [data-chave=rapido]'), 'ok');
    assert.match(await app.avaliar("document.querySelector('#menu-modelo [data-chave=rapido]').innerText"), /cobrado à parte, em créditos de uso/);
    assert.ok(await escondido('#selo-rapido'));
    await app.avaliar("document.querySelector('#menu-modelo [data-chave=rapido]').click()");
    await app.esperar("!document.getElementById('selo-rapido').hidden", 8000);
    assert.deepStrictEqual(controles('apply_flag_settings').at(-1).settings, { fastMode: true });
    await abrir();
    assert.strictEqual(await app.avaliar("document.querySelector('#menu-modelo [data-chave=rapido]').getAttribute('aria-checked')"), 'true');
    await app.avaliar("document.querySelector('#menu-modelo [data-chave=rapido]').click()");
    await app.esperar("document.getElementById('selo-rapido').hidden", 8000);
    assert.deepStrictEqual(controles('apply_flag_settings').at(-1).settings, { fastMode: false });
    await fechar();
  });

  await t.test('subagentes: a escolha vai ao vivo, fica marcada e "Igual ao da conversa" desfaz', async () => {
    const escolher = (v) => app.avaliar(`(() => { const s = document.getElementById('modelo-subagentes'); s.value = ${JSON.stringify(v)}; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    const envs = () => controles('apply_flag_settings').map((r) => r.settings.env).filter(Boolean);
    await abrir();
    assert.strictEqual(await app.visivel('#modelo-subagentes'), 'ok');
    assert.strictEqual(await app.avaliar("document.getElementById('modelo-subagentes').selectedOptions[0].textContent"), 'Igual ao da conversa');
    assert.ok(!(await app.avaliar("[...document.getElementById('modelo-subagentes').options].map((o) => o.value)")).includes('opusplan'));
    const subidas = linhas(log).filter((o) => o.args).length;
    await escolher('haiku');
    for (let i = 0; i < 50 && envs().length < 1; i++) await app.espera(100);
    assert.deepStrictEqual(envs().at(-1), { CLAUDE_CODE_SUBAGENT_MODEL: 'haiku', CLAUDE_CODE_SUBAGENT_MODEL_FORCE: '1' });
    await fechar(); await abrir();
    await app.esperar("document.getElementById('modelo-subagentes').value === 'haiku'", 5000);
    await escolher('');
    for (let i = 0; i < 50 && envs().length < 2; i++) await app.espera(100);
    assert.strictEqual(envs().at(-1).CLAUDE_CODE_SUBAGENT_MODEL, '');
    assert.strictEqual(linhas(log).filter((o) => o.args).length, subidas, 'nada de reinício');
    await fechar();
  });

  await t.test('as setas ↑ ↓ andam pelas opções do menu', async () => {
    await abrir();
    await tecla('ArrowDown', 40);
    const a = await app.avaliar("document.activeElement && document.activeElement.dataset.modelo");
    await tecla('ArrowDown', 40);
    const b = await app.avaliar("document.activeElement && document.activeElement.dataset.modelo");
    assert.ok(a != null && b != null && a !== b, `${a} → ${b}`);
    await fechar();
  });

  // Visto na publicação de 2026-12-22: a lista chegava depois de o menu abrir e o foco se perdia.
  await t.test('o menu redesenhado com o foco nele não perde o lugar nem fecha os "Outros modelos"', async () => {
    await abrir();
    await app.avaliar("document.querySelector('#outros-modelos details').open = true; document.querySelector('#menu-modelo [data-modelo=sonnet]').focus()");
    await app.avaliar("window.orq.conversa.configurar('orquestrador', { esforco: 'high' })");
    await app.esperar("document.querySelector('#opcoes-esforco [data-esforco=high]').getAttribute('aria-pressed') === 'true'", 5000);
    assert.deepStrictEqual(await app.avaliar("[document.activeElement.dataset.modelo, document.querySelector('#outros-modelos details').open]"), ['sonnet', true]);
    await fechar();
  });

  await t.test('sem erros na tela', () => assert.deepStrictEqual(app.erros, []));
});

test('modelo novo no Claude aparece no menu sozinho', async (t) => {
  const x = (value, id, nome) => ({ value, resolvedModel: id, displayName: nome, supportsEffort: true, supportedEffortLevels: ['low', 'medium', 'high'] });
  process.env.ORQ_MODELOS_SONDA = '1';
  process.env.CLAUDE_FALSO_MODELOS = JSON.stringify([x('opus', 'claude-opus-9-1', 'Opus 9.1'), x('sonnet', 'claude-sonnet-9', 'Sonnet 9')]);
  const app = await abrirApp({ config: { mostrarBichinho: false } });
  t.after(() => { delete process.env.ORQ_MODELOS_SONDA; delete process.env.CLAUDE_FALSO_MODELOS; return app.fechar(); });
  await app.esperar('!!window.__orqTeste');
  await app.avaliar("document.getElementById('botao-modelo').click()");
  await app.esperar("/Opus 9\\.1/.test(document.getElementById('opcoes-modelo').textContent)", 15000);
  assert.deepStrictEqual(app.erros, []);
});

test('conversa no Codex: o menu mostra os modelos do Codex, marca o em uso e a escolha vale; sem subagentes', async (t) => {
  const cx = (id, nome, niveis, padrao) => ({ id, model: id, displayName: nome, hidden: false, isDefault: padrao, supportedReasoningEfforts: niveis.map((reasoningEffort) => ({ reasoningEffort })) });
  process.env.ORQ_MODELOS_SONDA = '1';
  process.env.CODEX_FALSO_MODELOS = JSON.stringify([cx('gpt-9', 'GPT-9', ['low', 'high', 'max'], true), cx('gpt-8', 'GPT-8', ['low', 'medium'], false)]);
  const app = await abrirApp({ config: { mostrarBichinho: false } });
  t.after(() => { delete process.env.ORQ_MODELOS_SONDA; delete process.env.CODEX_FALSO_MODELOS; return app.fechar(); });
  await app.esperar('!!window.__orqTeste');
  const id = await app.avaliar("window.orq.conversa.nova({ pasta: null, motor: 'codex' })");
  await app.avaliar(`window.__orqTeste.trocar(${JSON.stringify(id)})`);
  await app.avaliar("document.getElementById('botao-modelo').click()");
  await app.esperar("/GPT-9/.test(document.getElementById('opcoes-modelo').textContent)", 15000);
  assert.deepStrictEqual(await app.avaliar("[...document.querySelectorAll('#menu-modelo [data-modelo]')].map((b) => b.dataset.modelo)"), ['gpt-9', 'gpt-8', '']);
  assert.ok(await app.avaliar("document.getElementById('grupo-subagentes').hidden"));
  await app.avaliar("document.querySelector('[data-modelo=gpt-9]').click()");
  await app.esperar("document.getElementById('info-modelo').textContent === 'GPT-9'", 5000);
  if (await app.avaliar("document.getElementById('menu-modelo').hidden")) await app.avaliar("document.getElementById('botao-modelo').click()");
  assert.deepStrictEqual(await app.avaliar("[...document.querySelectorAll('#opcoes-esforco [data-esforco]')].map((b) => b.dataset.esforco)"), ['low', 'high', 'max']);
  assert.strictEqual(await app.avaliar("document.querySelector('[data-modelo=gpt-9]').getAttribute('aria-checked')"), 'true');
  assert.deepStrictEqual(app.erros, []);
});
