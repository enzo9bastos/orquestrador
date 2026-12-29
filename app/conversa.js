// Conversas com o Claude sem tela de terminal: o orquestrador e as conversas
// avulsas abertas ao lado dele.
//
// Cada conversa é um Claude rodando por trás em modo stream-json (o mesmo
// protocolo do Agent SDK): cada linha de stdout é um evento (texto, ferramenta,
// resultado, limite de uso) e as perguntas e permissões chegam como
// control_request, respondidas pelo app. O id da sessão de cada conversa fica
// guardado: fechar o app pausa todas e abrir de novo continua do mesmo ponto
// (--resume), com o histórico lido do transcript.
const fs = require('fs');
const os = require('os');
const path = require('path');
const readline = require('readline');
const { randomUUID } = require('crypto');
const { spawn } = require('child_process');
const config = require('./config');
const { gravarJson } = require('./guardar-json');
const sessoesComTextoDeFora = require('./sessoes-de-fora');
const modelos = require('./modelos');
const ias = require('./ias');
const codex = require('./conversa-codex');
const listaComandos = require('./comandos');
const jsonl = require('./jsonl');
const shell = require('./shell-usuario');
const permSempre = require('./permissao-sempre');
const voltarArquivos = require('./voltar-arquivos');
const permissoes = require('./permissoes');
const elicitacao = require('./elicitacao');
const capacidades = require('./capacidades');
const perguntaDeLado = require('./pergunta-de-lado');
const confianca = require('./confianca');
const anteriores = require('./anteriores');
const mostrar = require('./mostrar');

const PASTA = os.homedir(); // a pasta pessoal: onde roda o orquestrador e a conversa que não escolheu outra
// Pasta de uma conversa (plano 3.1): vazio ou "~" é a pasta pessoal; senão um caminho
// completo de uma pasta que existe. Devolve o caminho de verdade (sem links), que é o que
// vai para o motor e o que o cartão de confiança confere.
const casaDeVerdade = () => { try { return fs.realpathSync(PASTA); } catch { return PASTA; } };
function pastaDeConversa(p) {
  if (p === undefined || p === null || p === '' || p === '~') return PASTA;
  if (typeof p !== 'string' || p.includes('\0') || p.length > 4096) throw new Error('pasta inválida');
  const abs = p.startsWith('~/') ? path.join(PASTA, p.slice(2)) : p;
  if (!path.isAbsolute(abs)) throw new Error('a pasta precisa ser um caminho completo');
  let real;
  try { real = fs.realpathSync(abs); } catch { throw new Error(`a pasta não existe: ${p}`); }
  let st = null;
  try { st = fs.statSync(real); } catch { /* cai no erro abaixo */ }
  if (!st || !st.isDirectory()) throw new Error(`não é uma pasta: ${p}`);
  return real === casaDeVerdade() ? PASTA : real;
}
const ehPasta = (p) => { try { return fs.statSync(p).isDirectory(); } catch { return false; } };
// A pasta é de um projeto com agente em container? Quem sabe é o processo principal (ele
// pergunta ao Docker); aqui entra por ligarContainer. Sem ligação, nenhuma pasta é.
let pastaComContainer = async () => false;
// As pastas em que a pessoa abriu conversa por último (a janela "Nova conversa" oferece de
// novo): só o caminho e quando; fica em ~/.cache/orq-app, até 8, a mais nova primeiro.
const MAX_RECENTES = 8;
const arqRecentes = () => path.join(CACHE, TESTE ? 'pastas-recentes-teste.json' : 'pastas-recentes.json');
function pastasRecentes() {
  let l = [];
  try { l = JSON.parse(fs.readFileSync(arqRecentes(), 'utf8')); } catch { /* ainda não há */ }
  return (Array.isArray(l) ? l : []).filter((x) => x && typeof x.pasta === 'string' && path.isAbsolute(x.pasta) && x.pasta !== PASTA && Number.isFinite(x.quando) && ehPasta(x.pasta)).slice(0, MAX_RECENTES);
}
function lembrarPasta(pasta) {
  if (pasta === PASTA) return;
  const l = [{ pasta, quando: Date.now() }, ...pastasRecentes().filter((x) => x.pasta !== pasta)].slice(0, MAX_RECENTES);
  try { fs.mkdirSync(CACHE, { recursive: true }); fs.writeFileSync(arqRecentes(), JSON.stringify(l, null, 2) + '\n'); } catch { /* sem a lista, a janela só não oferece a pasta de novo */ }
}
// Como a pessoa lê: com ~ no lugar da pasta pessoal.
const exibirPasta = (p) => (p === PASTA ? '~' : p.startsWith(PASTA + path.sep) ? `~${p.slice(PASTA.length)}` : p);
const TESTE = process.env.ORQ_APP_TESTE === '1';
const CACHE = path.join(os.homedir(), '.cache', 'orq-app');
// O modo de teste guarda as próprias conversas: abrir o app de verdade depois
// não pode retomar uma conversa de teste.
const ARQ_LISTA = path.join(CACHE, TESTE ? 'conversas-teste.json' : 'conversas.json');
const ARQ_SESSAO_ANTIGO = path.join(CACHE, TESTE ? 'sessao-teste' : 'sessao-orquestrador');
// O que o Claude instalado atende, por versão (capacidades.js). Só registra: o
// app não esconde nada com isto (decisão D16.1).
const registroCap = capacidades.criar({ arquivo: path.join(CACHE, TESTE ? 'capacidades-claude-teste.json' : 'capacidades-claude.json') });
// A sonda dos pedidos só de leitura, depois do 1º init de cada versão. Desligada
// no modo de teste do app (os testes de tela contam os pedidos que cada comando
// faz), a não ser com ORQ_SONDA_CAPACIDADES=1; ORQ_SONDA_CAPACIDADES=0 desliga sempre.
const sondaLigada = () => process.env.ORQ_SONDA_CAPACIDADES === '1' || (process.env.ORQ_SONDA_CAPACIDADES !== '0' && process.env.ORQ_APP_TESTE !== '1');
const sondando = new Set(); // versões com sonda em andamento (uma conversa sonda por vez)
// Variáveis que o Claude põe no ambiente dos filhos. Herdadas, elas desligam a
// gravação do transcript e confundem o processo novo com uma sub-sessão.
const HERDADAS = ['CLAUDECODE', 'CLAUDE_CODE_CHILD_SESSION', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_PID',
  'CLAUDE_CODE_MESSAGING_SOCKET', 'CLAUDE_CODE_MESSAGING_TOKEN', 'CLAUDE_CODE_SESSION_ATTENDED',
  'CLAUDE_CODE_ENTRYPOINT', 'CLAUDE_CODE_EXECPATH', 'CLAUDE_EFFORT', 'AI_AGENT'];

// Segredos que o app pode ter no próprio ambiente e que NÃO descem para as
// conversas, terminais e passos de workflow: a sessão do cofre (com ela
// qualquer conversa leria qualquer item) e as variáveis cadastradas como
// credencial "Variável de ambiente". Quem precisa delas é só o passo de
// workflow que as escolheu, e ele as recebe pelo nome que a credencial define.
const SEGREDOS_BW = /^BW_(SESSION|CLIENTID|CLIENTSECRET|PASSWORD)$/;
function variaveisDeCredencial() {
  try {
    const lista = JSON.parse(fs.readFileSync(path.join(os.homedir(), '.config', 'orq-app', 'credenciais.json'), 'utf8')).credenciais || [];
    return lista.filter((c) => c && c.tipo === 'ambiente' && c.ref).map((c) => String(c.ref).trim());
  } catch { return []; }
}

function ambienteLimpo() {
  const env = { ...process.env };
  for (const k of HERDADAS) delete env[k];
  delete env.TMUX;
  for (const k of Object.keys(env)) if (SEGREDOS_BW.test(k)) delete env[k];
  for (const k of variaveisDeCredencial()) delete env[k];
  // Variáveis extras da configuração (ex.: avisar os scripts de projeto de
  // que estão dentro do app e não devem abrir janela de terminal solta).
  Object.assign(env, config.ler().ambiente || {});
  return env;
}

let enviarTela = () => {};
// Quem abre uma página no navegador da pessoa (pedido de dado do MCP no modo página):
// main.js liga isto. Fora do app (testes de unidade) não abre nada.
let abrirPagina = () => {};
// Quem avisa o usuário (notificação do sistema) quando uma conversa precisa
// dele: main.js liga isto. tipo: 'pedido' (pergunta/permissão) ou 'resposta'.
let avisar = () => {};

// Os modelos que o botão da barra oferece vêm do Claude (modelos.js). A escolha guardada é a
// chave: o apelido ("opus" segue sempre o mais novo) ou o id completo de uma versão anterior.
// Escolha que é um apelido: o Claude informa o modelo EM USO no momento (no init e na resposta
// ao set_model), e não o apelido. Com opusplan é Opus no modo plano e Sonnet fora dele. A
// escolha continua sendo o apelido: nem a tela nem o que fica guardado trocam para o modelo em uso.
const EM_USO_DO_APELIDO = { opusplan: /^claude-(opus|sonnet)-/ };
// O modelo que a tela mostra para uma escolha, com o que o Claude disse que está em uso.
const emUso = (chave, dito) => (eDoApelido(chave, dito) ? chave : (dito && dito !== chave ? dito : null) || modelos.idDe(chave) || dito || chave);
// Modelo dos subagentes: as variáveis do Claude Code. FORCE faz a escolha valer também quando o
// subagente ou o próprio Claude pede outro modelo. Vazias = igual à conversa.
const ambienteDosSubagentes = (chave) => ({ CLAUDE_CODE_SUBAGENT_MODEL: chave || '', CLAUDE_CODE_SUBAGENT_MODEL_FORCE: chave ? '1' : '' });
const eDoApelido = (chave, modelo) => !!(chave && EM_USO_DO_APELIDO[chave] && typeof modelo === 'string' && EM_USO_DO_APELIDO[chave].test(modelo));
const ESFORCOS = ['low', 'medium', 'high', 'xhigh', 'max'];
// Modo de permissão com que o app sobe o Claude. Num reinício, vale o modo
// vivo da conversa (init ou system/status) quando ele é mais restritivo que o
// do app (a lista abaixo); qualquer outro, mais solto ou desconhecido, volta
// ao do app.
const MODO_APP = 'auto';
const MODOS_MAIS_RESTRITOS = ['plan', 'dontAsk', 'default', 'acceptEdits'];
const modoDeSubida = (vivo) => (MODOS_MAIS_RESTRITOS.includes(vivo) ? vivo : MODO_APP);
// Modos que o chip da barra oferece (o "manual" do Claude responde como default).
// Comando que só existe na tela do terminal. O Claude responde com uma mensagem
// sintética, em inglês ("/memory isn't available in this environment."), e a marca
// com local_command_outcome { kind: 'unavailable_headless' } (conferido no 2.1.326;
// o texto traz só o nome do comando, mesmo quando ele foi escrito com argumentos).
// CLI mais antigo, sem o campo: vale o texto, mas só em mensagem sintética, para a
// frase citada numa resposta do modelo nunca virar aviso.
const NAO_DISPONIVEL = /^\/(\S{1,80}) isn't available in this environment\.?$/;
function comandoIndisponivel(d, mandado) {
  const m = d && d.message;
  if (!m || d.parent_tool_use_id) return null;
  const marcado = !!(d.local_command_outcome && d.local_command_outcome.kind === 'unavailable_headless');
  if (!marcado && m.model !== '<synthetic>') return null;
  const texto = (Array.isArray(m.content) ? m.content : []).filter((b) => b.type === 'text').map((b) => b.text).join(' ').trim();
  const escrito = String(mandado || '').trim();
  const doTexto = texto.match(NAO_DISPONIVEL);
  // Marcado, mas com outro texto (o CLI mudou a frase): o nome vem do que foi mandado.
  const nome = doTexto ? doTexto[1] : (marcado && (escrito.match(/^\/(\S{1,80})/) || [])[1]) || null;
  if (!nome) return null;
  // O comando como a pessoa escreveu (com os argumentos), se foi ele o último mandado.
  const comando = escrito.split(/\s/)[0] === `/${nome}` ? escrito.slice(0, 2000) : `/${nome}`;
  return { nome, comando };
}

// O login do Claude recusado (o prazo do login acabou, ou ele saiu da conta): o próprio Claude
// monta a mensagem (modelo "<synthetic>") com o código authentication_failed, ao vivo e na
// conversa guardada. A tela troca o texto em inglês, que vinha repetido (na resposta e no erro
// do fim do turno), por um cartão só, em português, com o que fazer.
function erroDeLogin(d) {
  return !!d && d.error === 'authentication_failed' && !d.parent_tool_use_id && !!d.message && d.message.model === '<synthetic>';
}
const detalheDoErro = (m) => (Array.isArray(m && m.content) ? m.content : []).filter((b) => b.type === 'text').map((b) => b.text).join(' ').replace(/[\u0000-\u0008\u000b-\u001f]/g, '').trim().slice(0, 600);
const TEXTO_LOGIN = 'O login do Claude expirou. Entre de novo para continuar.';

const MODOS_DO_CHIP = ['default', 'acceptEdits', 'auto', 'plan'];
const segurandoDeFora = () => config.ler().canalSegurar !== false;
// Com texto de fora (canal) na conversa, só estes: cada ação pede o seu sim.
const MODOS_DE_FORA = ['default', 'plan', 'dontAsk'];
// Bypass ("sem perguntas"): fora da lista de propósito. Só entra por
// definirModo, em conversa avulsa e com a opção das Configurações ligada.
const BYPASS = 'bypassPermissions';
const PERMITE_BYPASS = '--allow-dangerously-skip-permissions';
const bypassLigado = () => { try { return config.ler().mostrarBypass === true; } catch { return false; } };
// Esforços que o Claude aceita ao vivo, só para a sessão (apply_flag_settings
// { effortLevel }). Os outros ("Máximo" e o padrão) só valem ao subir (--effort).
// Nunca "/effort": no modo -p ele grava o nível como padrão no settings.json.
const ESFORCOS_AO_VIVO = ['low', 'medium', 'high', 'xhigh'];
const AVISO_REINICIO = 'Para trocar o esforço a conversa reinicia: o que estiver rodando em segundo plano (tarefas, Monitor, subagentes) é encerrado.';
// Reinício por outro motivo (/add-dir, /fast recusado ao vivo).
const AVISO_FUNDO = 'O que estiver rodando em segundo plano (tarefas, Monitor, subagentes) é encerrado.';
// Esforço que vale quando nada foi escolhido: o do settings.json do Claude.
// Modelo que vale quando nada foi escolhido: o "model" do settings.json.
function modeloPadrao() {
  try {
    const m = JSON.parse(fs.readFileSync(path.join(os.homedir(), '.claude', 'settings.json'), 'utf8')).model;
    return modelos.idDe(m) || m || null;
  } catch { return null; }
}
function esforcoPadrao() {
  try { return JSON.parse(fs.readFileSync(path.join(os.homedir(), '.claude', 'settings.json'), 'utf8')).effortLevel || null; } catch { return null; }
}
const conversas = new Map(); // id → Conversa

// Motores que o app sabe conduzir numa conversa.
const MOTORES = ['claude', 'codex'];
function motorDoOrquestrador() {
  const m = config.ler().iaOrquestrador;
  return MOTORES.includes(m) ? m : 'claude';
}
// O que o motor Codex precisa da conversa (conversa-codex.js).
const CTX_CODEX = {
  gravarLista: () => gravarLista(),
  avisar: (a) => avisar(a),
  avisarLista: () => avisarLista(),
  fimDeTurno: (c, r) => c.fimDeTurno(r),
};

// Onde o Claude guarda os transcripts: <CLAUDE_CONFIG_DIR ou ~/.claude>/projects.
const pastaProjetos = () => path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'projects');
const nomeDaPasta = (p) => p.replace(/[^A-Za-z0-9]/g, '-');
// O transcript de uma sessão, achado pelo id (<projects>/*/<id>.jsonl) e não
// montando o nome da pasta: o CLI corta nomes acima de 200 caracteres e
// acrescenta um hash, e o app não precisa saber a regra. Primeiro o caminho
// esperado para a pasta das conversas; senão procura em todas; havendo mais de
// uma cópia, vale a mais recente. Só ids de sessão (letras, números, - e _).
// A pasta de transcripts esperada para a pasta das conversas (o /resume lista dela).
const pastaDosTranscripts = (pasta = PASTA) => path.join(pastaProjetos(), nomeDaPasta(pasta));
const arquivosAchados = new Map(); // id → caminho (confere que ainda existe)
function arqTranscript(sessao) {
  if (!/^[\w-]+$/.test(String(sessao || ''))) return null;
  const raiz = pastaProjetos();
  const chave = raiz + '\n' + sessao;
  const lembrado = arquivosAchados.get(chave);
  if (lembrado && fs.existsSync(lembrado)) return lembrado;
  const esperado = path.join(raiz, nomeDaPasta(PASTA), sessao + '.jsonl');
  let achado = fs.existsSync(esperado) ? esperado : null;
  if (!achado) {
    let melhor = 0;
    let pastas = [];
    try { pastas = fs.readdirSync(raiz); } catch { /* sem projetos */ }
    for (const d of pastas) {
      const a = path.join(raiz, d, sessao + '.jsonl');
      try { const m = fs.statSync(a).mtimeMs; if (m >= melhor) { melhor = m; achado = a; } } catch { /* não está nesta pasta */ }
    }
  }
  if (achado) arquivosAchados.set(chave, achado);
  return achado;
}

// Histórico de uma sessão anterior, lido do transcript que o Claude grava.
// ate: uuid de uma linha; o histórico para nela (conversa que voltou).
// Lê de trás para frente, em páginas, só o que cabe nas últimas 600 mensagens:
// uma sessão de 120 MB abre sem ser lida inteira.
const MAX_HISTORICO = 600;
// Mensagem que o Claude leu no meio do trabalho: ele a grava como anexo, não como linha "user".
const lidaNoMeio = (d) => d.type === 'attachment' && !d.isSidechain && !!d.attachment && d.attachment.type === 'queued_command'
  && (d.attachment.commandMode || 'prompt') === 'prompt' && (typeof d.attachment.prompt === 'string' || Array.isArray(d.attachment.prompt));
