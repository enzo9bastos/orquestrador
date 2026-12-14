// Ajudante: o bichinho fora do app. Roda numa janelinha transparente, num
// processo próprio (pet/main.js) em modo X11 — no Wayland um app não pode
// escolher onde fica a própria janela, e o bichinho precisa andar pela tela.
// Conversa com este processo por linhas de JSON na entrada e na saída.
//
// Ele vive num lugar só: quando está na área de trabalho, some de dentro do
// app. Aparece sozinho quando há pendência nova e o app está fora de foco, e
// vem quando alguém chama (atalho do sistema, dois cliques nele, orq-pet).
// O que se pergunta a ele vai para a conversa "Ajudante" do app.
const fs = require('fs');
const os = require('os');
const net = require('net');
const path = require('path');
const { spawn, execFile } = require('child_process');
const readline = require('readline');
const config = require('./config');
const blocos = require('./renderer/blocos');

const ARQ = path.join(os.homedir(), '.config', 'orq-app', 'pet.json');
const SOQUETE = path.join(os.homedir(), '.cache', 'orq-app', 'ajudante.sock');
const CONVERSA = 'ajudante';
const ATALHO = '<Control><Alt>space';
const CHAVE_GNOME = '/org/gnome/settings-daemon/plugins/media-keys/custom-keybindings/orq-ajudante/';
const TESTE = process.env.ORQ_APP_TESTE === '1';

let ctx = { janela: () => null, conversa: null, enviarTela: () => {}, bin: '' };
let proc = null;
let fora = false;           // o bichinho está na área de trabalho (não no app)
const vistas = new Set();   // pendências já avisadas
let servidor = null;

// --- preferências ------------------------------------------------------------
function ler() {
  let p = {};
  try { p = JSON.parse(fs.readFileSync(ARQ, 'utf8')); } catch { /* primeira vez */ }
  // Vir à tela avisar é uma das notificações da engrenagem (notificacoes.ajudante).
  return { visual: p.visual || { cor: 'padrao', itens: {} }, avisarFora: (config.ler().notificacoes || {}).ajudante !== false };
}
function gravar(mudanca) {
  if ('avisarFora' in mudanca) {
    config.gravar({ notificacoes: { ...(config.ler().notificacoes || {}), ajudante: mudanca.avisarFora !== false } });
    delete mudanca.avisarFora; // eslint-disable-line no-param-reassign
  }
  const { avisarFora, ...p } = { ...ler(), ...mudanca }; // eslint-disable-line no-unused-vars
  fs.mkdirSync(path.dirname(ARQ), { recursive: true });
  fs.writeFileSync(`${ARQ}.tmp`, JSON.stringify(p, null, 2) + '\n');
  fs.renameSync(`${ARQ}.tmp`, ARQ);
  return p;
}
function gravarVisual(v) {
  const p = gravar({ visual: v });
  mandar({ t: 'visual', ...aparencia() });
  ctx.enviarTela('pet:visual', p.visual);
  return p.visual;
}
const aparencia = () => { const c = config.ler(); return { visual: ler().visual, destaque: c.destaque || null, tema: c.tema || 'dark', idioma: c.idioma || 'pt-BR' }; };

// --- processo da janelinha ---------------------------------------------------
let espia = null; // só nos testes de unidade (não há janelinha): vê o que iria para ela
function mandar(m) { if (espia) espia(m); if (proc && proc.stdin.writable) proc.stdin.write(JSON.stringify(m) + '\n'); }
function iniciar() {
  if (proc || TESTE) return;
  const args = [path.join(__dirname, 'pet', 'main.js'), '--ozone-platform=x11', '--enable-transparent-visuals'];
  proc = spawn(process.execPath, args, { stdio: ['pipe', 'pipe', 'inherit'], env: { ...process.env, ELECTRON_OZONE_PLATFORM_HINT: 'x11' } });
  proc.on('exit', () => { proc = null; mudarLugar(false); });
  proc.on('error', () => { proc = null; });
  proc.stdin.on('error', () => {}); // a janelinha morreu: o 'exit' acima limpa; sem isto o EPIPE vira erro do app
  readline.createInterface({ input: proc.stdout }).on('line', (l) => { let m; try { m = JSON.parse(l); } catch { return; } receber(m); });
  mandar({ t: 'visual', ...aparencia() });
}
function mudarLugar(naArea) {
  if (fora && !naArea) pararVigiaAVista(); // ele estava lá fora e foi embora
  fora = naArea;
  ctx.enviarTela('pet:fora', fora);
}

