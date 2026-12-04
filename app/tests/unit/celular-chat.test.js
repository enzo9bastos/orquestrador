// Área: celular › chat (pedido de 04/12: "eu n quero que chegue apenas os pedidos, eu quero tipo
// um remoteplay, o chat no celular mesmo, ai chega tbm os pedidos"). As conversas do app viram
// mensagens enxutas para a página do celular; só o que é novo viaja de novo.
const test = require('node:test');
const assert = require('node:assert');
const os = require('os');
const chat = require('../../celular-chat');

const user = (texto, extra = {}) => ({ tipo: 'user', message: { role: 'user', content: texto }, ...extra });
const claude = (...blocos) => ({ tipo: 'assistant', message: { content: blocos } });
const txt = (text) => ({ type: 'text', text });
const ferr = (name, input) => ({ type: 'tool_use', name, input });

test('chat no celular: cada tipo de evento vira a mensagem certa (eco do motor, subagente e pergunta ficam de fora)', () => {
  const midia = (c) => (c.endsWith('.txt') ? null : `/midia/F${c.length}`);
  const imagem = (dados, tipo) => `/midia/img-${tipo}-${dados}`;
  assert.deepStrictEqual(chat.itensDoEvento(user('oi')), [], 'eco do motor não aparece');
  assert.deepStrictEqual(chat.itensDoEvento(user('oi', { local: true })), [{ k: 'eu', texto: 'oi', imagens: [] }]);
  assert.deepStrictEqual(chat.itensDoEvento(user([txt('olha'), { type: 'image', source: { media_type: 'image/png', data: 'AAA' } }], { local: true }), { imagem }),
    [{ k: 'eu', texto: 'olha', imagens: ['/midia/img-image/png-AAA'] }]);
  assert.deepStrictEqual(chat.itensDoEvento(user('antes', { antigo: true })), [{ k: 'eu', texto: 'antes', imagens: [] }], 'histórico aparece');
  assert.deepStrictEqual(chat.itensDoEvento({ ...claude(txt('x')), sub: true }), [], 'subagente fica de fora');
  const itens = chat.itensDoEvento(claude(
    txt('Gravei.\n![Tela 1](/tmp/a.png)\n![Vídeo](~/v.mp4)\n![Nota](/tmp/n.txt)'),
    ferr('Bash', { command: 'npm test', description: 'Roda os testes' }),
    ferr('Read', { file_path: `${os.homedir()}/x/y.js` }),
    ferr('AskUserQuestion', { questions: [] }),
    ferr('mcp__servidor__buscar', {}),
  ), { midia });
  assert.deepStrictEqual(itens, [
    { k: 'claude', texto: `Gravei.\n![Tela 1](/midia/F10)\n![Vídeo](/midia/F${`${os.homedir()}/v.mp4`.length}#video)\n![Nota](/tmp/n.txt)` },
    { k: 'ferramenta', nome: 'Comando', texto: 'Roda os testes', codigo: 'npm test' },
    { k: 'ferramenta', nome: 'Leu', texto: '~/x/y.js' },
    { k: 'ferramenta', nome: 'buscar', texto: 'servidor' },
  ]);
  assert.deepStrictEqual(chat.itensDoEvento({ tipo: 'shell', comando: 'ls', estado: 'fim', saida: 'a\n', erro: '', codigo: 0 }),
    [{ k: 'shell', comando: 'ls', estado: 'fim', saida: 'a\n', erro: '', codigo: 0, parado: false, tempoEsgotado: false }]);
  assert.deepStrictEqual(chat.itensDoEvento({ tipo: 'resultado', erro: true, texto: 'caiu' }), [{ k: 'aviso', erro: true, texto: 'caiu' }]);
  assert.deepStrictEqual(chat.itensDoEvento({ tipo: 'resultado' }), [{ k: 'fim' }]);
  assert.deepStrictEqual(chat.itensDoEvento({ tipo: 'erro', texto: 'x' }), [{ k: 'aviso', erro: true, texto: 'x' }]);
  assert.deepStrictEqual(chat.itensDoEvento({ tipo: 'limpa' }), [{ k: 'aviso', texto: 'Conversa limpa' }]);
});

