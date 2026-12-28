// Página do celular: mostra o que espera por você no app do computador
// (perguntas, permissões, recados para aprovar, comandos pedidos) e responde
// daqui. Fala só com o computador que serviu esta página, no Wi-Fi, com a
// chave que ele deu quando o celular foi ligado (o QR ou o código de 6 dígitos).
(() => {
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const CHAVE = 'orq-celular-chave';
  const AVISOS = 'orq-celular-avisos-ativados';
  let chave = localStorage.getItem(CHAVE) || '';
  let estado = { pendencias: [], podeResponder: false, podeRodar: false };
  let aberto = null; // { id, i, respostas, marcadas }
  let rodando = null; // { conversa, id, comando, acao, r }
  let tela = 'lista'; // lista | detalhe | comando | parear | chat
  let chat = null; // a conversa aberta: { id, itens: Map, ultimo, tem, v, parcial, gen }
  let voltarAoChat = null; // pedido aberto de dentro do chat: volta para ele

  async function api(caminho, corpo) {
    const r = await fetch(caminho, { method: corpo ? 'POST' : 'GET', headers: { Authorization: `Bearer ${chave}`, ...(corpo ? { 'Content-Type': 'application/json' } : {}) }, body: corpo ? JSON.stringify(corpo) : undefined, cache: 'no-store' });
    if (r.status === 401) { chave = ''; localStorage.removeItem(CHAVE); mostrar('parear'); throw new Error('sem chave'); }
    const j = await r.json().catch(() => ({}));
    if (!r.ok && !j.erro) j.erro = 'O computador recusou o pedido.';
    return j;
  }
  function mostrar(qual) {
    tela = qual;
    $('topo').hidden = qual !== 'lista';
    $('lista').hidden = qual !== 'lista';
    $('detalhe').hidden = qual !== 'detalhe' && qual !== 'comando';
    $('chat').hidden = qual !== 'chat';
    document.body.classList.toggle('no-chat', qual === 'chat');
    $('parear').hidden = qual !== 'parear';
    if (qual === 'parear') { $('pet-parear').innerHTML = window.petVisual.svg(estado.visual || {}); $('pr-codigo').focus(); }
  }

  // --- ligar este celular: o código de 6 dígitos do app do computador -------------------
  // (ou o QR das Configurações, que abre esta página com #codigo=123456 e liga sozinho)
  $('pr-form').addEventListener('submit', (ev) => { ev.preventDefault(); parear($('pr-codigo').value); });
  async function parear(valor) {
    const codigo = String(valor || '').replace(/\D/g, '');
    if (codigo.length !== 6) { $('pr-erro').textContent = 'O código tem 6 números.'; return; }
    $('pr-erro').textContent = '';
    const nome = /Android/.test(navigator.userAgent) ? 'Android' : 'Celular';
    const r = await fetch('/api/parear', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ codigo, nome }) }).then((x) => x.json()).catch(() => ({ erro: 'Não deu para falar com o computador. Ele está no mesmo Wi-Fi?' }));
    if (!r.chave) { $('pr-erro').textContent = r.erro || 'Código errado ou vencido.'; return; }
    chave = r.chave;
    localStorage.setItem(CHAVE, chave);
    $('pr-codigo').value = '';
    await atualizar();
  }

  const tipoDe = (it) => (!it ? 'Aviso' : it.tipo === 'pergunta' ? 'Pergunta' : it.tipo === 'aprovacao' ? 'Aprovação' : it.tipo === 'acao' ? 'Comando' : 'Permissão');
  const quando = (ms) => { if (!ms) return ''; const m = Math.round((Date.now() - ms) / 60000); return m < 1 ? 'agora' : m < 60 ? `há ${m} min` : `há ${Math.round(m / 60)} h`; };
  function previa(p) {
    const it = p.item;
    if (!it) return 'Responda no app do computador.';
    if (it.tipo === 'pergunta') return (it.perguntas[0] || {}).question || '';
    if (it.tipo === 'acao') return it.resumo || (it.comandos || [])[0] || '';
    return it.descricao || it.comando || it.texto || '';
  }

  function desenharLista() {
    const n = estado.pendencias.length;
    $('pet').innerHTML = window.petVisual.svg(estado.visual || {});
    $('pet').classList.toggle('chamando', n > 0);
    $('resumo').textContent = n === 0 ? 'Nada esperando por você' : n === 1 ? '1 coisa esperando por você' : `${n} coisas esperando por você`;
    const aviso = estado.ntfy && !localStorage.getItem(AVISOS)
      ? `<div class="faixa"><p><strong>Avisos com a tela apagada</strong><br>Instale o app ntfy (gratuito, na Play Store) e toque em "Ativar avisos".</p><div class="faixa-acoes"><a class="botao" href="https://play.google.com/store/apps/details?id=io.heckel.ntfy" target="_blank" rel="noopener">Instalar o ntfy</a><a class="botao primario" href="${esc(estado.ntfy)}" id="ativar-avisos">Ativar avisos</a></div><button type="button" class="faixa-fechar" id="faixa-fechar" aria-label="Não mostrar de novo">✕</button></div>`
      : '';
    const conversas = estado.conversas || [];
    $('lista').innerHTML = aviso + '<h2 class="secao">Esperando por você</h2>' + (n === 0
      ? '<p class="vazio">Tudo respondido. Quando o orquestrador ou um agente precisar de você, aparece aqui.</p>'
      : estado.pendencias.map(cartaoPendencia).join(''))
      + (conversas.length ? `<h2 class="secao">Conversas</h2>${conversas.map((c) => `<button type="button" class="cartao conversa" data-conv="${esc(c.id)}">
          <span class="quem"><span class="tipo${c.ocupado ? ' ativo' : ''}">${c.ocupado ? 'trabalhando' : c.orquestrador ? 'orquestrador' : c.motor === 'codex' ? 'Codex' : 'Claude'}</span>${c.pedidos ? `<span class="selo">${c.pedidos} esperando</span>` : ''}</span>
          <span class="texto">${esc(c.titulo)}</span>${c.pasta ? `<span class="previa">${esc(c.pasta)}</span>` : ''}</button>`).join('')}` : '');
  }
  const cartaoPendencia = (p) => `<button type="button" class="cartao" data-id="${esc(p.id)}">
          <span class="quem"><span class="tipo">${tipoDe(p.item)}</span><span>${esc(p.item ? p.item.quem : '')}${p.desde ? ` · ${quando(p.desde)}` : ''}</span></span>
          <span class="texto">${esc(p.texto)}</span><span class="previa">${esc(previa(p))}</span></button>`;

  // O que o Claude escreveu e mostrou antes do pedido, para você responder sabendo do que se trata.
  function blocoContexto(p) {
    const c = p.contexto;
    if (!c || (!c.texto && !(c.midias || []).length)) return '';
    const midias = (c.midias || []).map((m) => `<figure>${m.video ? `<video src="${esc(m.url)}" controls playsinline preload="metadata"></video>` : `<img src="${esc(m.url)}" alt="${esc(m.legenda)}">`}${m.legenda ? `<figcaption>${esc(m.legenda)}</figcaption>` : ''}</figure>`).join('');
    const quem = p.item.quem === 'O orquestrador' ? 'o orquestrador' : p.item.quem;
    return `<div class="contexto"><span class="rotulo">Antes, ${esc(quem)} escreveu</span>${c.texto ? `<p>${esc(c.texto)}</p>` : ''}${midias}</div>`;
  }
  const tam = (b) => (b < 1024 ? `${b} B` : b < 1048576 ? `${Math.round(b / 102.4) / 10} KB` : `${Math.round(b / 104857.6) / 10} MB`);

  function desenharDetalhe(erro) {
    const p = estado.pendencias.find((x) => x.id === aberto.id);
    if (!p) { fechar(); return; }
    const it = p.item;
    $('dt-quem').textContent = it ? it.quem : 'Aviso';
    let corpo = it ? blocoContexto(p) : '';
    let acoes = '';
    let passo = '';
    if (!it) {
      corpo += `<p class="pergunta">${esc(p.texto)}</p><p>Este pedido só dá para responder no app do computador (pode ter senha ou dado secreto).</p>`;
    } else if (it.tipo === 'pergunta') {
      const q = it.perguntas[aberto.i];
      passo = [it.perguntas.length > 1 ? `pergunta ${aberto.i + 1} de ${it.perguntas.length}` : '', q.multiSelect ? 'pode marcar mais de uma' : ''].filter(Boolean).join(' · ');
      corpo += `${q.header ? `<p class="cabeca">${esc(q.header)}</p>` : ''}<p class="pergunta">${esc(q.question)}</p>
        <div class="opcoes">${(q.options || []).map((o) => `<button type="button" class="opcao${aberto.marcadas.has(o.label) ? ' marcada' : ''}" data-op="${esc(o.label)}"><strong>${esc(o.label)}</strong>${o.description ? `<small>${esc(o.description)}</small>` : ''}</button>`).join('')}</div>
        <textarea id="outra" rows="2" placeholder="Outra resposta…"></textarea>`;
      acoes = `${aberto.i > 0 ? '<button type="button" class="botao" data-a="voltar">‹ Voltar</button>' : ''}<button type="button" class="botao primario" data-a="confirmar">${q.multiSelect ? 'Confirmar' : 'Enviar a resposta escrita'}</button>`;
    } else if (it.tipo === 'aprovacao') {
      passo = 'espera você aprovar';
      const anexos = (it.anexos || []).map((x) => (x.imagem && x.dataUrl ? `<figure><img src="${esc(x.dataUrl)}" alt=""><figcaption>${esc(x.nome)} · ${esc(tam(x.bytes))}</figcaption></figure>` : `<p class="nota">📄 ${esc(x.nome)} · ${esc(tam(x.bytes))}</p>`)).join('');
      const semMiniatura = (it.anexos || []).some((x) => x.imagem && !x.dataUrl);
      corpo += `<p class="pergunta">${it.canal ? 'Recado para' : 'Pedido ao'} ${esc(it.quem)}</p>${it.titulo ? `<p><strong>${esc(it.titulo)}</strong></p>` : ''}<pre class="comando">${esc(it.texto)}</pre>${it.motivo ? `<p class="nota">${esc(it.motivo)}</p>` : ''}${anexos}
        <textarea id="nota" rows="2" placeholder="${it.canal ? 'Por que não enviar? (opcional)' : 'Orientação ou motivo (opcional)'}"></textarea>
        ${it.canal ? '<p class="nota">Para mudar o texto antes de enviar, use o app do computador.</p>' : ''}${semMiniatura ? '<p class="erro">Abra no app do computador para ver a imagem antes de aprovar.</p>' : ''}`;
      acoes = `<button type="button" class="botao perigo" data-a="negar">${it.canal ? 'Não enviar' : 'Negar'}</button>${semMiniatura ? '' : `<button type="button" class="botao primario" data-a="permitir">${it.canal ? 'Enviar' : 'Aprovar'}</button>`}`;
    } else if (it.tipo === 'acao') {
      passo = 'pede uma ação sua';
      corpo += `<p class="pergunta">Pediu para você rodar no seu computador:</p>${it.resumo ? `<p>${esc(it.resumo)}</p>` : ''}${(it.comandos || []).map((c, i) => `<pre class="comando">${esc(c)}</pre>${estado.podeRodar ? `<button type="button" class="botao rodar-este" data-rodar="${i}">Rodar este no computador</button>` : ''}`).join('')}
        ${estado.podeRodar ? '<p class="nota">Roda na pasta do orquestrador, sem senha e sem programa interativo. Comando com sudo ou que pede login, rode no computador.</p>' : '<p class="nota">Para rodar daqui, ligue "Rodar comandos pelo celular" no app do computador.</p>'}`;
      acoes = '<button type="button" class="botao primario" data-a="feito">Feito</button>';
    } else {
      passo = 'pede permissão';
      corpo += `<p class="pergunta">Quer usar ${esc(it.ferramenta || 'uma ferramenta')}</p>${it.descricao ? `<p>${esc(it.descricao)}</p>` : ''}${it.comando ? `<pre class="comando">${esc(it.comando)}</pre>` : ''}`;
      acoes = '<button type="button" class="botao perigo" data-a="negar">Negar</button><button type="button" class="botao primario" data-a="permitir">Permitir</button>';
    }
    if (it && !estado.podeResponder) acoes = '<p class="nota centro">Só leitura: ligue "Responder pelo celular" no app do computador.</p>';
    $('dt-passo').textContent = passo;
    $('dt-corpo').innerHTML = corpo + (erro ? `<p class="erro">${esc(erro)}</p>` : '');
    $('dt-acoes').innerHTML = acoes;
    $('dt-acoes').hidden = !acoes;
    // Pergunta de uma escolha: um toque na opção já responde; o botão de baixo só aparece com resposta escrita.
    const outra = $('outra');
    if (outra && it.tipo === 'pergunta' && !it.perguntas[aberto.i].multiSelect && estado.podeResponder) {
      const conf = document.querySelector('[data-a="confirmar"]');
      const ajustar = () => { conf.hidden = !outra.value.trim(); $('dt-acoes').hidden = conf.hidden && aberto.i === 0; };
      ajustar();
      outra.addEventListener('input', ajustar);
    }
  }

  function abrir(id) { aberto = { id, i: 0, respostas: {}, marcadas: new Set() }; mostrar('detalhe'); scrollTo(0, 0); desenharDetalhe(); }
  function fechar() {
    aberto = null; rodando = null;
    if (voltarAoChat && chat && chat.id === voltarAoChat) { voltarAoChat = null; mostrar('chat'); desenharPedidosDoChat(); rolarParaFim(true); return; }
    voltarAoChat = null; mostrar('lista'); desenharLista();
  }

  async function enviar(resposta) {
    $('dt-acoes').innerHTML = '<p class="nota centro">Enviando…</p>';
    const r = await api('/api/responder', { id: aberto.id, ...resposta }).catch(() => ({ erro: 'Não deu para falar com o computador. Ele está no mesmo Wi-Fi?' }));
    if (r.ok) { estado.pendencias = estado.pendencias.filter((x) => x.id !== aberto.id); fechar(); } else desenharDetalhe(r.erro || 'Essa já tinha sido respondida.');
  }
  function proxima(resposta) {
    const p = estado.pendencias.find((x) => x.id === aberto.id);
    const q = p.item.perguntas[aberto.i];
    aberto.respostas[q.id != null ? q.id : q.question] = resposta;
    aberto.marcadas = new Set();
    if (aberto.i + 1 < p.item.perguntas.length) { aberto.i++; desenharDetalhe(); scrollTo(0, 0); return; }
    enviar({ permitir: true, respostas: aberto.respostas });
  }

  // --- rodar um comando no computador ("!" ou o comando de um pedido de ação) --------------
  async function rodar(comando, acao) {
    const r = await api('/api/rodar', { comando, ...(acao ? { acao } : {}) }).catch(() => ({ erro: 'Não deu para falar com o computador. Ele está no mesmo Wi-Fi?' }));
    rodando = { comando, acao: acao || null, conversa: r.conversa, id: r.id, r: r.erro ? { estado: 'erro', erro: r.erro } : { estado: 'rodando' } };
    mostrar('comando');
    desenharComando();
    if (!r.erro) acompanhar();
  }
  async function acompanhar() {
    while (rodando && rodando.r.estado === 'rodando') {
      await new Promise((ok) => setTimeout(ok, 1000));
      if (!rodando) return;
      const r = await api(`/api/shell?conversa=${encodeURIComponent(rodando.conversa)}&id=${encodeURIComponent(rodando.id)}`).catch(() => null);
      if (!rodando || !r) continue;
      if (r.estado === 'desconhecido') { rodando.r = { estado: 'fim', saida: '', erro: 'O resultado aparece na conversa do orquestrador, no app do computador.' }; }
      else rodando.r = r;
      desenharComando();
    }
  }
  function desenharComando() {
    const r = rodando.r;
    $('dt-quem').textContent = 'Comando no computador';
    $('dt-passo').textContent = r.estado === 'rodando' ? 'rodando…' : r.estado === 'erro' ? 'não rodou' : r.tempoEsgotado ? 'parou em 2 minutos' : r.parado ? 'parado' : r.codigo === 0 ? 'terminou bem' : `terminou com código ${r.codigo == null ? '?' : r.codigo}`;
    const corte = (n) => (n ? `\n… (${n} caracteres a mais ficaram de fora)` : '');
    $('dt-corpo').innerHTML = `<pre class="comando">$ ${esc(rodando.comando)}</pre>
      ${r.saida ? `<p class="rotulo">Saída</p><pre class="comando saida">${esc(r.saida + corte(r.cortado && r.cortado.saida))}</pre>` : ''}
      ${r.erro ? `<p class="rotulo">${r.estado === 'erro' ? 'Erro' : 'Saída de erro'}</p><pre class="comando saida erro-saida">${esc(r.erro + corte(r.cortado && r.cortado.erro))}</pre>` : ''}
      ${r.estado === 'rodando' ? '<p class="nota">Rodando no computador…</p>' : r.estado !== 'erro' ? '<p class="nota">O resultado também foi para a conversa do orquestrador: ele vê na sua próxima mensagem.</p>' : ''}`;
    $('dt-acoes').hidden = false;
    $('dt-acoes').innerHTML = r.estado === 'rodando' ? '<button type="button" class="botao perigo" data-a="parar">Parar</button>' : '<button type="button" class="botao primario" data-a="ok-comando">OK</button>';
  }

  $('lista').addEventListener('click', (ev) => {
    if (ev.target.closest('#faixa-fechar') || ev.target.closest('#ativar-avisos')) { localStorage.setItem(AVISOS, '1'); if (ev.target.closest('#faixa-fechar')) desenharLista(); return; }
    const c = ev.target.closest('[data-id]');
    if (c) { voltarAoChat = null; abrir(c.dataset.id); return; }
    const conv = ev.target.closest('[data-conv]');
    if (conv) abrirConversa(conv.dataset.conv);
  });
  $('voltar').addEventListener('click', () => { if (tela === 'comando' && rodando && rodando.acao) { const id = rodando.acao; rodando = null; abrir(id); } else fechar(); });
  $('detalhe').addEventListener('click', async (ev) => {
    const a = ev.target.closest('[data-a]')?.dataset.a;
    if (a === 'parar' && rodando) { await api('/api/parar', { conversa: rodando.conversa }).catch(() => null); return; }
    if (a === 'ok-comando') { if (rodando && rodando.acao) { const id = rodando.acao; rodando = null; abrir(id); } else fechar(); return; }
    if (!aberto) return;
    const p = estado.pendencias.find((x) => x.id === aberto.id);
    const r = ev.target.closest('[data-rodar]');
    if (r && p && p.item && p.item.tipo === 'acao') { rodar(p.item.comandos[Number(r.dataset.rodar)], p.id); return; }
    if (!estado.podeResponder) return;
    const op = ev.target.closest('[data-op]');
    if (op) {
      const q = p.item.perguntas[aberto.i];
      if (!q.multiSelect) { proxima(op.dataset.op); return; }
      if (aberto.marcadas.has(op.dataset.op)) aberto.marcadas.delete(op.dataset.op); else aberto.marcadas.add(op.dataset.op);
      op.classList.toggle('marcada');
      return;
    }
    if (a === 'voltar') { aberto.i--; aberto.marcadas = new Set(); desenharDetalhe(); }
    else if (a === 'feito') enviar({ feito: true });
    else if (a === 'permitir' || a === 'negar') enviar({ permitir: a === 'permitir', ...($('nota') ? { nota: $('nota').value.trim() } : {}) });
    else if (a === 'confirmar') { const t = ($('outra')?.value || '').trim() || [...aberto.marcadas].join(', '); if (t) proxima(t); }
  });

  // --- chat: a conversa inteira, ao vivo, como no app -------------------------------------
  const md = (texto) => {
    const div = document.createElement('div');
    div.className = 'md';
    div.innerHTML = window.DOMPurify.sanitize(window.marked.parse(String(texto || ''), { breaks: true }), { ADD_ATTR: ['target'] });
    for (const img of div.querySelectorAll('img')) {
      const src = img.getAttribute('src') || '';
      if (!src.startsWith('/midia/')) { img.replaceWith(document.createTextNode(img.alt || '')); continue; }
      const fig = document.createElement('figure');
      if (src.endsWith('#video')) { const v = document.createElement('video'); v.src = src.slice(0, -6); v.controls = true; v.playsInline = true; v.preload = 'metadata'; fig.append(v); }
      else { const i = document.createElement('img'); i.src = src; i.alt = img.alt || ''; i.loading = 'lazy'; fig.append(i); }
      if (img.alt) { const c = document.createElement('figcaption'); c.textContent = img.alt; fig.append(c); }
      img.replaceWith(fig);
    }
    for (const a of div.querySelectorAll('a')) { a.target = '_blank'; a.rel = 'noopener noreferrer'; }
    return div;
  };
  function noDoItem(it) {
    const el = document.createElement('div');
    el.dataset.chave = `${it.n}-${it.i}`;
    if (it.k === 'eu') {
      el.className = 'msg eu';
      el.innerHTML = `${it.texto ? `<p>${esc(it.texto)}</p>` : ''}${(it.imagens || []).map((u) => `<img src="${esc(u)}" alt="Imagem mandada" loading="lazy">`).join('')}`;
    } else if (it.k === 'claude') {
      el.className = 'msg claude';
      el.append(md(it.texto));
    } else if (it.k === 'ferramenta') {
      el.className = 'msg ferramenta';
      el.innerHTML = `<span class="f-nome">${esc(it.nome)}</span> <span class="f-texto">${esc(it.texto)}</span>${it.codigo && it.codigo !== it.texto ? `<pre class="comando" hidden>${esc(it.codigo)}</pre>` : ''}`;
    } else if (it.k === 'shell') {
      el.className = 'msg shell';
      const situacao = it.estado === 'rodando' ? 'rodando…' : it.tempoEsgotado ? 'parou em 2 minutos' : it.parado ? 'parado' : it.codigo === 0 ? 'terminou bem' : `terminou com código ${it.codigo == null ? '?' : it.codigo}`;
      el.innerHTML = `<p class="rotulo">Comando no computador · <span class="sh-estado">${situacao}</span></p><pre class="comando">$ ${esc(it.comando)}</pre>${it.saida ? `<pre class="comando saida">${esc(it.saida)}</pre>` : ''}${it.erro ? `<pre class="comando saida erro-saida">${esc(it.erro)}</pre>` : ''}`;
    } else if (it.k === 'nota') {
      el.className = 'msg nota'; // resumo do que o Claude escreveu antes de uma ferramenta
      el.textContent = it.texto;
    } else if (it.k === 'aviso') {
      el.className = `msg aviso${it.erro ? ' erro' : ''}`;
      el.textContent = it.texto;
    } else return null;
    return el;
  }
  // O chat fica preso ao fim enquanto você não rola para cima (como no app); imagem que termina
  // de carregar depois também não tira o fim da vista.
  const pertoDoFim = () => innerHeight + scrollY >= document.documentElement.scrollHeight - 160;
  const rolarParaFim = (forcar) => { if (chat && (forcar || chat.fixo)) { chat.fixo = true; requestAnimationFrame(() => scrollTo(0, document.documentElement.scrollHeight)); } };
  addEventListener('scroll', () => { if (chat && tela === 'chat') chat.fixo = pertoDoFim(); }, { passive: true });
  $('chat').addEventListener('load', (ev) => { if (/^(IMG|VIDEO)$/.test(ev.target.tagName)) rolarParaFim(); }, true);
  $('chat').addEventListener('loadedmetadata', (ev) => { if (ev.target.tagName === 'VIDEO') rolarParaFim(); }, true);

  function desenharTopoDoChat() {
    const c = (estado.conversas || []).find((x) => x.id === chat.id) || chat.conversa || {};
    $('chat-nome').textContent = c.titulo || 'Conversa';
    $('chat-situacao').textContent = c.ocupado ? 'trabalhando…' : 'pronta';
    $('chat-situacao').classList.toggle('ativo', !!c.ocupado);
    $('chat-parar').hidden = !(c.ocupado && estado.podeConversar);
    // A caixa: mensagem com "Conversar pelo celular"; "!" com "Rodar comandos pelo celular".
    const permissao = !estado.podeConversar && !estado.podeRodar ? 'Só leitura: ligue "Conversar pelo celular" no app do computador para mandar mensagem daqui.'
      : !estado.podeConversar ? 'Só comandos com "!" (ligue "Conversar pelo celular" no app do computador para mandar mensagem).' : '';
    // Um aviso da última mensagem (erro, "na fila") fica uns segundos antes do de sempre.
    const dica = chat.aviso && chat.aviso.ate > Date.now() ? chat.aviso.texto : permissao;
    $('chat-dica').textContent = dica;
    $('chat-dica').hidden = !dica;
    $('chat-texto').disabled = !estado.podeConversar && !estado.podeRodar;
    $('chat-texto').placeholder = estado.podeConversar ? (estado.podeRodar ? 'Mensagem (ou !comando)' : 'Mensagem') : estado.podeRodar ? '!comando' : 'Só leitura';
    $('chat-foto-rotulo').hidden = !estado.podeConversar;
  }
  function desenharPedidosDoChat() {
    if (!chat) return;
    desenharTopoDoChat();
    const lista = estado.pendencias.filter((p) => p.conversa === chat.id);
    const antes = $('chat-pedidos').innerHTML;
    $('chat-pedidos').innerHTML = lista.map(cartaoPendencia).join('');
    if ($('chat-pedidos').innerHTML !== antes) rolarParaFim();
  }
  function desenharParcial() {
    let el = $('chat-parcial');
    if (!chat.parcial) { if (el) el.remove(); return; }
    if (!el) { el = document.createElement('div'); el.id = 'chat-parcial'; el.className = 'msg claude escrevendo'; }
    el.replaceChildren(md(chat.parcial));
    $('chat-msgs').append(el);
  }
  function aplicar(r) {
    const caixa = $('chat-msgs');
    if (r.refazer) {
      caixa.replaceChildren();
      if (r.maisAntigos) { const p = document.createElement('p'); p.className = 'msg aviso'; p.textContent = 'O começo da conversa fica no app do computador.'; caixa.append(p); }
    }
    for (const it of r.atualizados || []) {
      const velho = caixa.querySelector(`[data-chave="${it.n}-${it.i}"]`);
      const novo = noDoItem(it);
      if (velho && novo) velho.replaceWith(novo);
    }
    const parcialEl = $('chat-parcial');
    for (const it of r.itens || []) { const n = noDoItem(it); if (n) caixa.insertBefore(n, parcialEl); }
    chat.ultimo = r.ultimo; chat.tem = r.tem; chat.v = r.v; chat.parcial = r.parcial || ''; chat.conversa = r.conversa;
    const c = (estado.conversas || []).find((x) => x.id === chat.id);
    if (c && r.conversa) Object.assign(c, r.conversa);
    desenharParcial();
    desenharTopoDoChat();
    // Um pedido novo nesta conversa: a lista de pedidos vem com o próximo /api/estado.
    const ids = (r.pendencias || []).join(',');
    if (ids !== chat.pedidos) { chat.pedidos = ids; atualizar(); }
    rolarParaFim(r.refazer);
  }
  async function seguir(gen) {
    let falhas = 0;
    while (chat && chat.gen === gen) {
      const q = new URLSearchParams({ id: chat.id, depois: String(chat.ultimo || 0), tem: String(chat.tem || 0), ...(chat.v != null ? { v: String(chat.v) } : {}) });
      let r;
      try { r = await api(`/api/conversa?${q}`); } catch { r = null; }
      if (!chat || chat.gen !== gen) return;
      if (!r || r.erro) {
        if (r && r.erro) { $('chat-situacao').textContent = r.erro; return; }
        falhas++;
        $('chat-situacao').textContent = 'Sem ligação com o computador';
        await new Promise((ok) => setTimeout(ok, Math.min(10000, 1000 * falhas)));
        continue;
      }
      falhas = 0;
      aplicar(r);
      if (document.hidden) await new Promise((ok) => document.addEventListener('visibilitychange', ok, { once: true }));
    }
  }
  function abrirConversa(id) {
    const gen = Date.now();
    chat = { id, gen, ultimo: 0, tem: 0, v: null, parcial: '', pedidos: null, anexos: [], fixo: true };
    $('chat-msgs').replaceChildren();
    $('chat-anexos').replaceChildren(); $('chat-anexos').hidden = true;
    mostrar('chat');
    desenharPedidosDoChat();
    seguir(gen);
  }
  function fecharConversa() { chat = null; voltarAoChat = null; mostrar('lista'); desenharLista(); }

  // Foto do celular: reduzida aqui (lado maior 1600 px, JPEG) antes de ir pelo Wi-Fi.
  function reduzir(arquivo) {
    return new Promise((ok, falha) => {
      const url = URL.createObjectURL(arquivo);
      const img = new Image();
      img.onload = () => {
        const f = Math.min(1, 1600 / Math.max(img.width, img.height));
        const cv = document.createElement('canvas');
        cv.width = Math.round(img.width * f); cv.height = Math.round(img.height * f);
        cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
        URL.revokeObjectURL(url);
        const dataUrl = cv.toDataURL('image/jpeg', 0.85);
        ok({ tipo: 'image/jpeg', dados: dataUrl.split(',')[1], dataUrl });
      };
      img.onerror = () => { URL.revokeObjectURL(url); falha(new Error('Não deu para abrir essa imagem.')); };
      img.src = url;
    });
  }
  function desenharAnexos() {
    $('chat-anexos').innerHTML = chat.anexos.map((a, i) => `<span class="anexo"><img src="${a.dataUrl}" alt=""><button type="button" data-tirar="${i}" aria-label="Tirar">✕</button></span>`).join('');
    $('chat-anexos').hidden = !chat.anexos.length;
  }
  $('chat-foto').addEventListener('change', async (ev) => {
    for (const f of [...ev.target.files].slice(0, 6 - chat.anexos.length)) {
      try { chat.anexos.push(await reduzir(f)); } catch (e) { chat.aviso = { texto: e.message, ate: Date.now() + 8000 }; desenharTopoDoChat(); }
    }
    ev.target.value = '';
    desenharAnexos();
  });
  $('chat-anexos').addEventListener('click', (ev) => { const b = ev.target.closest('[data-tirar]'); if (b) { chat.anexos.splice(Number(b.dataset.tirar), 1); desenharAnexos(); } });
  const caixaTexto = $('chat-texto');
  const crescer = () => { caixaTexto.style.height = 'auto'; caixaTexto.style.height = `${Math.min(160, caixaTexto.scrollHeight)}px`; };
  caixaTexto.addEventListener('input', crescer);
  $('chat-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    if (!chat) return;
    const texto = caixaTexto.value.trim();
    const anexos = chat.anexos;
    if (!texto && !anexos.length) return;
    const dica = (t) => { chat.aviso = t ? { texto: t, ate: Date.now() + 8000 } : null; desenharTopoDoChat(); };
    let r;
    if (texto.startsWith('!') && !anexos.length) {
      if (!estado.podeRodar) { dica('Para rodar comandos daqui, ligue "Rodar comandos pelo celular" no app do computador.'); return; }
      const comando = texto.replace(/^!\s*/, '');
      if (!comando) return;
      r = await api('/api/rodar', { comando, conversa: chat.id }).catch(() => ({ erro: 'Não deu para falar com o computador. Ele está no mesmo Wi-Fi?' }));
    } else {
      if (!estado.podeConversar) { dica('Para mandar mensagem daqui, ligue "Conversar pelo celular" no app do computador.'); return; }
      r = await api('/api/mandar', { conversa: chat.id, texto, imagens: anexos.map((a) => ({ tipo: a.tipo, dados: a.dados })) }).catch(() => ({ erro: 'Não deu para falar com o computador. Ele está no mesmo Wi-Fi?' }));
    }
    if (r.erro) { dica(r.erro); return; }
    caixaTexto.value = ''; crescer();
    chat.anexos = []; desenharAnexos();
    dica(r.entregue ? 'O Claude lê no próximo passo, sem parar o que está fazendo.' : r.naFila ? 'Na fila: o Claude está trabalhando, e a mensagem vai quando ele terminar.' : '');
    rolarParaFim(true);
  });
  $('chat-voltar').addEventListener('click', fecharConversa);
  $('chat-parar').addEventListener('click', () => { if (chat) api('/api/interromper', { conversa: chat.id }).catch(() => null); });
  $('chat-pedidos').addEventListener('click', (ev) => { const c = ev.target.closest('[data-id]'); if (c && chat) { voltarAoChat = chat.id; abrir(c.dataset.id); } });
  $('chat-msgs').addEventListener('click', (ev) => { const f = ev.target.closest('.msg.ferramenta'); const pre = f && f.querySelector('pre'); if (pre) pre.hidden = !pre.hidden; });

  // Atualiza a cada poucos segundos com a página à vista; escondida, o aviso vem pelo app ntfy.
  async function atualizar() {
    if (!chave) { mostrar('parear'); return; }
    try {
      estado = await api('/api/estado');
      $('ponto').classList.add('ligado');
      document.documentElement.dataset.theme = estado.tema || 'dark';
      if (tela === 'parear') mostrar('lista');
      if (tela === 'lista') { mostrar('lista'); desenharLista(); }
      else if (tela === 'chat') desenharPedidosDoChat();
      else if (tela === 'detalhe' && aberto && !estado.pendencias.some((x) => x.id === aberto.id)) fechar();
    } catch {
      if (!chave) return;
      $('ponto').classList.remove('ligado');
      $('resumo').textContent = 'Sem ligação com o computador';
    }
  }
  const doQr = /[#&]codigo=(\d{6})/.exec(location.hash);
  if (doQr) history.replaceState(null, '', location.pathname); // o código não fica no histórico
  (doQr ? parear(doQr[1]) : Promise.resolve()).then(atualizar).then(() => {
    const alvo = /[#&]abrir=([^&]+)/.exec(location.hash);
    if (alvo) { history.replaceState(null, '', location.pathname); const id = decodeURIComponent(alvo[1]); if (estado.pendencias.some((x) => x.id === id)) abrir(id); }
  });
  setInterval(() => { if (!document.hidden) atualizar(); }, 3000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) atualizar(); });
})();
