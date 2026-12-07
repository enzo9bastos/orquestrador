// Chat no celular: as conversas do app (orquestrador e as outras) viram uma lista
// enxuta de mensagens para a página do celular. Pedido de 04/12: "eu n quero que
// chegue apenas os pedidos, eu quero tipo um remoteplay, o chat no celular mesmo".
//
// - Cada evento da conversa ganha um número (na ordem em que aparece) e só o que veio
//   depois do último número que o celular já tem viaja de novo.
// - O texto que o Claude ainda está escrevendo (conversa:parcial) chega aos poucos,
//   como na tela do app.
// - O celular espera a próxima novidade num pedido que fica aberto (até 20 s), em vez de
//   perguntar a cada segundo.
// Este módulo não conhece HTTP nem Electron: recebe os eventos e devolve os itens.
const os = require('os');

const MAX_TEXTO = 20000;
const MAX_SAIDA = 6000;
const INICIO = 150; // itens na primeira carga de uma conversa
const ESPERA_MS = 20000;

const casa = (p) => (typeof p === 'string' && p.startsWith(os.homedir()) ? `~${p.slice(os.homedir().length)}` : p);
const curto = (s, n) => { const t = String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
const cauda = (s, n) => { const t = String(s || ''); return t.length > n ? `…${t.slice(-n)}` : t; };

// Uma linha para cada ferramenta, como no app: o nome e o principal do que ela recebeu.
function resumoFerramenta(nome, e = {}) {
  const n = String(nome || '');
  if (n === 'Bash') return { nome: 'Comando', texto: curto(e.description || e.command, 160), codigo: curto(e.command, 400) };
  if (['Read', 'Edit', 'Write', 'MultiEdit', 'NotebookEdit'].includes(n)) return { nome: { Read: 'Leu', Edit: 'Editou', Write: 'Escreveu', MultiEdit: 'Editou', NotebookEdit: 'Editou' }[n], texto: casa(e.file_path || e.notebook_path || '') };
  if (n === 'Grep' || n === 'Glob') return { nome: 'Buscou', texto: curto(e.pattern, 160) };
  if (n === 'WebFetch') return { nome: 'Abriu', texto: curto(e.url, 160) };
  if (n === 'WebSearch') return { nome: 'Pesquisou', texto: curto(e.query, 160) };
  if (n === 'Agent' || n === 'Task') return { nome: 'Agente', texto: curto(e.description || e.prompt, 160) };
  if (n === 'TodoWrite') return { nome: 'Tarefas', texto: `${(e.todos || []).length} itens` };
  if (n === 'Skill') return { nome: 'Skill', texto: curto(e.skill || e.name, 120) };
  const mcp = /^mcp__([^_]+(?:_[^_]+)*)__(.+)$/.exec(n);
  if (mcp) return { nome: mcp[2], texto: mcp[1] };
  return { nome: n || 'Ferramenta', texto: '' };
}

// Um evento → zero ou mais itens do chat. `midia(caminho)` devolve a URL de ficha do arquivo
// (ou null, se não é mídia que dá para mostrar); `imagem(base64, tipo)` devolve a URL de uma
// imagem que veio colada na mensagem.
function itensDoEvento(ev, { midia = () => null, imagem = () => null } = {}) {
  if (!ev || ev.sub) return [];
  if (ev.tipo === 'user') {
    // O eco do motor não aparece (o app também não mostra): só o que foi mandado daqui (local)
    // ou veio do histórico.
    if (!ev.local && !ev.antigo) return [];
    const c = ev.message && ev.message.content;
    if (typeof c === 'string') return c.trim() ? [{ k: 'eu', texto: cauda(c, MAX_TEXTO), imagens: [] }] : [];
    if (!Array.isArray(c)) return [];
    const texto = c.filter((b) => b && b.type === 'text').map((b) => b.text).join('\n').trim();
    const imagens = c.filter((b) => b && b.type === 'image' && b.source && b.source.data).map((b) => imagem(b.source.data, b.source.media_type)).filter(Boolean);
    if (!texto && !imagens.length) return [];
    return [{ k: 'eu', texto: cauda(texto, MAX_TEXTO), imagens }];
  }
  if (ev.tipo === 'assistant') {
    const out = [];
    for (const b of (ev.message && ev.message.content) || []) {
      if (!b) continue;
      if (b.type === 'text' && String(b.text || '').trim()) out.push({ k: 'claude', texto: trocarMidias(cauda(b.text, MAX_TEXTO), midia) });
      else if (b.type === 'nota') out.push({ k: 'nota', texto: cauda(b.text, MAX_TEXTO) });
      else if (b.type === 'tool_use' && b.name !== 'AskUserQuestion') out.push({ k: 'ferramenta', ...resumoFerramenta(b.name, b.input || {}) });
    }
    return out;
  }
  if (ev.tipo === 'shell') {
    return [{ k: 'shell', comando: curto(ev.comando, 400), estado: ev.estado, saida: cauda(ev.saida, MAX_SAIDA), erro: cauda(ev.erro, MAX_SAIDA), codigo: ev.codigo == null ? null : ev.codigo, parado: !!ev.parado, tempoEsgotado: !!ev.tempoEsgotado }];
  }
  if (ev.tipo === 'resultado') return ev.erro && !ev.explicado ? [{ k: 'aviso', erro: true, texto: ev.texto || 'O turno terminou com erro.' }] : [{ k: 'fim' }];
  if (ev.tipo === 'aviso' || ev.tipo === 'fim' || ev.tipo === 'erro') return ev.texto ? [{ k: 'aviso', erro: ev.tipo === 'erro', texto: curto(ev.texto, 600) }] : [];
  if (ev.tipo === 'limpa') return [{ k: 'aviso', texto: 'Conversa limpa' }];
  if (ev.tipo === 'encerrada') return [{ k: 'aviso', texto: ev.conversa ? 'Conversa encerrada. A próxima mensagem começa uma sessão nova.' : 'Rodada encerrada. Abra o app no computador para começar outra.' }];
  if (ev.tipo === 'login') return [{ k: 'aviso', erro: true, texto: 'O Claude pediu para entrar de novo: faça o login no computador.' }];
  return [];
}

// ![legenda](/caminho/arquivo.png) → ![legenda](/midia/<ficha>) (e #video para vídeo).
// Arquivo que não dá para mostrar fica como estava (aparece como texto do link).
const MIDIA_MD = /!\[([^\]\n]*)\]\(\s*<?((?:\/|~\/)[^)\n]*?\.(?:png|jpe?g|gif|webp|bmp|mp4|m4v|webm|ogv|mov))>?\s*\)/gi;
function trocarMidias(texto, midia) {
  return String(texto).replace(MIDIA_MD, (tudo, legenda, caminho) => {
    const url = midia(caminho.replace(/^~(?=\/)/, os.homedir()));
    if (!url) return tudo;
    return `![${legenda}](${url}${/\.(mp4|m4v|webm|ogv|mov)$/i.test(caminho) ? '#video' : ''})`;
  });
}

