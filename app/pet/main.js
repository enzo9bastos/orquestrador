// Ajudante: a janelinha do bichinho fora do app. É um processo próprio, em
// modo X11 (no Wayland um app não escolhe onde fica a própria janela), aberto
// pelo App de Orquestração (ajudante.js). Conversa com ele por linhas de JSON:
// recebe na entrada (stdin), responde na saída (stdout).
//
// Ele anda pelo "chão" da tela (o pé da área útil do monitor), entra pela
// borda quando alguém chama ou quando há pendência e sai pela borda quando vai
// embora. A janela é do tamanho dele (cresce só com a conversa aberta), para
// não tapar o que está atrás.
const { app, BrowserWindow, screen, ipcMain, clipboard } = require('electron');
const path = require('path');
const os = require('os');
const readline = require('readline');
const { spawn, execFileSync } = require('child_process');

app.commandLine.appendSwitch('enable-transparent-visuals');
app.commandLine.appendSwitch('ozone-platform', 'x11');
app.disableHardwareAcceleration(); // transparência confiável no X11 e mais leve
app.setName('orq-ajudante');
app.setPath('userData', path.join(os.homedir(), '.cache', 'orq-app', 'ajudante-perfil'));

const TESTE = process.env.ORQ_PET_TESTE === '1';
const PEQUENA = { w: 280, h: 200 };
const GRANDE = { w: 420, h: 480 };
const QUADRO = 16; // ms entre um passo e outro da janela (~60 por segundo)
let win = null;
let tam = PEQUENA;
let pos = { x: 0, y: 0 };
let timer = null;
let modo = 'escondido'; // escondido | entrando | parado | saindo
let passeando = false;
// Jeito de cada espécie (vem com a roupa). jeito: anda, voa ou pula. chega: o
// floreio ao chegar. noAr: quantos px acima do chão quem voa fica esperando.
// vel: px/s andando. pulo/passo: altura e velocidade dos pulos. desliza: chega
// e vai embora de barriga (pinguim). brota: nasce do chão e afunda nele.
const ESPECIES = {
  bicho: { jeito: 'anda', chega: 'oi' },
  gatinho: { jeito: 'anda', chega: 'espreguica', vel: 470 },
  pinguim: { jeito: 'anda', chega: 'levanta', desliza: true },
  passarinho: { jeito: 'voa', chega: 'looping', noAr: 130 },
  sapinho: { jeito: 'pula', chega: 'quica', pulo: 150, passo: 300 },
  cogumelo: { jeito: 'anda', chega: 'brota', brota: true },
  fantasma: { jeito: 'voa', chega: 'pirueta', noAr: 150 },
  nuvem: { jeito: 'voa', chega: 'rolinho', noAr: 175 },
  gosma: { jeito: 'pula', chega: 'quica', pulo: 110, passo: 250 },
};
let especie = 'bicho';
let jeito = 'anda';
const esp = () => ESPECIES[especie];
let ultimoFloreio = null;
const floreio = (tipo) => { ultimoFloreio = tipo; paraTela({ t: 'floreio', tipo }); };
let conversaAberta = false;
let fila = []; // mensagens que chegaram antes da tela ficar pronta
let pronto = false;

// O app fechou antes (ou no meio) de uma escrita: o canal quebra (EPIPE). Sai
// quieto em vez de mostrar a caixa de erro do Electron na tela do usuário.
process.stdout.on('error', () => app.quit());
const paraApp = (m) => {
  if (!process.stdout.writable) return;
  try { process.stdout.write(JSON.stringify(m) + '\n'); } catch { app.quit(); }
};
const paraTela = (m) => { if (pronto && win) win.webContents.send('ajudante', m); else fila.push(m); };

