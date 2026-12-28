// Aba Recados: o que os agentes e o orquestrador trocaram (agente → orquestrador
// pelo .orq/bin/orq-recado; orquestrador → agente pelo orq-recado para) e a
// memória de cada projeto (.orq/memoria). Só leitura, fora "Liberar" num
// recado que o freio segurou.
(() => {
  const $ = (id) => document.getElementById(id);
  const R = window.orq.recados;
  if (!R) return; // ponte antiga
  const { esc } = window.orqUtil;
  let recados = [];
  let vezes = [];
  let projetos = [];
  let filtro = '';       // '' = todos os projetos
  let vista = 'recados'; // 'recados' | 'vezes' | 'memoria'

  const ESTADO = { novo: 'esperando o orquestrador', entregue: 'entregue', segurado: 'segurado', recusado: 'recusado',
    aguardando: 'espera você', conferindo: 'conferindo', 'na-fila': 'na fila', rodando: 'rodando', pronto: 'pronto', falhou: 'falhou', negado: 'negado' };
  const TIPO = { pergunta: 'pergunta', aviso: 'aviso', pronto: 'terminou', travado: 'travado', vez: 'passou a vez',
    pedido: 'pedido avulso', resposta: 'resposta', falhou: 'não deu certo', negado: 'negado', externo: 'de outro computador' };
  const ESTADO_VEZ = { aberta: 'aberta', pega: 'pega', recusada: 'recusada' };
  const NOTA = { decisao: 'decisão', falhou: 'não funcionou', onde: 'onde está', aviso: 'aviso' };
  const hora = (ts) => {
    const d = new Date(ts);
    const hoje = new Date().toDateString() === d.toDateString();
    return hoje ? d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
  };
  // --- anexos (imagem e PDF) --------------------------------------------------
  // A miniatura vem do arquivo LOCAL (o processo principal lê, confere pelos
  // bytes e devolve um data:): nunca se carrega o link remoto na tela.
  let canalInfo = { anexoDias: 7, anexoMaxMB: 5 };
  const miniaturas = new Map(); // "id/índice" → data: (ou '' quando não deu para mostrar)
  const tamanho = (b) => (b < 1024 ? `${b} B` : b < 1048576 ? `${Math.round(b / 102.4) / 10} KB` : `${Math.round(b / 104857.6) / 10} MB`);
  const ehImg = (t) => t === 'png' || t === 'jpg' || t === 'webp';
  function figura(chave, id, i, nome, tipo, bytes, caminho) {
    if (ehImg(tipo)) {
      const dado = miniaturas.get(chave);
      return `<figure class="recado-anexo"><img class="recado-miniatura" data-rc-img="${esc(chave)}" data-rc-id="${esc(id)}" data-rc-i="${i}" alt="" ${dado ? `src="${esc(dado)}"` : 'hidden'}>
        <figcaption><span data-sem-traducao>${esc(nome)}</span> · <span data-sem-traducao>${esc(tamanho(bytes || 0))}</span>${dado === '' ? ' · <span>não deu para mostrar a imagem</span>' : ''}</figcaption></figure>`;
    }
    return `<div class="recado-anexo recado-anexo-pdf"><span aria-hidden="true">📄</span> <span data-sem-traducao>${esc(nome)}</span> · <span data-sem-traducao>${esc(tamanho(bytes || 0))}</span>
      ${caminho ? `<button type="button" class="botao-texto" data-rc-abrir="${esc(caminho)}">Abrir no explorador</button>` : ''}</div>`;
  }
  function aviso() {
    const d = canalInfo.anexoDias;
    return `<div class="recado-aviso-anexo" role="alert"><strong>${d === 1 ? 'Quem tiver o link abre por 1 dia: não mande print com senha, token ou dado pessoal ou de cliente; recorte a tela antes.' : `Quem tiver o link abre por ${d} dias: não mande print com senha, token ou dado pessoal ou de cliente; recorte a tela antes.`}</strong>
      <span class="nota">${`Cada arquivo pode ter até ${canalInfo.anexoMaxMB} MB. Das imagens, o app tira os metadados (EXIF, GPS, texto); o PDF vai como está.`}</span></div>`;
  }
  function blocoAnexos(r) {
    let h = '';
    if (r.anexos && r.anexos.length && (r.copiaApagada || r.estado === 'entregue')) {
      // Já saiu: a cópia de envio foi apagada, o registro guarda nome, tamanho e hash. Sem miniatura.
      h += `<div class="nota recado-motivo recado-anexos-enviados">${r.anexos.map((x) => `<div><span>enviado:</span> <span data-sem-traducao>${esc(x.nome)} · ${esc(tamanho(x.bytes || 0))}</span></div>`).join('')}</div>`;
    } else if (r.anexos && r.anexos.length) {
      h += `<div class="recado-anexos">${r.anexos.map((x, i) => figura(`${r.id}/${i}`, r.id, i, x.nome, x.tipo, x.bytes, x.arquivo)).join('')}</div>`;
      if (r.estado === 'aguardando') h += aviso();
    }
    const x = r.anexo;
    if (x) {
      if (x.estado === 'baixando') h += `<div class="nota recado-motivo">Baixando o anexo <span data-sem-traducao>${esc(x.nome)}</span>…</div>`;
      else if (x.estado === 'ok') h += `<div class="recado-anexos">${figura(`${r.id}/r`, r.id, 'r', x.nome, x.tipo, x.bytes, x.caminho)}</div>`;
      else h += `<div class="nota recado-motivo recado-anexo-falha"><span>Anexo que não chegou:</span> <span data-sem-traducao>${esc(x.nome)}</span> — <span>${esc(x.erro || 'não foi baixado')}</span></div>`;
    }
    return h;
  }
  // Preenche as miniaturas que ainda não foram lidas (uma vez por imagem).
  function preencherMiniaturas() {
    for (const img of document.querySelectorAll('#aba-recados img[data-rc-img]')) {
      const chave = img.dataset.rcImg;
      if (miniaturas.has(chave) || img.dataset.rcPedido) continue;
      img.dataset.rcPedido = '1';
      const i = img.dataset.rcI === 'r' ? 'r' : Number(img.dataset.rcI);
      R.anexo(img.dataset.rcId, i === 'r' ? null : i).then((r) => {
        miniaturas.set(chave, (r && r.dataUrl) || '');
        for (const el of document.querySelectorAll('#aba-recados img[data-rc-img]')) {
          if (el.dataset.rcImg !== chave) continue;
          if (r && r.dataUrl) { el.src = r.dataUrl; el.hidden = false; } else desenhar();
        }
      }).catch(() => { miniaturas.set(chave, ''); });
    }
  }
  const alvoDo = (r) => r.de.alvo || r.para.alvo || '';
  const quem = (x) => (x.tipo === 'orquestrador' ? 'Orquestrador' : x.tipo === 'usuario' ? 'Você' : x.nome || x.alvo || x.caixa);
  // Orquestrador e Você são rótulos (traduzidos); nome de agente ou contato é dado.
  const dado = (x) => (x.tipo === 'orquestrador' || x.tipo === 'usuario' ? '' : ' data-sem-traducao');

  function desenharContador() {
    const n = recados.filter((r) => r.estado === 'segurado' || r.estado === 'aguardando').length;
    const el = $('n-recados-atencao');
    el.hidden = !n;
    el.textContent = n ? String(n) : '';
    el.title = n ? `${n} recado(s) ou pedido(s) esperando você` : '';
  }

  function desenharProjetos() {
    const contagem = new Map();
    for (const r of recados) contagem.set(alvoDo(r), (contagem.get(alvoDo(r)) || 0) + 1);
    const lista = projetos.filter((p) => contagem.get(p.alvo) || p.notas);
    $('recados-projetos').innerHTML = [`<button type="button" class="item-repertorio${filtro ? '' : ' ativo'}" data-rc-projeto=""><span class="nome">Todos</span><span class="contador">${recados.length}</span></button>`,
      ...lista.map((p) => `<button type="button" class="item-repertorio${filtro === p.alvo ? ' ativo' : ''}" data-rc-projeto="${esc(p.alvo)}" title="${esc(`${contagem.get(p.alvo) || 0} recado(s), ${p.notas} nota(s) na memória`)}"><span class="nome" data-sem-traducao>${esc(p.alvo)}</span><span class="contador">${contagem.get(p.alvo) || 0} · ${p.notas}</span></button>`),
    ].join('') + (lista.length ? '' : '<p class="nota">Nenhum projeto com recado ou memória ainda.</p>');
  }

  // O que espera o usuário fica em cima (de qualquer projeto, mesmo com filtro): em
  // "Para aprovar", o que pede o sim dele; em "Segurados pelo app", o que o freio
  // segurou. Embaixo, todos os outros. É o mesmo que o número da aba conta: o segurado
  // ficava no meio da lista, na ordem da hora, e o número apontava para um recado que
  // a pessoa não achava (relato de 26/11: era o 145º da lista).
  function desenharLinha() {
    const aprovar = recados.filter((r) => r.estado === 'aguardando').slice().reverse();
    const segurados = recados.filter((r) => r.estado === 'segurado').slice().reverse();
    const lista = recados.filter((r) => r.estado !== 'aguardando' && r.estado !== 'segurado' && (!filtro || alvoDo(r) === filtro)).slice().reverse();
    $('recados-aprovar').hidden = !aprovar.length && !segurados.length;
    $('recados-aprovar-titulo').hidden = !aprovar.length;
    $('recados-aprovar-linha').hidden = !aprovar.length;
    $('recados-aprovar-linha').innerHTML = aprovar.map(itemRecado).join('');
    $('recados-segurados-titulo').hidden = !segurados.length;
    $('recados-segurados-linha').hidden = !segurados.length;
    $('recados-segurados-linha').innerHTML = segurados.map(itemRecado).join('');
    $('recados-dica').textContent = lista.length || aprovar.length || segurados.length ? ''
      : 'Nenhum recado ainda. Os agentes do app falam com o orquestrador por .orq/bin/orq-recado enviar; o orquestrador responde com orq-recado para <projeto>.';
    $('recados-linha').innerHTML = lista.map(itemRecado).join('');
    preencherMiniaturas();
  }
  // Recado para fora que foi negado (pedido de 23/11: "neguei sem querer"): "Enviar mesmo assim…"
  // abre uma confirmação no próprio item, e só o clique de verdade em "Enviar" manda. Aparece no
  // recado e no aviso que o orquestrador recebeu sobre ele, por 7 dias (o motor confere de novo).
  const PRAZO_VOLTAR_ATRAS = 7 * 24 * 60 * 60 * 1000;
  const confirmandoVolta = new Set(); // ids dos itens com a confirmação aberta
  function blocoVoltarAtras(r) {
    const original = r.canal && r.para.tipo === 'externo' ? r : (r.tipo === 'negado' && r.envio ? recados.find((x) => x.id === r.envio) : null);
    if (!original) return '';
    if (original.voltouAtras) return `<div class="nota recado-motivo">${r === original ? 'Você tinha negado e voltou atrás: este recado saiu depois.' : 'Você voltou atrás depois: o recado saiu.'}</div>`;
    if (original.estado !== 'negado' || Date.now() - original.ts > PRAZO_VOLTAR_ATRAS) return '';
    if (confirmandoVolta.has(r.id)) {
      return `<div class="pedido-decidir recado-voltar-confirma" role="group" aria-label="Confirmar o envio">
        <span><span>Este recado vai sair deste computador para</span> <strong data-sem-traducao>${esc(original.para.nome)}</strong><span>. Enviar agora?</span></span>
        <div class="acoes"><button type="button" class="botao secundario" data-rc-voltar-cancelar="${esc(r.id)}">Cancelar</button>
        <button type="button" class="botao primario" data-rc-voltar-enviar="${esc(original.id)}" data-rc-item="${esc(r.id)}">Enviar</button></div></div>`;
    }
    return `<button type="button" class="botao-texto recado-voltar" data-rc-voltar="${esc(r.id)}">Enviar mesmo assim…</button>`;
  }
  const CLASSE = { ciente: 'ciente', informacao: 'informação', pedido: 'pedido', decisao: 'decisão' };
  // O que a pessoa digitou num recado esperando aprovação (texto editado e motivo) sobrevive ao
  // redesenho da lista, que acontece sempre que chega um recado novo.
  const digitado = new Map(); // "texto:<id>" | "nota:<id>" → valor
  const valor = (chave, padrao = '') => (digitado.has(chave) ? digitado.get(chave) : padrao);
  const editando = new Set(); // recados para fora com o texto liberado para editar ("Editar")
  const negando = new Set(); // recados para fora com o campo do porquê aberto ("Não enviar")
  function itemRecado(r) {
    return `<li class="recado recado-${esc(r.estado)} recado-tipo-${esc(r.tipo)}" data-id="${esc(r.id)}">
      <div class="recado-topo"><span class="recado-de"${dado(r.de)}>${esc(quem(r.de))}</span><span class="recado-seta">→</span><span class="recado-para"${dado(r.para)}${r.para.caixa ? ` title="${esc(r.para.caixa)}"` : ''}>${esc(quem(r.para))}</span>
        <span class="recado-projeto" data-sem-traducao>${esc(alvoDo(r))}</span>
        <span class="selo recado-selo-tipo">${esc(TIPO[r.tipo] || r.tipo)}</span>
        ${r.de.tipo === 'externo' ? '<span class="selo recado-selo-nao-verificado" title="O nome de quem mandou vem de uma etiqueta que qualquer um que escreve na sua caixa pode pôr: o app não confirma o remetente">não verificado</span>' : ''}
        ${r.confiavel ? '<span class="selo" title="Entrou direto porque você marcou este contato como de confiança nas Configurações">contato de confiança</span>' : ''}
        ${r.canal && r.classe ? `<span class="selo recado-selo-classe">${esc(CLASSE[r.classe] || r.classe)}</span>` : ''}
        <span class="selo recado-selo-estado">${esc(ESTADO[r.estado] || r.estado)}</span>
        <span class="recado-hora">${esc(hora(r.ts))}</span></div>
      ${r.canal && r.titulo ? `<div class="recado-titulo" data-sem-traducao><strong>${esc(r.titulo)}</strong></div>` : ''}
      ${r.estado === 'aguardando' && r.canal && editando.has(r.id) ? '' : `<div class="recado-texto" data-sem-traducao>${esc(r.texto)}</div>`}
      ${blocoAnexos(r)}
      ${r.motivo ? `<div class="nota recado-motivo">${esc(r.motivo)}</div>` : ''}
      ${r.tipo === 'pedido' ? `<div class="nota recado-motivo">${r.escrever ? 'Pode escrever na pasta do projeto' : 'Só leitura'}${r.modelo ? ` · modelo ${esc(r.modelo)}` : ''}${r.nota ? ` · sua orientação: <span data-sem-traducao>${esc(r.nota)}</span>` : ''}</div>` : ''}
      ${r.tipo === 'pedido' && r.arquivos && r.arquivos.length ? `<div class="recado-texto pedido-arquivos"><strong>Arquivos:</strong> <span data-sem-traducao>${r.arquivos.map(esc).join(', ')}</span></div>` : ''}
      ${r.tipo === 'pedido' && r.erro ? `<div class="nota recado-motivo">${esc(r.erro)}</div>` : ''}
      ${r.estado === 'segurado' ? `<button type="button" class="botao-texto" data-rc-liberar="${esc(r.id)}">${r.para.tipo === 'orquestrador' ? 'Liberar para o orquestrador' : 'Liberar para o agente'}</button>` : ''}
      ${r.estado === 'aguardando' && r.canal ? `<div class="pedido-decidir aprovacao-recado">
        ${editando.has(r.id) ? `<textarea class="campo-config texto-aprovacao-editavel" rows="5" maxlength="20000" data-rc-texto="${esc(r.id)}" aria-label="Texto do recado" data-sem-traducao>${esc(valor(`texto:${r.id}`, r.texto))}</textarea>` : ''}
        ${negando.has(r.id) ? `<div class="nao-enviar-painel"><textarea class="campo-config" rows="2" maxlength="2000" data-rc-nota="${esc(r.id)}" placeholder="Por que não enviar? (opcional): vai para o orquestrador" aria-label="Por que não enviar? (opcional)">${esc(valor(`nota:${r.id}`))}</textarea>
          <div class="acoes"><button type="button" class="botao-texto" data-rc-cancelar-nao="${esc(r.id)}">Cancelar</button><button type="button" class="botao perigo" data-rc-decidir="${esc(r.id)}" data-aprovar="0">${valor(`nota:${r.id}`).trim() ? 'Não enviar' : 'Não enviar, sem motivo'}</button></div></div>`
    : `<div class="acoes"><button type="button" class="botao secundario" data-rc-editar="${esc(r.id)}">${editando.has(r.id) ? 'Desfazer edição' : 'Editar'}</button><button type="button" class="botao primario" data-rc-decidir="${esc(r.id)}" data-aprovar="1"><span>Enviar para</span> <span data-sem-traducao>${esc(r.para.nome || '')}</span></button>
          <button type="button" class="botao secundario" data-rc-nao="${esc(r.id)}">Não enviar</button></div>`}</div>`
    : r.estado === 'aguardando' ? `<div class="pedido-decidir">
        <textarea class="campo-config" rows="2" maxlength="2000" data-rc-nota="${esc(r.id)}" placeholder="Orientação ou motivo (opcional): vai junto da sua resposta" aria-label="Orientação ou motivo (opcional)">${esc(valor(`nota:${r.id}`))}</textarea>
        <div class="acoes"><button type="button" class="botao secundario" data-rc-decidir="${esc(r.id)}" data-aprovar="0">Negar</button>
        <button type="button" class="botao primario" data-rc-decidir="${esc(r.id)}" data-aprovar="1">Aprovar</button></div></div>` : ''}
      ${r.semAprovacao ? '<div class="nota recado-motivo">Saiu sem aprovação, pela regra que você escolheu.</div>' : ''}
      ${blocoVoltarAtras(r)}
    </li>`;
  }

  function desenharVezes() {
    const lista = vezes.filter((v) => !filtro || v.de.alvo === filtro || (v.pegaPor && v.pegaPor.alvo === filtro)).slice().reverse();
    $('vezes-linha').innerHTML = lista.length ? lista.map((v) => `<li class="recado vez vez-${esc(v.estado)}" data-id="${esc(v.id)}">
      <div class="recado-topo"><span class="recado-de" data-sem-traducao>${esc(v.de.nome)}</span><span class="recado-seta">→</span><span class="recado-para" data-sem-traducao>${esc(v.pegaPor ? v.pegaPor.nome : (v.para || 'qualquer agente'))}</span>
        <span class="recado-projeto" data-sem-traducao>${esc(v.de.alvo)}</span>
        <span class="selo recado-selo-estado">${esc(ESTADO_VEZ[v.estado] || v.estado)}</span>
        <span class="recado-hora">${esc(hora(v.ts))}</span></div>
      <div class="recado-texto" data-sem-traducao>${esc(v.texto)}</div>
      ${v.falta ? `<div class="recado-texto vez-falta"><strong>Falta:</strong> <span data-sem-traducao>${esc(v.falta)}</span></div>` : ''}
      ${v.falhou ? `<div class="recado-texto vez-falhou"><strong>Não funcionou:</strong> <span data-sem-traducao>${esc(v.falhou)}</span></div>` : ''}
      ${v.motivo ? `<div class="nota recado-motivo">${esc(v.motivo)}</div>` : ''}
    </li>`).join('')
      : '<p class="nota">Nenhuma vez passada ainda. Um agente passa a vez com .orq/bin/orq-recado passar; outro pega com pegar &lt;id&gt;.</p>';
  }

  async function desenharMemoria() {
    if (!filtro) {
      $('memoria-notas').innerHTML = '<p class="nota">Escolha um projeto à esquerda para ver a memória dele.</p>';
      return;
    }
    const termo = $('filtro-memoria').value.trim().toLowerCase();
    const notas = (await R.memoria(filtro)).filter((n) => !termo || `${n.titulo} ${n.texto}`.toLowerCase().includes(termo));
    $('memoria-notas').innerHTML = notas.length ? notas.map((n) => `<li class="memoria-nota memoria-${esc(n.tipo)}">
      <div class="recado-topo"><span class="selo">${esc(NOTA[n.tipo] || n.tipo)}</span><strong data-sem-traducao>${esc(n.titulo)}</strong><span class="recado-hora">${esc(n.quando)} · ${esc(n.autor)}${n.origem ? ` · <span data-sem-traducao>${esc(n.origem)}</span>` : ''}</span></div>
      <div class="recado-texto" data-sem-traducao>${esc(n.texto)}</div></li>`).join('')
      : `<p class="nota">${termo ? 'Nenhuma nota com esse termo.' : 'A memória deste projeto ainda está vazia. Os agentes gravam com .orq/bin/orq-recado lembrar; o orquestrador, com orq-recado lembrar <projeto>.'}</p>`;
  }

  function desenhar() {
    desenharContador();
    desenharProjetos();
    document.querySelectorAll('[data-rc-aba]').forEach((b) => b.classList.toggle('ativa', b.dataset.rcAba === vista));
    $('recados-linha').hidden = vista !== 'recados';
    $('recados-dica').hidden = vista !== 'recados';
    if (vista !== 'recados') $('recados-aprovar').hidden = true;
    $('vezes-linha').hidden = vista !== 'vezes';
    $('recados-memoria').hidden = vista !== 'memoria';
    if (vista === 'recados') desenharLinha(); else if (vista === 'vezes') desenharVezes(); else desenharMemoria();
  }

  async function carregar() {
    [recados, projetos, vezes] = await Promise.all([R.lista(), R.projetos(), R.vezes ? R.vezes() : []]);
    try { const c = window.orq.canal && await window.orq.canal.estado(); if (c && c.anexoDias) canalInfo = { anexoDias: c.anexoDias, anexoMaxMB: c.anexoMaxMB }; } catch { /* fica o padrão */ }
    desenhar();
  }

  $('aba-recados').addEventListener('click', async (ev) => {
    const p = ev.target.closest('[data-rc-projeto]');
    if (p) { filtro = p.dataset.rcProjeto; desenhar(); return; }
    const a = ev.target.closest('[data-rc-aba]');
    if (a) { vista = a.dataset.rcAba; desenhar(); return; }
    const ed = ev.target.closest('[data-rc-editar]');
    if (ed) {
      const id = ed.dataset.rcEditar;
      if (editando.has(id)) { editando.delete(id); digitado.delete(`texto:${id}`); } else editando.add(id);
      desenhar();
      const t = document.querySelector(`[data-rc-texto="${CSS.escape(id)}"]`);
      if (t) t.focus();
      return;
    }
    const nao = ev.target.closest('[data-rc-nao]');
    if (nao) { negando.add(nao.dataset.rcNao); desenhar(); const n = document.querySelector(`[data-rc-nota="${CSS.escape(nao.dataset.rcNao)}"]`); if (n) n.focus(); return; }
    const can = ev.target.closest('[data-rc-cancelar-nao]');
    if (can) { negando.delete(can.dataset.rcCancelarNao); desenhar(); return; }
    const d = ev.target.closest('[data-rc-decidir]');
    if (d) {
      const id = d.dataset.rcDecidir;
      const campo = document.querySelector(`[data-rc-nota="${CSS.escape(id)}"]`);
      const texto = editando.has(id) ? document.querySelector(`[data-rc-texto="${CSS.escape(id)}"]`) : null; // só vai texto se a pessoa editou
      const aprovar = d.dataset.aprovar === '1';
      if (aprovar && texto && !texto.value.trim()) { d.closest('.pedido-decidir').insertAdjacentHTML('beforeend', '<p class="nota recado-motivo">O recado ficou vazio: escreva o que vai sair, ou use “Não enviar”.</p>'); return; }
      d.disabled = true;
      const r = await R.decidir(id, aprovar, campo ? campo.value : '', aprovar && texto ? texto.value : undefined);
      if (r && r.erro) { d.disabled = false; d.textContent = r.erro; return; }
      digitado.delete(`texto:${id}`); digitado.delete(`nota:${id}`); editando.delete(id); negando.delete(id);
      await carregar();
      return;
    }
    const vo = ev.target.closest('[data-rc-voltar]');
    if (vo) {
      confirmandoVolta.add(vo.dataset.rcVoltar);
      desenharLinha();
      const enviar = document.querySelector(`[data-rc-item="${CSS.escape(vo.dataset.rcVoltar)}"]`);
      if (enviar) enviar.focus();
      return;
    }
    const vc = ev.target.closest('[data-rc-voltar-cancelar]');
    if (vc) { confirmandoVolta.delete(vc.dataset.rcVoltarCancelar); desenharLinha(); return; }
    const ve = ev.target.closest('[data-rc-voltar-enviar]');
    if (ve) {
      if (!ev.isTrusted) return; // só o clique de verdade manda para fora
      ve.disabled = true;
      const r = await R.voltarAtras(ve.dataset.rcVoltarEnviar);
      if (r && r.erro) { ve.disabled = false; ve.textContent = r.erro; return; }
      confirmandoVolta.delete(ve.dataset.rcItem);
      await carregar();
      return;
    }
    if (ev.target.closest('#recados-abrir-anexos')) { await R.pastaAnexos(); return; }
    const ab = ev.target.closest('[data-rc-abrir]');
    if (ab) { window.orq.abrirCaminho(ab.dataset.rcAbrir); return; }
    const l = ev.target.closest('[data-rc-liberar]');
    if (l) {
      l.disabled = true;
      const r = await R.liberar(l.dataset.rcLiberar);
      if (r && r.erro) { l.disabled = false; l.textContent = r.erro; }
      await carregar();
    }
  });
  $('filtro-memoria').addEventListener('input', () => desenharMemoria());
  $('aba-recados').addEventListener('input', (ev) => {
    const t = ev.target.closest('[data-rc-texto]'), n = ev.target.closest('[data-rc-nota]');
    if (t) digitado.set(`texto:${t.dataset.rcTexto}`, t.value);
    if (n) {
      digitado.set(`nota:${n.dataset.rcNota}`, n.value);
      const b = n.closest('.nao-enviar-painel') && n.closest('.nao-enviar-painel').querySelector('[data-aprovar="0"]');
      if (b) b.textContent = n.value.trim() ? 'Não enviar' : 'Não enviar, sem motivo';
    }
  });
  document.querySelector('[data-aba="aba-recados"]').addEventListener('click', () => carregar());
  R.aoMudar((l) => { recados = l; Promise.all([R.projetos(), R.vezes ? R.vezes() : []]).then(([p, v]) => { projetos = p; vezes = v; desenhar(); }); });
  carregar();
  if (window.orq.teste) window.__orqRecados = { carregar, estado: () => ({ recados, vezes, projetos, filtro, vista }) };
})();
