// Área: recados
// Anexos do canal na aba Recados: miniatura do que vai sair (com o aviso do
// link), imagem e PDF que chegaram, anexo que falhou; e o ciclo todo contra um
// servidor ntfy FALSO daqui mesmo (receber e baixar, aprovar e enviar).
const test = require('node:test');
const { pastaTemporaria } = require('../temporarias');
const assert = require('node:assert');
const fs = require('fs');
const http = require('http');
const path = require('path');
const { abrirApp } = require('./app');
const ex = require('../unit/imagens-exemplo');

const TOKEN = 'tk_aaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const PNG = ex.png(160, 100, [], [60, 120, 200]);
const recebidos = [];
const downloads = [];
const fila = []; // mensagens que a caixa para-ana entrega ao conectar
const servidor = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  if (req.method === 'PUT' || req.method === 'POST') {
    const partes = [];
    req.on('data', (d) => partes.push(d));
    req.on('end', () => { recebidos.push({ metodo: req.method, caixa: u.pathname.slice(1), h: req.headers, corpo: Buffer.concat(partes) }); res.writeHead(200); res.end('{"id":"ok"}'); });
    return;
  }
  if (u.pathname === '/para-ana/json') {
    if (req.headers.authorization !== `Bearer ${TOKEN}`) { res.writeHead(401); return res.end('{}'); }
    const desde = u.searchParams.get('since');
    const i = fila.findIndex((m) => m.id === desde);
    res.writeHead(200, { 'Content-Type': 'application/x-ndjson' });
    res.write('{"event":"open"}\n');
    for (const m of (i >= 0 ? fila.slice(i + 1) : fila)) res.write(JSON.stringify({ event: 'message', ...m }) + '\n');
    return res.end();
  }
  downloads.push({ url: u.pathname, auth: req.headers.authorization || null });
  if (u.pathname === '/file/print.png') { res.writeHead(200, { 'Content-Length': PNG.length }); return res.end(PNG); }
  res.writeHead(404); return res.end('{}');
});
let HOST;
test.before(() => new Promise((ok) => servidor.listen(0, '127.0.0.1', () => { HOST = `http://127.0.0.1:${servidor.address().port}`; ok(); })));
test.after(() => servidor.close());

