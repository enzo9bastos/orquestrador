// Configuração do app: ~/.config/orq-app/config.json por cima dos padrões
// abaixo. Tudo o que depende de como cada pessoa organiza os projetos e as
// rodadas mora aqui, não no código.
const fs = require('fs');
const os = require('os');
const path = require('path');
const ias = require('./ias');

const ARQ = path.join(os.homedir(), '.config', 'orq-app', 'config.json');

const PADRAO = {
  // Aparência (o painel de Configurações grava estas duas).
  tema: 'dark',
  idioma: 'pt-BR', // 'pt-BR' ou 'en'
  destaque: '#8b5cf6',
  mostrarBichinho: true,
  // Conversa: o modo "sem perguntas" (Bypass) só aparece se ligado aqui, e só
  // nas conversas avulsas; Shift+Tab com a caixa vazia troca o modo de permissão.
  mostrarBypass: false,
  // "!comando" na caixa roda um comando do usuário no computador dele (como no terminal
  // do Claude Code). Vem desligado: sem ligar, texto começando com "!" é só uma mensagem.
  comandoNaCaixa: false,
  // Mensagem mandada com o motor trabalhando: ligado, ele a lê no próximo passo, sem parar o que
  // faz (como no terminal); desligado, ela espera na fila do app até o turno acabar.
  lerNoMeio: true,
  // O Claude guarda um ponto de volta dos arquivos a cada mensagem (como no terminal), para
  // o ✎ poder voltar também os arquivos. Vale para conversas abertas depois de mudar.
  pontosDeVolta: true,
  // Iniciar e Desligar: 'barra' (um botão na barra da conversa) ou 'menu' (dentro do ⋯).
  iniciarDesligar: 'barra',
  // Ao fechar o app, as conversas avulsas ficam na lista, pausadas ('pausadas'), ou saem da
  // lista como era antes ('saem'; continuam no histórico e em Anteriores).
  conversasAoFechar: 'pausadas',
  shiftTabTrocaModo: true,
  // Cartão de permissão em foco: as teclas 1, 2, 3 escolhem a saída.
  teclasNosCartoes: true,
  // Colunas laterais (agentes à esquerda, demandas à direita) por aba:
  // { "aba-notas": { "agentes": false, "demandas": true } }. Aba que não está
  // aqui usa o padrão: o orquestrador abre as duas, as demais recolhem.
  colunas: {},
  // Atalhos que recolhem/abrem as colunas. "" desliga; a combinação segue o
  // formato de renderer/atalhos-lista.js ("Ctrl+Alt+Comma").
  atalhosColunas: { agentes: 'Ctrl+Alt+Comma', demandas: 'Ctrl+Alt+Period' },
  // Atalho que abre ou fecha a gaveta da pergunta rápida (/btw). "" desliga.
  atalhoPerguntaRapida: 'Ctrl+Alt+KeyP',
  // Atalho que abre, na caixa de mensagem, a busca no que a pessoa já escreveu. "" desliga.
  atalhoBuscaEscritos: 'Ctrl+KeyR',
  // Atalho que guarda o que está na caixa de mensagem e traz de volta (o rascunho). "" desliga.
  atalhoGuardarRascunho: 'Ctrl+KeyS',
  // Atalho que abre o que está na caixa de mensagem no editor de texto do sistema. "" desliga.
  atalhoEditorDeTexto: 'Ctrl+KeyG',
  // Atalho que liga e desliga o ditado (falar em vez de escrever na caixa de mensagem). "" desliga.
  atalhoDitado: 'Ctrl+Shift+KeyD',

  // Onde estão os projetos. niveis 1: <raiz>/<projeto>; niveis 2:
  // <raiz>/<grupo>/<projeto>. Pastas que casam com ignorar ficam de fora.
  raizProjetos: '~/projetos',
  niveis: 1,
  ignorar: '^[_.-]',

  // Projetos que dividem a memória dos agentes (.orq/memoria), além das cópias
  // do mesmo repositório git (worktrees), que já dividem sozinhas:
  // [["grupo/projeto", "grupo/projeto-copia"], ...].
  memoriaGrupos: [],

  // Pastas que o editor de notas abre: [{ "nome": "...", "caminho": "~/..." }].
  // Vazia: usa a pastaNotas abaixo.
  pastasNotas: [],

  // Pasta de notas da orquestração: <pastaNotas>/topicos.md e
  // <pastaNotas>/diario/AAAA-MM-DD.md. null esconde a aba de notas vazia.
  pastaNotas: null,

  // Comando mandado ao abrir uma rodada nova e o que encerra a rodada
  // (o botão Desligar só aparece se este existir).
  comandoInicial: null,
  comandoDesligar: null,

  // Linha do arquivo de tópicos que diz o que cada agente está fazendo.
  // Expressão regular com os grupos nomeados numero, alvo e tarefa;
  // alvo é "<grupo>/<projeto>" (niveis 2) ou "<projeto>".
  linhaTarefa: null,

  // Comando do orquestrador que dá ordem a um agente, para o bichinho dizer
  // "Agente N, sua vez!". Grupos nomeados acao e alvo.
  comandoOrdem: null,

  // Devcontainers: rótulo com a pasta do projeto no host e o nome da pasta
  // de transcripts dentro do container ({projeto} vira o nome do projeto).
  rotuloContainer: 'devcontainer.local_folder',
  pastaTranscript: '-workspace-{projeto}',

  // Repertório: o app acha sozinho o que você criou em cada ferramenta de IA
  // (Claude, Codex, Gemini, OpenCode, Qwen, Windsurf, Cursor, padrão dos agentes).
  // fontesRepertorio: pastas extras de skills (cada skill = pasta com SKILL.md).
  detectarFerramentas: true,
  fontesRepertorio: [],

  // Notificações do sistema quando uma conversa do app precisa de você:
  // pedidos = pergunta ou permissão (sempre); respostas = o Claude terminou
  // de responder (só quando a janela não está em foco).
  // pedidos: pergunta/permissão de conversa do app; respostas: o orquestrador
  // terminou de responder; agentes: pedido de permissão de agente (fila);
  // ajudante: o bichinho vem à tela trazer a pergunta.
  notificacoes: { pedidos: true, respostas: true, agentes: true, ajudante: true },

  // Variáveis extras no ambiente das conversas e dos terminais do app.
  ambiente: {},

  // IAs conectadas (ias.js): qual CLI conduz o orquestrador e qual os agentes
  // novos usam. Hoje só o 'claude' está ligado; outra escolha fica guardada,
  // mas o app usa o Claude até ela ser suportada.
  iaOrquestrador: 'claude',
  iaAgentes: 'claude',
  // Caminho do executável de cada CLI, para quem instala fora do PATH:
  // { "claude": "/opt/claude/bin/claude" }. Sem entrada: acha no PATH.
  iasCaminhos: {},

  // Celular (celular-servidor.js): uma página para o celular, servida por este computador só
  // no Wi-Fi, com o que espera por você. Desligado por padrão. Responder e rodar comandos
  // são chaves à parte: sem elas, o celular só lê.
  celularLigado: false,
  celularResponder: false,
  celularComandos: false,
  celularConversar: false,
  celularPorta: 47819,

  // Canal entre orquestradores de computadores diferentes (canal.js), por um
  // servidor ntfy. Desligado enquanto não houver caixa nem contato.
  // canalServidor: vazio = o default-host do arquivo do cliente do ntfy.
  // canalArquivoCliente: client.yml do ntfy, de onde sai o token (default-token).
  // canalMinhaCaixa: o tópico que só eu leio. canalMeuNome: como me apresento.
  // canalContatos: [{ nome, caixa }]. canalAprovarEnvio: nada sai sem eu aprovar.
  canalServidor: null,
  canalArquivoCliente: '~/.config/ntfy/client.yml',
  canalMinhaCaixa: null,
  canalMeuNome: null,
  canalContatos: [],
  // Freio contra loop também para o orquestrador: do 31º recado do mesmo projeto em 10 min
  // em diante, espera a pessoa liberar. false: recado de agente ao orquestrador nunca para.
  // Entre dois agentes o freio vale sempre.
  freioOrquestrador: true,
  // Segurar o recado que chega de fora até a pessoa liberar (e pôr a conversa no Perguntar).
  // false: todo recado entra direto, e nada disso vale.
  canalSegurar: true,
  // Caixas dos contatos de confiança: o recado deles entra na conversa sem esperar o
  // "Liberar". Vazio de fábrica, porque o app não prova quem mandou.
  canalConfiaveis: [],
  canalAprovarEnvio: true,
  // Tipos que saem sem aprovar (o orquestrador marca; o app confere e, na
  // dúvida, segura): ciente ("recebi") e informação (fatos).
  canalSemAprovarCiente: false,
  canalSemAprovarInformacao: false,
  // Anexos (imagem e PDF). canalPastaAnexos: onde o que chega é guardado (uma
  // subpasta por dia); vazio = dentro dos dados do app (anexos-canal). Os dois
  // seguintes dizem o que o servidor aceita: tamanho máximo por arquivo (MB) e
  // dias que ele guarda (vão no aviso do cartão de aprovação).
  canalPastaAnexos: null,
  canalAnexoMaxMB: 5,
  canalAnexoDias: 7,

  // Programa que recorta um pedaço da tela para o ajudante (bichinho): lista
  // com o caminho e os argumentos; ele imprime o caminho da imagem na última
  // linha. Sem ele: gnome-screenshot. Ex.: ["~/bin/meu-print", "--salvar"].
  capturaTela: null,

  // Voz e reuniões (plano de voz, V1 e V3). reunioesPasta: onde cada reunião vira uma pasta
  // (nota, áudio e prints). vozModelo: '' = o recomendado para este computador; ou small,
  // large-v3-turbo, large-v3. vozPython: Python com o faster-whisper ('' = o app procura).
  // reuniaoResumo: '' = o recomendado para este computador; 'claude' (só o texto sai do
  // computador), 'local' (Ollama) ou 'nenhum'. reuniaoPrints: o print da tela durante a reunião.
  reunioesPasta: '~/Reuniões',
  vozModelo: '',
  vozPython: '',
  reuniaoResumo: '',
  reuniaoModeloLocal: 'qwen2.5:7b',
  reuniaoPrints: true,
  // Detectar a reunião pelo microfone (um programa de reunião usando o microfone): 'perguntar'
  // (o bichinho pergunta se grava), 'gravar' (começa sozinho, com o sinal à vista) ou 'desligado'.
  reuniaoDetectar: 'perguntar',
  // Quando a gravação vira nota (pedido de 14/12: transcrever pesa no computador): 'perguntar' (o
  // bichinho pergunta: agora, quando estiver livre ou depois), 'agora' (monta logo, como era) ou
  // 'livre' (monta quando não houver gravação nem ligação). reuniaoPausar: a transcrição para
  // enquanto outra reunião é gravada e continua depois, de onde parou.
  reuniaoMontar: 'perguntar',
  reuniaoPausar: true,
  // A nota pronta vai à conversa do orquestrador, por trás, para ele ler a nota inteira e os prints
  // (pedido de 14/12). Sem a rodada iniciada, espera ela abrir.
  reuniaoOrquestrador: true,
  // Ditado (falar em vez de escrever; ditado.js). ditadoModelo: '' = o que acompanha a fala neste
  // computador (o leve; com placa NVIDIA, o robusto); ou small, large-v3-turbo, large-v3.
  // ditadoContinua: depois de enviar a mensagem o ditado continua ouvindo (a próxima fala já é a
  // mensagem seguinte); desligado, enviar termina o ditado. ditadoEnviarPorVoz: a fala que termina
  // com a frase combinada envia a mensagem (a frase sai do texto); desligado, só o Enter envia.
  // ditadoFraseEnviar: a frase ('' = "enviar mensagem"; com o app em inglês, "send message").
  // ditadoModelo: '' = o recomendado para o computador (com placa NVIDIA, o robusto; sem ela, o
  // leve, que escreve enquanto a pessoa fala). Quem escolhe o robusto sem placa NVIDIA tem o texto
  // frase por frase (alguns segundos depois de cada pausa), com menos erros.
  // ditadoRevisor: só com o modelo leve: um modelo maior refaz por trás cada frase que o leve
  // escreveu. '' = o robusto, quando o computador tem folga e ele já está no computador;
  // 'nenhum' = não corrige; ou large-v3-turbo, large-v3.
  ditadoModelo: '',
  ditadoRevisor: '',
  ditadoContinua: false,
  ditadoEnviarPorVoz: false,
  ditadoFraseEnviar: '',
  // Atualizar pelo app (atualizacao.js). atualizacaoAvisar: o app consulta o repositório de onde foi
  // instalado ao abrir e de 6 em 6 horas e avisa quando sai versão nova. atualizacaoSozinha: baixa a
  // versão nova sem perguntar (o reinício continua sendo pedido). atualizacaoAdiada: a versão em que
  // a pessoa clicou "Depois" no aviso (o aviso dela não volta; as Configurações continuam mostrando).
  atualizacaoAvisar: true,
  atualizacaoSozinha: false,
  atualizacaoAdiada: '',
};

