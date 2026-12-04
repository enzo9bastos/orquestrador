// Área: celular (página no celular, servida só no Wi-Fi, com o que espera por você)
// Pedido de 04/12: "um app pra celular que funciona como o pet do orq, eu posso responder os
// pedidos do orquestrador pelo celular", sem passar pelo Tailscale ("só meu notebook com
// celular"), e rodar comandos no terminal pelo celular ("os dois": o que o orquestrador pede e
// o "!" livre). As travas seguem o "Remote Control" do Alethe.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { casaTemporaria, pastaTemporaria } = require('../ajuda');

const casa = casaTemporaria({});
const cel = require('../../celular-servidor');

// Um servidor em 127.0.0.1, porta livre, relógio de mentira e ctx que anota o que recebe.
async function novo({ ajustes = {}, pendencias = [], eventos = {}, emFoco = false, espera = 30 } = {}) {
  process.env.HOME = pastaTemporaria('orq-celular-'); // cada servidor com os seus celulares
  let t = 1_800_000_000_000;
  const anotado = { responder: [], rodar: [], parar: [], mandar: [], interromper: [], desligouSozinho: 0 };
  const a = { ligado: true, responder: false, comandos: false, conversar: false, porta: 0, ...ajustes };
  const lista = { atual: pendencias };
  const s = cel.criar({
    ajustes: () => a,
    pendencias: () => lista.atual,
    responder: (id, r) => { anotado.responder.push([id, r]); return true; },
    eventos: (id) => eventos[id] || [],
    rodar: (comando, conversa) => { anotado.rodar.push([comando, conversa]); return { conversa: conversa || 'orquestrador', id: 'sh1' }; },
    shell: (conversa, id) => (id === 'sh1' ? { tipo: 'shell', id, estado: 'fim', comando: 'ls', saida: 'a\nb\n', erro: '', codigo: 0 } : null),
    parar: (conversa) => { anotado.parar.push(conversa); return true; },
    aparencia: () => ({ visual: { cor: 'azul' }, tema: 'dark' }),
    appEmFoco: () => emFoco,
    desligarSozinho: () => { anotado.desligouSozinho++; a.ligado = false; },
    conversas: () => Object.keys(eventos).map((id) => ({ id, titulo: id === 'orquestrador' ? 'Orquestrador' : `Conversa ${id}`, orquestrador: id === 'orquestrador', motor: 'claude', ocupado: false, pedidos: 0, pasta: '~' })),
    mandar: (id, texto, imagens) => { anotado.mandar.push([id, texto, imagens]); return { enviada: true }; },
    interromper: (id) => { anotado.interromper.push(id); return true; },
  }, { endereco: '127.0.0.1', portaFixa: 0, agora: () => t, esperaAviso: espera, esperaChat: 400 });
  const e = await s.ligar();
  const base = e.url;
  const host = base.replace('http://', '');
  function pedir(caminho, { metodo = 'GET', corpo, chave, cabecalhos = {} } = {}) {
    return new Promise((ok, falha) => {
      const dados = corpo === undefined ? null : Buffer.from(JSON.stringify(corpo));
      const req = http.request(`${base}${caminho}`, { method: metodo, headers: { Host: host, ...(chave ? { Authorization: `Bearer ${chave}` } : {}), ...(dados ? { 'Content-Type': 'application/json', 'Content-Length': dados.length } : {}), ...cabecalhos } }, (res) => {
        const partes = [];
        res.on('data', (c) => partes.push(c));
        res.on('end', () => { const txt = Buffer.concat(partes).toString('utf8'); let json = null; try { json = JSON.parse(txt); } catch { /* não é JSON */ } ok({ status: res.statusCode, txt, json, cab: res.headers }); });
      });
      req.on('error', falha);
      if (dados) req.write(dados);
      req.end();
    });
  }
  async function parear() {
    const c = s.novoCodigo();
    const r = await pedir('/api/parear', { metodo: 'POST', corpo: { codigo: c.valor, nome: 'Android' } });
    return r.json.chave;
  }
  return { s, a, lista, anotado, pedir, parear, base, host, avancar: (ms) => { t += ms; }, fim: () => s.desligar() };
}

