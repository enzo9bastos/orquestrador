// Grava um arquivo de estado do app (JSON) sem risco de perder o que já estava lá.
//
// Arquivo temporário + rename: cair (ou o disco encher) no meio da gravação não deixa o
// arquivo cortado. E, se o que está no disco já não serve (JSON inválido ou de outro
// formato), quem leu viu "vazio": antes de gravar por cima, o original é copiado ao lado
// (.estragado-<data>), para ainda dar para recuperar à mão.
const fs = require('fs');
const path = require('path');

const ehObjeto = (d) => !!d && typeof d === 'object' && !Array.isArray(d);

// valido(dado): o que está no disco tem o formato esperado? modo: permissão do arquivo.
function gravarJson(arq, dado, { valido = ehObjeto, espacos = 2, modo } = {}) {
  fs.mkdirSync(path.dirname(arq), { recursive: true });
  let bruto = null;
  // Existe e não dá para ler (permissão, disco): o erro sobe em vez de gravar por cima.
  try { bruto = fs.readFileSync(arq, 'utf8'); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  if (bruto !== null) {
    let serve = false;
    try { serve = !!valido(JSON.parse(bruto)); } catch { /* JSON inválido */ }
    if (!serve) {
      // Nome único mesmo com duas cópias no mesmo milissegundo (uma nunca cobre a outra).
      const base = `${arq}.estragado-${new Date().toISOString().replace(/[:.]/g, '-')}`;
      let copia = base;
      for (let n = 2; fs.existsSync(copia); n++) copia = `${base}-${n}`;
      fs.copyFileSync(arq, copia, fs.constants.COPYFILE_EXCL);
      if (modo) fs.chmodSync(copia, modo);
      console.error(`[guardar] ${arq} estava estragado; o original ficou em ${copia}`);
    }
  }
  const tmp = `${arq}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(dado, null, espacos) + '\n', modo ? { mode: modo } : undefined);
  fs.renameSync(tmp, arq);
}

module.exports = { gravarJson, ehObjeto };