// O desenho do bichinho dentro da janelinha: a caixa dele fica a 18 px da direita e a 2 px de baixo
// (janela.css), com 96×75, e o corpo ocupa só uma parte dela (a tela manda as folgas a cada roupa).
const CAIXA = { dir: 18, baixo: 2, w: 96, h: 75 };
let corpo = { esq: 16, dir: 21, topo: 37 };
// O monitor onde ele está é o do desenho (não o do meio da janelinha, que é bem maior que ele).
function area() {
  const d = win && modo !== 'escondido'
    ? screen.getDisplayNearestPoint({ x: Math.round(pos.x + tam.w - CAIXA.dir - CAIXA.w / 2), y: Math.round(pos.y + tam.h - CAIXA.baixo - CAIXA.h / 2) })
    : screen.getPrimaryDisplay();
  return d.workArea;
}
// As bordas da tela valem para o DESENHO, não para a janelinha: até onde o canto da janela pode ir
// para o desenho encostar na borda da esquerda, da direita e de cima. (O chão já era o do desenho.)
const limites = (a = area()) => ({
  x0: a.x - (tam.w - CAIXA.dir - CAIXA.w + corpo.esq),
  x1: a.x + a.width - tam.w + CAIXA.dir + corpo.dir,
  y0: a.y - (tam.h - CAIXA.baixo - CAIXA.h + corpo.topo),
});
const chao = (a = area()) => a.y + a.height - tam.h;
// Onde ele espera: no chão, ou no ar (quem voa).
const parada = (a = area()) => (jeito === 'voa' ? Math.max(a.y, chao(a) - esp().noAr) : chao(a));
// A janela nunca sai da tela (o gerenciador de janelas não deixa): perto da esquerda, da direita e
// do topo ela para na borda e é o desenho que anda dentro dela (janela.js recebe quanto). Arrastado
// além da borda, pos continua contando e o desenho espera encostado até o ponteiro voltar.
let dentro = { x: 0, y: 0 };
let extremos = null;
function mover() {
  if (!win) return;
  const a = area(), l = limites(a);
  const vx = Math.min(Math.max(pos.x, l.x0), l.x1), vy = Math.max(pos.y, l.y0);
  const x = Math.min(Math.max(vx, a.x), Math.max(a.x, a.x + a.width - tam.w)), y = Math.max(vy, a.y);
  const d = { x: Math.round(vx - x), y: Math.round(vy - y) };
  if (d.x !== dentro.x || d.y !== dentro.y) { dentro = d; paraTela({ t: 'dentro', x: d.x, y: d.y }); }
  if (TESTE && extremos) { // até onde o desenho chegou (os testes de arremesso conferem as bordas)
    const ex = Math.round(x) + tam.w - CAIXA.dir - CAIXA.w + d.x, ey = Math.round(y) + tam.h - CAIXA.baixo - CAIXA.h + d.y;
    extremos.esq = Math.min(extremos.esq, ex + corpo.esq); extremos.dir = Math.max(extremos.dir, ex + CAIXA.w - corpo.dir); extremos.topo = Math.min(extremos.topo, ey + corpo.topo);
    extremos.janelaEsq = Math.min(extremos.janelaEsq, Math.round(x)); extremos.janelaTopo = Math.min(extremos.janelaTopo, Math.round(y)); extremos.janelaDir = Math.max(extremos.janelaDir, Math.round(x) + tam.w);
  }
  win.setBounds({ x: Math.round(x), y: Math.round(y), width: tam.w, height: tam.h });
}
// Parou com o desenho deslocado (perto de uma borda): dá uns passos para dentro, para os balões,
// o menu e o sinal de gravando voltarem a caber em volta dele.
function ajeitar() {
  const a = area();
  const x = Math.min(Math.max(pos.x, a.x), Math.max(a.x, a.x + a.width - tam.w)), y = Math.max(pos.y, a.y);
  // Menos de 1 px para dentro: acerta no lugar, sem andar. (Antes ficava como estava, e o
  // arredondamento deixava o desenho 1 px deslocado dentro da janela.)
  if (Math.abs(x - pos.x) < 1 && Math.abs(y - pos.y) < 1) { if (x !== pos.x || y !== pos.y) { pos.x = x; pos.y = y; mover(); } return; }
  if (jeito === 'voa') irPara(x, y, 0, null, { facil: 'suave', dur: 450 });
  else andar(x, esp().vel || 340);
}

// Anda até x (canto esquerdo da janela). vel em px/s.
function andar(x, vel, depois) {
  clearInterval(timer);
  paraTela({ t: 'andando', ligado: true, lado: x < pos.x ? 'esq' : 'dir' });
  let ultimo = Date.now();
  timer = setInterval(() => {
    const agora = Date.now();
    const passo = vel * (agora - ultimo) / 1000; ultimo = agora;
    const dx = x - pos.x;
    if (Math.abs(dx) <= passo) {
      pos.x = x; mover();
      clearInterval(timer); timer = null;
      paraTela({ t: 'andando', ligado: false });
      if (depois) depois();
      return;
    }
    pos.x += Math.sign(dx) * passo;
    mover();
  }, QUADRO);
}

