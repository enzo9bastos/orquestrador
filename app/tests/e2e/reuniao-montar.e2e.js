// Área: voz [sozinho] (modo reunião: quando a nota é montada, a pausa durante outra gravação e a
// escolha da tela que fica sem resposta)
// [sozinho]: o print captura a tela inteira; com outros apps de teste na mesma tela virtual, a captura falha.
// Pedido de 14/12: "preciso que ele pergunte se pode transcrever, quando pode transcrever, e resolver
// esses outros bugs". Gravando uma reunião com a anterior transcrevendo, a tela travava; a janela do
// sistema para escolher a tela foi para trás de outra e a gravação seguiu sem prints, sem volta.
// O ffmpeg grava um tom gerado por ele, a transcrição é o voz-falso.js, o resumo é o claude-resumo-falso.js.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { abrirApp } = require('./app');
const { pastaTemporaria } = require('../temporarias');

const FALSO = path.join(__dirname, '..', 'unit', 'voz-falso.js');
const CLAUDE = path.join(__dirname, '..', 'unit', 'claude-resumo-falso.js');
const BARRA = "document.getElementById('reuniao-barra')";
const textoBarra = `${BARRA}.innerText.replace(/\\s+/g, ' ').trim()`;
const botoes = `[...${BARRA}.querySelectorAll('[data-rb]')].map((x) => x.dataset.rb)`;
const ENV = { ORQ_REUNIAO_ENTRADA: 'teste', ORQ_VOZ_PYTHON: process.execPath, ORQ_VOZ_SCRIPT: FALSO, ORQ_REUNIAO_CLAUDE: CLAUDE };

function preparar(app) {
  const base = path.join(app.casa, 'Reuniões');
  return {
    base,
    pastas: () => { try { return fs.readdirSync(base).sort(); } catch { return []; } },
    meta: (p) => JSON.parse(fs.readFileSync(path.join(base, p, 'reuniao.json'), 'utf8')),
    clicar: (rb) => app.avaliar(`document.querySelector('#reuniao-barra [data-rb="${rb}"]').click()`),
    estado: () => app.avaliar('window.orq.reuniao.estado()'),
  };
}

test('ao terminar, pergunta quando montar a nota; sem resposta, nada é transcrito', async (t) => {
  const log = path.join(pastaTemporaria('orq-reuniao-montar-'), 'voz.log');
  const app = await abrirApp({
    config: { mostrarBichinho: false, reunioesPasta: '~/Reuniões', reuniaoResumo: 'claude', reuniaoPrints: false },
    env: { ...ENV, VOZ_FALSO_LOG: log },
  });
  t.after(() => app.fechar());
  await app.esperar('!!window.orqReuniao');
  const R = preparar(app);

  await t.test('o padrão é perguntar: a barra oferece agora, quando estiver livre ou depois', async () => {
    assert.ok((await app.avaliar("window.orq.reuniao.comecar('Daily')")).ok);
    await app.esperar(`${BARRA}.classList.contains('gravando')`, 8000);
    await app.espera(1200);
    await R.clicar('terminar'); await R.clicar('terminar-sim');
    await app.esperar(`${BARRA}.classList.contains('aguardando')`, 8000);
    assert.match(await app.avaliar(textoBarra), /^Reunião das \d\d:\d\d gravada\. Quando monto a nota\? Montar agora Quando eu estiver livre Depois$/);
    assert.deepStrictEqual(await app.avaliar(botoes), ['montar-agora', 'montar-livre', 'montar-depois']);
    await app.espera(1500);
    assert.strictEqual(fs.existsSync(log) ? fs.readFileSync(log, 'utf8') : '', '', 'sem resposta, não transcreve');
    assert.strictEqual(R.meta(R.pastas()[0]).montar, 'perguntar');
  });

  await t.test('"Depois": fica guardada, à vista, com "Montar agora"', async () => {
    await R.clicar('montar-depois');
    await app.esperar(`/quando você pedir/.test(${textoBarra})`, 5000);
    assert.match(await app.avaliar(textoBarra), /^Reunião das \d\d:\d\d gravada: vira nota quando você pedir Montar agora$/);
    assert.strictEqual(R.meta(R.pastas()[0]).montar, 'depois');
    await app.espera(800);
    assert.strictEqual(fs.existsSync(log) ? fs.readFileSync(log, 'utf8') : '', '');
  });

  await t.test('"Montar agora": vira nota', async () => {
    await R.clicar('montar-agora');
    await app.esperar(`/Nota pronta: NF obrigatória no cartão/.test(${textoBarra})`, 20000);
    assert.match(R.pastas()[0], /-nf-obrigatoria-no-cartao$/);
    assert.strictEqual(R.meta(R.pastas()[0]).montar, undefined);
    assert.deepStrictEqual((await R.estado()).aguardando, []);
  });

  await t.test('"Quando eu estiver livre": sem gravação nem ligação, começa sozinha', async () => {
    assert.ok((await app.avaliar("window.orq.reuniao.comecar('Outra')")).ok);
    await app.esperar(`${BARRA}.classList.contains('gravando')`, 8000);
    await app.espera(1000);
    await R.clicar('terminar'); await R.clicar('terminar-sim');
    await app.esperar(`${BARRA}.classList.contains('aguardando')`, 8000);
    await R.clicar('montar-livre');
    await app.esperar(`/Nota pronta/.test(${textoBarra})`, 20000);
    assert.strictEqual(R.pastas().length, 2);
    assert.deepStrictEqual(app.erros, []);
  });
});