// O vigia: números dos eventos, o texto parcial de cada conversa e quem espera novidade.
function criarVigia() {
  const numeros = new WeakMap(); // evento → número
  let proximo = 0;
  const parcial = new Map(); // conversa → texto que o Claude está escrevendo
  const versao = new Map(); // conversa → contador de novidades
  const esperando = new Set(); // { id, ok, t }

  const numero = (ev) => { let n = numeros.get(ev); if (!n) { n = ++proximo; numeros.set(ev, n); } return n; };
  function mexeu(id) {
    versao.set(id, (versao.get(id) || 0) + 1);
    for (const w of [...esperando]) if (w.id === id || w.id === '*') { esperando.delete(w); clearTimeout(w.t); w.ok(); }
  }
  // O que vai para a tela do app passa aqui também (main.js liga).
  function daTela(canal, dado) {
    if (canal === 'conversa:lote' && dado && Array.isArray(dado.itens)) { for (const [c, d] of dado.itens) um(c, dado.id, d); mexeu(dado.id); return; }
    if (canal === 'conversa:lista') { for (const w of [...esperando]) { esperando.delete(w); clearTimeout(w.t); w.ok(); } return; }
    if (dado && typeof dado.id === 'string' && String(canal).startsWith('conversa:')) { um(canal, dado.id, dado.dado); mexeu(dado.id); }
  }
  function um(canal, id, d) {
    if (canal === 'conversa:parcial') parcial.set(id, typeof d === 'string' ? (parcial.get(id) || '') + d : '');
    else if (canal === 'conversa:evento' && d && (d.tipo === 'assistant' || d.tipo === 'resultado' || d.tipo === 'erro' || d.tipo === 'limpa')) parcial.set(id, '');
  }
  // Espera até haver novidade nesta conversa (ou na lista, com id '*'), no máximo `ms`.
  function esperar(id, ms = ESPERA_MS) {
    return new Promise((ok) => { const w = { id, ok }; w.t = setTimeout(() => { esperando.delete(w); ok(); }, ms); esperando.add(w); });
  }
  function soltarTodos() { for (const w of [...esperando]) { esperando.delete(w); clearTimeout(w.t); w.ok(); } }

  // O pedaço da conversa que o celular ainda não tem. depois: o último número que ele tem;
  // tem: quantos eventos ele já viu até esse número (se não bate, a conversa foi refeita
  // ou cortada e ele recebe tudo de novo).
  function pedaco(eventos, { depois = 0, tem = null, midia, imagem } = {}) {
    const lista = (eventos || []).map((ev) => ({ ev, n: numero(ev) }));
    const ate = lista.filter((x) => x.n <= depois).length;
    const refazer = !depois || (tem != null && Number(tem) !== ate);
    let novos = refazer ? lista : lista.filter((x) => x.n > depois);
    let maisAntigos = false;
    if (refazer) {
      // Os últimos INICIO itens visíveis.
      const comItens = [];
      for (let i = novos.length - 1; i >= 0 && comItens.length < INICIO; i--) if (itensDoEvento(novos[i].ev).length) comItens.unshift(i);
      if (comItens.length && comItens[0] > 0) { maisAntigos = novos.slice(0, comItens[0]).some((x) => itensDoEvento(x.ev).length); novos = novos.slice(comItens[0]); }
    }
    // O comando "!" que ainda está rodando muda no lugar: os 40 últimos voltam sempre.
    const vivos = refazer ? [] : lista.slice(-40).filter((x) => x.n <= depois && x.ev.tipo === 'shell');
    const conv = (x) => itensDoEvento(x.ev, { midia, imagem }).map((it, i) => ({ ...it, n: x.n, i }));
    return {
      refazer, maisAntigos,
      itens: novos.flatMap(conv),
      atualizados: vivos.flatMap(conv),
      ultimo: lista.length ? lista[lista.length - 1].n : depois,
      tem: lista.length,
    };
  }
  return { daTela, pedaco, esperar, soltarTodos, parcial: (id) => parcial.get(id) || '', versao: (id) => versao.get(id) || 0 };
}

module.exports = { criarVigia, itensDoEvento, resumoFerramenta, trocarMidias, ESPERA_MS, INICIO };
