// Área: conversa (pergunta do Claude que cita algo que o usuário não viu)
// Pedido de 03/12 (com print): "quando ele me faz uma pergunta sobre um vídeo ou imagem, ou uma
// explicação, ele precisa me mostrar antes; às vezes parece que ele esquece". Na conversa real, a
// mensagem da pergunta "O exemplo acima (campo escondido, sem tarja) está bom?" tinha só o
// pensamento do Claude, e o vídeo citado nunca foi mostrado. Agora o app devolve essa pergunta ao
// Claude, uma vez por turno, dizendo o que falta; perguntas que não citam nada passam como antes.
const test = require('node:test');
const assert = require('node:assert');
const { casaTemporaria } = require('../ajuda');

casaTemporaria({});
const conversa = require('../../conversa');

function nova(id) {
  const avisos = [];
  conversa.ligarAvisos((a) => avisos.push(a));
  conversa.ligar(() => {});
  const c = new conversa._Conversa({ id, titulo: 'Teste', orquestrador: true });
  const escritos = [];
  const eventos = [];
  c.escrever = (o) => { escritos.push(o); return true; };
  const registrar = c.registrar.bind(c);
  c.registrar = (ev) => { eventos.push(ev); return registrar(ev); };
  const negadas = () => escritos.filter((o) => o.type === 'control_response' && o.response.response && o.response.response.behavior === 'deny');
  const viraCartao = (rid) => c.pendentes.has(rid);
  return { c, avisos, eventos, negadas, viraCartao };
}
const pensou = (t) => ({ type: 'assistant', message: { id: 'm', content: [{ type: 'thinking', thinking: t, signature: 'x' }] } });
const escreveu = (t, sub = null) => ({ type: 'assistant', ...(sub ? { parent_tool_use_id: sub } : {}), message: { id: 'm', content: [{ type: 'text', text: t }] } });
const pergunta = (rid, q, header = 'Teste') => ({ type: 'control_request', request_id: rid, request: { subtype: 'can_use_tool', tool_name: 'AskUserQuestion', input: { questions: [{ header, question: q, options: [{ label: 'Sim' }, { label: 'Não' }] }] } } });

test('o caso da print: só pensamento e "o exemplo acima…?" → volta ao Claude, sem cartão; ele recebe o que falta', () => {
  const { c, avisos, eventos, negadas, viraCartao } = nova('p1');
  c.tratar(pensou('O calendário 07 passou na auditoria, e o campo "Conta" aparece escondido nele.'));
  c.tratar(pergunta('r1', 'O exemplo acima (campo escondido, sem tarja) está bom? Posso esconder assim os outros?', 'Esconder'));
  assert.strictEqual(viraCartao('r1'), false, 'não vira cartão');
  assert.ok(!avisos.some((a) => a.tipo === 'pedido'), 'não chama a pessoa');
  assert.strictEqual(negadas().length, 1);
  assert.strictEqual(negadas()[0].response.request_id, 'r1');
  assert.match(negadas()[0].response.response.message, /nada do que você escreveu antes dela chegou a ele/);
  assert.match(negadas()[0].response.response.message, /!\[legenda\]\(\/caminho\/completo\/arquivo\)/);
  assert.ok(eventos.some((e) => e.tipo === 'aviso' && /Pergunta devolvida ao Claude/.test(e.texto)), 'a tela diz o que houve');
});

test('a segunda tentativa no mesmo turno passa sempre (não prende a conversa)', () => {
  const { c, negadas, viraCartao } = nova('p2');
  c.tratar(pergunta('r1', 'O exemplo acima está bom?'));
  c.tratar(pergunta('r2', 'O exemplo acima está bom?'));
  assert.strictEqual(negadas().length, 1);
  assert.strictEqual(viraCartao('r2'), true);
});

test('fala de vídeo, com texto mas sem o arquivo mostrado → volta pedindo o arquivo', () => {
  const { c, negadas, viraCartao } = nova('p3');
  c.tratar(escreveu('Gravei o calendário 07 com o campo escondido.'));
  c.tratar(pergunta('r1', 'O vídeo ficou bom?'));
  assert.strictEqual(viraCartao('r1'), false);
  assert.match(negadas()[0].response.response.message, /nenhum arquivo foi mostrado/);
});

