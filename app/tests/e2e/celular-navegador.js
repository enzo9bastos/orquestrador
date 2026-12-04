// O "celular" dos testes de tela: um Electron à parte que abre a página do celular como o
// Chrome do celular abriria, digita o código de 6 dígitos, toca na pergunta, responde e, no chat
// do orquestrador, manda mensagem, foto e um "!". Imprime uma linha JSON com o que viu. Uso: electron celular-navegador.js <url> <código>
// Com o código "qr", a url é a do QR (com #codigo=) e ele só confere que ligou sozinho.
const { app, BrowserWindow } = require('electron');

const [URL_, CODIGO] = process.argv.slice(-2);
const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));
app.whenReady().then(async () => {
  const visto = { erros: [] };
  let js; let ate;
  try {
    const w = new BrowserWindow({ width: 412, height: 915, show: false });
    w.webContents.on('console-message', (_e, nivel, msg) => { if (nivel >= 3) visto.erros.push(msg); });
    js = (c) => w.webContents.executeJavaScript(c);
    ate = async (expr, ms = 8000) => { for (let i = 0; i < ms / 100; i++) { if (await js(`!!(${expr})`)) return true; await espera(100); } throw new Error(`não aconteceu: ${expr}`); };
    await w.loadURL(URL_);
    if (CODIGO === 'qr') { // aberto pelo link do QR: liga sozinho e para aqui
      await ate("/esperando por você/.test(document.getElementById('resumo').textContent) && !document.getElementById('lista').hidden");
      visto.parear = !(await js("document.getElementById('parear').hidden"));
      visto.endereco = await js('location.pathname + location.hash');
      visto.resumo = await js("document.getElementById('resumo').textContent");
    } else await digitarEResponder();
  } catch (e) {
    visto.falha = e.message;
    // O que a tela mostrava quando parou (para entender a falha).
    try { visto.tela = await js("JSON.stringify({ chat: document.getElementById('chat-msgs').innerText.slice(-1500), dica: document.getElementById('chat-dica').textContent, situacao: document.getElementById('chat-situacao').textContent, oculto: document.getElementById('chat').hidden })"); } catch { /* sem tela */ }
  }
  process.stdout.write(`${JSON.stringify(visto)}\n`);
  app.quit();

  async function digitarEResponder() {
    await ate("!document.getElementById('parear').hidden");
    visto.parear = true;
    await js(`document.getElementById('pr-codigo').value = '${CODIGO}'; document.getElementById('pr-form').requestSubmit()`);
    await ate("document.querySelector('.cartao[data-id]')");
    visto.resumo = await js("document.getElementById('resumo').textContent");
    visto.faixaAvisos = await js("!!document.getElementById('ativar-avisos') && document.getElementById('ativar-avisos').getAttribute('href')");
    await js("document.querySelector('.cartao[data-id]').click()");
    await ate("document.querySelector('.contexto img') && document.querySelector('.contexto img').complete && document.querySelector('.contexto img').naturalWidth > 0");
    visto.contexto = await js("document.querySelector('.contexto').innerText");
    visto.pergunta = await js("document.querySelector('.pergunta').textContent");
    await js("document.querySelector('[data-op=\"Sim\"]').click()");
    await ate("!document.getElementById('lista').hidden && !document.querySelector('.cartao[data-id]')");
    visto.respondeu = true;
    // O chat: abre a conversa do orquestrador pela lista, vê o que já houve, manda mensagem
    // (o Claude escreve aos poucos), manda foto e roda um "!".
    await ate("document.querySelector('[data-conv=\"orquestrador\"]')");
    await js("document.querySelector('[data-conv=\"orquestrador\"]').click()");
    await ate("!document.getElementById('chat').hidden && document.querySelectorAll('#chat-msgs .msg').length > 0");
    visto.chatInicial = await js("document.getElementById('chat-msgs').innerText");
    // Com as imagens carregadas, o chat abre no fim (a última mensagem à vista).
    await ate("[...document.querySelectorAll('#chat-msgs img')].every((i) => i.complete) && innerHeight + scrollY >= document.documentElement.scrollHeight - 4");
    visto.abriuNoFim = true;
    const mandar = (t) => js(`document.getElementById('chat-texto').value = ${JSON.stringify(t)}; document.getElementById('chat-form').requestSubmit()`);
    // A primeira mensagem leva junto a saída do "!" de antes (como no app); o Claude falso responde "ok".
    await mandar('oi do celular');
    await ate("[...document.querySelectorAll('#chat-msgs .msg')].slice(-2).map((x) => x.innerText.trim()).join('|') === 'oi do celular|ok'");
    await mandar('manda 60 deltas');
    visto.viuEscrevendo = false;
    for (let i = 0; i < 150; i++) {
      if (await js("!!document.getElementById('chat-parcial')")) visto.viuEscrevendo = true;
      if (await js("/d59/.test(document.getElementById('chat-msgs').innerText) && !document.getElementById('chat-parcial')")) break;
      await espera(20);
    }
    await ate("/d59/.test(document.getElementById('chat-msgs').innerText) && !document.getElementById('chat-parcial')");
    visto.meuBalao = await js("[...document.querySelectorAll('#chat-msgs .msg.eu')].map((x) => x.innerText.trim()).pop()");
    // Foto: como se escolhida na galeria.
    await js(`(async () => {
      const cv = document.createElement('canvas'); cv.width = 40; cv.height = 30; cv.getContext('2d').fillRect(0, 0, 40, 30);
      const b = await new Promise((ok) => cv.toBlob(ok, 'image/png'));
      const dt = new DataTransfer(); dt.items.add(new File([b], 'foto.png', { type: 'image/png' }));
      const inp = document.getElementById('chat-foto'); inp.files = dt.files; inp.dispatchEvent(new Event('change'));
    })()`);
    await ate("document.querySelectorAll('#chat-anexos .anexo').length === 1");
    await mandar('foto do celular');
    await ate("[...document.querySelectorAll('#chat-msgs .msg.eu')].some((x) => /foto do celular/.test(x.innerText) && x.querySelector('img') && x.querySelector('img').naturalWidth > 0)");
    visto.foto = true;
    await mandar('!echo oi-pelo-navegador');
    await ate("[...document.querySelectorAll('#chat-msgs .msg.shell')].some((x) => /oi-pelo-navegador/.test(x.innerText) && /terminou bem/i.test(x.innerText))", 15000);
    visto.saida = await js("[...document.querySelectorAll('#chat-msgs .msg.shell')].pop().querySelector('.saida').textContent");
  }
});