test('celular: desligado nas Configurações, nada escuta', async () => {
  const s = cel.criar({ ajustes: () => ({ ligado: false }), pendencias: () => [] }, { endereco: '127.0.0.1', portaFixa: 0 });
  const e = await s.ligar();
  assert.strictEqual(e.ouvindo, false);
  assert.strictEqual(e.url, null);
  assert.throws(() => s.novoCodigo(), /ligue o celular/);
});

test('celular: escuta só no Wi-Fi (rede privada de placa de verdade); Docker, Tailscale, VPN e IP público ficam de fora', () => {
  const placas = {
    lo: [{ family: 'IPv4', address: '127.0.0.1', internal: true }],
    tailscale0: [{ family: 'IPv4', address: '100.64.0.7', internal: false }],
    docker0: [{ family: 'IPv4', address: '172.17.0.1', internal: false }],
    'br-1137bf2a0c2b': [{ family: 'IPv4', address: '172.19.0.1', internal: false }],
    enp3s0: [{ family: 'IPv4', address: '8.8.4.4', internal: false }],
    wlp0s20f3: [{ family: 'IPv4', address: '10.0.0.20', internal: false }],
  };
  assert.deepStrictEqual(cel.enderecoDoWifi(placas), { nome: 'wlp0s20f3', ip: '10.0.0.20' });
  assert.strictEqual(cel.enderecoDoWifi({ tailscale0: placas.tailscale0, docker0: placas.docker0 }), null);
  assert.ok(cel.privado('10.1.2.3') && cel.privado('172.20.0.9') && cel.privado('::ffff:10.0.0.5') && cel.privado('172.16.0.1') && cel.privado('172.31.255.1'));
  assert.ok(!cel.privado('100.64.0.7') && !cel.privado('8.8.8.8') && !cel.privado('172.32.0.1') && !cel.privado('172.15.0.1') && !cel.privado('11.0.0.1'));
});

test('celular: a página abre sem chave; o resto pede a chave; endereço (Host) errado é recusado', async () => {
  const c = await novo();
  try {
    const pg = await c.pedir('/');
    assert.strictEqual(pg.status, 200);
    assert.match(pg.txt, /Ligar ao computador/);
    assert.strictEqual((await c.pedir('/pet-visual.js')).status, 200);
    assert.strictEqual((await c.pedir('/api/estado')).status, 401);
    assert.strictEqual((await c.pedir('/api/estado', { chave: 'inventada' })).status, 401);
    // Um site de fora que aponte um nome para este IP (DNS rebinding) chega com outro Host.
    assert.strictEqual((await c.pedir('/', { cabecalhos: { Host: 'malicioso.exemplo:47819' } })).status, 403);
    assert.strictEqual((await c.pedir('/../config.js')).status, 404);
  } finally { c.fim(); }
});

test('celular: código de 6 dígitos vale 2 minutos e uma vez só; a chave dada fica só como hash, em arquivo 600', async () => {
  const c = await novo();
  try {
    const cod = c.s.novoCodigo();
    assert.match(cod.valor, /^\d{6}$/);
    assert.strictEqual((await c.pedir('/api/parear', { metodo: 'POST', corpo: { codigo: '000000' === cod.valor ? '111111' : '000000' } })).status, 401);
    const r = await c.pedir('/api/parear', { metodo: 'POST', corpo: { codigo: `${cod.valor.slice(0, 3)} ${cod.valor.slice(3)}`, nome: 'Android' } });
    assert.strictEqual(r.status, 200);
    const chave = r.json.chave;
    assert.ok(chave && chave.length >= 40);
    assert.strictEqual((await c.pedir('/api/parear', { metodo: 'POST', corpo: { codigo: cod.valor } })).status, 401, 'o mesmo código não serve duas vezes');
    const vencido = c.s.novoCodigo();
    c.avancar(2 * 60 * 1000 + 1);
    assert.strictEqual((await c.pedir('/api/parear', { metodo: 'POST', corpo: { codigo: vencido.valor } })).status, 401, 'vencido');
    const txt = fs.readFileSync(cel.ARQ(), 'utf8');
    assert.ok(!txt.includes(chave), 'a chave não fica no arquivo');
    assert.strictEqual(fs.statSync(cel.ARQ()).mode & 0o777, 0o600);
    assert.strictEqual(c.s.estado().aparelhos.length, 1);
    assert.strictEqual((await c.pedir('/api/estado', { chave })).status, 200);
  } finally { c.fim(); }
});