const casa = (p) => (typeof p === 'string' ? p.replace(/^~(?=$|\/)/, os.homedir()) : p);
// "~/n/" vale "~/n": a barra no fim quebrava a comparação de caminhos das notas.
const semBarraNoFim = (p) => (typeof p === 'string' && p.length > 1 ? p.replace(/(.)\/+$/, '$1') : p);

// Arquivo que não existe vale como vazio. Arquivo que existe e não é JSON
// válido é marcado: quem grava guarda o original ao lado antes de escrever,
// para a configuração não sumir em silêncio.
const ESTRAGADO = Symbol('estragado');
function lerArquivo() {
  let bruto;
  try { bruto = fs.readFileSync(ARQ, 'utf8'); } catch { return {}; }
  try {
    const c = JSON.parse(bruto);
    return c && typeof c === 'object' && !Array.isArray(c) ? c : { [ESTRAGADO]: true };
  } catch { return { [ESTRAGADO]: true }; }
}

function ler() {
  const c = { ...PADRAO, ...lerArquivo() };
  c.raizProjetos = casa(process.env.ORQ_APP_DEV || c.raizProjetos);
  c.pastaNotas = semBarraNoFim(casa(c.pastaNotas));
  c.iasCaminhos = caminhosIas(c.iasCaminhos) || {};
  c.reunioesPasta = semBarraNoFim(casa(c.reunioesPasta));
  c.vozPython = casa(c.vozPython);
  return c;
}