test('gravando outra reunião, a transcrição da anterior fica parada e continua depois', async (t) => {
  const app = await abrirApp({
    config: { mostrarBichinho: false, reunioesPasta: '~/Reuniões', reuniaoResumo: 'claude', reuniaoPrints: false, reuniaoMontar: 'agora' },
    env: { ...ENV, VOZ_FALSO_MS: '1500' },
  });
  t.after(() => app.fechar());
  await app.esperar('!!window.orqReuniao');
  const R = preparar(app);
  // O processo da transcrição desta casa e o estado dele no sistema (T = parado).
  const processo = () => {
    const l = execFileSync('ps', ['-eo', 'pid=,stat=,args='], { encoding: 'utf8' }).split('\n').filter((x) => x.includes('voz-falso.js') && x.includes(app.casa));
    return l.length ? { pid: Number(l[0].trim().split(/\s+/)[0]), stat: l[0].trim().split(/\s+/)[1] } : null;
  };

  await t.test('a primeira termina e começa a virar nota', async () => {
    assert.ok((await app.avaliar("window.orq.reuniao.comecar('A')")).ok);
    await app.esperar(`${BARRA}.classList.contains('gravando')`, 8000);
    await app.espera(1000);
    await R.clicar('terminar'); await R.clicar('terminar-sim');
    await app.esperar(`/Transcrevendo a reunião/.test(${textoBarra})`, 8000);
    for (let i = 0; i < 50 && !processo(); i++) await app.espera(100);
    assert.ok(processo(), 'a transcrição está rodando');
  });

  await t.test('começou a segunda: a anterior pausa (o processo fica parado) e a barra diz', async () => {
    assert.ok((await app.avaliar("window.orq.reuniao.comecar('B')")).ok);
    await app.esperar(`/pausada em \\d+% até você terminar/.test(${textoBarra})`, 8000);
    assert.match(await app.avaliar(textoBarra), /^Gravando \d\d:\d\d 📷 0 ★ 0 Terminar A anterior está pausada em \d+% até você terminar$/);
    const p = processo();
    assert.ok(p && p.stat.startsWith('T'), `parado: ${JSON.stringify(p)}`);
    const antes = (await R.estado()).processando[0].pct;
    await app.espera(3500);
    assert.strictEqual((await R.estado()).processando[0].pct, antes, 'parada, não anda');
  });

  await t.test('terminou a segunda: a anterior continua de onde parou, e as duas viram nota, uma depois da outra', async () => {
    await R.clicar('terminar'); await R.clicar('terminar-sim');
    await app.esperar(`(async () => (await window.orq.reuniao.estado()).notasPausadas === false)()`, 8000);
    for (let i = 0; i < 400 && R.pastas().filter((p) => /-nf-obrigatoria-no-cartao/.test(p)).length < 2; i++) await app.espera(100);
    assert.strictEqual(R.pastas().filter((p) => /-nf-obrigatoria-no-cartao/.test(p)).length, 2, R.pastas().join(', '));
    assert.strictEqual(processo(), null, 'nenhuma transcrição parada sobrou');
    assert.deepStrictEqual(app.erros, []);
  });
});