test('chat no celular: só o que é novo viaja; conversa refeita (voltar, corte) manda tudo de novo', () => {
  const v = chat.criarVigia();
  const evs = [user('a', { local: true }), claude(txt('b'))];
  const p1 = v.pedaco(evs);
  assert.strictEqual(p1.refazer, true);
  assert.deepStrictEqual(p1.itens.map((x) => x.texto), ['a', 'b']);
  evs.push(claude(txt('c')));
  const p2 = v.pedaco(evs, { depois: p1.ultimo, tem: p1.tem });
  assert.strictEqual(p2.refazer, false);
  assert.deepStrictEqual(p2.itens.map((x) => x.texto), ['c']);
  assert.ok(p2.itens[0].n > p1.ultimo);
  // Nada novo: nada viaja.
  assert.deepStrictEqual(v.pedaco(evs, { depois: p2.ultimo, tem: p2.tem }).itens, []);
  // "Voltar" cortou o fim e escreveu outro: o celular recebe a conversa de novo.
  evs.splice(1, 2, claude(txt('outro')));
  const p3 = v.pedaco(evs, { depois: p2.ultimo, tem: p2.tem });
  assert.strictEqual(p3.refazer, true);
  assert.deepStrictEqual(p3.itens.map((x) => x.texto), ['a', 'outro']);
});

test('chat no celular: o "!" que ainda roda volta atualizado; a primeira carga traz só o fim de conversa longa', () => {
  const v = chat.criarVigia();
  const sh = { tipo: 'shell', comando: 'sleep 1', estado: 'rodando', saida: '' };
  const evs = [sh];
  const p1 = v.pedaco(evs);
  sh.estado = 'fim'; sh.saida = 'pronto\n'; sh.codigo = 0;
  const p2 = v.pedaco(evs, { depois: p1.ultimo, tem: p1.tem });
  assert.deepStrictEqual(p2.itens, []);
  assert.strictEqual(p2.atualizados[0].estado, 'fim');
  assert.strictEqual(p2.atualizados[0].saida, 'pronto\n');
  const longa = Array.from({ length: chat.INICIO + 30 }, (_, i) => claude(txt(`m${i}`)));
  const p = v.pedaco(longa);
  assert.strictEqual(p.itens.length, chat.INICIO);
  assert.strictEqual(p.itens[0].texto, 'm30');
  assert.strictEqual(p.maisAntigos, true);
});

test('chat no celular: o texto que o Claude está escrevendo chega aos poucos e some quando a mensagem fecha; quem espera acorda', async () => {
  const v = chat.criarVigia();
  const v0 = v.versao('c1');
  const acordou = v.esperar('c1', 5000).then(() => 'acordou');
  v.daTela('conversa:lote', { id: 'c1', itens: [['conversa:parcial', null], ['conversa:parcial', 'Olá, ']] });
  assert.strictEqual(await acordou, 'acordou');
  assert.ok(v.versao('c1') > v0);
  v.daTela('conversa:parcial', { id: 'c1', dado: 'mundo' });
  assert.strictEqual(v.parcial('c1'), 'Olá, mundo');
  assert.strictEqual(v.parcial('c2'), '', 'cada conversa com o seu');
  v.daTela('conversa:lote', { id: 'c1', itens: [['conversa:evento', claude(txt('Olá, mundo'))]] });
  assert.strictEqual(v.parcial('c1'), '');
  // Sem novidade, a espera termina no prazo.
  const t = Date.now();
  await v.esperar('c1', 60);
  assert.ok(Date.now() - t >= 50);
  // Outra conversa não acorda quem espera esta.
  let acordouErrado = false;
  const t2 = Date.now();
  const w = v.esperar('c1', 80).then(() => { acordouErrado = Date.now() - t2 < 60; });
  v.daTela('conversa:parcial', { id: 'c2', dado: 'x' });
  await w;
  assert.strictEqual(acordouErrado, false);
});