async function receber(m) {
  if (m.t === 'visivel') mudarLugar(!!m.visivel);
  else if (m.t === 'perguntar') perguntar(m.texto, m.imagem);
  else if (m.t === 'capturar') {
    const r = await capturar();
    mandar({ t: 'imagem', ...r });
  } else if (m.t === 'abrirApp') {
    trazerApp();
    if (m.conversa) ctx.enviarTela('conversa:focar', m.conversa);
  // Voltar para o app: ele só reaparece aqui dentro quando a janelinha avisar
  // que terminou de sair ("visivel: false"); antes, os dois apareciam juntos.
  } else if (m.t === 'voltar') { /* a janelinha já está saindo */ }
  else if (m.t === 'responder') responder(m);
  else if (m.t === 'reuniao') {
    // Modo reunião pedido pelo bichinho (começar, print, marcar, terminar, abrir a nota).
    let r;
    try { r = { ok: true, ...((await ctx.reuniao(m.acao, m)) || {}) }; } catch (e) { r = { erro: e.message }; }
    mandar({ t: 'reuniaoResposta', id: m.id, acao: m.acao, ...r });
  }
}
// Estado do modo reunião: o bichinho mostra o "gravando" enquanto grava. Começou a gravar:
// ele aparece, para o sinal ficar à vista (regra: gravar reunião é sempre visível).
let gravandoAntes = false;
function reuniao(e) {
  if (e && e.gravando && !gravandoAntes) iniciar();
  gravandoAntes = !!(e && e.gravando);
  mandar({ t: 'reuniao', estado: e });
}

// Pede para trazer o app. No Wayland um programa não pode roubar o foco: o
// GNOME pode só avisar que o app quer atenção. Esconder e mostrar a janela
// (tentado antes) puxava o app para a área de trabalho atual, fora do lugar —
// não fazer. Por isso a pergunta vem respondível no próprio ajudante.
function trazerApp() {
  const j = ctx.janela();
  if (!j) return;
  if (j.isMinimized()) j.restore();
  j.focus();
}

// Resposta dada no ajudante: vai para a conversa (ou para o agente) do mesmo
// jeito que a resposta dada no app.
function responder(m) {
  const ok = resolver(m);
  if (ok) mostrando = null;
  mandar({ t: 'respondido', ok, erro: ok ? null : 'Essa já tinha sido respondida (ou não deu para responder daqui).' });
  return ok;
}
// O mesmo caminho, sem falar com a janelinha: a resposta veio do celular. Se o
// bichinho mostrava essa pendência, ele a tira de cena quando a lista mudar.
function resolver(m) {
  const p = atuais.get(m.id);
  let ok = false;
  if (p && p.item && p.item.tipo === 'acao') { acoes.delete(m.id); ok = true; } // "Feito"
  else if (p && p.item) {
    try {
      if (p.item.tipo === 'aprovacao') ok = !!ctx.decidir && ctx.decidir(p.item.recado, !!m.permitir, m.nota || '', typeof m.texto === 'string' ? m.texto : null) !== false;
      else if (p.item.tipo === 'agente') ok = ctx.responderAgente(p.item.emp, p.item.proj, p.item.id, m.permitir ? 'permitir' : 'negar');
      else if (p.item.tipo === 'pergunta') ok = ctx.conversa.responder(p.conversa, p.item.reqId, { permitir: true, respostas: m.respostas || {} });
      else ok = ctx.conversa.responder(p.conversa, p.item.reqId, { permitir: !!m.permitir });
    } catch { ok = false; }
  }
  if (ok) atuais.delete(m.id);
  return ok;
}