// Arremesso (como o bichinho de dentro do app): solto com velocidade, ele voa pela tela, quica nas
// bordas do monitor onde está e cai até o chão; quem voa não tem gravidade e vai freando no ar até
// parar onde ficou. Só a tela conta: as janelas dos outros programas não são obstáculo.
const GRAVIDADE = 2400; // px/s²
const QUIQUE = 0.42; // quanto da velocidade sobra ao bater
const VMAX = 3000;
function arremessar(vx, vy) {
  clearInterval(timer); timer = null;
  vx = Math.max(-VMAX, Math.min(VMAX, vx));
  vy = Math.max(-VMAX, Math.min(VMAX, vy));
  const voa = jeito === 'voa';
  let ultimo = Date.now();
  let quieto = 0;
  timer = setInterval(() => {
    const agora = Date.now();
    const dt = Math.min(0.05, (agora - ultimo) / 1000); ultimo = agora;
    const a = area();
    const { x0, x1, y0 } = limites(a), chaoY = chao(a);
    if (voa) { vx *= Math.pow(0.12, dt); vy *= Math.pow(0.12, dt); } else vy += GRAVIDADE * dt;
    pos.x += vx * dt; pos.y += vy * dt;
    if (pos.x < x0) { pos.x = x0; vx = -vx * QUIQUE; }
    if (pos.x > x1) { pos.x = x1; vx = -vx * QUIQUE; }
    if (pos.y < y0) { pos.y = y0; vy = -vy * QUIQUE; }
    if (pos.y >= chaoY) {
      pos.y = chaoY;
      if (Math.abs(vy) > 260) { vy = -vy * QUIQUE; vx *= 0.7; } else { vy = 0; vx *= Math.pow(0.02, dt); }
    }
    if (Math.abs(vx) > 30) paraTela({ t: 'andando', ligado: false, lado: vx < 0 ? 'esq' : 'dir' });
    mover();
    const parado = Math.hypot(vx, vy) < 25 && (voa || pos.y >= chaoY);
    quieto = parado ? quieto + 1 : 0;
    if (quieto >= 3) { clearInterval(timer); timer = null; paraTela({ t: 'pousou' }); ajeitar(); const f = aoChegar; aoChegar = null; if (f) f(); }
  }, QUADRO);
}

// Chegada de cada espécie, sem passar pelo monitor vizinho: a janela começa
// encostada na borda, por dentro, e o bichinho sai de trás dela.
//  - quem anda sai andando (o gatinho, trotando; o pinguim, de barriga);
//  - quem voa entra pelo alto, mergulha, sobe freando até o ponto de espera
//    no ar e dá o seu floreio (pirueta, rolinho, looping) — e fica voando ali;
//  - quem pula chega em pulos e quica ao pousar;
//  - o cogumelo não vem de lugar nenhum: brota do chão onde vai ficar.
// Agarrado no meio da chegada ou da saída: a caminhada para e quem esperava o fim dela nunca era
// avisado. Ele ficava "chegando" para sempre (o pinguim, deitado de barriga, sem passear mais) ou
// "saindo" para sempre. Agora, agarrado, a chegada acaba ali (o que ele ia fazer ao chegar fica
// para quando pousar) e a saída é cancelada: ele fica.
let aoChegar = null;
function agarrado() {
  if (modo !== 'entrando' && modo !== 'saindo') return;
  if (modo === 'saindo') { saida++; aoChegar = null; }
  modo = 'parado';
  paraTela({ t: 'deslizar', ligado: false });
  paraTela({ t: 'andando', ligado: false });
}
function entrada(a, lado, destinoX, depois) {
  clearInterval(timer); timer = null;
  const e = esp();
  const borda = lado === 'dir' ? a.x + a.width - tam.w : a.x;
  const alvo = Math.min(Math.max(destinoX, a.x), a.x + a.width - tam.w);
  modo = 'entrando';
  aoChegar = depois || null;
  const chegou = () => { modo = 'parado'; aoChegar = null; floreio(e.chega); if (depois) depois(); };
  if (e.brota) {
    pos = { x: alvo, y: chao(a) };
    mover();
    paraTela({ t: 'entrar', lado, estilo: 'brota' });
    floreio('brota');
    const minha = saida;
    setTimeout(() => { if (minha === saida && modo === 'entrando') { modo = 'parado'; aoChegar = null; if (depois) depois(); } }, 950);
    return;
  }
  if (jeito === 'voa') {
    const fim = parada(a);
    pos = { x: borda, y: Math.max(a.y, fim - 220) };
    mover();
    paraTela({ t: 'entrar', lado });
    const fundo = especie === 'passarinho' ? 150 : especie === 'nuvem' ? 80 : 100;
    irPara(alvo, fim, 0, chegou, { facil: 'chega', dur: especie === 'nuvem' ? 1250 : 950, curva: { x: (borda + alvo) / 2, y: Math.min(chao(a), fim + fundo) } });
    return;
  }
  pos = { x: borda, y: chao(a) };
  mover();
  paraTela({ t: 'entrar', lado });
  if (jeito === 'pula') irPara(alvo, chao(a), e.passo, chegou, { pulos: true, altura: e.pulo, larguraPulo: 150 });
  else if (e.desliza) {
    paraTela({ t: 'deslizar', ligado: true });
    irPara(alvo, chao(a), 0, () => { paraTela({ t: 'deslizar', ligado: false }); chegou(); }, { facil: 'chega', dur: 1300 });
  } else andar(alvo, e.vel || 340, chegou);
}
// Saída de cada espécie até a borda direita, e depois some atrás dela: quem
// voa sobe acelerando (o fantasma desvanece, a nuvem se desfaz), quem pula vai
// pulando, o pinguim escorrega de barriga e o cogumelo afunda no chão.
function partida(a, depois) {
  const e = esp();
  const borda = a.x + a.width - tam.w;
  if (e.brota) { floreio('afunda'); setTimeout(depois, 850); return; }
  if (jeito === 'voa') {
    if (especie === 'fantasma') floreio('desvanece');
    else if (especie === 'nuvem') floreio('dissolve');
    irPara(borda, a.y + 10, 0, depois, { facil: 'sai', dur: especie === 'nuvem' ? 1400 : 900, curva: { x: pos.x + (borda - pos.x) * 0.25, y: pos.y + 30 } });
  } else if (jeito === 'pula') irPara(borda, chao(a), e.passo, depois, { pulos: true, altura: e.pulo, larguraPulo: 150 });
  else if (e.desliza) { paraTela({ t: 'deslizar', ligado: true }); irPara(borda, chao(a), 0, depois, { facil: 'sai', dur: 1000 }); }
  else andar(borda, (e.vel || 340) + 40, depois);
}

