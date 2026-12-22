// Modelos do Claude que o app oferece (o menu da barra da conversa e o dos subagentes).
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

let guardada = null; // { em, modelos }
function carregar() {
  if (guardada) return guardada;
  try {
    const o = JSON.parse(fs.readFileSync(ARQ, 'utf8'));
    if (Array.isArray(o.modelos) && o.modelos.length && o.modelos.every((x) => x && typeof x.chave === 'string' && typeof x.id === 'string' && typeof x.nome === 'string' && Array.isArray(x.esforcos))) guardada = { em: Number(o.em) || 0, modelos: o.modelos };
  } catch { /* primeira vez */ }
  if (!guardada) guardada = { em: 0, modelos: PADRAO };
  return guardada;
}
const lista = () => carregar().modelos;
const achar = (chave) => lista().find((x) => x.chave === chave) || null;
const tem = (chave) => !!achar(chave);
const idDe = (chave) => { const x = achar(chave); return x ? x.id : null; };
const chaveDe = (id) => { const x = lista().find((y) => y.id === id); return x ? x.chave : null; };
const velha = () => Date.now() - carregar().em > VALIDADE_MS;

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

let andando = null;
function atualizar(o) {
  if (andando) return andando;
  andando = perguntar(o).then((r) => {
    const nova = traduzir(r);
    if (!nova) return false;
    const mudou = JSON.stringify(nova) !== JSON.stringify(lista());
    guardada = { em: Date.now(), modelos: nova };
    try {
      fs.mkdirSync(path.dirname(ARQ), { recursive: true });
      fs.writeFileSync(`${ARQ}.tmp`, JSON.stringify(guardada, null, 2) + '\n');
      fs.renameSync(`${ARQ}.tmp`, ARQ);
    } catch { /* fica só na memória */ }
    return mudou;
  }).finally(() => { andando = null; });
  return andando;
}

module.exports = { lista, tem, idDe, chaveDe, velha, atualizar, traduzir, PADRAO, ARQ, _definir: (l) => { guardada = l ? { em: Date.now(), modelos: l } : null; } };
