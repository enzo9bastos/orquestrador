// Área: conversa (ferramenta "mostrar": o que o usuário precisa ver antes de uma pergunta)
// Pedido de 07/12, com print: "ele diz que trouxe as prints e não trouxe nada". O texto escrito
// antes de uma ferramenta chegava só como resumo, num bloco que o app não desenhava.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { casaTemporaria } = require('../ajuda');

const casa = casaTemporaria({});
const conversa = require('../../conversa');
const mostrar = require('../../mostrar');
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC', 'base64');
const print = path.join(casa, 'depois.png');
fs.writeFileSync(print, PNG);

function nova(id) {
  conversa.ligarAvisos(() => {});
  conversa.ligar(() => {});
  const c = new conversa._Conversa({ id, titulo: 'Teste', orquestrador: true });
  const escritos = [];
  c.escrever = (o) => { escritos.push(o); return true; };
  return { c, escritos };
}
const mcp = (rid, message, server_name = 'orq-app') => ({ type: 'control_request', request_id: rid, request: { subtype: 'mcp_message', server_name, message } });
const usa = (rid, texto) => mcp(rid, { jsonrpc: '2.0', id: 7, method: 'tools/call', params: { name: 'mostrar', arguments: { texto } } });
const pergunta = (rid, question) => ({ type: 'control_request', request_id: rid, request: { subtype: 'can_use_tool', tool_name: 'AskUserQuestion', input: { questions: [{ header: 'T', question, options: [] }] } } });

test('toda conversa do Claude sobe com a ferramenta, já liberada, inclusive sem as configurações do projeto', () => {
  for (const extra of [{}, { orquestrador: false, pasta: '/tmp', semProjeto: true }]) {
    const a = new conversa._Conversa({ id: 'a', titulo: 'x', orquestrador: true, ...extra }).argumentos();
    assert.deepStrictEqual(JSON.parse(a[a.indexOf('--mcp-config') + 1]), { mcpServers: { 'orq-app': { type: 'sdk', name: 'orq-app' } } });
    assert.strictEqual(a[a.indexOf('--allowedTools') + 1], 'mcp__orq-app__mostrar');
    assert.match(a[a.indexOf('--append-system-prompt') + 1], /mcp__orq-app__mostrar/);
  }
});

test('o app responde ao protocolo pelo canal de controle, sem cartão nem aviso', () => {
  const { c, escritos } = nova('m1');
  c.tratar(mcp('a', { jsonrpc: '2.0', id: 0, method: 'initialize', params: { protocolVersion: '2025-11-25' } }));
  c.tratar(mcp('b', { jsonrpc: '2.0', method: 'notifications/initialized' }));
  c.tratar(mcp('c', { jsonrpc: '2.0', id: 1, method: 'tools/list' }));
  const r = escritos.map((o) => [o.response.subtype, o.response.request_id, o.response.response.mcp_response]);
  assert.deepStrictEqual(r.map((x) => x.slice(0, 2)), [['success', 'a'], ['success', 'b'], ['success', 'c']]);
  assert.strictEqual(r[0][2].result.protocolVersion, '2025-11-25');
  assert.deepStrictEqual(r[2][2].result.tools.map((t) => [t.name, t._meta['anthropic/alwaysLoad']]), [['mostrar', true]]);
  assert.strictEqual(c.pendentes.size, 0);
  assert.strictEqual(c.eventos.length, 0);
});

test('mensagem para outro servidor continua recusada, como antes', () => {
  const { c, escritos } = nova('m2');
  c.tratar(mcp('a', { jsonrpc: '2.0', id: 1, method: 'tools/list' }, 'outro'));
  assert.strictEqual(escritos[0].response.subtype, 'error');
});

test('mostrou o print pela ferramenta → a pergunta sobre ele vira cartão', () => {
  const { c, escritos } = nova('m3');
  c.tratar(usa('u', `Veja:\n\n![Depois](${print})`));
  assert.ok(!escritos[0].response.response.mcp_response.result.isError);
  c.tratar(pergunta('r1', 'Pelos prints de antes e depois, abro o PR?'));
  assert.ok(c.pendentes.has('r1'));
});