test('a janela do sistema para escolher a tela sem resposta: o painel diz, e escolher de novo espera a mesma', async (t) => {
  const escolheu = path.join(pastaTemporaria('orq-reuniao-tela-'), 'escolheu');
  const app = await abrirApp({
    config: { mostrarBichinho: false, reunioesPasta: '~/Reuniões', reuniaoResumo: 'claude', reuniaoPrints: true, reuniaoMontar: 'perguntar' },
    env: { ...ENV, ORQ_REUNIAO_TELA_ESPERA: escolheu, ORQ_REUNIAO_ESCOLHA_MS: '1500' },
  });
  t.after(() => app.fechar());
  await app.esperar('!!window.orqReuniao');
  const R = preparar(app);
  const linhas = () => { try { return fs.readFileSync(`${escolheu}.pedidas`, 'utf8').trim().split('\n'); } catch { return []; } };

  await t.test('esperando a escolha: a barra diz onde ela pode estar e o print fica desligado', async () => {
    app.avaliar("window.orq.reuniao.comecar('Com prints')");
    await app.esperar(`/Escolha a tela dos prints na janela do sistema/.test(${textoBarra})`, 8000);
    assert.match(await app.avaliar(`${BARRA}.querySelector('.rb-tela').title`), /Alt\+Tab/);
    assert.strictEqual(await app.avaliar(`${BARRA}.querySelector('[data-rb=print]').disabled`), true);
    assert.strictEqual((await R.estado()).escolhendoTela, true);
  });

  await t.test('sem resposta: os prints desligam com o motivo, e aparece "Escolher a tela"', async () => {
    await app.esperar(`(${botoes}).includes('trocar-tela')`, 8000);
    const e = await R.estado();
    assert.deepStrictEqual([e.printsLigados, e.escolhendoTela], [false, false]);
    assert.match(e.motivoPrints, /não foi respondida/);
    assert.deepStrictEqual(linhas(), ['pedida']);
  });

  await t.test('"Escolher a tela" com a janela antiga ainda aberta: espera a mesma (não pede outra); escolhida, os prints voltam', async () => {
    await R.clicar('trocar-tela');
    await app.esperar(`/Escolha a tela dos prints/.test(${textoBarra})`, 8000);
    for (let i = 0; i < 80 && !linhas().includes('reusada'); i++) await app.espera(100);
    assert.deepStrictEqual(linhas(), ['pedida', 'reusada'], 'esperou a mesma janela, nenhuma a mais');
    fs.writeFileSync(escolheu, 'sim');
    await app.esperar(`(async () => { const e = await window.orq.reuniao.estado(); return e.printsLigados === true && !e.escolhendoTela; })()`, 10000);
    assert.deepStrictEqual(await app.avaliar(botoes), ['print', 'marcar', 'terminar']);
    await app.espera(1500);
    await R.clicar('print');
    await app.esperar(`/📷 1/.test(${textoBarra})`, 15000);
    assert.strictEqual(fs.readdirSync(path.join(R.base, R.pastas()[0], 'prints')).length, 1);
    assert.deepStrictEqual(linhas(), ['pedida', 'reusada']);
  });

  await t.test('terminar: sem erros na tela', async () => {
    await R.clicar('terminar'); await R.clicar('terminar-sim');
    await app.esperar(`${BARRA}.classList.contains('aguardando')`, 8000);
    assert.deepStrictEqual(app.erros, []);
  });
});