function historicoDoTranscript(sessao, ate = null) { return paginaDoHistorico(sessao, ate).eventos; }
// Uma página do histórico (até 600 mensagens), a mais nova primeiro na leitura:
//   { eventos, inicio, haMais }
// inicio é o deslocamento, no arquivo, da linha mais antiga que entrou; passando-o de volta
// em antesDe vem a página anterior ("carregar as anteriores", plano 3.4), sem reler o que já
// foi lido e sem contar o arquivo inteiro. haMais: ainda há arquivo antes desta página.
function paginaDoHistorico(sessao, ate = null, antesDe = null) {
  const arq = arqTranscript(sessao);
  if (!arq) return { eventos: [], inicio: 0, haMais: false };
  let limite = null;
  if (Number.isInteger(antesDe) && antesDe >= 0) limite = antesDe;
  else if (ate) {
    limite = jsonl.fimDaLinhaCom(arq, `"uuid":"${ate}"`);
    // Sem a linha (não achou), vale o arquivo todo, como antes.
  }
  const lista = [];
  let inicio = 0;
  let haMais = false;
  for (const { linha: l, fim } of jsonl.linhasDeTras(arq, { ate: limite })) {
    let d;
    try { d = JSON.parse(l); } catch { continue; /* linha cortada */ }
    const ts = Date.parse(d.timestamp) || undefined;
    if (d.type === 'assistant' && erroDeLogin(d) && !d.isSidechain) {
      lista.push({ tipo: 'login', detalhe: detalheDoErro(d.message), antigo: true, ts });
    } else if ((d.type === 'user' || d.type === 'assistant') && d.message && !d.isMeta) {
      // Mensagem digitada que levou a saída de comandos "!": o balão volta só com o texto
      // da pessoa, e cada comando volta como o bloco que apareceu ao vivo (antes dele).
      const comShell = d.type === 'user' && typeof d.message.content === 'string' && d.message.content.startsWith('<bash-input>') ? shell.separar(d.message.content) : null;
      if (comShell && comShell.blocos.length) {
        if (comShell.resto.trim()) lista.push({ tipo: 'user', message: { ...d.message, content: comShell.resto }, antigo: true, ts });
        for (const b of [...comShell.blocos].reverse()) lista.push({ tipo: 'shell', estado: 'fim', comando: b.comando, saida: b.saida, erro: b.erro, antigo: true, ts });
      } else lista.push({ tipo: d.type, message: d.type === 'assistant' ? mostrar.paraTela(d.message) : d.message, antigo: true, ts });
    } else if (lidaNoMeio(d)) {
      const c = d.attachment.prompt;
      const s = typeof c === 'string' && c.startsWith('<bash-input>') ? shell.separar(c) : null;
      lista.push({ tipo: 'user', message: { role: 'user', content: s && s.blocos.length ? s.resto : c }, antigo: true, ts });
    } else if (d.type === 'system' && d.subtype === 'local_command' && typeof d.content === 'string' && !d.isSidechain) {
      // Comando local (/rename, /memory…): o Claude grava o comando e a saída como linhas
      // de sistema (forma do 2.1.326). Viram o mesmo que aparece ao vivo, montado abaixo.
      lista.push({ local: d.content, marca: d.commandOutcome, ts });
    } else continue;
    if (lista.length >= MAX_HISTORICO) { inicio = fim - Buffer.byteLength(l); haMais = inicio > 0; break; }
  }
  return { eventos: comandosLocaisComoAoVivo(lista.reverse()), inicio, haMais };
}
// As linhas de comando local do transcript, como os eventos que a tela recebe ao vivo:
// o comando vira o balão de comando (na forma <command-name>, que não ganha o lápis de
// voltar nem vale como texto digitado) e a saída vira a mensagem sintética do Claude,
// com a marca de "só existe no terminal" quando for o caso.
function comandosLocaisComoAoVivo(lista) {
  const eventos = [];
  let comando = ''; // o último comando local visto (para dizer qual a saída recusou)
  for (const e of lista) {
    if (e.local === undefined) {
      const c = e.tipo === 'user' && typeof e.message.content === 'string' ? e.message.content : '';
      const m = /<command-name>(\/[^<]*)<\/command-name>/.exec(c);
      if (m) comando = `${m[1]} ${(/<command-args>([^<]*)<\/command-args>/.exec(c) || [])[1] || ''}`.trim();
      eventos.push(e);
      continue;
    }
    const saida = /^<local-command-(?:stdout|stderr)>([\s\S]*?)<\/local-command-(?:stdout|stderr)>\s*$/.exec(e.local.trim());
    if (!saida) {
      const texto = e.local.trim();
      if (!texto.startsWith('/')) continue;
      const [nome, ...resto] = texto.split(/\s+/);
      // O mesmo comando já veio como mensagem <command-name> logo antes: não repete o balão.
      const anterior = eventos[eventos.length - 1];
      const jaVeio = anterior && anterior.tipo === 'user' && typeof anterior.message.content === 'string' && anterior.message.content.includes(`<command-name>${nome}</command-name>`);
      comando = texto;
      if (!jaVeio) eventos.push({ tipo: 'user', message: { role: 'user', content: `<command-name>${nome}</command-name>\n<command-args>${resto.join(' ')}</command-args>` }, antigo: true, ts: e.ts });
      continue;
    }
    const texto = saida[1].replace(/\x1b\[[0-9;]*m/g, '').trim();
    if (!texto) continue;
    const message = { role: 'assistant', model: '<synthetic>', content: [{ type: 'text', text: texto }] };
    const nd = comandoIndisponivel({ message, local_command_outcome: e.marca }, comando);
    eventos.push({ tipo: 'assistant', message, sub: null, antigo: true, ts: e.ts, ...(nd ? { naoDisponivel: nd.nome, comando: nd.comando } : {}) });
  }
  return eventos;
}

// --- voltar a conversa ------------------------------------------------------
// Mensagens do usuário que viram balão na tela (o mesmo filtro da tela: sem
// mensagem de bastidor, comando, aviso do sistema ou resultado de ferramenta),
// cada uma com o uuid da última linha do Claude antes dela.
const textoDoPrompt = (c) => (typeof c === 'string' ? c : Array.isArray(c) && !c.some((b) => b && b.type === 'tool_result')
  ? c.filter((b) => b && b.type === 'text').map((b) => b.text).join('\n') : null);
const normal = (t) => String(t || '').replace(/\s+/g, ' ').trim();
// O que uma linha do transcript é para o "voltar": a resposta do Claude
// (marca o ponto de corte) ou uma mensagem do usuário que virou balão.
function itemDoTranscript(l) {
  if (!l) return null;
  let d;
  try { d = JSON.parse(l); } catch { return null; }
  if (d.isSidechain || !d.uuid) return null;
  if (d.type === 'assistant') return { assistant: d.uuid };
  // Lida no meio do trabalho: o corte dela é o passo que terminou logo antes (o resultado da
  // ferramenta), não a resposta do Claude, que ficaria com uma ferramenta sem resultado.
  const meio = lidaNoMeio(d);
  if (!meio && (d.type !== 'user' || d.isMeta || !d.message)) return null;
  const c = meio ? d.attachment.prompt : d.message.content;
  if (Array.isArray(c) && c.some((b) => b && b.type === 'tool_result')) return { passo: d.uuid };
  const t = textoDoPrompt(c);
  if (t == null) return null;
  const tt = t.trim();
  if (!tt || /^<(orq-|command-|local-command|system-reminder|task-notification)/.test(tt) || tt.startsWith('/')) return null;
  return { prompt: { uuid: (meio && d.attachment.source_uuid) || d.uuid, texto: tt, antes: undefined, ...(meio ? { meio } : {}) } };
}
function promptsDoTranscript(linhas) {
  const lista = [];
  let antes = null, passo = null;
  for (const l of linhas) {
    const it = itemDoTranscript(l);
    if (!it) continue;
    if (it.assistant) antes = passo = it.assistant;
    else if (it.passo) passo = it.passo;
    else { const { meio, ...p } = it.prompt; lista.push({ ...p, antes: meio ? passo : antes }); }
  }
  return lista;
}
// Onde cortar para tirar a mensagem escolhida (e tudo depois dela). ordemDoFim:
// 0 = a última mensagem do usuário, 1 = a penúltima… Confere o texto do balão
// com o do histórico; não batendo, procura a mais recente que bate, e se nenhuma
// bate recusa (cortar no lugar errado apagaria a parte certa da conversa).
// `deTras` entrega as linhas da mais nova à mais antiga e é lido só até o
// ponto de corte achado (um transcript de 120 MB não é lido inteiro).
function pontoDeVoltaDeTras(deTras, ordemDoFim, textoBalao, comUuid = false) {
  const alvo = normal(String(textoBalao || '').split('\n📎')[0]).slice(0, 80);
  const bate = (p) => !alvo || normal(p.texto).includes(alvo);
  const ordem = Number(ordemDoFim || 0);
  let n = 0;
  let primeiroQueBate = null; // a mais recente que bate (plano B)
  let escolhido = null;
  let semAntes = []; // mensagens vistas ainda sem a resposta que veio antes delas
  for (const l of deTras) {
    const it = itemDoTranscript(l);
    if (!it) continue;
    if (it.passo) {
      for (const p of semAntes) if (p.meio) p.antes = it.passo;
      semAntes = semAntes.filter((p) => !p.meio);
      if (escolhido && escolhido.antes !== undefined) break;
      continue;
    }
    if (it.assistant) {
      for (const p of semAntes) p.antes = it.assistant;
      semAntes = [];
      if (escolhido && escolhido.antes !== undefined) break;
      continue;
    }
    const p = it.prompt;
    semAntes.push(p);
    if (!primeiroQueBate && bate(p)) primeiroQueBate = p;
    if (!escolhido) {
      if (n === ordem) escolhido = bate(p) ? p : primeiroQueBate;
      else if (n > ordem && bate(p)) escolhido = p;
    }
    n++;
    if (escolhido && escolhido.antes !== undefined) break;
  }
  if (!escolhido) escolhido = primeiroQueBate; // havia menos mensagens que a ordem pedida
  if (!escolhido) throw new Error('não achei essa mensagem no histórico do Claude');
  // comUuid: também o identificador da mensagem escolhida (é o que o "voltar arquivos" pede).
  return { ate: escolhido.antes === undefined ? null : escolhido.antes, texto: escolhido.texto, ...(comUuid ? { uuid: escolhido.uuid } : {}) };
}
function* deTrasDe(linhas) { for (let i = linhas.length - 1; i >= 0; i--) yield linhas[i]; }
function pontoDeVolta(linhas, ordemDoFim, textoBalao) {
  return pontoDeVoltaDeTras(deTrasDe(linhas), ordemDoFim, textoBalao);
}
// O mesmo, lendo o transcript do disco de trás para frente. `ate` (conversa já
// voltada): o transcript vale só até a linha com esse uuid.
function pontoDeVoltaDoArquivo(sessao, ordemDoFim, textoBalao, ate = null, comUuid = false) {
  const arq = arqTranscript(sessao);
  if (!arq) throw new Error('não achei essa mensagem no histórico do Claude');
  const limite = ate ? jsonl.fimDaLinhaCom(arq, `"uuid":"${ate}"`) : null;
  const deTras = (function* () { for (const { linha } of jsonl.linhasDeTras(arq, { ate: limite })) yield linha; })();
  return pontoDeVoltaDeTras(deTras, ordemDoFim, textoBalao, comUuid);
}

// Lista de comandos (/…) do autocompletar: fonte única em comandos.js. Antes
// do Claude subir (ele só manda a lista quando recebe a primeira mensagem),
// vale a lista de antes do init com as skills locais.
function comandosLocais() {
  return listaComandos.montar({ motor: 'claude', skills: listaComandos.skillsLocais() });
}

// A conversa do app mostra imagem, GIF e vídeo do computador escritos como ![legenda](/caminho)
// (pedido de 26/11: ver no app em vez de o agente abrir o arquivo na tela). O Claude fica sabendo
// por esta linha, que vai junto das instruções dele em toda conversa aberta pelo app.
const INSTRUCAO_MIDIA = 'Esta conversa roda dentro do App de Orquestração, que mostra imagens, GIFs e vídeos do computador na própria conversa. Para mostrar um arquivo ao usuário, escreva na resposta ![legenda](/caminho/completo/arquivo.gif) (png, jpg, gif, webp, mp4, webm ou mov, com o caminho completo); ele vê ali, com tela cheia no clique. Não abra o arquivo na tela dele (xdg-open, eog, navegador) só para mostrar.'
  // Pedidos de 03/12 e 07/12: perguntas diziam "o exemplo acima" ou "pelos prints" sem nada à vista.
  // O texto escrito logo antes de uma ferramenta pode chegar só como resumo (mostrar.js).
  + ` O usuário vê só o texto que chega à conversa e o que você mostra: não vê o seu pensamento, a saída das ferramentas nem os arquivos que você leu. Atenção: texto escrito logo antes de usar uma ferramenta pode não chegar a ele, e a pergunta (AskUserQuestion) também é uma ferramenta. Por isso, antes de perguntar, e sempre que ele precise ler ou ver algo no meio do trabalho (contexto, rascunho, tabela, lista, print, vídeo), use a ferramenta ${mostrar.NOME} com o texto completo e os arquivos no formato ![legenda](/caminho/completo/arquivo.png); depois pergunte. Na resposta final, sem ferramenta depois, escreva normalmente. Não diga "acima" sobre algo que não foi mostrado.`
  // Pedido de 14/12: o rascunho de uma mensagem veio num bloco sem rótulo e o app o tratou como
  // comando ("pede uma ação sua", "▶ Terminal"). O app separa os dois pelo rótulo do bloco (blocos.js).
  + ' Blocos de código: o app trata bloco ```bash (ou sh) como comando para o usuário rodar no terminal: mostra o botão que manda ao terminal e, se você pedir para rodar, um aviso "pede uma ação sua". Texto para ele copiar e mandar ou colar em outro lugar (mensagem, e-mail, resposta, nota, texto de um campo) vai em bloco ```text, um bloco por texto, nunca em ```bash nem sem rótulo; o app mostra só o botão Copiar. Código para ler (js, json, sql...) vai com o rótulo da linguagem.';

// Pergunta que cita algo para ver ou já explicado, sem nada visível antes (pedido de 03/12: "quando
// ele me faz uma pergunta sobre um vídeo ou imagem, ou uma explicação, ele precisa me mostrar
// antes"). Na conversa real, a mensagem da pergunta tinha só o pensamento do Claude, que o
// usuário não vê, e o vídeo citado nunca foi mostrado. O app devolve a pergunta ao Claude uma vez
// por vez (turno), com o que falta; a segunda tentativa passa sempre, para não prender a conversa.
const MIDIA_NO_TEXTO = /!\[[^\]\n]*\]\(\s*<?(?:\/|~\/)[^)\n]*?\.(?:png|jpe?g|gif|webp|bmp|mp4|m4v|webm|ogv|mov)>?\s*\)/i;
const CITA_VISUAL = /\b(?:v[ií]deos?|imagens?|imagem|prints?|fotos?|gifs?|grava[cç](?:ão|ões)|anima[cç](?:ão|ões)|capturas? de tela|screenshots?)\b/i;
// Vídeo ou imagem só conta quando a pergunta pede para avaliar ("está bom?", "ficou nítido?", "assim?");
// "terminamos as 34 animações hoje?" não precisa ver nada.
const PEDE_AVALIAR = /\b(?:est[áa]o? bo[am]s?|ficou|ficaram|n[ií]tid[oa]s?|aprova|gostou|gostei|acima|abaixo|como (?:voc[eê] )?queria|certo|certa|desse jeito|assim)\b/i;
// Ou quando a decisão se apoia no que está na imagem (07/12: "pelos prints de antes e depois, abro o PR?").
const REFERE_AO_VISUAL = /\b(?:antes e depois|pel[oa]s?\s+(?:\S+\s+)?(?:v[ií]deos?|imagens?|imagem|prints?|fotos?|gifs?|grava[cç]|anima[cç]|capturas?|screenshots?)|(?:n|d)?(?:est|ess)[ea]s?\s+(?:\S+\s+)?(?:v[ií]deos?|imagens?|imagem|prints?|fotos?|gifs?|grava[cç]|anima[cç]|capturas?|screenshots?)|veja|viu|olh[ae]|olhando|compar(?:e|ando))/i;
const CITA_ANTES = /\b(?:acima|abaixo|(?<!por )exemplos?|amostras?|pr[eé]vias?|rascunhos?|explica[cç](?:ão|ões)|expliquei|mostrei|trouxe|anexad[oa]s?)\b/i;
function perguntaSemMostrar(entrada, visto) {
  const t = ((entrada && entrada.questions) || []).map((q) => `${(q && q.header) || ''} ${(q && q.question) || ''}`).join(' ');
  const visual = CITA_VISUAL.test(t) && (PEDE_AVALIAR.test(t) || REFERE_AO_VISUAL.test(t));
  if ((visual || CITA_ANTES.test(t)) && !visto.texto) {
    return { paraOClaude: 'O app não mostrou esta pergunta ao usuário: ela cita algo (um exemplo, um arquivo, uma explicação), mas nesta vez nada do que você escreveu antes dela chegou a ele (texto logo antes de uma ferramenta pode se perder). Ele não vê o seu pensamento, a saída das ferramentas nem os arquivos que você leu. Use a ferramenta ' + mostrar.NOME + ' com o que ele precisa saber e o arquivo de que a pergunta fala, no formato ![legenda](/caminho/completo/arquivo); depois faça a pergunta de novo. Se o que ela cita já está escrito ou mostrado na conversa, pode perguntar de novo igual.',
      naTela: 'Pergunta devolvida ao Claude: ela cita algo que não chegou aqui. Ele vai mostrar e perguntar de novo.' };
  }
  if (visual && !visto.midia) {
    return { paraOClaude: 'O app não mostrou esta pergunta ao usuário: ela fala de vídeo, imagem ou print, mas nenhum arquivo foi mostrado na conversa desde a última mensagem dele. Se ele precisa ver para responder, mostre com a ferramenta ' + mostrar.NOME + ', no formato ![legenda](/caminho/completo/arquivo) (png, jpg, gif, webp, mp4, webm ou mov) e depois pergunte de novo. Se ele não precisa ver nada, ou se o arquivo já está na conversa, pode perguntar de novo igual.',
      naTela: 'Pergunta devolvida ao Claude: ela fala de vídeo, imagem ou print sem ter mostrado o arquivo. Ele vai mostrar e perguntar de novo.' };
  }
  return null;
}

