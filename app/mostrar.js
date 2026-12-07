// "Mostrar": a ferramenta que o app dá ao Claude para o usuário ver um texto, uma imagem ou um
// vídeo ANTES de uma pergunta ou de outra ferramenta.
//
// Por que existe (pedido de 07/12, com print: "ele diz que trouxe as prints e não trouxe nada"):
// nos modelos Claude 5, o que o modelo escreve logo antes de usar uma ferramenta pode não chegar
// como texto. A API devolve só um resumo curto, num bloco "thinking" ("progress updates" na
// documentação dela), e a pergunta com botões (AskUserQuestion) também é uma ferramenta. O que
// vai na entrada de uma ferramenta chega inteiro: é o caminho que a documentação recomenda.
//
// - É um servidor MCP do tipo "sdk": as mensagens dele vêm e voltam pelo mesmo canal de controle
//   da conversa (control_request mcp_message). Nenhum programa a mais fica rodando.
// - O uso da ferramenta vira um bloco de texto comum do Claude (paraTela), ao vivo e no histórico:
//   tela, celular, copiar resposta e o contexto da pergunta seguem como sempre.
// - O resumo curto da API, quando vem, vira uma "nota" (letra pequena), para nada sumir calado.
const midiaLocal = require('./midia-local');

const SERVIDOR = 'orq-app';
const NOME = `mcp__${SERVIDOR}__mostrar`;
const MAX_NOTA = 1500; // pensamento inteiro de conversa antiga não é nota
const MIDIA = /!\[[^\]\n]*\]\(\s*<?((?:\/|~\/)[^)\n]*?\.(?:png|jpe?g|gif|webp|bmp|mp4|m4v|webm|ogv|mov))>?\s*\)/gi;

const FERRAMENTA = {
  name: 'mostrar',
  description: 'Mostra ao usuário, na conversa do app, um texto em Markdown, com imagens, GIFs ou vídeos do computador. Use antes de AskUserQuestion (e antes de qualquer outra ferramenta) sempre que ele precise ler ou ver algo: contexto, rascunho, tabela, lista, print, vídeo. O que você escreve como texto comum logo antes de uma ferramenta pode não chegar a ele; o que vai aqui chega inteiro. Não repita depois o que já mostrou.',
  inputSchema: {
    type: 'object',
    properties: { texto: { type: 'string', description: 'O texto completo, em Markdown. Arquivo: ![legenda](/caminho/completo/arquivo.png) (png, jpg, gif, webp, mp4, webm ou mov).' } },
    required: ['texto'],
  },
  annotations: { title: 'Mostrar ao usuário', readOnlyHint: true },
  _meta: { 'anthropic/alwaysLoad': true },
};

// Vai em toda conversa do Claude. A ferramenta só escreve na conversa: não pede permissão.
const argumentos = () => ['--mcp-config', JSON.stringify({ mcpServers: { [SERVIDOR]: { type: 'sdk', name: SERVIDOR } } }), '--allowedTools', NOME];

// Caminho dentro de código é texto, não arquivo a mostrar (igual à tela).
const arquivosDe = (texto) => [...String(texto || '').replace(/```[\s\S]*?(?:```|$)|`[^`\n]*`/g, '').matchAll(MIDIA)].map((m) => m[1]);

// Uma mensagem do protocolo MCP → a resposta dela. aoMostrar({ texto, midia }) diz o que o usuário viu.
function responder(m, { aoMostrar = () => {}, validar = midiaLocal.validar } = {}) {
  const id = m && m.id !== undefined ? m.id : 0;
  const ok = (result) => ({ jsonrpc: '2.0', id, result });
  const metodo = m && m.method;
  if (metodo === 'initialize') return ok({ protocolVersion: (m.params && m.params.protocolVersion) || '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: SERVIDOR, version: '1' } });
  if (metodo === 'tools/list') return ok({ tools: [FERRAMENTA] });
  if (metodo === 'tools/call') {
    const p = m.params || {};
    const texto = p.arguments && typeof p.arguments.texto === 'string' ? p.arguments.texto : '';
    const diz = (text, isError = false) => ok({ content: [{ type: 'text', text }], ...(isError ? { isError: true } : {}) });
    if (p.name !== FERRAMENTA.name) return diz(`ferramenta desconhecida: ${String(p.name).slice(0, 60)}`, true);
    if (!texto.trim()) return diz('Nada foi mostrado: o texto veio vazio.', true);
    const vistos = arquivosDe(texto).map((caminho) => ({ caminho, v: validar(caminho) }));
    const ruins = vistos.filter((x) => !x.v.ok);
    aoMostrar({ texto: true, midia: vistos.some((x) => x.v.ok) });
    if (ruins.length) return diz(`O texto apareceu para o usuário, mas ${ruins.length === 1 ? 'este arquivo não' : 'estes arquivos não'}: ${ruins.map((x) => `${x.caminho} (${x.v.motivo})`).join('; ')}. Corrija o caminho e mostre só o que faltou.`, true);
    return diz('Mostrado ao usuário na conversa.');
  }
  if (metodo === 'ping' || m === null || m === undefined || m.id === undefined) return ok({}); // notificação: só confirma
  return { jsonrpc: '2.0', id, error: { code: -32601, message: 'método desconhecido' } };
}

// A mensagem do Claude como a tela a recebe. Sem nada a trocar, devolve a mesma.
function paraTela(message) {
  const c = message && message.content;
  if (!Array.isArray(c)) return message;
  const nota = (b) => b && b.type === 'thinking' && typeof b.thinking === 'string' && b.thinking.trim() && b.thinking.length <= MAX_NOTA;
  const mostra = (b) => b && b.type === 'tool_use' && b.name === NOME && b.input && typeof b.input.texto === 'string';
  if (!c.some((b) => nota(b) || mostra(b))) return message;
  return { ...message, content: c.map((b) => (mostra(b) ? { type: 'text', text: b.input.texto } : nota(b) ? { type: 'nota', text: b.thinking.trim() } : b)) };
}

module.exports = { SERVIDOR, NOME, argumentos, responder, paraTela, arquivosDe };
