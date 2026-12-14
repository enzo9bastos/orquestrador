// Área: conversa (blocos de código)
// Pedido de 2026-12-14: o rascunho de uma mensagem veio num bloco sem rótulo e o
// app o tratou como comando ("pede uma ação sua", "▶ Terminal"). blocos.js
// separa comando de terminal de texto para copiar.
const test = require('node:test');
const assert = require('node:assert');
const { ehComando } = require('../../renderer/blocos');

const MENSAGEM = 'Bruno, mudei o cadastro do Pedro para Inativo e a situação dele\nacompanhou, também Inativo. Acho que o que prendeu foi isso: ele tem\n2 cartões ligados à mesma ficha.';

test('o rótulo decide: ```text é texto; ```bash, ```js e os outros são código', () => {
  for (const l of ['text', 'txt', 'markdown', 'md', 'plain']) assert.strictEqual(ehComando(l, 'rm -rf /'), false, l);
  for (const l of ['bash', 'sh', 'console', 'powershell', 'js', 'json', 'sql']) assert.strictEqual(ehComando(l, 'Bruno, tudo certo.'), true, l);
});

test('sem rótulo: mensagem, resposta e resumo com ";" são texto', () => {
  assert.strictEqual(ehComando('', MENSAGEM), false);
  assert.strictEqual(ehComando('', 'Oi, Ana!\n\nSobre as suas perguntas:\n1. Sim, o campo já aparece para todos.\n2. O botão fica no alto da ficha.\n\nAbraço,\nEnzo'), false);
  assert.strictEqual(ehComando('', 'Resolvido.'), false);
  assert.strictEqual(ehComando('', 'Feito: (1) os dois cadastros acertados; (2) o filtro novo na lista; (3) a regra antiga desligada, sem apagar nada.'), false);
  assert.strictEqual(ehComando('', '## 1. Mensagem curta\nBruno, mudei o cadastro para Inativo.\n## 2. Resposta\nAna, o botão já aparece na ficha.'), false);
});

test('sem rótulo: comando continua comando (o de antes não muda)', () => {
  for (const c of ['./instalar.sh --aplicar', 'ls -la', 'ok', 'cd ~/src/app && npm test', 'git commit -m "Corrige a tela de login do usuário, que travava"',
    'echo "Olá, tudo bem com você hoje?"', '# instala o que falta\nsudo apt install ffmpeg\nffmpeg -version', 'systemctl --user restart orq\njournalctl --user -u orq -n 50',
    'Get-Process | Where-Object CPU', 'for f in *.png; do convert $f -resize 50% menor-$f; done', '{\n  "a": 1\n}', '$ npm test', '~/bin/rodar.sh']) {
    assert.strictEqual(ehComando('', c), true, c);
  }
});
