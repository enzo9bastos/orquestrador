// O "celular" dos testes de tela: um Electron à parte que abre a página do celular como o
// Chrome do celular abriria, digita o código de 6 dígitos, toca na pergunta, responde e roda um
// "!". Imprime uma linha JSON com o que viu. Uso: electron celular-navegador.js <url> <código>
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
  } catch (e) { visto.falha = e.message; }
  process.stdout.write(`${JSON.stringify(visto)}\n`);
  app.quit();

  async function digitarEResponder() {
    await ate("!document.getElementById('parear').hidden");
    visto.parear = true;
    await js(`document.getElementById('pr-codigo').value = '${CODIGO}'; document.getElementById('pr-form').requestSubmit()`);
    await ate("document.querySelector('.cartao')");
    visto.resumo = await js("document.getElementById('resumo').textContent");
    visto.faixaAvisos = await js("!!document.getElementById('ativar-avisos') && document.getElementById('ativar-avisos').getAttribute('href')");
    await js("document.querySelector('.cartao').click()");
    await ate("document.querySelector('.contexto img') && document.querySelector('.contexto img').complete && document.querySelector('.contexto img').naturalWidth > 0");
    visto.contexto = await js("document.querySelector('.contexto').innerText");
    visto.pergunta = await js("document.querySelector('.pergunta').textContent");
    await js("document.querySelector('[data-op=\"Sim\"]').click()");
    await ate("!document.getElementById('lista').hidden && !document.querySelector('.cartao')");
    visto.respondeu = true;
    await js("document.getElementById('rodar-texto').value = '!echo oi-pelo-navegador'; document.getElementById('rodar').requestSubmit()");
    await ate("/terminou bem/.test(document.getElementById('dt-passo').textContent)");
    visto.saida = await js("document.querySelector('.comando.saida').textContent");
  }
});
