// Liga o modo reunião (reuniao.js) ao Electron: a janela escondida que tira os prints, as peças
// de verdade (reuniao-pecas.js, transcricao.js), a tela do app e o bichinho.
//
// IPC (só a tela do app chama): reuniao:estado, reuniao:comecar, reuniao:print, reuniao:marcar,
// reuniao:terminar, reuniao:montar, reuniao:abrir, reuniao:voz (motor, modelos e recomendações para
// as Configurações).
// Eventos para a tela: 'reuniao:mudou' (estado). O bichinho recebe { t: 'reuniao', ... }.
const path = require('path');
const { app, BrowserWindow, desktopCapturer, ipcMain, shell, Notification, clipboard } = require('electron');
const reuniao = require('./reuniao');
const meetFalantes = require('./meet-falantes');
const pecas = require('./reuniao-pecas');
const transcricao = require('./transcricao');

function ligar({ config, comandoClaude, ambiente, enviarTela, avisarBichinho, conversa = null, emTeste = false }) {
  // --- prints: janela escondida que segura a imagem da tela ---------------------------
  let janela = null;
  let tela = null; // { miniatura, largura, altura } do que está sendo mostrado
  const avisarTudo = (e) => { enviarTela('reuniao:mudou', e); avisarBichinho(e); };
  let esperando = new Map();
  let n = 0;
  const pedir = (m, ms = 60000) => new Promise((ok) => {
    const id = ++n;
    const t = setTimeout(() => { esperando.delete(id); ok({ erro: 'a captura não respondeu' }); }, ms);
    esperando.set(id, (r) => { clearTimeout(t); ok(r); });
    janela.webContents.send('captura', { ...m, id });
  });
  ipcMain.on('captura:r', (e, m) => {
    if (!janela || e.sender !== janela.webContents || !m) return;
    if (m.t === 'acabou') { r.printsDesligados('o compartilhamento da tela foi encerrado'); return; }
    const f = esperando.get(m.id);
    if (f) { esperando.delete(m.id); f(m); }
  });
  // No Wayland a escolha da tela é uma janela do sistema. Quando ela fica sem resposta (foi para trás
  // de outra janela), o sistema não abre outra para o mesmo app: o pedido novo esperava a antiga,
  // escondida (caso de 14/12: "ele iniciou sem dar opção de selecionar a tela"). Aqui fica a escolha
  // que ainda está aberta; um pedido novo recebe a resposta dela, e o painel diz onde ela está.
  let escolhaAberta = null;
  async function abrirCaptura() {
    if (janela) return { ok: true };
    r.escolhendoTela(true);
    janela = new BrowserWindow({ show: false, width: 320, height: 200, webPreferences: { preload: path.join(__dirname, 'voz', 'captura-preload.js'), contextIsolation: true, sandbox: true, backgroundThrottling: false, partition: 'captura-reuniao' } });
    // A janela da reunião ou uma tela inteira. No Wayland o pedido passa pelo sistema, que mostra a
    // escolha (janela ou monitor) uma vez; o que a pessoa escolher é o que os prints mostram.
    janela.webContents.session.setDisplayMediaRequestHandler((_req, cb) => {
      // No Wayland o sistema mostra a escolha (janela ou tela) e devolve só a escolhida. No X11 não há
      // essa escolha: vale a tela inteira, como antes.
      // Vale como o app está rodando de verdade (a opção --ozone-platform, se foi dada), e não só a
      // sessão: um app em X11 dentro de uma sessão Wayland recebia a lista misturada e a captura falhava.
      const plataforma = app.commandLine.getSwitchValue('ozone-platform') || (process.env.WAYLAND_DISPLAY ? 'wayland' : 'x11');
      const wayland = plataforma === 'wayland';
      const responder = (x) => { try { cb(x); } catch { /* quem pediu já foi embora */ } };
      if (!escolhaAberta) {
        const fontes = () => desktopCapturer.getSources({ types: wayland ? ['window', 'screen'] : ['screen'], thumbnailSize: { width: 0, height: 0 } });
        // Nos testes, ORQ_REUNIAO_TELA_ESPERA faz a escolha ficar aberta até esse arquivo existir
        // (a pessoa que ainda não respondeu a janela do sistema); cada pedido vira uma linha em
        // <arquivo>.pedidas: "pedida" (janela nova do sistema) ou "reusada" (esperou a aberta).
        const arqEspera = emTeste && process.env.ORQ_REUNIAO_TELA_ESPERA;
        if (arqEspera) require('fs').appendFileSync(`${arqEspera}.pedidas`, 'pedida\n');
        escolhaAberta = arqEspera ? new Promise((ok) => { const t = setInterval(() => { if (require('fs').existsSync(arqEspera)) { clearInterval(t); ok(fontes()); } }, 100); }) : fontes();
        const esta = escolhaAberta;
        esta.finally(() => { if (escolhaAberta === esta) escolhaAberta = null; }).catch(() => {});
      }
      else if (emTeste && process.env.ORQ_REUNIAO_TELA_ESPERA) require('fs').appendFileSync(`${process.env.ORQ_REUNIAO_TELA_ESPERA}.pedidas`, 'reusada\n');
      escolhaAberta.then((s) => responder(s.length ? { video: s[0] } : {}), () => responder({}));
    });
    await janela.loadFile(path.join(__dirname, 'voz', 'captura.html'));
    const res = await pedir({ t: 'iniciar' }, emTeste && process.env.ORQ_REUNIAO_ESCOLHA_MS ? Number(process.env.ORQ_REUNIAO_ESCOLHA_MS) : 120000);
    if (res.erro) {
      fecharCaptura();
      r.escolhendoTela(false);
      return { erro: escolhaAberta ? 'a janela do sistema para escolher a tela não foi respondida (ela pode estar atrás de outra janela)' : res.erro };
    }
    r.printsLigados();
    // A miniatura do que foi escolhido, para a pessoa conferir se é a tela da reunião. Sai em
    // seguida, sem segurar o começo da gravação nem os prints.
    tamanhoDaTela = { largura: res.largura, altura: res.altura };
    tirarMiniatura().catch(() => {});
    return { ok: true };
  }
  let tamanhoDaTela = null;
  async function tirarMiniatura() {
    const minha = janela;
    for (let i = 0; i < 4 && janela && janela === minha; i++) {
      const mini = await pedir({ t: 'miniatura' });
      if (janela !== minha) return null;
      if (!mini.erro && mini.dataUrl) {
        tela = { miniatura: mini.dataUrl, ...(tamanhoDaTela || {}) };
        avisarTudo({ ...r.estado(), evento: 'tela', tela });
        return tela;
      }
      await new Promise((x) => setTimeout(x, 500));
    }
    return null;
  }
  // A miniatura de AGORA, para quem pede (o painel do bichinho, enquanto está aberto). A do começo
  // ficava parada: mostrava o que estava na tela quando a gravação começou (quase sempre o próprio
  // app), e não o que os prints estão mostrando. Sem quadro novo, devolve nada (nunca uma antiga).
  async function miniaturaAgora() {
    if (!janela) return null;
    const minha = janela;
    const mini = await pedir({ t: 'miniatura' }, 8000);
    if (janela !== minha || mini.erro || !mini.dataUrl) return null;
    tela = { miniatura: mini.dataUrl, ...(tamanhoDaTela || {}) };
    return tela;
  }
  function fecharCaptura() {
    if (!janela) return;
    try { janela.webContents.send('captura', { t: 'parar' }); } catch { /* já fechou */ }
    const j = janela;
    janela = null;
    for (const f of esperando.values()) f({ erro: 'a captura foi fechada' });
    esperando = new Map();
    tela = null;
    setTimeout(() => { try { j.destroy(); } catch { /* já fechou */ } }, 200);
  }
  async function capturar(arquivo) {
    if (!janela) { const a = await abrirCaptura(); if (a.erro) throw new Error(`sem permissão para ver a tela: ${a.erro}`); }
    const res = await pedir({ t: 'print' });
    if (res.erro) throw new Error(res.erro);
    require('fs').writeFileSync(arquivo, Buffer.from(res.png), { flag: 'wx' });
  }

  // --- resumo: o escolhido nas Configurações, ou o recomendado para o computador ------------
  let recomendacao = null;
  async function qualResumo() {
    const c = config.ler();
    if (c.reuniaoResumo) return c.reuniaoResumo;
    if (!recomendacao) recomendacao = await pecas.recomendacaoResumo(transcricao.maquina());
    return recomendacao.recomendado;
  }
  async function resumir(texto, o) {
    const qual = await qualResumo();
    if (qual === 'nenhum') return null;
    if (qual === 'local') return pecas.resumirLocal(texto, { ...o, modelo: config.ler().reuniaoModeloLocal });
    return pecas.resumirClaude(texto, { ...o, comando: comandoClaude(), env: ambiente() });
  }
  const modelo = () => config.ler().vozModelo || transcricao.recomendado();

  const r = reuniao.criar({
    base: () => config.ler().reunioesPasta,
    gravar: (trilha, arquivo) => pecas.gravar(trilha, arquivo),
    capturar,
    transcrever: (arquivo, o) => transcricao.transcrever(arquivo, { ...o, modelo: modelo(), escolhido: config.ler().vozPython }),
    pausarTranscricao: () => transcricao.pausar(),
    continuarTranscricao: () => transcricao.continuar(),
    // A nota pronta vai ao orquestrador (reuniaoOrquestrador, ligado por padrão).
    paraOrquestrador: () => !!conversa && config.ler().reuniaoOrquestrador !== false,
    resumir,
    // Quem falou, pelo Google Meet: o programa da extensão só guarda enquanto há gravação.
    falantes: { comecou: (inicio) => meetFalantes.marcarGravando(inicio), parou: () => meetFalantes.marcarGravando(null), nomear: (meta, trechos) => meetFalantes.nomear(meta, trechos) },
    aoMudar: (e) => {
      avisarTudo(e);
      if (e.evento === 'pronta') { talvezParaLer = true; setTimeout(entregarAoOrquestrador, 0); }
      if (e.evento === 'pronta' && Notification.isSupported() && !emTeste) {
        try { new Notification({ title: 'Nota da reunião pronta', body: e.assunto || 'Reunião' }).show(); } catch { /* sem notificações */ }
      }
    },
  });

  // As ações, iguais para a tela do app e para o bichinho.
  async function comecar(titulo) {
    await r.comecar({ titulo: typeof titulo === 'string' ? titulo : '' });
    vigiarNotas();
    // Os prints pedem a tela uma vez, logo no começo (no Wayland, o sistema pergunta qual tela).
    if (config.ler().reuniaoPrints !== false) {
      const a = await abrirCaptura();
      if (a.erro) r.printsDesligados(`sem permissão para ver a tela (${a.erro})`);
    } else r.printsDesligados('desligados nas Configurações');
    return r.estado();
  }
  // Quando a gravação vira nota: o que estiver nas Configurações (padrão: perguntar).
  const modoMontar = () => config.ler().reuniaoMontar || 'perguntar';
  async function terminar() {
    fecharCaptura();
    const modo = modoMontar();
    const t = await r.terminar({ montar: modo === 'agora' ? true : modo });
    vigiarNotas();
    return { pasta: t.pasta };
  }
  // A resposta da pergunta (ou o pedido da pessoa): 'agora', 'livre' ou 'depois'.
  async function montar(pasta, quando) {
    const alvo = path.resolve(String(pasta || ''));
    if (!r.estado().aguardando.some((a) => a.pasta === alvo)) throw new Error('esta reunião não está esperando para virar nota');
    if (quando === 'agora') { r.processar(alvo).catch(() => {}); return { pasta: alvo, quando }; }
    r.aguardar(alvo, quando);
    vigiarNotas();
    return { pasta: alvo, quando };
  }
  // Trocar a tela ou janela dos prints no meio da reunião (o sistema pergunta de novo).
  async function trocarTela() {
    if (!r.estado().gravando) throw new Error('nenhuma reunião sendo gravada');
    fecharCaptura();
    await new Promise((x) => setTimeout(x, 300));
    const a = await abrirCaptura();
    if (a.erro) { r.printsDesligados(`sem permissão para ver a tela (${a.erro})`); throw new Error(a.erro); }
    return { tela: !!tela };
  }

  // --- detectar a reunião pelo microfone (reuniao-detectar.js) ----------------------
  // reuniaoDetectar: 'perguntar' (o bichinho pergunta se grava), 'gravar' (começa sozinho, com o
  // sinal e o lembrete de avisar as pessoas) ou 'desligado'. Quando a ligação solta o microfone,
  // pergunta se termina ('gravar': termina sozinho).
  const D = require('./reuniao-detectar');
  const modoDetectar = () => config.ler().reuniaoDetectar || 'perguntar';
  const detectar = D.criar({
    // Desligado: nem olha quem usa o microfone. Nos testes de tela só olha o servidor de som falso
    // (ORQ_PW_DUMP): um teste nunca consulta o som de verdade do computador.
    listar: () => (modoDetectar() === 'desligado' || (emTeste && !process.env.ORQ_PW_DUMP) ? Promise.resolve(null) : D.listarPipeWire()),
    gravando: () => r.estado().gravando,
    nossos: () => [process.pid],
    intervalo: emTeste ? 300 : 4000,
    minimoMs: emTeste ? 600 : 10000,
    acabouMs: emTeste ? 900 : 60000,
    aoMudar: async (d) => {
      const modo = modoDetectar();
      if (modo === 'desligado') return;
      if (d.evento === 'detectada' && modo === 'gravar') {
        try { await comecar(''); avisarTudo({ ...r.estado(), evento: 'comecou-sozinha', nome: d.nome }); } catch (e) { avisarTudo({ ...r.estado(), evento: 'falhou', erro: e.message }); }
        return;
      }
      if (d.evento === 'acabou' && modo === 'gravar') { try { await terminar(); } catch { /* já tinha parado */ } return; }
      avisarTudo({ ...r.estado(), evento: d.evento, nome: d.nome });
    },
  });
  detectar.ligar();

  // --- a nota e o computador livre ------------------------------------------------
  // Gravando outra reunião, a transcrição da anterior fica parada (reuniaoPausar) e continua depois.
  // "Quando eu estiver livre": a nota começa quando não há gravação nem ligação (o microfone livre
  // de programa de reunião há ~1 min, pelo detector).
  // A nota pronta vai à conversa do orquestrador, por trás, quando ela estiver aberta e parada
  // (sem a rodada iniciada, espera; o app nunca acorda o orquestrador por conta própria). Uma
  // nota por vez; cada uma é entregue uma vez só (reuniao.json: orquestrador = 'entregue').
  let talvezParaLer = true;
  function entregarAoOrquestrador() {
    if (!conversa || !talvezParaLer || config.ler().reuniaoOrquestrador === false) return false;
    let o = null;
    try { o = conversa.lista().find((x) => x.orquestrador); } catch { return false; }
    if (!(o && o.vivo) || o.ocupado) return false;
    const lista = r.paraLer();
    if (!lista.length) { talvezParaLer = false; return false; }
    const n = lista[0];
    try { conversa.mandar(o.id, reuniao.mensagemAoOrquestrador(n)); } catch { return false; }
    r.lidaPeloOrquestrador(n.pasta);
    return true;
  }
  function vigiarNotas() {
    entregarAoOrquestrador();
    const est = r.estado();
    if (est.gravando && config.ler().reuniaoPausar !== false) r.pausarNotas(); else r.continuarNotas();
    if (est.gravando || detectar.estado().avisado) return;
    for (const a of est.aguardando) if (a.montar === 'livre') r.processar(a.pasta).catch(() => {});
  }
  const tNotas = setInterval(vigiarNotas, emTeste ? 300 : 5000);
  if (tNotas.unref) tNotas.unref();
  // Abrir a nota ou a pasta: só o que está dentro da pasta das reuniões.
  async function abrir(caminho) {
    const base = config.ler().reunioesPasta;
    const alvo = path.resolve(String(caminho || ''));
    if (!base || !(alvo === base || alvo.startsWith(base + path.sep))) throw new Error('fora da pasta das reuniões');
    if (!emTeste) await shell.openPath(alvo);
    return { aberto: alvo };
  }
  const seguro = (fn) => async (_e, ...a) => { try { return { ok: true, ...(await fn(...a)) }; } catch (e) { return { erro: e.message }; } };
  ipcMain.handle('reuniao:estado', () => r.estado());
  ipcMain.handle('reuniao:comecar', seguro(async (o = {}) => comecar(o && o.titulo)));
  ipcMain.handle('reuniao:print', seguro(async () => r.print()));
  ipcMain.handle('reuniao:marcar', seguro(async (texto) => r.marcar(typeof texto === 'string' ? texto : '')));
  ipcMain.handle('reuniao:terminar', seguro(async () => terminar()));
  ipcMain.handle('reuniao:montar', seguro(async (pasta, quando) => montar(pasta, quando)));
  ipcMain.handle('reuniao:abrir', seguro(async (caminho) => abrir(caminho)));
  ipcMain.handle('reuniao:trocarTela', seguro(async () => trocarTela()));
  ipcMain.handle('reuniao:tela', async () => miniaturaAgora().catch(() => null));
  // Nomes no Google Meet (meet-instalar.js): o estado, preparar o navegador e abrir a pasta da extensão.
  const meetInstalar = require('./meet-instalar');
  ipcMain.handle('reuniao:meet', seguro(async () => meetInstalar.estado()));
  ipcMain.handle('reuniao:meetPreparar', seguro(async () => ({ resultado: meetInstalar.instalar(), ...meetInstalar.estado() })));
  // "Ligar no navegador" (pedido de 27/11: "faça o app fazer isso sozinho, mesmo que precise da ajuda
  // da pessoa"): prepara o navegador, copia o caminho da pasta da extensão e abre a página de
  // extensões do navegador padrão. O que só a pessoa pode fazer (o navegador não deixa programa
  // nenhum): escolher a pasta em "Carregar sem compactação". Nos testes, o navegador é de mentira.
  ipcMain.handle('reuniao:meetLigar', seguro(async () => {
    const resultado = meetInstalar.instalar();
    let padrao = '';
    try { padrao = require('child_process').execFileSync('xdg-settings', ['get', 'default-web-browser'], { encoding: 'utf8', timeout: 3000 }).trim(); } catch { /* sem padrão: o primeiro que existir */ }
    const alvo = meetInstalar.navegadorParaAbrir({ padrao });
    clipboard.writeText(meetInstalar.PASTA_EXTENSAO);
    let aberto = false;
    const falso = process.env.ORQ_MEET_NAVEGADOR ? JSON.parse(process.env.ORQ_MEET_NAVEGADOR) : null;
    const cmd = falso ? [...falso, alvo ? alvo.pagina : ''] : alvo && alvo.comando;
    if (cmd && (!emTeste || falso)) {
      try { require('child_process').spawn(cmd[0], cmd.slice(1), { detached: true, stdio: 'ignore' }).unref(); aberto = true; } catch { aberto = false; }
    }
    return { resultado, navegador: alvo ? alvo.navegador : null, pagina: alvo ? alvo.pagina : null, aberto, copiado: meetInstalar.PASTA_EXTENSAO, ...meetInstalar.estado() };
  }));
  ipcMain.handle('reuniao:meetPasta', seguro(async () => { if (!emTeste) await shell.openPath(meetInstalar.PASTA_EXTENSAO); return { pasta: meetInstalar.PASTA_EXTENSAO }; }));
  ipcMain.handle('reuniao:voz', seguro(async (deNovo) => {
    const c = config.ler();
    const m = transcricao.maquina();
    if (deNovo) recomendacao = null;
    recomendacao = recomendacao || await pecas.recomendacaoResumo(m);
    return { maquina: m, motor: transcricao.acharMotor({ escolhido: c.vozPython, deNovo: !!deNovo }), modelos: transcricao.modelos(m), resumo: recomendacao, pasta: c.reunioesPasta, ditado: (() => { const D = require('./ditado'); return { recomendado: D.recomendado(m), revisor: D.revisorDoDitado({ escolhido: '', modelo: c.ditadoModelo || D.recomendado(m), maquina: m, modelos: transcricao.modelos(m) }) }; })() };
  }));

  // Reunião que ficou no meio (o app fechou gravando ou montando a nota). A que já estava virando
  // nota continua; a que esperava a pessoa continua esperando do mesmo jeito; a que ficou só gravada
  // segue as Configurações (padrão: perguntar).
  setTimeout(() => {
    for (const p of r.pendentes()) {
      const quando = p.meta.montar || (p.meta.estado === 'transcrevendo' || modoMontar() === 'agora' ? null : modoMontar());
      if (!quando) { r.processar(p.pasta).catch(() => {}); continue; }
      try { r.aguardar(p.pasta, quando); } catch { /* a pasta mudou no caminho */ }
    }
    vigiarNotas();
  }, emTeste ? 300 : 15000);

  // Pedido do bichinho: as mesmas ações da tela.
  async function executar(acao, dados = {}) {
    if (acao === 'comecar') return comecar(dados.titulo);
    if (acao === 'print') return r.print();
    if (acao === 'marcar') return r.marcar(typeof dados.texto === 'string' ? dados.texto : '');
    if (acao === 'terminar') return terminar();
    if (acao === 'montar') return montar(dados.pasta, dados.quando);
    if (acao === 'abrir') return abrir(dados.caminho);
    if (acao === 'trocarTela') return trocarTela();
    if (acao === 'tela') return { tela: await miniaturaAgora() };
    throw new Error('ação desconhecida');
  }
  return { reuniao: r, executar, detectar, encerrar: async () => { detectar.desligar(); clearInterval(tNotas); fecharCaptura(); await r.encerrar(); transcricao.soltarAoSair(); } };
}

module.exports = { ligar };
