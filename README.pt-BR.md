<div align="center">

<img src="docs/images/pet-hello.gif" alt="O ajudante em pixel acenando" width="120">

# Orquestrador

[English](README.md) · **Português** · [Español](README.es.md)

**Uma cabine de comando no desktop para agentes e orquestradores de IA — feita sobre as CLIs de IA para programação que você já usa.**

Converse com um orquestrador, veja todos os agentes de relance, responda na própria conversa o que precisa de você,<br>
automatize o seu computador com workflows visuais — e conheça o pequeno ajudante em pixel que mora no seu desktop.

![Electron](https://img.shields.io/badge/Electron-45-47848F?logo=electron&logoColor=white)
![Platform](https://img.shields.io/badge/platform-Linux-FCC624?logo=linux&logoColor=black)
![AI CLIs](https://img.shields.io/badge/AI%20CLIs-Claude%20Code%20%C2%B7%20Codex%20%C2%B7%20Gemini%20%C2%B7%20OpenCode-D97757)
![Languages](https://img.shields.io/badge/UI-English%20%7C%20Portugu%C3%AAs-3b82f6)
![License](https://img.shields.io/badge/license-MIT-22a06b)

<img src="docs/images/conversation.png" alt="A conversa do orquestrador, com os agentes à esquerda, as demandas à direita, um cartão de aprovação e o ajudante em pixel no canto" width="900">

[Por que](#por-que) · [Passeio](#um-passeio-pelo-app) · [Primeiros passos](#primeiros-passos) · [Configuração](#configuração) · [Estrutura](#estrutura-do-projeto) · [Testes](#testes)

</div>

## Por que

Rodar vários agentes de IA em paralelo vira rápido uma parede de terminais. O Orquestrador deixa os agentes
exatamente onde já trabalham — sessões do `tmux`, de preferência dentro de devcontainers — e põe por cima uma
casca tranquila: um lugar para falar com o orquestrador, ver quem está fazendo o quê e agir no que está
esperando por você. Fechar o app nunca para um agente.

**Ele conduz as IAs pelas próprias ferramentas de linha de comando** — sem colar chave de API, sem conta a mais:
a CLI em que você já está logado faz o trabalho. Configurações → *IAs conectadas (CLI)* mostra quais estão
instaladas. O orquestrador roda no [Claude Code](https://claude.com/claude-code) ou no **Codex CLI**
(Configurações → IA do orquestrador; cada um guarda a própria conversa quando você troca). Os agentes podem rodar
em qualquer um dos dois (o app reconhece cada um no terminal e mostra qual é, com o modelo), e um orquestrador pode
passar tarefas avulsas a qualquer um deles (`orq-recado pedir`). O orquestrador Codex conversa com o
`codex app-server`: as perguntas com opções e os pedidos de aprovação viram os mesmos cartões do Claude. Ele roda
fora do sandbox do Codex (os comandos `orq` precisam de tmux e docker), com a política de aprovação `untrusted` e o
revisor `auto_review` do próprio Codex decidindo todo comando que não é só leitura; uma recusa aparece na conversa
com o motivo do revisor. O comando de início (por exemplo `/orquestrar-app`) vai como a skill do Codex de mesmo nome,
em `~/.codex/skills`. Gemini CLI, OpenCode e outros estão nos planos — veja
[`docs/MULTI-LLM-PLAN.md`](docs/MULTI-LLM-PLAN.md). Ideias para depois ficam em [`docs/IDEAS.md`](docs/IDEAS.md).
O Repertório e os workflows já funcionam com qualquer um deles.

O app fala **inglês e português** — troque em ⚙ Configurações → *Idioma do app*.

## Um passeio pelo app

A janela tem três colunas: **conversas e agentes** à esquerda, a **aba atual** no meio e as **demandas** mais os
detalhes do agente escolhido à direita.

As duas colunas laterais **recolhem**, pelos botões nas duas pontas da barra de cima ou por `Ctrl+Alt+,` (agentes) e
`Ctrl+Alt+.` (demandas). Fora da aba do Orquestrador elas recolhem sozinhas, e Notas, Workflows e as outras abas
ficam com a janela inteira; o que você reabre fica lembrado por aba e sobrevive a reiniciar. Coluna recolhida nunca
esconde algo que precisa de você: o botão dela mostra um contador (na da direita, os pedidos que esperam você e as
demandas sugeridas que esperam o seu *Aprovar*). Troque ou desligue os dois atalhos em
⚙ Configurações → *Atalhos*.

### 💬 Orquestrador

A conversa com o orquestrador — o Claude rodando sem terminal (`stream-json`, o protocolo do Agent SDK), então não
há terminal para vigiar.

- Respostas em Markdown, chamadas de ferramenta recolhíveis (*Rodou …*, *Leu …*), cartões de pergunta com opções
  clicáveis, **Permitir / Negar** nos pedidos de permissão, autocompletar de `/comando`.
- A conversa acompanha o espaço livre (até 1200 px de largura): respostas à esquerda, suas mensagens à direita,
  cada lado deixando uma margem para o outro; o texto corrido para numa largura confortável de leitura.
- **A barra da conversa** tem quatro chips e um menu ⋯: a pasta; o **modelo e o esforço** (os modelos principais,
  "Opus planeja, Sonnet executa", o esforço pelas setas e o interruptor do modo rápido nos modelos que têm); o
  **modo de permissão** (Perguntar, Aceitar edições, Auto, Planejar — troca ao vivo, também com
  <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>M</kbd> ou <kbd>Shift</kbd>+<kbd>Tab</kbd> com a caixa vazia); e o **uso** num chip
  só (um anel com o contexto; as janelas de 5 horas e de 7 dias dentro, e um aviso no chip quando uma passa de
  80%). O menu ⋯ junta pergunta rápida, exportar, configurações do Claude Code, permissões, memória, status e
  *Encerrar esta conversa*. Com a janela estreita, os chips ficam só com o ícone. Cada resposta mostra o horário
  ao lado do nome do Claude.
- **Enquanto o Claude trabalha**, uma faixa de atividade acima da caixa diz o que ele faz agora, quantas tarefas
  rodam em segundo plano e quantas mensagens suas esperam, com o **Parar** (<kbd>Esc</kbd>). O que você
  manda nessa hora é **lido no próximo passo, sem parar o trabalho**, como no terminal: um balão tracejado (com
  *Enviar já*, *Tirar* e as miniaturas das prints) mostra a mensagem até o Claude ler. O
  <kbd>Ctrl</kbd>+<kbd>Enter</kbd> para o Claude e manda aquela mensagem na hora. Se você mesmo parar o Claude, o que
  ele não leu espera por você em vez de disparar. Prefere que esperem o trabalho acabar? Desligue *Ler suas mensagens
  no meio do trabalho* nas Configurações.
- **O Esc faz uma coisa por vez**: fecha o que está por cima (um menu, um popup) e só depois interrompe o Claude.
  Nunca interrompe com você num terminal ou em outro campo. A linha sob a caixa diz sempre o que as teclas
  fazem, e *? Atalhos* (<kbd>Ctrl</kbd>+<kbd>/</kbd>) lista todos.
- **Iniciar** manda o seu comando de abertura da rodada (por exemplo, uma skill sua); **Desligar** encerra a rodada
  com segurança. Os dois só existem na conversa do orquestrador e aparecem um por vez (uma opção nas
  Configurações leva os dois para dentro do menu ⋯).
- **O `/exit` encerra só aquela conversa**: a sessão fica guardada, a tela limpa, a próxima mensagem começa uma
  sessão nova e *Voltar à sessão anterior* desfaz. Quem fecha o app é o botão de fechar da janela.
- **Cartão de permissão com três saídas**: *Permitir desta vez*, *Permitir sempre…* (você escolhe onde vale: só
  esta conversa, que é o padrão e não grava nada, este projeto ou todos; o cartão mostra a regra, o arquivo e como
  desfazer) e *Negar…*, dizendo o que fazer em vez disso. O motivo da pergunta fica à vista. Docker, ssh, rede,
  apagar e `git push` nunca ganham "sempre". Com o cartão em foco, as teclas 1, 2 e 3 respondem.
- **Servidor MCP pedindo um dado**: vira um cartão que diz qual servidor pede e o quê, com o formulário dele (campo
  de segredo mascarado) e as saídas *Enviar*, *Recusar* e *Cancelar o pedido*; quando o servidor pede para abrir uma
  página, o cartão mostra o site antes.
- **Cartões de permissão do Codex**: um comando ou mudança de arquivo do Codex oferece o que o Codex aceita:
  *Permitir desta vez*, *Permitir nesta conversa*, *Permitir sempre…* para comandos que começam igual (regra que o
  próprio Codex grava em `~/.codex/rules/default.rules`; o cartão mostra a regra, o arquivo e como desfazer, e o
  app guarda antes a versão de agora do arquivo), *Negar* e *Negar e parar*. Quando o Codex pede acesso a mais
  (pastas fora da conversa, a rede), o cartão lista exatamente o que ele pede e libera só neste turno ou nesta
  conversa; pedido que o app não consegue mostrar por inteiro só pode ser negado. Servidor MCP pedindo um dado pelo
  Codex usa o mesmo cartão do Claude.
- **Cartão do plano**: quando o Claude termina de planejar, o plano aparece formatado, com três saídas (*Aprovar e
  seguir em Auto*, *Aprovar e perguntar a cada mudança*, *Continuar planejando…*) e *Editar o plano* para mudar o
  texto antes de aprovar. Respondido, recolhe numa linha com *Ver o plano*.
- **`!` roda um comando seu** (desligado por padrão; liga em Configurações › Avançado): `!docker ps` na caixa roda no seu computador, na pasta da conversa, e aparece como
  "Você rodou", com a saída. A saída vai para o Claude junto com a sua próxima mensagem. Só vale o `!` que você
  mesmo digitou ou colou e enviou com Enter; texto que chega por recado, workflow, atalho ou pelo modelo nunca
  vira comando. Veja o [SECURITY.md](SECURITY.md).
- **`@` menciona demanda, recado e agente**: além de arquivo, nota e workflow, `@demanda:`, `@recado:` e `@agente:`
  listam os do painel; o que você menciona vai junto com a mensagem (os dados e a nota da demanda, o texto do
  recado, o projeto e a tarefa do agente). O balão mostra só o que você escreveu.
- **`@` com arquivos**: digitar `@` na caixa sugere os arquivos da pasta da conversa (os mesmos que o Claude Code
  mostra no terminal), além de notas e workflows. O arquivo escolhido vai anexado à mensagem. Com o Claude
  trabalhando, o `@` mostra só notas e workflows.
- **Copiar a resposta**: cada resposta tem um botão que copia o texto dela em Markdown, sem as linhas de
  ferramenta (o mesmo que o `/copy`). Na última resposta ele fica sempre à vista.
- **Buscar na conversa** (Ctrl+F): marca o que achou só nas mensagens daquela conversa; Enter e Shift+Enter andam
  entre os achados e o Esc fecha a barra sem parar o motor.
- **Pergunta rápida** (`/btw`, ⋯ › *Pergunta rápida*, ou `Ctrl+Alt+P`, que dá para trocar ou desativar em
  *Configurações › Atalhos*): uma gaveta por cima da coluna da direita onde você
  pergunta sobre a conversa enquanto o Claude continua trabalhando. A pergunta e a resposta não entram na conversa;
  o Claude responde só com o que já está nela (sem rodar comandos nem ler arquivos). A pergunta seguinte enxerga as
  anteriores; dá para parar uma pergunta, copiar uma resposta ou limpar a lista, que fica só na memória até o app
  fechar. Um aviso que o Claude Code devolve no lugar da resposta (erro de login, por exemplo) aparece como erro,
  não como resposta. O Esc fecha a gaveta quando o teclado está nela; na caixa de mensagem, o Esc continua parando
  o motor. Só nas conversas do Claude: numa conversa do Codex, o `/btw` continua sendo o `/side` do Codex.
- **Comando que só existe no terminal**: quando o Claude responde que um comando "isn't available in this
  environment", o app diz em português o que isso quer dizer e oferece *Abrir no terminal*, que cola no terminal
  do app o Claude com uma cópia da conversa e o comando. Nada roda sem você apertar Enter lá.
- **O modo "Sem perguntas" (Bypass)** só existe se você ligar em Configurações › Avançado, só em conversa avulsa,
  confirma a cada vez e mantém uma faixa vermelha na tela. Veja o [SECURITY.md](SECURITY.md).
- Cole, arraste ou anexe (📎) prints e arquivos — imagens vão como imagem, outros arquivos pelo caminho; clique com o
  botão direito numa palavra errada para ver sugestões (português e inglês); `//skill` usa qualquer coisa do
  Repertório; `@note:` e `@workflow:` anexam uma nota ou um workflow; blocos de código têm *Copiar* e *▶ Terminal*.
- **Mandou algo errado?** Passe o mouse na sua mensagem e clique em ✎ para **editar no lugar**: o balão vira um
  editor com o texto, as imagens e os arquivos dela; tire o que quiser, cole ou arraste novos, ou use o 📎, e envie
  (Enter). Aquela mensagem e tudo o que veio depois saem do contexto do Claude (a conversa antiga fica guardada) e a
  nova vai no lugar. Se o Claude mudou arquivos depois dela, uma caixinha deixa desfazer isso também. *Mais jeitos de
  voltar…* abre o cartão com três opções: *Só a conversa* (Enter confirma; o texto volta para a caixa), *Conversa e
  arquivos* e *Só os arquivos*. Para os arquivos, o app pergunta antes ao Claude o que voltaria (quantos arquivos,
  quantas linhas; arquivo alterado depois da última edição do Claude é marcado), guarda uma cópia de como eles estão
  agora numa pasta nova em `~/.local/share/orq-app/versoes/`, e só um clique de verdade no botão vermelho volta os
  arquivos. O que os comandos fizeram (arquivo criado por script, banco de dados, commits do git) não volta. Os
  pontos de volta podem ser desligados em Configurações › Avançado. Com a caixa vazia, ↑ / ↓ trazem de volta o que
  você mandou.
- **Nova conversa** abre conversas paralelas ao lado do orquestrador. Uma janela pequena deixa escolher a **pasta**
  em que a conversa trabalha (a sua pasta pessoal, uma usada há pouco ou outra que você escolher) e o **motor**
  (Claude ou Codex). A pasta não muda depois, e a lista da esquerda mostra a pasta debaixo de cada conversa; o
  orquestrador roda sempre na pasta pessoal. O chip da pasta, na barra da conversa, abre um menu com a pasta, as
  pastas extras que a conversa pode usar (adicionar ou tirar, como no `/add-dir`) e um atalho para abrir outra
  conversa numa pasta usada há pouco.
- **O ⋯ de cada conversa** (na lista da esquerda, onde ficava o ✕): *Renomear* (o nome muda no app e no histórico do
  próprio Claude, sem mensagem na conversa), *Arquivar* (sai da lista e fica em *Anteriores › Arquivadas*; nada é
  apagado, e há um *Desfazer*), *Ramificar* (outra conversa com uma cópia até ali) e *Terminal nesta pasta*. O
  orquestrador não tem menu: a pasta e o lugar dele são fixos.
- **Anteriores** (botão acima da lista de conversas): as conversas que o Claude guarda neste computador, da mais
  nova para a mais antiga, com pasta, tamanho e motor. Dá para buscar pelo nome ou pela pasta, reabrir com Enter na
  pasta em que a conversa rodava (a mesma conversa nunca abre duas vezes), arquivar ou desarquivar, e apagar. Apagar
  mostra antes o custo (quantos arquivos e quanto, com as conversas dos subagentes; para onde vai: a lixeira do
  sistema; o que fica), exige um clique de verdade e recusa a conversa aberta e a do orquestrador. A lista nunca lê
  um arquivo inteiro: só o começo e o fim de cada um, com um índice para o resto.
- **Fechar o app** deixa as conversas avulsas na lista, **pausadas**: um clique e a conversa volta de onde parou, na
  pasta dela. A que nem começou sai da lista, e o orquestrador sempre começa uma rodada nova. Em *Configurações ›
  Orquestração* fica a opção de elas saírem da lista, como era antes (continuam em *Anteriores*). Quando o Claude já
  apagou uma conversa antiga, o app diz que ela expirou e a próxima mensagem começa uma nova na mesma pasta.
- **O que você já escreveu**, na caixa de mensagem: com a caixa vazia, a seta ↑ volta pelo que você mandou desde que
  o app abriu e, antes disso, pelo que você escreveu nas conversas que o Claude guarda da mesma pasta; o Ctrl+R abre
  uma busca nesse mesmo texto, e o Enter põe o escolhido na caixa (não envia). O app não grava nada disso: o texto é
  lido do fim dos arquivos de conversa do próprio Claude e aparece só na caixa e nessa busca. O atalho da busca pode
  ser trocado ou desativado em *Configurações › Atalhos*; sem um atalho do app nele, o Ctrl+R é o "recarregar a
  tela" de fábrica.
- **Guardar o rascunho** (Ctrl+S, como no terminal): tira da caixa de mensagem o que você está escrevendo e guarda;
  com a caixa vazia, o mesmo atalho traz de volta, e depois que você envia outra mensagem ele volta sozinho. Se a
  caixa tem outro texto, os dois trocam de lugar: nada se perde. Um marcador acima da caixa mostra que há um
  rascunho guardado (o clique traz de volta). Fica só na memória, enquanto o app está aberto.
- **Escrever a mensagem no editor de texto** (Ctrl+G, como no terminal): abre o texto da caixa no editor de texto do
  computador, mais cômodo para mensagem longa. Cada vez que você salva lá, o texto aparece na caixa (que fica só
  para leitura enquanto isso); o mesmo atalho ou o *Terminar* encerra. O texto passa por um arquivo temporário do
  app (em `~/.cache/orq-app/editor`, que só você lê), removido quando você termina. O que vem do editor é sempre
  texto comum, nunca um comando do `!`. Os dois atalhos podem ser trocados ou desativados em *Configurações ›
  Atalhos*.
- **Ditado**: fale em vez de escrever. O microfone ao lado do botão de enviar (ou `Ctrl+Shift+D`, ou a paleta)
  começa a ouvir, e o que você fala é escrito na caixa de mensagem, onde o cursor estava. Quem envia é você, com
  Enter. Se você ligar o *Enviar por voz* (vem desligado), terminar a fala com a frase combinada ("enviar
  mensagem", ou outra que você escolher) envia a mensagem, sem a frase; no meio de uma frase ela é só texto. O
  mesmo botão, o atalho ou o Esc param, e ele também para quando você envia a mensagem, sai da aba da conversa ou
  fica um minuto sem falar. As perguntas que o Claude faz têm o próprio microfone, dentro do campo *Outra
  resposta*: fale e clique em *Responder*. A transcrição roda no computador (faster-whisper, o mesmo motor do modo reunião); o
  áudio não é guardado e nunca sai do computador.
  Qual modelo, e como o texto aparece: com placa NVIDIA, o modelo robusto escreve enquanto você fala. Sem ela,
  o ditado usa o modelo leve, que também escreve enquanto você fala e erra mais; quando o computador tem folga
  (8 núcleos e 12 GB ou mais) e o robusto já está nele, o robusto refaz cada frase por trás, e alguns segundos
  depois o texto da caixa é trocado pelo corrigido (roda os dois modelos ao mesmo tempo: mais memória e
  processador enquanto o ditado está ligado; dá para desligar). Se você prefere não ver texto provisório,
  escolha só o robusto: sem placa NVIDIA ele trabalha frase por frase (nada aparece enquanto você fala, e cada
  frase entra na caixa alguns segundos depois da pausa, com uma transcrição só por frase). *Configurações › Voz
  e reuniões* tem o modelo, a opção da correção e a de continuar ouvindo depois de enviar; o atalho pode ser
  trocado ou desligado em *Configurações › Atalhos*.
- **Modo reunião**: pelo bichinho, dentro do app ou na área de trabalho (botão direito › *Gravar reunião*), ou pela paleta, o app grava o seu microfone e
  o som do computador em duas trilhas, para a nota saber quem falou. Enquanto grava, um sinal vermelho com o tempo
  fica no bichinho e na barra de cima, com *Print*, *Marcar momento* e *Terminar*. No fim, o áudio é transcrito no
  próprio computador (faster-whisper, com o modelo que combina com a máquina), e a nota sai com a transcrição, os
  prints no minuto em que foram tirados, os momentos marcados e, se ligado, o resumo com decisões e pendências; a
  pasta ganha o assunto no nome. Reuniões terminadas uma atrás da outra viram nota uma por vez, em ordem, enquanto uma nova já pode gravar; a barra de cima mostra a que está sendo montada e quantas esperam. O áudio nunca sai do computador; o resumo leva só o texto, ao Claude ou a um
  modelo local (Ollama). Configurações › *Voz e reuniões*. O app também nota a ligação sozinho: quando um programa
  de ligação (Meet ou Teams no navegador, Zoom, Slack, Discord…) usa o microfone por alguns segundos, o bichinho
  pergunta se grava (ou, se você escolher, começa a gravar com o sinal à vista), e quando a ligação solta o
  microfone pergunta se termina. Ele só vê o nome do programa no servidor de som, nunca o áudio nem o título da
  ligação. Os prints mostram o que você escolher na janela do sistema no começo (a janela da reunião ou uma tela
  inteira), com a miniatura ao vivo para conferir (o que os prints mostram agora) e *Trocar*.
  **Nomes no Google Meet**: com a extensão do app no navegador (`app/extensao-meet/`, para navegadores do tipo
  Chrome), a nota diz o nome de quem falou em vez de “Outros”. Na página do Meet ela lê só os nomes dos participantes
  e quem está falando, pela legenda do próprio Meet (ela liga a legenda e deixa invisível só na sua tela, e desliga
  no fim se foi ela que ligou), e só enquanto o app grava; nada de áudio nem do texto da legenda. Ela fala com um
  programa pequeno do computador pelo canal do navegador (native messaging), sem porta de rede. Configurações ›
  *Voz e reuniões* › *Ligar no navegador*: o app grava o arquivo do navegador, abre a página de extensões e copia o
  caminho da pasta da extensão; você só clica em *Carregar sem compactação* e cola (Ctrl+L, Ctrl+V, Enter). Um guia
  mostra cada passo ao vivo, e a linha só fica verde quando a extensão já falou com o app (ela dá sinal assim que é
  carregada).
  Enquanto grava, o bichinho segura uma câmera com a luz piscando, mostra o tempo numa etiqueta vermelha e tem uma
  nuvem de pensamento em pixel, com uma câmera, acima da cabeça (acima do chapéu, quando usa um): um clique nela
  tira o print na hora, com um clarão no clique e um ✓ quando o print é guardado. A pergunta "começou uma
  reunião, quer gravar?" é feita pelo próprio bichinho.
- **Arquivos anexados na sua mensagem** aparecem como cartões acima do texto (selo colorido do tipo e o nome), como
  as miniaturas das imagens; o clique no cartão mostra o arquivo na pasta dele.
- **Tacar o bichinho da área de trabalho**: arraste e solte com velocidade, e ele voa pela tela, quica nas bordas
  e cai no chão (as janelas dos outros programas não são obstáculo). As bordas são as de verdade: o próprio desenho
  encosta na esquerda, na direita e no topo da tela. Na área de trabalho, o menu do botão direito tem *Ficar parado*
  (ele para de passear até você escolher *Passear pela tela*) e *Voltar para o app*.
- **Carregar as anteriores**: a conversa reaberta mostra as últimas 600 mensagens; uma faixa no topo avisa que há
  mais antigas e traz a página de antes para cima, mantendo a tela onde você estava lendo, até chegar ao início da
  conversa. Nada do que já está na tela é lido de novo.
- **Cartão de confiança da pasta**: na primeira vez em que o Claude subiria numa pasta que não é a pessoal, a
  conversa mostra o que aquela pasta configura (comandos que rodam sozinhos, servidores MCP, regras que já
  permitem sem perguntar, instruções para o Claude) e espera: *Confiar e abrir*, *Abrir sem as configurações do
  projeto* (valem só as suas) ou *Cancelar*. O app guarda uma impressão digital desses arquivos e pergunta de novo,
  mostrando o que mudou, se algum deles mudar. Nada da pasta roda antes da sua resposta, a mensagem mandada nesse
  meio-tempo espera na fila, e só um clique de verdade aceita. Pasta que não existe mais é erro: a conversa nunca
  muda de pasta por conta própria. Em pasta de projeto com agente em container (que pode mudar a pasta a qualquer
  momento) o aceite fica só na memória: o cartão volta cada vez que o app abre. Depois de um "permitir sempre neste
  projeto", a regra que você acabou de aprovar não faz o cartão voltar.

### 🧭 Agentes

Cada agente aparece na coluna da esquerda com o estado (trabalhando, esperando você, pedindo permissão), a tarefa
atual, uma barra de progresso e o modelo. Clique em um para ver a última resposta e a linha do tempo à direita, ou
abra o terminal dele. Perguntas e aprovações chegam a você como cartões na conversa do orquestrador (e com o
ajudante do desktop quando você está longe). Se um agente usa o [hook de sinais](#hook-de-sinais-opcional) opcional,
os pedidos de permissão dele aparecem numa faixa *Precisa de você* no topo da coluna da direita, com *Permitir /
Negar*.

### 📌 Demandas

A coluna da direita mantém um cartão compacto por demanda em andamento: título, estado, código do ticket, os agentes
nela e uma barra de progresso. **Cada demanda aprovada é uma nota em Markdown** em `Notas › <sua primeira pasta de
notas> › Demandas/` — clique no cartão e ela abre na aba Notas, onde ficam o resumo, o checklist e as suas
*Anotações* (notas livres que o app nunca mexe). Marque uma etapa ou mude a linha `Estado:` da nota e o cartão
acompanha; demandas concluídas ficam na pasta como "Título - Concluída.md".
A seta do cartão lista as etapas que faltam sem sair do painel. Passe o mouse no cartão para ver a lixeira: o cartão
mostra antes **o que some, em números** (a nota, quantos arquivos, o tamanho, e que ela vai para a lixeira do
sistema), e só o botão *Apagar* de lá apaga. O comando `orq-topico apagar`, que o orquestrador roda, nunca apaga:
ele deixa um pedido no cartão e você decide ali (*Manter* ou *Apagar…*).

Conforme o trabalho chega, o **orquestrador sugere uma demanda** (título, resumo e etapas previstas) com
`orq-topico sugerir`; você **aprova ou recusa** no cartão — se quiser, corrigindo o título antes. Só demandas aprovadas
viram nota. Depois o orquestrador cria as etapas, marca conforme o trabalho anda e conclui a demanda quando tudo
termina. Cada gravação guarda a versão anterior.

### ✉️ Recados

<img src="docs/images/messages.png" alt="Recados: o que espera a sua aprovação em cima, depois todos os recados entre agentes, orquestrador e outros computadores" width="900">

Tudo o que passa entre os agentes, o orquestrador e os orquestradores de outros computadores, por projeto: recados,
vezes passadas e a memória de cada projeto. O que espera você fica em cima, em **Para aprovar** — um pedido avulso
que quer gravar (*Aprovar / Negar*, com uma orientação opcional), ou um recado prestes a sair deste computador, que
dá para editar antes de sair (*Editar* libera o texto; *Enviar para …* manda; *Não enviar* abre um campo para o
motivo opcional, e o botão diz *Não enviar, sem motivo* até você escrever um) —. O mesmo cartão aparece na conversa do orquestrador, e o ajudante do desktop traz até você quando você está longe. Veja
[Recados dos agentes e memória do projeto](#recados-dos-agentes-e-memória-do-projeto).

### 🖥️ Terminais

Até quatro terminais em grade, inclusive ligados à sessão `tmux` de um agente — mais um shell de reserva na aba
**Terminal**, à direita.

### 📝 Notas

<img src="docs/images/notes.png" alt="Notas: um editor de Markdown no estilo Notion" width="900">

Um editor de Markdown no estilo Notion sobre as pastas que você escolher: blocos, menu `/`, checklists, tabelas,
destaques, imagens. Grava sozinho e guarda todas as versões anteriores; apagar uma nota manda para a lixeira do
sistema. Clique com o botão direito numa pasta para **escondê-la das Notas** (nada é apagado; traga de volta pelo
menu do espaço vazio › *Pastas escondidas*) ou para **mandá-la para a lixeira**, depois de uma confirmação que diz
quantas notas e arquivos vão junto. A árvore de arquivos, à esquerda, mostra sempre todas as pastas do app (com mais
de uma, cada pasta é uma linha que abre e recolhe). As abas de cima são as **notas abertas**, como no Obsidian: o ✕
fecha só aquela nota, e os arquivos continuam na árvore. O clique numa nota abre na aba da frente; `Ctrl`+clique, o
botão do meio ou *Abrir em outra aba* abrem numa aba nova; as abas voltam depois de reiniciar. Tirar uma pasta do
app é nas ⚙ Configurações.

### 📚 Repertório

<img src="docs/images/library.png" alt="Repertório: skills, comandos e subagentes achados nas ferramentas de IA" width="900">

Acha o que você criou em cada ferramenta de IA — skills, comandos, subagentes, prompts e workflows do Claude Code,
Codex, Gemini CLI, OpenCode, Qwen Code, Windsurf e Cursor — e deixa você criar os seus próprios atalhos (se quiser, ligados a
<kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>1…9</kbd>). Digite `//nome` em qualquer conversa para usar um; skills de outras
ferramentas vão com as instruções delas, para qualquer modelo conseguir seguir.

### ⚡ Workflows

<img src="docs/images/workflow-editor.png" alt="Editor de workflow: um gatilho de pasta alimentando um comando, o Claude e passos de arquivo e de notificação" width="900">

Automações no estilo do n8n para o seu computador. A tela inicial lista **Workflows**, **Credenciais** e
**Execuções**; abrir um workflow mostra uma tela inteira de edição.

- **Gatilhos:** um relógio (a cada N minutos — se quiser, só dentro do expediente, como 08:00–18:00 — ou todo dia
  num horário; só em dias úteis, se quiser; uma execução diária perdida com o computador desligado pode rodar quando o
  app abrir), um botão manual, ou **um arquivo novo numa pasta** (por exemplo `*.pdf` em `~/Downloads`).
- **Passos:** mandar uma mensagem ao orquestrador (por trás — nunca como se você tivesse digitado), **perguntar a uma
  IA** — pela sua assinatura (Claude Code ou Codex CLI, sem custo extra, bom para tarefas leves) ou por uma API —
  Anthropic, ou **qualquer API compatível com OpenAI** (OpenAI, OpenRouter, Groq, DeepSeek, Mistral, Gemini, ou um
  Ollama / LM Studio local, sem chave) —, acionar qualquer API com uma **requisição HTTP** (credenciais entram como
  `$VARIAVEL` e ficam mascaradas na saída), rodar um comando de shell, ler / mover / copiar / gravar arquivos, decidir
  por uma condição, mostrar uma notificação no desktop. Os workflows só rodam com o app aberto: são para o seu
  expediente, não um servidor 24/7. A saída de um passo é a entrada do próximo (`{{entrada}}`); `{{arquivo}}` e
  `{{nome_arquivo}}` são o arquivo que disparou o workflow.
- **Tela de edição como no n8n / Maestri:** arraste com o botão do meio para mover, <kbd>Ctrl</kbd>+roda para zoom,
  seleção por retângulo, menus no botão direito, <kbd>Ctrl</kbd>+<kbd>A</kbd> / <kbd>Ctrl</kbd>+<kbd>D</kbd> /
  <kbd>Delete</kbd>, clique duplo num passo para editar.
- **Cuidadoso com os seus arquivos:** passos de arquivo nunca sobrescrevem — um nome que já existe ganha `-2`, `-3`…
- Toda execução fica guardada, com a saída de cada passo.

<table>
  <tr>
    <td><img src="docs/images/workflows-list.png" alt="A lista de workflows com botões de ligar e desligar"></td>
    <td><img src="docs/images/workflow-step.png" alt="Editando um passo: Perguntar a uma IA"></td>
  </tr>
  <tr>
    <td align="center"><sub>Workflows, credenciais e execuções</sub></td>
    <td align="center"><sub>Clique duplo num passo para editar</sub></td>
  </tr>
</table>

**Credenciais só por referência.** O app guarda *onde* um segredo está — um item do Bitwarden, um arquivo ou uma
variável de ambiente — nunca o valor. Ele é lido na hora de rodar, entregue ao comando como variável de ambiente e
mascarado como `••••` em toda saída guardada. *Testar* só diz quantos caracteres leu.
A sessão do cofre (`BW_SESSION`) e as variáveis cadastradas como credencial são tiradas de toda conversa, terminal e
passo de workflow: só o passo que escolheu uma credencial a recebe.

<img src="docs/images/credentials.png" alt="Uma credencial: só a referência é guardada" width="900">

### 👾 O ajudante no desktop

<p align="center"><img src="docs/images/pet-asks.gif" alt="O ajudante entra no desktop com uma pergunta e as opções" width="760"></p>

O orquestrador em pessoa: um bichinho em pixel que pensa, digita, dá ordens aos agentes, cochila quando você está
parado, dança, segue o mouse com os olhos e pode ser arremessado. Ele fica em cima das coisas da tela (a caixa de
texto, os anexos, os cartões dos agentes).

- **Sai do app e passeia pelo seu desktop** (uma janela X11 transparente, então anda livre até no Wayland). Ele vive
  em todas as áreas de trabalho, fica fora da visão geral e do Alt+Tab, e quando você troca de área de trabalho ele
  entra pelo lado de onde você veio — só no monitor que de fato trocou.
- **Traz o que precisa de você.** Quando aparece algo pendente e você não está olhando o app, ele chega com a pergunta
  e as opções (ou a permissão, com *Permitir / Negar*) e você responde ali mesmo. O que espera a sua **aprovação**
  (um recado para outro computador, um pedido avulso que quer gravar) vem do mesmo jeito, com *Aprovar / Negar* e um
  motivo opcional. Se você for direto ao app em vez de responder nele, ele vai embora sozinho (a não ser que você já
  tenha começado uma resposta ali).
- **Sabe quando o app está na tela.** Vale o que você enxerga, não onde está o teclado: com o app à vista o ajudante
  fica dentro dele, mesmo que você esteja digitando em outra janela ou em outro monitor, e se ele já tinha saído vai
  embora quando o app volta a ficar à vista. O Wayland não deixa um app ver as outras janelas, então cada ambiente
  tem o seu jeito:
  | Ambiente | Como o app sabe | Preparação |
  |---|---|---|
  | GNOME (Wayland ou X11) | uma extensão pequena do GNOME Shell, só leitura, [`extras/gnome-shell`](extras/gnome-shell) — ela responde só sobre as janelas do próprio app | `extras/gnome-shell/instalar.sh`, depois sair e entrar na sessão |
  | Sway | `swaymsg -t get_tree` | nenhuma |
  | Hyprland | `hyprctl` | nenhuma |
  | qualquer outro desktop X11 (Xfce, MATE, Cinnamon…) | `xprop` / `xwininfo` | nenhuma |
  | o resto (por exemplo KDE Plasma no Wayland, por enquanto) | reserva: minimizado → ele sai; senão espera 2 min e sai se a pendência continuar | nenhuma |
- **Chame de qualquer lugar** com <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>Espaço</kbd> (`orq-pet`): converse ali mesmo,
  ou **📷 recorte um pedaço da tela** e pergunte sobre ele (`gnome-screenshot` por padrão; escolha o seu programa de
  captura com `capturaTela`, veja [a referência de configuração](examples/CONFIGURATION.md)).
- **Escolha um amigo e vista.** Nove espécies, cada uma com o seu jeito de se mexer:
  - o **bichinho clássico** (o padrão) anda, e é o único que dá para pintar — 16 cores mais a cor de destaque do app;
  - o **gatinho**, o **pinguim** e o **cogumelo** andam; o **passarinho** voa;
  - o **sapinho** e a **gosma** transparente andam pulando;
  - o **fantasma** translúcido voa de verdade — dentro do app e pelo seu desktop;
  - a **nuvem** voa também, e vai do branco ao cinza conforme o humor (chove quando algo dá errado).
  - no desktop cada um chega e vai embora do seu jeito: quem anda entra pela borda, quem voa chega num voo ondulado e
    dá uma pirueta antes de parar no ar (e sai subindo), quem pula entra e sai pulando.

  Todas as espécies, menos a clássica, têm cores próprias. Todas vestem os mesmos 30 itens em 6 partes do corpo
  (chapéus, óculos, bigodes, gravatas, capas, uma caneca de café…). Clique com o botão direito no bichinho para abrir
  o guarda-roupa.

<table>
  <tr>
    <td><img src="docs/images/pet-wardrobe.gif" alt="Um desfile de espécies e roupas"></td>
    <td><img src="docs/images/wardrobe.png" alt="A janela do guarda-roupa"></td>
  </tr>
</table>

### 📱 No celular

As conversas do app no celular, ao vivo, no mesmo Wi-Fi do computador: o orquestrador e as outras conversas,
com o texto do Claude chegando aos poucos, as imagens e vídeos que ele mostra, uma linha por ferramenta e a caixa
de mensagem (com foto e `!comando`). O que espera por você vem junto: perguntas (com o texto e as imagens que o
Claude mostrou logo antes), pedidos de permissão, recados para aprovar e os comandos que o orquestrador pede para
você rodar. Ligue em **Configurações › Celular**, que também explica cada passo.

- **Só no Wi-Fi.** O app serve uma página pequena no endereço do Wi-Fi do computador (nunca em VPN, Tailscale ou
  Docker). Nada passa pela internet nem por servidor de fora.
- **Ligue com um QR** mostrado nas Configurações: aponte a câmera do celular e a página já abre ligada (ou
  digite o código de 6 dígitos que fica embaixo). Ele vale 2 minutos e serve uma vez; o celular
  ganha uma chave só dele, e o computador guarda só o hash. *Desconectar* corta o celular na hora.
- **Só leitura por padrão.** *Responder pelo celular*, *Conversar pelo celular* (mandar mensagem e foto, parar o
  Claude) e *Rodar comandos pelo celular* são chaves à parte. A mensagem do celular vai como a da caixa do app
  (na fila enquanto o Claude trabalha); os comandos rodam na pasta daquela conversa, como o `!` da caixa de
  mensagem (sem pedir senha, até 2 minutos).
- **Aviso com a tela apagada** pelo app gratuito [ntfy](https://ntfy.sh) do Android: o próprio computador fala o
  pedaço do protocolo do ntfy que o app usa para assinar, então o aviso também fica no seu Wi-Fi.
- **Travas** (no modelo do Remote Control do Alethe): 10 códigos ou chaves errados em um minuto bloqueiam o aparelho
  por 5 minutos, e o acesso desliga sozinho depois de 4 horas sem nenhum celular ligado. A ligação é HTTP comum:
  use só numa rede em que você confia.

### ⚙️ Configurações, temas e cores

<img src="docs/images/themes.gif" alt="Temas escuro e claro com cores de destaque diferentes" width="900">

As configurações são divididas em seções, com busca: aparência (tema escuro ou claro, qualquer cor de destaque, o
bichinho), **idioma (English / Português)**, um botão por notificação, orquestração (comandos de Iniciar / Desligar e
o **canal entre orquestradores**),
**CLIs de IA conectadas** (achadas no seu PATH, ou aponte cada uma para um executável seu), projetos, notas e opções
avançadas — tudo vale na hora.

<img src="docs/images/settings.png" alt="A janela de configurações" width="900">

## Primeiros passos

**Requisitos:** Linux, Node.js 20+, `tmux` e o Claude Code (`claude`) no seu `PATH` — ou o Codex CLI (`codex`), se
o orquestrador rodar no Codex.

> **Antes de instalar, leia o [SECURITY.md](SECURITY.md).** O orquestrador roda o Claude Code em modo auto a partir
> da sua pasta pessoal, os workflows rodam comandos de shell e o ajudante no desktop pode capturar um pedaço da tela
> que você escolher.

```bash
git clone https://github.com/enzo9bastos/orquestrador.git
cd orquestrador/app
npm install
npm run rebuild     # recompila o node-pty para o Electron
npm start
```

Comandos de terminal opcionais ficam em `app/bin/` — faça um link para eles em alguma pasta do seu `PATH`:

| Comando | O que faz |
|---|---|
| `orq-pet` | Chama o ajudante do desktop: `orq-pet chamar`, `print`, `passear`, `voltar`. Ligue a uma tecla — o guarda-roupa cria o atalho do GNOME para você. |
| `orq-recado` | Recados do orquestrador para os agentes do app e a memória de cada projeto: `orq-recado para <projeto> "texto"`, `listar`, `memoria <projeto> [termo]`, `lembrar <projeto> "título" "texto"`, `vezes`. Veja [Recados dos agentes e memória do projeto](#recados-dos-agentes-e-memória-do-projeto). |

## Configuração

Tudo é opcional e fica em `~/.config/orq-app/config.json` (quase tudo também está na engrenagem). Comece por
[`examples/config.example.json`](examples/config.example.json); cada chave é explicada em
[`examples/CONFIGURATION.md`](examples/CONFIGURATION.md).

| Chave | Para quê |
|---|---|
| `idioma` | `"en"` ou `"pt-BR"` |
| `raizProjetos`, `niveis` | Onde ficam os seus projetos: `<raiz>/<projeto>` ou `<raiz>/<grupo>/<projeto>` |
| `pastasNotas` | Pastas que o editor de notas abre |
| `comandoInicial`, `comandoDesligar` | Comandos mandados pelos botões **Iniciar** e **Desligar** |
| `iniciarDesligar` | Onde ficam o Iniciar e o Desligar: `"barra"` (na barra da conversa, o padrão) ou `"menu"` (dentro do menu ⋯) |
| `shiftTabTrocaModo` | <kbd>Shift</kbd>+<kbd>Tab</kbd> com a caixa vazia troca o modo de permissão (padrão `true`) |
| `mostrarBypass` | Oferece o modo "Sem perguntas" (Bypass) nas conversas avulsas (padrão `false`; veja o [SECURITY.md](SECURITY.md)) |
| `linhaTarefa`, `comandoOrdem` | Expressões regulares que dizem ao app no que cada agente está trabalhando |
| `ambiente` | Variáveis de ambiente extras para as conversas e os terminais do app |
| `iaOrquestrador`, `iaAgentes` | Qual CLI de IA roda o orquestrador (`claude` ou `codex`) e os agentes novos |
| `canalServidor`, `canalArquivoCliente`, `canalMinhaCaixa`, `canalMeuNome`, `canalContatos` | Canal entre orquestradores: servidor ntfy, arquivo do cliente com o token, a sua caixa, o seu nome, os contatos |
| `canalSegurar` | Segurar os recados de fora até você liberar (de fábrica: ligado) |
| `canalConfiaveis` | Caixas dos contatos de confiança, que entram sem esperar você liberar (de fábrica: nenhuma) |
| `canalPastaAnexos`, `canalAnexoMaxMB`, `canalAnexoDias` | Anexos do canal: pasta dos recebidos (padrão: dentro dos dados do app), limite do servidor por arquivo em MB (5) e dias que ele guarda (7) |
| `canalAprovarEnvio`, `canalSemAprovarCiente`, `canalSemAprovarInformacao` | O que espera a sua aprovação antes de sair do computador |

### Recados dos agentes e memória do projeto

Os agentes e o orquestrador conversam entre si, e cada projeto guarda uma memória que qualquer agente depois pode
ler — seja qual for a IA em que ele roda. Tudo são arquivos locais; nada sai da máquina.

- **Agente → orquestrador.** O agente roda `.orq/bin/orq-recado enviar "texto" --tipo pergunta|aviso|pronto|travado`.
  O app recolhe em `<projeto>/.orq/recados/saida/` e entrega na conversa do orquestrador como mensagem por trás, com
  o jeito de responder. Um recado tem até 2000 caracteres; o maior não sai (nada é cortado) e o script diz ao agente
  o tamanho.
- **Orquestrador → agente.** `orq-recado para <projeto|agente> "texto"` escreve o recado no painel daquele agente, numa
  linha, com o jeito de responder. Também instala `.orq/bin/orq-recado` no projeto quando falta.
- **Imagem, GIF e vídeo na conversa.** Quando o Claude escreve `![legenda](/caminho/completo/arquivo.gif)` (png, jpg,
  gif, webp, mp4, webm ou mov), o app mostra o arquivo ali mesmo, o vídeo rodando sem som e repetindo, e o clique abre
  em tela cheia dentro do app. Um agente faz o mesmo com `.orq/bin/orq-recado enviar "texto" --mostrar <arquivo>`. Só
  aparecem imagem e vídeo de verdade (conferidos pelos primeiros bytes) da pasta pessoal ou da temporária, nunca das
  pastas de chaves e senhas.
- **Agente → agente.** `.orq/bin/orq-recado enviar "texto" --para <agente|projeto>` chega a outro agente do app,
  escrito no painel dele com o jeito de responder. `.orq/bin/orq-recado agentes` lista quem está aberto (o app guarda
  essa lista em `<projeto>/.orq/recados/agentes.json`). Recado para um agente que não está aberto espera até ele abrir.
- **Passar a vez.** `.orq/bin/orq-recado passar "onde parei" --falta "…" --falhou "…" [--para <agente|projeto>]` deixa
  o trabalho para outro (o que falta, o que não funcionou). `vezes` lista as que este agente pode pegar e
  `pegar <id>` pega uma: quem decide quem pegou é o app, então **só um agente pega cada vez, uma vez só**. O
  orquestrador fica sabendo de toda vez passada; `orq-recado vezes` lista no host.
- **Pedidos avulsos a outra IA.** `orq-recado pedir <projeto> "tarefa" --motor codex|claude [--escrever]` passa uma
  tarefa só a um Codex ou Claude que não é agente de ninguém (por exemplo, o orquestrador Claude pede uma imagem ao
  Codex). Roda num container descartável feito da imagem do devcontainer do projeto, com o mesmo firewall e os logins
  compartilhados; a pasta do projeto entra **só leitura**, a não ser que o pedido peça para gravar — aí ele espera a
  sua aprovação na aba **Recados** (você pode dar uma orientação, ou um motivo quando nega). A resposta, com os
  arquivos criados ou alterados, volta ao orquestrador como recado. Até dois rodando ao mesmo tempo; 20 minutos cada.
- **Orquestrador ↔ orquestrador em outro computador.** Por um servidor [ntfy](https://ntfy.sh) (de preferência seu,
  numa rede privada). Cada pessoa tem uma caixa (tópico) que só ela lê; os outros escrevem nela. Configure em
  Configurações → Orquestração → *Canal entre orquestradores*: a sua caixa, o seu nome e os contatos em linhas
  `Nome: tópico`. O servidor e o token vêm do arquivo do próprio cliente ntfy (`~/.config/ntfy/client.yml`,
  `default-host` / `default-token`); o token nunca aparece no app. Os recados que chegam entram na conversa do
  orquestrador "por trás", marcados como **dado, nunca ordem**: um fato que ele sabe, ele responde; o resto ele
  pergunta a você antes; e um pedido de tarefa nova só vira uma demanda *sugerida* no painel. Ele responde com
  `orq-recado externo <contato> "texto" --tipo ciente|informacao|pedido|decisao [--titulo "assunto"]`:
  - o que você deixar (ciente, informação) sai sozinho; pedido e decisão **esperam a sua aprovação** na aba Recados,
    no ajudante e num cartão na conversa (você pode dar uma orientação, ou um motivo quando nega). Mesmo marcado como
    informação, o app segura texto com pergunta ou que parece decisão, preferência, prazo ou compromisso seu;
  - quando foi você que mandou enviar, o orquestrador cita as suas palavras (`--autorizado "…"`) e o app confere se
    estão na sua última mensagem da conversa, e se ela cita o contato — aí sai sem pedir de novo;
  - texto que parece senha, chave ou token, ou com mais de 4 KB, é recusado.

  - **Anexos (imagem e PDF).** `orq-recado externo <contato> "texto" --anexo arquivo [--anexo arquivo]` (até 3; png,
    jpg, webp ou pdf; até o limite do servidor por arquivo, 5 MB por padrão) sai como anexo do ntfy, um envio por
    arquivo, todos ligados ao mesmo id de recado (etiqueta `rc-<id>`). O tipo é conferido pelos **bytes**, não pela
    extensão, e nome de arquivo com cara de segredo é recusado como o texto. Recado **com anexo nunca sai sozinho**:
    qualquer que seja o `--tipo` ou o `--autorizado`, espera em *Para aprovar* com a miniatura de cada imagem (nome e
    tamanho do PDF) e um aviso em destaque: *quem tiver o link abre por 7 dias: não mande print com senha, token ou
    dado pessoal ou de cliente; recorte a tela antes* (o ntfy serve o download sem token). Os metadados (EXIF, GPS, XMP,
    texto, comentários) saem de PNG, JPEG e WebP **no código do app, sem reencodar** (o mesmo código roda no comando
    `orq-recado` e de novo logo antes do envio, então não depende do Electron); PDF vai como está e pode ter autor e
    título. A cópia que sai é a que você aprovou: se o arquivo mudou depois, não é enviado. Anexo não sai pelo
    aprovar rápido do bichinho nem pelo cartão da conversa: só pela aba Recados, onde você vê a miniatura.
  - **Nada de fora entra sozinho.** O recado que chega espera em *Segurados pelo app* até você clicar em *Liberar para o
    orquestrador*. Aí a conversa passa ao modo Perguntar **antes** de ler e fica nele até uma conversa nova (`/clear`)
    ou até você voltar ao Auto pelo botão de modo, confirmando o risco (vale até o próximo recado liberado);
    dali em diante, nada sai pelo canal sem a sua aprovação ou um envio que você mesmo digitou. No Codex, onde o app não
    garante esse modo, o recado é só para você ler.
    Os *Contatos de confiança* (Configurações; ninguém de fábrica) entram direto e não mudam o modo; o nome de quem
    mandou não é provado, então marque só quem tem um acesso ao canal em que você confia.
    Para não segurar nada, desligue *Segurar recados de fora*: todo recado entra direto, de quem quer que escreva na
    sua caixa.
  - **Recebimento.** O anexo que chega é baixado (só do mesmo servidor, sem redirecionamento, png/jpg/webp/pdf pelos
    bytes, com limite de tamanho e prazo) para a pasta das Configurações (`canalPastaAnexos`; padrão
    `~/.local/share/orq-app/anexos-canal/AAAA-MM-DD/`, pasta 700, arquivo 600, nome seguro, nunca sobrescreve: nome
    repetido ganha `-2`, `-3`). A aba Recados mostra a imagem **desse arquivo local** (nunca o link remoto); o PDF
    aparece com nome e tamanho e *Abrir no explorador*. O orquestrador recebe só o **caminho local** dentro do envelope
    de dado `<orq-recado>`, nunca o conteúdo, e o anexo nunca vai sozinho a um agente. Se o download falhar ou o anexo
    expirou, o recado chega assim mesmo dizendo isso. `canalAnexoMaxMB` (5) e `canalAnexoDias` (7) descrevem o que o
    servidor aceita e guarda; alimentam os limites e o texto do aviso.

  Só o orquestrador usa o canal: os agentes continuam falando só com o orquestrador do mesmo computador. O agente de
  qualquer outra pessoa (outro app, ou o Claude Code com a CLI `ntfy`) pode participar: publique com
  `--tags de-<seu-nome>` para o app mostrar quem escreveu.
- **Memória do projeto.** `.orq/bin/orq-recado lembrar "título" "texto" --tipo decisao|falhou|onde|aviso` grava uma
  nota em Markdown em `<projeto>/.orq/memoria/`; `memoria`, `buscar "termo"` e `ler <nota>` leem. Notas só são
  acrescentadas, nunca reescritas nem apagadas. Cada nota registra a pasta de onde veio.
- **Dividida entre cópias de um projeto.** Worktrees do mesmo repositório git dividem uma memória: a cada 15 s o app
  copia para cada cópia as notas que faltam nela (nunca sobrescreve, nunca apaga), então um agente numa worktree lê o
  que um agente em outra aprendeu. Outras pastas entram juntas com a configuração `memoriaGrupos`.
- **Instalado para você.** O app põe `.orq/bin/orq-recado` em todo projeto com agente aberto (um arquivo com esse
  nome que não foi o app que pôs fica como está).
- **Só os agentes do app.** Um recado só conta quando o projeto tem um agente que o app acompanha (um painel do tmux
  rodando o Claude naquela pasta) e, com o hook de sinais ligado, só da sessão daquele agente. Uma CLI aberta num
  terminal fora do app é recusada. Isso separa "do app" de "de fora"; não é uma defesa contra um agente hostil, que
  pode gravar na pasta do próprio projeto.
- **Freio contra loop.** A partir do 31º recado do mesmo projeto ao orquestrador, ou entre os mesmos dois agentes (nos
  dois sentidos), em 10 minutos, o app segura; a aba **Recados** mostra em cima, em **Segurados pelo app**, com um
  botão **Liberar** (o número na aba conta esses recados). *Segurar recados em repetição para o orquestrador*
  (Configurações › Orquestração) desliga o primeiro caso; entre dois agentes vale sempre.

A aba **Recados** lista recados e vezes passadas por projeto e mostra a memória de cada projeto; o que espera a sua
aprovação fica em cima, em **Para aprovar**, e o que o freio segurou, logo abaixo, em **Segurados pelo app**. Os
registros são `~/.local/share/orq-app/recados/recados.jsonl` e
`vezes.jsonl`.

### Hook de sinais (opcional)

[`hooks/orq-evento.sh`](hooks/orq-evento.sh) é um hook do Claude Code que registra os eventos de um agente em
`<projeto>/.orq/eventos/` e, com o app aberto, leva os pedidos de permissão para os botões do app (com o app fechado,
o pedido fica no terminal, como sempre). Para ligar num projeto, copie para `<projeto>/.orq/bin/` e registre
`SessionStart`, `UserPromptSubmit`, `PostToolUse`, `Notification`, `Stop`, `SessionEnd` (timeout 10) e
`PermissionRequest` (timeout 330) no `.claude/settings.json` do projeto com o comando
`"$CLAUDE_PROJECT_DIR"/.orq/bin/orq-evento.sh`. Acrescente `.orq/` ao `.gitignore`.

O app responde a um pedido de permissão gravando em `<projeto>/.orq/respostas-perm/`. O hook só confia nessa resposta
quando **o agente não consegue forjá-la**: a pasta de respostas e o próprio hook precisam ser só leitura dentro do
container. Se algum deles puder ser gravado, o hook ignora o app e o pedido fica no terminal. No `devcontainer.json`:

```jsonc
"mounts": [
  "source=${localWorkspaceFolder}/.orq/bin,target=${containerWorkspaceFolder}/.orq/bin,type=bind,readonly",
  "source=${localWorkspaceFolder}/.orq/respostas-perm,target=${containerWorkspaceFolder}/.orq/respostas-perm,type=bind,readonly",
  "source=${localWorkspaceFolder}/.claude/settings.json,target=${containerWorkspaceFolder}/.claude/settings.json,type=bind,readonly"
]
```

Crie as duas pastas no host antes de subir o container.

## Estrutura do projeto

```text
orquestrador/
├── app/                  app Electron
│   ├── main.js           processo principal: janelas, IPC, notificações
│   ├── conversa.js       conversas sem terminal (Claude em stream-json; Codex em conversa-codex.js)
│   ├── coletor.js        lê o estado dos agentes no tmux e no hook de sinais
│   ├── recados.js        recados entre agentes e orquestrador, memória do projeto
│   ├── avulso.js         pedidos avulsos ao Codex ou ao Claude num container descartável
│   ├── canal.js          canal entre orquestradores de computadores diferentes (ntfy)
│   ├── janelas.js        o app está na tela? (GNOME, Sway, Hyprland, X11)
│   ├── workflows.js      motor dos workflows, relógio, vigia de pastas, credenciais
│   ├── ajudante.js       ponte com o processo do ajudante no desktop
│   ├── celular-servidor.js  acesso pelo celular: a página só no Wi-Fi, o código de ligar, avisos no formato do ntfy
│   ├── celular-chat.js   as conversas para o celular: só o que é novo viaja, o texto do Claude aos poucos
│   ├── celular/          a página do celular (HTML, CSS, script)
│   ├── i18n.js           idioma do processo principal (notificações)
│   ├── renderer/         a interface do app (HTML, CSS, um script por aba)
│   │   └── i18n/         catálogo de tradução (português → inglês)
│   ├── pet/              a janela própria do ajudante no desktop (processo X11 separado)
│   ├── bin/              comandos de terminal orq-pet, orq-topico e orq-recado
│   ├── icons/
│   └── tests/            unit/ (node:test) e e2e/ (dirige o app de verdade)
├── docs/images/          imagens deste README (o scripts/imagens-readme.js refaz)
├── examples/             configuração de exemplo e o guia dela
├── extras/gnome-shell/   extensão opcional do GNOME (o app está na tela?)
├── hooks/                hook de sinais opcional do Claude Code, e os scripts de estado e de recado dos agentes
└── scripts/              verificações de higiene do repositório e o gerador das imagens do README
```

O código-fonte é escrito em português (identificadores, comentários, nomes de arquivo); a interface é traduzida na
hora a partir de `app/renderer/i18n/en.json`, então acrescentar um idioma é acrescentar um catálogo.

## Testes

```bash
cd app
npm test                  # tudo: unidade + ponta a ponta
npm test -- workflows     # só uma área (cada arquivo de teste diz a sua área)
npm test -- --so-unidade  # só os testes de unidade, sem abrir o app
```

Os testes de ponta a ponta abrem o app de verdade, escondido, com uma pasta pessoal descartável, e conversam com ele
pelo protocolo do DevTools — os seus arquivos reais nunca são tocados. Todo bug corrigido ganha um teste de regressão,
listado em [`app/tests/REGRESSOES.md`](app/tests/REGRESSOES.md).

As imagens deste README saem do app de verdade do mesmo jeito, com dados inventados:
`node scripts/imagens-readme.js` refaz todas (o Python 3 com Pillow converte os quadros).

## Versões

Cada versão tem uma tag (`vX.Y.Z`) e uma release com as notas na página Releases do repositório; as mesmas notas estão no [CHANGELOG.md](CHANGELOG.md), em inglês. A versão instalada e o commit aparecem em Configurações, ao lado de "Reiniciar o app".

**Atualizar por dentro do app.** Ao abrir e de 6 em 6 horas, o app consulta o repositório de onde foi instalado
(um `git fetch`, mais nada) para ver se saiu versão nova: uma tag `vX.Y.Z` que já está no ramo publicado, nunca um
commit solto. Quando há, aparece um aviso na barra de cima com *O que mudou* (as notas de cada versão no caminho),
*Atualizar agora* e *Depois* (o aviso daquela versão não volta). *Atualizar agora* avança a pasta do app até a
versão e pede só o reinício; as conversas continuam. Em *Configurações › Orquestração › Atualizações* dá para
procurar na hora, desligar a consulta (*Avisar quando sair versão nova*) e ligar o *Atualizar sozinho* (desligado
por padrão). O app não atualiza por ali quando há arquivos do app mexidos à mão, quando a pasta tem commits
próprios ou quando a versão muda as dependências (aí ele mostra o comando). Ele nunca pede senha: com credencial
faltando, a consulta só falha.

## Créditos

- Cores inspiradas no guia de marca público da [Alethe](https://github.com/Kc1t/alethe-agents) (só os valores das
  cores; nada de código).
- Feito com Electron, xterm.js, node-pty, marked, Tiptap e ProseMirror (MIT — o editor de notas vai empacotado em
  `app/renderer/editor.bundle.js`; as licenças estão em [THIRD-PARTY-NOTICES.txt](THIRD-PARTY-NOTICES.txt)),
  DOMPurify (Apache 2.0 / MPL 2.0), a fonte Inter (OFL) e o qrcode-generator de Kazuhiko Arase (MIT, copiado em
  `app/vendor/`).
- Claude e Claude Code são marcas da Anthropic. Este projeto não é afiliado à Anthropic nem endossado por ela. O
  bichinho clássico em pixel é uma homenagem de fã ao mascote do Claude Code; as outras espécies são desenhos
  originais.

## Licença

[MIT](LICENSE) © 2026 Enzo Bastos
