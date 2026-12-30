// App de Orquestração — processo principal (Electron).
//
// Casca por cima do tmux e do orq: os agentes continuam vivendo no tmux, dentro
// dos devcontainers. Fechar o app não derruba nada. O orquestrador também roda
// numa sessão tmux própria ("orquestrador"), então sobrevive ao app.
const { app, BrowserWindow, ipcMain, Notification, shell, dialog, protocol, net, Menu, nativeImage } = require('electron');
const { pathToFileURL } = require('url');
// Uma cópia só por usuário: duas rodariam cada workflow em dobro e
// brigariam pelo servidor de controle e pelo ajudante. Abrir de novo só traz
// a janela que já está aberta para a frente (sem mudar de área de trabalho).
if (!app.requestSingleInstanceLock()) app.exit(0);
app.on('second-instance', () => {
  if (!janela || janela.isDestroyed()) return;
  if (janela.isMinimized()) janela.restore();
  janela.focus();
});

// orqnota://p<pasta>/<caminho>: imagens das pastas de notas, só dentro delas e
// só arquivos de imagem. Assim o editor mostra os anexos sem abrir o disco
// inteiro para a tela.
// orqmidia://local/<caminho>: imagem, GIF ou vídeo do computador que o orquestrador ou um agente
// mostra na conversa (midia-local.js diz quais arquivos podem; a tela nunca lê o disco direto).
protocol.registerSchemesAsPrivileged([
  { scheme: 'orqnota', privileges: { standard: true, secure: true, supportFetchAPI: true } },
  { scheme: 'orqmidia', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } },
]);
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');
const pty = require('node-pty');
const coletor = require('./coletor');
const medidor = require('./medidor');
const conversa = require('./conversa');
const notas = require('./notas');
const permissoes = require('./permissoes');
const repertorio = require('./repertorio');
const workflows = require('./workflows');
const ajudante = require('./ajudante');
const ias = require('./ias');
const topicos = require('./topicos');
const recados = require('./recados');
const canal = require('./canal');
const avulso = require('./avulso');
const terminalExterno = require('./terminal-externo');
const { t } = require('./i18n');

// Aba "Terminal": um shell de reserva. O orquestrador agora é a conversa
// (conversa.js), sem tela de terminal.
const ORQUESTRADOR = process.env.ORQ_APP_ORQUESTRADOR || 'exec bash';

let janela;
const avisados = new Set();

// Testes de tela: o app sai sozinho quando o processo que o abriu morre (teste
// interrompido, tempo esgotado). Sem isto ficava um app órfão por teste morto,
// segurando memória e uma porta do DevTools.
if (process.env.ORQ_APP_E2E === '1' && Number(process.env.ORQ_APP_E2E_PAI) > 0) {
  const pai = Number(process.env.ORQ_APP_E2E_PAI);
  setInterval(() => { try { process.kill(pai, 0); } catch { app.exit(0); } }, 1500).unref();
}

// A versão do código do processo principal quando o app abriu (recarga.js).
const versaoNoInicio = require('./recarga').versaoDoPrincipal(__dirname);
let reinicioPedido = false;
function pedirReinicio() {
  if (janela && !janela.isDestroyed()) janela.webContents.send('app:precisa-reiniciar');
  if (reinicioPedido) return;
  reinicioPedido = true;
  notificar({ title: t('Orquestração'), body: t('Atualização pronta. Reinicie o app para aplicar (as conversas continuam).') });
}
// Publicação que muda só o código de fora da tela (main.js, conversa.js, bin/…)
// não mexe em renderer/ e não dispara a vigia da tela (criarJanela): esta vigia
// o HEAD do git e pede o reinício — veja recarga.js. Desligada nos testes de
// tela (um commit no worktree durante a bateria acenderia a faixa à toa), salvo
// quando o próprio teste pede (ORQ_APP_VIGIAR_PRINCIPAL=1).
if (process.env.ORQ_APP_E2E !== '1' || process.env.ORQ_APP_VIGIAR_PRINCIPAL === '1') {
  require('./recarga').vigiarPrincipal({ pastaApp: __dirname, inicio: versaoNoInicio, aoMudar: pedirReinicio });
}

function criarJanela() {
  // Testes de tela (ORQ_APP_E2E=1): janela escondida, desenhando por trás, para
  // não aparecer na tela de quem está trabalhando.
  const emTeste = process.env.ORQ_APP_E2E === '1';
  janela = new BrowserWindow({
    show: !emTeste,
    paintWhenInitiallyHidden: true,
    width: 1480,
    height: 920,
    minWidth: 900,
    minHeight: 680,
    title: 'Orquestração',
    icon: path.join(__dirname, 'icons', 'orquestracao-256.png'),
    backgroundColor: '#101114',
    // Sem a barra do sistema: o topo do app faz o papel dela (arrastar,
    // minimizar, maximizar, fechar), como os apps que desenham a própria barra.
    frame: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: !emTeste,
      // Geração das imagens do README (ORQ_APP_PRINT + ORQ_APP_PRINT_MS):
      // desenha fora da tela, o que deixa capturar quadro atrás de quadro.
      offscreen: !!(process.env.ORQ_APP_PRINT && process.env.ORQ_APP_PRINT_MS),
    },
  });
  // Escondida, mas com foco no conteúdo (área de transferência e teclado
  // dependem disso nos testes).
  if (emTeste) janela.webContents.once('did-finish-load', () => janela.webContents.focus());
  janela.setMenuBarVisibility(false);
  janela.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  // Corretor: português e inglês. O botão direito num campo de texto mostra as
  // sugestões da palavra sublinhada (o Electron sublinha, mas não monta o menu).
  try { janela.webContents.session.setSpellCheckerLanguages(['pt-BR', 'en-US']); } catch { /* idioma sem dicionário */ }
  janela.webContents.on('context-menu', (_e, p) => {
    if (!p.isEditable && !p.selectionText) return; // fora de campo e sem seleção: o app tem os menus dele
    const itens = [];
    if (p.misspelledWord) {
      for (const s of (p.dictionarySuggestions || []).slice(0, 6)) itens.push({ label: s, click: () => janela.webContents.replaceMisspelling(s) });
      if (!itens.length) itens.push({ label: t('Nenhuma sugestão'), enabled: false });
      itens.push({ label: t('Adicionar ao dicionário'), click: () => janela.webContents.session.addWordToSpellCheckerDictionary(p.misspelledWord) });
      itens.push({ type: 'separator' });
    }
    if (p.isEditable) itens.push({ label: t('Recortar'), role: 'cut', enabled: p.editFlags.canCut });
    itens.push({ label: t('Copiar'), role: 'copy', enabled: p.editFlags.canCopy });
    if (p.isEditable) itens.push({ label: t('Colar'), role: 'paste', enabled: p.editFlags.canPaste }, { type: 'separator' }, { label: t('Selecionar tudo'), role: 'selectAll' });
    Menu.buildFromTemplate(itens).popup({ window: janela });
  });
  janela.on('closed', () => { janela = null; });
  // O usuário veio ao app: se o bichinho está lá fora com um aviso, ele sai.
  janela.on('focus', () => ajudante.appEmFoco());
  janela.on('maximize', () => janela.webContents.send('janela:maximizada', true));
  janela.on('unmaximize', () => janela.webContents.send('janela:maximizada', false));
  // Link clicado na conversa nunca troca a página do app.
  janela.webContents.on('will-navigate', (e) => e.preventDefault());
  janela.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  // Ajuste em tempo real: código novo da tela publicado (igual ao commit)
  // recarrega a janela sozinho — veja recarga.js. O terminal do orquestrador
  // vive aqui no processo principal e não cai.
  let espera;
  fs.watch(path.join(__dirname, 'renderer'), () => {
    // Tenta por até 30 s: no publicar.sh o git grava os arquivos antes de
    // fechar o commit do merge, e o commit não gera evento novo aqui.
    const rodada = Symbol('recarga');
    espera = rodada;
    setTimeout(async () => {
      for (let i = 0; i < 30 && espera === rodada; i++) {
        if (await require('./recarga').publicado(path.join(__dirname, 'renderer'))) {
          // Só a tela mudou: recarrega. Mudou também o processo principal ou a
          // ponte: a tela nova não combina com o processo que está rodando;
          // fica a tela atual e o app pede para reiniciar.
          const agora = await require('./recarga').versaoDoPrincipal(__dirname);
          const inicio = await versaoNoInicio;
          if (!janela || janela.isDestroyed()) return;
          if (agora === inicio) janela.webContents.reload();
          else pedirReinicio();
          return;
        }
        await new Promise((r) => setTimeout(r, 1000));
      }
    }, 400);
  });
  // Teste: ORQ_APP_PRINT=/caminho/base grava um PNG da janela a cada 8 s
  // (ORQ_APP_PRINT_MS muda o intervalo: quadros para os GIFs do README).
  if (process.env.ORQ_APP_PRINT) {
    let n = 0, ocupado = false;
    setInterval(async () => {
      if (!janela || ocupado) return;
      ocupado = true;
      try {
        const img = await janela.webContents.capturePage();
        require('fs').writeFileSync(`${process.env.ORQ_APP_PRINT}-${String(++n).padStart(3, '0')}.png`, img.toPNG());
      } finally { ocupado = false; }
    }, Number(process.env.ORQ_APP_PRINT_MS) || 8000);
  }
}

// --- terminais de reserva (até 4) ---------------------------------------
// Cada terminal é um shell próprio, guardado aqui no processo principal: a tela
// recarregar não derruba nenhum, e ao voltar ela recebe o que já passou.
const MAX_TERMINAIS = 4;
const terminais = new Map(); // id → { pty, historico (lista de pedaços), sessao }
const envios = require('./envios');
const enviar = (canal, ...a) => janela && janela.webContents.send(canal, ...a);
// Saída dos terminais: junta a cada 16 ms (um quadro) em vez de um envio por pedaço.
const loteTerminal = envios.criarLoteTerminal({ enviar });