const agora = Date.now();
const linhas = (casa) => {
  const saida = path.join(casa, '.local/share/orq-app/recados/anexos-saida/s1');
  const rec = path.join(casa, '.local/share/orq-app/anexos-canal/2026-11-16');
  fs.mkdirSync(saida, { recursive: true }); fs.mkdirSync(rec, { recursive: true });
  fs.writeFileSync(path.join(saida, '1-captura.png'), PNG);
  fs.writeFileSync(path.join(saida, '2-relatorio.pdf'), ex.pdf());
  fs.writeFileSync(path.join(rec, 'erro-da-tela.png'), PNG);
  fs.writeFileSync(path.join(rec, 'resumo.pdf'), ex.pdf());
  const de = { tipo: 'externo', nome: 'Bruno', verificado: false };
  // Imagem com cabeçalho de PNG, mas que não decodifica: a miniatura não pode ser montada.
  const quebrada = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('isto nao e uma imagem de verdade, so tem o cabecalho')]);
  fs.writeFileSync(path.join(saida, '1-quebrada.png'), quebrada);
  return [
    { id: 's2', ts: agora - 4500, canal: true, de: { tipo: 'orquestrador' }, para: { tipo: 'externo', nome: 'Carla', caixa: 'para-carla' }, tipo: 'externo', texto: 'imagem que não abre', titulo: 'Quebrada', classe: 'pedido', estado: 'aguardando', motivo: 'vai sair deste computador; tem 1 anexo: espera você ver e aprovar',
      anexos: [{ nome: 'quebrada.png', tipo: 'png', bytes: quebrada.length, arquivo: path.join(saida, '1-quebrada.png'), sha256: require('crypto').createHash('sha256').update(quebrada).digest('hex'), retirado: [] }] },
    { id: 's5', ts: agora - 1000, canal: true, de: { tipo: 'orquestrador' }, para: { tipo: 'externo', nome: 'Bruno', caixa: 'para-bruno' }, tipo: 'externo', texto: 'já enviado', titulo: null, classe: 'informacao', estado: 'entregue', motivo: null, copiaApagada: true,
      anexos: [{ nome: 'enviado.png', tipo: 'png', bytes: 2048, sha256: 'a'.repeat(64), retirado: [] }, { nome: 'enviado.pdf', tipo: 'pdf', bytes: 300, sha256: 'b'.repeat(64), retirado: [] }] },
    { id: 's1', ts: agora - 5000, canal: true, de: { tipo: 'orquestrador' }, para: { tipo: 'externo', nome: 'Bruno', caixa: 'para-bruno' }, tipo: 'externo', texto: 'Segue o erro e o relatório', titulo: 'Erro na tela', classe: 'informacao', estado: 'aguardando',
      motivo: 'vai sair deste computador; tem 2 anexos: espera você ver e aprovar', anexos: [
        { nome: 'captura.png', tipo: 'png', bytes: PNG.length, arquivo: path.join(saida, '1-captura.png'), sha256: require('crypto').createHash('sha256').update(PNG).digest('hex'), retirado: [] },
        { nome: 'relatorio.pdf', tipo: 'pdf', bytes: ex.pdf().length, arquivo: path.join(saida, '2-relatorio.pdf'), sha256: require('crypto').createHash('sha256').update(ex.pdf()).digest('hex'), retirado: [] }] },
    { id: 'r1', ts: agora - 4000, canal: true, canalId: 'n1', de, para: { tipo: 'orquestrador' }, tipo: 'externo', texto: 'veja o erro', titulo: null, estado: 'entregue', motivo: null,
      anexo: { estado: 'ok', nome: 'erro-da-tela.png', tipo: 'png', bytes: PNG.length, caminho: path.join(rec, 'erro-da-tela.png') } },
    { id: 'r2', ts: agora - 3000, canal: true, canalId: 'n2', de, para: { tipo: 'orquestrador' }, tipo: 'externo', texto: 'o resumo', titulo: null, estado: 'entregue', motivo: null,
      anexo: { estado: 'ok', nome: 'resumo.pdf', tipo: 'pdf', bytes: ex.pdf().length, caminho: path.join(rec, 'resumo.pdf') } },
    { id: 'r3', ts: agora - 2000, canal: true, canalId: 'n3', de, para: { tipo: 'orquestrador' }, tipo: 'externo', texto: 'mandei um print ontem', titulo: null, estado: 'entregue', motivo: null,
      anexo: { estado: 'falhou', nome: 'antigo.png', erro: 'o anexo expirou no servidor (ele guarda por 7 dias)' } },
  ].map((r) => JSON.stringify(r)).join('\n') + '\n';
};

async function abrirComRecados(config) {
  const app = await abrirApp({ config });
  try { return await preparar(app); } catch (e) { await app.fechar(); throw e; }
}
async function preparar(app) {
  fs.mkdirSync(path.join(app.casa, '.local/share/orq-app/recados'), { recursive: true });
  fs.writeFileSync(path.join(app.casa, '.local/share/orq-app/recados/recados.jsonl'), linhas(app.casa));
  await app.esperar('!!window.__orqRecados');
  await app.avaliar("document.querySelector('[data-aba=\"aba-recados\"]').click()");
  await app.esperar("document.querySelectorAll('#recados-aprovar-linha .recado, #recados-linha .recado').length === 6", 10000);
  return app;
}

