// Celular: o que espera por você no app (perguntas, permissões, aprovações,
// pedidos de ação) numa página para o celular, servida por este computador
// só no Wi-Fi. Nada passa pela internet nem por servidor de fora.
//
// Como no "Remote Control" do Alethe (github.com/Kc1t/alethe-agents):
// - desligado por padrão; ligado, escuta só no endereço do Wi-Fi (rede
//   privada), nunca no Tailscale, no Docker nem em 0.0.0.0;
// - parear: o app mostra um código de 6 dígitos que vale 2 minutos e uma vez
//   só; o celular troca o código por uma chave só dele (guardamos o hash);
// - 10 tentativas erradas em 1 minuto bloqueiam aquele endereço por 5 minutos;
// - ligado e sem nenhum celular pareado por 4 horas, desliga sozinho;
// - responder e rodar comandos são chaves à parte (sem elas, o celular só lê);
// - sem criptografia (HTTP no Wi-Fi): só para rede confiável, e a tela diz isso.
//
// Aviso com a tela do celular apagada: este servidor fala o pedaço do
// protocolo do ntfy (https://ntfy.sh) que o app ntfy do Android usa para
// assinar um tópico (GET /<tópico>/json, com poll e since). O tópico é um
// segredo aleatório; o aviso leva só a frase curta ("O orquestrador tem uma
// pergunta para você"), e tocar nele abre a página no pedido.
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const chat = require('./celular-chat');

const PORTA_PADRAO = 47819;
const CODIGO_MS = 2 * 60 * 1000;
const FALHAS_LIMITE = 10;
const FALHAS_JANELA = 60 * 1000;
const BLOQUEIO_MS = 5 * 60 * 1000;
const SEM_CELULAR_MS = 4 * 60 * 60 * 1000;
const AVISO_ESPERA_MS = 15 * 1000; // dá tempo de responder no próprio computador
const KEEPALIVE_MS = 45 * 1000;
const MIDIA_MS = 60 * 60 * 1000;
const MAX_CORPO = 64 * 1024;
const MAX_CORPO_MENSAGEM = 12 * 1024 * 1024; // mensagem do chat com fotos

const ARQ = () => path.join(os.homedir(), '.config', 'orq-app', 'celular.json');
const PAGINA = path.join(__dirname, 'celular');
const ESTATICOS = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/index.html': ['index.html', 'text/html; charset=utf-8'],
  '/celular.css': ['celular.css', 'text/css; charset=utf-8'],
  '/celular.js': ['celular.js', 'text/javascript; charset=utf-8'],
  '/manifest.webmanifest': ['manifest.webmanifest', 'application/manifest+json'],
  '/pet-visual.js': [path.join('..', 'renderer', 'pet-visual.js'), 'text/javascript; charset=utf-8'],
  // Markdown das mensagens do Claude, com a mesma limpeza (DOMPurify) da tela do app.
  '/marked.js': [path.join('..', 'node_modules', 'marked', 'lib', 'marked.umd.js'), 'text/javascript; charset=utf-8'],
  '/purify.js': [path.join('..', 'node_modules', 'dompurify', 'dist', 'purify.min.js'), 'text/javascript; charset=utf-8'],
  '/icone-192.png': [path.join('..', 'icons', 'orquestracao-256.png'), 'image/png'],
  '/icone-512.png': [path.join('..', 'icons', 'orquestracao-512.png'), 'image/png'],
};
const TIPOS_MIDIA = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.bmp': 'image/bmp', '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.webm': 'video/webm', '.ogv': 'video/ogg', '.mov': 'video/quicktime' };

// --- rede ---------------------------------------------------------------------
function privado(ip) {
  const m = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(String(ip || '').replace(/^::ffff:/, ''));
  if (!m) return false;
  const [a, b] = [Number(m[1]), Number(m[2])];
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}
// O endereço do Wi-Fi (ou do cabo): IPv4 privado de uma placa de verdade.
// Docker, pontes, VPN e Tailscale ficam de fora.
const PLACA_VIRTUAL = /^(lo|docker|br-|veth|virbr|tailscale|tun|tap|wg|zt|vmnet|vboxnet)/;
function enderecoDoWifi(placas = os.networkInterfaces()) {
  const candidatos = [];
  for (const [nome, lista] of Object.entries(placas || {})) {
    if (PLACA_VIRTUAL.test(nome)) continue;
    for (const a of lista || []) if (a && (a.family === 'IPv4' || a.family === 4) && !a.internal && privado(a.address)) candidatos.push({ nome, ip: a.address });
  }
  candidatos.sort((x, y) => (/^wl/.test(y.nome) - /^wl/.test(x.nome)) || x.nome.localeCompare(y.nome));
  return candidatos[0] || null;
}

