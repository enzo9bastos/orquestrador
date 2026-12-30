// Área: conversa (botão "ir para a mensagem mais recente")
// Pedido de 30/12: "quando eu subir no histórico da conversa, não tem botão para voltar até o fim".
const test = require('node:test');
const assert = require('node:assert');
const { abrirApp } = require('./app');

for (const idioma of ['pt-BR', 'en']) {
  test(`subir na conversa: o botão leva de volta ao fim (${idioma})`, async (t) => {
    const app = await abrirApp({ config: { mostrarBichinho: false, idioma } });
    t.after(() => app.fechar());
    await app.esperar('!!window.__orqTeste');
    const en = idioma === 'en';
    const falar = (texto) => app.avaliar(`window.__orqTeste.desenharEvento(${JSON.stringify({ tipo: 'assistant', message: { role: 'assistant', content: [{ type: 'text', text: texto }] } })})`);
    const estado = () => app.avaliar("(() => { const c = document.getElementById('mensagens'); const b = document.getElementById('ir-ao-fim'); const r = b.getBoundingClientRect(); return { aVista: r.width > 0, texto: r.width > 0 ? b.innerText.trim() : '', noFim: c.scrollHeight - c.scrollTop - c.clientHeight < 5 }; })()");
    const VISTO = "!document.getElementById('ir-ao-fim').hidden"; // o aviso de rolagem da janela de teste pode demorar
    const subir = async () => { await app.avaliar("document.getElementById('mensagens').scrollTop = 0"); await app.esperar(`${VISTO} === true`, 5000); };
    const sumiu = () => app.esperar(`${VISTO} === false`, 5000);

    await t.test('no fim da conversa o botão não aparece', async () => {
      for (let i = 1; i <= 40; i++) await falar(`Resposta número ${i}.\n\nSegundo parágrafo.`);
      await app.avaliar("(() => { const c = document.getElementById('mensagens'); c.scrollTop = c.scrollHeight; })()"); // o gancho de teste desenha sem rolar
      await app.espera(150);
      assert.deepStrictEqual(await estado(), { aVista: false, texto: '', noFim: true });
    });

    await t.test('subiu: ele aparece; um clique leva ao fim, some e deixa o teclado na caixa de mensagem', async () => {
      await subir();
      assert.deepStrictEqual(await estado(), { aVista: true, texto: '', noFim: false });
      assert.strictEqual(await app.avaliar("document.getElementById('ir-ao-fim').title"), en ? 'Go to the latest message' : 'Ir para a mensagem mais recente');
      await app.avaliar("document.getElementById('ir-ao-fim').click()");
      await sumiu();
      assert.deepStrictEqual(await estado(), { aVista: false, texto: '', noFim: true });
      assert.strictEqual(await app.avaliar('document.activeElement.id'), 'entrada');
    });

    await t.test('chegou mensagem com a pessoa lá em cima: a tela não desce, e o botão avisa', async () => {
      await subir();
      await falar('Acabou de chegar.');
      await app.esperar("!document.getElementById('ir-ao-fim-novas').hidden", 3000);
      assert.deepStrictEqual(await estado(), { aVista: true, texto: en ? 'New messages' : 'Mensagens novas', noFim: false });
      assert.strictEqual(await app.avaliar("document.getElementById('mensagens').scrollTop"), 0);
    });

    await t.test('descer à mão também tira o botão e o aviso; subir de novo não mostra o aviso velho', async () => {
      await app.avaliar("(() => { const c = document.getElementById('mensagens'); c.scrollTop = c.scrollHeight; })()");
      await sumiu();
      await app.espera(1200); // o aviso da rolagem do clique já chegou
      await subir();
      assert.deepStrictEqual(await estado(), { aVista: true, texto: '', noFim: false });
    });

    await t.test('trocar para uma conversa nova (vazia): o botão não fica para trás', async () => {
      await app.avaliar('window.orq.conversa.nova().then((i) => window.__orqTeste.trocar(i))');
      await sumiu();
    });

    await t.test('sem erros na tela', () => assert.deepStrictEqual(app.erros, []));
  });
}
