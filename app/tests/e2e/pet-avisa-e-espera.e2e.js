// Área: pet (o bichinho na área de trabalho trazendo uma mensagem)
// Pedido de 2026-12-07: a pergunta se abria sozinha quando ele chegava, pegava o teclado de quem
// estava escrevendo em outra janela e ficava debaixo do mouse (um clique sem querer respondia).
// Agora ele chega, fica pulando com o aviso e só abre com o clique da pessoa nele.
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const fs = require('fs');
const readline = require('readline');
const { spawn } = require('child_process');
const { pastaTemporaria } = require('../temporarias');
const { CLICAR, ABRIR } = require('./pet-ajudante');

test('bichinho com mensagem: avisa pulando, não abre sozinho e só o clique nele abre', { skip: !process.env.DISPLAY && 'sem tela (DISPLAY) para o modo X11' }, async (t) => {
  const env = { ...process.env, ORQ_PET_TESTE: '1', HOME: pastaTemporaria('orq-tela-') };
  delete env.WAYLAND_DISPLAY;
  const p = spawn(process.env.ORQ_ELECTRON, [path.join(__dirname, '../../pet/main.js'), '--ozone-platform=x11'], { stdio: ['pipe', 'pipe', 'ignore'], env });
  t.after(() => p.kill());
  const recebidas = [];
  readline.createInterface({ input: p.stdout }).on('line', (l) => { try { recebidas.push(JSON.parse(l)); } catch { /* outra saída */ } });
  const manda = (m) => p.stdin.write(JSON.stringify(m) + '\n');
  const dorme = (ms) => new Promise((x) => setTimeout(x, ms));
  const espera = async (fn, ms = 10000) => { for (let i = 0; i < ms / 50; i++) { const r = recebidas.find(fn); if (r) return r; await dorme(50); } throw new Error(`não chegou: ${fn}`); };
  const js = async (codigo) => { const i = recebidas.length; manda({ t: 'js', codigo }); const r = await espera((m, k) => k >= i && m.t === 'js'); assert.ok(!r.erro, r.erro); return r.r; };
  const estado = async () => { const i = recebidas.length; manda({ t: 'estado' }); return espera((m, k) => k >= i && m.t === 'estado'); };
  const modo = async (qual) => { for (let i = 0; i < 150; i++) { if ((await estado()).modo === qual) return true; await dorme(100); } return false; };
  const ate = async (codigo) => { for (let i = 0; i < 100; i++) { if (await js(codigo)) return true; await dorme(100); } throw new Error(`não aconteceu: ${codigo}`); };
  const foto = async (nome) => { if (!process.env.ORQ_FOTOS) return; const i = recebidas.length; manda({ t: 'print-tela' }); fs.writeFileSync(path.join(process.env.ORQ_FOTOS, nome), Buffer.from((await espera((m, k) => k >= i && m.t === 'print')).png, 'base64'), { flag: 'wx' }); };
  const AVISANDO = "document.getElementById('pet').classList.contains('avisando')";
  const bolha = () => js("document.getElementById('bolha').hidden ? '' : document.getElementById('bolha').innerText.replace(/\\s+/g, ' ').trim()");
  const aberta = () => js("!document.getElementById('pergunta').hidden");
  const corpo = () => js("document.getElementById('pg-corpo').innerText");
  const respostas = () => recebidas.filter((m) => m.t === 'responder').length;
  const TEXTO = 'O orquestrador tem uma pergunta para você';
  const pergunta = (n) => manda({ t: 'pendencia', texto: TEXTO, total: 1, conversa: 'orquestrador', id: `c:${n}`, item: { tipo: 'pergunta', quem: 'O orquestrador', reqId: n, perguntas: [{ question: `Pergunta ${n}?`, options: [{ label: 'Sim' }, { label: 'Não' }] }] } });
  await espera((m) => m.t === 'iniciado', 20000);
  manda({ t: 'visual', visual: { especie: 'bicho', cor: 'azul', itens: { cabeca: 'mago' } }, tema: 'dark' });

  await t.test('chega, fica parado no lugar pulando com o aviso, e nada se abre', async () => {
    pergunta('1');
    assert.ok(await modo('parado'));
    await ate(AVISANDO);
    await dorme(400);
    await foto('1-avisando.png');
    const antes = (await estado()).pos;
    await dorme(6000); // o passeio começaria em até 4 s
    const e = await estado();
    assert.deepStrictEqual([await aberta(), e.conversaAberta, e.tam.w], [false, false, 280], 'nada abriu (abrir é o que pegava o teclado)');
    assert.deepStrictEqual(e.pos, antes, 'continua no mesmo lugar');
    assert.strictEqual(await bolha(), `${TEXTO} Clique em mim para abrir`);
    assert.strictEqual(await js("document.querySelectorAll('#bolha button').length"), 0, 'nenhum botão para apertar sem querer');
    assert.match(await js("getComputedStyle(document.querySelector('#pet .pet-vira')).animationName"), /aj-avisa/);
  });

  await t.test('clicar no balão ou arrastar o bichinho não abre', async () => {
    await js("document.getElementById('bolha').click(); 1");
    await js("(() => { const p = document.getElementById('pet'); const e = (t, x) => p.dispatchEvent(new PointerEvent(t, { button: 0, pointerId: 1, screenX: x, screenY: 5 })); e('pointerdown', 5); e('pointermove', 40); e('pointerup', 40); return 1; })()");
    assert.strictEqual(await aberta(), false);
    await ate(`${AVISANDO} && /Clique em mim/.test(document.getElementById('bolha').innerText)`);
  });

  await t.test('o clique nele abre; o segundo clique de um clique duplo não responde nem abre a conversa', async () => {
    await js(`${CLICAR}; ${CLICAR}; document.getElementById('pet').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); document.querySelector('[data-op="Sim"]').click(); 1`);
    assert.deepStrictEqual([await aberta(), await js("document.getElementById('conversa').hidden"), await js(AVISANDO), await bolha()], [true, true, false, '']);
    assert.match(await corpo(), /Pergunta 1\?/);
    assert.strictEqual(respostas(), 0, 'nenhuma resposta saiu');
    pergunta('1'); // o mesmo aviso de novo: já está aberta, não entra na espera
    await dorme(200);
    assert.strictEqual(await js("document.querySelector('#pg-quem').textContent"), 'O orquestrador');
    assert.strictEqual((await estado()).conversaAberta, true);
    await dorme(600);
    await foto('2-aberta.png');
  });

  await t.test('outra chega com a primeira aberta: não atropela; fechada a primeira, ele avisa da outra', async () => {
    await js("document.getElementById('pg-outra').value = 'pela metade'; 1");
    pergunta('2');
    await dorme(400);
    assert.match(await corpo(), /Pergunta 1\?/);
    assert.strictEqual(await js("document.getElementById('pg-outra').value"), 'pela metade');
    assert.strictEqual(await js(AVISANDO), false);
    await js("document.getElementById('pg-fechar').click(); 1");
    await ate(AVISANDO);
    await ate(ABRIR);
    assert.match(await corpo(), /Pergunta 2\?/);
    await js("document.querySelector('[data-op=\"Não\"]').click(); 1");
    assert.deepStrictEqual((await espera((m) => m.t === 'responder')).respostas, { 'Pergunta 2?': 'Não' });
    manda({ t: 'respondido', ok: true });
    assert.ok(await modo('escondido'), 'sem mais nada, vai embora');
  });

  await t.test('resolvida no app enquanto ele espera: para de avisar e vai embora', async () => {
    pergunta('3');
    await ate(AVISANDO);
    manda({ t: 'resolvida' });
    await ate(`!${AVISANDO}`);
    assert.ok(await modo('escondido'));
    await ate("document.getElementById('bolha').hidden"); // o "Tchau!" dura 0,9 s e, com a máquina ocupada, some logo depois da janela
  });

  await t.test('a pessoa foi ao app: o aviso sai de cena', async () => {
    pergunta('4');
    await ate(AVISANDO);
    manda({ t: 'noApp' });
    assert.ok(await modo('escondido'));
    assert.strictEqual(await js(AVISANDO), false);
  });

  await t.test('a pergunta da reunião e a mensagem convivem: "Agora não" não leva a mensagem junto', async () => {
    manda({ t: 'reuniao', estado: { gravando: false, processando: [], evento: 'detectada', nome: 'o navegador' } });
    assert.ok(await modo('parado'));
    await ate("!!document.querySelector('#bolha [data-acao=depois]')");
    pergunta('5');
    await ate(AVISANDO);
    assert.match(await bolha(), /Quer gravar\?/, 'a pergunta da reunião continua lá');
    await js("document.querySelector('#bolha [data-acao=depois]').click(); 1");
    assert.strictEqual(await bolha(), `${TEXTO} Clique em mim para abrir`);
    await dorme(1500);
    assert.strictEqual((await estado()).modo, 'parado');
    await ate(ABRIR);
    await js("document.getElementById('pg-fechar').click(); 1");
    assert.ok(await modo('escondido'));
  });

  await t.test('resposta do ajudante com a conversa fechada: avisa e espera; com ele fora, fica guardada', async () => {
    manda({ t: 'chamar' });
    await ate("!document.getElementById('conversa').hidden");
    await js("document.getElementById('fechar').click(); 1");
    manda({ t: 'resposta', texto: 'São 42.' });
    await ate(AVISANDO);
    assert.strictEqual((await estado()).conversaAberta, false);
    assert.strictEqual(await bolha(), 'Tenho a resposta da sua pergunta Clique em mim para abrir');
    await js(CLICAR);
    assert.match(await js("document.getElementById('conversa').hidden ? '' : document.getElementById('resposta').innerText"), /São 42\./);
    manda({ t: 'sumir' });
    assert.ok(await modo('escondido'));
    manda({ t: 'resposta', texto: 'E mais 7.' });
    await dorme(300);
    assert.strictEqual((await estado()).conversaAberta, false, 'escondido, não fica "com a conversa aberta" (o atalho parava de responder)');
    manda({ t: 'chamar' });
    await ate("!document.getElementById('conversa').hidden && /E mais 7/.test(document.getElementById('resposta').innerText)");
    manda({ t: 'sumir' });
    assert.ok(await modo('escondido'));
  });

  for (const especie of ['gatinho', 'pinguim', 'passarinho', 'sapinho', 'gosma', 'cogumelo', 'fantasma', 'nuvem']) {
    await t.test(`pula e acena também: ${especie}`, async () => {
      manda({ t: 'visual', visual: { especie, cor: 'azul', itens: {} }, tema: 'dark' });
      pergunta(especie);
      await ate(`${AVISANDO} && document.getElementById('pet').dataset.especie === '${especie}'`);
      assert.ok(await modo('parado'));
      await ate("getComputedStyle(document.querySelector('#pet .pet-vira')).animationName === 'aj-avisa'");
      const braco = (q) => js(`getComputedStyle(document.querySelector('#pet .braco-${q}')).animationName`);
      assert.strictEqual(await braco('d'), especie === 'passarinho' ? 'aj-asa-d' : 'acenar');
      if (especie !== 'gatinho') return;
      // Gravando, a câmera está na mão direita: acena com a esquerda.
      manda({ t: 'reuniao', estado: { gravando: true, inicio: Date.now(), prints: 0, marcas: 0, printsLigados: true, processando: [] } });
      await ate("document.getElementById('pet').classList.contains('gravando')");
      assert.deepStrictEqual([await braco('e'), await braco('d')], ['aj-acena-e', 'aj-filma']);
      manda({ t: 'reuniao', estado: { gravando: false, processando: [] } });
      await ate("!document.getElementById('pet').classList.contains('gravando')");
    });
  }
});
