// Modelos que o app oferece (o menu da barra da conversa e o dos subagentes): os do Claude e,
// em `codex`, os do Codex, com as mesmas funções.
//
// A lista vem do próprio Claude Code (o pedido "initialize" devolve "models": o que o /model do
// terminal mostra, para a conta e a versão instaladas). Assim um modelo novo aparece sozinho,
// sem esperar versão nova do app (pedido de 2026-12-22: saiu o Opus 5.6 e o app continuava no
// 5.5). A pergunta não manda mensagem nenhuma: não gasta uso e não cria conversa.
//
//   lista()       → [{ chave, id, nome, antigo, rapido, esforcos }]
//                     chave     o que vai no --model e no set_model: o apelido ("opus" é sempre o
//                               mais novo) ou, numa versão anterior, o id completo
//                     esforcos  os níveis que o modelo aceita ([] = não tem esforço)
//   tem(chave)    → a chave está na lista?
//   idDe(chave)   → o id do modelo dela (null = desconhecida)
//   chaveDe(id)   → a chave de um id (null = desconhecido)
//   velha()       → a lista precisa ser perguntada de novo?
//   antigo(versao) → o Claude Code instalado é velho demais para os modelos novos?
//                     { versao, minima, modelos } ou null
//   atualizar({ comando, env }) → Promise<boolean>: pergunta ao Claude; true = a lista mudou
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const ARQ = path.join(os.homedir(), '.cache', 'orq-app', 'modelos.json');
const VALIDADE_MS = 6 * 60 * 60 * 1000;
const NIVEIS = ['low', 'medium', 'high', 'xhigh', 'max'];
const m = (chave, id, nome, extra = {}) => ({ chave, id, nome, antigo: false, rapido: false, esforcos: NIVEIS, ...extra });
// opusplan é um apelido do Claude Code que a lista dele não traz (Opus no modo plano, Sonnet na execução).
const PLANO = m('opusplan', 'opusplan', 'Opus planeja, Sonnet executa');
// O que vale antes da primeira resposta do Claude (a lista do 2.1.355).
const PADRAO = [
  m('opus', 'claude-opus-5-6', 'Opus 5.6'),
  m('fable', 'claude-fable-5-2', 'Fable 5.2', { rapido: true }),
  m('sonnet', 'claude-sonnet-5-6', 'Sonnet 5.6'),
  m('haiku', 'claude-haiku-5-5', 'Haiku 5.5'),
  PLANO,
  m('claude-opus-5-5', 'claude-opus-5-5', 'Opus 5.5', { antigo: true, rapido: true }),
  m('claude-sonnet-5-5', 'claude-sonnet-5-5', 'Sonnet 5.5', { antigo: true }),
];

// O Claude Code só lista os modelos que a versão dele conhece. Os mais novos que o app conhece, e a
// primeira versão que os traz (conferido em 2026-12-30: a 2.1.352, do canal "stable", ainda para no
// Opus 5.5; a 2.1.354 já tem). Ao pôr um modelo novo no PADRAO, atualizar aqui também.
const NOVOS = { minima: '2.1.354', modelos: 'Opus 5.6, Sonnet 5.6' };
const numeros = (v) => { const x = /^(\d+)\.(\d+)\.(\d+)/.exec(String(v || '')); return x ? x.slice(1).map(Number) : null; };
function antigo(versao) {
  const a = numeros(versao), b = numeros(NOVOS.minima);
  if (!a) return null; // versão desconhecida: não acusa ninguém
  const i = [0, 1, 2].find((k) => a[k] !== b[k]);
  return i === undefined || a[i] > b[i] ? null : { versao: a.join('.'), ...NOVOS };
}