// Pedido de 04/12 ("traz um qrcode, melhor"): o QR leva o endereço com o código; a página liga sozinha.
test('celular: o QR leva o endereço com o código, é um SVG desenhado aqui (sem rede) e some quando o código vence', async () => {
  const c = await novo();
  try {
    const cod = c.s.novoCodigo();
    assert.strictEqual(cod.link, `${c.base}/#codigo=${cod.valor}`);
    assert.match(cod.qr, /^data:image\/svg\+xml;base64,/);
    const svg = Buffer.from(cod.qr.split(',')[1], 'base64').toString('utf8');
    assert.match(svg, /^<svg [^>]*viewBox="0 0 \d+ \d+"[\s\S]*<path d="M[\s\S]*fill="black"\/><\/svg>$/);
    assert.deepStrictEqual(svg.match(/https?:\/\/[^"]+/g), ['http://www.w3.org/2000/svg'], 'nada de fora no desenho');
    assert.strictEqual(cod.qr, cel.qrSvg(cod.link), 'o desenho é o do endereço com o código');
    assert.notStrictEqual(cel.qrSvg(`${c.base}/#codigo=000001`), cel.qrSvg(`${c.base}/#codigo=000002`));
    assert.deepStrictEqual(c.s.estado().codigo, { valor: cod.valor, ate: cod.ate, link: cod.link, qr: cod.qr }, 'a tela das Configurações recebe o QR');
    c.avancar(2 * 60 * 1000 + 1);
    assert.strictEqual(c.s.estado().codigo, null, 'vencido, o QR sai da tela');
  } finally { c.fim(); }
});

test('celular: 10 tentativas erradas em 1 minuto bloqueiam por 5 minutos (até a chave certa)', async () => {
  const c = await novo();
  try {
    const chave = await c.parear();
    for (let i = 0; i < 10; i++) await c.pedir('/api/estado', { chave: `errada${i}` });
    assert.strictEqual((await c.pedir('/api/estado', { chave })).status, 429);
    c.avancar(5 * 60 * 1000 + 1);
    assert.strictEqual((await c.pedir('/api/estado', { chave })).status, 200);
  } finally { c.fim(); }
});

test('celular: a lista traz o que o Claude escreveu e mostrou antes do pedido; o arquivo mostrado sai por ficha, com Range', async () => {
  const img = path.join(casa, 'exemplo.png'); // fora da casa de cada servidor: o caminho é absoluto
  fs.writeFileSync(img, Buffer.alloc(100, 7));
  const eventos = { orquestrador: [
    { tipo: 'assistant', message: { content: [{ type: 'text', text: 'Texto de antes da sua mensagem' }] } },
    { tipo: 'user', local: true, message: { content: 'faz o exemplo' } },
    { tipo: 'assistant', sub: 't1', message: { content: [{ type: 'text', text: 'texto do subagente' }] } },
    { tipo: 'assistant', message: { content: [{ type: 'thinking', thinking: 'pensando' }, { type: 'text', text: `Gravei o exemplo:\n![Exemplo 05](${img})` }] } },
  ] };
  const pendencias = [{ id: 'conversa:orquestrador:r1', conversa: 'orquestrador', texto: 'O orquestrador tem uma pergunta para você', item: { tipo: 'pergunta', quem: 'O orquestrador', reqId: 'r1', perguntas: [{ question: 'O exemplo acima está bom?', options: [{ label: 'Sim' }] }] } }];
  const c = await novo({ pendencias, eventos });
  try {
    const chave = await c.parear();
    const e = (await c.pedir('/api/estado', { chave })).json;
    const p = e.pendencias[0];
    assert.strictEqual(p.contexto.texto, 'Gravei o exemplo:');
    assert.strictEqual(p.contexto.midias.length, 1);
    assert.strictEqual(p.contexto.midias[0].legenda, 'Exemplo 05');
    assert.strictEqual(e.podeResponder, false);
    assert.match(e.ntfy, /^ntfy:\/\/127\.0\.0\.1:\d+\/orq[A-Za-z0-9]+\?secure=false$/);
    const m = await c.pedir(p.contexto.midias[0].url);
    assert.strictEqual(m.status, 200);
    assert.strictEqual(m.cab['content-type'], 'image/png');
    const parte = await c.pedir(p.contexto.midias[0].url, { cabecalhos: { Range: 'bytes=10-19' } });
    assert.strictEqual(parte.status, 206);
    assert.strictEqual(parte.cab['content-range'], 'bytes 10-19/100');
    assert.strictEqual((await c.pedir('/midia/inventada')).status, 404);
  } finally { c.fim(); }
});

test('celular: responder só com "Responder pelo celular" ligado; vai pelo mesmo caminho do bichinho', async () => {
  const pendencias = [
    { id: 'conversa:o:r2', conversa: 'o', texto: 'x', item: { tipo: 'permissao', quem: 'O orquestrador', reqId: 'r2', ferramenta: 'Bash' } },
    { id: 'conversa:o:r3', conversa: 'o', texto: 'secreta: responda no app', item: null },
  ];
  const c = await novo({ pendencias });
  try {
    const chave = await c.parear();
    const r = await c.pedir('/api/responder', { metodo: 'POST', chave, corpo: { id: 'conversa:o:r2', permitir: true } });
    assert.strictEqual(r.status, 403);
    assert.strictEqual(c.anotado.responder.length, 0);
    c.a.responder = true;
    assert.deepStrictEqual((await c.pedir('/api/responder', { metodo: 'POST', chave, corpo: { id: 'conversa:o:r2', permitir: true } })).json, { ok: true });
    assert.deepStrictEqual(c.anotado.responder, [['conversa:o:r2', { permitir: true }]]);
    const sec = await c.pedir('/api/responder', { metodo: 'POST', chave, corpo: { id: 'conversa:o:r3', permitir: true } });
    assert.strictEqual(sec.json.ok, false, 'pergunta secreta não se responde pelo celular');
    assert.strictEqual(c.anotado.responder.length, 1);
  } finally { c.fim(); }
});

test('celular: rodar comando só com "Rodar comandos pelo celular" ligado; o do pedido de ação tem de ser o que foi pedido', async () => {
  const pendencias = [{ id: 'acao:1', conversa: 'orquestrador', texto: 'O orquestrador pediu para você rodar um comando', item: { tipo: 'acao', quem: 'O orquestrador', comandos: ['ls -la'] } }];
  const c = await novo({ pendencias });
  try {
    const chave = await c.parear();
    assert.strictEqual((await c.pedir('/api/rodar', { metodo: 'POST', chave, corpo: { comando: 'ls' } })).status, 403);
    assert.strictEqual((await c.pedir('/api/shell?conversa=orquestrador&id=sh1', { chave })).status, 403);
    c.a.comandos = true;
    assert.deepStrictEqual((await c.pedir('/api/rodar', { metodo: 'POST', chave, corpo: { comando: 'ls' } })).json, { conversa: 'orquestrador', id: 'sh1' });
    assert.strictEqual((await c.pedir('/api/rodar', { metodo: 'POST', chave, corpo: { comando: 'rm -rf ~', acao: 'acao:1' } })).status, 400, 'fora do pedido');
    assert.strictEqual((await c.pedir('/api/rodar', { metodo: 'POST', chave, corpo: { comando: 'ls -la', acao: 'acao:1' } })).status, 200);
    assert.deepStrictEqual(c.anotado.rodar, [['ls', null], ['ls -la', 'orquestrador']]);
    const sh = (await c.pedir('/api/shell?conversa=orquestrador&id=sh1', { chave })).json;
    assert.strictEqual(sh.estado, 'fim');
    assert.strictEqual(sh.saida, 'a\nb\n');
    assert.deepStrictEqual((await c.pedir('/api/parar', { metodo: 'POST', chave, corpo: { conversa: 'orquestrador' } })).json, { parou: true });
  } finally { c.fim(); }
});

test('celular: aviso no formato do ntfy só para o que continua esperando com o app fora de foco', async () => {
  const p1 = { id: 'conversa:o:r1', conversa: 'o', texto: 'O orquestrador tem uma pergunta para você', item: { tipo: 'pergunta', quem: 'O orquestrador', perguntas: [] } };
  const c = await novo({ pendencias: [p1], espera: 20 });
  try {
    assert.deepStrictEqual(c.s.pendencias([p1]), [], 'sem celular ligado, nada');
    const chave = await c.parear();
    const topico = /\/(orq[A-Za-z0-9]+)\?/.exec((await c.pedir('/api/estado', { chave })).json.ntfy)[1];
    assert.strictEqual((await c.pedir('/orqerrado/json?poll=1')).status, 404);
    assert.deepStrictEqual((await c.pedir(`/${topico}/auth`)).json, { success: true });
    assert.deepStrictEqual(c.s.pendencias([p1]), ['conversa:o:r1']);
    await new Promise((ok) => setTimeout(ok, 60));
    const r = await c.pedir(`/${topico}/json?poll=1&since=all`);
    const msgs = r.txt.trim().split('\n').map((l) => JSON.parse(l));
    assert.strictEqual(msgs.length, 1);
    assert.strictEqual(msgs[0].event, 'message');
    assert.strictEqual(msgs[0].message, 'O orquestrador tem uma pergunta para você');
    assert.match(msgs[0].click, /\/#abrir=conversa%3Ao%3Ar1$/);
    assert.strictEqual(c.s.pendencias([p1]).length, 0, 'avisa uma vez só');
  } finally { c.fim(); }
  // App em foco: nada vai ao celular.
  const d = await novo({ pendencias: [p1], espera: 20, emFoco: true });
  try {
    await d.parear();
    const topico = /\/(orq[A-Za-z0-9]+)\?/.exec(d.s._estadoParaPagina().ntfy)[1];
    d.s.pendencias([p1]);
    await new Promise((ok) => setTimeout(ok, 60));
    assert.strictEqual((await d.pedir(`/${topico}/json?poll=1`)).txt, '');
  } finally { d.fim(); }
});

test('celular: assinatura ao vivo do ntfy recebe "open" e depois a mensagem', async () => {
  const p1 = { id: 'x1', conversa: 'o', texto: 'Algo espera', item: null };
  const c = await novo({ pendencias: [p1] });
  try {
    await c.parear();
    const topico = /\/(orq[A-Za-z0-9]+)\?/.exec(c.s._estadoParaPagina().ntfy)[1];
    const linhas = await new Promise((ok, falha) => {
      const req = http.get(`${c.base}/${topico}/json`, { headers: { Host: c.host } }, (res) => {
        let buf = '';
        res.on('data', (d) => { buf += d; const l = buf.trim().split('\n'); if (l.length === 1) c.s.publicar(p1); if (l.length >= 2) { req.destroy(); ok(l.map((x) => JSON.parse(x))); } });
      });
      req.on('error', falha);
    });
    assert.strictEqual(linhas[0].event, 'open');
    assert.strictEqual(linhas[1].event, 'message');
    assert.strictEqual(linhas[1].topic, topico);
  } finally { c.fim(); }
});

test('celular: "Desconectar" um celular corta a chave na hora; sem nenhum, o tópico do aviso troca', async () => {
  const c = await novo();
  try {
    const chave = await c.parear();
    const t1 = c.s._estadoParaPagina().ntfy;
    const id = c.s.estado().aparelhos[0].id;
    assert.ok(c.s.esquecer(id));
    assert.strictEqual((await c.pedir('/api/estado', { chave })).status, 401);
    assert.notStrictEqual(c.s._estadoParaPagina().ntfy, t1);
  } finally { c.fim(); }
});

test('celular: ligado 4 horas sem nenhum celular, desliga sozinho', async () => {
  const c = await novo();
  try {
    c.avancar(4 * 60 * 60 * 1000 - 1000);
    c.s._vigiar();
    assert.strictEqual(c.s.estado().ouvindo, true);
    c.avancar(2000);
    c.s._vigiar();
    assert.strictEqual(c.s.estado().ouvindo, false);
    assert.strictEqual(c.anotado.desligouSozinho, 1);
  } finally { c.fim(); }
});

// Pedido de 04/12 ("tipo um remoteplay, o chat no celular mesmo"): as conversas inteiras no celular.
test('celular › chat: a lista de conversas, a conversa em pedaços, a espera pela novidade e a imagem colada', async () => {
  const orq = [{ tipo: 'user', local: true, message: { role: 'user', content: [{ type: 'text', text: 'olha a tela' }, { type: 'image', source: { media_type: 'image/png', data: 'iVBORw0KGgo=' } }] } },
    { tipo: 'assistant', message: { content: [{ type: 'text', text: 'Vi.' }] } }];
  const c = await novo({ eventos: { orquestrador: orq, outra: [] } });
  try {
    const chave = await c.parear();
    const e = (await c.pedir('/api/estado', { chave })).json;
    assert.deepStrictEqual(e.conversas.map((x) => x.titulo), ['Orquestrador', 'Conversa outra']);
    assert.strictEqual(e.podeConversar, false);
    assert.strictEqual((await c.pedir('/api/conversa?id=orquestrador')).status, 401, 'sem chave, nada');
    assert.strictEqual((await c.pedir('/api/conversa?id=nao-existe', { chave })).status, 404);
    const r1 = (await c.pedir('/api/conversa?id=orquestrador', { chave })).json;
    assert.strictEqual(r1.refazer, true);
    assert.deepStrictEqual(r1.itens.map((x) => x.k), ['eu', 'claude']);
    assert.strictEqual(r1.conversa.titulo, 'Orquestrador');
    // A imagem colada sai por ficha, da memória, com o tipo certo.
    const img = await c.pedir(r1.itens[0].imagens[0], { chave });
    assert.strictEqual(img.status, 200);
    assert.strictEqual(img.cab['content-type'], 'image/png');
    // Nada novo: o pedido espera; chegou o texto parcial, ela volta com ele.
    const q = `/api/conversa?id=orquestrador&depois=${r1.ultimo}&tem=${r1.tem}&v=${r1.v}`;
    const t0 = Date.now();
    const espera = c.pedir(q, { chave });
    setTimeout(() => c.s.daTela('conversa:lote', { id: 'orquestrador', itens: [['conversa:parcial', 'Escreven']] }), 120);
    const r2 = (await espera).json;
    assert.ok(Date.now() - t0 >= 100, 'esperou a novidade');
    assert.strictEqual(r2.parcial, 'Escreven');
    assert.deepStrictEqual(r2.itens, []);
    // A mensagem fecha: vem como item, e o parcial some.
    orq.push({ tipo: 'assistant', message: { content: [{ type: 'text', text: 'Escrevendo pronto.' }] } });
    c.s.daTela('conversa:lote', { id: 'orquestrador', itens: [['conversa:evento', orq[2]]] });
    const r3 = (await c.pedir(`/api/conversa?id=orquestrador&depois=${r2.ultimo}&tem=${r2.tem}`, { chave })).json;
    assert.deepStrictEqual(r3.itens.map((x) => x.texto), ['Escrevendo pronto.']);
    assert.strictEqual(r3.parcial, '');
    // Sem novidade nenhuma, a espera termina no prazo e volta vazia.
    const r4 = (await c.pedir(`/api/conversa?id=orquestrador&depois=${r3.ultimo}&tem=${r3.tem}&v=${r3.v}`, { chave })).json;
    assert.deepStrictEqual(r4.itens, []);
  } finally { c.fim(); }
});

test('celular › chat: mandar mensagem e parar só com "Conversar pelo celular" ligado; "!" roda na conversa aberta', async () => {
  const c = await novo({ eventos: { orquestrador: [], outra: [] } });
  try {
    const chave = await c.parear();
    const msg = { conversa: 'outra', texto: 'oi do celular', imagens: [{ tipo: 'image/jpeg', dados: 'AAAA' }] };
    assert.strictEqual((await c.pedir('/api/mandar', { metodo: 'POST', corpo: msg, chave })).status, 403);
    assert.strictEqual((await c.pedir('/api/interromper', { metodo: 'POST', corpo: { conversa: 'outra' }, chave })).status, 403);
    assert.deepStrictEqual(c.anotado.mandar, []);
    c.a.conversar = true;
    assert.strictEqual((await c.pedir('/api/mandar', { metodo: 'POST', corpo: { ...msg, conversa: 'nao-existe' }, chave })).status, 404);
    assert.deepStrictEqual((await c.pedir('/api/mandar', { metodo: 'POST', corpo: msg, chave })).json, { ok: true, enviada: true });
    assert.deepStrictEqual(c.anotado.mandar, [['outra', 'oi do celular', [{ tipo: 'image/jpeg', dados: 'AAAA' }]]]);
    assert.deepStrictEqual((await c.pedir('/api/interromper', { metodo: 'POST', corpo: { conversa: 'outra' }, chave })).json, { ok: true });
    assert.deepStrictEqual(c.anotado.interromper, ['outra']);
    // Foto grande passa (até 12 MB); o resto continua com o limite pequeno.
    const grande = 'A'.repeat(2 * 1024 * 1024);
    assert.strictEqual((await c.pedir('/api/mandar', { metodo: 'POST', corpo: { ...msg, imagens: [{ tipo: 'image/jpeg', dados: grande }] }, chave })).status, 200);
    // "!" no chat de uma conversa roda nela (com "Rodar comandos" ligado).
    c.a.comandos = true;
    await c.pedir('/api/rodar', { metodo: 'POST', corpo: { comando: 'ls', conversa: 'outra' }, chave });
    assert.deepStrictEqual(c.anotado.rodar.at(-1), ['ls', 'outra']);
    assert.strictEqual((await c.pedir('/api/rodar', { metodo: 'POST', corpo: { comando: 'ls', conversa: 'nao-existe' }, chave })).status, 404);
  } finally { c.fim(); }
});

test('celular: contexto para no que você mandou, ignora subagente e pensamento, e corta texto longo pelo começo', () => {
  const longo = 'x'.repeat(2000);
  const c = cel.contextoDosEventos([
    { tipo: 'assistant', message: { content: [{ type: 'text', text: 'velho' }] } },
    { tipo: 'user', local: true },
    { tipo: 'user', message: { content: [{ type: 'tool_result' }] } },
    { tipo: 'assistant', message: { content: [{ type: 'text', text: `${longo}fim` }] } },
  ]);
  assert.ok(c.texto.endsWith('fim'));
  assert.ok(c.texto.startsWith('…'));
  assert.ok(c.texto.length <= 1501);
  assert.ok(!c.texto.includes('velho'));
  assert.deepStrictEqual(cel.contextoDosEventos([{ tipo: 'assistant', message: { content: [{ type: 'text', text: '![a](~/v/x.mp4) ![b](/abs/y.txt)' }] } }]).midias, [{ caminho: path.join(os.homedir(), 'v/x.mp4'), legenda: 'a' }]);
});