// --- contexto: o que o Claude escreveu e mostrou antes do pedido ------------------
const MIDIA_MD = /!\[([^\]\n]*)\]\(\s*<?((?:\/|~\/)[^)\n]*?\.(?:png|jpe?g|gif|webp|bmp|mp4|m4v|webm|ogv|mov))>?\s*\)/gi;
const MAX_CONTEXTO = 1500;
// Os textos do Claude (sem os de subagente) desde a última mensagem sua. Os
// marcadores de mídia saem do texto e viram a lista de arquivos a mostrar.
function contextoDosEventos(eventos) {
  const textos = [];
  for (let i = (eventos || []).length - 1; i >= 0; i--) {
    const e = eventos[i];
    if (!e) continue;
    if (e.tipo === 'user' && e.local) break;
    if (e.tipo !== 'assistant' || e.sub) continue;
    const t = ((e.message && e.message.content) || []).filter((b) => b && b.type === 'text').map((b) => b.text).join('\n').trim();
    if (t) textos.unshift(t);
  }
  const tudo = textos.join('\n\n');
  const midias = [];
  for (const m of tudo.matchAll(MIDIA_MD)) {
    const caminho = m[2].replace(/^~(?=\/)/, os.homedir());
    if (!midias.some((x) => x.caminho === caminho)) midias.push({ caminho, legenda: m[1].trim() });
  }
  let texto = tudo.replace(MIDIA_MD, '').replace(/\n{3,}/g, '\n\n').trim();
  if (texto.length > MAX_CONTEXTO) texto = `…${texto.slice(-MAX_CONTEXTO)}`;
  return { texto, midias: midias.slice(-4) };
}