// O que o Claude respondeu → a lista do app. Resposta estranha: null (fica a lista que havia).
function traduzir(models) {
  if (!Array.isArray(models)) return null;
  const vistos = new Set();
  const saida = [];
  for (const x of models) {
    if (!x || typeof x.value !== 'string' || !/^[\w.:[\]-]{1,80}$/.test(x.value) || x.value === 'default' || vistos.has(x.value)) continue;
    vistos.add(x.value);
    const id = typeof x.resolvedModel === 'string' && /^[\w.:[\]/@-]{1,120}$/.test(x.resolvedModel) ? x.resolvedModel : x.value;
    const nome = String(x.displayName || id).replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 60) || id;
    saida.push({ chave: x.value, id, nome, antigo: x.overflow === true, rapido: x.supportsFastMode === true,
      esforcos: x.supportsEffort === true ? NIVEIS.filter((n) => !Array.isArray(x.supportedEffortLevels) || x.supportedEffortLevels.includes(n)) : [] });
  }
  if (!saida.length) return null;
  const atuais = saida.filter((x) => !x.antigo);
  const temPlano = vistos.has('opusplan') || !vistos.has('opus') || !vistos.has('sonnet');
  return [...atuais, ...(temPlano ? [] : [PLANO]), ...saida.filter((x) => x.antigo)];
}

// O mesmo para o Codex ("model/list" do app-server, sem os escondidos). "padrao" é o que ele
// usa quando ninguém escolhe: o da configuração dele (~/.codex/config.toml) ou o que ele indica.
const PADRAO_CODEX = [m('gpt-6-luna', 'gpt-6-luna', 'GPT-6-Luna', { padrao: true }), m('gpt-5.6-luna', 'gpt-5.6-luna', 'GPT-5.6-Luna', { padrao: false })];
function traduzirCodex(r) {
  if (!r || !Array.isArray(r.data)) return null;
  const vistos = new Set();
  const saida = [];
  for (const x of r.data) {
    const id = x && (x.model || x.id);
    if (typeof id !== 'string' || !/^[\w.:/-]{1,80}$/.test(id) || x.hidden === true || vistos.has(id)) continue;
    vistos.add(id);
    const nome = String(x.displayName || id).replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 60) || id;
    const aceita = (Array.isArray(x.supportedReasoningEfforts) ? x.supportedReasoningEfforts : []).map((e) => e && e.reasoningEffort);
    saida.push({ chave: id, id, nome, antigo: false, rapido: false, padrao: x.isDefault === true, esforcos: NIVEIS.filter((n) => aceita.includes(n)) });
  }
  if (!saida.length) return null;
  if (vistos.has(r.daConfiguracao)) for (const x of saida) x.padrao = x.id === r.daConfiguracao;
  return saida;
}

