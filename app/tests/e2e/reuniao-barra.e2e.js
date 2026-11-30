// Área: voz (modo reunião: a barra de cima)
// Pedido de 30/11: começou outra reunião logo depois de terminar uma, e a anterior estava sendo
// transcrita ao mesmo tempo, sem nada na tela dizendo. "Seria bom eu ter visual ali que ele tá
// transcrevendo isso e que tá gravando também." A barra de gravando mostra a anterior sendo montada.
const test = require('node:test');
const assert = require('node:assert');
const { abrirApp } = require('./app');

test('barra da reunião: gravando esta e montando a anterior, as duas coisas à vista', async (t) => {
  const app = await abrirApp();
  t.after(() => app.fechar());
  await app.esperar('!!(window.orqReuniao && window.orqReuniao.desenharCom)');
  const barra = () => app.avaliar("(() => { const b = document.getElementById('reuniao-barra'); return { visivel: !b.hidden, classe: b.className, texto: b.innerText.replace(/\\s+/g, ' ').trim(), botoes: [...b.querySelectorAll('[data-rb]')].map((x) => x.dataset.rb), roda: !!b.querySelector('.rb-roda') }; })()");
  const gravando = { gravando: true, inicio: Date.now() - 358000, prints: 0, marcas: 0, printsLigados: true };

  await t.test('só gravando: como antes, sem nada a mais', async () => {
    await app.avaliar(`window.orqReuniao.desenharCom(${JSON.stringify({ ...gravando, processando: [] })})`);
    const b = await barra();
    assert.match(b.texto, /^Gravando 05:5\d/);
    assert.doesNotMatch(b.texto, /Transcrevendo/);
    assert.deepStrictEqual(b.botoes, ['print', 'marcar', 'terminar']);
  });

  await t.test('gravando e transcrevendo a anterior: as duas coisas, com a porcentagem', async () => {
    await app.avaliar(`window.orqReuniao.desenharCom(${JSON.stringify({ ...gravando, processando: [{ pasta: '/x/2026-11-30-10h03-reuniao', fase: 'transcrevendo', pct: 45 }] })})`);
    const b = await barra();
    assert.match(b.texto, /^Gravando 05:5\d .*Transcrevendo a anterior 45%$/);
    assert.ok(b.roda, 'com o sinal de que está trabalhando');
    assert.deepStrictEqual(b.botoes, ['print', 'marcar', 'terminar'], 'os botões da gravação continuam');
    assert.strictEqual(b.classe, 'reuniao-barra gravando');
  });

  await t.test('a anterior no resumo e outra na fila (uma reunião por vez)', async () => {
    await app.avaliar(`window.orqReuniao.desenharCom(${JSON.stringify({ ...gravando, processando: [{ pasta: '/x/a', fase: 'resumindo', pct: 100 }, { pasta: '/x/b', fase: 'na-fila', pct: 0 }] })})`);
    assert.match((await barra()).texto, /Escrevendo o resumo da anterior… · 1 na fila$/);
  });

  await t.test('sem gravar, só montando: como antes; com outra esperando, diz quantas na fila', async () => {
    await app.avaliar(`window.orqReuniao.desenharCom(${JSON.stringify({ gravando: false, processando: [{ pasta: '/x/a', fase: 'transcrevendo', pct: 70 }] })})`);
    let b = await barra();
    assert.deepStrictEqual([b.texto, b.classe], ['Transcrevendo a reunião… 70%', 'reuniao-barra montando']);
    await app.avaliar(`window.orqReuniao.desenharCom(${JSON.stringify({ gravando: false, processando: [{ pasta: '/x/a', fase: 'transcrevendo', pct: 70 }, { pasta: '/x/b', fase: 'na-fila', pct: 0 }] })})`);
    b = await barra();
    assert.strictEqual(b.texto, 'Transcrevendo a reunião… 70% · 1 na fila');
  });

  await t.test('sem erros na tela', () => assert.deepStrictEqual(app.erros, []));
});
