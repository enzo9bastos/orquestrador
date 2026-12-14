// Modo reunião na tela do app (reuniao-ligacao.js grava e monta a nota): o sinal de gravando na
// barra de cima, com Print, Marcar momento e Terminar; o andamento da nota; a paleta; e o que as
// Configurações › Voz e reuniões mostram sobre este computador.
(() => {
  const R = window.orq && window.orq.reuniao;
  if (!R) return;
  const $ = (id) => document.getElementById(id);
  const { esc } = window.orqUtil;
  const barra = $('reuniao-barra');
  let e = { gravando: false, processando: [] };
  let pronta = null; // { nota, pasta, assunto } da última nota pronta (fica à vista por um tempo)
  let confirmando = false;
  let tRelogio = null, tPronta = null;
  const relogio = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)); const h = Math.floor(s / 3600); const mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0'); const ss = String(s % 60).padStart(2, '0'); return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`; };
  const aviso = (t, tipo) => { if (window.orqConversa && window.orqConversa.aviso) window.orqConversa.aviso(t, tipo); };

  // Gravando uma reunião logo depois de terminar outra, a anterior continua sendo montada ao mesmo
  // tempo; a barra mostra as duas coisas (pedido de 30/11: "seria bom eu ter visual ali que ele tá
  // transcrevendo isso e que tá gravando também").
  const naFila = (lista) => lista.filter((x) => x.fase === 'na-fila').length;
  const textoFila = (n) => (n ? ` · <span>${n === 1 ? '1 na fila' : `${n} na fila`}</span>` : '');
  function processandoAoLado(lista) {
    const p = lista.find((x) => x.fase !== 'na-fila') || lista[0];
    // Pausada (reuniaoPausar): parada enquanto esta é gravada; continua depois (pedido de 14/12).
    const fase = e.notasPausadas && p.fase !== 'resumindo' ? `A anterior está pausada em ${p.pct || 0}% até você terminar` : p.fase === 'resumindo' ? 'Escrevendo o resumo da anterior…' : p.fase === 'na-fila' ? 'A anterior está na fila para virar nota' : `Transcrevendo a anterior ${p.pct || 0}%`;
    const mais = textoFila(naFila(lista) - (p.fase === 'na-fila' ? 1 : 0));
    return `<span class="rb-processando" title="A reunião anterior está virando nota ao mesmo tempo; a gravação desta não é afetada"><span class="rb-roda" aria-hidden="true"></span><span>${fase}</span>${mais}</span>`;
  }
  const hora = (x) => { const m = /(\d{2})h(\d{2})/.exec(String((x && x.pasta) || '').split('/').pop() || ''); return m ? `${m[1]}:${m[2]}` : ''; };
  // Os prints: esperando a escolha da tela (a janela do sistema pode ter ficado atrás de outra) ou
  // desligados sem querer, com o botão para escolher de novo (caso de 14/12).
  function telaDosPrints() {
    if (e.escolhendoTela) return '<span class="rb-tela" title="A janela do sistema para escolher a tela pode estar atrás de outra janela: aperte Alt+Tab ou a tecla Super">Escolha a tela dos prints na janela do sistema</span>';
    if (e.printsLigados === false && e.motivoPrints !== 'desligados nas Configurações') return '<button type="button" class="botao-texto" data-rb="trocar-tela" title="Os prints estão desligados nesta reunião">Escolher a tela</button>';
    return '';
  }
  function desenhar() {
    clearInterval(tRelogio);
    const lista = e.processando || [];
    const p = lista.find((x) => x.fase !== 'na-fila') || lista[0];
    if (e.gravando) {
      barra.hidden = false;
      barra.className = 'reuniao-barra gravando';
      barra.innerHTML = confirmando
        ? `<span class="rb-ponto"></span><span>Terminar a reunião?</span><button type="button" class="botao-texto" data-rb="continuar">Continuar gravando</button><button type="button" class="botao-texto rb-terminar" data-rb="terminar-sim">Terminar</button>`
        : `<span class="rb-ponto"></span><span class="rb-tempo" title="${esc(e.titulo || 'Reunião')}">Gravando <span id="rb-relogio">${relogio(Date.now() - e.inicio)}</span></span>
          <button type="button" class="botao-texto" data-rb="print" title="Print da tela agora"${e.printsLigados === false || e.escolhendoTela ? ' disabled' : ''}>📷 <span>${e.prints || 0}</span></button>
          <button type="button" class="botao-texto" data-rb="marcar" title="Marcar este momento como importante">★ <span>${e.marcas || 0}</span></button>
          <button type="button" class="botao-texto rb-terminar" data-rb="terminar">Terminar</button>${telaDosPrints()}${p ? processandoAoLado(e.processando) : ''}`;
      tRelogio = setInterval(() => { const r = $('rb-relogio'); if (r) r.textContent = relogio(Date.now() - e.inicio); }, 1000);
    } else if (p) {
      barra.hidden = false;
      barra.className = 'reuniao-barra montando';
      barra.innerHTML = `<span>${p.fase === 'resumindo' ? 'Escrevendo o resumo da reunião…' : p.fase === 'na-fila' ? 'Reunião na fila para virar nota…' : `Transcrevendo a reunião… ${p.pct || 0}%`}</span>${textoFila(naFila(lista) - (p.fase === 'na-fila' ? 1 : 0))}`;
    } else if ((e.aguardando || []).length) {
      // Gravação esperando para virar nota (pedido de 14/12: perguntar quando transcrever).
      const a = e.aguardando[0];
      const mais = e.aguardando.length > 1 ? ` · <span>${e.aguardando.length - 1} mais</span>` : '';
      barra.hidden = false;
      barra.className = 'reuniao-barra aguardando';
      barra.innerHTML = `<span>Reunião das ${esc(hora(a))} gravada${a.montar === 'livre' ? ': vira nota quando você estiver livre' : a.montar === 'depois' ? ': vira nota quando você pedir' : '. Quando monto a nota?'}</span>${mais}
        <button type="button" class="botao-texto" data-rb="montar-agora" data-pasta="${esc(a.pasta)}">Montar agora</button>${a.montar === 'perguntar' ? `<button type="button" class="botao-texto" data-rb="montar-livre" data-pasta="${esc(a.pasta)}">Quando eu estiver livre</button><button type="button" class="botao-texto" data-rb="montar-depois" data-pasta="${esc(a.pasta)}">Depois</button>` : ''}`;
    } else if (pronta) {
      barra.hidden = false;
      barra.className = 'reuniao-barra pronta';
      barra.innerHTML = `<span>Nota pronta:</span> <strong data-sem-traducao>${esc(pronta.assunto || 'Reunião')}</strong><button type="button" class="botao-texto" data-rb="nota">Abrir a nota</button><button type="button" class="botao-icone rb-fechar" data-rb="fechar" title="Fechar" aria-label="Fechar">✕</button>`;
    } else { barra.hidden = true; barra.innerHTML = ''; }
  }
  barra.addEventListener('click', async (ev) => {
    const a = ev.target.closest('[data-rb]')?.dataset.rb;
    if (!a) return;
    let r = null;
    if (a === 'print') r = await R.print();
    else if (a === 'marcar') r = await R.marcar('');
    else if (a === 'terminar') { confirmando = true; desenhar(); return; }
    else if (a === 'continuar') { confirmando = false; desenhar(); return; }
    else if (a === 'terminar-sim') { confirmando = false; r = await R.terminar(); }
    else if (a === 'nota' && pronta) r = await R.abrir(pronta.nota);
    else if (a === 'fechar') { pronta = null; desenhar(); return; }
    else if (a === 'trocar-tela') r = await R.trocarTela();
    else if (a.startsWith('montar-')) r = await R.montar(ev.target.closest('[data-pasta]').dataset.pasta, a.slice('montar-'.length));
    if (r && r.erro) aviso(`Reunião: ${r.erro}`, 'erro');
  });
  R.aoMudar((novo) => {
    e = novo || e;
    if (!e.gravando) confirmando = false;
    if (e.evento === 'pronta') {
      pronta = { nota: e.nota, pasta: e.pasta, assunto: e.assunto };
      clearTimeout(tPronta);
      tPronta = setTimeout(() => { pronta = null; desenhar(); }, 10 * 60 * 1000);
    }
    // "Começou uma reunião? Quer gravar?" e "A ligação acabou?" quem pergunta é o bichinho (ajudante.js).
    if (e.evento === 'comecou-sozinha') aviso(`Comecei a gravar a reunião n${e.nome || 'o computador'}, porque a ligação começou. Avise as pessoas que ela está sendo gravada.`);
    if (e.evento === 'falhou') aviso(`A nota da reunião não saiu: ${e.erro || ''}. O áudio continua na pasta.`, 'erro');
    if (e.evento === 'prints-off' && e.gravando) aviso(`Prints da reunião desligados: ${e.motivo || ''}. A gravação do áudio continua.`);
    desenhar();
  });
  R.estado().then((x) => { e = x || e; desenhar(); }).catch(() => {});

  // Paleta (Ctrl+K): começar, e durante a reunião, print, marcar e terminar.
  async function comecar() {
    const r = await R.comecar('');
    if (r && r.erro) aviso(`Não comecei a gravar a reunião: ${r.erro}`, 'erro');
    else aviso('Gravando a reunião. Avise as pessoas que ela está sendo gravada.');
  }
  const pedirTerminar = () => { if (!e.gravando) return; confirmando = true; desenhar(); }; // a confirmação aparece na barra
  window.orqPaleta?.registrar(() => (e.gravando
    ? [{ grupo: 'Reunião', titulo: 'Print da tela na reunião', faz: () => R.print() }, { grupo: 'Reunião', titulo: 'Marcar este momento da reunião', faz: () => R.marcar('') }, { grupo: 'Reunião', titulo: 'Terminar a reunião', faz: pedirTerminar }]
    : [{ grupo: 'Reunião', titulo: 'Gravar reunião', sub: 'grava você e os outros; no fim, a nota com transcrição e resumo', faz: comecar }]));

  // --- Configurações › Voz e reuniões: o que este computador tem --------------------------
  const NOMES = { small: 'Leve', 'large-v3-turbo': 'Robusto', 'large-v3': 'Melhor' };
  async function desenharVoz(deNovo) {
    const r = await R.voz(deNovo).catch(() => null);
    if (!r || r.erro) { $('config-voz-motor').textContent = `Não consegui olhar este computador${r && r.erro ? `: ${r.erro}` : '.'}`; return; }
    $('config-voz-motor').textContent = r.motor.ok ? `faster-whisper ${r.motor.versao} em ${r.motor.python}` : `${r.motor.motivo}. Instale o faster-whisper (pip install faster-whisper) e escreva aqui o caminho do Python.`;
    $('config-voz-motor').classList.toggle('erro', !r.motor.ok);
    const m = r.maquina;
    const rec = r.modelos.find((x) => x.recomendado);
    $('config-voz-maquina').textContent = `Este computador: ${m.nucleos} núcleos, ${m.memoriaGB} GB de memória${m.nvidia ? `, ${m.nvidia.nome}` : ', sem placa de vídeo NVIDIA'}. Os maiores erram menos, mas demoram mais.`;
    const sel = $('config-voz-modelo');
    for (const o of sel.options) {
      if (!o.value) { o.textContent = `Recomendado para este computador${rec ? ` (${NOMES[rec.id]})` : ''}`; continue; }
      const x = r.modelos.find((y) => y.id === o.value);
      if (x) o.textContent = `${NOMES[x.id]}: ${x.nota} · ${x.local ? 'já no computador' : `baixa ${x.tamanho}`}${x.recomendado ? ' · recomendado' : ''}`;
    }
    // O ditado: sem placa NVIDIA os modelos grandes escrevem frase por frase; o leve, enquanto a pessoa fala.
    const recDitado = (r.ditado && r.ditado.recomendado) || 'small';
    for (const o of $('config-ditado-modelo').options) {
      if (!o.value) { o.textContent = `Recomendado para este computador (${NOMES[recDitado]})`; continue; }
      const x = r.modelos.find((y) => y.id === o.value);
      if (x) o.textContent = `${NOMES[x.id]}${!x.local ? ' · ainda não está neste computador' : x.id === recDitado ? ' · recomendado' : m.nvidia ? '' : x.id === 'small' ? ' · texto enquanto você fala, erra mais' : ' · frase por frase'}`;
    }
    // A correção por trás (só com o leve): o que o computador recomenda, e os modelos que podem corrigir.
    const revisor = r.ditado && r.ditado.revisor;
    for (const o of $('config-ditado-revisor').options) {
      if (!o.value) { o.textContent = revisor ? `Recomendado para este computador (corrige com o ${NOMES[revisor]})` : 'Recomendado para este computador (não corrige)'; continue; }
      const x = r.modelos.find((y) => y.id === o.value);
      if (x) o.textContent = `${NOMES[x.id]}${x.local ? '' : ' · ainda não está neste computador'}`;
    }
    const res = $('config-voz-resumo-escolha');
    for (const o of res.options) if (!o.value) o.textContent = `Recomendado para este computador (${r.resumo.recomendado === 'local' ? 'modelo local' : 'Claude'})`;
    $('config-voz-resumo').textContent = `Recomendação: ${r.resumo.recomendado === 'local' ? 'modelo local' : 'Claude'}, porque ${r.resumo.motivo}.`;
  }
  // Nomes no Google Meet: em quais navegadores está pronto e quando a extensão falou por último.
  const quando = (ts) => new Date(ts).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
  // Três situações (relato de 27/11: a linha ficou verde só com o "Preparar", a extensão nunca foi
  // carregada no navegador, e a reunião saiu com "Outros"): verde só quando a extensão já falou com o
  // app; antes disso, âmbar, dizendo qual passo falta.
  function situacaoMeet(r) {
    if (!r || r.erro) return 'erro';
    if (!r.navegadores.length || !r.navegadores.some((n) => n.pronto)) return 'preparar';
    return r.contato ? 'pronto' : 'carregar';
  }
  function textoMeet(r) {
    if (!r || r.erro) return `Não consegui olhar o navegador${r && r.erro ? `: ${r.erro}` : '.'}`;
    if (!r.navegadores.length) return 'Nenhum navegador do tipo Chrome (Brave, Chrome, Chromium, Edge, Vivaldi) neste computador.';
    const partes = [];
    const s = situacaoMeet(r);
    if (s === 'preparar') partes.push('Ainda não ligado: aperte “Ligar no navegador”.');
    else if (s === 'carregar') partes.push('Falta carregar a extensão no navegador: aperte “Ligar no navegador” e siga o passo que aparece. Até lá, a nota sai com “Outros”.');
    else partes.push(`Funcionando: a extensão falou com o app pela última vez em ${quando(r.contato)}.`);
    if (r.alheios && r.alheios.length) partes.push(`Em ${r.alheios.join(', ')} já havia um arquivo com o mesmo nome que não é do app: não mexi.`);
    return partes.join(' ');
  }
  function pintarMeet(r) {
    const el = $('config-meet-estado');
    el.textContent = textoMeet(r);
    const s = situacaoMeet(r);
    el.dataset.situacao = s === 'erro' ? 'erro' : s === 'pronto' ? 'pronto' : 'falta';
  }
  async function desenharMeet() {
    if (!R.meet) return;
    pintarMeet(await R.meet().catch(() => null));
  }
  // "Ligar no navegador" (pedido de 27/11: "faça o app fazer isso sozinho, mesmo que precise da ajuda
  // da pessoa"): o app prepara, abre a página de extensões e copia o caminho; a pessoa só escolhe a
  // pasta. O guia acompanha ao vivo (modo do desenvolvedor e o "oi" da extensão) e some quando liga.
  let vigia = null;
  const marca = (ok) => `<span class="guia-marca" data-ok="${ok ? 1 : 0}">${ok ? '✓' : '○'}</span>`;
  function guia(r, ligado) {
    const g = $('config-meet-guia');
    const nav = ligado.navegador || 'navegador';
    const n = (r.navegadores || []).find((x) => x.navegador === ligado.navegador) || {};
    const funcionando = situacaoMeet(r) === 'pronto';
    const dev = n.desenvolvedor === true;
    g.hidden = false;
    g.innerHTML = `<ol>
      <li>${marca(true)} <span>${ligado.aberto ? `Abri a página de extensões no ${esc(nav)}` : `Abra a página de extensões: ${esc(ligado.pagina || 'brave://extensions')}`}</span></li>
      <li>${marca(dev)} <span>${dev ? '“Modo do desenvolvedor” ligado' : 'Ligue o “Modo do desenvolvedor” (no canto de cima da página de extensões)'}</span></li>
      <li>${marca(funcionando)} <span>${funcionando ? 'A extensão está funcionando' : 'Clique em “Carregar sem compactação”. Na janela que abrir, aperte Ctrl+L, cole com Ctrl+V (o caminho já está copiado) e aperte Enter'}</span></li>
    </ol>${funcionando ? '' : `<p class="nota"><span>Esperando a extensão dar sinal… Caminho copiado:</span> <code data-sem-traducao>${esc(ligado.copiado || '')}</code></p>`}`;
    return funcionando;
  }
  function pararVigia() { if (vigia) { clearInterval(vigia); vigia = null; } }
  $('config-meet-ligar')?.addEventListener('click', async () => {
    const b = $('config-meet-ligar');
    b.disabled = true;
    pararVigia();
    const desde = Date.now() - 2000;
    const r = await R.meetLigar().catch((er) => ({ erro: er.message }));
    b.disabled = false;
    if (r && r.resultado) r.alheios = r.resultado.filter((x) => x.resultado === 'alheio').map((x) => x.navegador);
    pintarMeet(r);
    if (!r || r.erro) return;
    const ligado = { navegador: r.navegador, pagina: r.pagina, aberto: r.aberto, copiado: r.copiado, desde };
    if (guia(r, ligado)) return;
    // Olha a cada 2 s por até 10 min (ou até fechar as Configurações).
    const fim = Date.now() + 10 * 60 * 1000;
    vigia = setInterval(async () => {
      if ($('config').hidden || Date.now() > fim) { pararVigia(); return; }
      const e = await R.meet().catch(() => null);
      if (!e || e.erro) return;
      pintarMeet(e);
      if (guia(e, ligado)) pararVigia();
    }, window.orq.teste ? 300 : 2000);
  });
  $('config-meet-pasta')?.addEventListener('click', () => R.meetPasta().catch(() => {}));
  // Olha o computador sempre que a seção aparece: pelo clique, pelas setas, ou porque as
  // Configurações abriram direto nela (elas lembram a última seção). Antes, só o clique na seção
  // olhava, e quem abria direto nela via "Olhando…" e "Procurando…" para sempre (relato de 27/11).
  let vozVisivel = false;
  function aoMudarVisibilidade() {
    const sec = $('config-sec-voz');
    const agora = !!sec && !sec.hidden && !$('config').hidden;
    if (agora && !vozVisivel) { desenharVoz(false); desenharMeet(); }
    vozVisivel = agora;
  }
  const obs = new MutationObserver(aoMudarVisibilidade);
  for (const el of [$('config'), $('config-sec-voz')]) if (el) obs.observe(el, { attributes: true, attributeFilter: ['hidden'] });
  aoMudarVisibilidade();
  // comecar e pedirTerminar: o menu do bichinho de dentro do app (pet-tela.js) faz o mesmo que a paleta.
  window.orqReuniao = { estado: () => e, desenharVoz, comecar, pedirTerminar, ...(window.orq.teste ? { desenharCom: (x) => { e = x; desenhar(); } } : {}) };
})();