function perguntar({ comando = 'claude', env = process.env, ms = 30000 } = {}) {
  return new Promise((ok) => {
    let p, resto = '', feito = false;
    const fim = (r) => { if (feito) return; feito = true; clearTimeout(t); try { p.kill(); } catch { /* já saiu */ } ok(r); };
    const t = setTimeout(() => fim(null), ms);
    try {
      // Sem configurações, MCP nem histórico: só a lista, sem rodar hook de ninguém.
      p = spawn(comando, ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--no-session-persistence', '--strict-mcp-config', '--setting-sources', ''], { cwd: os.tmpdir(), env, stdio: ['pipe', 'pipe', 'ignore'] });
    } catch { fim(null); return; }
    p.on('error', () => fim(null));
    p.on('exit', () => fim(null));
    p.stdin.on('error', () => {});
    p.stdout.on('data', (d) => {
      resto += d;
      const linhas = resto.split('\n');
      resto = linhas.pop();
      for (const l of linhas) {
        let o; try { o = JSON.parse(l); } catch { continue; }
        const r = o && o.type === 'control_response' && o.response;
        if (r && r.request_id === 'modelos') fim(r.subtype === 'success' && r.response ? r.response.models : null);
      }
    });
    p.stdin.write(`${JSON.stringify({ type: 'control_request', request_id: 'modelos', request: { subtype: 'initialize' } })}\n`);
  });
}

// O Codex pelo app-server: a lista e o modelo da configuração. Não abre conversa.
function perguntarCodex({ comando = 'codex', env = process.env, ms = 30000 } = {}) {
  return new Promise((ok) => {
    let p, resto = '', feito = false, daConfiguracao = null;
    const fim = (r) => { if (feito) return; feito = true; clearTimeout(t); try { p.kill(); } catch { /* já saiu */ } ok(r); };
    const t = setTimeout(() => fim(null), ms);
    try { p = spawn(comando, ['app-server'], { cwd: os.tmpdir(), env, stdio: ['pipe', 'pipe', 'ignore'] }); } catch { fim(null); return; }
    const escrever = (o) => p.stdin.write(`${JSON.stringify(o)}\n`);
    p.on('error', () => fim(null));
    p.on('exit', () => fim(null));
    p.stdin.on('error', () => {});
    p.stdout.on('data', (d) => {
      resto += d;
      const linhas = resto.split('\n');
      resto = linhas.pop();
      for (const l of linhas) {
        let o; try { o = JSON.parse(l); } catch { continue; }
        if (!o || o.method) continue;
        if (o.id === 1) { if (o.error) { fim(null); return; } escrever({ method: 'initialized' }); escrever({ id: 2, method: 'config/read', params: {} }); }
        if (o.id === 2) { daConfiguracao = (o.result && o.result.config && o.result.config.model) || null; escrever({ id: 3, method: 'model/list', params: {} }); }
        if (o.id === 3) fim(o.result ? { data: o.result.data, daConfiguracao } : null);
      }
    });
    escrever({ id: 1, method: 'initialize', params: { clientInfo: { name: 'orq-app', title: 'App de Orquestração', version: '1' } } });
  });
}

// Uma lista guardada em disco e renovada pela pergunta do motor dela.
function catalogo({ arq, padrao, perguntar: pergunta, traduzir: traduz }) {
  let guardada = null; // { em, modelos }
  let andando = null;
  function carregar() {
    if (guardada) return guardada;
    try {
      const o = JSON.parse(fs.readFileSync(arq, 'utf8'));
      if (Array.isArray(o.modelos) && o.modelos.length && o.modelos.every((x) => x && typeof x.chave === 'string' && typeof x.id === 'string' && typeof x.nome === 'string' && Array.isArray(x.esforcos))) guardada = { em: Number(o.em) || 0, modelos: o.modelos };
    } catch { /* primeira vez */ }
    if (!guardada) guardada = { em: 0, modelos: padrao };
    return guardada;
  }
  const lista = () => carregar().modelos;
  const achar = (chave) => lista().find((x) => x.chave === chave) || null;
  return {
    ARQ: arq,
    PADRAO: padrao,
    traduzir: traduz,
    lista,
    achar,
    tem: (chave) => !!achar(chave),
    idDe: (chave) => { const x = achar(chave); return x ? x.id : null; },
    chaveDe: (id) => { const x = lista().find((y) => y.id === id); return x ? x.chave : null; },
    velha: () => Date.now() - carregar().em > VALIDADE_MS,
    atualizar(o) {
      if (andando) return andando;
      andando = pergunta(o).then((r) => {
        const nova = traduz(r);
        if (!nova) return false;
        const mudou = JSON.stringify(nova) !== JSON.stringify(lista());
        guardada = { em: Date.now(), modelos: nova };
        try {
          fs.mkdirSync(path.dirname(arq), { recursive: true });
          fs.writeFileSync(`${arq}.tmp`, JSON.stringify(guardada, null, 2) + '\n');
          fs.renameSync(`${arq}.tmp`, arq);
        } catch { /* fica só na memória */ }
        return mudou;
      }).finally(() => { andando = null; });
      return andando;
    },
  };
}

module.exports = {
  ...catalogo({ arq: ARQ, padrao: PADRAO, perguntar, traduzir }),
  antigo,
  codex: catalogo({ arq: path.join(path.dirname(ARQ), 'modelos-codex.json'), padrao: PADRAO_CODEX, perguntar: perguntarCodex, traduzir: traduzirCodex }),
};