ipcMain.handle('pty:lista', () => [...terminais].map(([id, t]) => ({ id, sessao: t.sessao, pasta: t.pasta || null })));
// sessao: nome de uma sessão tmux de agente para anexar (o "Abrir terminal" da
// frente), em vez de um shell novo. ignore-size: não encolhe as outras telas.
// doConversa: "Terminal nesta pasta" (o ⋯ da lista). A pasta vem da conversa (quem sabe é o
// motor), nunca de um caminho mandado pela tela; se a pasta sumiu, o terminal não abre.
ipcMain.handle('pty:abrir', (_e, id, cols, rows, sessao, doConversa) => {
  const t = terminais.get(id);
  if (t) {
    loteTerminal.descartar(id); // o histórico já tem o que ainda não saiu
    enviar('pty:dados', id, t.historico.texto());
    try { t.pty.resize(cols, rows); } catch { /* fechou */ }
    return true;
  }
  if (terminais.size >= MAX_TERMINAIS || !/^t\d+$/.test(id)) return false;
  if (sessao && !/^[\w.-]+$/.test(sessao)) return false;
  const comando = sessao ? `exec tmux attach -f ignore-size -t '${sessao}'` : ORQUESTRADOR;
  let pasta = os.homedir();
  if (doConversa && !sessao) {
    try { pasta = conversa.pastaDaConversa(doConversa); } catch { return false; }
    try { if (!fs.statSync(pasta).isDirectory()) return false; } catch { return false; }
  }
  // Shell de login: o PATH do app aberto pelo menu não tem ~/.local/bin.
  const p = pty.spawn('bash', ['-lc', comando], {
    name: 'xterm-256color', cols, rows, cwd: pasta, env: conversa.ambienteLimpo(),
  });
  const novo = { pty: p, historico: envios.criarHistorico(200000), sessao: sessao || null, pasta: pasta !== os.homedir() ? pasta : null };
  terminais.set(id, novo);
  p.onData((d) => {
    novo.historico.add(d);
    loteTerminal.dados(id, d);
  });
  // "Abrir terminal" de agente que não anexou (sem tmux no PATH, sessão que já
  // acabou): sai na hora com erro. A tela avisa com o motivo, em vez de o
  // painel sumir calado como se nada tivesse sido pedido.
  const inicio = Date.now();
  p.onExit(({ exitCode } = {}) => {
    terminais.delete(id);
    loteTerminal.esvaziar(id); // o que sobrou sai antes do aviso de saída
    const falhou = !!sessao && exitCode !== 0 && Date.now() - inicio < 5000;
    enviar('pty:saiu', id, falhou ? { falhou: true, motivo: ultimaLinha(novo.historico.texto()) } : null);
  });
  return true;
});
// Última linha com texto da saída do terminal, sem as cores (o motivo do erro).
const ultimaLinha = (t) => (String(t).replace(/\x1b\[[0-9;?]*[A-Za-z]|\x1b\][^\x07]*\x07/g, '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean).pop() || '').slice(0, 200);
ipcMain.on('pty:escrever', (_e, id, d) => { const t = terminais.get(id); if (t) t.pty.write(d); });
ipcMain.on('pty:tamanho', (_e, id, c, r) => { try { terminais.get(id).pty.resize(c, r); } catch { /* fechou */ } });
ipcMain.handle('pty:fechar', (_e, id) => { const t = terminais.get(id); if (t) t.pty.kill(); return true; });

// --- janela sem moldura: os botões do topo ---------------------------------
ipcMain.on('janela:minimizar', () => janela && janela.minimize());
ipcMain.on('janela:maximizar', () => { if (janela) janela.isMaximized() ? janela.unmaximize() : janela.maximize(); });
// Reiniciar mantendo as conversas: só pausa (a próxima abertura retoma cada
// conversa com --resume, com toda a memória) e abre o app de novo sozinho.
let reiniciando = false;
// Recarregar a tela pelo processo principal: a página não consegue (o
// will-navigate barra toda navegação dela, inclusive o location.reload).
ipcMain.handle('app:recarregarTela', () => { if (janela) janela.webContents.reload(); return true; });
ipcMain.handle('app:reiniciar', () => { reiniciando = true; app.relaunch(); app.quit(); return true; });
// A versão instalada (package.json) e o commit do código que está na pasta do app.
ipcMain.handle('app:versao', () => new Promise((ok) => {
  require('child_process').execFile('git', ['rev-parse', '--short', 'HEAD'], { cwd: __dirname, timeout: 5000 }, (erro, saida) => {
    ok({ versao: app.getVersion(), commit: erro ? null : String(saida).trim() || null });
  });
}));

// Fechar = sair do app de vez, como o /exit do terminal: encerra as conversas
// (a próxima abertura começa do zero) e os terminais.
ipcMain.on('janela:fechar', () => app.quit());

// --- repertório: skills de todas as ferramentas + atalhos do usuário --------
ipcMain.handle('repertorio:lista', () => repertorio.lista());
ipcMain.handle('repertorio:conteudo', (_e, id) => repertorio.conteudo(id));
ipcMain.handle('repertorio:gravarAtalhos', (_e, l) => repertorio.gravarAtalhos(l));
ipcMain.handle('workflows:lista', () => workflows.lista());
ipcMain.handle('workflows:tipos', () => workflows.tipos());
ipcMain.handle('workflows:gravar', (_e, w) => workflows.gravar(w));
ipcMain.handle('workflows:apagar', (_e, id) => workflows.apagar(id));
ipcMain.handle('workflows:rodar', (_e, id) => workflows.rodar(id).catch((e) => ({ ok: false, erro: e.message })));
ipcMain.handle('workflows:execucoes', (_e, id) => (id ? workflows.execucoes(id) : workflows.todasExecucoes()));
ipcMain.handle('workflows:credenciais', () => workflows.credenciais());
ipcMain.handle('workflows:tiposCred', () => workflows.tiposCred());
ipcMain.handle('workflows:gravarCredencial', (_e, c) => workflows.gravarCredencial(c));
ipcMain.handle('workflows:apagarCredencial', (_e, id) => workflows.apagarCredencial(id));
ipcMain.handle('workflows:testarCredencial', (_e, id) => workflows.testarCredencial(id));

// --- /permissions: regras do settings.json do Claude ------------------------
ipcMain.handle('permissoes:ler', () => permissoes.ler());
ipcMain.handle('permissoes:gravar', (_e, novo) => permissoes.gravar(novo || {}));

// --- editor de notas ------------------------------------------------------
ipcMain.handle('notas:pastas', () => notas.pastas());
ipcMain.handle('notas:adicionarPasta', async () => {
  const r = await dialog.showOpenDialog(janela, { title: 'Abrir pasta de notas', properties: ['openDirectory', 'createDirectory'] });
  if (r.canceled || !r.filePaths[0]) return null;
  return notas.adicionarPasta(r.filePaths[0]);
});
ipcMain.handle('notas:removerPasta', (_e, i) => notas.removerPasta(i));
ipcMain.handle('notas:renomear', (_e, i, rel, nome) => notas.renomear(i, rel, nome));
ipcMain.handle('notas:caminho', (_e, i, rel) => notas.caminho(i, rel));
// Mostrar no gerenciador de arquivos (pasta abre; arquivo aparece selecionado).
ipcMain.handle('notas:revelar', (_e, i, rel) => {
  const abs = notas.caminho(i, rel);
  if (rel && rel.toLowerCase().endsWith('.md')) shell.showItemInFolder(abs); else shell.openPath(abs);
  return true;
});
ipcMain.handle('notas:arvore', (_e, i) => notas.arvore(i));
ipcMain.handle('notas:ler', (_e, i, rel) => notas.ler(i, rel));
ipcMain.handle('notas:gravar', (_e, i, rel, conteudo, mtime) => notas.gravar(i, rel, conteudo, mtime));
ipcMain.handle('notas:guardarCopia', (_e, i, rel, texto) => notas.guardarCopia(i, rel, texto));
ipcMain.handle('notas:salvarImagem', (_e, i, relNota, base64, tipo) => notas.salvarImagem(i, relNota, base64, tipo));
ipcMain.handle('notas:criarPasta', (_e, i, pai, nome) => notas.criarPasta(i, pai, nome));
ipcMain.handle('notas:criar', (_e, i, pasta, nome) => notas.criar(i, pasta, nome));
// Apagar nota = mandar para a lixeira do sistema (dá para recuperar de lá).
ipcMain.handle('notas:lixeira', async (_e, i, rel) => { await shell.trashItem(notas.caminhoDaNota(i, rel)); return true; });
// Pastas: esconder só da árvore (não apaga) ou mandar para a lixeira do sistema
// (recuperável de lá; nunca a raiz da pasta de notas).
ipcMain.handle('notas:escondidas', (_e, i) => notas.escondidas(i));
ipcMain.handle('notas:esconder', (_e, i, rel) => notas.esconder(i, rel));
ipcMain.handle('notas:mostrar', (_e, i, rel) => notas.mostrar(i, rel));
ipcMain.handle('notas:contarPasta', (_e, i, rel) => notas.contarPasta(i, rel));
ipcMain.handle('notas:lixeiraPasta', async (_e, i, rel) => { await shell.trashItem(notas.caminhoDaPasta(i, rel)); return true; });
// Anexar na conversa: imagens viram imagem para o Claude; o resto vai pelo
// caminho (o Claude lê o arquivo do disco).
const EXT_IMAGEM = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp' };
ipcMain.handle('arquivos:escolher', async () => {
  // Nos testes de tela, a "janela" devolve os caminhos que o teste deixou em ORQ_ARQUIVOS_ESCOLHIDOS.
  const falsos = process.env.ORQ_APP_E2E === '1' && process.env.ORQ_ARQUIVOS_ESCOLHIDOS ? JSON.parse(process.env.ORQ_ARQUIVOS_ESCOLHIDOS) : null;
  const r = falsos ? { canceled: false, filePaths: falsos } : await dialog.showOpenDialog(janela, { title: t('Anexar à conversa'), properties: ['openFile', 'multiSelections'] });
  if (r.canceled) return [];
  return r.filePaths.slice(0, 10).map((c) => {
    const tipo = EXT_IMAGEM[path.extname(c).toLowerCase()];
    if (tipo && fs.statSync(c).size < 5_000_000) return { nome: path.basename(c), tipo, dados: fs.readFileSync(c).toString('base64') };
    return { nome: path.basename(c), caminho: c };
  });
});
ipcMain.handle('notas:vigiar', (_e, i, rel) => notas.vigiar(i, rel, (m) => janela && janela.webContents.send('notas:mudou', m)));

// --- conversas (orquestrador e avulsas) -----------------------------------
// O chat no celular (celular-chat.js) também acompanha o que vai para a tela das conversas.
let daTelaCelular = null;
conversa.ligar((canal, dado) => { enviar(canal, dado); if (daTelaCelular) daTelaCelular(canal, dado); }, { lote: true });
// Pasta de projeto com agente em container (devcontainer): o agente escreve na pasta a qualquer
// momento, então o cartão de confiança da pasta não guarda o aceite em disco (confianca.js).
// A lista vem do Docker: o rótulo de cada container diz a pasta do projeto no computador.
// Sem Docker instalado não há container. Docker que não respondeu: na dúvida, vale como se fosse.
conversa.ligarContainer(async (pasta) => {
  // Nos testes de tela o Docker de verdade nunca roda: a pasta "com container" é a que tem este arquivo.
  if (process.env.ORQ_APP_E2E === '1') return fs.existsSync(path.join(pasta, '.orq-e2e-container'));
  const rotulo = String(config.ler().rotuloContainer || '');
  if (!/^[\w.\-/]+$/.test(rotulo)) return true;
  const r = await new Promise((ok) => require('child_process').execFile('docker', ['ps', '-a', '--format', `{{.Label "${rotulo}"}}`],
    { encoding: 'utf8', timeout: 4000, maxBuffer: 1024 * 1024, env: conversa.ambienteLimpo() }, (e, out) => ok({ e, out: out || '' })));
  if (r.e) return r.e.code !== 'ENOENT';
  return r.out.split('\n').map((l) => l.trim()).filter(Boolean).some((dir) => pasta === dir || pasta.startsWith(dir.endsWith(path.sep) ? dir : dir + path.sep));
});

// Notificação do app quando uma conversa precisa do usuário (no lugar de hook
// do Claude). Clicar traz a janela e abre a conversa certa.
const config = require('./config');
const avisosAbertos = new Map(); // conversa → notificação na tela (uma por vez)
// Toda notificação do sistema passa por aqui. O app aberto pelos testes de tela
// (ORQ_APP_E2E) não notifica: a janela de teste fica escondida e cada resposta
// viraria aviso na tela do usuário. Em teste, o aviso vai para um arquivo da
// casa temporária, onde o teste confere que ele teria saído.
function notificar(opcoes) {
  if (process.env.ORQ_APP_E2E) {
    try {
      const arq = path.join(os.homedir(), '.cache', 'orq-app', 'notificacoes-teste.jsonl');
      fs.mkdirSync(path.dirname(arq), { recursive: true });
      fs.appendFileSync(arq, JSON.stringify({ title: opcoes.title, body: opcoes.body }) + '\n');
    } catch { /* teste sem casa gravável: só não anota */ }
    return null;
  }
  if (!Notification.isSupported()) return null;
  const n = new Notification(opcoes);
  n.show();
  return n;
}
// --- atualizar pelo app (atualizacao.js) --------------------------------------
// Procura a última versão lançada no repositório de onde o app foi instalado: ao abrir e de 6 em 6
// horas (Configurações › Orquestração › "Avisar quando sair versão nova"), ou no botão "Procurar
// atualização". A tela mostra o aviso e o que mudou; "Atualizar" avança a pasta do app até a
// versão e pede o reinício. É o único acesso à rede do próprio app (um `git fetch`).
// Nos testes de tela nunca consulta o repositório de verdade: só a pasta que o teste indicar.
const atualizacao = require('./atualizacao');
const PASTA_ATUALIZACAO = process.env.ORQ_ATUALIZACAO_PASTA || __dirname;
const atualizacaoLigada = process.env.ORQ_APP_E2E !== '1' || !!process.env.ORQ_ATUALIZACAO_PASTA;
let estadoAtualizacao = { ligada: atualizacaoLigada, rodando: app.getVersion(), instalada: atualizacao.versaoInstalada(PASTA_ATUALIZACAO), ultima: null, notas: [], pode: false, motivo: null, comando: null, erro: null, quando: 0, procurando: false, baixada: null };
const mandarAtualizacao = () => { if (janela && !janela.isDestroyed()) janela.webContents.send('atualizacao:mudou', estadoAtualizacao); };
async function aplicarAtualizacao(versao) {
  if (!atualizacaoLigada) return { erro: 'desligada' };
  const r = await atualizacao.aplicar(PASTA_ATUALIZACAO, String(versao || ''));
  if (r.ok) {
    estadoAtualizacao = { ...estadoAtualizacao, instalada: r.versao, baixada: r.versao, ultima: null, pode: false, motivo: 'em-dia', comando: null };
    mandarAtualizacao();
    pedirReinicio();
  }
  return r;
}
let procurandoAtualizacao = null;
function procurarAtualizacao() {
  if (!atualizacaoLigada) return Promise.resolve(estadoAtualizacao);
  if (procurandoAtualizacao) return procurandoAtualizacao;
  estadoAtualizacao = { ...estadoAtualizacao, procurando: true };
  mandarAtualizacao();
  procurandoAtualizacao = atualizacao.procurar(PASTA_ATUALIZACAO)
    .then(async (r) => {
      estadoAtualizacao = { ...estadoAtualizacao, ...r, procurando: false };
      // "Atualizar sozinho" (desligado por padrão): baixa a versão nova e só pede o reinício.
      if (r.ultima && r.pode && config.ler().atualizacaoSozinha === true) await aplicarAtualizacao(r.ultima.versao);
    })
    .catch((e) => { estadoAtualizacao = { ...estadoAtualizacao, procurando: false, erro: String((e && e.message) || e) }; })
    .then(() => { procurandoAtualizacao = null; mandarAtualizacao(); return estadoAtualizacao; });
  return procurandoAtualizacao;
}
ipcMain.handle('atualizacao:estado', () => estadoAtualizacao);
ipcMain.handle('atualizacao:procurar', () => procurarAtualizacao());
ipcMain.handle('atualizacao:aplicar', (_e, versao) => aplicarAtualizacao(versao));
if (atualizacaoLigada) {
  const sozinho = () => { if (config.ler().atualizacaoAvisar !== false) procurarAtualizacao(); };
  setTimeout(sozinho, Number(process.env.ORQ_ATUALIZACAO_ESPERA_MS) || 20000).unref();
  setInterval(sozinho, 6 * 60 * 60 * 1000).unref();
}

// Pedido de dado de um servidor MCP no modo página: o endereço já vem conferido
// (elicitacao.js); aqui a mesma regra dos links, e nos testes de tela nada abre.
conversa.ligarAbrirPagina((url) => {
  try {
    const u = new URL(String(url));
    if (['http:', 'https:'].includes(u.protocol) && !u.username && !u.password && !process.env.ORQ_APP_E2E) shell.openExternal(u.toString());
  } catch { /* endereço inválido: não abre */ }
});
conversa.ligarAvisos((a) => {
  if (ajudante.aviso(a)) return; // a conversa do ajudante responde no balão do bichinho
  const n = config.ler().notificacoes || {};
  const emFoco = janela && janela.isFocused() && !janela.isMinimized();
  if (a.tipo === 'pedido' && n.pedidos === false) return;
  if (a.tipo === 'resposta' && (n.respostas === false || emFoco)) return;
  // Turno que terminou deixando recado para aprovar: quem avisa é o bichinho
  // (pedido de 2026-11-13), sem notificação do sistema por cima.
  if (a.tipo === 'resposta' && a.orquestrador && recados.aprovacaoRecente()) return;
  const quem = a.orquestrador ? 'O orquestrador' : `"${a.titulo}"`;
  const titulo = t(a.tipo === 'pedido' ? `${quem} precisa de você` : `${quem} respondeu`);
  const corpo = String(a.texto || '').replace(/\s+/g, ' ').slice(0, 220);
  if (avisosAbertos.has(a.id)) avisosAbertos.get(a.id).close();
  const aviso = notificar({ title: titulo, body: corpo, urgency: a.tipo === 'pedido' ? 'critical' : 'normal' });
  if (!aviso) return;
  aviso.on('click', () => {
    if (!janela) return;
    // Só pede foco: "mostrar" no Wayland pode puxar o app para a área de
    // trabalho atual, fora do lugar.
    if (janela.isMinimized()) janela.restore();
    janela.focus();
    enviar('conversa:focar', a.id);
  });
  avisosAbertos.set(a.id, aviso);
});
ipcMain.handle('conversa:lista', () => conversa.lista());
ipcMain.handle('conversa:abrir', (_e, id) => conversa.abrir(id));
// Imagens: só os tipos que o Claude aceita, até 5 MB cada e 6 por mensagem.
const TIPOS_IMAGEM = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];
ipcMain.handle('conversa:mandar', (_e, id, texto, imagens = [], exibir = null) => {
  ajudante.limparAcoes(id);
  const imgs = (Array.isArray(imagens) ? imagens : []).filter((i) => i && TIPOS_IMAGEM.includes(i.tipo) && typeof i.dados === 'string' && i.dados.length < 7_000_000).slice(0, 6);
  const t = typeof texto === 'string' ? texto.trim() : '';
  if (!t && !imgs.length) return false;
  return conversa.mandar(id, t, imgs, typeof exibir === 'string' ? exibir : null);
});
// O que o usuário manda pela caixa de texto: parado vai na hora; com o motor
// trabalhando espera na fila do app (agora: "enviar já", na frente da fila).
ipcMain.handle('conversa:daCaixa', (_e, id, texto, imagens = [], exibir = null, opcoes = null) => {
  ajudante.limparAcoes(id);
  const imgs = (Array.isArray(imagens) ? imagens : []).filter((i) => i && TIPOS_IMAGEM.includes(i.tipo) && typeof i.dados === 'string' && i.dados.length < 7_000_000).slice(0, 6);
  const t = typeof texto === 'string' ? texto.trim() : '';
  if (!t && !imgs.length) return false;
  return conversa.daCaixa(id, t, imgs, typeof exibir === 'string' ? exibir : null, { agora: !!(opcoes && opcoes.agora === true) });
});
ipcMain.handle('conversa:fila', (_e, id, acao, idFila) => {
  if (typeof idFila !== 'string') return false;
  return acao === 'tirar' ? conversa.tirarDaFila(id, idFila) : acao === 'ja' ? conversa.enviarJaDaFila(id, idFila) : false;
});
// As imagens de uma mensagem da fila (miniaturas no balão dela).
ipcMain.handle('conversa:filaImagens', (_e, id, idFila) => (typeof idFila === 'string' ? conversa.filaImagens(id, idFila) : []));
// Pergunta rápida (/btw): a tela manda só o texto da pergunta. O histórico das perguntas
// anteriores e a conferência da resposta são do motor (conversa.js, pergunta-de-lado.js).
const comLado = (fn) => async (_e, id, ...a) => { try { return await fn(id, ...a); } catch (e) { return { ok: false, erro: String((e && e.message) || e) }; } };
ipcMain.handle('conversa:ladoEstado', comLado((id) => conversa.ladoEstado(id)));
ipcMain.handle('conversa:ladoPerguntar', comLado((id, texto) => conversa.ladoPerguntar(id, texto)));
ipcMain.handle('conversa:ladoParar', comLado((id) => conversa.ladoParar(id)));
ipcMain.handle('conversa:ladoLimpar', comLado((id) => conversa.ladoLimpar(id)));
ipcMain.handle('conversa:responder', (_e, id, reqId, decisao) => conversa.responder(id, reqId, decisao));
ipcMain.handle('conversa:interromper', (_e, id) => conversa.interromper(id));
// Voltar a conversa para antes de uma mensagem: devolve { ok, texto } ou
// { ok: false, erro } (a tela mostra e nada muda).
ipcMain.handle('conversa:voltar', (_e, id, ordemDoFim, texto) => {
  try {
    ajudante.limparAcoes(id);
    return { ok: true, texto: conversa.voltar(id, Number(ordemDoFim) || 0, String(texto || '').slice(0, 20000)) };
  } catch (e) { return { ok: false, erro: e.message }; }
});
// O ✎ com arquivos (plano 7.1). Ensaio: o que voltaria, sem mudar nada. Volta: os arquivos
// (com a cópia de como estão agora guardada antes) e, com escopo 'tudo', a conversa.
ipcMain.handle('conversa:voltarEnsaio', async (_e, id, ordemDoFim, texto) => {
  try { return { ok: true, ...(await conversa.voltarEnsaio(id, Number(ordemDoFim) || 0, String(texto || '').slice(0, 20000))) }; } catch (e) { return { ok: false, erro: e.message }; }
});
ipcMain.handle('conversa:voltarComArquivos', async (_e, id, ordemDoFim, texto, escopo) => {
  try {
    if (escopo === 'tudo') ajudante.limparAcoes(id);
    return { ok: true, ...(await conversa.voltarComArquivos(id, Number(ordemDoFim) || 0, String(texto || '').slice(0, 20000), escopo)) };
  } catch (e) { return { ok: false, erro: e.message }; }
});
ipcMain.handle('conversa:configurar', (_e, id, o) => conversa.configurar(id, o));
// Lista de modelos (modelos.js): a tela recebe a guardada na hora; passada a validade, o app
// pergunta de novo ao Claude por trás e avisa se mudou. Nos testes, só com ORQ_MODELOS_SONDA=1.
const modelos = require('./modelos');
let claudeAntigo = null; // o Claude Code instalado não conhece os modelos novos: { versao, minima, modelos }
const listasDeModelos = () => ({ claude: modelos.lista(), codex: modelos.codex.lista(), claudeAntigo });
async function renovarModelos(sempre = false) {
  if (process.env.ORQ_APP_TESTE === '1' && process.env.ORQ_MODELOS_SONDA !== '1') return;
  const verVersao = async () => {
    const novo = modelos.antigo(await ias.versaoEmUso('claude', conversa.ambienteLimpo(), config.ler().iasCaminhos).catch(() => null));
    if (JSON.stringify(novo) === JSON.stringify(claudeAntigo)) return;
    claudeAntigo = novo;
    enviar('conversa:modelos', listasDeModelos());
  };
  await Promise.all([verVersao(), ...[['claude', modelos], ['codex', modelos.codex]].map(async ([ia, m]) => {
    if (!sempre && !m.velha()) return;
    try { if (await m.atualizar({ comando: ias.comando(ia, config.ler().iasCaminhos), env: conversa.ambienteLimpo() })) enviar('conversa:modelos', listasDeModelos()); } catch { /* fica a lista que havia */ }
  })]);
}
ipcMain.handle('conversa:modelos', () => { renovarModelos(); return listasDeModelos(); });
ipcMain.handle('conversa:reiniciar', (_e, id, porque) => conversa.reiniciar(id, porque === 'login' ? 'login' : undefined));
// Conversa nova: a tela pode escolher a pasta e o motor (janela "Nova conversa"). A pasta é
// conferida no motor (existe, é pasta, caminho de verdade); pasta ruim devolve erro.
ipcMain.handle('conversa:nova', (_e, o) => conversa.nova(o && typeof o === 'object' ? { pasta: typeof o.pasta === 'string' ? o.pasta : null, motor: o.motor === 'codex' ? 'codex' : 'claude' } : {}));
// Cartão de confiança da pasta: 'confiar', 'sem' (abrir sem as configurações do projeto) ou 'cancelar'.
ipcMain.handle('conversa:responderPasta', async (_e, id, escolha) => { try { return await conversa.responderPasta(id, escolha); } catch (e) { return { ok: false, erro: String((e && e.message) || e) }; } });
// Uma pasta como a janela "Nova conversa" mostra: o caminho, como se lê e se o app já a conhece
// (aceita e sem mudança). A pasta pessoal não passa pelo cartão.
const confianca = require('./confianca');
async function pastaParaATela(p, quando = null) {
  const pessoal = p === conversa.PASTA;
  let conhecida = pessoal;
  if (!pessoal) { try { conhecida = !(await confianca.verificar(p)).perguntar; } catch { conhecida = false; } }
  return { pasta: p, exibir: conversa.exibirPasta(p), pessoal, conhecida, quando };
}
ipcMain.handle('conversa:pastas', async () => Promise.all([...conversa.pastasRecentes().map((x) => pastaParaATela(x.pasta, x.quando)), pastaParaATela(conversa.PASTA)]));
ipcMain.handle('conversa:escolherPasta', async () => {
  let p;
  if (process.env.ORQ_APP_E2E === '1') {
    // Nos testes de tela não há janela do sistema: a pasta "escolhida" é a que o teste deixou escrita na casa temporária.
    try { p = fs.readFileSync(path.join(os.homedir(), '.orq-e2e-pasta-escolhida'), 'utf8').trim(); } catch { p = ''; }
  } else {
    const r = await dialog.showOpenDialog(janela, { title: t('Pasta da conversa'), defaultPath: os.homedir(), properties: ['openDirectory'] });
    p = r.canceled ? '' : r.filePaths[0] || '';
  }
  if (!p) return null;
  try { return await pastaParaATela(conversa.pastaDeConversa(p), Date.now()); } catch (e) { return { erro: String((e && e.message) || e) }; }
});
ipcMain.handle('conversa:fechar', (_e, id) => conversa.fechar(id));

// --- comandos do "/" que o app faz (comandos.js, renderer/comandos-tela.js) ----
// Cada um devolve o resultado ou { erro } (a tela mostra o erro no popup).
const comandosApp = require('./comandos-app');
const seguro = (fn) => async (_e, ...a) => { try { return await fn(...a); } catch (e) { return { erro: String((e && e.message) || e) }; } };
// Só os pedidos que os comandos usam: a tela não manda pedido qualquer ao motor.
const CONTROLES = ['get_status', 'get_memory_dialog', 'get_skills_dialog', 'get_hooks_listing', 'export_conversation', 'get_plan',
  'get_workspace_diff', 'submit_feedback', 'stop_task', 'background_tasks', 'get_task_output', 'set_permission_mode', 'mcp_status', 'get_settings'];
const METODOS_CODEX = ['thread/compact/start', 'review/start', 'thread/name/set', 'thread/list', 'thread/archive', 'thread/backgroundTerminals/list',
  'thread/backgroundTerminals/clean', 'mcpServerStatus/list', 'skills/list', 'hooks/list', 'account/rateLimits/read', 'config/read'];
const pastaDa = (id) => { const e = conversa.estadoComando(id); return (e.init && e.init.pasta) || e.info.pasta || conversa.PASTA; };
ipcMain.handle('cmd:controle', seguro((id, subtype, extra = {}) => {
  if (!CONTROLES.includes(subtype)) throw new Error(`pedido não liberado: ${subtype}`);
  // O modo só passa por aqui se for um dos do chip; o Bypass tem caminho próprio (conversa:modo), com as regras dele.
  if (subtype === 'set_permission_mode' && !conversa.MODOS_DO_CHIP.includes(extra && extra.mode)) throw new Error('modo não liberado por este caminho');
  // Pelo definirModo, que tem as travas (ex.: recado de fora na conversa).
  if (subtype === 'set_permission_mode') return conversa.definirModo(id, extra.mode);
  return conversa.controle(id, subtype, extra && typeof extra === 'object' ? extra : {});
}));
// "!" da caixa: o ÚNICO caminho que roda um comando digitado pela pessoa. conversa:mandar e
// conversa:daCaixa nunca interpretam "!" (o texto vai ao motor como texto comum). A tela só
// chama isto no Enter de verdade da caixa, ou no clique de verdade em "Rodar" quando o
// comando tem várias linhas; recado, workflow, atalho e pedido do modelo não chegam aqui.
// Vem desligado: sem a opção ligada nas Configurações, este caminho recusa.
ipcMain.handle('conversa:shell', seguro((id, comando) => {
  if (config.ler().comandoNaCaixa !== true) throw new Error('rodar comando pela caixa está desligado nas Configurações');
  return conversa.rodarShell(id, typeof comando === 'string' ? comando : '');
}));
ipcMain.handle('conversa:shellParar', seguro((id) => ({ parou: conversa.pararShell(id) })));
// "@" da caixa: arquivos sugeridos pelo Claude (só leitura; só com a conversa aberta e parada).
ipcMain.handle('conversa:arquivos', seguro((id, consulta) => conversa.sugerirArquivos(id, typeof consulta === 'string' ? consulta : '')));
// Chip de modo: troca ao vivo; erro (ex.: Bypass onde não pode) volta como { erro }.
ipcMain.handle('conversa:modo', seguro(async (id, modo, ciente) => { await conversa.definirModo(id, modo, { ciente: ciente === true }); return { ok: true }; }));
ipcMain.handle('cmd:codex', seguro((id, metodo, params = {}) => {
  if (!METODOS_CODEX.includes(metodo)) throw new Error(`método não liberado: ${metodo}`);
  return conversa.codexPedir(id, metodo, params && typeof params === 'object' ? params : {});
}));
ipcMain.handle('cmd:estado', seguro((id) => conversa.estadoComando(id)));
ipcMain.handle('cmd:rapido', seguro((id, ligar) => conversa.rapido(id, !!ligar)));
ipcMain.handle('cmd:pastaExtra', seguro((id, p) => ({ pasta: conversa.pastaExtra(id, p) })));
ipcMain.handle('cmd:tirarPastaExtra', seguro((id, p) => ({ tirada: conversa.tirarPastaExtra(id, typeof p === 'string' ? p : '') })));
ipcMain.handle('cmd:threadNova', seguro((id) => conversa.threadNova(id)));
ipcMain.handle('cmd:pausar', seguro((id) => conversa.pausar(id)));
// /exit: fecha só aquela conversa (o app continua); reabrir desfaz.
ipcMain.handle('cmd:encerrar', seguro((id) => ({ ok: conversa.encerrarConversa(id) })));
ipcMain.handle('cmd:reabrir', seguro((id) => ({ ok: conversa.reabrirAnterior(id) })));
ipcMain.handle('cmd:ramificar', seguro(async (id, msg) => ({ id: await conversa.ramificar(id, typeof msg === 'string' ? msg.slice(0, 20000) : '') })));
ipcMain.handle('cmd:retomar', seguro((sessao, motor, titulo) => ({ id: conversa.retomar(sessao, motor, titulo) })));
ipcMain.handle('cmd:memoria', seguro(async (id) => {
  let dialogo = null;
  try { dialogo = await conversa.controle(id, 'get_memory_dialog', {}, 8000); } catch { /* sem resposta: os caminhos conhecidos */ }
  return comandosApp.memoria(pastaDa(id), dialogo);
}));
ipcMain.handle('cmd:lerArquivo', seguro((p) => comandosApp.lerArquivo(p)));
ipcMain.handle('cmd:gravarArquivo', seguro((p, conteudo, mtime) => comandosApp.gravarArquivo(p, conteudo, mtime)));
ipcMain.handle('cmd:keybindings', seguro(() => comandosApp.lerArquivo(comandosApp.keybindings())));
ipcMain.handle('cmd:hooks', seguro(async (id) => {
  let listagem = null;
  try { listagem = await conversa.controle(id, 'get_hooks_listing', {}, 8000); } catch { /* só os dos arquivos */ }
  return { arquivos: comandosApp.hooks(pastaDa(id)), listagem };
}));
ipcMain.handle('cmd:gravarHooks', seguro((id, caminho, texto, confirmado) => comandosApp.gravarHooks(pastaDa(id), caminho, texto, confirmado === true)));
ipcMain.handle('cmd:agentes', seguro((id) => comandosApp.agentes(pastaDa(id))));
ipcMain.handle('cmd:criarAgente', seguro((id, dados) => comandosApp.criarAgente(pastaDa(id), dados || {})));
ipcMain.handle('cmd:custoApagarAgente', seguro((p) => comandosApp.custoApagarAgente(p)));
ipcMain.handle('cmd:apagarAgente', seguro((p, confirmado) => comandosApp.apagarAgente(p, confirmado === true)));
ipcMain.handle('cmd:todos', seguro((id) => {
  const e = conversa.estadoComando(id);
  if (!e.sessao) return { achou: false, itens: [] };
  return comandosApp.todos(conversa.arqTranscript(e.sessao));
}));
ipcMain.handle('cmd:notasVersao', seguro((id) => { const e = conversa.estadoComando(id); return comandosApp.notasVersao(e.init && e.init.versao); }));
ipcMain.handle('cmd:sessoes', seguro(async (id) => {
  const abertas = conversa.lista().map((c) => conversa.estadoComando(c.id).sessao).filter(Boolean);
  // A pasta é a do transcript da sessão atual (o CLI corta nomes longos); sem sessão, a esperada.
  const atual = conversa.arqTranscript(conversa.estadoComando(id).sessao);
  return comandosApp.sessoes(atual ? path.dirname(atual) : conversa.transcriptsDaConversa(id), abertas);
}));
ipcMain.handle('cmd:diffGit', seguro((id) => comandosApp.diffGit(pastaDa(id))));
ipcMain.handle('cmd:salvarTexto', seguro(async (nome, texto) => {
  const r = await dialog.showSaveDialog(janela, { title: t('Salvar a conversa'), defaultPath: path.join(os.homedir(), String(nome || 'conversa.txt').replace(/[/\\]/g, '-')) });
  if (r.canceled || !r.filePath) return { cancelado: true };
  if (fs.existsSync(r.filePath)) throw new Error(`${r.filePath} já existe; escolha outro nome (o app não grava por cima)`);
  return comandosApp.salvarTexto(r.filePath, texto);
}));
// Comando que só existe na tela do terminal: a linha que abre o motor com esta
// conversa e o comando. A tela cola no terminal do app SEM executar.
const aspasShell = (s) => `'${String(s).replace(/'/g, "'\\''")}'`;
ipcMain.handle('cmd:linhaTerminal', seguro((id, comando) => {
  const e = conversa.estadoComando(id);
  const caminhos = config.ler().iasCaminhos;
  const cmd = String(comando || '').replace(/[\r\n]+/g, ' ').trim().slice(0, 2000);
  if (e.motor === 'codex') {
    const bin = aspasShell(ias.comando('codex', caminhos));
    return { linha: e.sessao ? `${bin} fork ${aspasShell(e.sessao)}` : bin, digitar: cmd };
  }
  const bin = aspasShell(ias.comando('claude', caminhos));
  return { linha: `${bin}${e.sessao ? ` --resume ${aspasShell(e.sessao)} --fork-session` : ''} ${aspasShell(cmd)}`, digitar: null };
}));

// --- configurações --------------------------------------------------------
// A tela só lê o que precisa para desenhar; grava só a aparência.
// A tela lê a configuração como está escrita (sem expandir ~) e grava
// chave por chave; o processo principal valida antes de gravar.
ipcMain.handle('config:ler', () => ({ ...config.cru(), arquivo: config.ARQ }));
ipcMain.handle('config:gravar', (_e, mudancas) => {
  const { ok, recusado } = config.validar(mudancas);
  if (Object.keys(ok).length) config.gravar(ok);
  if (ok.pastasNotas) enviar('notas:pastasMudaram');
  if (ok.idioma || ok.tema || ok.destaque) ajudante.atualizarAparencia(); // o ajudante segue o idioma e o tema
  if (typeof ok.canalSegurar === 'boolean') {
    conversa.acertarPresas();
    if (!ok.canalSegurar && recados.soltarSegurados()) cicloRecados();
  }
  if (ok.freioOrquestrador === false && recados.soltarFreioOrquestrador()) cicloRecados();
  if (celular && Object.keys(ok).some((k) => /^celular/.test(k))) celular.ligar();
  return { ...config.cru(), arquivo: config.ARQ, recusado };
});

// --- celular (celular-servidor.js) ----------------------------------------
// Uma página para o celular, servida só no Wi-Fi, com o que espera por você. Responde pelo
// mesmo caminho do bichinho (ajudante.resolver); o "!" do celular roda pelo mesmo caminho do
// "!" da caixa (conversa.rodarShell), na conversa do orquestrador. Cada parte tem a sua chave
// nas Configurações, e tudo vem desligado.
let celular = null;
function ligarCelular() {
  celular = require('./celular-servidor').criar({
    ajustes: () => { const c = config.ler(); return { ligado: c.celularLigado === true, responder: c.celularResponder === true, comandos: c.celularComandos === true, conversar: c.celularConversar === true, porta: c.celularPorta }; },
    conversas: () => conversa.lista(),
    // Mensagem do celular: o mesmo caminho da caixa de texto do app (fila se estiver trabalhando).
    mandar: (id, texto, imagens) => {
      ajudante.limparAcoes(id);
      const imgs = (Array.isArray(imagens) ? imagens : []).filter((i) => i && TIPOS_IMAGEM.includes(i.tipo) && typeof i.dados === 'string' && i.dados.length < 7_000_000).slice(0, 6);
      const t = typeof texto === 'string' ? texto.trim() : '';
      if (!t && !imgs.length) return false;
      return conversa.daCaixa(id, t, imgs, null, {});
    },
    interromper: (id) => conversa.interromper(id),
    pendencias: () => ajudante.atuaisLista(),
    responder: (id, r) => ajudante.resolver({ id, ...r }),
    eventos: (id) => conversa.eventos(id),
    rodar: (comando, conversaId) => {
      const id = conversaId || (conversa.lista().find((c) => c.orquestrador) || {}).id;
      if (!id) throw new Error('Abra o orquestrador no app do computador primeiro.');
      return { conversa: id, id: conversa.rodarShell(id, comando).id };
    },
    shell: (id, shId) => { try { return (conversa.eventos(id) || []).find((e) => e.tipo === 'shell' && e.id === shId) || null; } catch { return null; } },
    parar: (id) => { try { return conversa.pararShell(id); } catch { return false; } },
    aparencia: () => ({ visual: ajudante.ler().visual, tema: config.ler().tema }),
    appEmFoco: () => !!(janela && !janela.isDestroyed() && janela.isFocused()),
    mudou: (e) => enviar('celular:estado', e),
    desligarSozinho: () => config.gravar({ celularLigado: false }),
  }, process.env.ORQ_APP_E2E === '1' && process.env.ORQ_CELULAR_LOCAL === '1' ? { endereco: '127.0.0.1', portaFixa: 0, esperaAviso: 300 } : {});
  daTelaCelular = celular.daTela;
  celular.ligar();
}
ipcMain.handle('celular:estado', () => (celular ? celular.estado() : null));
ipcMain.handle('celular:codigo', seguro(() => celular.novoCodigo()));
ipcMain.handle('celular:esquecer', seguro((id) => ({ ok: celular.esquecer(String(id || '')) })));

// --- IAs conectadas (CLIs no PATH) ----------------------------------------
// O resultado fica 1 min guardado; "Detectar de novo" passa forcar. Volta
// junto a IA que de fato roda (escolhida não suportada = Claude).
ipcMain.handle('ias:listar', async (_e, forcar) => {
  const c = config.ler();
  const lista = await ias.listar({ env: conversa.ambienteLimpo(), forcar: forcar === true, caminhos: c.iasCaminhos });
  return { ias: lista, orquestrador: ias.efetiva(c.iaOrquestrador, lista), agentes: ias.efetiva(c.iaAgentes, lista) };
});
// "Escolher…" no cartão de uma IA: a janela de abrir arquivo do sistema.
// Só devolve o caminho; quem grava é a tela, por config:gravar (que valida).
ipcMain.handle('ias:escolherCaminho', async (_e, id) => {
  const cand = ias.CANDIDATOS.find((x) => x.id === id);
  if (!cand) return null;
  const atual = ias.caminhoEscolhido(id, config.ler().iasCaminhos);
  const r = await dialog.showOpenDialog(janela, {
    title: `Executável do ${cand.nome}`,
    defaultPath: atual ? path.dirname(atual) : os.homedir(),
    properties: ['openFile', 'showHiddenFiles', 'dontAddToRecent'],
  });
  return r.canceled || !r.filePaths[0] ? null : r.filePaths[0];
});

// --- tópicos (coluna da direita) -------------------------------------------
// O orquestrador mexe pelo bin/orq-topico; a tela, por aqui. Erro volta como
// { erro } para a tela mostrar, em vez de estourar no invoke.
const pelaTela = (fn) => (_e, ...a) => { try { return { topicos: (fn(...a), topicos.ler()) }; } catch (e) { return { erro: e.message }; } };
// Onde a nota de uma demanda está na aba Notas ({ i, rel }) para o painel abrir.
ipcMain.handle('topicos:nota', (_e, id) => {
  try {
    const o = topicos.ondeNota(id);
    if (!o) return { erro: 'esta demanda ainda não tem nota (só as aprovadas têm)' };
    if (!fs.existsSync(o.abs)) return { erro: `a nota ${o.arquivo} não está na pasta Demandas` };
    const l = notas.localizar(o.abs);
    return l || { erro: 'a pasta Demandas não está dentro de uma pasta de notas' };
  } catch (e) { return { erro: e.message }; }
});
ipcMain.handle('topicos:lista', () => { try { return { topicos: topicos.ler() }; } catch (e) { return { topicos: null, erro: e.message }; } });
ipcMain.handle('topicos:abrir', pelaTela((o) => topicos.abrir(o || {})));
ipcMain.handle('topicos:item', pelaTela((id, txt) => topicos.item(id, txt)));
ipcMain.handle('topicos:marcar', pelaTela((id, item, feito) => topicos.marcar(id, item, feito)));
ipcMain.handle('topicos:estado', pelaTela((id, e) => topicos.estado(id, e)));
// Pela tela, o segundo clique já foi a confirmação: conclui mesmo com item aberto.
ipcMain.handle('topicos:concluir', pelaTela((id) => topicos.concluir(id, { mesmoAssim: true })));
ipcMain.handle('topicos:resumo', pelaTela((id, txt) => topicos.resumo(id, txt)));
// Apagar pelo painel, em dois tempos (apagar.js, 1ª ligação): prepararApagar
// mede o que some e devolve um comprovante; apagar só vale com ele (para
// aquela demanda, uma vez, por pouco tempo, e com a nota como estava na
// medição). O orq-topico não passa por aqui: ele só deixa o pedido na demanda.
const apagarBase = require('./apagar');
const apagar = apagarBase.criar({
  lixeira: (abs) => shell.trashItem(abs),
  // Consultado a cada apagar: o que é do orquestrador e o app nunca apaga.
  protegidos: async () => {
    const pastaDem = topicos.pastaDemandas();
    return apagarBase.protegidosDoApp({ pastaNotas: pastaDem ? path.dirname(pastaDem) : null, pastaDemandas: pastaDem });
  },
});
const apagarDemanda = require('./apagar-demanda').criar({ apagar, topicos });
// --- conversas anteriores (anteriores.js, apagar-conversa.js; planos 3.2 e 3.3) -----------
// A tela lista, reabre, arquiva e apaga. Apagar é em dois tempos (o custo antes), vai para a
// lixeira do sistema e recusa a conversa aberta e a do orquestrador.
const anteriores = require('./anteriores');
const apagarConversa = require('./apagar-conversa').criar({
  apagar,
  conversas: { listar: () => anteriores.listar(), raiz: () => anteriores.pastaProjetos(), emUso: () => conversa.sessoesEmUso(), doOrquestrador: () => conversa.sessoesDoOrquestrador(),
    apagada: (sessao) => anteriores.desarquivar(sessao) },
});
const comErro = (fn) => async (_e, ...a) => { try { return await fn(...a); } catch (e) { return { erro: String((e && e.message) || e) }; } };
ipcMain.handle('anteriores:listar', comErro(async () => ({ conversas: await conversa.anterioresDaTela() })));
ipcMain.handle('anteriores:reabrir', comErro((sessao) => conversa.reabrirDeAnteriores(sessao)));
ipcMain.handle('anteriores:arquivar', comErro(async (sessao, sim) => ({ ok: await conversa.marcarArquivada(sessao, sim === true) })));
ipcMain.handle('anteriores:prepararApagar', comErro((sessao) => apagarConversa.preparar(sessao)));
ipcMain.handle('anteriores:cancelarApagar', (_e, comprovante) => { try { return apagarConversa.cancelar(comprovante); } catch { return false; } });
ipcMain.handle('anteriores:apagar', comErro((sessao, comprovante) => apagarConversa.executar(sessao, comprovante)));
// O ⋯ de cada conversa na lista: arquivar (sai da lista, fica em Anteriores) e renomear.
ipcMain.handle('conversa:arquivar', comErro((id) => conversa.arquivarConversa(id)));
// "Carregar as anteriores": a página de mensagens que vem antes das que a conversa reaberta mostra.
ipcMain.handle('conversa:carregarAnteriores', comErro((id) => conversa.carregarAnteriores(id)));
// O ↑ e o Ctrl+R da caixa: o que a pessoa já escreveu nas conversas guardadas daquela pasta. Só vai para a caixa de mensagem.
ipcMain.handle('conversa:promptsAnteriores', async (_e, id) => { try { return await conversa.promptsAnteriores(id); } catch { return []; } });
// Escrever a mensagem no editor de texto do computador (o Ctrl+G do terminal). O arquivo é do
// app (editor-de-texto.js); a tela só manda o texto da caixa e recebe o que a pessoa salvou.
// Nos testes de tela nenhum programa de fora abre: o teste escreve no arquivo, como o editor faria.
const editorDeTexto = require('./editor-de-texto').criar({
  pasta: path.join(os.homedir(), '.cache', 'orq-app', 'editor'),
  abrir: (arquivo) => (process.env.ORQ_APP_E2E ? Promise.resolve('') : shell.openPath(arquivo)),
  aoMudar: (texto) => enviar('editor:mudou', texto),
});
ipcMain.handle('editor:comecar', (_e, texto) => editorDeTexto.comecar(texto));
ipcMain.handle('editor:terminar', () => editorDeTexto.terminar());
ipcMain.handle('editor:estado', () => editorDeTexto.estado());

// Ditado: falar em vez de escrever (ditado.js). O microfone é lido aqui, o som vai para o motor de
// voz deste computador e só o texto chega à tela, na caixa de mensagem; quem envia é a pessoa.
// Nos testes de tela o motor e o microfone são programas de mentira (ORQ_DITADO_MOTOR e
// ORQ_DITADO_CAPTURA); sem eles o ditado não liga: um teste nunca abre o microfone de verdade.
const pecasDoDitado = require('./ditado');
const ditado = pecasDoDitado.criar({
  motor: pecasDoDitado.motorDeVerdade({ transcricao: require('./transcricao'), config, emTeste: process.env.ORQ_APP_E2E === '1' }),
  capturar: () => pecasDoDitado.capturarMicrofone({ aparelho: () => require('./reuniao-pecas').aparelho('voce'), emTeste: process.env.ORQ_APP_E2E === '1' }),
  aoEvento: (e) => enviar('ditado:evento', e),
  semFalaMs: Number(process.env.ORQ_DITADO_SEM_FALA_MS) || 60000,
});
const comDitado = (fn) => async (_e, ...a) => { try { return { ok: true, ...(await fn(...a)) }; } catch (e) { return { erro: String((e && e.message) || e) }; } };
ipcMain.handle('ditado:comecar', comDitado((contexto) => ditado.comecar({ contexto: typeof contexto === 'string' ? contexto : '' })));
ipcMain.handle('ditado:parar', comDitado(() => ditado.parar()));
ipcMain.handle('ditado:largar', comDitado(async () => ditado.largar()));
ipcMain.handle('ditado:cortar', comDitado(async (contexto) => ditado.cortar(typeof contexto === 'string' ? contexto : '')));
ipcMain.handle('ditado:estado', () => ditado.estado());
ipcMain.handle('conversa:renomear', comErro((id, titulo) => ({ titulo: conversa.renomear(id, titulo) })));
// O pedido de apagar veio do orquestrador: ele fica sabendo do que o usuário decidiu.
const avisarDecisao = (t, acao) => { try { topicos.avisarOrquestrador(conversa, t, acao); } catch { /* o aviso é extra; a decisão já está feita */ } };
ipcMain.handle('topicos:prepararApagar', async (_e, id) => { try { return await apagarDemanda.preparar(id); } catch (e) { return { erro: e.message }; } });
ipcMain.handle('topicos:cancelarApagar', (_e, comprovante) => { try { return apagarDemanda.cancelar(comprovante); } catch { return false; } });
// Devolve onde a nota estava, para a aba Notas fechá-la se estiver aberta
// (senão salvar a recriaria).
ipcMain.handle('topicos:apagar', async (_e, id, comprovante) => {
  try {
    const o = topicos.ondeNota(id);
    const fechar = o ? notas.localizar(o.abs) : null;
    const antes = topicos.ler().find((x) => x.id === String(id));
    const r = await apagarDemanda.executar(id, comprovante);
    if (r.erro) return { erro: r.erro };
    if (antes && antes.pedidoApagar) avisarDecisao(r.demanda, 'apagado');
    return { topicos: topicos.ler(), fechar };
  } catch (e) { return { erro: e.message }; }
});
ipcMain.handle('topicos:manter', (_e, id) => {
  try {
    const antes = topicos.ler().find((x) => x.id === String(id));
    const t = topicos.manter(id);
    if (antes && antes.pedidoApagar) avisarDecisao(t, 'mantido');
    return { topicos: topicos.ler() };
  } catch (e) { return { erro: e.message }; }
});
ipcMain.handle('topicos:reconsiderar', pelaTela((id) => topicos.reconsiderar(id)));
// Aprovar/recusar a sugestão do orquestrador: grava e avisa a conversa dele
// por trás (só se estiver viva; senão ele vê no próximo orq-topico listar).
const decidirTopico = (fn, acao) => (_e, ...a) => {
  try {
    const t = fn(...a);
    try { topicos.avisarOrquestrador(conversa, t, acao); } catch { /* o aviso é extra; a decisão já está gravada */ }
    return { topicos: topicos.ler() };
  } catch (e) { return { erro: e.message }; }
};
ipcMain.handle('topicos:aprovar', decidirTopico((id, titulo) => topicos.aprovar(id, { titulo }), 'aprovado'));
ipcMain.handle('topicos:recusar', decidirTopico((id) => topicos.recusar(id), 'recusado'));
let pararTopicos = null;

// --- recados (agentes ↔ orquestrador) e memória dos projetos ---------------
// A cada 3 s: recolhe o que os agentes deixaram em .orq/recados/saida/ (só
// chama o coletor, que é caro, quando há recado esperando) e entrega os novos
// ao orquestrador, se ele estiver vivo. A tela recebe a lista quando o
// registro muda (inclusive pelo bin/orq-recado).
let marcaRecados = 0;
let ultimoQuadro = 0;
let cicloRecadosRodando = false;
let cicloRecadosDeNovo = false; // pediram de novo enquanto rodava (ex.: acabou de decidir um recado)
async function cicloRecados() {
  if (cicloRecadosRodando) { cicloRecadosDeNovo = true; return; }
  cicloRecadosRodando = true;
  try {
    const ps = coletor.projetos();
    const esperando = ps.some((p) => { try { return fs.readdirSync(path.join(p.dir, '.orq', 'recados', 'saida')).some((f) => f.endsWith('.json')); } catch { return false; } });
    // Agentes abertos: do último retrato se tiver menos de 10 s; senão, um
    // novo (o coletor divide a leitura em voo com a tela e com o laço de 5 s).
    const { frentes } = await medidor.medir('estado', () => coletor.estado({ maxIdade: 10000 }));
    const obterFrentes = () => frentes;
    if (esperando) recados.recolher(ps, obterFrentes());
    recados.entregar(conversa, obterFrentes);
    // Quadro de quem está aberto e das vezes abertas, a cada 15 s.
    // A cada 15 s: o script em todo agente aberto, a memória igual entre as
    // cópias do mesmo projeto e o quadro de quem está aberto.
    if (Date.now() - ultimoQuadro > 15000) {
      ultimoQuadro = Date.now();
      recados.instalarNosAgentes(obterFrentes());
      recados.sincronizarMemoria(recados.gruposDeMemoria(ps, config.ler().memoriaGrupos));
      recados.escreverQuadros(ps, obterFrentes());
    }
    let m = 0;
    try { m = fs.statSync(recados.arquivoLog()).mtimeMs; } catch { /* ainda sem recado */ }
    try { m += fs.statSync(recados.arquivoVezes()).mtimeMs; } catch { /* ainda sem vez passada */ }
    if (m !== marcaRecados) { marcaRecados = m; enviar('recados:mudou', recados.ler()); }
  } catch (e) { console.error('[recados]', e.message); } finally { cicloRecadosRodando = false; if (cicloRecadosDeNovo) { cicloRecadosDeNovo = false; cicloRecados(); } }
}
setInterval(cicloRecados, 3000);

// Pedidos avulsos: até 2 rodando ao mesmo tempo, cada um num container
// descartável. O que estava rodando quando o app fechou vira "falhou".
try { recados.largarRodando(); } catch (e) { console.error('[avulso]', e.message); }
const rodandoAvulso = new Set();
function cicloAvulsos() {
  if (process.env.ORQ_APP_E2E) return; // testes de tela não sobem container
  let fila;
  try { fila = recados.pedidosNaFila(); } catch { return; }
  for (const p of fila) {
    if (rodandoAvulso.size >= 2) break;
    if (rodandoAvulso.has(p.id)) continue;
    const proj = coletor.projetos().find((x) => x.alvo === p.para.alvo);
    if (!proj) { recados.concluirPedido(p.id, { ok: false, erro: `projeto não encontrado: ${p.para.alvo}` }); continue; }
    rodandoAvulso.add(p.id);
    recados.marcarRodando(p.id);
    avulso.rodar({ id: p.id, dir: proj.dir, motor: p.para.motor, texto: p.texto, escrever: p.escrever, modelo: p.modelo, nota: p.nota })
      .catch((e) => ({ ok: false, erro: e.message }))
      .then((res) => { try { recados.concluirPedido(p.id, res); } finally { rodandoAvulso.delete(p.id); cicloRecados(); } });
  }
}
setInterval(cicloAvulsos, 3000);
ipcMain.handle('recados:decidir', (_e, id, aprovar, nota, texto) => { try { recados.decidir(id, !!aprovar, nota, typeof texto === 'string' ? texto : null); cicloRecados(); cicloCanal(); return { ok: true }; } catch (e) { return { erro: e.message }; } });

// --- canal entre orquestradores de computadores diferentes (canal.js) ---------
// A cada 3 s: (re)liga a escuta quando a configuração muda e publica o que o
// usuário aprovou. Falha de rede tenta de novo com espera crescente; recusa do
// servidor (token, permissão, tamanho) vira "falhou" e o orquestrador fica sabendo.
let canalEscuta = null;
let canalChave = null;
let canalSituacao = { conectado: false, erro: null };
const canalTentativas = new Map(); // id → { n, depois }
const canalEnviando = new Set();
const canalBaixando = new Set();
const canalBaixaTentativas = new Map(); // id do recado → { n, depois }
function situacaoCanal() {
  const a = canal.ajustes(config.ler());
  return { anexoDias: a.anexoDias, anexoMaxMB: Math.round((a.anexoMax / 1048576) * 10) / 10, ativo: a.ativo, pronto: a.pronto, falta: a.falta, servidor: a.host, minhaCaixa: a.minhaCaixa, contatos: a.contatos,
    aprovarEnvio: a.aprovarEnvio, conectado: !!(canalEscuta && canalSituacao.conectado), erro: canalEscuta ? canalSituacao.erro : null };
}
// Como o recado entra: com a configuração do momento, não a de quando a escuta começou.
function entradaDoCanal(m) { const a = canal.ajustes(config.ler()); return { direto: !a.segurar, confiavel: canal.deConfianca(m, a) }; }
function cicloCanal() {
  try {
    const a = canal.ajustes(config.ler());
    // A chave muda com servidor, caixa ou token (o token só entra resumido).
    const chave = a.pronto && a.minhaCaixa ? `${a.host}|${a.minhaCaixa}|${require('crypto').createHash('sha256').update(a.token).digest('hex').slice(0, 12)}` : null;
    if (chave !== canalChave) {
      if (canalEscuta) canalEscuta.parar();
      canalEscuta = null; canalChave = chave; canalSituacao = { conectado: false, erro: null };
      if (chave) {
        canalEscuta = canal.escutar(a, {
          aoChegar: (m) => { if (recados.recebidoExterno(m, canal.remetente(m, a.contatos), entradaDoCanal(m))) cicloRecados(); },
          aoEstado: (e) => { canalSituacao = e; enviar('canal:estado', situacaoCanal()); },
        });
      }
      enviar('canal:estado', situacaoCanal());
    }
    // Envio que o usuário mandou fazer: o trecho citado tem de estar na
    // última mensagem que ele digitou na conversa do orquestrador, citando o
    // contato pelo nome ou pela caixa.
    for (const r of recados.conferindoExternos()) recados.conferirAutorizacao(r.id, conversa.mensagemQueAutoriza(r.autorizadoPor, { contato: r.para }));
    baixarAnexosPendentes(a);
    const fila = recados.externosNaFila();
    // Recado esperando aprovação: quem avisa é o bichinho (pendências) e o
    // cartão na conversa; sem notificação do sistema (pedido de 2026-11-13).
    if (!fila.length) return;
    for (const r of fila) {
      if (canalEnviando.has(r.id)) continue;
      const tent = canalTentativas.get(r.id) || { n: 0, depois: 0 };
      if (Date.now() < tent.depois) continue;
      if (!a.pronto) { recados.adiarExterno(r.id, `canal sem configuração: ${a.falta || 'falta caixa ou contato'}`); canalTentativas.set(r.id, { n: tent.n, depois: Date.now() + 30000 }); continue; }
      if (!a.contatos.some((c) => c.caixa === r.para.caixa)) { recados.concluirExterno(r.id, { ok: false, erro: `${r.para.nome} não está mais nos contatos do canal` }); continue; }
      const problema = canal.problemaDoTexto(r.texto);
      if (problema) { recados.concluirExterno(r.id, { ok: false, erro: problema }); continue; }
      canalEnviando.add(r.id);
      // Com anexo: um envio por arquivo, lido da cópia aprovada (conferida e sem metadados de novo).
      (r.anexos && r.anexos.length
        ? canal.publicarComAnexos(a, { caixa: r.para.caixa, texto: r.texto, titulo: r.titulo, id: r.id, anexos: r.anexos, desde: r.enviados || 0, aoEnviar: (n) => recados.anexoEnviado(r.id, n) })
        : canal.publicar(a, { caixa: r.para.caixa, texto: r.texto, titulo: r.titulo }))
        .then(() => { canalTentativas.delete(r.id); recados.concluirExterno(r.id, { ok: true }); })
        .catch((e) => {
          const definitivo = e.status && e.status !== 429 && e.status < 500;
          if (definitivo || tent.n >= 20) { canalTentativas.delete(r.id); recados.concluirExterno(r.id, { ok: false, erro: e.message }); return; }
          canalTentativas.set(r.id, { n: tent.n + 1, depois: Date.now() + Math.min(5000 * 2 ** tent.n, 10 * 60 * 1000) });
          recados.adiarExterno(r.id, `não saiu ainda (${e.message}); tento de novo sozinho`);
        })
        .finally(() => { canalEnviando.delete(r.id); cicloRecados(); });
    }
  } catch (e) { console.error('[canal]', e.message); }
}
// Anexo que chegou: baixa para a pasta de anexos (fora da lista de tipos ou do
// limite, ou link de outro servidor, é recusado). Erro de rede tenta de novo
// com espera crescente; o resto (expirou, grande demais, tipo errado) é final.
// O recado só vai ao orquestrador depois, dizendo o que houve.
function baixarAnexosPendentes(a) {
  if (!a.pronto) return;
  for (const r of recados.anexosParaBaixar()) {
    if (canalBaixando.has(r.id)) continue;
    const tent = canalBaixaTentativas.get(r.id) || { n: 0, depois: 0 };
    if (Date.now() < tent.depois) continue;
    canalBaixando.add(r.id);
    canal.baixarAnexo(a, { name: r.anexo.nome, size: r.anexo.tamanho, expires: r.anexo.expira, url: r.anexo.url })
      .then((res) => {
        if (res.ok) { canalBaixaTentativas.delete(r.id); recados.anexoBaixado(r.id, res); return; }
        if (res.definitivo || tent.n >= 4) { canalBaixaTentativas.delete(r.id); recados.anexoFalhou(r.id, res.erro); return; }
        canalBaixaTentativas.set(r.id, { n: tent.n + 1, depois: Date.now() + 10000 * 2 ** tent.n });
      })
      .catch((e) => recados.anexoFalhou(r.id, `não consegui baixar o anexo (${e.message})`))
      .finally(() => { canalBaixando.delete(r.id); cicloRecados(); });
  }
}
setInterval(cicloCanal, 3000);
// Miniatura de imagem (aba Recados, cartão da conversa e balão do bichinho): lida do arquivo
// LOCAL (a cópia que sai, ou o anexo já baixado), conferida pelos bytes e pelo tamanho e
// decodificada de verdade (nativeImage): se não dá para montar, devolve null e o lugar
// mostra "abra na aba Recados para ver" em vez de aprovar às cegas. O caminho vem do
// registro, nunca da tela; nada remoto é carregado.
const miniCache = new Map(); // arquivo|largura|hash → data:
function miniaturaReduzida(arquivo, max, largura) {
  const lido = require('./canal-anexo').lerArquivo(arquivo, { max });
  if (lido.erro || !require('./canal-anexo').ehImagem(lido.tipo)) return null;
  const chave = `${arquivo}|${largura}|${require('crypto').createHash('sha1').update(lido.buf).digest('hex')}`;
  if (miniCache.has(chave)) return miniCache.get(chave);
  let url = null;
  try {
    let img = nativeImage.createFromBuffer(lido.buf);
    if (!img.isEmpty()) {
      if (img.getSize().width > largura) img = img.resize({ width: largura, quality: 'good' });
      url = img.toDataURL();
    }
  } catch { url = null; }
  if (miniCache.size > 60) miniCache.clear();
  miniCache.set(chave, url);
  return url;
}
ipcMain.handle('recados:anexo', (_e, id, i) => {
  try {
    const r = recados.ler(5000).find((x) => x.id === id && x.canal);
    if (!r) return null;
    const a = canal.ajustes(config.ler());
    const alvo = Number.isInteger(i) ? (r.anexos || [])[i] : (r.anexo && r.anexo.estado === 'ok' ? { arquivo: r.anexo.caminho } : null);
    if (!alvo || !alvo.arquivo) return null;
    return { dataUrl: miniaturaReduzida(alvo.arquivo, a.anexoMax, 640) };
  } catch { return null; }
});
// Os anexos recebidos ficam na pasta padrão do app e NÃO são apagados (depois de alguns dias
// do servidor são a única cópia). O botão da aba Recados abre essa pasta.
ipcMain.handle('recados:pasta-anexos', () => {
  try {
    const a = canal.ajustes(config.ler());
    const dir = a.pastaAnexos || require('./canal-anexo').pastaRecebidos();
    require('./canal-anexo').pastaPrivada(dir);
    if (!process.env.ORQ_APP_E2E) shell.openPath(dir);
    return { pasta: dir };
  } catch (e) { return { erro: e.message }; }
});
ipcMain.handle('canal:estado', () => situacaoCanal());
ipcMain.handle('recados:lista', () => recados.ler());
ipcMain.handle('recados:vezes', () => recados.lerVezes());
// "Enviar mesmo assim" num recado para fora que foi negado (a tela já pediu a confirmação).
ipcMain.handle('recados:voltarAtras', (_e, id) => { try { recados.voltarAtrasExterno(id); cicloRecados(); cicloCanal(); return { ok: true }; } catch (e) { return { erro: e.message }; } });
ipcMain.handle('recados:liberar', (_e, id) => { try { recados.liberar(id); cicloRecados(); return { ok: true }; } catch (e) { return { erro: e.message }; } });
ipcMain.handle('recados:projetos', () => coletor.projetos().map((p) => ({ alvo: p.alvo, notas: recados.memoria(p.dir, { max: 1000 }).length })));
ipcMain.handle('recados:memoria', (_e, alvo) => {
  const p = coletor.projetos().find((x) => x.alvo === alvo);
  return p ? recados.memoria(p.dir) : [];
});

// --- dados ---------------------------------------------------------------
// O que espera o usuário: permissões e pedidos dos agentes (fila) e
// perguntas das conversas do app. O ajudante vem avisar das novas.
// Anexos do recado para o balão do bichinho: miniatura pequena de cada imagem (null = não deu
// para montar: o balão manda abrir a aba Recados e não oferece Aprovar) e o aviso do link.
function itemAnexos(r) {
  if (!r.anexos || !r.anexos.length || r.estado !== 'aguardando') return {};
  const a = canal.ajustes(config.ler());
  const ca = require('./canal-anexo');
  return { anexos: r.anexos.map((x) => ({ nome: x.nome, tipo: x.tipo, bytes: x.bytes, imagem: ca.ehImagem(x.tipo), dataUrl: ca.ehImagem(x.tipo) ? miniaturaReduzida(x.arquivo, a.anexoMax, 480) : null })),
    avisoAnexo: { dias: a.anexoDias, mb: Math.round((a.anexoMax / 1048576) * 10) / 10 } };
}
function verPendencias(r) {
  const lista = [
    ...r.fila.map((p) => ({
      id: `fila:${p.emp}:${p.proj}:${p.id}`,
      texto: p.tipo === 'permissao' ? `Um agente (${p.proj}) quer usar ${p.ferramenta}` : `Pedido ao servidor de ${p.proj}`,
      // Permissão de agente: dá para responder direto no ajudante.
      item: p.tipo === 'permissao' ? { tipo: 'agente', quem: `Agente de ${p.proj}`, emp: p.emp, proj: p.proj, id: p.id, ferramenta: p.ferramenta, comando: p.entrada?.command || p.entrada?.file_path || null, descricao: p.entrada?.description || null } : null,
    })),
    // A pergunta inteira (com as opções) ou o pedido de permissão; a de
    // resposta secreta só avisa (ajudante.pendenciaDeConversa).
    ...conversa.lista().filter((c) => c.pedidos > 0).flatMap((c) => conversa.pedidos(c.id).map((p) => ajudante.pendenciaDeConversa(c, p))),
    // O que espera aprovação na aba Recados (recado para fora, pedido avulso
    // que pede escrita): o bichinho traz, e dá para decidir ali mesmo.
    ...recados.ler(1000).filter((r) => r.estado === 'aguardando').map((r) => ({
      id: `aprovar:${r.id}`,
      texto: r.canal ? `Recado para ${r.para.nome} espera você aprovar` : `Pedido ao ${r.para.nome} espera você aprovar`,
      item: { tipo: 'aprovacao', recado: r.id, canal: !!r.canal, quem: r.para.nome, titulo: r.titulo || null, texto: String(r.texto || '').slice(0, 1500), motivo: r.motivo || null, ...itemAnexos(r) },
    })),
  ];
  ajudante.pendencias(lista);
  if (celular) celular.pendencias(ajudante.atuaisLista());
}
let ultimoEstado = 0;
medidor.iniciar();
// Só nos testes de tela: o teste de desempenho lê e zera o medidor.
if (process.env.ORQ_APP_E2E === '1') {
  ipcMain.handle('diag:laco', (_e, zerar) => { if (zerar) medidor.reiniciar(); return medidor.fotografia(); });
}
ipcMain.handle('estado', async () => {
  const r = await medidor.medir('estado', () => coletor.estado());
  ultimoEstado = Date.now();
  avisarNovidades(r);
  verPendencias(r);
  return r;
});
// Com a janela minimizada a tela quase não pergunta o estado: aí o processo
// principal confere sozinho, para o ajudante não perder pendência.
setInterval(async () => { if (Date.now() - ultimoEstado > 8000) { try { verPendencias(await medidor.medir('estado', () => coletor.estado())); } catch { /* tenta de novo */ } } }, 5000);

// Ajudante (bichinho fora do app).
ipcMain.handle('pet:prefs', () => ({ ...ajudante.ler(), fora: ajudante.estaFora() }));
ipcMain.handle('pet:gravarVisual', (_e, v) => ajudante.gravarVisual(v));
ipcMain.handle('pet:gravarPrefs', (_e, p) => ajudante.gravar({ avisarFora: p.avisarFora !== false }));
ipcMain.handle('pet:chamar', (_e, o) => { ajudante.chamar(o || {}); return true; });
ipcMain.handle('pet:passear', () => { ajudante.passear(); return true; });
ipcMain.handle('pet:recolher', () => { ajudante.recolher(); return true; });
ipcMain.handle('pet:instalarAtalho', () => ajudante.instalarAtalho());
ipcMain.handle('pet:atalhoInstalado', () => ajudante.atalhoInstalado());
ipcMain.handle('espelho', (_e, pane) => coletor.espelho(pane));
ipcMain.handle('anotacoes', () => coletor.anotacoes());
ipcMain.handle('ler-nota', (_e, qual) => coletor.lerNota(qual));
ipcMain.handle('responder', (_e, emp, proj, id, decisao) => coletor.responder(emp, proj, id, decisao));

// Abre o terminal de verdade de uma frente numa janela do sistema; true só
// quando um terminal abriu de fato (terminal-externo.js).
ipcMain.handle('abrir-terminal', (_e, sessao) => terminalExterno.abrir(sessao));
// Caminho clicado na conversa: pasta abre no explorador; arquivo aparece
// selecionado na pasta dele (nunca é aberto nem executado).
// Nome sem caminho completo é procurado, nesta ordem: pasta da conversa,
// pastas dos caminhos citados na mesma mensagem, Downloads, Área de Trabalho
// e pasta pessoal.
ipcMain.handle('abrir-caminho', (_e, p, onde = {}) => {
  if (typeof p !== 'string' || !p) return false;
  const home = os.homedir();
  const expandir = (x) => String(x).replace(/^~(?=$|\/)/, home);
  const candidatos = [];
  if (/^(~|\/)/.test(p)) candidatos.push(path.resolve(expandir(p)));
  else {
    const bases = [];
    if (onde && typeof onde.pasta === 'string' && path.isAbsolute(expandir(onde.pasta))) bases.push(expandir(onde.pasta));
    for (const d of (onde && Array.isArray(onde.dicas) ? onde.dicas.slice(0, 20) : [])) {
      if (typeof d !== 'string') continue;
      const abs = path.resolve(expandir(d));
      try { bases.push(fs.statSync(abs).isDirectory() ? abs : path.dirname(abs)); } catch { bases.push(path.dirname(abs)); }
    }
    // getPath cai na pasta pessoal se a pasta não existia ao abrir; por isso o nome fixo também.
    for (const nome of ['downloads', 'desktop']) { try { bases.push(app.getPath(nome)); } catch { /* sem a pasta */ } }
    bases.push(path.join(home, 'Downloads'), path.join(home, 'Desktop'), home);
    for (const b of [...new Set(bases)]) candidatos.push(path.resolve(b, p));
  }
  for (const abs of candidatos) {
    let st;
    try { st = fs.statSync(abs); } catch { continue; }
    // Nos testes de tela não abre o explorador de verdade; devolve onde achou.
    if (!process.env.ORQ_APP_E2E) { if (st.isDirectory()) shell.openPath(abs); else shell.showItemInFolder(abs); }
    return abs;
  }
  return false;
});
// Link de nota ou da conversa (Ctrl+clique): só http/https, no navegador do
// sistema. Link com usuário e senha embutidos (https://a:b@host) nunca abre.
// Nos testes de tela não abre o navegador de verdade.
ipcMain.handle('abrir-link', (_e, url) => {
  try {
    const u = new URL(String(url));
    if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password) return false;
    if (!process.env.ORQ_APP_E2E) shell.openExternal(u.toString());
    return true;
  } catch { return false; }
});
ipcMain.handle('abrir-pasta', (_e, dir) => dir.startsWith(coletor.raiz()) && shell.openPath(dir));