class Conversa {
  constructor({ id, titulo, sessao = null, orquestrador = false, modelo = null, esforco = null, anteriores = [], volta = null, motor = 'claude', sessoesMotor = {}, modo = null, rapido = null, pastasExtras = [], forkDe = null, rodada = false, pasta = null, semProjeto = false, deFora = false, solta = false, sessoesDeFora = [], modeloSub = null }) {
    // Motor: quem conduz a conversa por trás ('claude' ou 'codex'). A do
    // orquestrador segue a "IA do orquestrador" da configuração; trocar de
    // motor guarda a conversa do anterior em sessoesMotor e retoma a do novo.
    this.motor = MOTORES.includes(motor) ? motor : 'claude';
    this.sessoesMotor = sessoesMotor && typeof sessoesMotor === 'object' ? sessoesMotor : {};
    this.anteriores = anteriores; // sessões de rodadas já desligadas
    // Volta pendente: { de: sessão original, ate: uuid }. Vale até a 1ª
    // resposta da sessão nova; fechar o app antes disso refaz a volta.
    this.volta = volta && volta.de ? volta : null;
    // A escolha guardada é de um motor só: a do Claude nunca vai ao Codex, nem o contrário.
    if (modelo && modelos.codex.tem(modelo) !== (this.motor === 'codex')) modelo = null;
    this.modeloEscolhido = modelo; // null = o padrão do Claude
    this.modeloSub = typeof modeloSub === 'string' && modeloSub ? modeloSub : null; // subagentes; null = igual à conversa
    this.esforco = esforco;
    // Modo de permissão vivo (o que o Claude disse no init ou no system/status).
    this.deFora = deFora === true;
    this.solta = this.deFora && solta === true; // a pessoa confirmou sair do Perguntar; vale até o próximo recado de fora
    this.soltando = null; // modo confirmado por ela, ainda sem a resposta do Claude
    this.sessoesDeFora = Array.isArray(sessoesDeFora) ? sessoesDeFora : [];
    this.modo = typeof modo === 'string' && /^\w+$/.test(modo) ? modo : null;
    // Fila da caixa: o que o usuário manda com o motor trabalhando espera aqui e
    // vai quando o turno acaba. Cada item: { id, texto, imagens, exibir, ja, uuid, entregue }.
    // entregue: já está com o Claude, que a lê no próximo passo (config lerNoMeio); sai da fila
    // quando ele diz que leu (o eco com o uuid dela).
    // "ja" = enviar já (vai na frente). filaParada: o usuário parou o motor, e a
    // fila só volta a andar quando ele mandar algo.
    this.fila = [];
    this.filaParada = false;
    this.mandadas = new Set(); // uuid das mensagens escritas neste processo (o eco delas não vira balão)
    // "!" da caixa: o comando do usuário que está rodando e as saídas que ainda vão ao
    // modelo (junto com a próxima mensagem digitada). Só na memória.
    this.shellRodando = null;
    this.contextoShell = [];
    // Rodada aberta (só o orquestrador): abre com o comando da rodada, fecha no
    // fim dela. A barra mostra Iniciar OU Desligar conforme isto.
    this.rodada = orquestrador && rodada === true;
    this.pedidoModelo = null;  // set_model enviado e ainda sem resposta: { id, chave, ts }
    this.modeloDepois = undefined; // troca pedida enquanto outra esperava resposta
    this.pedidosEsforco = new Set(); // apply_flag_settings ainda sem resposta
    // Comandos do "/" que o app faz por pedido de controle: request_id → { ok, falha, timer }.
    this.controles = new Map();
    // Pergunta rápida (/btw): as perguntas e respostas desta conversa, só na memória.
    this.lado = { trocas: [], pendente: null, n: 0 };
    // Pasta de trabalho (plano 3.1): o caminho de verdade onde o motor desta conversa roda.
    // Não muda depois que a conversa existe, e só entra por aqui (a tela escolhe ao criar):
    // nunca por recado, workflow ou pelo modelo. O orquestrador roda sempre na pessoal.
    this.pasta = !orquestrador && typeof pasta === 'string' && path.isAbsolute(pasta) && !pasta.includes('\0') ? pasta : PASTA;
    // Aberta sem as configurações do projeto: hooks, MCP e regras da pasta ficam de fora.
    this.semProjeto = this.pasta !== PASTA && semProjeto === true;
    // Porteiro da pasta (confianca.js): fora da pasta pessoal, o Claude só sobe depois de a
    // pessoa aceitar o que a pasta configura. porteiro = conferência em andamento ou cartão
    // esperando resposta; passe = liberada para UMA subida (cada subida confere de novo).
    this.porteiro = null;
    this.passe = false;
    this.tentativasPasta = 0;
    // Modo rápido (/fast): true/false escolhido aqui; null = o padrão do Claude.
    this.rapido = typeof rapido === 'boolean' ? rapido : null;
    // Pastas extras de trabalho (/add-dir), passadas em toda subida.
    this.pastasExtras = Array.isArray(pastasExtras) ? pastasExtras.filter((p) => typeof p === 'string' && path.isAbsolute(p)) : [];
    // Ramo (/branch, /fork): a 1ª subida abre esta sessão com --fork-session.
    this.forkDe = typeof forkDe === 'string' && forkDe ? forkDe : null;
    this.initInfo = null; // o último init (versão, MCP, ferramentas…), para o /status
    this.tarefas = new Map(); // task_id → { id, descricao, status, tipo } (o /tasks)
    // Registro de capacidades: o subtipo de cada pedido de controle enviado
    // (request_id → subtipo), a versão do processo vivo (do init) e o que foi
    // respondido antes de o init dizer a versão.
    this.pedidosEnviados = new Map();
    this.versaoViva = null;
    this.capPendentes = [];
    this.querSondar = false; // a sonda espera a conversa ficar parada (tentarSondar)
    this.id = id;
    this.titulo = titulo;
    this.sessao = sessao;
    this.orquestrador = orquestrador;
    this.proc = null;
    this.eventos = [];
    this.historico = null; // de onde veio o histórico mostrado e até onde foi lido (carregarAnteriores)
    this.pendentes = new Map(); // request_id → control_request ainda sem resposta
    this.visto = { texto: false, midia: false, cobrou: false }; // o que o usuário viu nesta vez (perguntaSemMostrar)
    // Reaberta, ramificada ou voltada de uma sessão com texto de fora: a marca vem junto.
    if (!this.solta && (this.deFora || [sessao, this.forkDe, this.volta && this.volta.de].some(sessoesComTextoDeFora.tem))) this.marcarDeFora();
    this.info = { motor: this.motor, modelo: this.motor === 'codex' ? modelo : modelo ? emUso(modelo) : modeloPadrao(), esforco: esforco || (this.motor === 'codex' ? null : esforcoPadrao()), pasta: this.pasta, contexto: null, janela: null, uso5h: null, uso7d: null, modo: modoDeSubida(this.modo), rodada: this.rodada, rapido: this.rapido, fila: [], filaParada: false, shell: false, rotuloLongo: null, ocupado: false, presa: this.presa() };
  }

  // O orquestrador segue a IA escolhida na configuração. Só troca parado:
  // a conversa do motor que sai fica guardada para quando ele voltar.
  acertarMotor() {
    if (!this.orquestrador || this.proc) return;
    const quer = motorDoOrquestrador();
    if (quer === this.motor) return;
    this.sessoesMotor[this.motor] = this.sessao;
    this.motor = quer;
    this.sessao = this.sessoesMotor[quer] || null;
    delete this.sessoesMotor[quer];
    this.volta = null;
    if (sessoesComTextoDeFora.tem(this.sessao)) this.marcarDeFora();
    this.modeloEscolhido = null; // a escolha é de um motor só: o outro não conhece o modelo
    Object.assign(this.info, { motor: quer, modelo: quer === 'codex' ? null : modeloPadrao(), esforco: this.esforco || (quer === 'codex' ? null : esforcoPadrao()), contexto: null, janela: null, uso5h: null, uso7d: null, rotuloLongo: null });
    gravarLista();
  }

  enviar(canal, dado) { enviarTela(canal, { id: this.id, dado }); }
  registrar(ev) {
    if (!ev.ts && !ev.antigo) ev.ts = Date.now(); // horário ao lado de "Claude"
    this.eventos.push(ev);
    // O que a pessoa pediu para carregar de antes não é cortado por causa do que chega agora.
    const teto = 4000 + ((this.historico && this.historico.carregadas) || 0);
    if (this.eventos.length > teto) this.eventos = this.eventos.slice(-(teto - 1000));
    this.enviar('conversa:evento', ev);
  }
  avisarInfo() { this.info.lerNoMeio = config.ler().lerNoMeio !== false; this.info.modeloEscolhido = this.modeloEscolhido; this.info.modeloSub = this.modeloSub; this.enviar('conversa:info', this.info); avisarLista(); }