test('arquivo que não existe: o Claude fica sabendo qual e por quê, e a pergunta sobre o print não passa', () => {
  const { c, escritos } = nova('m4');
  c.tratar(usa('u', `![Depois](${casa}/sumiu.png)`));
  const r = escritos[0].response.response.mcp_response.result;
  assert.strictEqual(r.isError, true);
  assert.match(r.content[0].text, /sumiu\.png \(arquivo não encontrado\)/);
  c.tratar(pergunta('r1', 'Pelos prints, abro o PR?'));
  assert.ok(!c.pendentes.has('r1'));
});

test('caminho dentro de código não conta como arquivo mostrado', () => {
  assert.deepStrictEqual(mostrar.arquivosDe('`![x](/a/b.png)`\n```\n![x](/a/c.png)\n```\n![x](/a/d.png)'), ['/a/d.png']);
});

test('na tela: o uso da ferramenta vira texto do Claude, o resumo vira nota; pensamento vazio e o resto ficam iguais', () => {
  const { c } = nova('m5');
  const bloco = (...content) => ({ type: 'assistant', message: { id: 'm', content } });
  c.tratar(bloco({ type: 'thinking', thinking: 'Resumo curto.\n\n', signature: 's' }));
  c.tratar(bloco({ type: 'tool_use', id: 't', name: 'mcp__orq-app__mostrar', input: { texto: '# Tudo' } }));
  assert.deepStrictEqual(c.eventos.map((e) => e.message.content), [[{ type: 'nota', text: 'Resumo curto.' }], [{ type: 'text', text: '# Tudo' }]]);
  const igual = { content: [{ type: 'thinking', thinking: '', signature: 's' }, { type: 'tool_use', id: 'b', name: 'Bash', input: {} }] };
  assert.strictEqual(mostrar.paraTela(igual), igual);
  const longo = { content: [{ type: 'thinking', thinking: 'x'.repeat(1501) }] };
  assert.strictEqual(mostrar.paraTela(longo), longo, 'pensamento inteiro de conversa antiga não é nota');
});

test('subagente: nem nota nem texto mostrado na conversa principal', () => {
  const { c } = nova('m6');
  c.tratar({ type: 'assistant', parent_tool_use_id: 'x', message: { content: [{ type: 'thinking', thinking: 'de dentro' }] } });
  assert.strictEqual(c.eventos[0].message.content[0].type, 'thinking');
});

test('ao reabrir, o histórico traz o que foi mostrado e a nota', () => {
  const d = path.join(casa, '.claude', 'projects', casa.replace(/[^A-Za-z0-9]/g, '-'));
  fs.mkdirSync(d, { recursive: true });
  const l = (...content) => JSON.stringify({ type: 'assistant', uuid: `u${content[0].type}`, timestamp: '2026-12-07T12:00:00Z', message: { role: 'assistant', content } });
  fs.writeFileSync(path.join(d, 'S-mostrar.jsonl'), [l({ type: 'thinking', thinking: 'Resumo.' }), l({ type: 'tool_use', id: 't', name: mostrar.NOME, input: { texto: 'Inteiro' } })].join('\n') + '\n');
  const c = new conversa._Conversa({ id: 'h', titulo: 'x', orquestrador: true, sessao: 'S-mostrar' });
  assert.deepStrictEqual(c.historicoGuardado().filter((e) => e.tipo === 'assistant').map((e) => e.message.content[0]), [{ type: 'nota', text: 'Resumo.' }, { type: 'text', text: 'Inteiro' }]);
});

test('no celular, a nota aparece como nota e o mostrado como mensagem do Claude', () => {
  const { itensDoEvento } = require('../../celular-chat');
  assert.deepStrictEqual(itensDoEvento({ tipo: 'assistant', message: { content: [{ type: 'nota', text: 'R' }, { type: 'text', text: 'T' }] } }), [{ k: 'nota', texto: 'R' }, { k: 'claude', texto: 'T' }]);
});