test('fala de vídeo e o vídeo foi mostrado na conversa → vira cartão como sempre', () => {
  const { c, negadas, viraCartao } = nova('p4');
  c.tratar(escreveu('Aqui está: ![calendário 07](/home/x/final/calendario-07.mp4)'));
  c.tratar(pergunta('r1', 'O vídeo ficou bom?'));
  assert.strictEqual(negadas().length, 0);
  assert.strictEqual(viraCartao('r1'), true);
});

test('explicação escrita antes e pergunta "a explicação acima…?" → vira cartão', () => {
  const { c, negadas, viraCartao } = nova('p5');
  c.tratar(escreveu('Expliquei: o campo some só na gravação, a ficha continua igual.'));
  c.tratar(pergunta('r1', 'A explicação acima ficou clara?'));
  assert.strictEqual(negadas().length, 0);
  assert.strictEqual(viraCartao('r1'), true);
});

test('pergunta que não cita nada (ex.: "Qual cor?"), sem texto antes → vira cartão como sempre', () => {
  const { c, avisos, negadas, viraCartao } = nova('p6');
  c.tratar(pergunta('r1', 'Qual cor?', 'Cor'));
  assert.strictEqual(negadas().length, 0);
  assert.strictEqual(viraCartao('r1'), true);
  assert.deepStrictEqual(avisos.filter((a) => a.tipo === 'pedido').map((a) => a.texto), ['Cor: Qual cor?']);
});

test('texto de subagente não conta como mostrado ao usuário', () => {
  const { c, negadas } = nova('p7');
  c.tratar(escreveu('![x](/home/x/a.png) explicação do subagente', 't1'));
  c.tratar(pergunta('r1', 'A imagem acima está certa?'));
  assert.strictEqual(negadas().length, 1);
});

test('o que foi visto vale só até o fim do turno; o turno seguinte começa do zero', () => {
  const { c, negadas } = nova('p8');
  c.tratar(escreveu('Aqui está: ![a](/home/x/a.png)'));
  c.tratar({ type: 'result', is_error: false, modelUsage: {} });
  c.tratar(pergunta('r1', 'A imagem acima está certa?'));
  assert.strictEqual(negadas().length, 1);
});

test('recado com arquivo mostrado (mensagem que o app manda ao Claude) conta como mostrado', () => {
  const { c, negadas, viraCartao } = nova('p9');
  c.proc = { fingido: true };
  c.mandar('<orq-recado de="Agente 3"> Gravei: ![calendário 07](/home/x/calendario-07.mp4) </orq-recado>');
  c.tratar(escreveu('O Agente 3 gravou o calendário 07.'));
  c.tratar(pergunta('r1', 'O vídeo ficou bom?'));
  assert.strictEqual(negadas().length, 0);
  assert.strictEqual(viraCartao('r1'), true);
});

test('fala de vídeo sem pedir para avaliar, ou diz "por exemplo" → vira cartão como sempre', () => {
  const { c, negadas, viraCartao } = nova('p11');
  c.tratar(pergunta('r1', 'Terminamos as 34 animações que faltam ainda hoje, ou deixamos para amanhã?'));
  c.tratar(pergunta('r2', 'Quem não tem permissão (por exemplo, só o time básico) vê a aba?'));
  assert.strictEqual(negadas().length, 0);
  assert.strictEqual(viraCartao('r1'), true);
  assert.strictEqual(viraCartao('r2'), true);
});

test('o caso de 07/12: "pelos prints de antes e depois, abro o PR?" sem print à vista → volta, e a mensagem ensina a ferramenta', () => {
  const { c, negadas, viraCartao } = nova('p12');
  c.tratar(pensou('Os pacotes estão prontos, mas são prints de bancada.'));
  c.tratar(pergunta('r1', 'Seleção de e-mails: pelos prints de antes e depois, abro o PR na homologação para você testar?', 'E-mails #56'));
  assert.strictEqual(viraCartao('r1'), false);
  assert.match(negadas()[0].response.response.message, /mcp__orq-app__mostrar/);
});

test('permissão de ferramenta (não pergunta) não passa pela trava', () => {
  const { c, negadas, viraCartao } = nova('p10');
  c.tratar({ type: 'control_request', request_id: 'r1', request: { subtype: 'can_use_tool', tool_name: 'Bash', input: { command: 'ls videos/' } } });
  assert.strictEqual(negadas().length, 0);
  assert.strictEqual(viraCartao('r1'), true);
});