test('aba Recados: miniatura do que vai sair, aviso do link, imagem e PDF recebidos, anexo que falhou', async (t) => {
  const app = await abrirComRecados({ canalContatos: [{ nome: 'Bruno', caixa: 'para-bruno' }] });
  t.after(() => app.fechar());

  await t.test('o cartão "Para aprovar" mostra a miniatura da imagem, o PDF com nome e tamanho, e o aviso em destaque', async () => {
    await app.esperar("(document.querySelector('[data-id=\"s1\"] img.recado-miniatura') || {}).naturalWidth === 160", 10000);
    const c = await app.avaliar(`(() => { const li = document.querySelector('#recados-aprovar-linha [data-id="s1"]'); return { img: li.querySelector('img').src.slice(0, 22), nomes: [...li.querySelectorAll('.recado-anexo')].map((x) => x.innerText.replace(/\\s+/g, ' ').trim()), aviso: li.querySelector('.recado-aviso-anexo').innerText, alerta: li.querySelector('.recado-aviso-anexo').getAttribute('role'), aprovar: !!li.querySelector('[data-rc-decidir][data-aprovar="1"]') }; })()`);
    assert.strictEqual(c.img, 'data:image/png;base64,');
    assert.match(c.nomes[0], /^captura\.png · \d+(\.\d)? (B|KB)$/);
    assert.match(c.nomes[1], /relatorio\.pdf · \d+ B Abrir no explorador$/);
    assert.match(c.aviso, /^Quem tiver o link abre por 7 dias: não mande print com senha, token ou dado pessoal ou de cliente; recorte a tela antes\.\nCada arquivo pode ter até 5 MB\. Das imagens, o app tira os metadados \(EXIF, GPS, texto\); o PDF vai como está\.$/);
    assert.deepStrictEqual([c.alerta, c.aprovar], ['alert', true]);
  });

  await t.test('imagem e PDF que chegaram aparecem pelo arquivo local; nada remoto é carregado na tela', async () => {
    await app.esperar("(document.querySelector('[data-id=\"r1\"] img') || {}).naturalWidth === 160", 10000);
    const r = await app.avaliar(`(() => ({ pdf: document.querySelector('[data-id="r2"] .recado-anexo-pdf').innerText.replace(/\\s+/g, ' ').trim(),
      externos: [...document.querySelectorAll('#aba-recados [src], #aba-recados [href]')].map((e) => e.getAttribute('src') || e.getAttribute('href')).filter((u) => !/^data:image\\//.test(u) && !/^#/.test(u)),
      avisoSoNoQueSai: document.querySelectorAll('#aba-recados .recado-aviso-anexo').length }))()`);
    assert.match(r.pdf, /^📄 resumo\.pdf · \d+ B Abrir no explorador$/);
    assert.deepStrictEqual(r.externos, [], 'só data: de arquivo local; nenhum link nem imagem remota');
    assert.strictEqual(r.avisoSoNoQueSai, 2, 'o aviso é do que vai sair (dois recados esperando), não do que chegou');
  });

  await t.test('anexo que expirou ou falhou: o recado aparece e diz o motivo', async () => {
    const f = await app.avaliar("document.querySelector('[data-id=\"r3\"] .recado-anexo-falha').innerText.replace(/\\s+/g, ' ')");
    assert.match(f, /^Anexo que não chegou: antigo\.png — o anexo expirou no servidor \(ele guarda por 7 dias\)$/);
    assert.match(await app.avaliar("document.querySelector('[data-id=\"r3\"] .recado-texto').textContent"), /mandei um print ontem/);
  });

  await t.test('"Abrir no explorador" do PDF não dá erro (nos testes não abre o explorador de verdade)', async () => {
    await app.avaliar("document.querySelector('[data-id=\"r2\"] [data-rc-abrir]').click()");
    await app.espera(300);
  });

  await t.test('o recado enviado mostra "enviado: nome · tamanho", sem miniatura (a cópia de envio já foi apagada)', async () => {
    const e = await app.avaliar("(() => { const li = document.querySelector('[data-id=\"s5\"]'); return { linhas: [...li.querySelectorAll('.recado-anexos-enviados > div')].map((d) => d.innerText.replace(/\\s+/g, ' ').trim()), img: li.querySelectorAll('img').length, aviso: li.querySelectorAll('.recado-aviso-anexo').length }; })()");
    assert.deepStrictEqual(e, { linhas: ['enviado: enviado.png · 2 KB', 'enviado: enviado.pdf · 300 B'], img: 0, aviso: 0 });
  });

  await t.test('"Abrir a pasta dos anexos": cria a pasta padrão do app com modo 700 (nos testes não abre o explorador)', async () => {
    const r = await app.avaliar("document.getElementById('recados-abrir-anexos').click(), window.orq.recados.pastaAnexos()");
    assert.strictEqual(path.relative(app.casa, r.pasta), '.local/share/orq-app/anexos-canal');
    assert.strictEqual(fs.statSync(r.pasta).mode & 0o777, 0o700);
  });

  await t.test('na conversa do orquestrador o cartão tem as mesmas miniaturas e o mesmo aviso, com Aprovar ligado', async () => {
    await app.avaliar("document.querySelector('[data-aba=\"aba-orquestrador\"]').click()");
    await app.esperar("!!document.querySelector('#mensagens [data-aprovacao=\"s1\"] img.recado-miniatura:not([hidden])')", 10000);
    await app.esperar("(document.querySelector('#mensagens [data-aprovacao=\"s1\"] img') || {}).naturalWidth === 160", 10000);
    const c = await app.avaliar(`(() => { const x = document.querySelector('#mensagens [data-aprovacao="s1"]'); return { aviso: x.querySelector('.recado-aviso-anexo strong').innerText, pdf: x.querySelector('.recado-anexo-pdf').innerText.replace(/\\s+/g, ' ').trim(), aprovar: !x.querySelector('[data-decidir="1"]').disabled }; })()`);
    assert.match(c.aviso, /^Quem tiver o link abre por 7 dias: não mande print/);
    assert.match(c.pdf, /relatorio\.pdf · \d+ B/);
    assert.strictEqual(c.aprovar, true);
  });

  await t.test('na conversa, imagem que não dá para montar: diz para abrir a aba Recados e NÃO deixa aprovar às cegas', async () => {
    await app.esperar("!!document.querySelector('#mensagens [data-aprovacao=\"s2\"] .recado-anexo-falha')", 10000);
    const c = await app.avaliar(`(() => { const x = document.querySelector('#mensagens [data-aprovacao="s2"]'); return { msg: x.querySelector('.recado-anexo-falha').innerText, aprovar: x.querySelector('[data-decidir="1"]').disabled, negar: !x.querySelector('[data-decidir="0"]').disabled }; })()`);
    assert.deepStrictEqual(c, { msg: 'Abra na aba Recados para ver a imagem antes de aprovar.', aprovar: true, negar: true });
  });

  await t.test('sem erros na tela', () => assert.deepStrictEqual(app.erros, []));
});

