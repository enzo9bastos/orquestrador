// As sessões que têm texto de fora (recado de terceiro) no contexto.
//
// A marca fica na conversa (deFora), mas a sessão vive mais que ela: dá para arquivar, reabrir
// por Anteriores ou pelo /resume, ramificar e trocar de motor. Por isso o app guarda também a
// lista das sessões, à parte: toda conversa que abre uma delas nasce com a marca, e fica no modo
// Perguntar. Uma sessão nunca sai daqui, porque o texto de fora não sai do histórico dela.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { gravarJson, ehObjeto } = require('./guardar-json');

const ARQ = path.join(os.homedir(), '.cache', 'orq-app', process.env.ORQ_APP_TESTE === '1' ? 'sessoes-de-fora-teste.json' : 'sessoes-de-fora.json');
const valido = (d) => ehObjeto(d) && Array.isArray(d.sessoes);

let sessoes = null; // Set, lido na primeira consulta
let estragado = false;
function ler() {
  if (sessoes) return sessoes;
  let bruto = null;
  try { bruto = fs.readFileSync(ARQ, 'utf8'); } catch (e) { if (e.code !== 'ENOENT') throw e; /* primeira vez */ }
  let d = null;
  try { d = JSON.parse(bruto); } catch { /* estragado: quem abre a lista de conversas refaz */ }
  estragado = bruto !== null && !valido(d);
  sessoes = new Set(valido(d) ? d.sessoes.filter((s) => typeof s === 'string' && s) : []);
  return sessoes;
}

const tem = (sessao) => !!sessao && ler().has(sessao);

// Guarda as que ainda não estão. Se não der para gravar, o erro sobe e nada muda na memória:
// quem ia entregar o recado espera.
function marcar(lista) {
  const novas = lista.filter((s) => typeof s === 'string' && s && !ler().has(s));
  if (!novas.length) return;
  const todas = new Set([...ler(), ...novas]);
  gravarJson(ARQ, { versao: 1, sessoes: [...todas] }, { valido });
  sessoes = todas;
}

module.exports = { tem, marcar, estavaEstragado: () => { ler(); return estragado; } };