// --- perguntar ao ajudante ---------------------------------------------------
function perguntar(texto, imagem) {
  const c = ctx.conversa;
  c.garantir(CONVERSA, 'Ajudante');
  const imagens = [];
  if (imagem) {
    try { imagens.push({ tipo: 'image/png', dados: fs.readFileSync(imagem).toString('base64') }); } catch { /* a imagem sumiu */ }
  }
  const t = String(texto || '').trim() || (imagens.length ? 'O que você vê aqui? Me ajude com isto.' : '');
  if (!t && !imagens.length) return;
  mandar({ t: 'pensando' });
  c.mandar(CONVERSA, t, imagens);
}
// O main.js passa aqui cada aviso das conversas: a resposta do ajudante
// vai para o balão do bichinho (e não vira notificação do sistema).
// Resposta do orquestrador que pede uma ação ao usuário (rodar um comando no
// computador dele): não é pergunta nem permissão, então nada avisava. Vira
// uma pendência "acao" com os comandos, até ele dizer que fez.
const PEDE_ACAO = /\b(rode|rodar|rode de novo|execute|executar|cole|colar|no seu (computador|terminal)|me mande|me envie|me manda)\b/i;
function pedeAcao(texto) {
  const t = String(texto || '');
  // Só bloco de comando: texto para copiar (```text, ou uma mensagem sem rótulo)
  // não é pedido para rodar nada (pedido de 2026-12-14; blocos.js).
  const comandos = [...t.matchAll(/```([^\n]*)\n([\s\S]*?)```/g)]
    .filter((m) => blocos.ehComando(m[1], m[2])).map((m) => m[2].trim()).filter(Boolean);
  if (!comandos.length || !PEDE_ACAO.test(t.replace(/```[\s\S]*?```/g, ''))) return null;
  const resumo = t.replace(/```[\s\S]*?```/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 400);
  return { comandos, resumo };
}
const acoes = new Map(); // id → pendência "acao" (dura até "Feito")
function aviso(a) {
  if (a.tipo === 'resposta' && a.orquestrador) {
    const p = pedeAcao(a.texto);
    if (p) {
      const id = `acao:${Date.now().toString(36)}`;
      acoes.set(id, { id, conversa: a.id, texto: 'O orquestrador pediu para você rodar um comando', item: { tipo: 'acao', quem: 'O orquestrador', resumo: p.resumo, comandos: p.comandos } });
      pendencias([...atuais.values()].filter((x) => !x.id.startsWith('acao:')));
    }
    return false; // a notificação do sistema segue a chave dela
  }
  if (a.id !== CONVERSA) return false;
  if (a.tipo === 'resposta') mandar({ t: 'resposta', texto: a.texto });
  else if (a.tipo === 'pedido') mandar({ t: 'resposta', texto: `Preciso da sua permissão para continuar: ${a.texto || ''}`.trim(), abrir: true });
  return true;
}

// Recorte de um pedaço da tela: pelo comando da configuração "capturaTela"
// (["/caminho/do/programa", "arg"…]; ele deixa o usuário escolher a área e
// imprime o caminho da imagem salva na última linha), senão pelo
// gnome-screenshot.
function comandoCaptura() {
  let c;
  try { c = require('./config').ler().capturaTela; } catch { return null; }
  if (!Array.isArray(c) || !c.length || typeof c[0] !== 'string') return null;
  const bin = c[0].replace(/^~(?=$|\/)/, os.homedir());
  return fs.existsSync(bin) ? { bin, args: c.slice(1).map(String) } : null;
}
function capturar() {
  return new Promise((ok) => {
    const falhou = 'Não consegui recortar a tela (cancelado, ou sem ferramenta de captura instalada).';
    const cmd = comandoCaptura();
    if (cmd) {
      execFile(cmd.bin, cmd.args, { timeout: 120000 }, (erro, saida) => {
        const caminho = String(saida || '').trim().split('\n').pop();
        ok(erro || !caminho || !fs.existsSync(caminho) ? { erro: falhou } : { caminho });
      });
      return;
    }
    const destino = path.join(os.homedir(), '.cache', 'orq-app', 'recortes', `recorte-${Date.now()}.png`);
    fs.mkdirSync(path.dirname(destino), { recursive: true });
    execFile('gnome-screenshot', ['-a', '-f', destino], { timeout: 120000 }, (erro) => ok(erro || !fs.existsSync(destino) ? { erro: falhou } : { caminho: destino }));
  });
}