// --- aparelhos pareados -------------------------------------------------------
const hash = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const aleatorio = (n) => crypto.randomBytes(n).toString('base64url');
function lerArquivo() {
  try { const d = JSON.parse(fs.readFileSync(ARQ(), 'utf8')); return { aparelhos: Array.isArray(d.aparelhos) ? d.aparelhos : [], topico: typeof d.topico === 'string' ? d.topico : null }; } catch { return { aparelhos: [], topico: null }; }
}
function gravarArquivo(d) {
  fs.mkdirSync(path.dirname(ARQ()), { recursive: true });
  const tmp = `${ARQ()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(d, null, 2) + '\n', { mode: 0o600 });
  fs.renameSync(tmp, ARQ());
}
function iguais(a, b) {
  const x = Buffer.from(String(a)); const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

// ctx (passado pelo main.js):
//   ajustes() → { ligado, responder, comandos, porta }
//   pendencias() → lista do ajudante (id, texto, conversa, item)
//   responder(id, resposta) → true/false
//   eventos(conversaId) → eventos da conversa (para o contexto)
//   rodar(comando, conversaId|null) → { conversa, id } (lança com o motivo)
//   shell(conversaId, id) → o bloco "Você rodou" (estado, saída…) ou null
//   parar(conversaId) → true/false
//   aparencia() → { visual, tema }
//   appEmFoco() → true quando a janela do app tem o foco
//   mudou(estado) → avisa a tela de Configurações
//   desligarSozinho() → grava "desligado" nas Configurações
function criar(ctx, opcoes = {}) {
  const agora = opcoes.agora || (() => Date.now());
  let srv = null;
  let ouvindo = null; // { ip, porta }
  let erro = null;
  let codigo = null; // { valor, ate }
  let ligadoDesde = 0;
  const falhas = new Map(); // ip → { n, desde, ate }
  const assinantes = new Set(); // respostas abertas do ntfy
  let mensagens = []; // últimas mensagens do tópico (para o poll do ntfy)
  const avisadas = new Set();
  const desde = new Map(); // id → quando a pendência apareceu
  const midias = new Map(); // ficha → { caminho, ate } ou { dados, tipo, ate } (imagem colada na mensagem)
  const vigia = chat.criarVigia();
  let tVigia = null;

  const dados = () => lerArquivo();
  function topico() {
    const d = dados();
    if (d.topico) return d.topico;
    d.topico = `orq${aleatorio(18).replace(/[-_]/g, 'x')}`;
    gravarArquivo(d);
    return d.topico;
  }
  const url = () => (ouvindo ? `http://${ouvindo.ip}:${ouvindo.porta}` : null);

  function estado() {
    const a = ctx.ajustes();
    const d = dados();
    return {
      ligado: !!a.ligado, ouvindo: !!ouvindo, url: url(), erro,
      codigo: codigo && codigo.ate > agora() ? { valor: codigo.valor, ate: codigo.ate, link: codigo.link, qr: codigo.qr } : null,
      aparelhos: d.aparelhos.map((x) => ({ id: x.id, nome: x.nome, criado: x.criado, visto: x.visto || null })),
      responder: !!a.responder, comandos: !!a.comandos,
    };
  }
  const avisarMudou = () => { try { ctx.mudou && ctx.mudou(estado()); } catch { /* tela fechada */ } };

  // --- travas --------------------------------------------------------------------
  function bloqueado(ip) { const f = falhas.get(ip); return !!(f && f.ate && f.ate > agora()); }
  function falhou(ip) {
    const t = agora();
    let f = falhas.get(ip);
    if (!f || t - f.desde > FALHAS_JANELA) f = { n: 0, desde: t, ate: 0 };
    f.n++;
    if (f.n >= FALHAS_LIMITE) f.ate = t + BLOQUEIO_MS;
    falhas.set(ip, f);
  }
  function aparelhoDa(req) {
    const m = /^Bearer\s+(\S+)$/i.exec(req.headers.authorization || '');
    if (!m) return null;
    const h = hash(m[1]);
    const d = dados();
    const ap = d.aparelhos.find((x) => iguais(x.hash, h));
    if (!ap) return null;
    // "visto" de minuto em minuto (não grava o arquivo a cada atualização da página).
    if (!ap.visto || agora() - ap.visto > 60000) { ap.visto = agora(); gravarArquivo(d); }
    return ap;
  }

  // --- pareamento ------------------------------------------------------------------
  function novoCodigo() {
    if (!ouvindo) throw new Error('ligue o celular nas Configurações primeiro');
    codigo = { valor: String(crypto.randomInt(0, 1000000)).padStart(6, '0'), ate: agora() + CODIGO_MS };
    // O QR leva o endereço com o código: a câmera do celular abre a página e ela liga sozinha.
    codigo.link = `${url()}/#codigo=${codigo.valor}`;
    codigo.qr = qrSvg(codigo.link);
    avisarMudou();
    return { valor: codigo.valor, ate: codigo.ate, url: url(), link: codigo.link, qr: codigo.qr };
  }
  function parear(valor, nome) {
    if (!codigo || codigo.ate <= agora() || !iguais(codigo.valor, String(valor || '').replace(/\D/g, ''))) return null;
    codigo = null; // uma vez só
    const chave = aleatorio(32);
    const d = dados();
    const ap = { id: aleatorio(6), nome: String(nome || 'Celular').slice(0, 40), hash: hash(chave), criado: agora(), visto: agora() };
    d.aparelhos.push(ap);
    if (!d.topico) d.topico = `orq${aleatorio(18).replace(/[-_]/g, 'x')}`;
    gravarArquivo(d);
    avisarMudou();
    return { chave, id: ap.id };
  }
  function esquecer(id) {
    const d = dados();
    const antes = d.aparelhos.length;
    d.aparelhos = d.aparelhos.filter((x) => x.id !== id);
    if (d.aparelhos.length === antes) return false;
    // Sem celular nenhum, o tópico do aviso também troca: quem o conhecia deixa de receber.
    if (!d.aparelhos.length) { d.topico = null; for (const r of assinantes) r.end(); assinantes.clear(); mensagens = []; }
    gravarArquivo(d);
    avisarMudou();
    return true;
  }

  // --- o que a página recebe ----------------------------------------------------------
  function fichaDeMidia(caminho) {
    for (const [f, m] of midias) if (m.caminho === caminho) { m.ate = agora() + MIDIA_MS; return f; }
    const f = aleatorio(18);
    midias.set(f, { caminho, ate: agora() + MIDIA_MS });
    return f;
  }
  // No chat: o arquivo mostrado pelo Claude (só tipos de mídia) e a imagem colada numa mensagem.
  const midiaDoChat = (caminho) => (TIPOS_MIDIA[path.extname(caminho).toLowerCase()] ? `/midia/${fichaDeMidia(caminho)}` : null);
  function imagemDoChat(base64, tipo) {
    if (!/^image\/(png|jpeg|gif|webp)$/.test(String(tipo))) return null;
    const chaveImg = hash(base64.slice(0, 4096) + base64.length);
    for (const [f, m] of midias) if (m.chaveImg === chaveImg) { m.ate = agora() + MIDIA_MS; return `/midia/${f}`; }
    const f = aleatorio(18);
    midias.set(f, { dados: base64, tipo, chaveImg, ate: agora() + MIDIA_MS });
    return `/midia/${f}`;
  }
  const conversasParaPagina = () => (ctx.conversas ? ctx.conversas() : []).map((c) => ({ id: c.id, titulo: c.titulo || (c.orquestrador ? 'Orquestrador' : 'Conversa'), orquestrador: !!c.orquestrador, motor: c.motor || 'claude', ocupado: !!c.ocupado, pedidos: c.pedidos || 0, pasta: c.pasta || '' }));
  // Uma conversa para o chat: o que o celular ainda não tem e o texto que está sendo escrito.
  async function conversaParaPagina(id, consulta) {
    const conv = conversasParaPagina().find((c) => c.id === id);
    if (!conv) return null;
    const depois = Number(consulta.get('depois')) || 0;
    const v = consulta.get('v');
    // Nada novo desde a última vez: espera a próxima novidade (no máximo 20 s).
    if (depois && v !== null && Number(v) === vigia.versao(id)) await vigia.esperar(id, opcoes.esperaChat || chat.ESPERA_MS);
    const c = conversasParaPagina().find((x) => x.id === id) || conv;
    const p = vigia.pedaco(ctx.eventos(id), { depois, tem: consulta.get('tem'), midia: midiaDoChat, imagem: imagemDoChat });
    return { ...p, conversa: c, parcial: vigia.parcial(id), v: vigia.versao(id), pendencias: pendenciasParaPagina().filter((x) => x.conversa === id).map((x) => x.id) };
  }
  function pendenciasParaPagina() {
    const lista = (ctx.pendencias() || []).filter((p) => p && p.id);
    for (const p of lista) if (!desde.has(p.id)) desde.set(p.id, agora());
    for (const id of [...desde.keys()]) if (!lista.some((p) => p.id === id)) desde.delete(id);
    return lista.map((p) => {
      let contexto = null;
      if (p.conversa && p.item && (p.item.tipo === 'pergunta' || p.item.tipo === 'permissao')) {
        try {
          const c = contextoDosEventos(ctx.eventos(p.conversa));
          contexto = { texto: c.texto, midias: c.midias.filter((m) => TIPOS_MIDIA[path.extname(m.caminho).toLowerCase()]).map((m) => ({ url: `/midia/${fichaDeMidia(m.caminho)}`, legenda: m.legenda, video: /^video\//.test(TIPOS_MIDIA[path.extname(m.caminho).toLowerCase()]) })) };
        } catch { contexto = null; }
      }
      // Pergunta com resposta secreta e pedido de dado de servidor (item nulo) só avisam.
      return { id: p.id, texto: p.texto, desde: desde.get(p.id), conversa: p.conversa || null, item: p.item || null, contexto };
    });
  }
  function estadoParaPagina() {
    const a = ctx.ajustes();
    const ap = ctx.aparencia ? ctx.aparencia() : {};
    return { podeResponder: !!a.responder, podeRodar: !!a.comandos, podeConversar: !!a.conversar, conversas: conversasParaPagina(), tema: ap.tema || 'dark', visual: ap.visual || {}, pendencias: pendenciasParaPagina(), ntfy: ouvindo ? `ntfy://${ouvindo.ip}:${ouvindo.porta}/${topico()}?secure=false` : null };
  }

  // --- aviso pelo ntfy ---------------------------------------------------------------
  function publicar(p) {
    const t = agora();
    const msg = { id: aleatorio(9).replace(/[-_]/g, 'x'), time: Math.floor(t / 1000), expires: Math.floor(t / 1000) + 43200, event: 'message', topic: topico(), title: 'Orquestrador', message: String(p.texto || 'Algo espera por você').slice(0, 200), priority: 4, tags: ['bell'], click: `${url()}/#abrir=${encodeURIComponent(p.id)}` };
    mensagens = [...mensagens.filter((m) => m.expires > msg.time), msg].slice(-30);
    for (const r of assinantes) r.write(`${JSON.stringify(msg)}\n`);
    return msg;
  }
  // O main.js passa aqui a lista a cada mudança: o que é novo e continua
  // esperando depois de um tempo, com o app fora de foco, vira aviso.
  function pendencias(lista) {
    const ids = new Set((lista || []).map((p) => p.id));
    for (const id of [...avisadas]) if (!ids.has(id)) avisadas.delete(id);
    for (const p of lista || []) if (p && p.id && !desde.has(p.id)) desde.set(p.id, agora());
    if (!ouvindo || !dados().aparelhos.length) return [];
    const novas = (lista || []).filter((p) => p && !avisadas.has(p.id));
    for (const p of novas) {
      avisadas.add(p.id);
      const t = setTimeout(() => {
        const ainda = (ctx.pendencias() || []).find((x) => x.id === p.id);
        if (!ainda || !ouvindo) return;
        if (ctx.appEmFoco && ctx.appEmFoco()) return;
        publicar(ainda);
      }, opcoes.esperaAviso != null ? opcoes.esperaAviso : AVISO_ESPERA_MS);
      if (t.unref) t.unref();
    }
    return novas.map((p) => p.id);
  }
  function assinar(req, res, consulta) {
    const aPartir = consulta.get("since");
    const antigas = !aPartir || aPartir === "all" ? mensagens
      : /^\d+$/.test(aPartir) ? mensagens.filter((m) => m.time > Number(aPartir))
      : mensagens.some((m) => m.id === aPartir) ? mensagens.slice(mensagens.findIndex((m) => m.id === aPartir) + 1) : mensagens;
    res.writeHead(200, { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store' });
    if (consulta.get('poll') === '1') { res.end(antigas.map((m) => `${JSON.stringify(m)}\n`).join('')); return; }
    res.write(`${JSON.stringify({ id: aleatorio(9), time: Math.floor(agora() / 1000), event: 'open', topic: topico() })}\n`);
    for (const m of antigas) res.write(`${JSON.stringify(m)}\n`);
    assinantes.add(res);
    const vivo = setInterval(() => res.write(`${JSON.stringify({ id: aleatorio(9), time: Math.floor(agora() / 1000), event: 'keepalive', topic: topico() })}\n`), KEEPALIVE_MS);
    if (vivo.unref) vivo.unref();
    req.on('close', () => { clearInterval(vivo); assinantes.delete(res); });
  }

  // --- HTTP ------------------------------------------------------------------------
  function json(res, status, corpo) {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(corpo));
  }
  function lerCorpo(req, max = MAX_CORPO) {
    return new Promise((ok, falha) => {
      let n = 0; const partes = [];
      req.on('data', (c) => { n += c.length; if (n > max) { falha(new Error('grande demais')); req.destroy(); } else partes.push(c); });
      req.on('end', () => { try { ok(JSON.parse(Buffer.concat(partes).toString('utf8') || '{}')); } catch { falha(new Error('JSON inválido')); } });
      req.on('error', falha);
    });
  }
  function servirArquivo(req, res, arquivo, tipo, { faixa = false } = {}) {
    let st;
    try { st = fs.statSync(arquivo); } catch { res.writeHead(404); res.end(); return; }
    if (!st.isFile()) { res.writeHead(404); res.end(); return; }
    const cab = { 'Content-Type': tipo, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
    const m = faixa && /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
    if (m && (m[1] || m[2])) {
      let ini = m[1] ? Number(m[1]) : Math.max(0, st.size - Number(m[2]));
      let fim = m[1] && m[2] ? Math.min(Number(m[2]), st.size - 1) : st.size - 1;
      if (ini > fim || ini >= st.size) { res.writeHead(416, { 'Content-Range': `bytes */${st.size}` }); res.end(); return; }
      res.writeHead(206, { ...cab, 'Accept-Ranges': 'bytes', 'Content-Range': `bytes ${ini}-${fim}/${st.size}`, 'Content-Length': fim - ini + 1 });
      fs.createReadStream(arquivo, { start: ini, end: fim }).pipe(res);
      return;
    }
    res.writeHead(200, { ...cab, ...(faixa ? { 'Accept-Ranges': 'bytes' } : {}), 'Content-Length': st.size });
    fs.createReadStream(arquivo).pipe(res);
  }

  async function atender(req, res) {
    const ip = String(req.socket.remoteAddress || '').replace(/^::ffff:/, '');
    const u = new URL(req.url, 'http://x');
    const caminho = u.pathname;
    // Só a rede privada, e só pelo endereço certo (um site de fora não fala com isto pelo navegador).
    // (127.x só quando o próprio servidor está em 127.x, o que só acontece nos testes.)
    const daRede = privado(ip) || (ouvindo && /^127\./.test(ouvindo.ip) && /^127\./.test(ip));
    if (!daRede || !ouvindo || req.headers.host !== `${ouvindo.ip}:${ouvindo.porta}`) { res.writeHead(403); res.end(); return; }
    if (bloqueado(ip)) { json(res, 429, { erro: 'Muitas tentativas erradas. Espere 5 minutos.' }); return; }
    const seguranca = { 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer' };
    for (const [k, v] of Object.entries(seguranca)) res.setHeader(k, v);

    if (req.method === 'GET' && ESTATICOS[caminho]) { const [arq, tipo] = ESTATICOS[caminho]; servirArquivo(req, res, path.join(PAGINA, arq), tipo); return; }

    if (caminho === '/api/parear' && req.method === 'POST') {
      let corpo;
      try { corpo = await lerCorpo(req); } catch { json(res, 400, { erro: 'pedido inválido' }); return; }
      const r = parear(corpo.codigo, corpo.nome);
      if (!r) { falhou(ip); json(res, 401, { erro: 'Código errado ou vencido. Peça um novo no app do computador.' }); return; }
      json(res, 200, { chave: r.chave });
      return;
    }

    // ntfy: /<tópico>/json e /<tópico>/auth. Tópico errado conta como tentativa errada.
    const nt = /^\/([A-Za-z0-9]+)\/(json|auth)$/.exec(caminho);
    if (nt && req.method === 'GET') {
      const d = dados();
      if (!d.topico || !d.aparelhos.length || !iguais(nt[1], d.topico)) { falhou(ip); res.writeHead(404); res.end(); return; }
      if (nt[2] === 'auth') { json(res, 200, { success: true }); return; }
      assinar(req, res, u.searchParams);
      return;
    }

    const mid = /^\/midia\/([A-Za-z0-9_-]+)$/.exec(caminho);
    if (mid && req.method === 'GET') {
      const m = midias.get(mid[1]);
      if (!m || m.ate < agora()) { falhou(ip); res.writeHead(404); res.end(); return; }
      if (m.dados) { const b = Buffer.from(m.dados, 'base64'); res.writeHead(200, { 'Content-Type': m.tipo, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Length': b.length }); res.end(b); return; }
      servirArquivo(req, res, m.caminho, TIPOS_MIDIA[path.extname(m.caminho).toLowerCase()] || 'application/octet-stream', { faixa: true });
      return;
    }

    if (!caminho.startsWith('/api/')) { res.writeHead(404); res.end(); return; }
    const ap = aparelhoDa(req);
    if (!ap) { falhou(ip); json(res, 401, { erro: 'Este celular não está pareado.' }); return; }
    const a = ctx.ajustes();
    try {
      if (caminho === '/api/estado' && req.method === 'GET') { json(res, 200, estadoParaPagina()); return; }
      if (caminho === '/api/shell' && req.method === 'GET') {
        if (!a.comandos) { json(res, 403, { erro: 'Rodar comandos pelo celular está desligado no app do computador.' }); return; }
        const ev = ctx.shell(u.searchParams.get('conversa'), u.searchParams.get('id'));
        json(res, 200, ev ? { estado: ev.estado, comando: ev.comando, saida: ev.saida || '', erro: ev.erro || '', codigo: ev.codigo == null ? null : ev.codigo, cortado: ev.cortado || null, tempoEsgotado: !!ev.tempoEsgotado, parado: !!ev.parado, ms: ev.ms || null } : { estado: 'desconhecido' });
        return;
      }
      if (caminho === '/api/conversa' && req.method === 'GET') {
        const r = await conversaParaPagina(u.searchParams.get('id'), u.searchParams);
        if (!r) { json(res, 404, { erro: 'Essa conversa não está mais aberta no app.' }); return; }
        json(res, 200, r);
        return;
      }
      if (req.method !== 'POST') { res.writeHead(405); res.end(); return; }
      const corpo = await lerCorpo(req, caminho === '/api/mandar' ? MAX_CORPO_MENSAGEM : MAX_CORPO);
      if (caminho === '/api/mandar' || caminho === '/api/interromper') {
        if (!a.conversar) { json(res, 403, { erro: 'Conversar pelo celular está desligado no app do computador.' }); return; }
        if (!conversasParaPagina().some((c) => c.id === corpo.conversa)) { json(res, 404, { erro: 'Essa conversa não está mais aberta no app.' }); return; }
        if (caminho === '/api/interromper') { json(res, 200, { ok: !!ctx.interromper(corpo.conversa) }); return; }
        const imagens = (Array.isArray(corpo.imagens) ? corpo.imagens : []).map((i) => ({ tipo: i && i.tipo, dados: i && i.dados }));
        const r = ctx.mandar(corpo.conversa, typeof corpo.texto === 'string' ? corpo.texto.slice(0, 100000) : '', imagens);
        json(res, 200, r ? { ok: true, ...(typeof r === 'object' ? r : {}) } : { ok: false, erro: 'Mensagem vazia.' });
        return;
      }
      if (caminho === '/api/responder') {
        if (!a.responder) { json(res, 403, { erro: 'Responder pelo celular está desligado no app do computador.' }); return; }
        const p = (ctx.pendencias() || []).find((x) => x.id === corpo.id);
        if (!p || !p.item) { json(res, 200, { ok: false, erro: 'Essa já foi respondida, ou só dá para responder no app do computador.' }); return; }
        const resposta = { permitir: corpo.permitir === true, ...(corpo.respostas && typeof corpo.respostas === 'object' ? { respostas: corpo.respostas } : {}), ...(typeof corpo.nota === 'string' ? { nota: corpo.nota.slice(0, 2000) } : {}), ...(corpo.feito === true ? { feito: true } : {}) };
        const ok = ctx.responder(corpo.id, resposta);
        json(res, 200, ok ? { ok: true } : { ok: false, erro: 'Essa já tinha sido respondida (ou não deu para responder daqui).' });
        return;
      }
      if (caminho === '/api/rodar') {
        if (!a.comandos) { json(res, 403, { erro: 'Rodar comandos pelo celular está desligado no app do computador.' }); return; }
        const comando = typeof corpo.comando === 'string' ? corpo.comando : '';
        // Comando de um pedido de ação: só o que o orquestrador pediu, na conversa dele.
        let conversaId = null;
        if (corpo.acao) {
          const p = (ctx.pendencias() || []).find((x) => x.id === corpo.acao);
          if (!p || !p.item || p.item.tipo !== 'acao' || !(p.item.comandos || []).includes(comando)) { json(res, 400, { erro: 'Esse comando não é do pedido.' }); return; }
          conversaId = p.conversa || null;
        } else if (corpo.conversa) {
          // "!" no chat de uma conversa: roda na pasta dela.
          if (!conversasParaPagina().some((c) => c.id === corpo.conversa)) { json(res, 404, { erro: 'Essa conversa não está mais aberta no app.' }); return; }
          conversaId = corpo.conversa;
        }
        json(res, 200, ctx.rodar(comando, conversaId));
        return;
      }
      if (caminho === '/api/parar') {
        if (!a.comandos) { json(res, 403, { erro: 'Rodar comandos pelo celular está desligado no app do computador.' }); return; }
        json(res, 200, { parou: !!ctx.parar(corpo.conversa) });
        return;
      }
      res.writeHead(404); res.end();
    } catch (e) {
      json(res, 400, { erro: e.message || String(e) });
    }
  }

  // --- ligar e desligar -------------------------------------------------------------------
  function desligar() {
    if (tVigia) { clearInterval(tVigia); tVigia = null; }
    vigia.soltarTodos();
    for (const r of assinantes) r.end();
    assinantes.clear();
    codigo = null;
    if (srv) { srv.close(); srv = null; }
    ouvindo = null;
    avisarMudou();
  }
  function ligar() {
    const a = ctx.ajustes();
    if (!a.ligado) { if (srv) desligar(); erro = null; ligadoDesde = 0; return Promise.resolve(estado()); }
    const placa = opcoes.endereco ? { ip: opcoes.endereco } : enderecoDoWifi();
    const porta = Number(a.porta) || PORTA_PADRAO;
    if (!placa) { if (srv) desligar(); erro = 'Sem Wi-Fi: o computador não está numa rede privada (casa ou escritório).'; avisarMudou(); return Promise.resolve(estado()); }
    if (srv && ouvindo && ouvindo.ip === placa.ip && (opcoes.portaFixa === 0 || ouvindo.porta === porta)) return Promise.resolve(estado());
    if (srv) desligar();
    return new Promise((ok) => {
      const s = http.createServer((req, res) => { atender(req, res).catch(() => { try { res.writeHead(500); res.end(); } catch { /* já respondeu */ } }); });
      s.on('error', (e) => { erro = e.code === 'EADDRINUSE' ? `A porta ${porta} já está em uso por outro programa.` : e.message; srv = null; ouvindo = null; avisarMudou(); ok(estado()); });
      s.listen(opcoes.portaFixa === 0 ? 0 : porta, placa.ip, () => {
        srv = s;
        ouvindo = { ip: placa.ip, porta: s.address().port };
        erro = null;
        if (!ligadoDesde) ligadoDesde = agora();
        // De minuto em minuto: o Wi-Fi mudou de endereço? Ficou 4 h sem celular pareado?
        tVigia = setInterval(vigiar, 60000);
        if (tVigia.unref) tVigia.unref();
        avisarMudou();
        ok(estado());
      });
    });
  }
  function vigiar() {
    for (const [f, m] of midias) if (m.ate < agora()) midias.delete(f);
    if (!dados().aparelhos.length && ligadoDesde && agora() - ligadoDesde > SEM_CELULAR_MS) {
      ligadoDesde = 0;
      desligar();
      if (ctx.desligarSozinho) ctx.desligarSozinho();
      return;
    }
    if (dados().aparelhos.length) ligadoDesde = agora();
    const placa = opcoes.endereco ? { ip: opcoes.endereco } : enderecoDoWifi();
    if (!placa || !ouvindo || placa.ip !== ouvindo.ip) ligar();
  }

  return { ligar, desligar, estado, novoCodigo, parear, esquecer, pendencias, publicar, daTela: vigia.daTela, _vigiar: vigiar, _estadoParaPagina: estadoParaPagina };
}

// Desenho do QR (biblioteca MIT copiada em vendor/, sem rede): devolve um data: URL de SVG.
function qrSvg(texto) {
  const qrcode = require('./vendor/qrcode-generator/qrcode.js');
  const q = qrcode(0, 'M');
  q.addData(texto);
  q.make();
  return `data:image/svg+xml;base64,${Buffer.from(q.createSvgTag({ cellSize: 4, margin: 16, scalable: true })).toString('base64')}`;
}

module.exports = { qrSvg, criar, enderecoDoWifi, privado, contextoDosEventos, PORTA_PADRAO, ARQ };