// Como está escrito (sem expandir ~), por cima dos padrões: o que a tela de
// configurações mostra para editar.
function cru() { return { ...PADRAO, ...lerArquivo() }; }

// iasCaminhos: só ids conhecidos, caminho absoluto (~ expandido). Texto vazio
// tira a entrada (volta a usar o detectado no PATH). null: valor inválido.
function caminhosIas(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const r = {};
  for (const [id, cam] of Object.entries(v)) {
    if (!ias.IDS.includes(id) || (cam != null && typeof cam !== 'string')) return null;
    const abs = casa(texto(cam));
    if (!abs) continue;
    if (!path.isAbsolute(abs) || abs.includes('\0')) return null;
    r[id] = path.normalize(abs);
  }
  return r;
}

const regexOk = (r) => { if (r == null || r === '') return true; try { new RegExp(r); return true; } catch { return false; } };
// Colunas recolhíveis: { "aba-x": { agentes: bool, demandas: bool } }.
const ABA_COLUNA = /^aba-[a-z-]{1,30}$/;
const colunaOk = (c) => !!c && typeof c === 'object' && typeof c.agentes === 'boolean' && typeof c.demandas === 'boolean';
const colunasOk = (v) => !!v && typeof v === 'object' && !Array.isArray(v) && Object.entries(v).every(([a, c]) => ABA_COLUNA.test(a) && colunaOk(c));
const colunasLimpas = (v) => Object.fromEntries(Object.entries(v).map(([a, c]) => [a, { agentes: c.agentes, demandas: c.demandas }]));
// Atalhos das colunas: os dois lados, cada um "" (desligado) ou uma combinação
// válida que não colide com outro atalho do app nem com o outro lado.
const atalhos = require('./renderer/atalhos-lista');
const atalhoOk = (c, outro) => c === '' || (typeof c === 'string' && !atalhos.conferir(c, outro));
const atalhosColunasOk = (v) => !!v && typeof v === 'object' && !Array.isArray(v) && atalhoOk(v.agentes, v.demandas) && atalhoOk(v.demandas, v.agentes);
// Os atalhos que a pessoa pode trocar não se repetem entre si. Cada um é conferido
// contra os outros como vão ficar: o que veio no mesmo pedido, senão o que está gravado.
const ATALHOS_SOLTOS = Object.values(atalhos.SOLTOS).map((s) => s.chave);
const atalhosComo = (m) => {
  const atual = ler();
  const col = atalhosColunasOk(m.atalhosColunas) ? m.atalhosColunas : atual.atalhosColunas || {};
  const um = (k) => (typeof m[k] === 'string' ? m[k] : atual[k] || '');
  return { colunas: [col.agentes, col.demandas].filter(Boolean), soltos: Object.fromEntries(ATALHOS_SOLTOS.map((k) => [k, um(k)])) };
};
// As combinações dos outros atalhos trocáveis (as duas colunas e os soltos, menos o próprio).
const outrosAtalhos = (m, k) => { const a = atalhosComo(m); return [...a.colunas, ...ATALHOS_SOLTOS.filter((x) => x !== k).map((x) => a.soltos[x])].filter(Boolean); };
const texto = (v) => (typeof v === 'string' ? v.trim() : '');
// Valida o que a tela de configurações manda; chave desconhecida ou valor
// inválido é ignorado (devolve a lista do que não foi aceito).
// O valor que precisa de conta vai como função: só é calculado depois que a
// condição passou (null num campo de objeto derrubava tudo com TypeError).
function validar(m) {
  const ok = {}, recusado = [];
  const aceitar = (k, cond, v) => { if (cond) ok[k] = typeof v === 'function' ? v() : v; else recusado.push(k); };
  for (const [k, v] of Object.entries(m || {})) {
    switch (k) {
      case 'tema': aceitar(k, ['dark', 'light'].includes(v), v); break;
      case 'idioma': aceitar(k, ['pt-BR', 'en'].includes(v), v); break;
      case 'destaque': aceitar(k, /^#[0-9a-f]{6}$/i.test(v || ''), String(v).toLowerCase()); break;
      case 'mostrarBichinho': aceitar(k, typeof v === 'boolean', v); break;
      case 'mostrarBypass': case 'shiftTabTrocaModo': case 'comandoNaCaixa': case 'lerNoMeio': case 'teclasNosCartoes': case 'pontosDeVolta': aceitar(k, typeof v === 'boolean', v); break;
      case 'iniciarDesligar': aceitar(k, ['barra', 'menu'].includes(v), v); break;
      case 'conversasAoFechar': aceitar(k, ['pausadas', 'saem'].includes(v), v); break;
      case 'atalhosColunas': aceitar(k, atalhosColunasOk(v) && !Object.values(atalhosComo(m).soltos).filter(Boolean).some((a) => [v.agentes, v.demandas].includes(a)), () => ({ agentes: v.agentes, demandas: v.demandas })); break;
      case 'atalhoPerguntaRapida': case 'atalhoBuscaEscritos': case 'atalhoGuardarRascunho': case 'atalhoEditorDeTexto': case 'atalhoDitado': aceitar(k, atalhoOk(v, outrosAtalhos(m, k)), v); break;
      case 'colunas': aceitar(k, colunasOk(v), () => colunasLimpas(v)); break;
      case 'notificacoes': aceitar(k, !!v && typeof v === 'object', () => ({ pedidos: v.pedidos !== false, respostas: v.respostas !== false, agentes: v.agentes !== false, ajudante: v.ajudante !== false })); break;
      case 'comandoInicial': case 'comandoDesligar':
        aceitar(k, !texto(v) || /^\/\S+/.test(texto(v)), texto(v) || null); break;
      case 'raizProjetos': aceitar(k, !!texto(v), texto(v)); break;
      case 'pastaNotas': aceitar(k, true, semBarraNoFim(texto(v)) || null); break;
      case 'niveis': aceitar(k, v === 1 || v === 2, v); break;
      case 'ignorar': aceitar(k, !!texto(v) && regexOk(v), texto(v)); break;
      case 'linhaTarefa': case 'comandoOrdem': aceitar(k, regexOk(v), texto(v) || null); break;
      case 'rotuloContainer': case 'pastaTranscript': aceitar(k, !!texto(v), texto(v)); break;
      case 'memoriaGrupos': aceitar(k, Array.isArray(v) && v.every((g) => Array.isArray(g) && g.length >= 2 && g.every((a) => typeof a === 'string' && a.trim())), v); break;
      case 'ambiente': aceitar(k, v && typeof v === 'object' && Object.entries(v).every(([a, b]) => /^[A-Z_][A-Z0-9_]*$/.test(a) && typeof b === 'string'), v); break;
      case 'iaOrquestrador': case 'iaAgentes': aceitar(k, ias.IDS.includes(v), v); break;
      case 'iasCaminhos': { const c = caminhosIas(v); aceitar(k, !!c, c); break; }
      case 'detectarFerramentas': aceitar(k, typeof v === 'boolean', v); break;
      case 'celularLigado': case 'celularResponder': case 'celularComandos': case 'celularConversar': aceitar(k, typeof v === 'boolean', v); break;
      case 'celularPorta': aceitar(k, Number.isInteger(Number(v)) && Number(v) >= 1024 && Number(v) <= 65535, Number(v)); break;
      case 'canalServidor': aceitar(k, !texto(v) || /^https?:\/\/[^\s]+$/.test(texto(v)), texto(v).replace(/\/+$/, '') || null); break;
      case 'canalArquivoCliente': aceitar(k, true, texto(v) || '~/.config/ntfy/client.yml'); break;
      case 'canalMinhaCaixa': aceitar(k, !texto(v) || /^[A-Za-z0-9_-]{1,64}$/.test(texto(v)), texto(v) || null); break;
      case 'canalMeuNome': aceitar(k, true, texto(v).slice(0, 60) || null); break;
      case 'canalContatos': { const c = require('./canal').contatosDe(v); aceitar(k, Array.isArray(v) || typeof v === 'string', c); break; }
      case 'canalConfiaveis': aceitar(k, Array.isArray(v) && v.length <= 100 && v.every((c) => typeof c === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(c)), () => [...new Set(v)]); break;
      case 'canalPastaAnexos': aceitar(k, !texto(v) || (/^(~|\/)/.test(texto(v)) && !texto(v).split('/').includes('..')), semBarraNoFim(texto(v)) || null); break;
      case 'canalAnexoMaxMB': aceitar(k, typeof v === 'number' && v >= 1 && v <= 20, v); break;
      case 'canalAnexoDias': aceitar(k, Number.isInteger(v) && v >= 1 && v <= 365, v); break;
      case 'freioOrquestrador': case 'canalSegurar': case 'canalAprovarEnvio': case 'canalSemAprovarCiente': case 'canalSemAprovarInformacao': aceitar(k, typeof v === 'boolean', v); break;
      case 'fontesRepertorio': aceitar(k, Array.isArray(v) && v.every((f) => f && texto(f.nome) && texto(f.caminho)), () => v.map((f) => ({ nome: texto(f.nome), ferramenta: texto(f.ferramenta) || 'outra', caminho: texto(f.caminho) }))); break;
      case 'pastasNotas': aceitar(k, Array.isArray(v) && v.every((p) => p && texto(p.caminho)), () => v.map((p) => ({ nome: texto(p.nome) || null, caminho: texto(p.caminho) }))); break;
      case 'reunioesPasta': aceitar(k, /^(~|\/)/.test(texto(v)) && !texto(v).split('/').includes('..'), semBarraNoFim(texto(v))); break;
      case 'vozModelo': aceitar(k, ['', 'small', 'large-v3-turbo', 'large-v3'].includes(v), v); break;
      case 'vozPython': aceitar(k, !texto(v) || (/^(~|\/)/.test(texto(v)) && !texto(v).split('/').includes('..')), texto(v)); break;
      case 'reuniaoResumo': aceitar(k, ['', 'claude', 'local', 'nenhum'].includes(v), v); break;
      case 'reuniaoModeloLocal': aceitar(k, /^[\w.:/-]{1,80}$/.test(texto(v)), texto(v)); break;
      case 'reuniaoPrints': aceitar(k, typeof v === 'boolean', v); break;
      case 'reuniaoDetectar': aceitar(k, ['perguntar', 'gravar', 'desligado'].includes(v), v); break;
      case 'reuniaoMontar': aceitar(k, ['perguntar', 'agora', 'livre'].includes(v), v); break;
      case 'reuniaoPausar': aceitar(k, typeof v === 'boolean', v); break;
      case 'reuniaoOrquestrador': aceitar(k, typeof v === 'boolean', v); break;
      case 'ditadoModelo': aceitar(k, ['', 'small', 'large-v3-turbo', 'large-v3'].includes(v), v); break;
      case 'ditadoRevisor': aceitar(k, ['', 'nenhum', 'large-v3-turbo', 'large-v3'].includes(v), v); break;
      case 'ditadoContinua': case 'ditadoEnviarPorVoz': aceitar(k, typeof v === 'boolean', v); break;
      case 'ditadoFraseEnviar': aceitar(k, typeof v === 'string' && v.trim().length <= 60 && (!v.trim() || /[\p{L}\p{N}]/u.test(v)), texto(v).trim()); break;
      case 'atualizacaoAvisar': case 'atualizacaoSozinha': aceitar(k, typeof v === 'boolean', v); break;
      case 'atualizacaoAdiada': aceitar(k, v === '' || /^\d+\.\d+\.\d+$/.test(v || ''), v); break;
      default: recusado.push(k);
    }
  }
  return { ok, recusado };
}

// Grava só as chaves mudadas, sem copiar os padrões para o arquivo.
// Escrita atômica (arquivo temporário + rename): cair no meio não deixa o
// config.json cortado.
function gravar(mudancas) {
  const atual = lerArquivo();
  fs.mkdirSync(path.dirname(ARQ), { recursive: true });
  if (atual[ESTRAGADO]) {
    fs.copyFileSync(ARQ, `${ARQ}.estragado-${new Date().toISOString().replace(/[:.]/g, '-')}`);
    console.error(`[config] ${ARQ} não era JSON válido; o original ficou guardado ao lado (.estragado-*)`);
  }
  Object.assign(atual, mudancas);
  const tmp = `${ARQ}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(atual, null, 2) + '\n');
  fs.renameSync(tmp, ARQ);
  return ler();
}

module.exports = { ler, cru, validar, gravar, ARQ };