// --- chamar e pendências -----------------------------------------------------
function chamar({ capturar: comPrint = false } = {}) {
  iniciar();
  mandar({ t: 'chamar', capturar: comPrint });
}
function passear() { iniciar(); mandar({ t: 'passear' }); }
function recolher() { mandar({ t: 'sumir' }); }

// lista: [{ id, texto }]. Pendência nova, com o app fora de foco: ele vem
// avisar. As que sumiram saem da memória (se voltarem, avisa de novo).
// Antes de sair avisando, espera e confere de novo: a pendência ainda existe
// e o app ainda está fora de foco (não ir à toa se já foi respondida ou se o
// usuário já está no app). Se for resolvida com ele na tela, ele vai embora.
const ESPERA_AVISO = TESTE ? 50 : 6000;
let atuais = new Map();
let mostrando = null;
let naEspera = null; // a pendência que abre quando a pessoa clica no bichinho
// Reconferir enquanto o app está à vista; sem como saber, esperar mais antes de sair.
const RECONFERE = TESTE ? 60 : 30000;
const ESPERA_RESERVA = TESTE ? 120 : 2 * 60 * 1000;
// O usuário está com o app na tela? true / false, ou null quando não dá para
// saber (app fora de foco e o ambiente não conta o que está à vista: janelas.js).
// Vale o que o usuário enxerga, não onde está o teclado: com o app à vista (na
// área de trabalho atual, com a maior parte descoberta) o aviso fica dentro do
// app, mesmo que ele esteja digitando em outra janela ou em outro monitor.
async function appNaTela() {
  const j = ctx.janela();
  if (!j || j.isMinimized() || (j.isVisible && !j.isVisible())) return false;
  if (j.isFocused()) return true;
  let e = null;
  try { e = ctx.presenca ? await ctx.presenca() : null; } catch { e = null; }
  if (e) return !!e.visivel;
  return null;
}
// Pergunta ou permissão de uma conversa do app, como o bichinho traz.
// c: o resumo da conversa (conversa.lista()); p: o pedido pendente.
// Pergunta com resposta secreta (isSecret, do Codex) não vem para o bichinho:
// ele só avisa, e a resposta é digitada no app, no campo de senha do cartão.
function pendenciaDeConversa(c, p) {
  const quem = c.orquestrador ? 'O orquestrador' : c.titulo;
  const base = { id: `conversa:${c.id}:${p.id}`, conversa: c.id };
  // Pedido de dado de um servidor MCP: pode ter campo de segredo e um formulário inteiro.
  if (p.tipo === 'elicitacao') {
    return { ...base, texto: c.orquestrador ? 'Um servidor que o orquestrador usa pede um dado: responda no app' : `Um servidor que "${c.titulo}" usa pede um dado: responda no app`, item: null };
  }
  // O Codex pede acesso a mais (pastas, rede): a lista do que ele quer só aparece inteira no
  // cartão do app. Daqui não se libera o que não foi mostrado.
  if (p.tipo === 'codex-acesso') {
    return { ...base, texto: c.orquestrador ? 'O orquestrador pede acesso a mais (pastas ou rede): responda no app' : `"${c.titulo}" pede acesso a mais (pastas ou rede): responda no app`, item: null };
  }
  if ((p.entrada?.questions || []).some((q) => q && q.isSecret)) {
    return { ...base, texto: c.orquestrador ? 'O orquestrador tem uma pergunta com resposta secreta: responda no app' : `"${c.titulo}" tem uma pergunta com resposta secreta: responda no app`, item: null };
  }
  return {
    ...base,
    texto: c.orquestrador ? 'O orquestrador tem uma pergunta para você' : `"${c.titulo}" tem uma pergunta para você`,
    // A pergunta inteira (com as opções) ou o pedido de permissão: o
    // ajudante mostra e o usuário responde ali mesmo.
    item: { tipo: p.entrada?.questions ? 'pergunta' : 'permissao', quem, reqId: p.id, perguntas: p.entrada?.questions || null, ferramenta: p.ferramenta, comando: p.entrada?.command || p.entrada?.file_path || null, descricao: p.entrada?.description || null },
  };
}