// Cada saída tem um número: chegar de novo cancela a saída em andamento (os
// passos dela, que vêm depois, veem que perderam a vez).
let saida = 0;
// Curvas de velocidade: chega (rápido e freando), sai (devagar e acelerando),
// suave (acelera e freia).
const FACIL = {
  linear: (t) => t,
  chega: (t) => 1 - (1 - t) ** 3,
  sai: (t) => t ** 3,
  suave: (t) => 0.5 - Math.cos(Math.PI * t) / 2,
};
// Voa até (x, y), a vel px/s ou em dur ms. opc: true ou { pulos } vai em arcos
// de ~larguraPulo px (altura: quanto sobe cada pulo; a tela recebe a duração
// de cada pulo para amassar e esticar junto); { onda } ondula; { curva: {x, y} }
// faz o caminho em curva passando perto desse ponto; { facil } a curva de
// velocidade.
function irPara(x, y, vel, depois, opc = false) {
  const { pulos = false, altura = 70, onda = 0, facil = 'linear', curva = null, dur: durFixa = 0, larguraPulo = 110 } = opc === true ? { pulos: true } : (opc || {});
  clearInterval(timer);
  paraTela({ t: 'andando', ligado: true, lado: x < pos.x ? 'esq' : 'dir' });
  const ini = { x: pos.x, y: pos.y };
  const dist = Math.hypot(x - ini.x, y - ini.y);
  const dur = durFixa || Math.max(200, (dist / vel) * 1000);
  const comeco = Date.now();
  const nPulos = Math.max(1, Math.round(Math.abs(x - ini.x) / larguraPulo));
  if (pulos) paraTela({ t: 'pulos', ms: Math.round(dur / nPulos) });
  timer = setInterval(() => {
    const t = Math.min(1, (Date.now() - comeco) / dur);
    const k = pulos ? t : FACIL[facil](t);
    const u = 1 - k;
    const bx = curva ? u * u * ini.x + 2 * u * k * curva.x + k * k * x : ini.x + (x - ini.x) * k;
    const by = curva ? u * u * ini.y + 2 * u * k * curva.y + k * k * y : ini.y + (y - ini.y) * k;
    pos.x = bx;
    pos.y = by - (pulos ? Math.abs(Math.sin(Math.PI * t * nPulos)) * altura : 0)
      + (onda ? Math.sin(Math.PI * 3 * k) * onda * (1 - k) : 0);
    mover();
    if (t >= 1) {
      clearInterval(timer); timer = null;
      paraTela({ t: 'andando', ligado: false });
      if (depois) depois();
    }
  }, QUADRO);
}

