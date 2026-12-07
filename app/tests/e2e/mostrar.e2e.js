// Área: conversa (ferramenta "mostrar")
// Pedido de 07/12: "ele diz que trouxe as prints e não trouxe nada". O Claude falso repete o caso: o
// texto chega só como resumo e a pergunta cita prints. O app devolve a pergunta, ele mostra e pergunta de novo.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { abrirApp } = require('./app');

// PNG de 600×900, uma cor: alto o bastante para empurrar o cartão da pergunta quando carrega.
const zlib = require('zlib');
const PNG = (() => {
  const pedaco = (tipo, dados) => { const t = Buffer.concat([Buffer.from(tipo), dados]); const n = Buffer.alloc(4); n.writeUInt32BE(dados.length); const c = Buffer.alloc(4); c.writeUInt32BE(zlib.crc32(t)); return Buffer.concat([n, t, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(600, 0); ihdr.writeUInt32BE(900, 4); ihdr[8] = 8;
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), pedaco('IHDR', ihdr), pedaco('IDAT', zlib.deflateSync(Buffer.alloc(601 * 900))), pedaco('IEND', Buffer.alloc(0))]);
})();

test('a pergunta que cita prints só vira cartão depois do print à vista; o resumo aparece em letra pequena', async (t) => {
  const app = await abrirApp({ arquivos: { 'site/depois.png': process.env.ORQ_FOTO_PRINT ? fs.readFileSync(process.env.ORQ_FOTO_PRINT) : PNG } });
  t.after(() => app.fechar());
  await app.esperar('!!window.__orqTeste');
  await app.avaliar(`window.orq.conversa.mandar('orquestrador', ${JSON.stringify(`perde o texto, mostra ${path.join(app.casa, 'site/depois.png')} e pergunta`)})`);
  await app.esperar("!!document.querySelector('#mensagens .cartao-pedido')", 10000);
  await app.esperar("(() => { const i = document.querySelector('#mensagens .midia-conversa img'); return i && i.complete && i.naturalWidth > 0; })()", 8000);
  const v = await app.avaliar(`(() => {
    const q = (s) => document.querySelector('#mensagens ' + s);
    const antes = (a, b) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    return { nota: q('.nota-claude').textContent, tabela: q('.texto-claude table').innerText, ordem: [antes(q('.nota-claude'), q('.midia-conversa')), antes(q('.midia-conversa'), q('.cartao-pedido'))],
      cartoes: document.querySelectorAll('#mensagens .cartao-pedido').length, crua: /orq-app|mcp__/.test(q('').innerText || document.getElementById('mensagens').innerText) };
  })()`.replace("q('').innerText || ", ''));
  assert.strictEqual(v.nota, 'Os prints estão prontos, mas são de bancada.');
  assert.match(v.tabela, /caixinha à vista/);
  assert.deepStrictEqual(v.ordem, [true, true]);
  assert.strictEqual(v.cartoes, 1);
  await app.espera(300);
  assert.ok(await app.avaliar("(() => { const c = document.getElementById('mensagens').getBoundingClientRect(); const p = document.querySelector('#mensagens .cartao-pedido').getBoundingClientRect(); return p.bottom <= c.bottom + 2 && p.top >= c.top; })()"), 'a imagem que carrega depois não tira o cartão da vista');
  assert.strictEqual(v.crua, false, 'o nome interno da ferramenta não aparece');
  if (process.env.ORQ_FOTO) { await app.avaliar("document.querySelectorAll('#mensagens .midia-conversa img').forEach((i) => { i.style.maxHeight = '170px'; i.style.width = 'auto'; }); document.querySelector('#mensagens .cartao-pedido').scrollIntoView({ block: 'end' })"); await app.espera(500); await app.print(process.env.ORQ_FOTO); }
});