function pendencias(lista) {
  lista = [...lista.filter((p) => !p.id.startsWith('acao:')), ...acoes.values()];
  atuais = new Map(lista.map((p) => [p.id, p]));
  for (const v of [...vistas]) if (!atuais.has(v)) vistas.delete(v);
  const novas = lista.filter((p) => !vistas.has(p.id));
  for (const p of novas) vistas.add(p.id);
  if (mostrando && ![...mostrando].some((id) => atuais.has(id))) { mostrando = null; pararVigiaAVista(); mandar({ t: 'resolvida' }); }
  // Eram várias e a que ele abriria já foi resolvida: com ele ainda lá fora, passa a esperar com a
  // próxima (o clique não pode abrir uma pergunta que já não existe).
  else if (mostrando && fora && naEspera && !atuais.has(naEspera)) { naEspera = null; confirmarAviso([...mostrando]).catch(() => {}); }
  if (novas.length && ler().avisarFora) {
    const ids = novas.map((p) => p.id);
    const t = setTimeout(() => confirmarAviso(ids), ESPERA_AVISO);
    if (t.unref) t.unref();
  }
  return novas;
}
async function confirmarAviso(ids, { reserva = false } = {}) {
  let ainda = ids.filter((id) => atuais.has(id)).map((id) => atuais.get(id));
  if (!ainda.length) return null;
  const naTela = await appNaTela();
  if (naTela === true) { reconferir(ids, {}, RECONFERE); return null; }
  if (naTela === null && !reserva) { reconferir(ids, { reserva: true }, ESPERA_RESERVA); return null; }
  ainda = ids.filter((id) => atuais.has(id)).map((id) => atuais.get(id));
  if (!ainda.length) return null;
  iniciar();
  mostrando = new Set(ainda.map((p) => p.id));
  naEspera = ainda[0].id;
  vigiarAVista();
  const texto = ainda.length === 1 ? ainda[0].texto : `${ainda.length} coisas esperando por você`;
  const msg = { t: 'pendencia', texto, total: atuais.size, conversa: ainda[0].conversa || null, id: ainda[0].id, item: ainda[0].item || null };
  mandar(msg);
  return msg;
}

// O bichinho está lá fora com um aviso e o usuário foi direto ao app em vez de
// responder nele: o aviso sai de cena (a pergunta está no app, na frente do
// usuário). A janelinha só obedece se ele ainda não começou a responder ali.
// Repete porque o bichinho pode ainda estar chegando quando o app ganha o foco.
const REPETE_NO_APP = TESTE ? [] : [1500, 3500];
function appEmFoco() {
  if (!mostrando) return null;
  const msg = { t: 'noApp' };
  mandar(msg);
  for (const ms of REPETE_NO_APP) {
    const t = setTimeout(() => { const j = ctx.janela(); if (mostrando && fora && j && j.isFocused()) mandar(msg); }, ms);
    if (t.unref) t.unref();
  }
  return msg;
}

// Com o aviso lá fora, o app pode passar a ficar à vista sem ganhar o teclado
// (o usuário trocou de área de trabalho, tirou a janela de cima): a cada poucos
// segundos, só enquanto o bichinho está lá fora com um aviso, confere; à vista,
// o aviso sai de cena (a janelinha fica se ele já começou a responder ali).
const VIGIA_A_VISTA = TESTE ? 0 : 3000; // nos testes de unidade, conferirAVista é chamada à mão
let relogioAVista = null;
async function conferirAVista() {
  if (!mostrando) return null;
  if ((await appNaTela()) !== true || !mostrando) return null;
  const msg = { t: 'noApp' };
  mandar(msg);
  return msg;
}
function pararVigiaAVista() { if (relogioAVista) { clearInterval(relogioAVista); relogioAVista = null; } }
function vigiarAVista() {
  if (!VIGIA_A_VISTA || relogioAVista) return;
  relogioAVista = setInterval(() => {
    if (!mostrando || !proc) { pararVigiaAVista(); return; }
    conferirAVista().catch(() => {});
  }, VIGIA_A_VISTA);
  if (relogioAVista.unref) relogioAVista.unref();
}

function reconferir(ids, opc, ms) {
  const t = setTimeout(() => { confirmarAviso(ids, opc).catch(() => {}); }, ms);
  if (t.unref) t.unref();
}