  argumentos() {
    const args = ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose',
      '--include-partial-messages', '--permission-prompt-tool', 'stdio', '--permission-mode', modoDeSubida(this.modo),
      '--append-system-prompt', INSTRUCAO_MIDIA, ...mostrar.argumentos(),
      // O Claude devolve cada mensagem na hora em que a lê: é como o app sabe que a mandada no
      // meio do trabalho já foi lida (conferido no 2.1.358).
      '--replay-user-messages'];
    if (this.modeloEscolhido) args.push('--model', this.modeloEscolhido);
    if (this.esforco) args.push('--effort', this.esforco);
    // Modo rápido: no modo -p o Claude só libera com o fastMode nas flags.
    if (this.rapido !== null) args.push('--settings', JSON.stringify({ fastMode: this.rapido }));
    for (const p of this.pastasExtras) args.push('--add-dir', p);
    // Aberta sem as configurações do projeto: só as do usuário valem; hooks, MCP e regras da pasta ficam de fora.
    if (this.semProjeto) args.push(...confianca.argumentosSemProjeto());
    // Deixa o Bypass disponível como opção (não liga): só conversa avulsa, só com a opção das Configurações.
    if (!this.orquestrador && bypassLigado()) args.push(PERMITE_BYPASS);
    // Voltar: abre a sessão original cortada naquele ponto, numa sessão nova
    // (--fork-session); a original fica como estava.
    if (this.volta) args.push('--resume', this.volta.de, '--resume-session-at', this.volta.ate, '--fork-session');
    else if (this.sessao) args.push('--resume', this.sessao);
    else if (this.forkDe) args.push('--resume', this.forkDe, '--fork-session');
    return args;
  }

  // Tira a mensagem escolhida e tudo o que veio depois dela do contexto do
  // Claude. Devolve o texto dela, para a tela pôr na caixa e corrigir.
  voltar(ordemDoFim, textoBalao) {
    if (this.motor === 'codex') throw new Error('voltar a conversa ainda não funciona com o Codex');
    const de = this.volta ? this.volta.de : this.sessao;
    if (!de) throw new Error('esta conversa ainda não tem histórico para voltar');
    const p = pontoDeVoltaDoArquivo(de, ordemDoFim, textoBalao, this.volta ? this.volta.ate : null);
    if (this.proc) { this.proc.reiniciando = true; this.proc.stdin.end(); this.proc.kill(); this.proc = null; }
    this.pendentes.clear();
    this.info.ocupado = false;
    if (p.ate) this.volta = { de, ate: p.ate };
    else {
      // Era a primeira mensagem: a conversa recomeça do zero.
      this.volta = null;
      this.anteriores = [...(this.anteriores || []), de].slice(-20);
      this.sessao = null;
    }
    gravarLista();
    this.iniciar();
    return p.texto;
  }

  // --- voltar com os arquivos (plano 7.1) ---------------------------------------------
  // O ponto escolhido, com o identificador da mensagem (o que o Claude pede para voltar arquivos).
  pontoParaVoltar(ordemDoFim, textoBalao) {
    if (this.motor === 'codex') throw new Error('voltar a conversa ainda não funciona com o Codex');
    const de = this.volta ? this.volta.de : this.sessao;
    if (!de) throw new Error('esta conversa ainda não tem histórico para voltar');
    return { de, ...pontoDeVoltaDoArquivo(de, ordemDoFim, textoBalao, this.volta ? this.volta.ate : null, true) };
  }
  // Ensaio (nada muda): o que o Claude diz que voltaria nos arquivos.
  //   { pode: true, lista: [{ caminho, porFora }], mais, menos, bytes }
  //   { pode: false, motivo: 'desligado' | 'sem-ponto' | 'nada-mudou' | 'sem-resposta', erro? }
  async ensaioDeArquivos(sessao, uuid) {
    if (config.ler().pontosDeVolta === false) return { pode: false, motivo: 'desligado' };
    if (!uuid) return { pode: false, motivo: 'sem-ponto' };
    let r;
    try { r = voltarArquivos.conferirResposta(await this.controle('rewind_files', { user_message_id: uuid, dry_run: true }, 8000, 'volta')); } catch (e) { return { pode: false, motivo: 'sem-resposta', erro: String(e.message || e).slice(0, 300) }; }
    if (!r.pode) return { pode: false, motivo: 'sem-ponto', ...(r.erro ? { erro: r.erro } : {}) };
    if (!r.lista.length) return { pode: false, motivo: 'nada-mudou' };
    let escritas = new Map();
    try { escritas = voltarArquivos.ultimasEscritas(arqTranscript(sessao), uuid, this.pasta); } catch { /* sem o histórico, só não marca "mexido por fora" */ }
    return { pode: true, lista: r.lista.map((f) => ({ caminho: f, porFora: voltarArquivos.mexido(f, escritas, this.pasta) })), mais: r.mais, menos: r.menos, bytes: voltarArquivos.tamanho(r.lista, this.pasta) };
  }
  async voltarEnsaio(ordemDoFim, textoBalao) {
    const p = this.pontoParaVoltar(ordemDoFim, textoBalao);
    return { texto: p.texto, arquivos: await this.ensaioDeArquivos(p.de, p.uuid) };
  }
  // Volta os arquivos e, com escopo 'tudo', também a conversa. Antes de pedir a volta ao
  // Claude, guarda os arquivos como estão agora numa pasta nova; sem conseguir guardar,
  // nada muda. A lista vem de um ensaio feito aqui, na hora (a tela não decide a lista).
  async voltarComArquivos(ordemDoFim, textoBalao, escopo) {
    if (!['tudo', 'arquivos'].includes(escopo)) throw new Error('escopo desconhecido');
    const p = this.pontoParaVoltar(ordemDoFim, textoBalao);
    const e = await this.ensaioDeArquivos(p.de, p.uuid);
    if (!e.pode) throw new Error(`não há arquivos para voltar neste ponto (${e.erro || e.motivo}); nada mudou`);
    const copia = voltarArquivos.copiar(e.lista.map((x) => x.caminho), this.pasta, voltarArquivos.destinoNovo());
    if (!copia.ok) throw new Error(`não consegui guardar a cópia dos arquivos antes de voltar (${copia.erro}); nada mudou`);
    const onde = voltarArquivos.exibir(copia.pasta);
    let r;
    try { r = voltarArquivos.conferirResposta(await this.controle('rewind_files', { user_message_id: p.uuid }, 60000, 'volta')); } catch (err) {
      const texto = `O Claude não respondeu ao pedido de voltar os arquivos: não sei se eles mudaram. A cópia de como estavam antes ficou em ${onde}.`;
      this.registrar({ tipo: 'aviso', texto, pasta: copia.pasta });
      throw new Error(texto);
    }
    if (!r.pode) throw new Error(`o Claude não voltou os arquivos${r.erro ? ` (${r.erro})` : ''}. A cópia feita antes ficou em ${onde}.`);
    const n = r.lista.length || e.lista.length;
    const resumo = { n, mais: r.lista.length ? r.mais : e.mais, menos: r.lista.length ? r.menos : e.menos, copia: copia.pasta, copiaExibir: onde, bytes: copia.bytes };
    const texto = escopo === 'tudo' ? this.voltar(ordemDoFim, textoBalao) : p.texto;
    // Depois de a conversa recarregar (se voltou junto), para a linha ficar à vista.
    const trecho = String(p.texto || '').replace(/\s+/g, ' ').trim();
    this.registrar({ tipo: 'aviso', texto: `↩ ${n === 1 ? '1 arquivo voltou' : `${n} arquivos voltaram`} ao que ${n === 1 ? 'era' : 'eram'} antes de «${trecho.length > 60 ? `${trecho.slice(0, 60)}…` : trecho}» (+${resumo.mais} −${resumo.menos} linhas). A cópia de como ${n === 1 ? 'estava' : 'estavam'} ficou em ${onde}.`, pasta: copia.pasta });
    return { texto, arquivos: resumo };
  }

  // --- a pasta da conversa e o porteiro dela (confianca.js; plano 3.1) -----------------
  // O histórico que a conversa mostra antes de o motor subir (o mesmo que o iniciar carrega).
  historicoGuardado() {
    const de = this.volta ? this.volta.de : this.sessao || this.forkDe || null;
    if (!de) { this.historico = null; return []; }
    const p = paginaDoHistorico(de, this.volta ? this.volta.ate : null);
    // De onde veio e até onde foi lido: é o que o "carregar as anteriores" continua.
    this.historico = { sessao: de, inicio: p.inicio, haMais: p.haMais, carregadas: 0 };
    return p.eventos;
  }
  // "Carregar as anteriores" (plano 3.4): a conversa reaberta mostra só as últimas mensagens;
  // isto traz a página de antes e a põe no começo. Não relê o que já está na tela.
  carregarAnteriores() {
    const h = this.historico;
    if (this.motor === 'codex' || !h || !h.haMais) return { ok: false, haMais: false, novas: 0 };
    const p = paginaDoHistorico(h.sessao, null, h.inicio);
    h.inicio = p.inicio;
    h.haMais = p.haMais;
    h.carregadas += p.eventos.length;
    this.eventos = [...p.eventos, ...this.eventos];
    this.enviar('conversa:tudo', this.estado());
    return { ok: true, haMais: h.haMais, novas: p.eventos.length };
  }
  // O Claude numa pasta que não é a pessoal só sobe depois de a pessoa aceitar o que a
  // pasta configura (hooks, MCP, regras, instruções), e só se nada mudou desde o aceite.
  // O Codex tem a confiança dele (não lê as configurações do Claude) e não passa por aqui.
  precisaDoPorteiro() { return this.motor === 'claude' && this.pasta !== PASTA && !this.semProjeto; }
  // O que a tela desenha no cartão de confiança (ou null): só dado conferido e limitado.
  cartaoDaPasta() {
    const p = this.porteiro;
    if (!p || !p.perguntando || !p.resultado) return null;
    const r = p.resultado;
    return { pasta: r.pasta, exibir: exibirPasta(r.pasta), estado: r.estado, motivos: r.motivos, lembrar: r.lembrar, oQueRoda: r.oQueRoda, mudancas: r.mudancas, avisos: r.avisos, incerta: r.incerta };
  }
  avisarSemPasta() {
    const texto = `A pasta desta conversa não existe mais: ${exibirPasta(this.pasta)}. A conversa não abre em outro lugar por conta própria; se a pasta voltar, ela abre de novo.`;
    // Uma vez só enquanto a pasta estiver sumida (cada mensagem tentada não repete a linha).
    if (this.semPastaAvisado) return;
    this.semPastaAvisado = true;
    this.registrar({ tipo: 'erro', texto });
  }
  // Confere a pasta (uma conferência por vez). Aceita e igual ao aceite: sobe. Senão, o
  // cartão vai para a tela e a conversa espera a resposta (responderPasta).
  conferirPasta() {
    if (this.porteiro) return this.porteiro.fim;
    const p = { resultado: null, perguntando: false, fim: null };
    this.porteiro = p;
    p.fim = (async () => {
      let r;
      try {
        // Pasta de projeto com agente em container: o agente escreve nela a qualquer momento, então
        // o aceite não fica guardado em disco. Sem conseguir saber, vale como se fosse (pergunta).
        let container = true;
        try { container = (await pastaComContainer(this.pasta)) === true; } catch { container = true; }
        r = await confianca.verificar(this.pasta, { container });
      } catch (e) {
        if (this.porteiro === p) { this.porteiro = null; this.registrar({ tipo: 'erro', texto: `Não deu para conferir a pasta desta conversa (${exibirPasta(this.pasta)}): ${String((e && e.message) || e).slice(0, 300)}` }); }
        return false;
      }
      if (this.porteiro !== p) return false; // a conversa fechou no meio
      p.resultado = r;
      if (!r.perguntar) return this.liberarPasta(p);
      // Já aceita nesta abertura do app, igualzinha (mesma impressão digital) e conferida por inteiro:
      // não pergunta de novo a cada reinício da conversa. Vale só na memória; fechou o app, pergunta.
      if (this.impressaoAceita && this.impressaoAceita === r.impressao && !r.incerta.length) return this.liberarPasta(p);
      p.perguntando = true;
      this.enviar('conversa:tudo', this.estado());
      avisarLista();
      return false;
    })();
    return p.fim;
  }
  // Logo antes de subir: mede de novo. Mudou entre a conferência e a subida: confere outra vez.
  async liberarPasta(p) {
    const c = await confianca.conferirNaHora(p.resultado);
    if (this.porteiro !== p) return false;
    this.porteiro = null;
    if (!c.ok) {
      if (c.motivo === 'pasta-sumiu' || ++this.tentativasPasta > 3) {
        if (c.motivo === 'pasta-sumiu') this.avisarSemPasta();
        else this.registrar({ tipo: 'erro', texto: `A pasta desta conversa (${exibirPasta(this.pasta)}) está mudando enquanto o app confere. Tente abrir de novo.` });
        this.tentativasPasta = 0;
        this.enviar('conversa:tudo', this.estado());
        return false;
      }
      return this.conferirPasta();
    }
    this.tentativasPasta = 0;
    this.passe = true;
    this.iniciar();
    this.andarFila();
    return !!this.proc;
  }
  // "Permitir sempre neste projeto": o Claude grava a regra em .claude/settings.local.json da
  // pasta, e isso muda a impressão digital dela. A pessoa acabou de aprovar exatamente essa
  // regra no cartão de permissão, então o cartão da pasta não precisa voltar por causa dela:
  // o app confere a pasta de novo e renova o aceite SÓ se a única diferença for essa regra
  // (e o arquivo onde ela mora). Qualquer outra mudança fica para o cartão mostrar.
  reaceitarDepoisDoSempre(atualizacoes, ms = 1200) {
    if (!this.precisaDoPorteiro()) return null;
    const regras = new Set((atualizacoes || []).flatMap((a) => (a && Array.isArray(a.rules) ? a.rules : [])).map((r) => `${r.toolName}${typeof r.ruleContent === 'string' && r.ruleContent ? `(${r.ruleContent})` : ''}`));
    if (!regras.size) return null;
    const pasta = this.pasta;
    const fim = new Promise((ok) => {
      const t = setTimeout(async () => {
        try {
          const r = await confianca.verificar(pasta);
          const itens = r.estado === 'mudou' && r.mudancas && !r.mudancas.mais ? r.mudancas.itens : null;
          const soARegra = !!itens && itens.length > 0 && itens.some((m) => m.tipo === 'allow') && itens.every((m) => (m.tipo === 'allow' && m.acao === 'novo' && m.item && regras.has(m.item.regra))
            || (m.tipo === 'arquivo' && (m.acao === 'novo' || m.acao === 'mudou') && /(^|\/)\.claude\/settings\.local\.json$/.test(m.rotulo || '')));
          if (soARegra && r.lembrar) { await confianca.aceitar(r); ok(true); return; }
        } catch { /* sem renovar: o cartão pergunta na próxima subida */ }
        ok(false);
      }, ms);
      if (t.unref) t.unref();
    });
    this.ultimoReaceite = fim; // os testes esperam por ele
    return fim;
  }
  // A resposta ao cartão: 'confiar' (grava o aceite do que a pessoa VIU e abre), 'sem'
  // (abre sem as configurações do projeto, desta vez e nas próximas) ou 'cancelar'.
  async responderPasta(escolha) {
    const p = this.porteiro;
    if (!p || !p.perguntando) return { ok: false, erro: 'não há pedido de confiança da pasta esperando resposta' };
    if (!['confiar', 'sem', 'cancelar'].includes(escolha)) return { ok: false, erro: 'resposta desconhecida' };
    if (escolha === 'cancelar') {
      this.porteiro = null;
      this.enviar('conversa:tudo', this.estado());
      avisarLista();
      return { ok: true, aberta: false };
    }
    if (escolha === 'sem') {
      this.porteiro = null;
      this.semProjeto = true;
      gravarLista();
      this.iniciar();
      this.andarFila();
      avisarLista();
      return { ok: true, aberta: !!this.proc };
    }
    // Se a pasta mudou entre o cartão e o clique, o aceite não vale: o cartão volta com o que há agora.
    const c = await confianca.conferirNaHora(p.resultado);
    if (this.porteiro !== p) return { ok: false, erro: 'a conversa fechou' };
    if (!c.ok) {
      this.porteiro = null;
      if (c.motivo === 'pasta-sumiu') { this.avisarSemPasta(); this.enviar('conversa:tudo', this.estado()); return { ok: true, aberta: false }; }
      await this.conferirPasta();
      return { ok: true, aberta: !!this.proc, mudou: true };
    }
    const aceite = await confianca.aceitar(p.resultado);
    if (this.porteiro !== p) return { ok: false, erro: 'a conversa fechou' };
    this.impressaoAceita = p.resultado.impressao;
    this.porteiro = null;
    this.passe = true;
    this.iniciar();
    this.andarFila();
    avisarLista();
    return { ok: true, aberta: !!this.proc, lembrado: aceite.lembrado === true };
  }

  iniciar({ primeiraMensagem } = {}) {
    if (this.proc) return;
    this.acertarMotor();
    if (this.pasta !== PASTA) {
      // A conversa nunca cai para a pasta pessoal por conta própria: pasta que sumiu é erro.
      if (!ehPasta(this.pasta)) {
        if (!this.eventos.length) this.eventos = this.motor === 'codex' ? [] : this.historicoGuardado();
        this.avisarSemPasta();
        this.enviar('conversa:tudo', this.estado());
        return;
      }
      this.semPastaAvisado = false;
      if (this.precisaDoPorteiro() && !this.passe) {
        // O que já está na tela fica (a conversa parada atrás do cartão continua legível); só
        // uma conversa ainda sem nada carregado busca o histórico guardado.
        if (!this.porteiro) { if (!this.eventos.length) this.eventos = this.historicoGuardado(); this.enviar('conversa:tudo', this.estado()); }
        this.conferirPasta();
        return;
      }
    }
    this.passe = false;
    if (this.motor === 'codex') {
      const retomando = !!this.sessao;
      this.eventos = []; // o histórico chega quando o Codex retoma a conversa
      this.enviar('conversa:tudo', this.estado());
      codex.iniciar(this, { comando: ias.comando('codex', config.ler().iasCaminhos), cwd: this.pasta, env: ambienteLimpo(), ctx: CTX_CODEX });
      if (!retomando && primeiraMensagem) this.mandar(primeiraMensagem);
      return;
    }
    const args = this.argumentos();
    const retomando = !!(this.volta || this.sessao || this.forkDe);
    this.eventos = this.historicoGuardado();
    this.enviar('conversa:tudo', this.estado());

    // O caminho escolhido na engrenagem (IAs conectadas), se houver e for
    // executável; senão 'claude' do PATH.
    // Fora do terminal o Claude só guarda os pontos de volta dos arquivos (o "voltar arquivos"
    // do ✎) se nasce com esta variável (conferido no 2.1.326). Desligável nas Configurações.
    const env = ambienteLimpo();
    if (config.ler().pontosDeVolta !== false) env.CLAUDE_CODE_ENABLE_SDK_FILE_CHECKPOINTING = '1';
    if (this.modeloSub) Object.assign(env, ambienteDosSubagentes(this.modeloSub));
    const proc = spawn(ias.comando('claude', config.ler().iasCaminhos), args, { cwd: this.pasta, env, stdio: ['pipe', 'pipe', 'pipe'] });
    this.proc = proc;
    proc.permiteBypass = args.includes(PERMITE_BYPASS);
    // Pedidos pendentes eram do processo anterior.
    this.pedidoModelo = null; this.modeloDepois = undefined; this.pedidosEsforco = new Set();
    this.recusarControles('o Claude reiniciou');
    // O que rodava em segundo plano era do processo anterior.
    this.info.fundo = 0;
    // A versão é a do processo novo: só vale depois do init dele.
    this.versaoViva = null; this.pedidosEnviados.clear(); this.capPendentes = [];
    this.mandadas.clear();
    this.devolverEntregues();
    let iniciou = false;
    proc.on('error', (e) => this.registrar({ tipo: 'erro', texto: `Não consegui abrir o Claude: ${e.message}` }));
    let erroTexto = '';
    proc.stderr.on('data', (d) => { erroTexto = (erroTexto + d).slice(-4000); });
    proc.on('exit', (codigo) => {
      if (this.proc === proc) { this.proc = null; this.recusarControles('o Claude saiu'); this.devolverEntregues(); }
      let expirou = false;
      if (proc.reiniciando) return; // /restart ou voltar: já subiu outro
      if (proc.encerrando) return;  // rodada desligada: encerrar() já avisou
      // Sessão guardada que o Claude não acha mais: a próxima começa do zero.
      if (codigo && this.volta && !iniciou) {
        // A volta não abriu: desiste dela e continua na sessão original.
        this.volta = null; gravarLista();
        this.registrar({ tipo: 'erro', texto: 'Não consegui voltar a conversa; ela continua como estava.' });
      } else if (codigo && retomando && !iniciou && /No conversation found/i.test(erroTexto)) {
        // Só a sessão que o Claude não acha mais começa do zero. Outro erro
        // (rede, versão, permissão) mostra a mensagem e mantém a sessão.
        this.sessao = null; gravarLista();
        expirou = true;
      }
      this.info.ocupado = false;
      this.pendentes.clear();
      this.avisarInfo();
      this.registrar({ tipo: 'fim', texto: codigo ? `O Claude parou (código ${codigo}). ${erroTexto.trim().split('\n').slice(-3).join(' ')}` : 'A conversa foi pausada.' });
      if (expirou) this.registrar({ tipo: 'aviso', texto: 'Esta conversa expirou: o Claude apaga do disco as conversas antigas depois de um prazo (a configuração cleanupPeriodDays dele). A próxima mensagem começa uma conversa nova, na mesma pasta. Para tirá-la da lista, use o Arquivar do ⋯.' });
    });
    readline.createInterface({ input: proc.stdout }).on('line', (l) => {
      let d;
      try { d = JSON.parse(l); } catch { return; }
      if (d.type === 'system' && d.subtype === 'init') iniciou = true;
      this.tratar(d);
    });
    if (!retomando && primeiraMensagem) this.mandar(primeiraMensagem);
  }

  tratar(d) {
    const info = this.info;
    switch (d.type) {
      case 'system':
        // Lista de comandos (/…) para o autocompletar da caixa de texto.
        // O init traz o nome de todos os comandos; o commands_changed traz a
        // descrição de parte deles. A lista é a união dos dois.
        if (d.subtype === 'init' && Array.isArray(d.slash_commands)) {
          this.nomesComandos = d.slash_commands.filter((n) => !n.startsWith('__'));
          this.juntarComandos();
        }
        // Tarefas em segundo plano (a lista vem em "tasks"): a faixa de atividade
        // só precisa de quantas são. A tela é avisada quando o número muda.
        if (d.subtype === 'background_tasks_changed') {
          const n = Array.isArray(d.tasks) ? d.tasks.length : 0;
          if ((this.info.fundo || 0) !== n) { this.info.fundo = n; this.avisarInfo(); }
        }
        if (d.subtype === 'commands_changed' && Array.isArray(d.commands)) {
          this.descComandos = new Map(d.commands.map((c) => [c.name, { descricao: c.description || '', dica: c.argumentHint || c.argument_hint || '' }]));
          this.juntarComandos();
        }
        if (d.subtype === 'init') {
          info.modelo = emUso(this.modeloEscolhido, d.model); info.pasta = d.cwd;
          this.initInfo = { versao: d.claude_code_version || null, modelo: d.model, pasta: d.cwd, modo: d.permissionMode || null,
            mcp: Array.isArray(d.mcp_servers) ? d.mcp_servers : [], ferramentas: Array.isArray(d.tools) ? d.tools.length : null,
            estilo: d.output_style || null, chave: d.apiKeySource || null, sessao: d.session_id || null };
          if (this.forkDe && !this.volta) { this.forkDe = null; }
          // Quem manda no modelo é o Claude: se o init diz outro dos modelos
          // do botão (ex.: /model digitado), a escolha guardada acompanha.
          // Um modelo que a lista ainda não conhece (o "opus" que acabou de ganhar versão) não muda a escolha.
          if (this.modeloEscolhido && modelos.idDe(this.modeloEscolhido) !== d.model && !eDoApelido(this.modeloEscolhido, d.model)) {
            const k = modelos.chaveDe(d.model);
            if (k) { this.modeloEscolhido = k; gravarLista(); }
          }
          if (d.permissionMode) this.guardarModo(d.permissionMode);
          this.versaoDoInit(d.claude_code_version);
          if (this.volta) this.sessaoDaVolta = d.session_id;
          else if (this.sessao !== d.session_id) {
            // Sessão nova no mesmo processo (ex.: /clear): a velha vai para
            // anteriores (o id é o do init; o new_conversation_id do
            // conversation_reset não é o da sessão).
            if (this.sessao) this.anteriores = [...(this.anteriores || []).filter((s) => s !== this.sessao), this.sessao].slice(-20);
            this.sessao = d.session_id; gravarLista();
          }
          this.avisarInfo();
          // O nome dado com o Claude fechado (renomear) vai agora, que a sessão existe.
          if (this.nomeAoSubir && this.sessao && !this.volta) this.mandarNome(this.nomeAoSubir);
        }
        if (d.subtype === 'status' && d.permissionMode) this.guardarModo(d.permissionMode);
        // Andamento de um pedido do app que demora: hoje, só a pergunta rápida (/btw).
        if (d.subtype === 'control_request_progress') {
          const p = this.lado.pendente;
          const a = p && p.reqId && d.request_id === p.reqId ? perguntaDeLado.conferirAndamento(d) : null;
          if (a) { p.andamento = a; this.ladoAvisar(); }
        }
        // Tarefas em segundo plano (o /tasks do app).
        if (d.subtype === 'task_started' && d.task_id) this.tarefas.set(d.task_id, { id: d.task_id, descricao: d.description || '', tipo: d.subagent_type || d.task_type || '', status: 'running', inicio: Date.now() });
        if ((d.subtype === 'task_notification' || d.subtype === 'task_updated') && d.task_id) {
          const t = this.tarefas.get(d.task_id) || { id: d.task_id, descricao: d.summary || '', tipo: '', inicio: Date.now() };
          if (d.status) t.status = d.status;
          if (d.summary) t.resumo = d.summary;
          this.tarefas.set(d.task_id, t);
          while (this.tarefas.size > 50) this.tarefas.delete(this.tarefas.keys().next().value);
        }
        if (d.subtype === 'session_title_changed' && typeof d.title === 'string' && d.title.trim() && !this.orquestrador) {
          // O nome da sessão (/rename) vira o título; o orquestrador mantém o dele.
          this.titulo = d.title.replace(/\s+/g, ' ').trim().slice(0, 200);
          gravarLista(); avisarLista();
        }
        return;
      case 'conversation_reset':
        this.limparDeFora();
        // /clear (e afins): a conversa recomeça no mesmo processo. A tela
        // limpa e fica a divisória; a sessão nova chega pelo init.
        this.eventos = [];
        this.historico = null; // a conversa nova não tem "mensagens anteriores" para carregar
        this.pendentes.clear();
        this.marcarRodada(false); // conversa limpa: o que a rodada tinha carregado não está mais no contexto
        this.registrar({ tipo: 'limpa' });
        this.enviar('conversa:tudo', this.estado());
        avisarLista();
        return;
      case 'control_response': {
        // Resposta do Claude a um pedido do app (set_model, apply_flag_settings).
        const r = d.response || {};
        this.anotarCapacidade(r);
        const ctl = this.controles.get(r.request_id);
        if (ctl) {
          this.controles.delete(r.request_id); clearTimeout(ctl.timer);
          if (r.subtype === 'success') ctl.ok(r.response || {}); else ctl.falha(new Error(r.error || 'o Claude recusou o pedido'));
          return;
        }
        if (this.pedidoModelo && r.request_id === this.pedidoModelo.id) this.modeloRespondido(r);
        if (this.pedidosEsforco.delete(r.request_id) && r.subtype !== 'success') this.esforcoPorReinicio();
        return;
      }
      case 'stream_event': {
        const e = d.event || {};
        if (d.parent_tool_use_id) return;
        if (e.type === 'message_start') this.turnoDoClaude();
        if (e.type === 'content_block_delta' && e.delta && e.delta.type === 'text_delta') this.enviar('conversa:parcial', e.delta.text);
        if (e.type === 'message_start') this.enviar('conversa:parcial', null);
        return;
      }
      case 'assistant': {
        if (erroDeLogin(d)) {
          this.loginRecusado = true;
          this.ultimoTexto = TEXTO_LOGIN;
          this.registrar({ tipo: 'login', detalhe: detalheDoErro(d.message) });
          return;
        }
        if (!d.parent_tool_use_id && d.message.model !== '<synthetic>') this.turnoDoClaude();
        const u = d.message.usage;
        if (u && !d.parent_tool_use_id) {
          info.contexto = (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0);
          this.avisarInfo();
        }
        // O que foi mostrado pela ferramenta vira texto; o resumo da API vira nota (mostrar.js).
        const message = d.parent_tool_use_id ? d.message : mostrar.paraTela(d.message);
        if (!d.parent_tool_use_id) {
          const t = (message.content || []).filter((b) => b.type === 'text').map((b) => b.text).join(' ').trim();
          if (t) this.ultimoTexto = t;
          if (t) this.visto.texto = true;
          if (MIDIA_NO_TEXTO.test(t)) this.visto.midia = true;
        }
        const nd = comandoIndisponivel(d, this.ultimoMandado);
        this.registrar({ tipo: 'assistant', message, sub: d.parent_tool_use_id || null, ...(nd ? { naoDisponivel: nd.nome, comando: nd.comando } : {}) });
        return;
      }
      case 'user':
        if (d.isReplay && this.mandadas.has(d.uuid)) { this.leuDaFila(d.uuid); return; }
        this.registrar({ tipo: 'user', message: d.message, sub: d.parent_tool_use_id || null });
        return;
      case 'rate_limit_event': {
        const w = (d.rate_limit_info || {}).unifiedWindows || {};
        if (w.five_hour) info.uso5h = Math.round(w.five_hour.utilization * 100);
        if (w.seven_day) info.uso7d = Math.round(w.seven_day.utilization * 100);
        this.avisarInfo();
        return;
      }
      case 'result': {
        // 1ª resposta depois de voltar: a sessão nova já está gravada.
        if (this.volta && this.sessaoDaVolta) {
          this.anteriores = [...(this.anteriores || []), this.volta.de].slice(-20);
          this.sessao = this.sessaoDaVolta;
          this.volta = null; this.sessaoDaVolta = null;
          gravarLista();
        }
        const mu = Object.values(d.modelUsage || {})[0];
        if (mu && mu.contextWindow) info.janela = mu.contextWindow;
        // Turno que caiu no login recusado: o cartão já explicou; o erro não aparece de novo.
        const explicado = !!this.loginRecusado;
        this.loginRecusado = false;
        this.fimDeTurno({ erro: d.is_error, duracao: d.duration_ms, texto: d.is_error ? d.result : null, explicado });
        return;
      }
      case 'control_request':
        if (d.request && d.request.subtype === 'can_use_tool') {
          const falta = d.request.tool_name === 'AskUserQuestion' && !this.visto.cobrou ? perguntaSemMostrar(d.request.input, this.visto) : null;
          if (falta) {
            this.visto.cobrou = true;
            this.escrever({ type: 'control_response', response: { subtype: 'success', request_id: d.request_id, response: { behavior: 'deny', message: falta.paraOClaude } } });
            this.registrar({ tipo: 'aviso', texto: falta.naTela });
            return;
          }
          // motivo: por que o Claude pergunta (pode vir com códigos de cor do terminal: limpa).
          // sempre: a regra que ele sugere gravar, já conferida (permissao-sempre.js); a sugestão
          // crua fica só neste processo (propriedade que não viaja para a tela).
          const motivo = d.request.decision_reason ? String(d.request.decision_reason).replace(/\x1b\[[0-9;]*[A-Za-z]/g, '').replace(/[\u0000-\u0008\u000b-\u001f]/g, '').trim().slice(0, 600) : null;
          const p = { id: d.request_id, ferramenta: d.request.tool_name, entrada: d.request.input, motivo: motivo || null, sempre: permSempre.resumo(d.request.permission_suggestions) };
          Object.defineProperty(p, 'sugestoes', { value: d.request.permission_suggestions, enumerable: false });
          this.pendentes.set(d.request_id, p);
          this.enviar('conversa:pedido', p);
          avisarLista();
          const q = (p.entrada && p.entrada.questions && p.entrada.questions[0]) || null;
          avisar({ tipo: 'pedido', id: this.id, titulo: this.titulo, orquestrador: this.orquestrador,
            texto: q ? `${q.header ? q.header + ': ' : ''}${q.question}` : `Quer usar ${p.ferramenta}${p.entrada && p.entrada.command ? `: ${p.entrada.command}` : ''}` });
        } else if (d.request && d.request.subtype === 'mcp_message' && d.request.server_name === mostrar.SERVIDOR) {
          // A ferramenta "mostrar" do próprio app: responde na hora, sem cartão.
          const r = mostrar.responder(d.request.message, { aoMostrar: (v) => { if (v.texto) this.visto.texto = true; if (v.midia) this.visto.midia = true; } });
          this.escrever({ type: 'control_response', response: { subtype: 'success', request_id: d.request_id, response: { mcp_response: r } } });
        } else if (d.request && d.request.subtype === 'elicitation') {
          // Um servidor MCP pede um dado à pessoa (formulário ou página): vira cartão. O
          // pedido vai à tela já conferido e limitado (elicitacao.js); nada dele é confiável.
          const p = { id: d.request_id, tipo: 'elicitacao', ferramenta: 'MCP', entrada: {}, ...elicitacao.normalizar(d.request) };
          this.pendentes.set(d.request_id, p);
          this.enviar('conversa:pedido', p);
          avisarLista();
          avisar({ tipo: 'pedido', id: this.id, titulo: this.titulo, orquestrador: this.orquestrador, texto: `O servidor ${p.servidor} (MCP) pede um dado` });
        } else {
          // Pedido que o app não atende: sem resposta, o Claude esperaria para
          // sempre. Erro na hora, e uma linha na conversa dizendo o quê.
          const tipo = String((d.request && d.request.subtype) || 'sem tipo').slice(0, 60);
          this.escrever({ type: 'control_response', response: { subtype: 'error', request_id: d.request_id, error: `o App de Orquestração não atende o pedido ${tipo}` } });
          this.registrar({ tipo: 'aviso', texto: `Pedido não suportado: ${tipo} (o app recusou; a conversa segue sem ele)` });
        }
        return;
      case 'control_cancel_request':
        // O Claude desistiu de um pedido (ex.: o turno foi interrompido): o cartão fecha.
        if (this.pendentes.delete(d.request_id)) { this.enviar('conversa:cancelado', d.request_id); this.enviar('conversa:respondido', d.request_id); avisarLista(); }
        return;
      default:
    }
  }

  // Fim de turno (Claude ou Codex): a IA parou e espera o usuário (a tela
  // decide se avisa).
  // Turno que o próprio Claude começou (um lembrete agendado, uma tarefa em segundo plano que
  // terminou): o app não mandou nada, mas ele está respondendo. Passa a valer "trabalhando":
  // o que a pessoa mandar pela caixa entra na fila e só vai quando esse turno acabar. Antes a
  // mensagem ia na hora e o balão dela aparecia no meio da resposta do Claude.
  turnoDoClaude() {
    if (this.info.ocupado) return;
    this.info.ocupado = true;
    this.avisarInfo();
  }
  fimDeTurno({ erro = false, duracao = null, texto = null, explicado = false } = {}) {
    this.info.ocupado = false;
    this.visto = { texto: false, midia: false, cobrou: false };
    this.tentarSondar();
    // O turno acabou: pedido que ficou sem resposta não vale mais (o cartão fecha).
    if (this.pendentes.size) {
      for (const id of this.pendentes.keys()) this.enviar('conversa:respondido', id);
      this.pendentes.clear();
      avisarLista();
    }
    this.avisarInfo();
    this.registrar({ tipo: 'resultado', erro, duracao, texto: erro && !explicado ? texto : null, ...(erro && explicado ? { explicado: true } : {}) });
    if (!this.desligando && !this.bastidor) avisar({ tipo: 'resposta', id: this.id, titulo: this.titulo, orquestrador: this.orquestrador, texto: this.ultimoTexto || (erro ? 'Terminou com erro.' : 'Terminou.') });
    this.ultimoTexto = '';
    if (this.desligando) { this.desligando = false; this.encerrar(); return; }
    this.fimDeTurnoDepois();
  }
  fimDeTurnoDepois() {
    if (this.reiniciarDepois) { const porque = this.reiniciarDepois; this.reiniciarDepois = false; this.reiniciar(); if (porque) this.registrar({ tipo: 'aviso', texto: porque === 'esforco' ? AVISO_REINICIO : `A conversa reiniciou. ${AVISO_FUNDO}` }); }
    // O turno acabou: a próxima mensagem da fila da caixa vai (uma por turno).
    this.andarFila();
  }

  juntarComandos() {
    const desc = this.descComandos || new Map();
    const nomes = new Set([...(this.nomesComandos || []), ...desc.keys()]);
    this.comandos = listaComandos.montar({ motor: 'claude', anunciados: [...nomes], descricoes: desc });
    this.enviar('conversa:comandos', this.comandos);
  }

  escrever(o) {
    if (!this.proc) return false;
    if (o && o.type === 'control_request' && o.request_id && o.request) {
      this.pedidosEnviados.set(o.request_id, o.request.subtype);
      // Pedido que nunca teve resposta não segura memória.
      if (this.pedidosEnviados.size > 200) this.pedidosEnviados.delete(this.pedidosEnviados.keys().next().value);
    }
    this.proc.stdin.write(JSON.stringify(o) + '\n');
    return true;
  }

  // --- registro de capacidades (capacidades.js) ---
  // Resposta do Claude a um pedido do app: anota se o subtipo é atendido.
  anotarCapacidade(r) {
    const sub = this.pedidosEnviados.get(r.request_id);
    if (sub === undefined) return;
    this.pedidosEnviados.delete(r.request_id);
    const como = String(r.request_id).startsWith('sonda-') ? 'sonda' : 'uso';
    if (this.versaoViva) registroCap.anotar(this.versaoViva, sub, r, como);
    else if (this.capPendentes.length < 50) this.capPendentes.push([sub, r, como]);
  }
  // O init disse a versão: o que foi respondido antes dele vai para ela, e a
  // primeira vez de cada processo sonda em segundo plano o que falta saber.
  versaoDoInit(v) {
    if (typeof v !== 'string' || !v || v === this.versaoViva) return;
    this.versaoViva = v;
    registroCap.viu(v);
    for (const [sub, r, como] of this.capPendentes) registroCap.anotar(v, sub, r, como);
    this.capPendentes = [];
    if (sondaLigada()) { this.querSondar = true; this.tentarSondar(); }
  }
  // A sonda só roda com a conversa parada: nunca no meio de uma resposta (ela
  // não foi provada contra o Claude de verdade com um turno em andamento).
  // Quem chama: o init (se a conversa estiver parada) e o fim de cada turno.
  tentarSondar() {
    if (!this.querSondar || this.info.ocupado) return;
    this.querSondar = false;
    setImmediate(() => { this.sondar().catch(() => {}); });
  }
  // Pergunta, um por vez e com tempo limite, os subtipos só de leitura que a
  // versão ainda não tem no registro. Nunca um pedido que muda a conversa.
  async sondar(ms = 8000) {
    const v = this.versaoViva;
    if (!v || this.motor !== 'claude' || sondando.has(v)) return;
    sondando.add(v);
    try {
      await registroCap.carregado;
      for (const s of registroCap.faltam(v, capacidades.SONDAVEIS)) {
        if (this.versaoViva !== v || !this.proc) break;
        if (this.info.ocupado) { this.querSondar = true; break; } // o usuário mandou outra mensagem: continua no fim do turno
        try { await this.controle(s, {}, ms, 'sonda'); } catch { /* sem resposta ou "não atende": o registro já anotou o que deu */ }
      }
    } finally { sondando.delete(v); }
  }
  // O que se sabe do Claude desta conversa: { motor, versao, subtipos, sondaveis }.
  // subtipos[x] = { atende: true|false, como: 'uso'|'sonda', quando }; subtipo
  // ausente = ainda não se sabe.
  capacidades() {
    if (this.motor !== 'claude') return { motor: this.motor, versao: null, subtipos: {}, sondaveis: [] };
    const versao = this.versaoViva || (this.initInfo && this.initInfo.versao) || null;
    return { motor: 'claude', versao, subtipos: versao ? registroCap.daVersao(versao) : {}, sondaveis: [...capacidades.SONDAVEIS] };
  }

  // imagens: [{ tipo: 'image/png', dados: '<base64>' }] (coladas ou arrastadas).
  // exibir: o que aparece no balão quando é diferente do que vai ao Claude
  // (ex.: "@nota:x" no balão; o conteúdo da nota vai junto para o Claude).
  // doUsuario: a mensagem foi digitada na caixa (daCaixa e a fila dela). Só essa leva a
  // saída dos comandos "!" que a pessoa rodou; recado, workflow, pedido do app e comando
  // ("/x") nunca levam.
  mandar(texto, imagens = [], exibir = null, { doUsuario = false } = {}) {
    // Comando de desligar no orquestrador: quando ele terminar, a rodada acaba de vez.
    const desligar = config.ler().comandoDesligar;
    if (this.orquestrador && desligar && texto.trim().split(/\s/)[0] === desligar) this.desligando = true;
    // Comando que abre a rodada (pelo botão ou digitado): a rodada passa a estar aberta.
    const inicial = config.ler().comandoInicial;
    if (this.orquestrador && inicial && texto.trim().split(/\s/)[0] === inicial) this.marcarRodada(true);
    // Mensagem de workflow, de tópico aprovado/recusado ou recado de agente (por trás): a
    // resposta não vira notificação.
    this.bastidor = /^<orq-(workflow|topico|recado|reuniao) /.test(texto);
    if (!this.proc) this.iniciar();
    // A conversa não subiu (cartão da pasta esperando resposta, pasta conferindo ou pasta que
    // sumiu): a mensagem espera na fila, à vista, e vai quando a conversa abrir. Nada se perde.
    if (!this.proc && this.motor === 'claude' && this.pasta !== PASTA) { this.porNaFila(texto, imagens, exibir); return false; }
    // Conversa avulsa ganha o nome da primeira coisa escrita nela.
    // Comando ("/model", "/rename x") não é assunto: o título espera a próxima.
    if (!this.orquestrador && /^Conversa \d+$/.test(this.titulo) && !texto.trim().startsWith('/')) {
      this.titulo = texto.replace(/\s+/g, ' ').trim().slice(0, 40);
      gravarLista();
    }
    this.info.ocupado = true;
    this.avisarInfo();
    this.ultimoMandado = imagens.length ? '' : String(texto || ''); // para dizer qual comando o Claude recusou
    this.visto = { texto: false, midia: imagens.length > 0 || MIDIA_NO_TEXTO.test(String(texto || '')), cobrou: false };
    const { content, mostrado } = this.conteudo(texto, imagens, exibir);
    this.registrar({ tipo: 'user', message: { role: 'user', content: mostrado }, local: true });
    if (this.motor === 'codex') return codex.mandar(this, texto, imagens);
    return this.escreverMensagem(content, texto, doUsuario);
  }
  // Como a mensagem vai ao motor (content) e como o balão a mostra (mostrado).
  conteudo(texto, imagens, exibir) {
    const content = imagens.length
      ? [...imagens.map((i) => ({ type: 'image', source: { type: 'base64', media_type: i.tipo, data: i.dados } })), ...(texto ? [{ type: 'text', text: texto }] : [])]
      : texto;
    return { content, mostrado: exibir && !imagens.length ? exibir : content };
  }
  escreverMensagem(content, texto, doUsuario, uuid = randomUUID()) {
    // O que a pessoa rodou com "!" desde a última mensagem vai na frente do texto, na
    // marcação que o Claude Code usa no terminal. O balão (acima) mostra só o que ela escreveu.
    const levaShell = doUsuario && this.contextoShell.length && typeof texto === 'string' && texto.trim() && !texto.trim().startsWith('/');
    const prefixo = levaShell ? `${this.contextoShell.splice(0).map(shell.paraOModelo).join('\n')}\n\n` : '';
    const paraOMotor = !prefixo ? content : typeof content === 'string' ? prefixo + content
      : content.map((b) => (b.type === 'text' ? { ...b, text: prefixo + b.text } : b));
    this.mandadas.add(uuid);
    return this.escrever({ type: 'user', uuid, message: { role: 'user', content: paraOMotor } });
  }

  // --- "!" da caixa: comando do usuário ------------------------------------
  // O único caminho que roda comando digitado pela pessoa (main.js: conversa:shell,
  // que a tela só usa no Enter de verdade da caixa). Um por vez, na pasta da
  // conversa e com o ambiente das conversas (sem as credenciais do cofre).
  rodarShell(comando) {
    if (this.shellRodando) throw new Error('já há um comando seu rodando nesta conversa; espere ou pare o que está rodando');
    if (this.motor === 'codex') {
      // No Codex quem roda é ele (thread/shellCommand: na pasta da conversa, sem chamar o
      // modelo). O bloco "você rodou" vem das notificações dele (conversa-codex.js).
      shell.conferirComando(comando);
      const marca = { id: `cx${Date.now().toString(36)}`, parar: () => this.interromper() };
      this.shellRodando = marca;
      this.info.shell = true;
      this.avisarInfo();
      this.codex('thread/shellCommand', { command: comando, timeoutMs: shell.TEMPO }).catch((e) => {
        if (this.shellRodando !== marca) return;
        this.shellRodando = null;
        this.info.shell = false;
        this.avisarInfo();
        this.registrar({ tipo: 'erro', texto: `O Codex não rodou o comando: ${e.message}` });
      });
      return { id: marca.id };
    }
    const exec = shell.rodar(comando, { cwd: this.pasta, env: ambienteLimpo() });
    const id = `sh${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    const ev = { tipo: 'shell', id, comando, estado: 'rodando', pasta: this.pasta };
    this.shellRodando = { id, parar: exec.parar };
    this.info.shell = true;
    this.registrar(ev);
    this.avisarInfo();
    exec.fim.then((r) => {
      this.shellRodando = null;
      this.info.shell = false;
      // O evento guardado passa a "fim" (quem redesenhar a conversa vê o resultado); a tela
      // que já mostrava o bloco recebe a atualização por um aviso que não entra na lista.
      Object.assign(ev, { estado: 'fim', saida: r.saida, erro: r.erro, codigo: r.codigo, cortado: r.cortado, tempoEsgotado: r.tempoEsgotado, parado: r.parado, ms: r.ms });
      this.contextoShell.push(r);
      if (this.contextoShell.length > 10) this.contextoShell.shift(); // muitos comandos sem mandar mensagem: ficam os últimos
      this.enviar('conversa:evento', { ...ev, tipo: 'shell-fim' });
      this.avisarInfo();
    });
    return { id };
  }
  pararShell() {
    if (!this.shellRodando) return false;
    this.shellRodando.parar();
    return true;
  }

  // --- fila da caixa de texto ----------------------------------------------
  // Só o que o usuário digita na caixa passa por aqui (o resto do app continua
  // usando mandar). Parado: vai na hora. Trabalhando: o Claude já a recebe e a lê
  // no próximo passo, sem parar o que faz (como no terminal), e ela fica à vista até
  // ele ler; com lerNoMeio desligado, espera na fila do app até o turno acabar.
  // agora (Ctrl+Enter, "enviar já"): no Claude o app interrompe o turno e a
  // mensagem vai assim que ele para, na frente da fila. No Codex, com o turno aberto,
  // a mensagem sempre corrige o rumo (turn/steer), que é a forma dele de ler no meio.
  avisarFila() {
    this.info.fila = this.fila.map((m) => ({ id: m.id, texto: String(m.exibir || m.texto || '').slice(0, 2000), imagens: m.imagens.length, ja: m.ja === true, entregue: m.entregue === true }));
    this.info.filaParada = this.filaParada && this.fila.length > 0;
    this.avisarInfo();
  }
  // As imagens de uma mensagem que está na fila, para a tela mostrar as miniaturas no balão
  // dela (o estado que vai à tela a cada atualização leva só a contagem, não as imagens).
  imagensDaFila(idFila) {
    const m = this.fila.find((x) => x.id === idFila);
    return m ? m.imagens.map((i) => ({ tipo: i.tipo, dados: i.dados })) : [];
  }
  porNaFila(texto, imagens, exibir, ja = false) {
    const m = { id: `f${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, texto, imagens: imagens || [], exibir: exibir || null, ja };
    if (ja) { const i = this.fila.findIndex((x) => !x.ja); if (i < 0) this.fila.push(m); else this.fila.splice(i, 0, m); } else this.fila.push(m);
    this.avisarFila();
    return m.id;
  }
  // Dá para entregar agora, no meio do turno? Comando ("/x") não: ele só roda entre turnos. E
  // ninguém passa na frente do que ainda espera na fila do app.
  podeEntregar(texto) {
    if (!this.info.ocupado || this.filaParada || config.ler().lerNoMeio === false || String(texto || '').trim().startsWith('/')) return false;
    if (this.fila.some((m) => !m.entregue)) return false;
    return !!this.proc && (this.motor !== 'codex' || codex.turnoAberto(this));
  }
  entregar(id) {
    const m = this.fila.find((x) => x.id === id);
    m.uuid = randomUUID(); m.entregue = true;
    this.escreverMensagem(this.conteudo(m.texto, m.imagens, m.exibir).content, m.texto, true, m.uuid);
    this.avisarFila();
  }
  // O Claude leu a mensagem: o balão dela entra na conversa neste ponto.
  leuDaFila(uuid) {
    const i = this.fila.findIndex((m) => m.uuid === uuid);
    if (i < 0) return;
    const [m] = this.fila.splice(i, 1);
    this.info.ocupado = true; this.esperaLeitura = false;
    this.bastidor = false; // a resposta agora também é para a pessoa
    if (m.imagens.length || MIDIA_NO_TEXTO.test(String(m.texto || ''))) this.visto.midia = true;
    this.avisarFila();
    this.registrar({ tipo: 'user', message: { role: 'user', content: this.conteudo(m.texto, m.imagens, m.exibir).mostrado }, local: true });
  }
  // O processo que tinha as mensagens saiu sem ler: elas voltam a esperar no app, nada se perde.
  devolverEntregues() {
    if (!this.fila.some((m) => m.entregue)) return;
    this.esperaLeitura = false;
    for (const m of this.fila) { m.entregue = false; m.uuid = null; }
    this.avisarFila();
  }
  // Pede de volta uma mensagem entregue e ainda não lida. false = o Claude já leu (o balão vem no eco).
  async recolher(m) {
    const { uuid } = m;
    const r = await this.controle('cancel_async_message', { message_uuid: uuid }, 5000).catch(() => null);
    if (!r || r.cancelled !== true || m.uuid !== uuid || !this.fila.includes(m)) return false;
    m.entregue = false; m.uuid = null;
    this.mandadas.delete(uuid);
    // O turno acabou antes desta resposta e a conversa ficou esperando o Claude abrir outro com a
    // mensagem (andarFila). Ela voltou: não vem turno nenhum, a conversa está livre.
    if (this.esperaLeitura && !this.fila.some((x) => x.entregue)) { this.esperaLeitura = false; this.info.ocupado = false; this.avisarInfo(); }
    return true;
  }
  // A fila anda uma mensagem por turno. Parada pelo usuário, só anda o que ele marcou "enviar já".
  andarFila() {
    if (this.info.ocupado || !this.fila.length) return false;
    // Entregue no finzinho do turno: o Claude abre outro turno com ela sozinho.
    if (this.fila.some((m) => m.entregue)) { this.info.ocupado = true; this.esperaLeitura = true; this.avisarInfo(); return false; }
    if (this.filaParada && !this.fila[0].ja) return false;
    const m = this.fila.shift();
    this.avisarFila();
    this.mandar(m.texto, m.imagens, m.exibir, { doUsuario: true });
    return true;
  }
  daCaixa(texto, imagens = [], exibir = null, { agora = false } = {}) {
    // Fila vazia não está parada: a que o Esc parou já saiu toda (enviada ou tirada).
    if (!this.fila.length) this.filaParada = false;
    if (!this.info.ocupado) {
      if (!this.fila.length) { this.mandar(texto, imagens, exibir, { doUsuario: true }); return { enviada: true }; }
      // Havia fila parada: esta entra no fim e a fila volta a andar, na ordem.
      const id = this.porNaFila(texto, imagens, exibir);
      this.filaParada = false;
      this.andarFila();
      return { naFila: id };
    }
    const meio = this.podeEntregar(texto);
    if ((agora || meio) && this.motor === 'codex') { this.mandar(texto, imagens, exibir, { doUsuario: true }); return { enviada: true }; }
    // Com outra já entregue, o "enviar já" também entrega: ao parar, o Claude segue com as duas.
    const entrega = meio && (!agora || this.fila.length > 0);
    const id = this.porNaFila(texto, imagens, exibir, agora);
    if (entrega) this.entregar(id);
    if (agora) this.interromperParaEnviar();
    return { naFila: id, ...(entrega ? { entregue: true } : {}) };
  }
  tirarDaFila(id) {
    const i = this.fila.findIndex((m) => m.id === id);
    if (i < 0) return false;
    const m = this.fila[i];
    if (m.entregue) return this.recolher(m).then((ok) => { const tirou = ok && this.tirarDaFila(id); if (tirou) this.andarFila(); return tirou; });
    this.fila.splice(i, 1);
    this.avisarFila();
    return true;
  }
  enviarJaDaFila(id) {
    const i = this.fila.findIndex((m) => m.id === id);
    if (i < 0) return false;
    const [m] = this.fila.splice(i, 1);
    if (this.info.ocupado && this.motor === 'codex') { this.avisarFila(); this.mandar(m.texto, m.imagens, m.exibir, { doUsuario: true }); return true; }
    m.ja = true;
    const pos = this.fila.findIndex((x) => !x.ja);
    if (pos < 0) this.fila.push(m); else this.fila.splice(pos, 0, m);
    this.avisarFila();
    if (this.info.ocupado) this.interromperParaEnviar(); else this.andarFila();
    return true;
  }
  // Parada pedida pelo próprio app para entregar o "enviar já": não é o usuário mandando parar tudo.
  interromperParaEnviar() {
    if (this.filaParada) { this.filaParada = false; this.avisarFila(); }
    return this.interromper({ doUsuario: false });
  }

  // decisao: { permitir: bool, respostas?: {pergunta: resposta}, motivo?: string }
  responder(reqId, decisao) {
    const p = this.pendentes.get(reqId);
    if (!p) return false;
    this.pendentes.delete(reqId);
    const doCodex = this.motor === 'codex';
    // Pedido de dado de um servidor MCP (igual nos dois motores): aceitar (com os campos
    // conferidos, ou abrindo a página conferida), recusar ou cancelar. Quem responde sem dizer
    // a ação (o ajudante, com "permitir") nunca aceita. Preenchimento errado não vai: o pedido
    // continua aberto.
    if (p.tipo === 'elicitacao') {
      let resposta = { action: decisao.acao === 'cancel' ? 'cancel' : 'decline' };
      if (decisao.acao === 'accept' && p.ok) {
        if (p.modo === 'url') { abrirPagina(p.url); resposta = { action: 'accept' }; } else {
          const c = elicitacao.conferir(p.campos, decisao.conteudo);
          if (!c.ok) { this.pendentes.set(reqId, p); return { erro: c.erro, campo: c.campo }; }
          resposta = { action: 'accept', content: c.conteudo };
        }
      }
      if (doCodex) codex.responderCru(this, p, resposta);
      else this.escrever({ type: 'control_response', response: { subtype: 'success', request_id: reqId, response: resposta } });
      this.enviar('conversa:respondido', reqId);
      avisarLista();
      return true;
    }
    if (doCodex) {
      // "Sempre" (regra por prefixo, que o Codex grava no arquivo de regras dele): a versão de
      // agora do arquivo fica guardada antes; sem conseguir guardar, vale só desta vez.
      let d = decisao || {};
      let soDestaVez = false;
      if (d.permitir && d.sempre && p.codex && p.codex.prefixo) {
        const copia = permissoes.copiaAntesCodex(codex.arquivoDeRegras().arq);
        if (!copia.ok) { d = { ...d, sempre: false }; soDestaVez = true; this.registrar({ tipo: 'aviso', texto: `Permiti só desta vez: não consegui guardar a cópia do arquivo de regras do Codex antes de gravar (${copia.erro}).` }); }
      }
      codex.responder(this, p, d);
      this.enviar('conversa:respondido', reqId);
      avisarLista();
      return soDestaVez ? { ok: true, soDestaVez: true } : true;
    }
    // Pergunta (AskUserQuestion) responde como sempre respondeu. Permissão diz ao Claude qual
    // foi a decisão: desta vez, sempre (com a regra que ELE sugeriu, no alcance escolhido) ou
    // negada (com o que a pessoa pede em vez disso, se ela escreveu).
    const pergunta = p.ferramenta === 'AskUserQuestion';
    let soDestaVez = false;
    // Plano pronto (ExitPlanMode, entrada { plan } em Markdown): aprovar pode levar o plano
    // editado pela pessoa e o modo em que o Claude segue; "continuar planejando" é uma recusa
    // com o que ajustar. Só os dois modos do cartão passam.
    const plano = p.ferramenta === 'ExitPlanMode';
    let resposta;
    if (plano && decisao.permitir) {
      const editado = typeof decisao.plano === 'string' && decisao.plano.trim() ? decisao.plano.slice(0, 200000) : null;
      const modo = this.presa() ? 'default' : ['auto', 'default'].includes(decisao.modo) ? decisao.modo : null;
      resposta = { behavior: 'allow', updatedInput: editado ? { ...p.entrada, plan: editado } : p.entrada,
        ...(modo ? { updatedPermissions: [{ type: 'setMode', mode: modo, destination: 'session' }] } : {}), decisionClassification: 'user_temporary' };
    } else if (plano && decisao.continuarPlano) {
      const ajuste = typeof decisao.emVezDisso === 'string' ? decisao.emVezDisso.replace(/\s+/g, ' ').trim().slice(0, 2000) : '';
      resposta = { behavior: 'deny', message: `O usuário ainda não aprovou o plano e quer continuar planejando.${ajuste ? ` Ajuste pedido: ${ajuste}` : ''}`, decisionClassification: 'user_reject' };
    } else if (decisao.permitir) {
      let sempre = !pergunta && typeof decisao.sempre === 'string' ? permSempre.atualizacao(p.sugestoes, decisao.sempre) : null;
      if (sempre && decisao.sempre !== 'session') {
        // A regra vai para um arquivo: a versão de agora dele fica guardada antes.
        const copia = permissoes.copiaAntes(decisao.sempre, this.pasta);
        if (!copia.ok) { sempre = null; this.registrar({ tipo: 'aviso', texto: `Permiti só desta vez: não consegui guardar a cópia do arquivo de permissões antes de gravar (${copia.erro}).` }); }
      }
      // Pediram "sempre" e a regra não foi: a tela precisa dizer "desta vez", não "sempre".
      soDestaVez = !pergunta && typeof decisao.sempre === 'string' && !sempre;
      resposta = { behavior: 'allow', updatedInput: decisao.respostas ? { ...p.entrada, answers: decisao.respostas } : p.entrada,
        ...(sempre ? { updatedPermissions: sempre } : {}), ...(pergunta ? {} : { decisionClassification: sempre ? 'user_permanent' : 'user_temporary' }) };
    } else {
      const emVez = typeof decisao.emVezDisso === 'string' ? decisao.emVezDisso.replace(/\s+/g, ' ').trim().slice(0, 2000) : '';
      resposta = { behavior: 'deny', message: decisao.motivo || `Negado pelo usuário no app.${emVez ? ` O que ele pede em vez disso: ${emVez}` : ''}`,
        ...(pergunta ? {} : { decisionClassification: 'user_reject' }) };
    }
    this.escrever({ type: 'control_response', response: { subtype: 'success', request_id: reqId, response: resposta } });
    this.enviar('conversa:respondido', reqId);
    avisarLista();
    if (resposta.updatedPermissions && decisao.sempre === 'localSettings') this.reaceitarDepoisDoSempre(resposta.updatedPermissions);
    return soDestaVez ? { ok: true, soDestaVez: true } : true;
  }

  // Troca modelo e/ou esforço SEM reiniciar o Claude (reiniciar mataria as
  // tarefas em segundo plano, o Monitor e os subagentes). Modelo: set_model ao
  // vivo, e a tela só muda quando o Claude confirma. Esforço: apply_flag_settings
  // { effortLevel }, que vale só para a sessão (sem balão, sem ocupado, sem
  // título). O que ele não aceita ("Máximo", o padrão, ou um Claude que recusa)
  // reinicia com --effort, avisando antes. Com o Claude parado, só guarda para
  // a próxima subida.
  configurar({ modelo, esforco, modeloSub }) {
    if (this.motor === 'codex') {
      // O modelo e o esforço vão a cada turno (sem reiniciar). Sem escolha, o da configuração
      // do Codex; ao desfazer uma escolha, o próximo turno pede o padrão uma vez, porque o
      // Codex continua no último modelo pedido.
      if (modeloSub || (modelo && !modelos.codex.tem(modelo))) return false;
      if (esforco !== undefined) { if (esforco && !codex.ESFORCO[esforco]) return false; this.esforco = esforco || null; }
      if (modelo !== undefined && (modelo || null) !== this.modeloEscolhido) {
        const padrao = (modelos.codex.lista().find((x) => x.padrao) || {}).id || null;
        this.voltarModelo = modelo ? null : padrao;
        this.modeloEscolhido = modelo || null;
        this.info.modelo = modelo || padrao || this.info.modelo;
      }
      this.info.esforco = this.esforco;
      gravarLista();
      this.avisarInfo();
      return true;
    }
    if (modelo !== undefined && modelo && !modelos.tem(modelo)) return false;
    if (modeloSub !== undefined && modeloSub && (!modelos.tem(modeloSub) || modeloSub === 'opusplan')) return false;
    if (esforco !== undefined && esforco && !ESFORCOS.includes(esforco)) return false;
    if (modelo !== undefined) {
      if (this.proc) this.pedirModelo(modelo || null);
      else { this.modeloEscolhido = modelo || null; this.info.modelo = this.modeloEscolhido ? emUso(this.modeloEscolhido) : modeloPadrao(); }
    }
    if (modeloSub !== undefined) this.trocarModeloSub(modeloSub || null);
    if (esforco !== undefined) {
      this.esforco = esforco || null;
      this.info.esforco = this.esforco || esforcoPadrao();
      if (this.proc) { if (ESFORCOS_AO_VIVO.includes(this.esforco)) this.pedirEsforco(); else this.esforcoPorReinicio(); }
    }
    gravarLista();
    this.avisarInfo();
    return true;
  }

  // Modelo dos subagentes, ao vivo (vale do próximo subagente em diante; o que já roda continua)
  // e em toda subida (iniciar). Recusado, volta ao que era.
  trocarModeloSub(chave) {
    const antes = this.modeloSub;
    this.modeloSub = chave;
    if (!this.proc || antes === chave) return;
    this.controle('apply_flag_settings', { settings: { env: ambienteDosSubagentes(chave) } }).catch((e) => {
      if (this.modeloSub !== chave) return;
      this.modeloSub = antes;
      gravarLista();
      this.avisarInfo();
      this.registrar({ tipo: 'erro', texto: `O Claude não trocou o modelo dos subagentes: ${e.message}` });
    });
  }

  // set_model ao vivo, um pedido por vez: o que for pedido enquanto um espera
  // resposta vai depois dele (vale o último). Pedido sem resposta em 10 s não
  // segura os próximos.
  pedirModelo(chave) {
    if (this.pedidoModelo && Date.now() - this.pedidoModelo.ts < 10000) { this.modeloDepois = chave; return; }
    const id = `modelo-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    this.pedidoModelo = { id, chave, ts: Date.now() };
    this.modeloDepois = undefined;
    const request = { subtype: 'set_model' };
    if (chave) request.model = chave;
    this.escrever({ type: 'control_request', request_id: id, request });
  }
  modeloRespondido(r) {
    const { chave } = this.pedidoModelo;
    this.pedidoModelo = null;
    if (r.subtype === 'success') {
      this.modeloEscolhido = chave;
      const dito = r.response && r.response.model;
      this.info.modelo = (chave || dito ? emUso(chave, dito) : modeloPadrao()) || this.info.modelo;
      gravarLista();
      this.avisarInfo();
    } else {
      this.registrar({ tipo: 'erro', texto: `O Claude não trocou o modelo: ${r.error || 'sem detalhe'}` });
    }
    if (this.modeloDepois !== undefined) { const m = this.modeloDepois; this.modeloDepois = undefined; if (m !== this.modeloEscolhido) this.pedirModelo(m); }
  }

  // Esforço ao vivo, só da sessão: não grava nada no settings.json do usuário.
  pedirEsforco() {
    const id = `esforco-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    this.pedidosEsforco.add(id);
    this.escrever({ type: 'control_request', request_id: id, request: { subtype: 'apply_flag_settings', settings: { effortLevel: this.esforco } } });
  }
  // Caminho antigo (só da sessão): reinicia com --effort. O app não acompanha
  // as tarefas em segundo plano, então o aviso é genérico e vem sempre (o menu
  // já diz isso do "Máximo" antes do clique). No meio de um turno, avisa já e
  // reinicia quando ele acabar. O reinício redesenha a conversa; o aviso é
  // registrado de novo depois dele para continuar à vista.
  esforcoPorReinicio() {
    if (!this.proc) return;
    if (this.info.ocupado) { this.registrar({ tipo: 'aviso', texto: AVISO_REINICIO }); this.reiniciarDepois = 'esforco'; return; }
    this.reiniciar();
    this.registrar({ tipo: 'aviso', texto: AVISO_REINICIO });
  }

  // --- comandos do "/" que o app faz (comandos.js, renderer/comandos-tela.js) ---
  // Pedido de controle ao Claude, com a resposta como promessa. Sem o Claude
  // aberto, sobe ele antes (o pedido não precisa de mensagem). Sem resposta em
  // ms, desiste (o Claude antigo que não conhece o pedido responde erro; um
  // travado não segura a tela).
  // aoMandar(id): quem pede fica sabendo o número do pedido (para poder desistir dele).
  controle(subtype, extra = {}, ms = 20000, prefixo = 'cmd', aoMandar = null) {
    if (this.motor === 'codex') return Promise.reject(new Error('pedido do Claude numa conversa Codex'));
    if (!this.proc) this.iniciar();
    return new Promise((ok, falha) => {
      const id = `${prefixo}-${subtype}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      const timer = setTimeout(() => { if (this.controles.delete(id)) falha(new Error(`o Claude não respondeu ao ${subtype}`)); }, ms);
      this.controles.set(id, { ok, falha, timer });
      if (!this.escrever({ type: 'control_request', request_id: id, request: { subtype, ...extra } })) {
        this.controles.delete(id); clearTimeout(timer); falha(new Error(this.porteiro ? 'a conversa ainda não abriu: falta responder o cartão da pasta' : 'o Claude não está aberto'));
      } else if (aoMandar) aoMandar(id);
    });
  }
  // --- pergunta rápida (/btw; pergunta-de-lado.js) -------------------------------
  // Uma pergunta sobre a conversa que o Claude responde sem entrar nela e sem parar o
  // que está fazendo. As perguntas e respostas ficam só aqui, na memória: não vão para a
  // conversa nem para o disco, e somem quando o app fecha (como no terminal).
  ladoEstado() {
    const p = this.lado.pendente;
    return {
      motor: this.motor,
      trocas: this.lado.trocas.map((t) => ({ ...t })),
      pendente: p ? { id: p.id, pergunta: p.pergunta, desde: p.desde, andamento: p.andamento } : null,
    };
  }
  ladoAvisar() { this.enviar('conversa:lado', this.ladoEstado()); }
  // { ok: true, troca } com a resposta, ou { ok: false, erro } (a pergunta nem saiu) ou
  // { ok: false, troca } (saiu e não teve resposta: troca.erro diz por quê).
  async ladoPerguntar(texto) {
    if (this.motor === 'codex') return { ok: false, erro: 'a pergunta rápida é do Claude; numa conversa do Codex, use o /side' };
    const c = perguntaDeLado.conferirPergunta(texto);
    if (!c.ok) return c;
    if (this.lado.pendente) return { ok: false, erro: 'espere a resposta da pergunta anterior, ou pare ela' };
    const p = { id: ++this.lado.n, pergunta: c.pergunta, desde: Date.now(), andamento: null, reqId: null, parada: false };
    const troca = { id: p.id, pergunta: p.pergunta, quando: p.desde };
    this.lado.pendente = p;
    this.ladoAvisar();
    try {
      const pedido = { question: p.pergunta, history: perguntaDeLado.historico(this.lado.trocas) };
      const r = perguntaDeLado.conferirResposta(await this.controle('side_question', pedido, perguntaDeLado.ESPERA_MS, 'lado', (id) => { p.reqId = id; }));
      if (r.ok) Object.assign(troca, { resposta: r.resposta, reserva: r.reserva });
      else Object.assign(troca, { erro: r.motivo, detalhe: r.detalhe });
    } catch (e) {
      const m = p.parada ? { motivo: 'parada', detalhe: '' } : perguntaDeLado.motivoDoErro(e);
      // O app desistiu de esperar: o Claude também para de gastar com a pergunta.
      if (m.motivo === 'demorou' && p.reqId) this.escrever({ type: 'control_cancel_request', request_id: p.reqId });
      Object.assign(troca, { erro: m.motivo, detalhe: m.detalhe });
    }
    troca.ms = Date.now() - p.desde;
    if (this.lado.pendente === p) this.lado.pendente = null;
    this.lado.trocas.push(troca);
    if (this.lado.trocas.length > perguntaDeLado.MAX_TROCAS) this.lado.trocas = this.lado.trocas.slice(-perguntaDeLado.MAX_TROCAS);
    this.ladoAvisar();
    return { ok: !troca.erro, troca: { ...troca } };
  }
  // Desiste da pergunta que está esperando resposta. O Claude confirma com um erro no
  // pedido; se ele não confirmar em 3 s, o app fecha a espera por conta própria.
  ladoParar() {
    const p = this.lado.pendente;
    if (!p || !p.reqId || p.parada) return false;
    p.parada = true;
    this.escrever({ type: 'control_cancel_request', request_id: p.reqId });
    const t = setTimeout(() => {
      const ctl = this.controles.get(p.reqId);
      if (ctl && this.controles.delete(p.reqId)) { clearTimeout(ctl.timer); ctl.falha(new Error('Side question cancelled')); }
    }, 3000);
    if (t.unref) t.unref();
    return true;
  }
  // Esvazia a lista das perguntas já respondidas (a que está esperando continua).
  ladoLimpar() { this.lado.trocas = []; this.ladoAvisar(); return true; }
  // "@" da caixa: os arquivos que o Claude sugere para o que foi digitado (o mesmo que o
  // terminal mostra; conferido no 2.1.326: { suggestions: [{ path }], cwd }, pasta termina
  // com a barra). Só com a conversa aberta e parada: autocompletar não sobe o Claude nem
  // fala com ele no meio de um turno. O que vem é conferido: só caminho de verdade, até 50.
  async sugerirArquivos(consulta) {
    if (this.motor === 'codex' || !this.proc || this.info.ocupado) return { arquivos: [] };
    let r;
    try { r = await this.controle('file_suggestions', { query: String(consulta || '').slice(0, 200) }, 1000, 'arq'); } catch { return { arquivos: [] }; }
    const lista = r && Array.isArray(r.suggestions) ? r.suggestions : [];
    const arquivos = lista.filter((s) => s && typeof s.path === 'string' && s.path && s.path.length <= 1000 && !/[\u0000-\u001f]/.test(s.path))
      .slice(0, 50).map((s) => ({ caminho: s.path }));
    return { arquivos, cwd: r && typeof r.cwd === 'string' ? r.cwd : null };
  }
  recusarControles(motivo) {
    for (const [id, c] of this.controles) { clearTimeout(c.timer); c.falha(new Error(motivo)); this.controles.delete(id); }
  }
  // Pedido ao app-server do Codex (os comandos do Codex que o app faz).
  async codex(metodo, params = {}) {
    if (this.motor !== 'codex') throw new Error('pedido do Codex numa conversa Claude');
    if (!this.proc) this.iniciar();
    const rpc = this.proc && this.proc.rpc;
    if (!rpc) throw new Error('o Codex não está aberto');
    if (!rpc.pronto) await new Promise((ok) => rpc.fila.push(ok));
    return rpc.pedir(metodo, { threadId: this.sessao, ...params });
  }

  // /fast: liga ou desliga o modo rápido só desta conversa. Ao vivo pelo
  // apply_flag_settings (o -p só libera o rápido com o fastMode nas flags); o
  // Claude recusando, reinicia com --settings, avisando antes. A escolha fica
  // guardada e vale em toda subida.
  async rapidoLigar(ligar) {
    this.rapido = !!ligar;
    this.info.rapido = this.rapido;
    this.avisarInfo();
    gravarLista();
    const frase = ligar ? 'Modo rápido ligado nesta conversa.' : 'Modo rápido desligado nesta conversa.';
    if (!this.proc) { this.registrar({ tipo: 'aviso', texto: `${frase} Vale a partir da próxima mensagem.` }); return { ok: true, aoVivo: false }; }
    try {
      await this.controle('apply_flag_settings', { settings: { fastMode: this.rapido } }, 10000);
      this.registrar({ tipo: 'aviso', texto: frase });
      return { ok: true, aoVivo: true };
    } catch (e) {
      // O reinício redesenha a conversa: o aviso vem depois dele para ficar à vista.
      if (this.info.ocupado) this.reiniciarDepois = 'rapido'; else this.reiniciar();
      this.registrar({ tipo: 'aviso', texto: `${frase} O Claude não trocou ao vivo (${e.message}): a conversa reinicia com a escolha. ${AVISO_FUNDO}` });
      return { ok: true, aoVivo: false };
    }
  }

  // Renomear (o ⋯ da lista): o nome muda no app e, na conversa do Claude, também no histórico
  // dele, pelo pedido rename_session (conferido no 2.1.326: { title, source: 'host', session_id? }),
  // sem mandar mensagem nenhuma na conversa. Com o Claude fechado, o pedido vai quando ele subir.
  renomear(titulo) {
    if (this.orquestrador) throw new Error('a conversa do orquestrador não muda de nome');
    const t = String(titulo == null ? '' : titulo).replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200);
    if (!t) throw new Error('escreva o nome da conversa');
    this.titulo = t;
    gravarLista();
    avisarLista();
    if (this.motor === 'claude') { if (this.proc && this.sessao) this.mandarNome(t); else this.nomeAoSubir = t; }
    return t;
  }
  mandarNome(t) {
    this.nomeAoSubir = null;
    this.controle('rename_session', { title: t, source: 'host', ...(this.sessao ? { session_id: this.sessao } : {}) }, 8000, 'nome').catch(() => { /* Claude antigo: o nome vale só no app */ });
  }
  // Tira uma pasta extra (o menu do chip da pasta). Como no /add-dir, vale na próxima subida:
  // com o Claude aberto, a conversa reinicia (ou espera o turno acabar).
  tirarPastaExtra(p) {
    const i = this.pastasExtras.indexOf(String(p || ''));
    if (i < 0) return false;
    const [fora] = this.pastasExtras.splice(i, 1);
    gravarLista();
    avisarLista();
    const vivo = !!this.proc;
    if (vivo) { if (this.info.ocupado) this.reiniciarDepois = 'pasta'; else this.reiniciar(); }
    this.registrar({ tipo: 'aviso', texto: `Pasta extra tirada: ${exibirPasta(fora)}. ${vivo ? `A conversa reinicia para o Claude deixar de trabalhar nela. ${AVISO_FUNDO}` : 'Vale a partir da próxima mensagem.'}` });
    return true;
  }
  // /add-dir: a pasta passa a valer em toda subida (--add-dir). Reinicia,
  // avisando antes (o que roda em segundo plano é encerrado).
  pastaExtra(p) {
    const abs = path.resolve(String(p || '').replace(/^~(?=\/|$)/, os.homedir()));
    let st = null;
    try { st = fs.statSync(abs); } catch { /* não existe */ }
    if (!st || !st.isDirectory()) throw new Error(`a pasta não existe: ${abs}`);
    if (!this.pastasExtras.includes(abs)) this.pastasExtras.push(abs);
    gravarLista();
    avisarLista(); // o chip da pasta mostra quantas extras a conversa tem
    const vivo = !!this.proc;
    // O reinício redesenha a conversa: o aviso vem depois dele para ficar à vista.
    if (vivo) { if (this.info.ocupado) this.reiniciarDepois = 'pasta'; else this.reiniciar(); }
    this.registrar({ tipo: 'aviso', texto: `Pasta adicionada: ${abs}. ${vivo ? `A conversa reinicia para o Claude passar a trabalhar nela. ${AVISO_FUNDO}` : 'Vale a partir da próxima mensagem.'}` });
    return abs;
  }

  // O que a tela precisa saber para os comandos do app.
  estadoComando() {
    return { motor: this.motor, sessao: this.sessao, titulo: this.titulo, orquestrador: this.orquestrador, init: this.initInfo,
      info: this.info, rapido: this.rapido, pastasExtras: this.pastasExtras, pastasExtrasExibir: this.pastasExtras.map(exibirPasta), vivo: !!this.proc, tarefas: [...this.tarefas.values()] };
  }

  // /new, /clear e /archive no Codex: thread nova na mesma conversa do app; a
  // anterior vai para "anteriores" (continua no histórico do Codex).
  threadNova() {
    this.limparDeFora();
    if (this.sessao) this.anteriores = [...(this.anteriores || []), this.sessao].slice(-20);
    this.sessao = null;
    gravarLista();
    if (this.proc) { this.proc.reiniciando = true; this.proc.stdin.end(); this.proc.kill(); this.proc = null; }
    this.pendentes.clear();
    this.info.ocupado = false;
    this.iniciar();
    this.registrar({ tipo: 'limpa' });
  }

  marcarRodada(aberta) {
    if (!this.orquestrador || this.rodada === !!aberta) return;
    this.rodada = !!aberta; this.info.rodada = this.rodada;
    gravarLista();
    this.avisarInfo();
  }

  guardarModo(m) {
    if (typeof m !== 'string' || !/^\w+$/.test(m)) return;
    // A tela (chip de modo) mostra o que o Claude confirmou.
    if (this.info.modo !== m) { this.info.modo = m; this.avisarInfo(); }
    if (m === this.soltando) this.soltando = null;
    // Algo afrouxou o modo (ex.: "sempre permitir") com texto de fora na conversa: volta.
    if (this.presa() && !MODOS_DE_FORA.includes(m)) { this.pedirPerguntar(); return; }
    if (m === this.modo) return;
    this.modo = m;
    gravarLista();
  }

  // Com texto de fora na conversa, só os modos que perguntam; a pessoa pode soltar (definirModo).
  // Com "Segurar recados de fora" desligado, a trava não vale (a marca fica, para se religar).
  presa() { return this.deFora && !this.solta && segurandoDeFora(); }
  avisarPresa() { if (this.info && this.info.presa !== this.presa()) { this.info.presa = this.presa(); this.avisarInfo(); } }

  pedirPerguntar() {
    if (this.proc) Promise.resolve(this.controle('set_permission_mode', { mode: 'default' })).catch((e) => console.error('[conversa] modo Perguntar:', e.message));
  }
  // Com o Claude parado: a conversa vai abrir uma sessão com texto de fora. Já sobe no modo
  // Perguntar; pedir a troca só depois de subir deixaria uma mensagem passar no modo do app.
  marcarDeFora() {
    this.deFora = true;
    this.solta = false;
    this.soltando = null;
    if (this.info) this.info.presa = this.presa();
    if (!segurandoDeFora() || MODOS_DE_FORA.includes(this.modo)) return;
    this.modo = 'default';
    if (this.info) this.info.modo = this.modo;
  }
  // Antes de entregar um recado de fora. true: já está no modo Perguntar (ou mais
  // fechado); false: pediu a troca, o recado espera; 'motor': não há como garantir.
  protegerDeFora() {
    if (this.motor !== 'claude') return 'motor';
    if (!this.presa()) {
      this.deFora = true; this.solta = false;
      gravarLista();
      this.avisarPresa();
      if (!MODOS_DE_FORA.includes(this.info.modo)) this.registrar({ tipo: 'aviso', texto: 'Entrou um recado de fora: a conversa passou ao modo Perguntar. Para voltar ao Auto, use o botão de modo.' });
    }
    // Uma troca para modo solto ainda está a caminho do Claude: espera chegar, para desfazer.
    if (this.soltando) return false;
    if (MODOS_DE_FORA.includes(this.info.modo)) {
      if (this.modo !== this.info.modo) { this.modo = this.info.modo; gravarLista(); }
      return true;
    }
    this.pedirPerguntar();
    return false;
  }
  // Conversa nova (/clear, fim da rodada, /exit): o texto de fora saiu do contexto.
  limparDeFora() {
    if (!this.deFora) return;
    if (this.sessao) this.sessoesDeFora = [...this.sessoesDeFora, this.sessao].slice(-20);
    this.deFora = false;
    this.solta = false;
    this.soltando = null;
    this.avisarPresa();
  }

  // Troca o modo de permissão ao vivo (chip da barra). O Claude confirma pelo
  // system/status, e é isso que a tela mostra.
  // Bypass: nunca no orquestrador, e só com a opção das Configurações ligada.
  // O Claude só aceita o modo se o processo subiu com a permissão (conferido
  // no 2.1.326); a conversa aberta sem ela sobe de novo, na mesma sessão, e
  // troca em seguida. Num reinício o modo volta ao do app (modoDeSubida).
  // Com texto de fora na conversa, sair do Perguntar exige ciente: a confirmação que a
  // pessoa deu na tela, depois de ler o aviso. Nenhum outro caminho manda ciente.
  async definirModo(modo, { ciente = false } = {}) {
    if (this.motor === 'codex') throw new Error('o modo de permissão é do Claude; no Codex ele vem da configuração do Codex');
    const afrouxa = !MODOS_DE_FORA.includes(modo);
    if (this.presa() && afrouxa && (!ciente || modo === BYPASS)) throw new Error('há um recado de fora nesta conversa: para sair do modo Perguntar, use o botão de modo e confirme');
    if (modo === BYPASS) {
      if (this.orquestrador) throw new Error('o modo sem perguntas nunca vale para o orquestrador');
      if (!bypassLigado()) throw new Error('o modo sem perguntas está desligado nas Configurações');
      if (!this.proc || !this.proc.permiteBypass) this.reiniciar();
    } else if (!MODOS_DO_CHIP.includes(modo)) throw new Error(`modo não oferecido: ${String(modo).slice(0, 40)}`);
    if (!this.deFora) return this.controle('set_permission_mode', { mode: modo });
    const antes = this.solta;
    this.solta = afrouxa;
    this.soltando = afrouxa && this.info.modo !== modo ? modo : null;
    try {
      const r = await this.controle('set_permission_mode', { mode: modo });
      gravarLista();
      return r;
    } catch (e) {
      this.soltando = null;
      if (afrouxa) this.solta = this.solta && antes;
      throw e;
    } finally { this.avisarPresa(); }
  }

  // Fim da rodada: o Claude sai, e o id da sessão deixa de ser o atual. Na
  // próxima abertura o orquestrador começa uma conversa nova (e a rodada, no
  // botão Iniciar) em vez de retomar esta. A conversa continua no histórico do Claude.
  encerrar() {
    this.limparDeFora();
    this.rodada = false; this.info.rodada = false; // a rodada acabou com a sessão
    if (this.sessao) { this.anteriores = [...(this.anteriores || []), this.sessao].slice(-20); this.sessao = null; }
    if (this.proc) { this.proc.encerrando = true; this.proc.stdin.end(); this.proc.kill(); this.proc = null; }
    this.info.ocupado = false; this.info.contexto = null;
    this.pendentes.clear();
    gravarLista();
    this.avisarInfo();
    this.registrar({ tipo: 'encerrada' });
  }

  // /exit: fecha só esta conversa. O processo sai, a sessão vai para as
  // anteriores (dá para voltar a ela), a tela fica limpa e a próxima mensagem
  // começa uma sessão nova. O app e as outras conversas continuam.
  encerrarConversa() {
    const tinhaSessao = !!this.sessao;
    // O que esperava na fila não dispara numa sessão nova: fica à vista, parado.
    this.filaParada = this.fila.length > 0;
    this.eventos = [];
    this.historico = null;
    this.encerrarSemAviso();
    this.avisarFila();
    this.enviar('conversa:tudo', this.estado());
    this.registrar({ tipo: 'encerrada', conversa: true, podeVoltar: tinhaSessao });
  }
  encerrarSemAviso() {
    this.limparDeFora();
    this.rodada = false; this.info.rodada = false;
    if (this.sessao) { this.anteriores = [...(this.anteriores || []), this.sessao].slice(-20); this.sessao = null; }
    if (this.proc) { this.proc.encerrando = true; this.proc.stdin.end(); this.proc.kill(); this.proc = null; }
    this.info.ocupado = false; this.info.contexto = null; this.info.fundo = 0;
    this.devolverEntregues();
    this.pendentes.clear();
    this.volta = null;
    gravarLista();
  }
  // Desfaz o /exit: a última sessão guardada volta a ser a desta conversa (com o histórico dela).
  reabrirAnterior() {
    if (this.proc || this.sessao || !(this.anteriores || []).length) return false;
    this.sessao = this.anteriores.pop();
    if (this.sessoesDeFora.includes(this.sessao) || sessoesComTextoDeFora.tem(this.sessao)) this.marcarDeFora();
    gravarLista();
    this.iniciar();
    return true;
  }

  reiniciar() {
    if (this.proc) { this.proc.reiniciando = true; this.proc.stdin.end(); this.proc.kill(); this.proc = null; }
    this.pendentes.clear();
    this.iniciar();
  }

  // doUsuario (Parar, Esc): o que estava na fila não dispara sozinho depois da parada.
  interromper({ doUsuario = true } = {}) {
    if (doUsuario && this.fila.length && !this.filaParada) {
      this.filaParada = true;
      // As entregues são pedidas de volta antes da parada: senão o Claude pararia e seguiria com elas.
      for (const m of this.fila) if (m.entregue) this.recolher(m).then(() => this.avisarFila());
      this.avisarFila();
    }
    if (this.motor === 'codex') return codex.interromper(this);
    return this.escrever({ type: 'control_request', request_id: `int-${Date.now()}`, request: { subtype: 'interrupt' } });
  }

  parar() {
    this.pararShell(); // comando "!" do usuário não fica rodando depois que a conversa fecha
    this.porteiro = null; this.passe = false; // conferência da pasta em andamento não sobe a conversa depois de fechada
    if (this.proc) { this.proc.stdin.end(); this.proc.kill(); this.proc = null; }
  }

  estado() {
    const comandos = this.motor === 'codex' ? listaComandos.montar({ motor: 'codex', skills: codex.comandosDoCodex() }) : this.comandos || comandosLocais();
    return { id: this.id, comandos, eventos: this.eventos, pendentes: [...this.pendentes.values()], info: this.info, vivo: !!this.proc, pasta: this.cartaoDaPasta(),
      // O histórico guardado tem mais mensagens antes das que estão na tela? E a pessoa já carregou alguma?
      historico: this.historico ? { haMais: this.historico.haMais, carregouAnteriores: this.historico.carregadas > 0 } : null };
  }

  resumo() {
    return { id: this.id, titulo: this.titulo, orquestrador: this.orquestrador, motor: this.motor, ocupado: this.info.ocupado, pedidos: this.pendentes.size + (this.porteiro && this.porteiro.perguntando ? 1 : 0), vivo: !!this.proc,
      pasta: exibirPasta(this.pasta), pessoal: this.pasta === PASTA, semProjeto: this.semProjeto,
      // Conversa que ainda não começou (sem sessão para retomar): cancelar o cartão da pasta tira ela da lista.
      semHistorico: !this.sessao && !this.volta && !this.forkDe, pastasExtras: this.pastasExtras.length };
  }
}

// --- lista guardada -----------------------------------------------------
function gravarLista() {
  fs.mkdirSync(CACHE, { recursive: true });
  // Antes da lista: cair entre as duas gravações deixa marca a mais, nunca a menos.
  sessoesComTextoDeFora.marcar([...conversas.values()].flatMap((c) => [...c.sessoesDeFora, ...(c.deFora ? [c.sessao, c.forkDe, c.volta && c.volta.de] : [])]));
  const lista = [...conversas.values()].map((c) => ({ id: c.id, titulo: c.titulo, sessao: c.sessao, orquestrador: c.orquestrador, modelo: c.modeloEscolhido, esforco: c.esforco, anteriores: c.anteriores, volta: c.volta || undefined, motor: c.motor !== 'claude' ? c.motor : undefined, sessoesMotor: Object.keys(c.sessoesMotor || {}).length ? c.sessoesMotor : undefined, modo: c.modo && c.modo !== MODO_APP ? c.modo : undefined,
    rapido: c.rapido !== null ? c.rapido : undefined, pastasExtras: c.pastasExtras.length ? c.pastasExtras : undefined, forkDe: c.forkDe || undefined, rodada: c.rodada || undefined,
    pasta: c.pasta !== PASTA ? c.pasta : undefined, semProjeto: c.semProjeto || undefined, modeloSub: c.modeloSub || undefined,
    deFora: c.deFora || undefined, solta: c.solta || undefined, sessoesDeFora: c.sessoesDeFora.length ? c.sessoesDeFora : undefined }));
  fs.writeFileSync(ARQ_LISTA, JSON.stringify(lista, null, 2) + '\n');
}

function carregarLista() {
  let lista = [];
  try { lista = JSON.parse(fs.readFileSync(ARQ_LISTA, 'utf8')); } catch { /* primeira vez */ }
  if (!lista.some((c) => c.orquestrador)) {
    // Versão anterior guardava só o id da sessão do orquestrador num arquivo solto.
    let sessao = null;
    try { sessao = fs.readFileSync(ARQ_SESSAO_ANTIGO, 'utf8').trim() || null; } catch { /* não havia */ }
    lista.unshift({ id: 'orquestrador', titulo: 'Orquestrador', sessao, orquestrador: true });
  }
  for (const c of lista) conversas.set(c.id, new Conversa(c));
  // Sem saber quais tinham, contam todas as do orquestrador: recado de fora só entra nele.
  if (sessoesComTextoDeFora.estavaEstragado()) {
    sessoesComTextoDeFora.marcar([...sessoesDoOrquestrador()]);
    for (const c of conversas.values()) if (sessoesComTextoDeFora.tem(c.sessao)) c.marcarDeFora();
  }
  gravarLista();
}

function avisarLista() { enviarTela('conversa:lista', lista()); }
function lista() { return [...conversas.values()].map((c) => c.resumo()); }

// O usuário escreveu este trecho na conversa do orquestrador há pouco? Serve
// para o recado que ELE mandou enviar não pedir aprovação de novo. Só conta
// mensagem digitada por ele: recado de fora, workflow (<orq-…>) e comando (/…)
// não valem, então ninguém de fora consegue "autorizar" em nome dele.
// E só a ÚLTIMA mensagem que ele digitou (uma ordem antiga não vale para um
// envio novo). contato: { nome, caixa } — o trecho tem de citar o contato pelo
// nome ou pela caixa (um trecho genérico não autoriza mandar a qualquer um).
const normalizar = (t) => String(t || '').toLowerCase().normalize('NFC').replace(/[\s"'«»“”]+/g, ' ').trim();
const citaPalavra = (texto, palavra) => {
  const p = normalizar(palavra).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return !!p && new RegExp(`(?<![\\p{L}\\p{N}])${p}(?![\\p{L}\\p{N}])`, 'u').test(texto);
};
function usuarioEscreveu(trecho, opcoes) {
  return mensagemQueAutoriza(trecho, opcoes) !== null;
}
// Qual mensagem dele tem o trecho: a hora dela (identifica a mensagem, para
// uma autorização valer um envio só por contato), ou null se nenhuma serve.
function mensagemQueAutoriza(trecho, { janelaMs = 60 * 60 * 1000, agora = Date.now(), contato = null } = {}) {
  const alvo = normalizar(trecho);
  if (alvo.length < 15) return null;
  // O contato pelo nome inteiro, pelo primeiro nome (o usuário escreve "Bruno"
  // para o contato "Bruno Lima") ou pela caixa.
  const primeiro = contato && String(contato.nome || '').trim().split(/\s+/)[0];
  if (contato && ![contato.nome, primeiro && primeiro.length >= 3 ? primeiro : null, contato.caixa].some((x) => x && citaPalavra(alvo, x))) return null;
  const o = [...conversas.values()].find((c) => c.orquestrador);
  if (!o) return null;
  let ultima = null; // a mais recente digitada por ele
  for (const e of o.eventos) {
    if (e.tipo !== 'user' || e.sub || !e.message) continue;
    const t = textoDoPrompt(e.message.content);
    if (t == null || /^\s*[</]/.test(t)) continue;
    if (!ultima || (e.ts || 0) >= ultima.ts) ultima = { ts: e.ts || 0, t };
  }
  if (!ultima || ultima.ts < agora - janelaMs) return null;
  return normalizar(ultima.t).includes(alvo) ? ultima.ts : null;
}

function pegar(id) {
  const c = conversas.get(id);
  if (!c) throw new Error('conversa desconhecida');
  return c;
}

// Abre (ou só mostra) uma conversa. O orquestrador não manda nada sozinho: a
// rodada começa quando o usuário aperta Iniciar (que manda o comandoInicial).
function abrir(id) {
  const c = pegar(id);
  c.iniciar();
  return c.estado();
}

// pasta: onde a conversa trabalha (vazio = a pessoal); motor: 'claude' ou 'codex'. A pasta
// é conferida aqui (existe, é pasta, caminho de verdade); o cartão de confiança aparece
// quando a conversa for subir (iniciar), antes de qualquer coisa da pasta rodar.
function nova({ pasta = null, motor = 'claude' } = {}) {
  const onde = pastaDeConversa(pasta);
  if (!MOTORES.includes(motor)) throw new Error('motor desconhecido');
  let n = 2;
  const titulos = new Set([...conversas.values()].map((c) => c.titulo));
  while (titulos.has(`Conversa ${n}`)) n++;
  const c = new Conversa({ id: `c${Date.now().toString(36)}`, titulo: `Conversa ${n}`, pasta: onde, motor });
  conversas.set(c.id, c);
  lembrarPasta(onde);
  gravarLista();
  avisarLista();
  return c.id;
}

// Conversa de id fixo (a do ajudante, por exemplo): cria se não existir.
function garantir(id, titulo) {
  if (!conversas.has(id)) {
    conversas.set(id, new Conversa({ id, titulo }));
    gravarLista();
    avisarLista();
  }
  return id;
}

// Tira uma conversa avulsa da lista. A conversa em si continua no histórico do
// Claude (`claude --resume`); o orquestrador nunca sai da lista.
function fechar(id) {
  const c = pegar(id);
  if (c.orquestrador) return false;
  c.parar();
  conversas.delete(id);
  gravarLista();
  avisarLista();
  return true;
}

// /branch e /fork: uma conversa nova do app com a conversa inteira copiada
// (Claude: --resume <sessão> --fork-session; Codex: thread/fork). A original
// fica como está. primeira: mensagem que vai logo para a conversa nova.
async function ramificar(id, primeira = '') {
  const c = pegar(id);
  const titulo = `${c.orquestrador ? 'Orquestrador' : c.titulo} (ramo)`.slice(0, 60);
  let nova;
  if (c.motor === 'codex') {
    if (!c.sessao) throw new Error('esta conversa ainda não começou: não há o que copiar');
    const r = await c.codex('thread/fork', {});
    const tid = (r && r.thread && r.thread.id) || (r && r.threadId);
    if (!tid) throw new Error('o Codex não devolveu a conversa nova');
    nova = new Conversa({ id: `c${Date.now().toString(36)}`, titulo, motor: 'codex', sessao: tid, pasta: c.pasta, modelo: c.modeloEscolhido, deFora: c.deFora });
  } else {
    const de = c.sessao || (c.volta && c.volta.de);
    if (!de) throw new Error('esta conversa ainda não começou: não há o que copiar');
    nova = new Conversa({ id: `c${Date.now().toString(36)}`, titulo, forkDe: de, modelo: c.modeloEscolhido, modeloSub: c.modeloSub, esforco: c.esforco, pasta: c.pasta, semProjeto: c.semProjeto, deFora: c.deFora });
  }
  conversas.set(nova.id, nova);
  gravarLista();
  avisarLista();
  if (primeira && String(primeira).trim()) { nova.iniciar(); nova.mandar(String(primeira).trim()); }
  return nova.id;
}

// /resume: abre uma conversa antiga numa conversa nova do app. Se ela já está
// aberta numa conversa, volta essa.
function retomar(sessao, motor = 'claude', titulo = '', pasta = null) {
  if (!/^[\w-]{6,80}$/.test(String(sessao || ''))) throw new Error('sessão inválida');
  const ja = [...conversas.values()].find((c) => c.sessao === sessao);
  if (ja) return ja.id;
  const c = new Conversa({ id: `c${Date.now().toString(36)}`, titulo: String(titulo || 'Conversa retomada').replace(/\s+/g, ' ').trim().slice(0, 40), sessao, motor: MOTORES.includes(motor) ? motor : 'claude', pasta });
  conversas.set(c.id, c);
  gravarLista();
  avisarLista();
  return c.id;
}

// --- conversas anteriores (anteriores.js; plano 3.2 e 3.3) --------------------------------
// As sessões que uma conversa da lista está usando: sessão → nome da conversa (a atual e a de
// onde uma volta ou um ramo ainda está partindo).
function sessoesEmUso() {
  const m = new Map();
  for (const c of conversas.values()) for (const s of [c.sessao, c.volta && c.volta.de, c.forkDe]) if (s) m.set(s, c.orquestrador ? 'Orquestrador' : c.titulo);
  return m;
}
// As sessões do orquestrador: a rodada atual, as anteriores e a que ficou guardada do outro motor.
function sessoesDoOrquestrador() {
  const s = new Set();
  for (const c of conversas.values()) if (c.orquestrador) for (const x of [c.sessao, ...(c.anteriores || []), ...Object.values(c.sessoesMotor || {})]) if (x) s.add(x);
  return s;
}
// O que a tela "Anteriores" mostra, da mais nova para a mais antiga: as conversas que o Claude
// guardou e as do Codex que a pessoa arquivou pelo app. Cada linha diz se está aberta agora (e
// em qual conversa), se é do orquestrador e se está arquivada.
async function anterioresDaTela() {
  const arquivadas = anteriores.lerArquivadas();
  const emUso = sessoesEmUso();
  const doOrq = sessoesDoOrquestrador();
  const tem = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const como = (p) => (p ? exibirPasta(p === casaDeVerdade() ? PASTA : p) : '');
  const linhas = (await anteriores.listar()).map((x) => ({ sessao: x.sessao, titulo: x.titulo, motor: 'claude', pasta: como(x.pasta), pastaExiste: !x.pasta || ehPasta(x.pasta), bytes: x.bytes, quando: x.quando,
    aberta: emUso.has(x.sessao) ? emUso.get(x.sessao) : null, orquestrador: doOrq.has(x.sessao), arquivada: tem(arquivadas, x.sessao) }));
  const vistas = new Set(linhas.map((l) => l.sessao));
  for (const [sessao, a] of Object.entries(arquivadas)) {
    if (vistas.has(sessao) || a.motor !== 'codex') continue; // do Claude sem arquivo: a conversa não existe mais
    linhas.push({ sessao, titulo: a.titulo || '(sem título)', motor: 'codex', pasta: como(a.pasta), pastaExiste: !a.pasta || ehPasta(a.pasta), bytes: null, quando: a.quando,
      aberta: emUso.has(sessao) ? emUso.get(sessao) : null, orquestrador: false, arquivada: true });
  }
  return linhas.sort((a, b) => b.quando - a.quando);
}
// Arquivar (o ⋯ da lista): a conversa sai da lista e fica em Anteriores › Arquivadas. Nada é
// apagado. Conversa que nem começou (sem sessão) só sai da lista: não há o que guardar.
function arquivarConversa(id) {
  const c = pegar(id);
  if (c.orquestrador) throw new Error('a conversa do orquestrador não pode ser arquivada');
  const sessao = c.sessao || (c.volta && c.volta.de) || null;
  const titulo = c.titulo;
  if (sessao) anteriores.arquivar(sessao, { titulo, motor: c.motor, pasta: c.pasta });
  fechar(id);
  return { arquivada: !!sessao, sessao, titulo };
}
// Marca ou desmarca como arquivada uma conversa guardada (a tela "Anteriores").
async function marcarArquivada(sessao, sim) {
  if (!anteriores.SESSAO.test(String(sessao || ''))) throw new Error('conversa inválida');
  if (!sim) return anteriores.desarquivar(sessao);
  if (sessoesEmUso().has(sessao)) throw new Error('esta conversa está aberta: arquive pelo ⋯ dela, na lista da esquerda');
  if (sessoesDoOrquestrador().has(sessao)) throw new Error('a conversa do orquestrador não pode ser arquivada');
  const x = (await anteriores.listar()).find((y) => y.sessao === sessao);
  if (!x) throw new Error('não achei esta conversa entre as guardadas');
  return anteriores.arquivar(sessao, { titulo: x.titulo, motor: 'claude', pasta: x.pasta });
}
// Reabre uma conversa guardada numa conversa do app, na pasta em que ela rodava (o Claude só
// acha a sessão a partir da pasta dela). Já aberta: devolve a conversa que está com ela, porque a
// mesma sessão nunca fica em duas conversas. Fora da pasta pessoal, o cartão de confiança da
// pasta aparece na hora de subir, como em qualquer conversa.
async function reabrirDeAnteriores(sessao) {
  if (!anteriores.SESSAO.test(String(sessao || ''))) throw new Error('conversa inválida');
  const ja = [...conversas.values()].find((c) => c.sessao === sessao || (c.volta && c.volta.de === sessao));
  if (ja) return { id: ja.id, jaAberta: true };
  const x = (await anteriores.listar()).find((y) => y.sessao === sessao);
  const a = anteriores.lerArquivadas()[sessao];
  // Arquivada pelo app: reabre pelo que o app guardou (nome, motor, pasta), mesmo sem achar o
  // arquivo dela na lista (é o "Desfazer" do arquivar, e o caminho das conversas do Codex).
  if (!x && !a) throw new Error('não achei esta conversa entre as guardadas');
  const cru = x ? x.pasta : a.pasta;
  let pasta = PASTA;
  if (cru) {
    if (!ehPasta(cru)) throw new Error(`a pasta desta conversa não existe mais: ${exibirPasta(cru)}`);
    pasta = pastaDeConversa(cru);
  }
  const id = retomar(sessao, x ? 'claude' : a.motor, x ? x.titulo : a.titulo, pasta);
  anteriores.desarquivar(sessao);
  lembrarPasta(pasta);
  return { id, jaAberta: false };
}

function pararTodas() { for (const c of conversas.values()) c.parar(); }

// Sair do app (X ou /exit): encerra todas as conversas. O orquestrador começa uma rodada
// nova na próxima abertura. As conversas avulsas ficam na lista, pausadas, e voltam de onde
// pararam quando a pessoa clicar nelas (plano 3.5); com a opção "saem da lista" das
// Configurações, saem como era antes. A que nem começou (sem sessão para retomar) sai
// sempre: não há de onde voltar. Tudo continua no histórico do Claude e em Anteriores.
function encerrarTodas() {
  const ficam = config.ler().conversasAoFechar !== 'saem';
  for (const c of [...conversas.values()]) {
    if (c.orquestrador) { c.encerrar(); continue; }
    c.parar();
    const temDeOndeVoltar = !!(c.sessao || c.volta || c.forkDe);
    if (!ficam || !temDeOndeVoltar) conversas.delete(c.id);
  }
  gravarLista();
}

carregarLista();

module.exports = {
  usuarioEscreveu, mensagemQueAutoriza, _pegar: (id) => pegar(id),
  // { lote: true }: os envios de cada conversa se juntam num `conversa:lote` a cada 50 ms (envios.js).
  ligar: (fn, opc) => { enviarTela = opc && opc.lote ? require('./envios').criarLote({ enviar: fn }).enviar : fn; },
  ligarAvisos: (fn) => { avisar = fn; },
  ligarContainer: (fn) => { pastaComContainer = typeof fn === 'function' ? fn : async () => false; },
  ligarAbrirPagina: (fn) => { abrirPagina = typeof fn === 'function' ? fn : () => {}; },
  _Conversa: Conversa, // só para os testes de unidade
  _NAO_DISPONIVEL: NAO_DISPONIVEL, // idem: a frase que o contrato com o CLI também confere
  lista, abrir, nova, garantir, fechar, pararTodas, encerrarTodas, ambienteLimpo, _pontoDeVolta: pontoDeVolta, _pontoDeVoltaArquivo: pontoDeVoltaDoArquivo, _arqTranscript: arqTranscript, _historico: historicoDoTranscript,
  mandar: (id, t, imagens, exibir) => pegar(id).mandar(t, imagens, exibir),
  sugerirArquivos: (id, consulta) => pegar(id).sugerirArquivos(consulta),
  rodarShell: (id, comando) => pegar(id).rodarShell(comando),
  pararShell: (id) => pegar(id).pararShell(),
  responder: (id, reqId, d) => pegar(id).responder(reqId, d),
  // A resposta ao cartão de confiança da pasta: 'confiar', 'sem' ou 'cancelar'.
  responderPasta: (id, escolha) => pegar(id).responderPasta(escolha),
  // Onde o Claude guarda os transcripts da pasta desta conversa (o /resume lista dali).
  transcriptsDaConversa: (id) => pastaDosTranscripts(pegar(id).pasta),
  pastaDeConversa, exibirPasta, pastasRecentes,
  pedidos: (id) => [...pegar(id).pendentes.values()],
  eventos: (id) => pegar(id).eventos,
  interromper: (id) => pegar(id).interromper(),
  voltar: (id, ordemDoFim, texto) => pegar(id).voltar(ordemDoFim, texto),
  voltarEnsaio: (id, ordemDoFim, texto) => pegar(id).voltarEnsaio(ordemDoFim, texto),
  voltarComArquivos: (id, ordemDoFim, texto, escopo) => pegar(id).voltarComArquivos(ordemDoFim, texto, escopo),
  configurar: (id, o) => pegar(id).configurar(o || {}),
  definirModo: (id, modo, opc) => pegar(id).definirModo(modo, opc),
  protegerDeFora: (id) => pegar(id).protegerDeFora(),
  acertarPresas: () => { for (const c of conversas.values()) c.avisarPresa(); },
  MODOS_DO_CHIP,
  // porque 'login': o "Tentar de novo" do cartão do login recusado. O aviso entra depois do
  // redesenho (a conversa volta do que o Claude guardou), para não sumir com ele.
  reiniciar: (id, porque) => {
    const c = pegar(id);
    if (c.proc) c.reiniciar(); else c.iniciar();
    if (porque === 'login') c.registrar({ tipo: 'aviso', texto: 'O Claude desta conversa reiniciou com o login atual; a conversa continua do mesmo ponto. Mande a mensagem de novo.' });
    return true;
  },
  // Comandos do "/" feitos pelo app.
  controle: (id, subtype, extra, ms) => pegar(id).controle(subtype, extra, ms),
  // O que o Claude desta conversa atende (registro por versão do CLI).
  capacidades: (id) => pegar(id).capacidades(),
  _registroCapacidades: registroCap, // só para os testes
  codexPedir: (id, metodo, params) => pegar(id).codex(metodo, params),
  daCaixa: (id, texto, imagens, exibir, opcoes) => pegar(id).daCaixa(texto, imagens, exibir, opcoes),
  encerrarConversa: (id) => { pegar(id).encerrarConversa(); return true; },
  reabrirAnterior: (id) => pegar(id).reabrirAnterior(),
  tirarDaFila: (id, idFila) => pegar(id).tirarDaFila(idFila),
  filaImagens: (id, idFila) => pegar(id).imagensDaFila(idFila),
  // Pergunta rápida (/btw).
  ladoEstado: (id) => pegar(id).ladoEstado(),
  ladoPerguntar: (id, texto) => pegar(id).ladoPerguntar(texto),
  ladoParar: (id) => pegar(id).ladoParar(),
  ladoLimpar: (id) => pegar(id).ladoLimpar(),
  enviarJaDaFila: (id, idFila) => pegar(id).enviarJaDaFila(idFila),
  estadoComando: (id) => pegar(id).estadoComando(),
  rapido: (id, ligar) => pegar(id).rapidoLigar(ligar),
  pastaExtra: (id, p) => pegar(id).pastaExtra(p),
  // Conversas anteriores e o ⋯ de cada conversa (planos 3.2 e 3.3).
  anterioresDaTela, arquivarConversa, marcarArquivada, reabrirDeAnteriores, sessoesEmUso, sessoesDoOrquestrador,
  renomear: (id, titulo) => pegar(id).renomear(titulo),
  pastaDaConversa: (id) => pegar(id).pasta,
  carregarAnteriores: (id) => pegar(id).carregarAnteriores(),
  // O que a pessoa já escreveu nas conversas guardadas da pasta desta conversa (o ↑ e o Ctrl+R da
  // caixa). Só as do Claude: o Codex guarda as conversas dele em outro lugar.
  promptsAnteriores: async (id) => { const c = pegar(id); return c.motor === 'codex' ? [] : anteriores.promptsDaPasta(c.pasta); },
  _paginaDoHistorico: paginaDoHistorico, // só para os testes
  tirarPastaExtra: (id, p) => pegar(id).tirarPastaExtra(p),
  threadNova: (id) => { pegar(id).threadNova(); return true; },
  // /stop: o processo sai (a linha "A conversa foi pausada." vem da saída dele);
  // sem processo, só o aviso. A próxima mensagem retoma do mesmo ponto.
  pausar: (id) => { const c = pegar(id); if (c.proc) c.parar(); else c.registrar({ tipo: 'aviso', texto: 'Conversa pausada. A próxima mensagem retoma do mesmo ponto.' }); return true; },
  ramificar, retomar, arqTranscript, pastaDosTranscripts, PASTA,
};