function aparecer(depois) {
  if (modo === 'parado' || modo === 'entrando') { if (depois) depois(); return; }
  if (modo === 'saindo') {
    // Estava indo embora: desiste e volta andando para o meio da tela.
    saida++;
    const a = area();
    modo = 'entrando';
    paraTela({ t: 'entrar', lado: 'dir' });
    const volta = a.x + Math.round(a.width * 0.78) - tam.w;
    aoChegar = depois || null;
    const fim = () => { modo = 'parado'; aoChegar = null; if (depois) depois(); };
    const e = esp();
    if (e.brota) { floreio('brota'); setTimeout(fim, 950); }
    else if (jeito === 'voa') irPara(volta, parada(a), 0, fim, { facil: 'chega', dur: 900 });
    else if (jeito === 'pula') irPara(volta, chao(a), e.passo, fim, { pulos: true, altura: e.pulo, larguraPulo: 150 });
    else if (e.desliza) { paraTela({ t: 'deslizar', ligado: false }); andar(volta, 300, fim); }
    else andar(volta, e.vel || 340, fim);
    return;
  }
  saida++;
  const a = screen.getPrimaryDisplay().workArea;
  if (!TESTE) win.showInactive();
  win.setAlwaysOnTop(true, 'screen-saver');
  // Depois de mostrar (antes disso o X11 ignora): todas as áreas de trabalho e
  // fora da visão geral, do Alt+Tab e do dock — ele não é uma "janela aberta".
  win.setVisibleOnAllWorkspaces(true);
  win.setSkipTaskbar(true);
  paraApp({ t: 'visivel', visivel: true });
  entrada(a, 'dir', a.x + Math.round(a.width * 0.78) - tam.w, depois);
}

function sumir() {
  mudarPasseio(false);
  ficar = false;
  aviso = false;
  if (modo === 'escondido') return;
  fecharConversa();
  modo = 'saindo';
  const minha = ++saida;
  paraTela({ t: 'tchau' });
  const a = area();
  // Vai até encostar na borda (por dentro do monitor), do jeito da espécie, e
  // some atrás dela.
  setTimeout(() => minha === saida && partida(a, () => {
    if (minha !== saida) return;
    paraTela({ t: 'sair', lado: 'dir' });
    setTimeout(() => {
      if (minha !== saida) return;
      modo = 'escondido';
      win.hide();
      paraApp({ t: 'visivel', visivel: false });
    }, 480);
  }), 500);
}

// Onde o desenho está na tela agora (as bordas do corpo, com a roupa): os testes conferem por aqui.
function desenho() {
  const j = win.getBounds();
  const x = j.x + tam.w - CAIXA.dir - CAIXA.w + dentro.x, y = j.y + tam.h - CAIXA.baixo - CAIXA.h + dentro.y;
  return { esq: x + corpo.esq, dir: x + CAIXA.w - corpo.dir, topo: y + corpo.topo, baixo: y + CAIXA.h };
}
// A conversa cresce para a esquerda e para cima, com o bichinho no mesmo lugar.
function redimensionar(novo) {
  pos.x += tam.w - novo.w;
  pos.y += tam.h - novo.h;
  tam = novo;
  const a = area();
  pos.x = Math.min(Math.max(pos.x, a.x), a.x + a.width - tam.w);
  pos.y = Math.max(Math.min(pos.y, chao(a)), a.y); // voando alto, a conversa não sai pelo topo
  mover();
}
function abrirConversa() {
  if (conversaAberta) return;
  conversaAberta = true;
  clearTimeout(tMenu);
  if (timer) { clearInterval(timer); timer = null; paraTela({ t: 'andando', ligado: false }); }
  redimensionar(GRANDE);
  win.setFocusable(true);
  win.focus();
}
function fecharConversa() {
  if (!conversaAberta) return;
  conversaAberta = false;
  redimensionar(PEQUENA);
  // Quem voa continua no ar onde estava; os outros pisam no chão.
  if (jeito !== 'voa') { pos.y = chao(); mover(); }
}

// Passeio: na tela e livre (sem conversa nem menu abertos, nem aviso esperando), ele anda de um lado
// para o outro do monitor sozinho. No menu, "Ficar parado" para o passeio até ele ir embora ou a
// pessoa escolher "Passear pela tela" de novo.
let aviso = false;
let ficar = false; // a pessoa pediu "Ficar parado": nada o põe para passear de novo nesta saída
let gravando = false; // o app está gravando uma reunião: aqui fora, o bichinho é o controle dela (print, tempo, terminar)

