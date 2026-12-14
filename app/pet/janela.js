// Tela da janelinha do ajudante: desenha o bichinho, o balão, o menu e a
// conversa. Quem anda pela tela é o processo (pet/main.js); aqui só se pede.
(() => {
  const $ = (id) => document.getElementById(id);
  const A = window.ajudante;
  const pet = $('pet');
  const vira = pet.querySelector('.pet-vira');
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const sorteia = (l) => l[Math.floor(Math.random() * l.length)];
  let imagem = null; // caminho do recorte que vai junto da próxima pergunta
  let tBolha = null;
  let alvoPendencia = null; // conversa a abrir no "Ver no app"

  const classe = (c, sim = true) => pet.classList.toggle(c, sim);
  // Floreios de cada espécie (janela.css) e quanto duram, em ms. Os de saída
  // ficam até a próxima chegada (o bichinho já sumiu quando acabam).
  const FLOREIOS = { oi: 1000, espreguica: 1500, levanta: 950, looping: 1050, quica: 750, brota: 1000, pirueta: 1050, rolinho: 1300 };
  const PERSISTENTES = ['desvanece', 'dissolve', 'afunda'];
  // Anexos do recado que espera aprovação: miniatura pequena de cada imagem (clique amplia dentro
  // do balão), nome e tamanho do PDF e o aviso do link. Imagem que não deu para montar: manda abrir
  // a aba Recados e não oferece Aprovar (nunca aprova às cegas). O #pg-corpo não é traduzido
  // sozinho, então cada texto passa por tr().
  const tr = (x) => (window.orqI18n ? window.orqI18n.t(x) : x);
  const tam = (b) => (b < 1024 ? `${b} B` : b < 1048576 ? `${Math.round(b / 102.4) / 10} KB` : `${Math.round(b / 104857.6) / 10} MB`);
  function blocoAnexos(it) {
    if (!it.anexos || !it.anexos.length) return { html: '', semMiniatura: false };
    const semMiniatura = it.anexos.some((x) => x.imagem && !x.dataUrl);
    const d = (it.avisoAnexo || {}).dias || 7;
    const mb = (it.avisoAnexo || {}).mb || 5;
    const itens = it.anexos.map((x) => (x.imagem && x.dataUrl
      ? `<figure class="aj-rc-anexo"><img class="aj-rc-mini" src="${esc(x.dataUrl)}" alt="" data-ampliar title="${esc(tr('Clique para ampliar'))}"><figcaption>${esc(x.nome)} · ${esc(tam(x.bytes))}</figcaption></figure>`
      : x.imagem ? `<p class="aj-motivo">${esc(x.nome)} — ${esc(tr('não deu para mostrar a imagem'))}</p>`
      : `<p class="aj-motivo">📄 ${esc(x.nome)} · ${esc(tam(x.bytes))}</p>`)).join('');
    const aviso = d === 1 ? 'Quem tiver o link abre por 1 dia: não mande print com senha, token ou dado pessoal ou de cliente; recorte a tela antes.' : `Quem tiver o link abre por ${d} dias: não mande print com senha, token ou dado pessoal ou de cliente; recorte a tela antes.`;
    return { semMiniatura, html: `<div class="aj-rc-anexos">${itens}</div><p class="aj-rc-aviso"><strong>${esc(tr(aviso))}</strong> ${esc(tr(`Cada arquivo pode ter até ${mb} MB. Das imagens, o app tira os metadados (EXIF, GPS, texto); o PDF vai como está.`))}</p>`
      + (semMiniatura ? `<p class="aj-erro">${esc(tr('Abra na aba Recados para ver a imagem antes de aprovar.'))}</p>` : '') };
  }
  // Balão fixo (ms = 0: um aviso esperando você) e falas passageiras: a fala
  // passageira aparece por cima e, quando some, o aviso fixo volta.
  let fixo = null;
  // Mensagem esperando o clique (pedido de 2026-12-07): ele chega, fica pulando com o aviso e só
  // abre quando a pessoa clica nele. Sozinho, nunca abre nada nem pega o teclado. O aviso fica por
  // baixo do balão fixo e das falas: quando eles somem, ele volta. Com uma pergunta aberta, a
  // seguinte espera calada até essa fechar.
  let espera = null; // { texto, abrir }
  const avisando = () => !!espera && !pg;
  function mostrarBolha(texto, acoes, dica = '') {
    $('bolha').classList.toggle('aviso', !!dica);
    $('bolha-dica').textContent = dica;
    $('bolha-dica').hidden = !dica;
    $('bolha-texto').textContent = texto;
    $('bolha-acoes').innerHTML = acoes.map((a, i) => `<button type="button" class="${i ? 'botao-texto' : 'botao primario'}" data-acao="${a[0]}"${a[2] ? ` title="${esc(a[2])}"` : ''}>${esc(a[1])}</button>`).join('');
    $('bolha').hidden = false;
  }
  function falar(texto, ms = 2200, acoes = []) {
    clearTimeout(tBolha);
    if (!ms) fixo = { texto, acoes };
    mostrarBolha(texto, acoes);
    if (ms) tBolha = setTimeout(repor, ms);
  }
  // O que fica no balão quando ninguém está falando: o balão fixo, o aviso da mensagem ou nada.
  function repor() {
    clearTimeout(tBolha);
    classe('avisando', avisando());
    if (fixo) mostrarBolha(fixo.texto, fixo.acoes);
    else if (avisando()) mostrarBolha(espera.texto, [], 'Clique em mim para abrir');
    else $('bolha').hidden = true;
  }
  const calar = () => { fixo = null; repor(); };
  function avisar(texto, abrir) { espera = { texto, abrir }; repor(); }
  // O clique da pessoa no bichinho: só aqui a mensagem abre.
  let abriuEm = -Infinity;
  const acabouDeAbrir = () => performance.now() - abriuEm < 500;
  function abrirEspera() {
    const { abrir } = espera;
    espera = null;
    abriuEm = performance.now();
    abrir();
  }
  // Acabou com a mensagem aberta: se outra espera, avisa dela; senão, vai embora.
  function encerrarAviso() {
    if (espera) { repor(); return; }
    A.enviar({ t: 'avisoFechado' }); A.enviar({ t: 'irEmbora' });
  }

  // Texto da resposta: parágrafos, **negrito** e `código` (o resto, texto puro).
  function formatar(t) {
    return String(t || '').trim().split(/\n{2,}/).map((p) => `<p>${esc(p)
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\n/g, '<br>')}</p>`).join('');
  }

  // --- conversa -------------------------------------------------------------
  function abrirConversa() {
    calar();
    menu(false);
    $('conversa').hidden = false;
    A.enviar({ t: 'abrirConversa' });
    setTimeout(() => $('texto').focus(), 50);
  }
  function fecharConversa() {
    $('conversa').hidden = true;
    A.enviar({ t: 'fecharConversa' });
  }
  function capturar() {
    falar('Recorte o pedaço da tela…', 0);
    A.enviar({ t: 'capturar' });
  }
  $('fechar').addEventListener('click', fecharConversa);
  $('capturar').addEventListener('click', capturar);
  $('abrir-app').addEventListener('click', () => A.enviar({ t: 'abrirApp', conversa: 'ajudante' }));
  $('tirar-anexo').addEventListener('click', () => { imagem = null; $('anexo').hidden = true; });
  $('form').addEventListener('submit', (ev) => {
    ev.preventDefault();
    const texto = $('texto').value.trim();
    if (!texto && !imagem) return;
    $('resposta').innerHTML = `<p class="pergunta">${esc(texto || '(só a imagem)')}</p><p class="nota pensando-pontos">Pensando</p>`;
    A.enviar({ t: 'perguntar', texto, imagem });
    $('texto').value = '';
    imagem = null; $('anexo').hidden = true;
    classe('pensando'); pet.querySelector('.pet-nuvem').hidden = false;
  });
  $('texto').addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); $('form').requestSubmit(); }
  });
  document.addEventListener('keydown', (ev) => {
    if (ev.key !== 'Escape') return;
    if (!$('menu').hidden) menu(false);
    else if (!$('reuniao').hidden) fecharReuniao();
    else if (!$('conversa').hidden) fecharConversa();
  });

  // --- bichinho: clique, dois cliques, arrastar, botão direito -------------
  let apertou = null;
  pet.addEventListener('pointerdown', (ev) => {
    if (ev.button !== 0) return;
    apertou = { x: ev.screenX, y: ev.screenY, ux: ev.screenX, uy: ev.screenY, t: Date.now(), moveu: false, rastro: [{ x: ev.screenX, y: ev.screenY, t: performance.now() }] };
    pet.setPointerCapture(ev.pointerId);
  });
  pet.addEventListener('pointermove', (ev) => {
    if (!apertou) return;
    const dx = ev.screenX - apertou.ux, dy = ev.screenY - apertou.uy;
    if (!apertou.moveu && Math.hypot(ev.screenX - apertou.x, ev.screenY - apertou.y) < 5) return;
    if (!apertou.moveu) { apertou.moveu = true; classe('arrastado'); falar(sorteia(['Uiii!', 'Para onde vamos?', 'Ei!']), 1200); }
    apertou.ux = ev.screenX; apertou.uy = ev.screenY;
    // O rastro dos últimos 120 ms dá a velocidade do arremesso ao soltar.
    const agora = performance.now();
    apertou.rastro.push({ x: ev.screenX, y: ev.screenY, t: agora });
    while (apertou.rastro.length > 2 && agora - apertou.rastro[0].t > 120) apertou.rastro.shift();
    A.enviar({ t: 'arrastar', dx, dy });
  });
  pet.addEventListener('pointerup', () => {
    if (!apertou) return;
    const foi = apertou;
    apertou = null;
    classe('arrastado', false);
    if (foi.moveu) {
      // Velocidade do gesto (px/s): parou antes de soltar, sai sem impulso e só cai.
      const r = foi.rastro, a = r[0], b = r[r.length - 1];
      const dt = (b.t - a.t) / 1000;
      const parou = performance.now() - b.t > 120;
      const vx = dt > 0.008 && !parou ? (b.x - a.x) / dt : 0;
      const vy = dt > 0.008 && !parou ? (b.y - a.y) / dt : 0;
      classe('voando'); A.enviar({ t: 'soltar', vx, vy });
      return;
    }
    if (avisando()) { abrirEspera(); return; }
    if (acabouDeAbrir()) return; // o segundo clique de um clique duplo
    // Clique: pula e fala.
    classe('feliz'); setTimeout(() => classe('feliz', false), 900);
    if (rn.gravando && $('reuniao').hidden && $('conversa').hidden) { abrirReuniao('gravando'); return; }
    if ($('conversa').hidden) falar(sorteia(['Oi! Dois cliques para conversar.', 'Tô aqui!', 'Precisa de mim?', 'Hehe']), 1600);
  });
  // Dois cliques num bichinho com mensagem: o primeiro abre a mensagem, o segundo não faz nada.
  pet.addEventListener('dblclick', () => { if (!pg && !acabouDeAbrir()) abrirConversa(); });
  // Perto da borda, a janelinha cresce e o cartão pode nascer debaixo do mouse: o segundo clique
  // não pode cair numa resposta.
  for (const id of ['pergunta', 'bolha', 'conversa']) $(id).addEventListener('click', (ev) => { if (acabouDeAbrir()) { ev.stopImmediatePropagation(); ev.preventDefault(); } }, true);
  // O menu tem mais itens do que cabem acima do bichinho: aberto, a janelinha cresce para cima
  // (main.js recebe a altura de que ele precisa) e ele para de andar; fechado, ela volta.
  let passeando = false; // ele está passeando sozinho pela tela (main.js avisa)
  function menu(aberto) {
    const m = $('menu');
    if (m.hidden === !aberto) return;
    if (aberto) $('menu-passeio').textContent = passeando ? tr('Ficar parado') : tr('Passear pela tela');
    m.hidden = !aberto;
    A.enviar(aberto ? { t: 'menu', aberto: true, altura: Math.ceil(m.offsetHeight + (parseFloat(getComputedStyle(m).bottom) || 0) + 8) } : { t: 'menu', aberto: false });
  }
  pet.addEventListener('contextmenu', (ev) => { ev.preventDefault(); menu($('menu').hidden); });
  $('menu').addEventListener('click', (ev) => {
    const m = ev.target.closest('[data-m]')?.dataset.m;
    if (!m) return;
    menu(false);
    if (m === 'conversar') abrirConversa();
    else if (m === 'capturar') { abrirConversa(); capturar(); }
    else if (m === 'reuniao') abrirReuniao();
    else if (m === 'passear') A.enviar({ t: passeando ? 'ficar' : 'passear' });
    else if (m === 'voltar') A.enviar({ t: 'voltar' });
  });
  $('bolha').addEventListener('click', (ev) => {
    const a = ev.target.closest('[data-acao]')?.dataset.acao;
    if (!a) return;
    calar(); classe('chamando', false);
    // Balão de outro assunto (a reunião) com uma mensagem ainda esperando: ele não vai embora.
    if (!espera) A.enviar({ t: 'avisoFechado' });
    if (a === 'ver') { A.enviar({ t: 'abrirApp', conversa: alvoPendencia }); if (!espera) A.enviar({ t: 'irEmbora' }); }
    else if (a === 'depois') { if (!espera) A.enviar({ t: 'irEmbora' }); }
    else if (a === 'abrir') A.enviar({ t: 'abrirApp', conversa: 'ajudante' });
    else if (a === 'nota' && rnUltima) pedirReuniao('abrir', { caminho: rnUltima.nota });
    else if (a === 'rn-gravar') { pedirReuniao('comecar', { titulo: '' }); falar(tr('Gravando. Avise as pessoas da reunião que ela está sendo gravada.'), 4000); }
    else if (a === 'rn-terminar') { pedirReuniao('terminar'); }
    else if (a === 'rn-painel') abrirReuniao('gravando');
    else if (a.startsWith('rn-montar-') && rnPergunta) responderMontar(a.slice('rn-montar-'.length));
  });
  let tCarinho = null;
  pet.addEventListener('pointerenter', () => { tCarinho = setTimeout(() => { classe('feliz'); const c = pet.querySelector('.pet-coracao'); c.hidden = false; c.classList.remove('sobe'); void c.offsetWidth; c.classList.add('sobe'); }, 600); });
  pet.addEventListener('pointerleave', () => { clearTimeout(tCarinho); classe('feliz', false); });

  // --- pergunta trazida do app: responder aqui mesmo -------------------------
  let pg = null; // { id, item, i, respostas, marcadas }
  function abrirPergunta(id, item) {
    menu(false); $('conversa').hidden = true; $('reuniao').hidden = true;
    pg = { id, item, i: 0, respostas: {}, marcadas: new Set() };
    calar();
    $('pergunta').hidden = false;
    A.enviar({ t: 'abrirConversa' });
    desenharPergunta();
  }
  function fecharPergunta() { pg = null; $('pergunta').hidden = true; A.enviar({ t: 'fecharConversa' }); }
  function desenharPergunta(erro) {
    if (!pg) return;
    const it = pg.item;
    $('pg-quem').textContent = it.quem || 'Pergunta';
    if (it.tipo === 'pergunta' && it.perguntas.some((x) => x && x.isSecret)) {
      // Resposta secreta nunca é digitada aqui (o app já não manda; isto é a
      // segunda trava): só o aviso e o botão para abrir o app.
      $('pg-passo').textContent = '';
      // O #pg-corpo é área de conteúdo (o tradutor não mexe): o aviso, que é
      // texto do app, já vai traduzido.
      const aviso = 'Pergunta com resposta secreta: responda no app.';
      $('pg-corpo').innerHTML = `<p class="pergunta">${esc(window.orqI18n ? window.orqI18n.t(aviso) : aviso)}</p>`;
      $('pg-acoes').innerHTML = '<button type="button" class="botao primario" data-pg="app">Abrir no app</button>';
    } else if (it.tipo === 'pergunta') {
      const q = it.perguntas[pg.i];
      // Pergunta já respondida (a pessoa voltou com "‹ Voltar", ou avançou de novo depois de
      // mudar uma de antes): a resposta dela aparece marcada, ou no campo, se foi escrita.
      const rotulos = (q.options || []).map((o) => o.label);
      const anterior = pg.respostas[chaveDa(q)];
      let escolhida = null, escrita = '';
      if (typeof anterior === 'string' && !pg.marcadas.size) {
        if (q.multiSelect) {
          const partes = anterior.split(', ');
          if (partes.every((x) => rotulos.includes(x))) pg.marcadas = new Set(partes); else escrita = anterior;
        } else if (rotulos.includes(anterior)) escolhida = anterior; else escrita = anterior;
      }
      $('pg-passo').textContent = [it.perguntas.length > 1 ? `pergunta ${pg.i + 1} de ${it.perguntas.length}` : '', q.multiSelect ? 'pode marcar mais de uma' : ''].filter(Boolean).join(' · ');
      $('pg-corpo').innerHTML = `${q.header ? `<p class="aj-cabeca">${esc(q.header)}</p>` : ''}<p class="pergunta">${esc(q.question)}</p>
        <div class="aj-opcoes">${(q.options || []).map((o) => { const m = pg.marcadas.has(o.label) || escolhida === o.label; return `<button type="button" class="aj-opcao${m ? ' marcada' : ''}" data-op="${esc(o.label)}"${q.multiSelect ? '' : ` aria-pressed="${m}"`}><strong>${esc(o.label)}</strong>${o.description ? `<small>${esc(o.description)}</small>` : ''}</button>`; }).join('')}</div>
        <textarea id="pg-outra" rows="2" placeholder="Outra resposta… (Enter envia)">${esc(escrita)}</textarea>${erro ? `<p class="aj-erro">${esc(erro)}</p>` : ''}`;
      // "‹ Voltar" a partir da 2ª pergunta: nada é enviado antes da última.
      $('pg-acoes').innerHTML = `${pg.i > 0 ? '<button type="button" class="botao-texto aj-voltar" data-pg="voltar">‹ Voltar</button>' : ''}<button type="button" class="botao-texto" data-pg="app">Abrir no app</button>${q.multiSelect ? '<button type="button" class="botao primario" data-pg="confirmar">Confirmar</button>' : ''}`;
    } else if (it.tipo === 'aprovacao') {
      // Algo que só sai (ou só roda) com o seu sim: decide aqui mesmo.
      $('pg-passo').textContent = 'espera você aprovar';
      const anexos = blocoAnexos(it);
      // Recado para fora (pedido de 30/11): o que vai sair fica num campo que dá para editar;
      // "Enviar" manda o que estiver ali. O motivo só serve para o "Não enviar".
      if (it.canal) {
        // Como na conversa (30/11): o texto para ler; "Editar" libera o campo; "Não enviar" abre o
        // porquê e vira "Não enviar, sem motivo" (com motivo, "Não enviar"); "Cancelar" fecha.
        const texto = pg.textoEditado != null ? pg.textoEditado : it.texto;
        const nota = pg.nota || '';
        $('pg-corpo').innerHTML = `<p class="pergunta">Recado para ${esc(it.quem)}${it.titulo ? ` — ${esc(it.titulo)}` : ''}</p>
          ${pg.editando ? `<textarea id="pg-texto" class="aj-recado-editavel" rows="5">${esc(texto)}</textarea>` : `<pre class="aj-comando aj-recado">${esc(it.texto)}</pre>`}${it.motivo ? `<p class="aj-motivo">${esc(it.motivo)}</p>` : ''}${anexos.html}
          ${pg.negando ? `<textarea id="pg-nota" rows="2" placeholder="Por que não enviar? (opcional)">${esc(nota)}</textarea>` : ''}${erro ? `<p class="aj-erro">${esc(erro)}</p>` : ''}`;
        $('pg-acoes').innerHTML = pg.negando
          ? `<button type="button" class="botao-texto" data-pg="cancelar-nao">Cancelar</button><button type="button" class="botao perigo" data-pg="negar">${nota.trim() ? 'Não enviar' : 'Não enviar, sem motivo'}</button>`
          : `<button type="button" class="botao-texto" data-pg="app">Abrir no app</button><button type="button" class="botao-texto" data-pg="editar">${pg.editando ? 'Desfazer edição' : 'Editar'}</button><button type="button" class="botao-texto" data-pg="nao">Não enviar</button>${anexos.semMiniatura ? '' : '<button type="button" class="botao primario" data-pg="permitir">Enviar</button>'}`;
        const n = $('pg-nota');
        if (n) n.addEventListener('input', () => { pg.nota = n.value; const b = document.querySelector('#pg-acoes [data-pg="negar"]'); if (b) b.textContent = n.value.trim() ? 'Não enviar' : 'Não enviar, sem motivo'; });
        const t = $('pg-texto');
        if (t) t.addEventListener('input', () => { pg.textoEditado = t.value; });
      } else {
        $('pg-corpo').innerHTML = `<p class="pergunta">Pedido ao ${esc(it.quem)}</p>${it.titulo ? `<p><strong>${esc(it.titulo)}</strong></p>` : ''}<pre class="aj-comando aj-recado">${esc(it.texto)}</pre>${it.motivo ? `<p class="aj-motivo">${esc(it.motivo)}</p>` : ''}${anexos.html}
          <textarea id="pg-nota" rows="2" placeholder="Orientação ou motivo (opcional)"></textarea>${erro ? `<p class="aj-erro">${esc(erro)}</p>` : ''}`;
        $('pg-acoes').innerHTML = '<button type="button" class="botao-texto" data-pg="app">Abrir no app</button><button type="button" class="botao-texto" data-pg="negar">Negar</button>' + (anexos.semMiniatura ? '' : '<button type="button" class="botao primario" data-pg="permitir">Aprovar</button>');
      }
    } else if (it.tipo === 'acao') {
      // O orquestrador pediu para rodar algo: mostra os comandos para copiar.
      $('pg-passo').textContent = 'pede uma ação sua';
      $('pg-corpo').innerHTML = `<p class="pergunta">Pediu para você rodar no seu computador:</p>${it.resumo ? `<p>${esc(it.resumo)}</p>` : ''}${it.comandos.map((c, i) => `<pre class="aj-comando">${esc(c)}</pre><button type="button" class="botao-texto" data-copiar="${i}">Copiar</button>`).join('')}`;
      $('pg-acoes').innerHTML = '<button type="button" class="botao-texto" data-pg="app">Abrir no app</button><button type="button" class="botao primario" data-pg="feito">Feito</button>';
    } else {
      $('pg-passo').textContent = 'pede permissão';
      $('pg-corpo').innerHTML = `<p class="pergunta">Quer usar ${esc(it.ferramenta || 'uma ferramenta')}</p>${it.descricao ? `<p>${esc(it.descricao)}</p>` : ''}${it.comando ? `<pre class="aj-comando">${esc(it.comando)}</pre>` : ''}${erro ? `<p class="aj-erro">${esc(erro)}</p>` : ''}`;
      $('pg-acoes').innerHTML = '<button type="button" class="botao-texto" data-pg="app">Abrir no app</button><button type="button" class="botao-texto" data-pg="negar">Negar</button><button type="button" class="botao primario" data-pg="permitir">Permitir</button>';
    }
  }
  // A chave da resposta: pelo id quando há (duas perguntas iguais não colidem).
  const chaveDa = (q) => (q.id != null ? q.id : q.question);
  // Uma resposta por pergunta; na última, manda tudo.
  function proxima(resposta) {
    const q = pg.item.perguntas[pg.i];
    pg.respostas[chaveDa(q)] = resposta;
    pg.marcadas = new Set();
    if (pg.i + 1 < pg.item.perguntas.length) { pg.i++; desenharPergunta(); return; }
    enviarResposta({ respostas: pg.respostas });
  }
  function enviarResposta(r) {
    $('pg-acoes').innerHTML = '<span class="nota pensando-pontos">Enviando</span>';
    pg.enviando = true;
    A.enviar({ t: 'responder', id: pg.id, ...r });
  }
  $('pergunta').addEventListener('click', (ev) => {
    if (!pg) return;
    if (ev.target.closest('#pg-fechar')) { fecharPergunta(); encerrarAviso(); return; }
    const op = ev.target.closest('[data-op]');
    if (op) {
      const q = pg.item.perguntas[pg.i];
      if (!q.multiSelect) { proxima(op.dataset.op); return; }
      if (pg.marcadas.has(op.dataset.op)) pg.marcadas.delete(op.dataset.op); else pg.marcadas.add(op.dataset.op);
      op.classList.toggle('marcada');
      return;
    }
    const ampliar = ev.target.closest('[data-ampliar]');
    if (ampliar) { ampliar.closest('.aj-rc-anexo').classList.toggle('grande'); return; }
    const cp = ev.target.closest('[data-copiar]');
    if (cp) { A.enviar({ t: 'copiar', texto: pg.item.comandos[Number(cp.dataset.copiar)] }); cp.textContent = 'Copiado'; setTimeout(() => { cp.textContent = 'Copiar'; }, 1500); return; }
    const a = ev.target.closest('[data-pg]')?.dataset.pg;
    if (a === 'feito') { enviarResposta({ feito: true }); return; }
    // Volta uma pergunta: as respostas já dadas ficam guardadas e aparecem marcadas.
    if (a === 'voltar') { if (pg.i > 0 && !pg.enviando) { pg.i--; pg.marcadas = new Set(); desenharPergunta(); } return; }
    if (a === 'app') A.enviar({ t: 'abrirApp', conversa: alvoPendencia });
    else if (a === 'editar') { pg.editando = !pg.editando; if (!pg.editando) pg.textoEditado = null; desenharPergunta(); if ($('pg-texto')) $('pg-texto').focus(); }
    else if (a === 'nao') { pg.negando = true; desenharPergunta(); if ($('pg-nota')) $('pg-nota').focus(); }
    else if (a === 'cancelar-nao') { pg.negando = false; desenharPergunta(); }
    else if (a === 'permitir' || a === 'negar') enviarResposta({ permitir: a === 'permitir', ...($('pg-nota') ? { nota: $('pg-nota').value.trim() } : {}), ...(a === 'permitir' && pg.editando && $('pg-texto') ? { texto: $('pg-texto').value } : {}) });
    else if (a === 'confirmar') {
      const outra = $('pg-outra')?.value.trim();
      const r = outra || [...pg.marcadas].join(', ');
      if (!r) { desenharPergunta('Marque uma opção ou escreva a resposta.'); return; }
      proxima(r);
    }
  });
  $('pergunta').addEventListener('keydown', (ev) => {
    if (ev.target.id === 'pg-outra' && ev.key === 'Enter' && !ev.shiftKey && ev.target.value.trim()) { ev.preventDefault(); proxima(ev.target.value.trim()); }
  });

  // --- modo reunião --------------------------------------------------------------
  // O app grava (reuniao.js); aqui só se pede e se mostra. Enquanto grava, o bichinho fica com o
  // sinal vermelho e o tempo; o painel tem Print, Marcar momento e Terminar (com confirmação).
  let rn = { gravando: false }; // último estado vindo do app
  let rnTela = 'inicio'; // inicio | gravando | terminar | montar | montando | pronta
  let rnPergunta = null; // { pasta, inicio, fim } da gravação que espera a resposta: quando montar a nota
  let rnUltima = null; // { nota, pasta, assunto } da última nota pronta
  let rnPedido = 0;
  let rnMini = null; // miniatura da tela ou janela que os prints mostram
  let rnMiniEm = 0; // quando ela chegou: uma antiga não é mostrada como se fosse de agora
  let tMini = null;
  let visualAtual = null;
  // Gravando, ele segura a câmera (no lugar do que estiver na mão), com a luz vermelha piscando.
  function desenharVisual() {
    if (!visualAtual) return;
    const v = rn.gravando ? { ...visualAtual, itens: { ...(visualAtual.itens || {}), mao: 'camera' } } : visualAtual;
    vira.innerHTML = window.petVisual.svg(v);
    // O balão de pensamento sobe o tanto do chapéu, para não ficar em cima dele (o desenho tem 14 de altura em 75 px).
    const chapeu = window.petVisual.ITENS[(v.itens || {}).cabeca];
    const topo = chapeu && chapeu.parte === 'cabeca' ? Math.max(0, -Math.min(...chapeu.px.map((r) => r[1]))) : 0;
    pet.style.setProperty('--chapeu', `${Math.round(topo * 75 / 14)}px`);
    // As folgas do desenho dentro da caixa (corpo e roupa não ocupam a caixa toda): o processo usa
    // para as bordas da tela valerem para o desenho, e não para a janelinha.
    try {
      const svg = vira.querySelector('svg'), g = svg.getBBox(), vb = svg.viewBox.baseVal, k = 96 / vb.width;
      A.enviar({ t: 'corpo', esq: Math.round((g.x - vb.x) * k), dir: Math.round((vb.x + vb.width - g.x - g.width) * k), topo: Math.round((g.y - vb.y) * k) });
    } catch { /* sem desenho ainda */ }
  }
  // Balão de pensamento do print: uma nuvem em pixel, como o bichinho ([x, y, largura, altura, cor];
  // cada 1 vale 5 px). Dentro, a câmera; o ✓ (print guardado) e o clarão (clique) aparecem por cima.
  const PN = {
    nuvem: [[2, 0, 3, 1], [7, 0, 3, 1], [1, 1, 10, 1], [0, 2, 12, 3], [1, 5, 10, 1], [2, 6, 3, 1], [6, 6, 4, 1]],
    sombra: [[1, 5.4, 10, 0.6], [2, 6, 3, 1], [6, 6, 4, 1]],
    camera: [[4.5, 1.6, 1.5, 0.6, '#636e72'], [3.5, 2.2, 5, 3, '#2d3436'], [3.5, 2.2, 5, 0.6, '#4a5559'], [5, 2.8, 2, 2, '#dfe6e9'], [5.5, 3.3, 1, 1, '#74b9ff'], [7.4, 2.9, 0.6, 0.5, '#fdcb6e']],
    certo: [[3, 2, 1, 1], [4, 3, 1, 1], [5, 4, 1, 1], [6, 3, 1, 1], [7, 2, 1, 1], [8, 1, 1, 1]], // todo no branco, acima da sombra
    clarao: [[7.4, 1.1, 0.6, 3.6], [5.9, 2.6, 3.6, 0.6], [7, 2.2, 1.4, 1.4]], // estrela no flash da câmera
  };
  {
    const r = (l, folga = 0) => l.map(([x, y, w, h, c]) => `<rect x="${x - folga}" y="${y - folga}" width="${w + 2 * folga}" height="${h + 2 * folga}"${c ? ` fill="${c}"` : ''}/>`).join('');
    $('pensa-print').insertAdjacentHTML('afterbegin', `<svg class="pn-nuvem" viewBox="0 0 12 7" shape-rendering="crispEdges" aria-hidden="true"><g class="pn-borda">${r(PN.nuvem, 0.2)}</g><g class="pn-fundo">${r(PN.nuvem)}</g><g class="pn-sombra">${r(PN.sombra)}</g><g class="pn-camera">${r(PN.camera)}</g><g class="pn-certo" fill="#22a06b">${r(PN.certo)}</g><g class="pn-clarao" fill="#fff">${r(PN.clarao)}</g></svg>`);
  }
  let tRec = null;
  const relogio = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)); const h = Math.floor(s / 3600); const mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0'); const ss = String(s % 60).padStart(2, '0'); return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`; };
  function pintarRec() {
    $('rec').hidden = !rn.gravando;
    if (pet.classList.contains('gravando') !== !!rn.gravando) { classe('gravando', !!rn.gravando); desenharVisual(); }
    // Balão de pensamento com a câmera: um clique tira o print na hora (com os prints ligados).
    $('pensa-print').hidden = !(rn.gravando && rn.printsLigados !== false && !rn.escolhendoTela);
    $('pensa-n').hidden = !rn.prints;
    $('pensa-n').textContent = rn.prints ? String(rn.prints) : '';
    $('menu-reuniao').textContent = rn.gravando ? tr('🎙 Reunião (gravando)') : tr('🎙 Gravar reunião');
    clearInterval(tRec);
    if (rn.gravando) {
      const tique = () => { $('rec-tempo').textContent = relogio(Date.now() - rn.inicio); if (rnTela === 'gravando' && !$('reuniao').hidden) $('rn-passo').textContent = `${tr('gravando')} · ${relogio(Date.now() - rn.inicio)}`; };
      tique();
      tRec = setInterval(tique, 1000);
    }
  }
  // A miniatura é de agora: com o painel aberto e gravando, pede uma nova ao abrir e a cada 2 s
  // (a do começo mostrava o que estava na tela quando a gravação começou, não o que os prints mostram).
  const precisaMini = () => !$('reuniao').hidden && (rnTela === 'gravando' || rnTela === 'terminar') && !!rn.gravando && rn.printsLigados !== false;
  function vigiarMiniatura() {
    if (tMini || !precisaMini()) return;
    pedirReuniao('tela');
    tMini = setInterval(() => { if (precisaMini()) pedirReuniao('tela'); else { clearInterval(tMini); tMini = null; } }, 2000);
  }
  function abrirReuniao(tela) {
    calar(); menu(false); $('conversa').hidden = true;
    if ($('reuniao').hidden && Date.now() - rnMiniEm > 3000) rnMini = null; // antiga: espera a de agora
    // Sem gravar, o menu abre sempre o começo (com o andamento das notas embaixo): o painel abria no
    // "Montando a nota" e não deixava gravar a reunião seguinte (caso de 14/12).
    if (tela) rnTela = tela; else if (rn.gravando) rnTela = 'gravando'; else rnTela = 'inicio';
    $('reuniao').hidden = false;
    A.enviar({ t: 'abrirConversa' });
    desenharReuniao();
  }
  function fecharReuniao() { $('reuniao').hidden = true; A.enviar({ t: 'fecharConversa' }); }
  function pedirReuniao(acao, dados = {}) { A.enviar({ t: 'reuniao', acao, id: ++rnPedido, ...dados }); }
  const horaDa = (x) => { const m = /(\d{2})h(\d{2})/.exec(String((x && x.pasta) || '').split('/').pop() || ''); return m ? `${m[1]}:${m[2]}` : ''; };
  const duracao = (x) => (x && x.inicio && x.fim ? Math.max(1, Math.round((x.fim - x.inicio) / 60000)) : null);
  // "Gravação guardada. Quando monto a nota?" (pedido de 14/12): agora, quando estiver livre, depois.
  function perguntarMontar(x) {
    rnPergunta = { pasta: x.pasta, inicio: x.inicio, fim: x.fim };
    classe('chamando'); setTimeout(() => classe('chamando', false), 1500);
    if (!$('reuniao').hidden) { rnTela = 'montar'; desenharReuniao(); return; }
    const d = duracao(x);
    // Curto: o balão cresce para cima e um texto longo sai da janelinha (o aviso do peso fica no painel).
    falar(`${tr('Gravação guardada')}${d ? ` (${d} min)` : ''}. ${tr('Quando monto a nota?')}`, 0,
      // "Quando livre" cabe na linha do balão; a frase inteira fica na dica e no painel.
      [['rn-montar-agora', tr('Agora')], ['rn-montar-livre', tr('Quando livre'), tr('Quando eu estiver livre (sem gravação nem ligação)')], ['rn-montar-depois', tr('Depois')]]);
  }
  function responderMontar(quando, pasta = rnPergunta && rnPergunta.pasta) {
    if (!pasta) return;
    pedirReuniao('montar', { pasta, quando });
    if (rnPergunta && rnPergunta.pasta === pasta) rnPergunta = null;
    const msg = quando === 'livre' ? tr('Vou montar quando você estiver livre.') : quando === 'depois' ? tr('Fica guardada. Monte quando quiser, pelo painel da reunião.') : '';
    if (!$('reuniao').hidden) { rnTela = quando === 'agora' ? 'montando' : 'inicio'; desenharReuniao(); } else if (msg) falar(msg, 3000);
  }
  // O andamento das notas, embaixo do começo: a que está sendo montada e as que esperam.
  function linhasNotas() {
    const lista = rn.processando || [];
    const p = lista.find((x) => x.fase !== 'na-fila') || lista[0];
    const fase = (x) => (rn.notasPausadas && x.fase !== 'resumindo' ? tr('Pausada enquanto você grava. Continua de onde parou.') : x.fase === 'resumindo' ? tr('Escrevendo o resumo…') : x.fase === 'na-fila' ? tr('Na fila, esperando a vez…') : `${tr('Transcrevendo…')} ${x.pct || 0}%`);
    const quando = { perguntar: tr('esperando sua resposta'), livre: tr('quando você estiver livre'), depois: tr('quando você pedir') };
    const esperando = rn.aguardando || [];
    let h = '';
    if (p) h += `<p class="nota rn-andamento"><strong>${esc(tr('Nota em andamento'))}</strong> · ${esc(`${tr('reunião das')} ${horaDa(p)}`)}: ${esc(fase(p))}</p>`;
    if (esperando.length) {
      h += `<div class="rn-esperando"><p class="nota"><strong>${esc(tr('Gravações esperando para virar nota'))}</strong></p>${esperando.map((x) => `<p class="nota rn-espera-item"><span>${esc(`${tr('reunião das')} ${horaDa(x)}`)}${duracao(x) ? ` (${duracao(x)} min)` : ''} · ${esc(quando[x.montar] || '')}</span> <button type="button" class="botao-texto" data-rn="montar-agora" data-pasta="${esc(x.pasta)}">${esc(tr('Montar agora'))}</button></p>`).join('')}</div>`;
    }
    return h;
  }
  function desenharReuniao(erro) {
    const corpo = $('rn-corpo');
    const acoes = $('rn-acoes');
    const msgErro = erro ? `<p class="aj-erro">${esc(erro)}</p>` : '';
    if (rnTela === 'inicio') {
      $('rn-titulo').textContent = tr('Gravar reunião');
      $('rn-passo').textContent = '';
      // Sem campo de título (pedido de 14/12: "deixe a IA que resume dar um título"): o resumo dá o assunto.
      corpo.innerHTML = `<p class="aj-motivo rn-aviso">${esc(tr('Avise as pessoas da reunião que ela está sendo gravada.'))}</p>
        <p class="nota">${esc(tr('Para os prints, o sistema vai perguntar o que mostrar: escolha a janela da reunião (Meet, Zoom, Teams…) ou a tela onde ela está.'))}</p>
        <p class="nota">${esc(tr('Grava você (microfone) e os outros (som do computador) em separado. O áudio fica no computador; no fim, a nota sai com a transcrição, os prints e o resumo.'))}</p>${linhasNotas()}${msgErro}`;
      acoes.innerHTML = `<button type="button" class="botao-texto" data-rn="fechar">${esc(tr('Cancelar'))}</button><button type="button" class="botao primario" data-rn="comecar">${esc(tr('Começar a gravar'))}</button>`;
    } else if (rnTela === 'gravando' || rnTela === 'terminar') {
      $('rn-titulo').textContent = rn.titulo || tr('Reunião');
      $('rn-passo').textContent = rn.gravando ? `${tr('gravando')} · ${relogio(Date.now() - rn.inicio)}` : '';
      const d = rn.dispositivos || {};
      const aparelhos = [d.voce ? `${tr('Microfone')}: ${d.voce}` : '', d.outros ? `${tr('Som do computador')}: ${d.outros}` : ''].filter(Boolean);
      corpo.innerHTML = `${aparelhos.length ? `<p class="nota rn-aparelhos">${aparelhos.map(esc).join('<br>')}</p>` : ''}
        <p class="rn-contas"><span>📷 ${rn.prints || 0}</span> <span>★ ${rn.marcas || 0}</span></p>
        ${rnMini && rn.printsLigados !== false ? `<figure class="rn-tela"><img src="${esc(rnMini)}" alt=""><figcaption><span>${esc(tr('Os prints mostram isto.'))}</span> <button type="button" class="botao-texto" data-rn="trocar-tela">${esc(tr('Trocar'))}</button></figcaption></figure>` : ''}
        ${rn.escolhendoTela ? `<p class="aj-motivo rn-escolhendo">${esc(tr('Esperando você escolher a tela na janela do sistema.'))} ${esc(tr('Não está vendo? Ela pode ter ficado atrás de outra janela: aperte Alt+Tab ou a tecla Super.'))}</p>` : ''}
        ${rn.printsLigados === false ? `<p class="aj-motivo">${esc(tr('Prints desligados nesta reunião.'))}${rn.motivoPrints && rn.motivoPrints !== 'desligados nas Configurações' ? ` <button type="button" class="botao-texto" data-rn="trocar-tela">${esc(tr('Escolher a tela'))}</button>` : ''}</p>` : ''}
        ${rnTela === 'terminar' ? `<p class="pergunta">${esc(tr('Terminar a reunião? A gravação para.'))}</p>` : ''}${msgErro}`;
      acoes.innerHTML = rnTela === 'terminar'
        ? `<button type="button" class="botao-texto" data-rn="continuar">${esc(tr('Continuar gravando'))}</button><button type="button" class="botao primario" data-rn="terminar-sim">${esc(tr('Terminar'))}</button>`
        : `<button type="button" class="botao-texto" data-rn="print"${rn.printsLigados === false || rn.escolhendoTela ? ' disabled' : ''}>📷 ${esc(tr('Print'))}</button><button type="button" class="botao-texto" data-rn="marcar">★ ${esc(tr('Marcar momento'))}</button><button type="button" class="botao secundario" data-rn="terminar">⏹ ${esc(tr('Terminar'))}</button>`;
    } else if (rnTela === 'montar' && rnPergunta) {
      const d = duracao(rnPergunta);
      $('rn-titulo').textContent = tr('Gravação guardada');
      $('rn-passo').textContent = `${tr('reunião das')} ${horaDa(rnPergunta)}${d ? ` · ${d} min` : ''}`;
      corpo.innerHTML = `<p class="pergunta">${esc(tr('Quando monto a nota?'))}</p><p class="nota">${esc(tr('Transcrever deixa o computador mais lento por alguns minutos.'))}</p>${msgErro}`;
      acoes.innerHTML = `<button type="button" class="botao-texto" data-rn="montar-depois">${esc(tr('Depois'))}</button><button type="button" class="botao-texto" data-rn="montar-livre">${esc(tr('Quando eu estiver livre'))}</button><button type="button" class="botao primario" data-rn="montar-agora">${esc(tr('Agora'))}</button>`;
    } else if (rnTela === 'montando' || rnTela === 'montar') {
      const lista = rn.processando || [];
      const p = lista.find((x) => x.fase !== 'na-fila') || lista[0];
      // Em fila, uma reunião por vez (pedido de 30/11): a que está sendo montada e quem espera.
      const hora = (x) => { const m = /(\d{2})h(\d{2})/.exec(String(x.pasta || '').split('/').pop() || ''); return m ? `${m[1]}:${m[2]}` : ''; };
      const fila = lista.filter((x) => x !== p && x.fase === 'na-fila');
      const linhaFila = fila.length ? `<p class="nota rn-fila">${esc(fila.length === 1 ? tr('Na fila: 1 reunião, começa quando esta terminar') : `${tr('Na fila')}: ${fila.length}`)}${fila.map(hora).filter(Boolean).length ? ` (${esc(fila.map(hora).filter(Boolean).join(', '))})` : ''}</p>` : '';
      $('rn-titulo').textContent = tr('Montando a nota');
      $('rn-passo').textContent = p && hora(p) ? `${tr('reunião das')} ${hora(p)}` : '';
      corpo.innerHTML = p ? `<p>${esc(rn.notasPausadas && p.fase !== 'resumindo' ? tr('Pausada enquanto você grava. Continua de onde parou.') : p.fase === 'resumindo' ? tr('Escrevendo o resumo…') : p.fase === 'na-fila' ? tr('Na fila, esperando a vez…') : tr('Transcrevendo…'))}</p><div class="rn-barra" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${p.pct || 0}"><i style="width:${p.pct || 0}%"></i></div><p class="nota">${p.fase === 'na-fila' ? '' : `${p.pct || 0}%`}</p>${linhaFila}${msgErro}`
        : `<p>${esc(tr('Nada sendo montado agora.'))}</p>${msgErro}`;
      acoes.innerHTML = `<button type="button" class="botao-texto" data-rn="fechar">${esc(tr('Fechar'))}</button><button type="button" class="botao secundario" data-rn="gravar-outra">🎙 ${esc(tr('Gravar outra reunião'))}</button>`;
    } else if (rnTela === 'pronta') {
      $('rn-titulo').textContent = tr('Nota da reunião pronta');
      $('rn-passo').textContent = '';
      corpo.innerHTML = `<p class="pergunta">${esc((rnUltima && rnUltima.assunto) || tr('Reunião'))}</p>${msgErro}`;
      acoes.innerHTML = `<button type="button" class="botao-texto" data-rn="pasta">${esc(tr('Abrir a pasta'))}</button><button type="button" class="botao primario" data-rn="nota">${esc(tr('Abrir a nota'))}</button>`;
    }
    vigiarMiniatura();
  }
  $('rn-fechar').addEventListener('click', fecharReuniao);
  // Balão de pensamento: o clique pede o print na hora (o brilho aparece antes da resposta), sempre:
  // mesmo com o ✓ do print anterior ainda na nuvem, o ✓ sai da frente e outro print é pedido. Os
  // eventos param aqui: clicar nele não arrasta o bichinho nem abre o painel.
  for (const tipo of ['pointerdown', 'pointerup', 'dblclick']) $('pensa-print').addEventListener(tipo, (ev) => ev.stopPropagation());
  $('pensa-print').addEventListener('click', (ev) => {
    ev.stopPropagation();
    const b = $('pensa-print');
    b.classList.remove('flash', 'ok'); void b.offsetWidth; b.classList.add('flash');
    pedirReuniao('print');
  });
  $('reuniao').addEventListener('click', (ev) => {
    const a = ev.target.closest('[data-rn]')?.dataset.rn;
    if (!a) return;
    if (a === 'fechar') fecharReuniao();
    else if (a === 'comecar') { const b = ev.target.closest('button'); b.disabled = true; b.textContent = tr('Começando…'); pedirReuniao('comecar', { titulo: '' }); }
    else if (a === 'print') { pedirReuniao('print'); }
    else if (a === 'marcar') { pedirReuniao('marcar'); }
    else if (a === 'terminar') { rnTela = 'terminar'; desenharReuniao(); }
    else if (a === 'continuar') { rnTela = 'gravando'; desenharReuniao(); }
    else if (a === 'terminar-sim') { rnTela = 'montando'; desenharReuniao(); pedirReuniao('terminar'); }
    else if (a === 'nota' && rnUltima) pedirReuniao('abrir', { caminho: rnUltima.nota });
    else if (a === 'pasta' && rnUltima) pedirReuniao('abrir', { caminho: rnUltima.pasta });
    else if (a === 'trocar-tela') { const b = ev.target.closest('button'); b.disabled = true; pedirReuniao('trocarTela'); }
    else if (a === 'gravar-outra') { rnTela = 'inicio'; desenharReuniao(); }
    else if (a.startsWith('montar-')) {
      const pasta = ev.target.closest('[data-pasta]')?.dataset.pasta;
      if (pasta) { pedirReuniao('montar', { pasta, quando: 'agora' }); if (rnPergunta && rnPergunta.pasta === pasta) rnPergunta = null; }
      else responderMontar(a.slice('montar-'.length));
    }
  });
  function aoReuniao(e) {
    if (!e) return;
    const antes = rn;
    rn = e;
    pintarRec();
    if (e.evento === 'tela') { rnMini = e.tela ? e.tela.miniatura : null; rnMiniEm = Date.now(); }
    else if (e.evento === 'detectada' && !e.gravando) {
      classe('chamando'); setTimeout(() => classe('chamando', false), 1500);
      if ($('reuniao').hidden) falar(`${tr('Começou uma reunião')} n${e.nome || tr('o computador')}? ${tr('Quer gravar?')}`, 0, [['rn-gravar', tr('Sim, gravar')], ['depois', tr('Agora não')]]);
      return;
    } else if (e.evento === 'comecou-sozinha') {
      classe('chamando'); setTimeout(() => classe('chamando', false), 1500);
      if ($('reuniao').hidden) falar(`${tr('Comecei a gravar a reunião')} n${e.nome || tr('o computador')}. ${tr('Avise as pessoas que ela está sendo gravada.')}`, 0, [['depois', 'OK'], ['rn-painel', tr('Abrir o painel')]]);
    } else if (e.evento === 'acabou' && e.gravando) {
      classe('chamando'); setTimeout(() => classe('chamando', false), 1500);
      calar();
      falar(`${tr('A ligação')} n${e.nome || tr('o computador')} ${tr('acabou? Terminar a gravação?')}`, 0, [['rn-terminar', tr('Terminar')], ['depois', tr('Continuar gravando')]]);
      return;
    }
    if (!e.gravando) rnMini = null; // parou de gravar: a tela compartilhada foi solta
    if (e.evento === 'comecou') { classe('feliz'); setTimeout(() => classe('feliz', false), 900); if (!$('reuniao').hidden) { rnTela = 'gravando'; } }
    else if (e.evento === 'print') {
      classe('feliz'); setTimeout(() => classe('feliz', false), 600);
      const b = $('pensa-print');
      if (!b.hidden) { b.classList.remove('ok'); void b.offsetWidth; b.classList.add('ok'); } else if ($('reuniao').hidden) falar(tr('Print guardado 📷'), 1200);
    }
    else if (e.evento === 'marca') { if ($('reuniao').hidden) falar(tr('Momento marcado ★'), 1200); }
    else if ((e.evento === 'parou' || e.evento === 'aguardando') && e.montar === 'perguntar') { perguntarMontar((e.aguardando || []).find((x) => x.pasta === e.pasta) || { pasta: e.pasta }); return; }
    else if (e.evento === 'parou' && !e.montar) { rnTela = 'montando'; }
    else if (e.evento === 'parou') { rnTela = 'inicio'; }
    else if (e.evento === 'pronta') {
      rnUltima = { nota: e.nota, pasta: e.pasta, assunto: e.assunto };
      rnTela = 'pronta';
      if ($('reuniao').hidden) { classe('chamando'); setTimeout(() => classe('chamando', false), 1500); falar(`${tr('Nota da reunião pronta')}: ${e.assunto || tr('Reunião')}`, 0, [['depois', 'OK'], ['nota', tr('Abrir a nota')]]); }
    } else if (e.evento === 'falhou') { if ($('reuniao').hidden) falar(`${tr('A nota da reunião não saiu')}: ${e.erro || ''}`, 4000); else desenharReuniao(e.erro); return; }
    else if (e.evento === 'prints-off' && antes.printsLigados !== false && !$('reuniao').hidden) { desenharReuniao(); return; }
    if (!$('reuniao').hidden) desenharReuniao();
  }
  function aoReuniaoResposta(m) {
    if (m.acao === 'tela') {
      // Miniatura de agora: troca só a imagem, sem redesenhar o painel (um clique no meio não se perde).
      if (m.erro || !m.tela || !m.tela.miniatura) return;
      rnMini = m.tela.miniatura; rnMiniEm = Date.now();
      const img = document.querySelector('#rn-corpo .rn-tela img');
      if (img) img.src = rnMini; else if (precisaMini()) desenharReuniao();
      return;
    }
    if (m.erro) {
      if (m.acao === 'comecar') { rnTela = 'inicio'; abrirReuniao('inicio'); desenharReuniao(m.erro); }
      else if ($('reuniao').hidden) falar(m.erro, 3000); else desenharReuniao(m.erro);
      return;
    }
    if (m.acao === 'comecar') { rnTela = 'gravando'; desenharReuniao(); }
  }

  // --- mensagens do processo -----------------------------------------------
  A.aoMsg((m) => {
    if (m.t === 'visual') {
      if (m.idioma && window.orqI18n && window.orqI18n.idioma() !== m.idioma) window.orqI18n.definir(m.idioma, '../renderer/i18n/');
      visualAtual = m.visual;
      desenharVisual();
      pet.dataset.especie = window.petVisual.limpar(m.visual).especie;
      document.documentElement.dataset.theme = m.tema || 'dark';
      if (m.destaque) document.documentElement.style.setProperty('--claude', m.destaque);
    } else if (m.t === 'entrar') {
      // Começa escondido atrás da borda e sai de lá andando (o cogumelo não:
      // brota do chão onde está). Tira o que ficou da última saída.
      pet.style.transition = 'none';
      pet.classList.remove('fora-dir', 'fora-esq', ...PERSISTENTES, 'deslizando', 'pulando');
      if (m.estilo !== 'brota') pet.classList.add(m.lado === 'esq' ? 'fora-esq' : 'fora-dir');
      void pet.offsetWidth;
      pet.style.transition = '';
      pet.classList.remove('fora-dir', 'fora-esq');
    } else if (m.t === 'sair') {
      // Fica atrás da borda até a próxima chegada (que o tira de lá): assim
      // não aparece um quadro fora do lugar quando a janela volta a aparecer.
      pet.classList.add(m.lado === 'esq' ? 'fora-esq' : 'fora-dir');
    } else if (m.t === 'andando') {
      classe('andando', m.ligado);
      if (!m.ligado) classe('pulando', false);
      if (m.lado) vira.classList.toggle('virado', m.lado === 'esq');
    } else if (m.t === 'pulos') {
      // Duração de cada pulo: amassa ao tomar impulso e ao pousar, estica no ar.
      pet.style.setProperty('--pulo-ms', `${m.ms}ms`);
      classe('pulando');
    } else if (m.t === 'deslizar') {
      classe('deslizando', m.ligado);
    } else if (m.t === 'conversar') {
      classe('acenando'); setTimeout(() => classe('acenando', false), 1200);
      abrirConversa();
      if (m.capturar) capturar();
    } else if (m.t === 'pendencia' && m.item && (m.item.tipo !== 'pergunta' || (m.item.perguntas || []).length) && (m.item.tipo !== 'acao' || (m.item.comandos || []).length)) {
      if (pg && pg.id === m.id) return; // já está aberta na frente da pessoa
      avisar(m.texto, () => { alvoPendencia = m.conversa; abrirPergunta(m.id, m.item); });
    } else if (m.t === 'respondido') {
      if (!pg) return;
      if (!m.ok) { pg.enviando = false; desenharPergunta(m.erro); return; }
      fecharPergunta();
      classe('feliz'); falar('Respondido! 👍', 1400);
      setTimeout(() => { if (!pg) encerrarAviso(); }, 1500);
    } else if (m.t === 'pendencia') {
      // Só avisar: o clique mostra os botões. OK dispensa; abrir o app é opcional.
      avisar(m.texto, () => { alvoPendencia = m.conversa; falar(m.texto, 0, [['depois', 'OK'], ['ver', 'Abrir no app']]); repor(); });
    } else if (m.t === 'resolvida') {
      espera = null; repor();
    } else if (m.t === 'noApp') {
      // O usuário foi direto ao app em vez de responder aqui: o aviso sai de
      // cena. Fica se ele está conversando com o bichinho ou se já começou a
      // responder (uma pergunta respondida, opção marcada, texto escrito).
      if (!$('conversa').hidden) return;
      if (pg) {
        const escreveu = [...$('pergunta').querySelectorAll('textarea')].some((e) => e.value.trim());
        if (pg.enviando || pg.i > 0 || pg.marcadas.size || escreveu) return;
        fecharPergunta();
      } else if (!espera && (!fixo || $('bolha').hidden)) return; // nenhum aviso na tela (ainda chegando, ou já dispensado)
      espera = null; calar(); classe('chamando', false);
      A.enviar({ t: 'avisoFechado' }); A.enviar({ t: 'irEmbora' });
    } else if (m.t === 'falar') falar(m.texto, 1800);
    else if (m.t === 'reuniao') aoReuniao(m.estado);
    else if (m.t === 'reuniaoResposta') aoReuniaoResposta(m);
    else if (m.t === 'fecharConversa') { if (!$('conversa').hidden) fecharConversa(); }
    else if (m.t === 'tchau') { espera = null; pg = null; calar(); $('pergunta').hidden = true; menu(false); $('conversa').hidden = true; classe('chamando', false); classe('acenando'); falar('Tchau!', 900); setTimeout(() => classe('acenando', false), 1400); }
    else if (m.t === 'gesto') { const g = sorteia(['dancando', 'acenando', 'sentado', 'espreguicando']); classe(g); setTimeout(() => classe(g, false), 2000); }
    else if (m.t === 'pousou') classe('voando', false);
    else if (m.t === 'passeio') passeando = !!m.ligado;
    else if (m.t === 'dentro') { pet.style.setProperty('--dx', `${Number(m.x) || 0}px`); pet.style.setProperty('--dy', `${Number(m.y) || 0}px`); }
    else if (m.t === 'floreio' && PERSISTENTES.includes(m.tipo)) classe(m.tipo); // fica até a próxima chegada
    else if (m.t === 'floreio' && FLOREIOS[m.tipo]) {
      classe(m.tipo, false); void pet.offsetWidth; classe(m.tipo);
      setTimeout(() => classe(m.tipo, false), FLOREIOS[m.tipo]);
      if (m.tipo === 'oi') { classe('acenando'); setTimeout(() => classe('acenando', false), 1300); }
    }
    else if (m.t === 'pensando') { classe('pensando'); pet.querySelector('.pet-nuvem').hidden = false; }
    else if (m.t === 'resposta') {
      classe('pensando', false); pet.querySelector('.pet-nuvem').hidden = true;
      const pergunta = $('resposta').querySelector('.pergunta');
      $('resposta').innerHTML = (pergunta ? pergunta.outerHTML : '') + formatar(m.texto);
      const mostrar = () => { if (m.abrir) falar('Preciso de você no app.', 0, [['abrir', 'Abrir no app']]); };
      // A pessoa fechou a conversa antes da resposta: ele avisa e espera o clique. Já foi embora
      // (quieto): a resposta fica guardada na conversa.
      if (!$('conversa').hidden) mostrar();
      else if (!m.quieto && !espera) avisar(m.abrir ? 'Preciso de você no app.' : 'Tenho a resposta da sua pergunta', () => { A.enviar({ t: 'avisoFechado' }); abrirConversa(); mostrar(); });
      classe('feliz'); setTimeout(() => classe('feliz', false), 900);
    } else if (m.t === 'imagem') {
      calar();
      if (m.erro) { falar(m.erro, 3500); return; }
      imagem = m.caminho;
      $('miniatura').src = `file://${encodeURI(m.caminho)}`;
      $('anexo').hidden = false;
      if ($('conversa').hidden) abrirConversa();
      $('texto').focus();
      falar('Recebi! O que você quer saber disso?', 2200);
    }
  });
  A.enviar({ t: 'pronto' });
})();
