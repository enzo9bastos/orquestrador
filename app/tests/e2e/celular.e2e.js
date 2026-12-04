// Área: celular (pedido de 04/12: responder pelo celular o que espera por você, e rodar comandos)
// O app de verdade, com o Claude falso; o "celular" é este teste, falando HTTP com o servidor do
// app (em 127.0.0.1 só nos testes; de verdade, só no endereço do Wi-Fi).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const http = require('http');
const { spawnSync } = require('child_process');
const { pastaTemporaria } = require('../temporarias');
const { abrirApp } = require('./app');

const linhas = (arq) => { try { return fs.readFileSync(arq, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch { return []; } };

test('celular: parear, ver o pedido com o que veio antes, responder e rodar comando', async (t) => {
  const pasta = pastaTemporaria('orq-celular-e2e-');
  const log = path.join(pasta, 'log.jsonl');
  const img = path.join(pasta, 'exemplo.png');
  fs.writeFileSync(img, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')); // PNG de 1 pixel
  process.env.CLAUDE_FALSO_LOG = log;
  process.env.ORQ_CELULAR_LOCAL = '1';
  const app = await abrirApp({ config: { mostrarBichinho: false, celularLigado: true, celularResponder: true, celularComandos: true, celularConversar: true } });
  t.after(() => { delete process.env.CLAUDE_FALSO_LOG; delete process.env.ORQ_CELULAR_LOCAL; return app.fechar(); });
  await app.esperar('!!window.__orqTeste');
  await app.esperar('window.orq.celular.estado().then((e) => (window.__cel = e)) && !!(window.__cel && window.__cel.url)', 10000);
  const url = await app.avaliar('window.__cel.url');
  const host = url.replace('http://', '');
  let chave = null;
  const pedir = (caminho, corpo) => new Promise((ok, falha) => {
    const dados = corpo === undefined ? null : Buffer.from(JSON.stringify(corpo));
    const req = http.request(`${url}${caminho}`, { method: dados ? 'POST' : 'GET', headers: { Host: host, ...(chave ? { Authorization: `Bearer ${chave}` } : {}), ...(dados ? { 'Content-Type': 'application/json', 'Content-Length': dados.length } : {}) } }, (res) => {
      const p = []; res.on('data', (c) => p.push(c)); res.on('end', () => { const txt = Buffer.concat(p).toString('utf8'); let json = null; try { json = JSON.parse(txt); } catch { /* */ } ok({ status: res.statusCode, json, txt, tipo: res.headers['content-type'] }); });
    });
    req.on('error', falha); if (dados) req.write(dados); req.end();
  });
  const esperarPendencia = async (tipo) => {
    for (let i = 0; i < 60; i++) { const e = (await pedir('/api/estado')).json; const p = (e.pendencias || []).find((x) => x.item && x.item.tipo === tipo); if (p) return p; await app.espera(250); }
    throw new Error(`a pendência "${tipo}" não chegou ao celular`);
  };
  const respostas = () => linhas(log).filter((o) => o.type === 'control_response').map((o) => o.response.response);

  await t.test('Configurações › Celular: situação, código de 6 dígitos e o celular que ligou', async () => {
    await app.avaliar("document.getElementById('abrir-config').click(); document.getElementById('config-aba-celular').click()");
    await app.esperar("/Ligado: o celular abre http:\\/\\/127\\.0\\.0\\.1:\\d+ no mesmo Wi-Fi\\./.test(document.getElementById('config-celular-estado').textContent)", 5000);
    // A explicação fica numa tela à parte: "Ver explicação" abre; Esc fecha só ela.
    assert.strictEqual(await app.avaliar("document.getElementById('celular-ajuda').hidden"), true);
    await app.avaliar("document.getElementById('config-celular-ajuda').click()");
    assert.strictEqual(await app.visivel('#celular-ajuda .celular-ajuda'), 'ok');
    assert.match(await app.avaliar("document.getElementById('celular-ajuda').innerText"), /Como ligar o celular[\s\S]*Avisos com a tela apagada[\s\S]*ntfy[\s\S]*Responder e rodar comandos[\s\S]*Segurança[\s\S]*não é criptografada[\s\S]*Se não funcionar/i);
    await app.avaliar("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))");
    assert.strictEqual(await app.avaliar("document.getElementById('celular-ajuda').hidden"), true);
    assert.strictEqual(await app.avaliar("document.getElementById('config').hidden"), false, 'Esc fechou só a explicação');
    await app.avaliar("document.getElementById('config-celular-parear').click()");
    await app.esperar("!document.getElementById('config-celular-codigo').hidden", 5000);
    const numero = (await app.avaliar("document.getElementById('config-celular-numero').textContent")).replace(/\D/g, '');
    assert.match(numero, /^\d{6}$/);
    // O QR aparece desenhado ao lado do código (a imagem carregou, com tamanho).
    await app.esperar("(() => { const q = document.getElementById('config-celular-qr'); return q.complete && q.naturalWidth > 0 && q.getBoundingClientRect().width > 100; })()", 5000);
    assert.match(await app.avaliar("document.getElementById('config-celular-qr').src"), /^data:image\/svg\+xml;base64,/);
    assert.strictEqual((await pedir('/api/estado')).status, 401, 'sem chave, nada');
    const r = await pedir('/api/parear', { codigo: numero, nome: 'Android' });
    assert.strictEqual(r.status, 200);
    chave = r.json.chave;
    await app.esperar("/Android/.test(document.getElementById('config-celular-aparelhos').innerText)", 5000);
    await app.avaliar("document.getElementById('fechar-config').click()");
  });

  await t.test('pergunta: o celular vê o texto e a imagem de antes e responde; o cartão do app fecha', async () => {
    await app.esperar("document.getElementById('parar').hidden", 10000);
    await app.avaliar(`window.orq.conversa.mandar('orquestrador', ${JSON.stringify(`mostra ${img} e pergunta`)})`);
    const p = await esperarPendencia('pergunta');
    assert.strictEqual(p.contexto.texto, 'Gravei o exemplo com o campo escondido.');
    assert.strictEqual(p.contexto.midias[0].legenda, 'Exemplo 05');
    const m = await pedir(p.contexto.midias[0].url);
    assert.strictEqual(m.status, 200);
    assert.strictEqual(m.tipo, 'image/png');
    const r = await pedir('/api/responder', { id: p.id, permitir: true, respostas: { 'O exemplo acima está bom?': 'Sim' } });
    assert.deepStrictEqual(r.json, { ok: true });
    for (let i = 0; i < 40 && !respostas().length; i++) await app.espera(100);
    assert.strictEqual(respostas()[0].behavior, 'allow');
    assert.deepStrictEqual(respostas()[0].updatedInput.answers, { 'O exemplo acima está bom?': 'Sim' });
    await app.esperar("!document.querySelector('#mensagens .cartao-pedido:not(.respondido)')", 5000);
  });

  await t.test('permissão: negar pelo celular chega ao Claude', async () => {
    await app.esperar("document.getElementById('parar').hidden", 10000);
    await app.avaliar("window.orq.conversa.mandar('orquestrador', 'pede permissão sem sugestão')");
    const p = await esperarPendencia('permissao');
    assert.strictEqual(p.item.comando, 'npm test -- --so-unidade');
    assert.deepStrictEqual((await pedir('/api/responder', { id: p.id, permitir: false })).json, { ok: true });
    for (let i = 0; i < 40 && respostas().length < 2; i++) await app.espera(100);
    assert.strictEqual(respostas()[1].behavior, 'deny');
  });

  await t.test('"!" pelo celular: roda na conversa do orquestrador, a saída volta ao celular e aparece no app', async () => {
    await app.esperar("document.getElementById('parar').hidden", 10000);
    const r = (await pedir('/api/rodar', { comando: 'echo oi-do-celular' })).json;
    assert.strictEqual(r.conversa, 'orquestrador');
    let sh = null;
    for (let i = 0; i < 40; i++) { sh = (await pedir(`/api/shell?conversa=${r.conversa}&id=${r.id}`)).json; if (sh.estado === 'fim') break; await app.espera(150); }
    assert.strictEqual(sh.estado, 'fim');
    assert.strictEqual(sh.saida, 'oi-do-celular\n');
    assert.strictEqual(sh.codigo, 0);
    await app.esperar("/oi-do-celular/.test(document.getElementById('mensagens').innerText)", 5000);
  });

  await t.test('a página no navegador do celular: código digitado, pergunta com a imagem de antes, resposta com um toque e o chat (mensagem ao vivo, foto e "!")', async () => {
    await app.esperar("document.getElementById('parar').hidden", 10000);
    await app.avaliar(`window.orq.conversa.mandar('orquestrador', ${JSON.stringify(`mostra ${img} e pergunta`)})`);
    await esperarPendencia('pergunta');
    const codigo = (await app.avaliar('window.orq.celular.codigo()')).valor;
    const r = spawnSync(process.env.ORQ_ELECTRON, ['--ozone-platform=x11', path.join(__dirname, 'celular-navegador.js'), url, codigo], { encoding: 'utf8', timeout: 60000 });
    const visto = JSON.parse((r.stdout || '').trim().split('\n').filter((l) => l.startsWith('{')).pop() || '{}');
    assert.strictEqual(visto.falha, undefined, `${visto.falha}\n${visto.tela || ''}`);
    assert.deepStrictEqual(visto.erros, []);
    assert.strictEqual(visto.resumo, '1 coisa esperando por você');
    assert.match(visto.faixaAvisos, /^ntfy:\/\/127\.0\.0\.1:\d+\/orq[A-Za-z0-9]+\?secure=false$/);
    assert.match(visto.contexto, /Gravei o exemplo com o campo escondido\.[\s\S]*Exemplo 05/);
    assert.strictEqual(visto.pergunta, 'O exemplo acima está bom?');
    assert.strictEqual(visto.saida, 'oi-pelo-navegador\n');
    for (let i = 0; i < 40 && respostas().length < 3; i++) await app.espera(100);
    assert.deepStrictEqual(respostas()[2].updatedInput.answers, { 'O exemplo acima está bom?': 'Sim' });
    // O chat: o que já houve na conversa, o texto chegando aos poucos, o seu balão.
    assert.match(visto.chatInicial, /Gravei o exemplo com o campo escondido\./);
    assert.strictEqual(visto.abriuNoFim, true, 'o chat abre no fim, mesmo com imagem carregando depois');
    assert.strictEqual(visto.viuEscrevendo, true, 'o texto do Claude chegou aos poucos');
    assert.strictEqual(visto.meuBalao, 'manda 60 deltas');
    assert.strictEqual(visto.foto, true);
    // A mensagem e a foto chegaram ao Claude, e o app mostra o que veio do celular.
    const doUsuario = linhas(log).filter((o) => o.type === 'user' && o.message && Array.isArray(o.message.content));
    const comFoto = doUsuario.find((o) => o.message.content.some((b) => b.type === 'text' && /foto do celular/.test(b.text)));
    assert.ok(comFoto && comFoto.message.content.some((b) => b.type === 'image' && b.source.media_type === 'image/jpeg'), 'a foto foi junto');
    await app.esperar("/manda 60 deltas/.test(document.getElementById('mensagens').innerText) && /foto do celular/.test(document.getElementById('mensagens').innerText)", 5000);
  });

  await t.test('pelo QR: a página abre com o código no endereço e liga sozinha, sem digitar; o código sai do endereço', async () => {
    const c = await app.avaliar('window.orq.celular.codigo()');
    assert.strictEqual(c.link, `${url}/#codigo=${c.valor}`);
    const r = spawnSync(process.env.ORQ_ELECTRON, ['--ozone-platform=x11', path.join(__dirname, 'celular-navegador.js'), c.link, 'qr'], { encoding: 'utf8', timeout: 60000 });
    const visto = JSON.parse((r.stdout || '').trim().split('\n').filter((l) => l.startsWith('{')).pop() || '{}');
    assert.strictEqual(visto.falha, undefined, visto.falha);
    assert.deepStrictEqual(visto.erros, []);
    assert.strictEqual(visto.parear, false, 'não pediu o código');
    assert.strictEqual(visto.endereco, '/', 'o código saiu do endereço');
    assert.match(visto.resumo, /esperando por você/);
    assert.strictEqual((await app.avaliar('window.orq.celular.estado()')).aparelhos.length, 3);
  });

  await t.test('a página do celular abre e mostra a lista', async () => {
    const pg = await pedir('/');
    assert.strictEqual(pg.status, 200);
    assert.match(pg.txt, /<script src="celular.js">/);
    assert.strictEqual((await pedir('/celular.js')).status, 200);
  });
});
