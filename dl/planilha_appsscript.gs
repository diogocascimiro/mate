// ===== Diário do Legislativo (menu MATE) =====
// Preenche a seção DIÁRIO DO LEGISLATIVO da aba com o DL publicado. O PDF é lido no GitHub
// (repositório diogocascimiro/mate, dl/planilha.mjs) de 2 em 2 horas, e as linhas prontas ficam em
// dados/planilha/AAAA-MM-DD.json. Aqui só se casa cada linha com a da aba:
//  - B (páginas), E (quantidade) e J (lista horizontal) só são preenchidas se estiverem vazias ou com "?";
//  - notas de B (trecho do diário) e H (lista vertical) só entram se a célula ainda não tiver nota;
//  - linha do DL que não existe na aba é criada no fim da seção (com as fórmulas da linha de cima);
//  - nunca mexe em implantador, conferente, quantidade conferida nem baixa (F, G, H, I).
const DL_FONTES = [
  'https://raw.githubusercontent.com/diogocascimiro/mate/main/dados/planilha/',
  'https://mate.almg.digital/dados/planilha/'
];

function diarioLegislativoAbaAtiva() { dlPreencher_(SpreadsheetApp.getActiveSheet()); }

function dlNorm_(s) {
  return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9/]+/g, ' ').trim();
}
function dlVazio_(v) { v = String(v || '').trim(); return v === '' || v === '?'; }

function dlPreencher_(sh) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const last = sh.getLastRow();
  let vals = sh.getRange(1, 1, last, 10).getDisplayValues();
  // seção: do título DIÁRIO DO LEGISLATIVO até o próximo título (linha com data na coluna B)
  let ini = -1, fim = -1;
  for (let r = 5; r < vals.length; r++) {
    const b = vals[r][1].trim(), c = vals[r][2].trim();
    if (ini < 0) { if (c === 'DIÁRIO DO LEGISLATIVO') ini = r; continue; }
    if (/^\d{2}\/\d{2}\/\d{4}$/.test(b) && c) { fim = r; break; }
  }
  if (ini < 0 || fim < 0) { ss.toast('Não achei a seção DIÁRIO DO LEGISLATIVO nesta aba.', 'MATE', 8); return; }
  const dt = vals[ini][1].trim().split('/');           // data da aba = data do DL
  const iso = dt[2] + '-' + dt[1] + '-' + dt[0];
  let dados = null;
  for (const u of DL_FONTES) {
    try {
      const r = UrlFetchApp.fetch(u + iso + '.json?t=' + Date.now(), { muteHttpExceptions: true });
      if (r.getResponseCode() === 200) { dados = JSON.parse(r.getContentText()); break; }
    } catch (e) {}
  }
  if (!dados || !dados.edicoes || !dados.edicoes.length) {
    ss.toast('O DL de ' + vals[ini][1] + ' ainda não foi lido (a leitura roda de 2 em 2 horas depois da publicação).', 'MATE', 10);
    return;
  }
  const linhas = [].concat.apply([], dados.edicoes.map(function (e) { return e.linhas || []; }));
  const usadas = {};
  let preenchidas = 0, criadas = 0, celulas = 0;
  linhas.forEach(function (L) {
    vals = sh.getRange(1, 1, fim + 1, 10).getDisplayValues();
    const cN = dlNorm_(L.c), dN = dlNorm_(L.d);
    let alvo = -1;
    for (let r = ini + 1; r < fim; r++) if (!usadas[r] && dlNorm_(vals[r][2]) === cN && dlNorm_(vals[r][3]) === dN) { alvo = r; break; }
    if (alvo < 0) {                                     // mesma linha sem a subdivisão (coluna D vazia na aba)
      for (let r = ini + 1; r < fim; r++) if (!usadas[r] && dlNorm_(vals[r][2]) === cN && !vals[r][3].trim()) { alvo = r; break; }
    }
    if (alvo < 0) {                                     // cria no fim da seção, copiando a linha de cima
      sh.insertRowBefore(fim + 1);
      const modelo = sh.getRange(fim, 1, 1, sh.getMaxColumns());
      modelo.copyTo(sh.getRange(fim + 1, 1, 1, sh.getMaxColumns()));
      sh.getRange(fim + 1, 2, 1, 9).setValues([[L.b, L.c, L.d || '', '?', '?', '?', '?', false, '']]);
      sh.getRange(fim + 1, 2).clearNote(); sh.getRange(fim + 1, 8).clearNote();
      alvo = fim; fim++; criadas++;
    }
    usadas[alvo] = true;
    const row = alvo + 1;
    const lin = sh.getRange(row, 1, 1, 10);
    const v = lin.getDisplayValues()[0];
    let mexeu = false;
    if (dlVazio_(v[1]) && L.b) { sh.getRange(row, 2).setValue(L.b); mexeu = true; celulas++; }
    if (dlVazio_(v[4]) && L.e) { sh.getRange(row, 5).setValue(L.e); mexeu = true; celulas++; }
    if (dlVazio_(v[9]) && L.j && !/(^|\s)\?(\s|$)/.test(L.j)) { sh.getRange(row, 10).setValue(L.j); mexeu = true; celulas++; }
    const nb = sh.getRange(row, 2), nh = sh.getRange(row, 8);
    if (!nb.getNote() && L.nb) { nb.setNote(L.nb); mexeu = true; celulas++; }
    if (!nh.getNote() && L.h) { nh.setNote(L.h); mexeu = true; celulas++; }
    if (mexeu) preenchidas++;
  });
  // linhas da aba que o DL não trouxe (montagem antecipada que não saiu, título diferente…)
  vals = sh.getRange(1, 1, fim + 1, 10).getDisplayValues();
  const sobras = [];
  for (let r = ini + 1; r < fim; r++) if (!usadas[r] && vals[r][2].trim() && vals[r][2].trim() !== '-') sobras.push((r + 1) + ': ' + vals[r][2]);
  ss.toast(preenchidas + ' linha(s) preenchida(s), ' + criadas + ' criada(s).' + (sobras.length ? ' Sem correspondência no DL: ' + sobras.join(' | ') : ''), 'MATE · Diário do Legislativo', 15);
}