// Sair sozinho: o aviso que o trouxe foi resolvido, dispensado ou respondido, ou a pessoa foi ao
// app. Gravando uma reunião ele NÃO sai: chegava uma pergunta no meio da reunião, a pessoa
// respondia e o bichinho ia embora, levando o botão de print e o tempo de gravação. Aí ele só
// volta para o passeio; quem manda embora é a pessoa ("Voltar para o app").
function sairSozinho() {
  aviso = false;
  if (!gravando) { sumir(); return; }
  if (modo === 'parado' && !conversaAberta && !ficar) passear();
}
let passeio = 0; // cada passeio tem um número: parar e recomeçar não deixa dois andando ao mesmo tempo
const mudarPasseio = (v) => { if (passeando !== v) { passeando = v; paraTela({ t: 'passeio', ligado: v }); } };
// Espera a caminhada acabar ou ser interrompida (arrastar, conversa, menu). Antes o passeio esperava
// só o fim dela: interrompida, ficava esperando para sempre e ele nunca mais passeava.
const semCaminhada = () => new Promise((r) => { const t = setInterval(() => { if (!timer) { clearInterval(t); r(); } }, 60); });
async function passear() {
  if (passeando || ficar) return;
  mudarPasseio(true);
  const meu = ++passeio;
  const segue = () => passeando && meu === passeio && modo !== 'escondido';
  let primeiro = true;
  while (segue()) {
    await new Promise((r) => setTimeout(r, primeiro ? 1500 + Math.random() * 2500 : 3000 + Math.random() * 5000));
    primeiro = false;
    if (!segue()) break;
    if (conversaAberta || menuAberto || aviso || timer || modo !== 'parado') continue;
    const a = area();
    const x = a.x + Math.round(Math.random() * (a.width - tam.w));
    if (jeito === 'voa') {
      // Voa pela tela toda (qualquer altura entre o topo e o chão), em curva.
      const y = a.y + 40 + Math.round(Math.random() * Math.max(0, chao(a) - a.y - 40));
      const dur = Math.max(900, Math.hypot(x - pos.x, y - pos.y) / 110 * 1000);
      const curva = { x: (x + pos.x) / 2 + (Math.random() - 0.5) * 200, y: Math.max(a.y, Math.min(chao(a), (y + pos.y) / 2 + (Math.random() - 0.5) * 200)) };
      irPara(x, y, 0, null, { facil: 'suave', dur, curva });
    } else if (jeito === 'pula') irPara(x, chao(a), esp().passo * 0.6, null, { pulos: true, altura: Math.round(esp().pulo * 0.55) });
    else andar(x, especie === 'gatinho' ? 110 : especie === 'pinguim' ? 55 : 70);
    await semCaminhada();
    if (segue() && Math.random() < 0.3) paraTela({ t: 'gesto' });
  }
  if (meu === passeio) mudarPasseio(false);
}
// Para a caminhada onde ele está. Só com ele parado na tela: a chegada e a saída não são cortadas.
function pararCaminhada() {
  if (!timer || modo !== 'parado') return;
  clearInterval(timer); timer = null;
  paraTela({ t: 'andando', ligado: false });
  if (jeito !== 'voa') { pos.y = chao(); mover(); }
}
function ficarParado() { ficar = true; passeio++; mudarPasseio(false); pararCaminhada(); }

// Menu do botão direito: tem mais itens do que cabem acima do bichinho na janelinha (os de cima
// ficavam cortados). Aberto, ele para de andar e a janela cresce para cima o tanto que o menu pede
// (como na conversa); fechado, volta ao tamanho de sempre.
let menuAberto = false;
let tMenu = null;
function abrirMenu(altura) {
  menuAberto = true;
  clearTimeout(tMenu);
  if (conversaAberta) return;
  pararCaminhada();
  const h = Math.max(PEQUENA.h, Math.min(GRANDE.h, Math.ceil(Number(altura) || 0)));
  if (h !== tam.h) redimensionar({ w: PEQUENA.w, h });
}
function fecharMenu() {
  if (!menuAberto) return;
  menuAberto = false;
  // Um instante depois: se o item escolhido abre a conversa, a janela vai direto ao tamanho dela.
  clearTimeout(tMenu);
  tMenu = setTimeout(() => {
    if (menuAberto || conversaAberta || tam.h === PEQUENA.h) return;
    redimensionar(PEQUENA);
    if (jeito !== 'voa') { pos.y = chao(); mover(); }
  }, 40);
}