// Pedido de 14/12: "eu queria que o orq sempre lesse a transcrição e o resumo das notas (e as
// imagens)". A nota pronta vai à conversa do orquestrador, por trás, uma vez só.
test('a nota pronta vai ao orquestrador por trás, uma vez; com a opção desligada, não vai', async (t) => {
  const reg = path.join(pastaTemporaria('orq-claude-falso-'), 'log.jsonl');
  process.env.CLAUDE_FALSO_LOG = reg;
  const app = await abrirApp({
    config: { mostrarBichinho: false, reunioesPasta: '~/Reuniões', reuniaoResumo: 'claude', reuniaoPrints: false, reuniaoMontar: 'agora' },
    env: ENV,
  });
  t.after(() => { delete process.env.CLAUDE_FALSO_LOG; return app.fechar(); });
  await app.esperar('!!window.orqReuniao && !!window.__orqTeste');
  const R = preparar(app);
  const aoClaude = () => { try { return fs.readFileSync(reg, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch { return []; } }
  const reunioesAoClaude = () => aoClaude().filter((o) => o.type === 'user' && /^<orq-reuniao /.test(typeof o.message.content === 'string' ? o.message.content : JSON.stringify(o.message.content)));
  const linhas = "[...document.querySelectorAll('#mensagens .msg-bastidor-reuniao summary')].map((s) => s.textContent)";

  await t.test('nota pronta: o orquestrador recebe o caminho da nota e dos prints; a conversa mostra uma linha discreta', async () => {
    assert.ok((await app.avaliar("window.orq.reuniao.comecar('')")).ok);
    await app.esperar(`${BARRA}.classList.contains('gravando')`, 8000);
    await app.espera(1200);
    await R.clicar('terminar'); await R.clicar('terminar-sim');
    await app.esperar(`/Nota pronta: NF obrigatória no cartão/.test(${textoBarra})`, 20000);
    await app.esperar(`${linhas}.length === 1`, 15000);
    assert.deepStrictEqual(await app.avaliar(linhas), ['🎙 Nota da reunião para o orquestrador ler: NF obrigatória no cartão']);
    assert.ok(!(await app.avaliar("[...document.querySelectorAll('#mensagens .msg-voce')].some((b) => b.innerText.includes('orq-reuniao'))")), 'não vira balão do usuário');
    const pasta = R.pastas()[0];
    assert.match(pasta, /-nf-obrigatoria-no-cartao$/);
    const msgs = reunioesAoClaude();
    assert.strictEqual(msgs.length, 1);
    const texto = msgs[0].message.content;
    assert.ok(texto.includes(`- a nota: ${path.join(R.base, pasta, 'reuniao.md')} (resumo, decisões, pendências e a transcrição completa`), texto);
    assert.match(texto, /esta reunião não tem prints/);
    assert.strictEqual(R.meta(pasta).orquestrador, 'entregue');
    await app.espera(1500);
    assert.strictEqual(reunioesAoClaude().length, 1, 'entregue uma vez só');
  });

  await t.test('Configurações › "O orquestrador lê a nota" desligado: a nota nova não vai', async () => {
    await app.avaliar("window.orq.config.gravar({ reuniaoOrquestrador: false })");
    assert.ok((await app.avaliar("window.orq.reuniao.comecar('')")).ok);
    await app.esperar(`${BARRA}.classList.contains('gravando')`, 8000);
    await app.espera(1200);
    await R.clicar('terminar'); await R.clicar('terminar-sim');
    const prontaNova = () => R.pastas().find((p) => { try { const m = R.meta(p); return m.estado === 'pronta' && m.orquestrador === undefined; } catch { return false; } });
    for (let i = 0; i < 100 && !prontaNova(); i++) await app.espera(200);
    const nova = prontaNova();
    assert.ok(nova, JSON.stringify(R.pastas().map((p) => [p, R.meta(p).estado, R.meta(p).orquestrador])));
    await app.espera(1500);
    assert.strictEqual(reunioesAoClaude().length, 1);
    assert.strictEqual(await app.avaliar(`${linhas}.length`), 1);
  });
});