// --- atalho do sistema ---------------------------------------------------------
// orq-pet (e o atalho do GNOME, que roda o orq-pet) fala com o app por este
// soquete, que só o usuário alcança.
function ligarSoquete() {
  if (TESTE) return;
  fs.mkdirSync(path.dirname(SOQUETE), { recursive: true, mode: 0o700 });
  try { fs.unlinkSync(SOQUETE); } catch { /* não havia */ }
  servidor = net.createServer((s) => {
    let d = '';
    s.on('data', (x) => { d += x; if (d.length > 200) s.destroy(); });
    s.on('end', () => {
      const cmd = d.trim();
      if (cmd === 'chamar') chamar();
      else if (cmd === 'print') chamar({ capturar: true });
      else if (cmd === 'passear') passear();
      else if (cmd === 'voltar') recolher();
      s.end('ok\n');
    });
  });
  servidor.listen(SOQUETE, () => { try { fs.chmodSync(SOQUETE, 0o600); } catch { /* sem chmod */ } });
  servidor.on('error', () => {});
}

const gs = (args) => new Promise((ok) => execFile('gsettings', args, (e, s) => ok(e ? null : String(s).trim())));
// Cria o atalho Ctrl+Alt+Espaço no GNOME (acrescenta à lista; não mexe nos
// atalhos que já existem). Recusa se a combinação já estiver em uso.
async function instalarAtalho() {
  const base = 'org.gnome.settings-daemon.plugins.media-keys';
  const atual = await gs(['get', base, 'custom-keybindings']);
  if (atual === null) return { ok: false, erro: 'Não achei o gsettings (o atalho do sistema só funciona no GNOME).' };
  const lista = (atual.match(/'[^']*'/g) || []).map((x) => x.slice(1, -1));
  const tudo = await gs(['list-recursively']) || '';
  const outros = await Promise.all(lista.filter((p) => p !== CHAVE_GNOME).map((p) => gs(['get', `${base}.custom-keybinding:${p}`, 'binding'])));
  if (tudo.includes(`'${ATALHO}'`) || outros.some((b) => b === `'${ATALHO}'`)) return { ok: false, erro: 'Ctrl+Alt+Espaço já está em uso por outro atalho do sistema.' };
  const alvo = `${base}.custom-keybinding:${CHAVE_GNOME}`;
  await gs(['set', alvo, 'name', 'Chamar o ajudante (App de Orquestração)']);
  await gs(['set', alvo, 'command', `${ctx.bin} chamar`]);
  await gs(['set', alvo, 'binding', ATALHO]);
  if (!lista.includes(CHAVE_GNOME)) await gs(['set', base, 'custom-keybindings', `[${[...lista, CHAVE_GNOME].map((p) => `'${p}'`).join(', ')}]`]);
  return { ok: true, atalho: 'Ctrl+Alt+Espaço' };
}
async function atalhoInstalado() {
  const atual = await gs(['get', 'org.gnome.settings-daemon.plugins.media-keys', 'custom-keybindings']);
  return !!atual && atual.includes(CHAVE_GNOME);
}

function ligar(c) {
  ctx = { ...ctx, ...c };
  ligarSoquete();
}
function desligar() {
  if (proc) { try { proc.kill(); } catch { /* já saiu */ } proc = null; }
  if (servidor) { try { servidor.close(); fs.unlinkSync(SOQUETE); } catch { /* já fechado */ } }
}

function atualizarAparencia() { mandar({ t: 'visual', ...aparencia() }); }

// O usuário escreveu ao orquestrador: o pedido de ação já foi visto.
function limparAcoes(conversa) { for (const [id, p] of acoes) if (p.conversa === conversa) acoes.delete(id); }

module.exports = { _teste: { espiar: (f) => { espia = f; }, receber }, resolver, atuaisLista: () => [...atuais.values()], reuniao, _comandoCaptura: comandoCaptura, acoesAbertas: () => [...acoes.keys()], limparAcoes, pedeAcao, atualizarAparencia, ligar, desligar, ler, gravar, gravarVisual, chamar, passear, recolher, pendencias, pendenciaDeConversa, confirmarAviso, appEmFoco, conferirAVista, responder, aviso, instalarAtalho, atalhoInstalado, estaFora: () => fora, CONVERSA, SOQUETE };