function receber(m) {
  if (m.t === 'visual') {
    especie = ESPECIES[m.visual && m.visual.especie] ? m.visual.especie : 'bicho';
    jeito = esp().jeito;
    paraTela(m);
    if (modo === 'parado' && !conversaAberta) { pos.y = parada(); mover(); }
  }
  // O atalho alterna: com a conversa aberta, apertar de novo manda ele embora (gravando uma
  // reunião, só fecha a conversa: ele fica).
  else if (m.t === 'chamar' && conversaAberta && !m.capturar) { if (gravando) paraTela({ t: 'fecharConversa' }); else sumir(); }
  else if (m.t === 'chamar') aparecer(() => { abrirConversa(); paraTela({ t: 'conversar', capturar: !!m.capturar }); passear(); });
  else if (m.t === 'resolvida') { if (aviso) { aviso = false; paraTela({ t: 'resolvida' }); paraTela({ t: 'falar', texto: 'Já foi resolvido! 👍' }); setTimeout(() => { if (!conversaAberta) sairSozinho(); }, 1600); } }
  else if (m.t === 'pendencia') { aviso = true; aparecer(() => { paraTela({ t: 'pendencia', texto: m.texto, total: m.total, conversa: m.conversa || null, id: m.id || null, item: m.item || null }); passear(); }); }
  else if (m.t === 'noApp') { if (aviso) paraTela({ t: 'noApp' }); } // o usuário foi ao app em vez de responder aqui
  else if (m.t === 'passear') aparecer(() => { paraTela({ t: 'falar', texto: 'Vou dar uma volta!' }); passear(); });
  else if (m.t === 'sumir') sumir();
  else if (m.t === 'resposta') {
    const quieto = modo === 'escondido' || modo === 'saindo';
    if (!quieto && !conversaAberta) aviso = true; // avisa e espera o clique, sem sair passeando
    paraTela({ ...m, quieto });
  }
  else if (m.t === 'pensando' || m.t === 'respondido' || m.t === 'reuniaoResposta') paraTela(m);
  // Modo reunião: o sinal de "gravando" vai para a tela; começou a gravar, ele aparece.
  else if (m.t === 'reuniao') {
    const e = m.estado || {};
    gravando = !!e.gravando;
    // Também a pergunta de quando montar a nota (ao terminar, ou ao abrir o app com uma esperando).
    const chama = e.gravando || ['detectada', 'acabou', 'comecou-sozinha', 'pronta'].includes(e.evento) || (['parou', 'aguardando'].includes(e.evento) && e.montar === 'perguntar');
    if (chama && modo === 'escondido') aparecer(() => paraTela(m)); else paraTela(m);
  }
  else if (m.t === 'imagem') { if (!TESTE && modo !== 'escondido') { win.showInactive(); win.setSkipTaskbar(true); win.setVisibleOnAllWorkspaces(true); } win.focus(); paraTela(m); }
  else if (m.t === 'trocarArea' && TESTE) trocouArea(m.de, m.para);
  else if (m.t === 'extremos' && TESTE) extremos = { esq: Infinity, dir: -Infinity, topo: Infinity, janelaEsq: Infinity, janelaTopo: Infinity, janelaDir: -Infinity };
  else if (m.t === 'js' && TESTE) win.webContents.executeJavaScript(m.codigo).then((r) => paraApp({ t: 'js', r }), (e) => paraApp({ t: 'js', erro: String(e) }));
  else if (m.t === 'estado') paraApp({ t: 'estado', modo, conversaAberta, menuAberto, tam, passeando, especie, floreio: ultimoFloreio, chao: Math.round(chao()), pos: { x: Math.round(pos.x), y: Math.round(pos.y) }, janela: win.getBounds(), visivel: win.isVisible(), area: area(), dentro, corpo, desenho: desenho(), extremos });
  else if (m.t === 'print-tela' && TESTE) win.webContents.capturePage().then((img) => paraApp({ t: 'print', png: img.toPNG().toString('base64') }));
}