// Notificação do sistema quando algo novo precisa do usuário (substitui o apito
// de aviso do terminal enquanto o app estiver aberto).
function avisarNovidades(r) {
  if ((config.ler().notificacoes || {}).agentes === false) return; // desligado na engrenagem
  for (const p of r.fila) {
    const chave = `${p.tipo}:${p.proj}:${p.id}`;
    if (avisados.has(chave)) continue;
    avisados.add(chave);
    const corpo = p.tipo === 'permissao'
      ? `${p.proj} quer usar ${p.ferramenta}`
      : `${p.proj} deixou um pedido ao servidor`;
    notificar({ title: t('Precisa de você'), body: corpo, urgency: 'critical' });
  }
}

app.whenReady().then(() => {
  // O Claude pode ter ganhado modelo ou versão desde a última vez: pergunta a cada abertura.
  setTimeout(() => renovarModelos(true), 4000);
  protocol.handle('orqnota', (req) => {
    try {
      const u = new URL(req.url);
      const i = Number(u.hostname.replace(/^p/, ''));
      const rel = decodeURIComponent(u.pathname).replace(/^\//, '');
      if (!/\.(png|jpe?g|gif|webp|svg)$/i.test(rel)) return new Response('', { status: 403 });
      return net.fetch(pathToFileURL(notas.caminho(i, rel)).toString());
    } catch { return new Response('', { status: 404 }); }
  });
  ipcMain.handle('midia:conferir', (_e, caminho) => {
    const v = require('./midia-local').validar(caminho);
    return v.ok ? { ok: true, tipo: v.tipo } : { ok: false, motivo: v.motivo };
  });
  protocol.handle('orqmidia', (req) => {
    try {
      const v = require('./midia-local').validar(require('./midia-local').caminhoDaUrl(req.url));
      if (!v.ok) return new Response(v.motivo, { status: 403 });
      // Vídeo pede pedaços (Range) para começar logo e para pular adiante.
      const faixa = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get('range') || '');
      const { Readable } = require('stream');
      if (faixa) {
        const ini = faixa[1] ? Number(faixa[1]) : Math.max(0, v.bytes - Number(faixa[2] || 0));
        const fim = faixa[1] && faixa[2] ? Math.min(Number(faixa[2]), v.bytes - 1) : v.bytes - 1;
        if (ini > fim || ini >= v.bytes) return new Response('', { status: 416, headers: { 'Content-Range': `bytes */${v.bytes}` } });
        return new Response(Readable.toWeb(fs.createReadStream(v.real, { start: ini, end: fim })), { status: 206, headers: { 'Content-Type': v.mime, 'Content-Length': String(fim - ini + 1), 'Content-Range': `bytes ${ini}-${fim}/${v.bytes}`, 'Accept-Ranges': 'bytes' } });
      }
      return new Response(Readable.toWeb(fs.createReadStream(v.real)), { status: 200, headers: { 'Content-Type': v.mime, 'Content-Length': String(v.bytes), 'Accept-Ranges': 'bytes' } });
    } catch { return new Response('', { status: 404 }); }
  });
  criarJanela();
  ajudante.ligar({ janela: () => janela, presenca: () => require('./janelas').estado([process.pid]),
    decidir: (id, aprovar, nota, texto) => {
      // Com anexo, recados.decidir confere o hash da cópia aprovada (erro = não aprova).
      recados.decidir(id, aprovar, nota, typeof texto === 'string' ? texto : null); cicloRecados(); cicloCanal(); return true;
    }, conversa, responderAgente: coletor.responder, enviarTela: (canal, dado) => enviar(canal, dado), bin: path.join(__dirname, 'bin', 'orq-pet') });
  // Modo reunião (plano de voz): grava, tira prints, monta a nota. A tela e o bichinho pedem as ações.
  reuniaoApp = require('./reuniao-ligacao').ligar({
    config,
    comandoClaude: () => process.env.ORQ_REUNIAO_CLAUDE || ias.comando('claude', config.ler().iasCaminhos),
    ambiente: () => conversa.ambienteLimpo(),
    enviarTela: (canal, dado) => enviar(canal, dado),
    avisarBichinho: (e) => ajudante.reuniao(e),
    conversa,
    emTeste: process.env.ORQ_APP_E2E === '1',
  });
  ajudante.ligar({ reuniao: (acao, dados) => reuniaoApp.executar(acao, dados) });
  ligarCelular();
  // Workflows: o relógio roda aqui; o aviso usa a notificação do sistema.
  workflows.ligar({
    conversa,
    enviarTela: (canal, dado) => enviar(canal, dado),
    avisar: (titulo, corpo) => { notificar({ title: titulo, body: corpo }); },
  });
  // Tópicos: o orq-topico grava o arquivo; a tela recebe a lista nova na hora.
  // Demandas viram notas .md (pasta Demandas da 1ª pasta de notas): cria o
  // arquivo das que ainda não têm. Só cria; rodar de novo não faz nada.
  try { const m = topicos.migrarParaNotas(); if (m.criados.length) console.log(`[demandas] ${m.criados.length} nota(s) criada(s) em ${m.pasta}`); } catch (e) { console.error('[demandas] migração:', e.message); }
  try { pararTopicos = topicos.vigiar((m) => enviar('topicos:mudou', m)); } catch { /* sem pasta de config: a tela ainda lê ao abrir */ }
  // Sinal de vida a cada 3 s: o hook só espera resposta do app se este
  // arquivo foi tocado há menos de 15 s.
  setInterval(() => coletor.sinalDeVida(), 3000);
  coletor.sinalDeVida();
  try { editorDeTexto.limparSobras(); } catch { /* sem a pasta: nada a limpar */ }
});
let reuniaoApp = null;
let reuniaoParando = false;
function encerrarTudo(ev) {
  // Gravando uma reunião: o app espera a gravação fechar o arquivo de áudio direito antes de sair
  // (o áudio até aqui fica, e a nota é montada na próxima abertura).
  if (reuniaoApp && reuniaoApp.reuniao.estado().gravando && !reuniaoParando && ev && typeof ev.preventDefault === 'function') {
    ev.preventDefault();
    reuniaoParando = true;
    reuniaoApp.encerrar().catch(() => {}).finally(() => app.quit());
    return;
  }
  try { editorDeTexto.terminar(); } catch { /* o arquivo da mensagem fica; sai na limpeza de sobras */ }
  try { ditado.encerrar(); } catch { /* o motor e o microfone saem junto com o app */ }
  for (const t of terminais.values()) { try { t.pty.kill(); } catch { /* já saiu */ } }
  terminais.clear();
  workflows.desligar();
  if (pararTopicos) { pararTopicos(); pararTopicos = null; }
  ajudante.desligar();
  if (reiniciando) conversa.pararTodas(); else conversa.encerrarTodas();
}
app.on('before-quit', encerrarTudo);
app.on('window-all-closed', () => { encerrarTudo(); app.quit(); });
