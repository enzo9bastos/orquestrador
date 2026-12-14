// Bloco de código de uma resposta: comando para rodar no terminal ou texto
// para copiar (mensagem, e-mail, resposta, nota)? Pedido de 2026-12-14: o
// rascunho de uma mensagem veio num bloco e o app o tratou como comando ("pede
// uma ação sua", "▶ Terminal"). Vale para a tela (window.orqBlocos) e para o
// processo principal (require).
(function (raiz) {
  // Rótulo do bloco (```text, ```bash): quando vem, ele decide.
  const TEXTO = /^(text|txt|plain|plaintext|markdown|md|mensagem|texto|email|e-mail|resposta|nota)$/i;
  // Sem rótulo: o que começa como comando é comando; o resto, se a maioria das
  // linhas for frase (palavras soltas, com acento, vírgula ou ponto final, sem
  // nada de shell), é texto.
  const COMECA_COMANDO = /^(?:\$\s|sudo\s|\.{1,2}\/|~\/|\/[\w.~-])/;
  const PROGRAMAS = new Set(('cd ls cat less head tail grep rg find echo printf export source git gh npm npx node pnpm yarn python python3 pip pip3 '
    + 'docker podman kubectl ssh scp rsync curl wget systemctl journalctl apt apt-get dnf flatpak snap brew make bash sh zsh '
    + 'cp mv rm mkdir rmdir touch chmod chown ln kill pkill pgrep ps top tmux code xdg-open open tar unzip zip sed awk '
    + 'mount umount df du free env which whereis man claude codex orq').split(' '));
  const SHELL = /[|&<>`\\]|\$\(|\$\{|\$[A-Z_]|(?:^|\s)--?[A-Za-z]|=\S/;
  const PALAVRA = /^[("'“«]*[A-Za-zÀ-ÿ]+[)"'”»,.;:!?]*$/;
  function ehFrase(linha) {
    const palavras = linha.split(/\s+/).filter(Boolean);
    if (PROGRAMAS.has(palavras[0])) return false;
    // Linha longa: frase quando a maioria são palavras comuns (";" e "(1)" no
    // meio de um texto não o tornam comando).
    if (palavras.length >= 5) return palavras.filter((p) => PALAVRA.test(p)).length >= palavras.length * 0.6;
    // Curta ("Abraço,", "Resolvido."): maiúscula no começo, pontuação no fim, nada de shell.
    return !SHELL.test(linha) && /^[A-ZÀ-Ý]/.test(linha) && /[.!?:,]$/.test(linha);
  }
  function pareceTexto(corpo) {
    const linhas = String(corpo || '').split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
    if (!linhas.length) return false;
    if (COMECA_COMANDO.test(linhas[0]) || PROGRAMAS.has(linhas[0].split(/\s+/)[0])) return false;
    const frases = linhas.filter(ehFrase).length;
    return frases * 2 >= linhas.length;
  }
  // lingua: o rótulo depois das crases ('' se não veio); corpo: o conteúdo.
  function ehComando(lingua, corpo) {
    const l = String(lingua || '').trim().split(/\s+/)[0];
    if (l) return !TEXTO.test(l);
    return !pareceTexto(corpo);
  }
  const api = { ehComando, pareceTexto };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else raiz.orqBlocos = api;
})(typeof window !== 'undefined' ? window : globalThis);