// Áreas de trabalho: o xprop avisa cada troca. Ele está em todas; ao trocar,
// chega andando pelo lado de onde você "veio" (área de número menor: entra
// pela direita, como se a tela tivesse andado para a esquerda).
let areaAtual = null;
const sorteia = (l) => l[Math.floor(Math.random() * l.length)];
function vigiarAreas() {
  if (TESTE) return;
  let p;
  try { p = spawn('xprop', ['-spy', '-root', '_NET_CURRENT_DESKTOP'], { stdio: ['ignore', 'pipe', 'ignore'] }); } catch { return; }
  p.on('error', () => {});
  app.on('will-quit', () => { try { p.kill(); } catch { /* já saiu */ } });
  readline.createInterface({ input: p.stdout }).on('line', (l) => {
    const n = Number((l.match(/=\s*(\d+)/) || [])[1]);
    if (!Number.isFinite(n)) return;
    if (areaAtual !== null && n !== areaAtual) trocouArea(areaAtual, n);
    areaAtual = n;
  });
}
// No GNOME, por padrão, só o monitor principal troca de área de trabalho; os
// outros ficam iguais em todas. Lido uma vez ao abrir.
let soNoPrincipal = true;
try { soNoPrincipal = execFileSync('gsettings', ['get', 'org.gnome.mutter', 'workspaces-only-on-primary'], { encoding: 'utf8' }).trim() !== 'false'; } catch { /* sem GNOME: trata como padrão */ }
function trocouArea(de, para) {
  if (!win || modo === 'escondido') return;
  win.setVisibleOnAllWorkspaces(true);
  if (conversaAberta || modo === 'saindo') return; // com a conversa aberta, fica onde está
  const d = screen.getDisplayNearestPoint({ x: Math.round(pos.x + tam.w / 2), y: Math.round(pos.y + tam.h / 2) });
  if (soNoPrincipal && d.id !== screen.getPrimaryDisplay().id) return; // monitor que não trocou: fica
  const a = d.workArea;
  const volta = pos.x;
  // Com aviso ou pergunta esperando, chega quieto (não atropela o aviso).
  entrada(a, para < de ? 'dir' : 'esq', volta, () => { if (!aviso && Math.random() < 0.6) paraTela({ t: 'falar', texto: sorteia(['Cheguei!', 'Te achei!', 'Esperei por você!', 'Opa, mudou de mesa?']) }); });
}

ipcMain.on('ajudante', (_e, m) => {
  if (m.t === 'pronto') { pronto = true; for (const x of fila.splice(0)) win.webContents.send('ajudante', x); }
  else if (m.t === 'abrirConversa') abrirConversa();
  else if (m.t === 'fecharConversa') fecharConversa();
  else if (m.t === 'avisoFechado') aviso = false;
  else if (m.t === 'corpo') { const n = (v, p) => (Number.isFinite(Number(v)) ? Math.max(0, Math.min(60, Math.round(Number(v)))) : p); corpo = { esq: n(m.esq, corpo.esq), dir: n(m.dir, corpo.dir), topo: n(m.topo, corpo.topo) }; }
  else if (m.t === 'perguntar' || m.t === 'responder' || m.t === 'reuniao') paraApp(m);
  else if (m.t === 'copiar') clipboard.writeText(String(m.texto || ''));
  else if (m.t === 'capturar') { if (!TESTE) win.hide(); setTimeout(() => paraApp({ t: 'capturar' }), 250); }
  else if (m.t === 'abrirApp') paraApp(m);
  else if (m.t === 'voltar') { sumir(); paraApp({ t: 'voltar' }); }
  else if (m.t === 'irEmbora') sairSozinho();
  else if (m.t === 'passear') { ficar = false; paraTela({ t: 'falar', texto: 'Oba, passeio!' }); passear(); }
  else if (m.t === 'ficar') { ficarParado(); paraTela({ t: 'falar', texto: 'Fico aqui!' }); }
  else if (m.t === 'menu') { if (m.aberto) abrirMenu(m.altura); else fecharMenu(); }
  else if (m.t === 'arrastar') { agarrado(); clearInterval(timer); timer = null; pos.x += m.dx; pos.y += m.dy; mover(); }
  else if (m.t === 'soltar') arremessar(Number(m.vx) || 0, Number(m.vy) || 0);
});

app.whenReady().then(() => {
  win = new BrowserWindow({
    width: tam.w, height: tam.h, show: false, frame: false, transparent: true, backgroundColor: '#00000000',
    resizable: false, minimizable: false, maximizable: false, fullscreenable: false,
    // Tipo "barra de ferramentas": o GNOME deixa fora da visão geral, do
    // Alt+Tab e do dock (o skipTaskbar sozinho o Electron não aplica no X11).
    skipTaskbar: true, hasShadow: false, alwaysOnTop: true, focusable: true, type: 'toolbar',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false },
  });
  win.setVisibleOnAllWorkspaces(true);
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.loadFile(path.join(__dirname, 'janela.html'));
  readline.createInterface({ input: process.stdin }).on('line', (l) => { let m; try { m = JSON.parse(l); } catch { return; } receber(m); });
  process.stdin.on('end', () => app.quit()); // o app fechou
  vigiarAreas();
  paraApp({ t: 'iniciado' });
});
app.on('window-all-closed', () => app.quit());
