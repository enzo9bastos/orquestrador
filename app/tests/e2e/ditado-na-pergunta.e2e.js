// Área: conversa (responder por voz as perguntas do Claude) [sozinho]
// Pedido de 29/12 (com print do cartão): "eu quero conseguir responder as perguntas do orq por voz
// também". O campo "Outra resposta" tem o próprio microfone. O microfone e o motor são programas
// de mentira, como em ditado.e2e.js: um teste nunca abre o microfone de verdade.
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const fs = require('fs');
const { pastaTemporaria } = require('../temporarias');
const { abrirApp } = require('./app');

const MOTOR = path.join(__dirname, '..', 'unit', 'ditado-falso.js');
const CAPTURA = path.join(__dirname, '..', 'unit', 'captura-falsa.js');
const vivo = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const ESTADO = 'window.orqDitado.estado().estado';

test('perguntas do Claude: dá para responder falando', async (t) => {
  const pasta = pastaTemporaria('orq-ditado-pergunta-');
  const arq = { motor: path.join(pasta, 'motor.json'), mic: path.join(pasta, 'mic.json'), logMic: path.join(pasta, 'mic.log') };
  const app = await abrirApp({
    config: { mostrarBichinho: false },
    env: {
      ORQ_DITADO_MOTOR: JSON.stringify([process.execPath, MOTOR]), ORQ_DITADO_CAPTURA: JSON.stringify([process.execPath, CAPTURA]),
      DITADO_FALSO_CONTROLE: arq.motor, CAPTURA_FALSA_CONTROLE: arq.mic, CAPTURA_FALSA_LOG: arq.logMic,
      CAPTURA_FALSA_MS: '60', DITADO_FALSO_CARGA_MS: '200',
    },
  });
  t.after(() => app.fechar());
  await app.esperar('!!window.__orqTeste && !!window.orqDitado');
  const falar = (motor) => { fs.writeFileSync(arq.motor, JSON.stringify(motor)); fs.writeFileSync(arq.mic, '{}'); };
  const cartao = (id) => `document.querySelector('[data-pedido="${id}"]')`;
  const campo = (id, i = 0) => `${cartao(id)}.querySelectorAll('.outra')[${i}]`;
  const mic = (id, i = 0) => `${cartao(id)}.querySelectorAll('.ditar-resposta')[${i}]`;
  const opcoes = [{ label: 'Sim' }, { label: 'Não' }];
  const perguntar = async (id, qs) => {
    const p = { id, ferramenta: 'AskUserQuestion', entrada: { questions: qs.map((q) => ({ header: 'Tema', question: q, multiSelect: false, options: opcoes })) } };
    await app.avaliar(`window.__orqTeste.pedidos.set('${id}', ${JSON.stringify(p)}); window.__orqTeste.cartaoPedido(${JSON.stringify(p)})`);
  };
  const ouvindo = () => app.esperar(`${ESTADO} === 'ouvindo'`, 8000);
  const parado = () => app.esperar(`${ESTADO} === 'parado'`, 8000);
  const respostas = (id) => app.avaliar(`[...${cartao(id)}.querySelectorAll('.resposta-dada p')].map((x) => x.textContent)`);
  const micSolto = async () => {
    const pids = fs.readFileSync(arq.logMic, 'utf8').trim().split('\n').map((l) => JSON.parse(l).pid);
    for (let i = 0; i < 150 && pids.some(vivo); i++) await app.espera(20);
    return !pids.some(vivo);
  };
  const faixaEm = () => app.avaliar("(() => { const f = document.getElementById('ditando'); return { noCartao: !!f.closest('.cartao-pedido'), noCompositor: !!f.closest('#compositor'), aVista: !f.hidden }; })()");

  await t.test('cada pergunta tem o seu microfone, dentro do campo', async () => {
    await perguntar('v1', ['Como tratar o cadastro?', 'Pode ser hoje?']);
    const r = await app.avaliar(`[0, 1].map((i) => { const c = ${cartao('v1')}.querySelectorAll('.outra')[i].getBoundingClientRect(); const b = ${cartao('v1')}.querySelectorAll('.ditar-resposta')[i]; const m = b.getBoundingClientRect(); return { dentro: m.left > c.left && m.right <= c.right && m.top >= c.top && m.bottom <= c.bottom, titulo: b.title, ligado: b.getAttribute('aria-pressed') }; })`);
    const um = { dentro: true, titulo: 'Ditar a resposta: fale e o texto aparece aqui', ligado: 'false' };
    assert.deepStrictEqual(r, [um, um]);
  });

  await t.test('falar escreve naquele campo (não na caixa de mensagem), desmarca a opção e a faixa fica no cartão', async () => {
    falar({ falas: ['Deixa um campo para digitar o fornecedor.'] });
    await app.avaliar(`document.getElementById('entrada').value = 'rascunho'; ${cartao('v1')}.querySelectorAll('.opcao')[0].click()`);
    await app.avaliar(`${mic('v1')}.click()`);
    await ouvindo();
    assert.deepStrictEqual(await faixaEm(), { noCartao: true, noCompositor: false, aVista: true });
    assert.deepStrictEqual(await app.avaliar(`[${mic('v1')}.classList.contains('ligado'), document.getElementById('ditar').classList.contains('ligado')]`), [true, false]);
    await app.esperar(`${campo('v1')}.value === 'Deixa um campo para digitar o fornecedor.'`, 8000);
    assert.deepStrictEqual(await app.avaliar(`[document.getElementById('entrada').value, ${campo('v1', 1)}.value, ${cartao('v1')}.querySelectorAll('.opcao.marcada').length]`), ['rascunho', '', 0]);
  });

  await t.test('o microfone da segunda pergunta: o da primeira para, e a fala nova vai para a segunda', async () => {
    falar({ falas: ['Hoje eu não posso.'] });
    await app.avaliar(`${mic('v1', 1)}.click()`);
    await app.esperar(`${mic('v1', 1)}.classList.contains('ligado') && !${mic('v1')}.classList.contains('ligado')`, 8000);
    await app.esperar(`${campo('v1', 1)}.value === 'Hoje eu não posso.'`, 8000);
    assert.strictEqual(await app.avaliar(`${campo('v1')}.value`), 'Deixa um campo para digitar o fornecedor.');
  });

  await t.test('"Responder" com o microfone aberto: responde uma vez, solta o microfone e a faixa volta para a caixa', async () => {
    await app.avaliar(`(() => { const b = ${cartao('v1')}.querySelector('[data-enviar-resposta]'); b.click(); b.click(); })()`);
    await app.esperar(`${cartao('v1')}.classList.contains('respondido')`, 8000);
    assert.deepStrictEqual(await respostas('v1'), ['Deixa um campo para digitar o fornecedor.', 'Hoje eu não posso.']);
    await parado();
    assert.deepStrictEqual(await faixaEm(), { noCartao: false, noCompositor: true, aVista: false });
    assert.ok(await micSolto());
  });

  await t.test('"Responder" no meio da frase: o fecho da última frase entra na resposta', async () => {
    await perguntar('v2', ['E agora?']);
    falar({ falas: ['um dois três quatro cinco seis sete oito nove dez onze doze treze quatorze quinze dezesseis.'], fimDoParar: ' (fecho)' });
    await app.avaliar(`${mic('v2')}.click()`);
    await app.esperar(`/um dois três/.test(${campo('v2')}.value)`, 8000);
    await app.avaliar(`${cartao('v2')}.querySelector('[data-enviar-resposta]').click()`);
    await app.esperar(`${cartao('v2')}.classList.contains('respondido')`, 8000);
    assert.match((await respostas('v2'))[0], /^um dois três( \S+)* \(fecho\)$/);
  });

  await t.test('escolher uma opção com o microfone aberto: vale a opção, e ele para', async () => {
    await perguntar('v3', ['Um?', 'Dois?']);
    falar({ falas: ['um dois três quatro cinco seis sete oito nove dez onze doze treze quatorze quinze dezesseis.'] });
    await app.avaliar(`${mic('v3')}.click()`);
    await app.esperar(`/um dois/.test(${campo('v3')}.value)`, 8000);
    await app.avaliar(`${cartao('v3')}.querySelectorAll('.opcao')[1].click()`);
    assert.strictEqual(await app.avaliar(ESTADO), 'parado');
    await app.espera(500);
    assert.deepStrictEqual(await app.avaliar(`[${campo('v3')}.value, ${cartao('v3')}.querySelectorAll('.opcao')[1].classList.contains('marcada')]`), ['', true]);
    assert.ok(await micSolto());
  });

  await t.test('atalho com o teclado no campo dita nele, e o Esc para sem apagar', async () => {
    falar({ falas: ['Pelo atalho.'] });
    await app.avaliar(`${campo('v3', 1)}.focus()`);
    for (const type of ['rawKeyDown', 'keyUp']) await app.cdp('Input.dispatchKeyEvent', { type, modifiers: 10, key: 'D', code: 'KeyD', windowsVirtualKeyCode: 68 });
    await app.esperar(`${campo('v3', 1)}.value === 'Pelo atalho.'`, 8000);
    await app.tecla('Escape', 'Escape', 27);
    await parado();
    assert.strictEqual(await app.avaliar(`${campo('v3', 1)}.value`), 'Pelo atalho.');
  });

  await t.test('trocar de conversa com o microfone aberto: ele é solto, e o da caixa de mensagem continua funcionando', async () => {
    falar({ falas: ['um dois três quatro cinco seis sete oito nove dez onze doze treze quatorze quinze dezesseis.'] });
    await app.avaliar(`${mic('v3', 1)}.click()`);
    await ouvindo();
    await app.avaliar('window.orq.conversa.nova().then((i) => window.__orqTeste.trocar(i))');
    await parado();
    assert.ok(await micSolto());
    assert.deepStrictEqual(await faixaEm(), { noCartao: false, noCompositor: true, aVista: false });
    falar({ falas: ['Na caixa de sempre.'] });
    await app.avaliar("document.getElementById('entrada').value = ''; document.getElementById('ditar').click()");
    await app.esperar("document.getElementById('entrada').value === 'Na caixa de sempre.'", 8000);
    await app.avaliar("document.getElementById('ditar').click()");
    await parado();
  });

  await t.test('com o "enviar por voz" ligado, a frase combinada responde o cartão', async () => {
    await app.avaliar('window.orq.config.gravar({ ditadoEnviarPorVoz: true })');
    await perguntar('v4', ['Fechamos assim?']);
    falar({ falas: ['Pode fechar. Enviar mensagem.'] });
    await app.avaliar(`${mic('v4')}.click()`);
    await app.esperar(`${cartao('v4')}.classList.contains('respondido')`, 8000);
    assert.deepStrictEqual(await respostas('v4'), ['Pode fechar.']);
    await parado();
  });

  await t.test('resposta secreta não tem microfone', async () => {
    const p = { id: 'v5', ferramenta: 'AskUserQuestion', entrada: { questions: [{ id: 's', header: 'Senha', question: 'Qual?', isSecret: true, options: [] }] } };
    await app.avaliar(`window.__orqTeste.pedidos.set('v5', ${JSON.stringify(p)}); window.__orqTeste.cartaoPedido(${JSON.stringify(p)})`);
    assert.strictEqual(await app.avaliar(`${cartao('v5')}.querySelectorAll('.ditar-resposta').length`), 0);
  });

  await t.test('sem erros na tela', () => assert.deepStrictEqual(app.erros, []));
});