test('aba Recados em inglês: o aviso e os rótulos dos anexos', async (t) => {
  const app = await abrirComRecados({ idioma: 'en', canalContatos: [{ nome: 'Bruno', caixa: 'para-bruno' }] });
  t.after(() => app.fechar());
  await app.esperar("window.orqI18n && window.orqI18n.idioma() === 'en'", 15000);
  // Só o aviso da aba Recados: o cartão de aprovação na conversa (escondida, e
  // antes no DOM) tem outro igual, e sem estar desenhado o innerText dele vem
  // com a indentação do HTML. Rodando em paralelo, ele às vezes já existia aqui.
  await app.esperar("/Anyone with the link/.test(document.querySelector('#aba-recados .recado-aviso-anexo').innerText)", 10000);
  const aviso = await app.avaliar("document.querySelector('#aba-recados .recado-aviso-anexo').innerText");
  assert.strictEqual(aviso, "Anyone with the link can open it for 7 days: don't send a screenshot with a password, token, or personal or customer data; crop the screen first.\nEach file can be up to 5 MB. The app strips the metadata (EXIF, GPS, text) from images; a PDF goes as it is.");
  assert.match(await app.avaliar("document.querySelector('[data-id=\"r2\"] .recado-anexo-pdf').innerText.replace(/\\s+/g, ' ').trim()"), /^📄 resumo\.pdf · \d+ B Show in file manager$/);
  assert.match(await app.avaliar("document.querySelector('[data-id=\"r3\"] .recado-anexo-falha').innerText.replace(/\\s+/g, ' ')"), /^Attachment that didn't arrive: antigo\.png — the attachment expired on the server \(it keeps them for 7 days\)$/);
  assert.match(await app.avaliar("document.querySelector('[data-id=\"s1\"] .recado-motivo').innerText"), /^leaves this computer; has 2 attachment\(s\): waits for you to see and approve$/);
  assert.deepStrictEqual(app.erros, []);
});

test('ciclo com servidor falso: a mensagem com anexo chega, é baixada e mostrada; aprovar manda os arquivos sem metadados', async (t) => {
  fila.length = 0;
  fila.push({ id: 'm1', time: Math.floor(Date.now() / 1000), topic: 'para-ana', title: 'Erro', message: 'veja o print', tags: ['de-bruno'],
    attachment: { name: 'print.png', type: 'image/png', size: PNG.length, url: `${HOST}/file/print.png`, expires: Math.floor(Date.now() / 1000) + 86400 } });
  const app = await abrirApp({ config: { canalServidor: HOST, canalMinhaCaixa: 'para-ana', canalMeuNome: 'Ana', canalContatos: [{ nome: 'Bruno', caixa: 'para-bruno' }] },
    arquivos: { '.config/ntfy/client.yml': `default-host: ${HOST}\ndefault-token: ${TOKEN}\n` } });
  t.after(() => app.fechar());
  await app.esperar('!!window.__orqRecados');
  await app.avaliar("document.querySelector('[data-aba=\"aba-recados\"]').click()");

  await t.test('baixou sem token, guardou em 600 e a tela mostra a imagem do arquivo local', async () => {
    await app.esperar("!!document.querySelector('#recados-segurados-linha img.recado-miniatura')", 20000);
    await app.avaliar('window.__orqRecados.carregar()');
    await app.esperar("(document.querySelector('#recados-segurados-linha img.recado-miniatura') || {}).naturalWidth === 160", 10000);
    assert.deepStrictEqual(downloads.map((d) => d.auth), [null]);
    const dia = fs.readdirSync(path.join(app.casa, '.local/share/orq-app/anexos-canal'));
    assert.strictEqual(dia.length, 1);
    const arq = path.join(app.casa, '.local/share/orq-app/anexos-canal', dia[0], 'print.png');
    assert.ok(fs.readFileSync(arq).equals(PNG));
    assert.deepStrictEqual([fs.statSync(arq).mode & 0o777, fs.statSync(path.dirname(arq)).mode & 0o777], [0o600, 0o700]);
  });

  await t.test('o recado de fora só entra na conversa depois do "Liberar", e com ela no modo Perguntar', async () => {
    await app.avaliar("window.orq.conversa.mandar('orquestrador', 'oi')");
    await app.esperar("window.orq.conversa.lista().then((l) => l.some((c) => c.orquestrador && c.vivo))", 15000);
    await app.espera(3500); // mais de um ciclo de entrega
    assert.strictEqual(await app.avaliar("document.querySelectorAll('#mensagens .msg-bastidor-externo').length"), 0, 'entrou sem liberar');
    await app.avaliar("document.querySelector('#recados-segurados-linha [data-rc-liberar]').click()");
    await app.esperar("document.querySelectorAll('#mensagens .msg-bastidor-externo').length === 1", 15000);
    assert.match(await app.avaliar("window.orq.comandos.controle('orquestrador', 'set_permission_mode', { mode: 'auto' }).then((r) => JSON.stringify(r))"), /modo Perguntar/);
  });

  await t.test('a conversa diz por que mudou de modo, e a pessoa volta ao Auto confirmando com um clique de verdade', async () => {
    assert.match(await app.avaliar("document.getElementById('mensagens').innerText"), /Entrou um recado de fora: a conversa passou ao modo Perguntar/);
    await app.avaliar("document.querySelector('[data-aba=\"aba-orquestrador\"]').click()");
    const rotulo = () => app.avaliar("document.getElementById('rotulo-modo').textContent");
    await app.esperar("document.getElementById('rotulo-modo').textContent === 'Perguntar'", 8000);
    await app.avaliar("document.getElementById('chip-modo').click()");
    await app.avaliar("document.querySelector('#menu-modo [data-modo=auto]').click()");
    await app.esperar("!!document.querySelector('#confirma-modo [data-ciente]')");
    if (process.env.ORQ_FOTO) await app.print(process.env.ORQ_FOTO);
    await app.avaliar("document.querySelector('#confirma-modo [data-ciente]').click()"); // clique por código não vale
    await app.espera(400);
    assert.strictEqual(await rotulo(), 'Perguntar');
    const p = await app.avaliar("(() => { const r = document.querySelector('#confirma-modo [data-ciente]').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()");
    await app.mouse('mousePressed', p.x, p.y); await app.mouse('mouseReleased', p.x, p.y);
    await app.esperar("document.getElementById('rotulo-modo').textContent === 'Auto'", 8000);
    await app.espera(3500); // um ciclo de entrega: não volta sozinha
    assert.strictEqual(await rotulo(), 'Auto');
    await app.avaliar("document.querySelector('[data-aba=\"aba-recados\"]').click()");
  });

  await t.test('aprovar o recado com anexos manda um PUT por arquivo, sem metadados, ligados pelo mesmo id', async () => {
    const com = ex.pngComMetadados();
    const saida = path.join(app.casa, '.local/share/orq-app/recados/anexos-saida/s9');
    fs.mkdirSync(saida, { recursive: true, mode: 0o700 });
    const limpo = require('../../canal-anexo').limparMetadados(com, 'png').buf;
    fs.writeFileSync(path.join(saida, '1-tela.png'), limpo);
    fs.writeFileSync(path.join(saida, '2-doc.pdf'), ex.pdf());
    const h = (b) => require('crypto').createHash('sha256').update(b).digest('hex');
    const rec = { id: 's9', ts: Date.now(), canal: true, de: { tipo: 'orquestrador' }, para: { tipo: 'externo', nome: 'Bruno', caixa: 'para-bruno' }, tipo: 'externo', texto: 'segue o print', titulo: 'Assunto', classe: 'decisao', estado: 'aguardando', motivo: 'x',
      anexos: [{ nome: 'tela.png', tipo: 'png', bytes: limpo.length, arquivo: path.join(saida, '1-tela.png'), sha256: h(limpo), retirado: [] }, { nome: 'doc.pdf', tipo: 'pdf', bytes: ex.pdf().length, arquivo: path.join(saida, '2-doc.pdf'), sha256: h(ex.pdf()), retirado: [] }] };
    fs.appendFileSync(path.join(app.casa, '.local/share/orq-app/recados/recados.jsonl'), JSON.stringify(rec) + '\n');
    await app.avaliar('window.__orqRecados.carregar()');
    await app.esperar("!!document.querySelector('#recados-aprovar-linha [data-id=\"s9\"] [data-rc-decidir][data-aprovar=\"1\"]')", 10000);
    await app.avaliar("document.querySelector('[data-rc-decidir=\"s9\"][data-aprovar=\"1\"]').click()");
    await app.esperar('true', 100);
    for (let i = 0; i < 100 && recebidos.length < 2; i++) await app.espera(200);
    assert.strictEqual(recebidos.length, 2);
    assert.deepStrictEqual(recebidos.map((x) => [x.metodo, x.caixa, x.h.filename, x.h['content-type']]), [['PUT', 'para-bruno', 'tela.png', 'image/png'], ['PUT', 'para-bruno', 'doc.pdf', 'application/pdf']]);
    assert.ok(!recebidos[0].corpo.includes('FakeCam-EXIF-7788'), 'o que saiu não tem metadados');
    assert.strictEqual(recebidos[0].h.tags, recebidos[1].h.tags);
    assert.match(recebidos[0].h.tags, /^de-ana,rc-s9$/);
    await app.esperar("(document.querySelector('[data-id=\"s9\"] .recado-selo-estado') || {}).textContent === 'entregue'", 15000);
    // Confirmado pelo servidor: a cópia de envio sumiu e o registro guarda nome, tamanho e hash.
    assert.ok(!fs.existsSync(saida), 'a pasta saida/s9 foi apagada');
    const ultimo = fs.readFileSync(path.join(app.casa, '.local/share/orq-app/recados/recados.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l)).filter((o) => o.id === 's9' && o.mudanca && o.mudanca.copiaApagada).at(-1);
    assert.deepStrictEqual(ultimo.mudanca.anexos.map((x) => [x.nome, x.arquivo, x.sha256.length]), [['tela.png', undefined, 64], ['doc.pdf', undefined, 64]]);
    await app.esperar("document.querySelectorAll('[data-id=\"s9\"] .recado-anexos-enviados > div').length === 2 && !document.querySelector('[data-id=\"s9\"] img')", 10000);
    const dec = (h) => Buffer.from(/^=\?UTF-8\?B\?(.+)\?=$/.exec(h)[1], 'base64').toString('utf8');
    assert.match(dec(recebidos[0].h.message).split('\n').at(-1), /^📎 anexo 1\/2: tela\.png \(imagem, .+\); o arquivo está no campo "attachment" desta mensagem; o link vale 7 dias\.$/);
  });

  await t.test('sem erros na tela', () => assert.deepStrictEqual(app.erros, []));
});

test('contato de confiança: marcado nas Configurações, o recado entra direto e a conversa segue no Auto', async (t) => {
  fila.length = 0;
  const app = await abrirApp({ config: { mostrarBichinho: false, canalServidor: HOST, canalMinhaCaixa: 'para-ana', canalMeuNome: 'Ana', canalContatos: [{ nome: 'Bruno', caixa: 'para-bruno' }, { nome: 'Carla', caixa: 'para-carla' }] },
    arquivos: { '.config/ntfy/client.yml': `default-host: ${HOST}\ndefault-token: ${TOKEN}\n` } });
  t.after(() => app.fechar());
  await app.esperar('!!window.__orqRecados');
  const cfg = () => app.avaliar('window.orq.config.ler().then((c) => c.canalConfiaveis)');
  await app.avaliar("document.getElementById('abrir-config').click()");
  await app.avaliar("document.getElementById('config-aba-orquestracao').click()");
  assert.deepStrictEqual(await app.avaliar("[...document.querySelectorAll('#config-confiaveis [data-confiavel]')].map((x) => [x.dataset.confiavel, x.checked])"), [['para-bruno', false], ['para-carla', false]], 'vem desligado');
  await app.avaliar("document.querySelector('#config-confiaveis [data-confiavel=\"para-bruno\"]').click()");
  await app.esperar("window.orq.config.ler().then((c) => JSON.stringify(c.canalConfiaveis) === '[\"para-bruno\"]')", 5000);
  await app.avaliar("document.getElementById('config-confiaveis-linha').scrollIntoView({ block: 'center' })");
  await app.espera(300);
  if (process.env.ORQ_FOTO2) await app.print(process.env.ORQ_FOTO2);
  await app.avaliar("window.orq.conversa.mandar('orquestrador', 'oi')");
  await app.esperar("window.orq.conversa.lista().then((l) => l.some((c) => c.orquestrador && c.vivo))", 15000);
  const s = Math.floor(Date.now() / 1000);
  fila.push({ id: 'k1', time: s, topic: 'para-ana', message: 'o pacote sobe hoje', tags: ['de-bruno'] }, { id: 'k2', time: s, topic: 'para-ana', message: 'outro assunto', tags: ['de-carla'] });
  await app.esperar("document.querySelectorAll('#mensagens .msg-bastidor-externo').length === 1", 40000);
  await app.esperar("document.querySelectorAll('#recados-segurados-linha .recado').length === 1", 10000);
  assert.match(await app.avaliar("document.getElementById('recados-segurados-linha').textContent"), /outro assunto/);
  assert.match(await app.avaliar("document.getElementById('recados-linha').textContent"), /contato de confiança/);
  assert.strictEqual(await app.avaliar("document.getElementById('rotulo-modo').textContent"), 'Auto');
  // Desligar o "Segurar" solta o que esperava, e o próximo desconhecido entra direto.
  assert.strictEqual(await app.avaliar("document.querySelector('[data-cfg=canalSegurar]').checked"), true, 'ligado de fábrica');
  await app.avaliar("document.querySelector('[data-cfg=canalSegurar]').click()");
  await app.esperar("document.querySelectorAll('#mensagens .msg-bastidor-externo').length === 2", 15000);
  await app.esperar("document.getElementById('config-confiaveis-linha').hidden", 5000);
  await app.avaliar("document.querySelector('[data-cfg=canalSegurar]').scrollIntoView({ block: 'center' })");
  await app.espera(300);
  if (process.env.ORQ_FOTO3) await app.print(process.env.ORQ_FOTO3);
  fila.push({ id: 'k3', time: s, topic: 'para-ana', message: 'de ninguém conhecido', tags: [] });
  await app.esperar("document.querySelectorAll('#mensagens .msg-bastidor-externo').length === 3", 40000);
  assert.strictEqual(await app.avaliar("document.querySelectorAll('#recados-segurados-linha .recado').length"), 0);
  assert.strictEqual(await app.avaliar("document.getElementById('rotulo-modo').textContent"), 'Auto');
  // Tirar o contato tira a confiança.
  await app.avaliar("(() => { const c = document.querySelector('[data-cfg=canalContatos]'); c.value = 'Carla: para-carla'; c.dispatchEvent(new Event('change', { bubbles: true })); })()");
  await app.esperar("window.orq.config.ler().then((c) => c.canalConfiaveis.length === 0)", 5000);
  assert.deepStrictEqual(await cfg(), []);
  assert.deepStrictEqual(app.erros, []);
});

// O balão do bichinho (janelinha própria, outro processo): miniatura pequena com clique para
// ampliar, o mesmo aviso, e Aprovar; sem miniatura, manda abrir a aba Recados e não aprova.
const { spawn } = require('child_process');
const { ABRIR } = require('./pet-ajudante');
const readline = require('readline');
test('balão do bichinho: miniatura, aviso e Aprovar; imagem sem miniatura não aprova às cegas', { skip: !process.env.DISPLAY && 'sem tela (DISPLAY)' }, async (t) => {
  const p = spawn(process.env.ORQ_ELECTRON, [path.join(__dirname, '../../pet/main.js'), '--ozone-platform=x11'], { stdio: ['pipe', 'pipe', 'ignore'], env: { ...process.env, ORQ_PET_TESTE: '1', HOME: pastaTemporaria('orq-tela-') } });
  const recebidas = [];
  readline.createInterface({ input: p.stdout }).on('line', (l) => { try { recebidas.push(JSON.parse(l)); } catch { /* outra saída */ } });
  const manda = (m) => p.stdin.write(JSON.stringify(m) + '\n');
  const espera = async (fn, ms = 10000) => { for (let i = 0; i < ms / 50; i++) { const r = recebidas.find(fn); if (r) return r; await new Promise((x) => setTimeout(x, 50)); } throw new Error(`não chegou: ${fn}`); };
  const js = async (codigo) => { recebidas.length = 0; manda({ t: 'js', codigo }); return (await espera((m) => m.t === 'js')).r; };
  const ate = async (codigo) => { for (let i = 0; i < 100; i++) { if (await js(codigo)) return true; await new Promise((x) => setTimeout(x, 100)); } throw new Error(`não aconteceu: ${codigo}`); };
  t.after(() => p.kill());
  await espera((m) => m.t === 'iniciado', 20000);
  const url = `data:image/png;base64,${ex.png(100, 60, [], [60, 120, 200]).toString('base64')}`;
  const item = (anexos) => ({ tipo: 'aprovacao', recado: 'e7', canal: true, quem: 'Bruno', titulo: 'Erro', texto: 'segue o print', motivo: 'vai sair deste computador; tem 2 anexos: espera você ver e aprovar', anexos, avisoAnexo: { dias: 7, mb: 5 } });
  manda({ t: 'visual', visual: { especie: 'gatinho', cor: 'azul', itens: {} }, tema: 'dark' });
  manda({ t: 'pendencia', texto: 'Recado para Bruno espera você aprovar', total: 1, id: 'aprovar:e7', item: item([{ nome: 'erro.png', tipo: 'png', bytes: 2048, imagem: true, dataUrl: url }, { nome: 'rel.pdf', tipo: 'pdf', bytes: 300, imagem: false, dataUrl: null }]) });
  await ate(ABRIR);
  await ate("!document.getElementById('pergunta').hidden && !!document.querySelector('#pg-corpo img.aj-rc-mini')");
  const c = await js("({ aviso: document.querySelector('.aj-rc-aviso').innerText, nomes: [...document.querySelectorAll('#pg-corpo figcaption, #pg-corpo .aj-motivo')].map((x) => x.innerText), aprovar: !!document.querySelector('[data-pg=permitir]'), largura: Math.round(document.querySelector('.aj-rc-mini').getBoundingClientRect().width), nat: document.querySelector('.aj-rc-mini').naturalWidth })");
  assert.match(c.aviso, /^Quem tiver o link abre por 7 dias: não mande print com senha, token ou dado pessoal ou de cliente; recorte a tela antes\. Cada arquivo pode ter até 5 MB/);
  assert.ok(c.nomes.some((x) => /^erro\.png · 2 KB$/.test(x)) && c.nomes.some((x) => /^📄 rel\.pdf · 300 B$/.test(x)), JSON.stringify(c.nomes));
  assert.deepStrictEqual([c.aprovar, c.largura, c.nat], [true, 84, 100], 'miniatura pequena, Aprovar presente');
  await js("document.querySelector('.aj-rc-mini').click()");
  assert.ok(await js("document.querySelector('.aj-rc-anexo').classList.contains('grande') && document.querySelector('.aj-rc-mini').getBoundingClientRect().width > 150"), `o clique amplia dentro do balão: ${JSON.stringify(await js("({ c: document.querySelector('.aj-rc-anexo').className, w: document.querySelector('.aj-rc-mini').getBoundingClientRect().width, pw: document.getElementById('pergunta').getBoundingClientRect().width })"))}`);
  await js("document.querySelector('[data-pg=permitir]').click()");
  const r = await espera((m) => m.t === 'responder');
  assert.deepStrictEqual([r.id, r.permitir], ['aprovar:e7', true]);
  manda({ t: 'respondido', ok: true });
  // Miniatura que não pôde ser montada: sem Aprovar, com o aviso para abrir a aba Recados.
  manda({ t: 'pendencia', texto: 'Recado para Bruno espera você aprovar', total: 1, id: 'aprovar:e8', item: item([{ nome: 'quebrada.png', tipo: 'png', bytes: 50, imagem: true, dataUrl: null }]) });
  await ate(ABRIR);
  await ate("!!document.querySelector('#pg-corpo .aj-erro')");
  assert.deepStrictEqual(await js("({ erro: document.querySelector('#pg-corpo .aj-erro').innerText, aprovar: !!document.querySelector('[data-pg=permitir]'), negar: !!document.querySelector('[data-pg=nao]') })"),
    { erro: 'Abra na aba Recados para ver a imagem antes de aprovar.', aprovar: false, negar: true }, 'sem Enviar, mas "Não enviar" continua (desde 30/11 ele abre o porquê antes)');
});
