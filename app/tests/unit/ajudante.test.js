// Área: pet
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { casaTemporaria } = require('../ajuda');

process.env.ORQ_APP_TESTE = '1';
const casa = casaTemporaria({});
const ajudante = require('../../ajudante');

// O catálogo é código de tela (window.petVisual): roda num contexto à parte.
const ctx = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../../renderer/pet-visual.js'), 'utf8'), ctx);
const V = ctx.window.petVisual;

test('pet: guarda-roupa tem 30 itens nas 6 partes do corpo', () => {
  assert.strictEqual(Object.values(V.ITENS).filter((i) => !i.escondido).length, 30);
  // A câmera do modo reunião é um item da mão que não aparece no guarda-roupa.
  assert.deepStrictEqual(Object.entries(V.ITENS).filter(([, i]) => i.escondido).map(([id, i]) => [id, i.parte]), [['camera', 'mao']]);
  const partes = new Set(V.PARTES.map((p) => p[0]));
  for (const [id, i] of Object.entries(V.ITENS)) assert.ok(partes.has(i.parte), id);
  for (const p of partes) assert.ok(Object.values(V.ITENS).some((i) => i.parte === p), p);
});

test('pet: desenho veste o que foi escolhido; item na parte errada é ignorado', () => {
  const s = V.svg({ cor: 'lilas', itens: { cabeca: 'cartola', mao: 'caneca', olhos: 'bigode' } });
  assert.match(s, /item-cartola/);
  assert.match(s, /item-caneca/);
  assert.doesNotMatch(s, /item-bigode/, 'bigode não é de olhos');
  assert.match(s, /--pet-cor:#c084fc/);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(V.limpar({ cor: 'xyz', itens: { cabeca: 'nada' } }))), { especie: 'bicho', cor: 'padrao', itens: {} });
  assert.ok(s.indexOf('item-capa') < 0);
  const capa = V.svg({ itens: { corpo: 'capa' } });
  assert.ok(capa.indexOf('item-capa') < capa.indexOf('class="perna p1"'), 'a capa fica atrás do corpo');
});

// Pedido de 2026-10-30: outros bichinhos, compatíveis com o guarda-roupa.
test('pet: 9 espécies, todas vestem os 30 itens', () => {
  assert.deepStrictEqual(Object.keys(V.ESPECIES), ['bicho', 'gatinho', 'pinguim', 'passarinho', 'sapinho', 'cogumelo', 'fantasma', 'nuvem', 'gosma']);
  for (const especie of Object.keys(V.ESPECIES)) {
    for (const [id, i] of Object.entries(V.ITENS)) assert.match(V.svg({ especie, cor: 'branco', itens: { [i.parte]: id } }), new RegExp(`item-${id}`), `${especie} + ${id}`);
    const s = V.svg({ especie });
    assert.match(s, new RegExp(`especie-${especie}`));
    // Andar alterna p1 (com p3) e p2 (com p4): basta ter p1 e p2 (o Robozinho tem 2 pés).
    assert.match(s, /class="perna p1"[\s\S]*class="perna p2"/, `${especie}: pernas p1 e p2 para a animação de andar`);
    assert.match(s, /class="braco braco-d"/, `${especie}: mão direita para os itens`);
  }
  assert.strictEqual(V.limpar({ especie: 'dragao' }).especie, 'bicho');
});

test('pet: preferências guardam a roupa e o aviso fora do app', () => {
  assert.strictEqual(ajudante.ler().avisarFora, true, 'por padrão ele avisa fora do app');
  ajudante.gravar({ visual: { cor: 'verde', itens: { cabeca: 'coroa' } }, avisarFora: false });
  const p = JSON.parse(fs.readFileSync(path.join(casa, '.config/orq-app/pet.json'), 'utf8'));
  assert.deepStrictEqual(p.visual.itens, { cabeca: 'coroa' });
  assert.strictEqual(ajudante.ler().avisarFora, false);
  ajudante.gravar({ avisarFora: true });
});

test('pet: pendência nova é avisada uma vez; a que some e volta é avisada de novo', () => {
  ajudante.ligar({ janela: () => ({ isFocused: () => false, isMinimized: () => false }), conversa: null, enviarTela: () => {} });
  assert.deepStrictEqual(ajudante.pendencias([{ id: 'a', texto: 'A' }]).map((p) => p.id), ['a']);
  assert.deepStrictEqual(ajudante.pendencias([{ id: 'a', texto: 'A' }]).map((p) => p.id), [], 'a mesma não avisa de novo');
  assert.deepStrictEqual(ajudante.pendencias([{ id: 'a', texto: 'A' }, { id: 'b', texto: 'B' }]).map((p) => p.id), ['b']);
  ajudante.pendencias([{ id: 'b', texto: 'B' }]);
  assert.deepStrictEqual(ajudante.pendencias([{ id: 'a', texto: 'A' }, { id: 'b', texto: 'B' }]).map((p) => p.id), ['a'], 'a voltou');
});

test('pet: resposta da conversa do ajudante vai para o bichinho, não vira notificação', () => {
  assert.strictEqual(ajudante.aviso({ id: 'ajudante', tipo: 'resposta', texto: 'oi' }), true);
  assert.strictEqual(ajudante.aviso({ id: 'orquestrador', tipo: 'resposta', texto: 'oi' }), false);
});

test('pet: só vai avisar se a pendência ainda existe e o app está fora de foco', async () => {
  let foco = false;
  ajudante.ligar({ janela: () => ({ isFocused: () => foco, isMinimized: () => false }), presenca: async () => ({ foco: 'outro', visivel: false }), conversa: null, enviarTela: () => {} });
  ajudante.pendencias([{ id: 'p1', texto: 'Pergunta', conversa: 'orquestrador' }]);
  ajudante.pendencias([]); // respondida antes da hora de avisar
  assert.strictEqual(await ajudante.confirmarAviso(['p1']), null, 'já respondida: não vai');
  ajudante.pendencias([{ id: 'p2', texto: 'Outra', conversa: 'orquestrador' }]);
  foco = true;
  assert.strictEqual(await ajudante.confirmarAviso(['p2']), null, 'usuário no app: não vai');
  foco = false;
  assert.deepStrictEqual(await ajudante.confirmarAviso(['p2']), { t: 'pendencia', texto: 'Outra', total: 1, conversa: 'orquestrador', id: 'p2', item: null }, 'vai, e sabe qual conversa abrir');
});

// Pedido de 2026-11-13: clicar fora (na área de trabalho) com o app à vista
// não faz o bichinho sair do app. Decisão de 2026-11-16: vale o que o usuário
// enxerga, não onde está o teclado. Com o app à vista, o aviso fica no app
// mesmo com outra janela em foco (o usuário via o app num monitor e digitava em
// outra janela; o bichinho saía por cima do app).
test('pet: app à vista: o aviso fica no app, mesmo com o teclado em outra janela; coberto ou em outra área: vai', async () => {
  let presenca = { foco: 'nenhum', visivel: true };
  ajudante.ligar({ janela: () => ({ isFocused: () => false, isMinimized: () => false }), presenca: async () => presenca, conversa: null, enviarTela: () => {} });
  ajudante.pendencias([{ id: 'v1', texto: 'Pergunta', conversa: 'orquestrador' }]);
  assert.strictEqual(await ajudante.confirmarAviso(['v1']), null, 'clicou na área de trabalho: fica no app');
  presenca = { foco: 'outro', visivel: true };
  assert.strictEqual(await ajudante.confirmarAviso(['v1']), null, 'outra janela em foco, mas o app à vista: fica no app');
  presenca = { foco: 'outro', visivel: false };
  assert.strictEqual((await ajudante.confirmarAviso(['v1'])).id, 'v1', 'outra janela em foco e o app coberto: vai');
  ajudante.pendencias([]);
  ajudante.pendencias([{ id: 'v2', texto: 'Outra', conversa: 'orquestrador' }]);
  presenca = { foco: 'nenhum', visivel: false };
  assert.strictEqual((await ajudante.confirmarAviso(['v2'])).id, 'v2', 'app coberto ou em outra área: vai');
  ajudante.pendencias([]);
});

test('pet: sem como saber o que está na tela, espera antes de sair (regra de reserva)', async () => {
  const msgs = [];
  ajudante.ligar({ janela: () => ({ isFocused: () => false, isMinimized: () => false }), presenca: async () => null, conversa: null, enviarTela: () => {} });
  ajudante.pendencias([{ id: 'r1', texto: 'Pergunta', conversa: 'orquestrador' }]);
  assert.strictEqual(await ajudante.confirmarAviso(['r1']), null, 'primeiro espera');
  assert.strictEqual((await ajudante.confirmarAviso(['r1'], { reserva: true })).id, 'r1', 'depois da espera, ainda pendente: vai');
  ajudante.pendencias([]);
  // Minimizado: vai direto, sem perguntar ao ambiente.
  ajudante.ligar({ janela: () => ({ isFocused: () => false, isMinimized: () => true }), presenca: async () => { msgs.push('perguntou'); return null; }, conversa: null, enviarTela: () => {} });
  ajudante.pendencias([{ id: 'r2', texto: 'Outra', conversa: 'orquestrador' }]);
  assert.strictEqual((await ajudante.confirmarAviso(['r2'])).id, 'r2');
  assert.deepStrictEqual(msgs, []);
  ajudante.pendencias([]);
});

test('pet: resposta dada no ajudante vai para a conversa ou para o agente certo', () => {
  const chamadas = [];
  ajudante.ligar({
    janela: () => ({ isFocused: () => false, isMinimized: () => false }),
    conversa: { responder: (...a) => { chamadas.push(['conversa', ...a]); return true; } },
    responderAgente: (...a) => { chamadas.push(['agente', ...a]); return true; },
    enviarTela: () => {},
  });
  const perguntas = [{ question: 'Qual ordem vale?', options: [{ label: 'A' }, { label: 'B' }] }];
  ajudante.pendencias([
    { id: 'conversa:orquestrador:r1', conversa: 'orquestrador', texto: 'x', item: { tipo: 'pergunta', reqId: 'r1', perguntas } },
    { id: 'conversa:orquestrador:r2', conversa: 'orquestrador', texto: 'y', item: { tipo: 'permissao', reqId: 'r2', ferramenta: 'Bash', comando: 'ls' } },
    { id: 'fila:g:proj:p9', texto: 'z', item: { tipo: 'agente', emp: 'g', proj: 'proj', id: 'p9', ferramenta: 'Bash' } },
  ]);
  assert.ok(ajudante.responder({ id: 'conversa:orquestrador:r1', respostas: { 'Qual ordem vale?': 'B' } }));
  assert.ok(ajudante.responder({ id: 'conversa:orquestrador:r2', permitir: false }));
  assert.ok(ajudante.responder({ id: 'fila:g:proj:p9', permitir: true }));
  assert.deepStrictEqual(chamadas, [
    ['conversa', 'orquestrador', 'r1', { permitir: true, respostas: { 'Qual ordem vale?': 'B' } }],
    ['conversa', 'orquestrador', 'r2', { permitir: false }],
    ['agente', 'g', 'proj', 'p9', 'permitir'],
  ]);
  assert.strictEqual(ajudante.responder({ id: 'conversa:orquestrador:r1', respostas: {} }), false, 'a mesma não responde duas vezes');
});

// 07/12: o bichinho espera o clique com a mensagem guardada. Eram duas e a que ele abriria foi
// resolvida no app: passa a esperar com a outra (o clique não abre uma pergunta que já não existe).
test('pet: a mensagem guardada foi resolvida e outra ainda espera: ele troca pela outra', async () => {
  const enviadas = [];
  ajudante.ligar({ janela: () => ({ isFocused: () => false, isMinimized: () => false }), presenca: async () => ({ foco: 'outro', visivel: false }), conversa: {}, enviarTela: () => {} });
  const um = { id: 'q1', texto: 'Uma', conversa: 'a', item: { tipo: 'permissao', reqId: '1' } };
  const dois = { id: 'q2', texto: 'Outra', conversa: 'b', item: { tipo: 'permissao', reqId: '2' } };
  ajudante._teste.espiar((m) => enviadas.push(m));
  try {
    ajudante.pendencias([um, dois]);
    for (let i = 0; i < 100 && !enviadas.some((m) => m.t === 'pendencia'); i++) await new Promise((x) => setTimeout(x, 20)); // o aviso normal, pelo relógio dele
    ajudante._teste.receber({ t: 'visivel', visivel: true });
    enviadas.length = 0;
    ajudante.pendencias([dois]);
    await new Promise((x) => setTimeout(x, 20));
    assert.deepStrictEqual(enviadas.filter((m) => m.t === 'pendencia').map((m) => [m.id, m.texto]), [['q2', 'Outra']]);
    ajudante.pendencias([dois]);
    await new Promise((x) => setTimeout(x, 20));
    assert.strictEqual(enviadas.filter((m) => m.t === 'pendencia').length, 1, 'uma vez só');
  } finally { ajudante._teste.receber({ t: 'visivel', visivel: false }); ajudante.pendencias([]); ajudante._teste.espiar(null); }
});

// Pedido de 04/12 (celular): a resposta que vem do celular usa o mesmo caminho do bichinho
// (ajudante.resolver), sem falar com a janelinha; a mesma pendência não responde duas vezes,
// e o "Feito" de um pedido de ação tira a pendência.
test('pet: resposta vinda do celular (resolver) vai pelo mesmo caminho e tira a pendência da lista', () => {
  const recebidas = [];
  ajudante.ligar({
    janela: () => ({ isFocused: () => false, isMinimized: () => false }),
    conversa: { responder: (...a) => { recebidas.push(['conversa', ...a]); return true; } },
    responderAgente: (...a) => { recebidas.push(['agente', ...a]); return true; },
    enviarTela: () => {},
  });
  ajudante.pendencias([
    { id: 'conversa:orquestrador:c1', conversa: 'orquestrador', texto: 'x', item: { tipo: 'permissao', reqId: 'c1', ferramenta: 'Bash', comando: 'ls' } },
    { id: 'conversa:orquestrador:c2', conversa: 'orquestrador', texto: 'secreta', item: null },
  ]);
  assert.deepStrictEqual(ajudante.atuaisLista().map((p) => p.id), ['conversa:orquestrador:c1', 'conversa:orquestrador:c2']);
  assert.strictEqual(ajudante.resolver({ id: 'conversa:orquestrador:c2', permitir: true }), false, 'sem item (secreta): não responde');
  assert.strictEqual(ajudante.resolver({ id: 'conversa:orquestrador:c1', permitir: true }), true);
  assert.deepStrictEqual(recebidas, [['conversa', 'orquestrador', 'c1', { permitir: true }]]);
  assert.deepStrictEqual(ajudante.atuaisLista().map((p) => p.id), ['conversa:orquestrador:c2']);
  assert.strictEqual(ajudante.resolver({ id: 'conversa:orquestrador:c1', permitir: true }), false, 'a mesma não responde duas vezes');
});

// Pedido de 2026-10-30: o orquestrador pediu para rodar um comando e nada avisou.
test('pet: resposta que pede para rodar um comando vira pendência "acao" até o Feito', async () => {
  assert.ok(ajudante.pedeAcao('Rode de novo no seu computador:\n\n```\n./instalar.sh --aplicar\n```'));
  assert.strictEqual(ajudante.pedeAcao('Rodou tudo certo:\n```\nok\n```'), null, 'relato, não pedido');
  assert.strictEqual(ajudante.pedeAcao('Rode os testes depois.'), null, 'sem comando para rodar');
  // Pedido de 2026-12-14: texto para copiar num bloco não é comando, mesmo com "Cole" na resposta.
  assert.strictEqual(ajudante.pedeAcao('Cole a mensagem no grupo:\n\n```\nBruno, mudei o cadastro dele para Inativo e a ficha acompanhou.\nAcho que o que prendeu foi o segundo cartão.\n```'), null, 'mensagem sem rótulo');
  assert.strictEqual(ajudante.pedeAcao('Cole no e-mail:\n\n```text\nOi, Ana! Liberado.\n```'), null, '```text');
  assert.deepStrictEqual(ajudante.pedeAcao('Mande este texto e rode o comando:\n\n```text\nOi, Ana! Liberado.\n```\n\n```bash\n./instalar.sh\n```').comandos, ['./instalar.sh'], 'só o bloco de comando');
  ajudante.ligar({ janela: () => ({ isFocused: () => false, isMinimized: () => false }), presenca: async () => ({ foco: 'outro', visivel: false }), conversa: { responder: () => true }, enviarTela: () => {} });
  ajudante.pendencias([]);
  ajudante.aviso({ tipo: 'resposta', id: 'orquestrador', orquestrador: true, texto: 'Execute no seu terminal:\n```\nls -la\n```' });
  const [id] = ajudante.acoesAbertas();
  assert.ok(id, 'virou pendência');
  ajudante.pendencias([]); // a próxima leitura do estado não a apaga
  const msg = await ajudante.confirmarAviso([id]);
  assert.strictEqual(msg.item.tipo, 'acao');
  assert.deepStrictEqual(msg.item.comandos, ['ls -la']);
  assert.ok(ajudante.responder({ id, feito: true }), 'Feito');
  assert.deepStrictEqual(ajudante.acoesAbertas(), []);
  ajudante.aviso({ tipo: 'resposta', id: 'orquestrador', orquestrador: true, texto: 'Rode:\n```\necho oi\n```' });
  assert.strictEqual(ajudante.acoesAbertas().length, 1);
  ajudante.limparAcoes('orquestrador'); // o usuário escreveu ao orquestrador
  assert.deepStrictEqual(ajudante.acoesAbertas(), []);
});

test('ajudante: recorte de tela usa o programa de "capturaTela" (com ~), senão o padrão', () => {
  const fs = require('fs'), path = require('path'), os = require('os');
  const cfg = require('../../config');
  assert.strictEqual(ajudante._comandoCaptura(), null, 'sem configuração: gnome-screenshot');
  const bin = path.join(os.homedir(), 'meu-print');
  fs.writeFileSync(bin, '#!/bin/sh\n', { mode: 0o755 });
  cfg.gravar({ capturaTela: ['~/meu-print', '--salvar'] });
  assert.deepStrictEqual(ajudante._comandoCaptura(), { bin, args: ['--salvar'] });
  cfg.gravar({ capturaTela: ['~/nao-existe'] });
  assert.strictEqual(ajudante._comandoCaptura(), null, 'programa que não existe: volta ao padrão');
  cfg.gravar({ capturaTela: null });
});

// Pedido de 2026-11-10: só o Clássico muda de cor; as outras têm cor própria;
// mais cores e sem duas iguais (antes "Cor do app" e "Roxo" eram o mesmo roxo).
test('pet: só o Clássico usa a cor escolhida; paleta sem cor repetida', () => {
  assert.match(V.svg({ especie: 'bicho', cor: 'azul' }), /--pet-cor:#3b82f6/);
  assert.doesNotMatch(V.svg({ especie: 'bicho', cor: 'azul' }), /cor-fixa/);
  for (const especie of Object.keys(V.ESPECIES).filter((k) => k !== 'bicho')) {
    const s = V.svg({ especie, cor: 'azul' });
    assert.doesNotMatch(s, /#3b82f6/, `${especie} não pode pegar a cor escolhida`);
    assert.match(s, /cor-fixa/, `${especie}: olhos escuros de cor fixa`);
  }
  const hex = V.CORES.map((c) => c[2]).filter(Boolean);
  assert.strictEqual(new Set(hex).size, hex.length, 'cor repetida na paleta');
  assert.ok(!hex.includes('#8b5cf6'), 'o roxo é a "Cor do app" padrão; não repete');
  assert.ok(V.CORES.length >= 15);
  assert.strictEqual(V.limpar({ cor: 'roxo' }).cor, 'padrao', 'quem tinha "Roxo" volta para a cor do app (o mesmo roxo)');
});

// Pedido de 2026-11-13: aprovação (recado para fora, pedido avulso com escrita)
// vem com o bichinho de sempre (o pombo-correio separado foi desfeito no mesmo
// dia, a pedido) e é decidida ali mesmo, com motivo opcional.
test('pet: aprovação vem com o bichinho e a decisão vai para a aba Recados', async () => {
  const decisoes = [];
  ajudante.ligar({ janela: () => ({ isFocused: () => false, isMinimized: () => true }), decidir: (...a) => { decisoes.push(a); return true; }, conversa: null, enviarTela: () => {} });
  ajudante.pendencias([{ id: 'aprovar:e1', texto: 'Recado para Bruno espera você aprovar', item: { tipo: 'aprovacao', recado: 'e1', canal: true, quem: 'Bruno', texto: 'oi' } }]);
  const msg = await ajudante.confirmarAviso(['aprovar:e1']);
  assert.strictEqual(msg.item.tipo, 'aprovacao');
  assert.strictEqual(msg.mensageiro, undefined, 'sem pombo: o bichinho de sempre traz');
  assert.ok(ajudante.responder({ id: 'aprovar:e1', permitir: false, nota: 'agora não' }));
  assert.deepStrictEqual(decisoes, [['e1', false, 'agora não', null]]);
  // Desde 30/11 o recado para fora pode ser editado no bichinho: o texto editado vai junto.
  ajudante.pendencias([{ id: 'aprovar:e2', texto: 'Recado para Bruno espera você aprovar', item: { tipo: 'aprovacao', recado: 'e2', canal: true, quem: 'Bruno', texto: 'oi' } }]);
  await ajudante.confirmarAviso(['aprovar:e2']);
  assert.ok(ajudante.responder({ id: 'aprovar:e2', permitir: true, nota: '', texto: 'oi, Bruno' }));
  assert.deepStrictEqual(decisoes[1], ['e2', true, '', 'oi, Bruno']);
  ajudante.pendencias([]);
});

// Pedido de 2026-11-16: o bichinho saiu para trazer uma pergunta e o usuário
// foi direto ao app em vez de responder nele: o aviso sai de cena sozinho.
test('pet: com o aviso lá fora, o usuário ir ao app manda o bichinho embora; sem aviso lá fora, nada', async () => {
  let foco = false;
  ajudante.ligar({ janela: () => ({ isFocused: () => foco, isMinimized: () => false }), presenca: async () => ({ foco: 'outro', visivel: false }), conversa: null, enviarTela: () => {} });
  ajudante.pendencias([]);
  assert.strictEqual(ajudante.appEmFoco(), null, 'nada lá fora: não manda nada');
  ajudante.pendencias([{ id: 'f1', texto: 'Pergunta', conversa: 'orquestrador' }]);
  assert.strictEqual(ajudante.appEmFoco(), null, 'pendência que ainda não saiu com o bichinho: nada');
  assert.strictEqual((await ajudante.confirmarAviso(['f1'])).id, 'f1', 'app fora de foco: ele sai com a pergunta');
  foco = true;
  assert.deepStrictEqual(ajudante.appEmFoco(), { t: 'noApp' }, 'o usuário foi ao app: o aviso sai');
  ajudante.pendencias([]); // respondida no app
  assert.strictEqual(ajudante.appEmFoco(), null, 'pendência resolvida: nada a mandar');
});

// Decisão de 2026-11-16: o bichinho já saiu com o aviso e o app passa a ficar à
// vista (o usuário trocou de área de trabalho, tirou a janela de cima), mesmo
// sem ganhar o teclado: o aviso sai de cena.
test('pet: com o aviso lá fora, o app voltar a ficar à vista manda o bichinho embora, mesmo sem o foco', async () => {
  let presenca = { foco: 'outro', visivel: false };
  ajudante.ligar({ janela: () => ({ isFocused: () => false, isMinimized: () => false }), presenca: async () => presenca, conversa: null, enviarTela: () => {} });
  ajudante.pendencias([]);
  assert.strictEqual(await ajudante.conferirAVista(), null, 'nada lá fora: não manda nada');
  ajudante.pendencias([{ id: 'a1', texto: 'Pergunta', conversa: 'orquestrador' }]);
  assert.strictEqual((await ajudante.confirmarAviso(['a1'])).id, 'a1', 'app coberto: ele sai com a pergunta');
  assert.strictEqual(await ajudante.conferirAVista(), null, 'o app continua coberto: ele fica lá fora');
  presenca = { foco: 'outro', visivel: true };
  assert.deepStrictEqual(await ajudante.conferirAVista(), { t: 'noApp' }, 'o app ficou à vista (teclado em outra janela): o aviso sai');
  presenca = null;
  assert.strictEqual(await ajudante.conferirAVista(), null, 'sem como saber o que está na tela: não mexe');
  ajudante.pendencias([]); // respondida
  presenca = { foco: 'app', visivel: true };
  assert.strictEqual(await ajudante.conferirAVista(), null, 'pendência resolvida: nada a mandar');
});
