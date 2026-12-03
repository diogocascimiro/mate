// ===== Diário do Legislativo (menu MATE) =====
// Preenche a seção DIÁRIO DO LEGISLATIVO da aba com o DL publicado. O PDF é lido no GitHub
// (repositório diogocascimiro/mate, dl/planilha.mjs) de 2 em 2 horas, e as linhas prontas ficam em
// dados/planilha/AAAA-MM-DD.json. Aqui só se casa cada linha com a da aba:
//  - B (páginas), E (quantidade) e J (lista horizontal) só são preenchidas se estiverem vazias ou com "?";
//  - notas de B (trecho do diário) e H (lista vertical) só entram se a célula ainda não tiver nota;
//  - linha do DL que não existe na aba ocupa a primeira linha em branco da seção (C vazia) e, quando
//    acabam as brancas, é inserida no fim da seção; nas duas, o bloco B–N é montado aqui: formato de uma
//    linha comum da aba (borda só até a O), J:N mesclado, checkbox desmarcado no I e fórmulas P:Y;
//  - em linha já existente nunca mexe em implantador, conferente, quantidade conferida nem baixa (F, G, H, I).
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
  // seção: do título DIÁRIO DO LEGISLATIVO até o próximo título (linha com data na coluna B, ex.: REUNIÕES DE PLENÁRIO)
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
  let modelo = dlModelo_(sh, vals);                  // linha comum já pronta da aba (formato e fórmulas)
  const linhas = [].concat.apply([], dados.edicoes.map(function (e) { return e.linhas || []; }));
  const usadas = {};
  let preenchidas = 0, criadas = 0, brancas = 0;
  linhas.forEach(function (L) {
    vals = sh.getRange(1, 1, fim + 1, 10).getDisplayValues();
    const cN = dlNorm_(L.c), dN = dlNorm_(L.d);
    let alvo = -1, nova = false;
    for (let r = ini + 1; r < fim; r++) if (!usadas[r] && dlNorm_(vals[r][2]) === cN && dlNorm_(vals[r][3]) === dN) { alvo = r; break; }
    if (alvo < 0) {                                     // mesma linha sem a subdivisão (coluna D vazia na aba)
      for (let r = ini + 1; r < fim; r++) if (!usadas[r] && cN && dlNorm_(vals[r][2]) === cN && !vals[r][3].trim()) { alvo = r; break; }
    }
    if (alvo < 0) {                                     // primeira linha em branco da seção
      for (let r = ini + 1; r < fim; r++) if (!usadas[r] && !vals[r][1].trim() && !vals[r][2].trim()) { alvo = r; nova = true; brancas++; break; }
    }
    if (alvo < 0) {                                     // acabaram as brancas: insere no fim da seção
      sh.insertRowBefore(fim + 1);
      if (modelo >= fim + 1) modelo++;                  // o molde estava abaixo e desceu uma linha
      alvo = fim; fim++; nova = true; criadas++;
    }
    usadas[alvo] = true;
    const row = alvo + 1;
    if (nova) dlMontarLinha_(sh, row, modelo, L);
    const v = sh.getRange(row, 1, 1, 10).getDisplayValues()[0];
    let mexeu = nova;
    if (dlVazio_(v[1]) && L.b) { sh.getRange(row, 2).setValue(L.b); mexeu = true; }
    if (dlVazio_(v[4]) && L.e) { sh.getRange(row, 5).setValue(L.e); mexeu = true; }
    if (dlVazio_(v[9]) && L.j && !/(^|\s)\?(\s|$)/.test(L.j)) { sh.getRange(row, 10).setValue(L.j); mexeu = true; }
    const nb = sh.getRange(row, 2), nh = sh.getRange(row, 8);
    if (!nb.getNote() && L.nb) { nb.setNote(L.nb); mexeu = true; }
    if (!nh.getNote() && L.h) { nh.setNote(L.h); mexeu = true; }
    if (mexeu) preenchidas++;
  });
  // linhas da aba que o DL não trouxe (montagem antecipada que não saiu, título diferente…) e brancas que sobraram
  vals = sh.getRange(1, 1, fim + 1, 10).getDisplayValues();
  const sobras = []; let sobraBranca = 0;
  for (let r = ini + 1; r < fim; r++) {
    if (usadas[r]) continue;
    const c = vals[r][2].trim();
    if (!c && !vals[r][1].trim()) sobraBranca++;
    else if (c && c !== '-') sobras.push((r + 1) + ': ' + c);
  }
  ss.toast(preenchidas + ' linha(s) preenchida(s): ' + brancas + ' em branco usada(s), ' + criadas + ' inserida(s).' +
    (sobraBranca ? ' Sobrou ' + sobraBranca + ' linha(s) em branco.' : '') +
    (sobras.length ? ' Sem correspondência no DL: ' + sobras.join(' | ') : ''), 'MATE · Diário do Legislativo', 15);
}

// Linha comum de lançamento já pronta na aba: data em B fora de título não conta; precisa de C preenchida,
// checkbox no I e J mesclada. Serve de molde de formato (A:O) e de fórmulas (P em diante).
function dlModelo_(sh, vals) {
  for (let r = vals.length - 1; r >= 5; r--) {
    const b = vals[r][1].trim(), c = vals[r][2].trim();
    if (!c || c === 'DIÁRIO DO LEGISLATIVO' || /^\d{2}\/\d{2}\/\d{4}$/.test(b)) continue;
    const dv = sh.getRange(r + 1, 9).getDataValidation();
    if (!dv || dv.getCriteriaType() !== SpreadsheetApp.DataValidationCriteria.CHECKBOX) continue;
    if (!sh.getRange(r + 1, 10).isPartOfMerge()) continue;
    return r + 1;
  }
  return 0;
}

// Monta o bloco B–N de uma linha nova (ou em branco) e completa as fórmulas P em diante.
function dlMontarLinha_(sh, row, modelo, L) {
  const larg = sh.getMaxColumns();
  if (modelo && modelo !== row) {
    sh.getRange(row, 1, 1, larg).breakApart();
    sh.getRange(modelo, 1, 1, 15).copyTo(sh.getRange(row, 1, 1, 15), SpreadsheetApp.CopyPasteType.PASTE_FORMAT, false);
    if (larg > 15) sh.getRange(modelo, 16, 1, larg - 15).copyTo(sh.getRange(row, 16, 1, larg - 15));
  }
  sh.getRange(row, 10, 1, 5).merge();
  sh.getRange(row, 9).setDataValidation(SpreadsheetApp.newDataValidation().requireCheckbox().build()).setValue(false);
  sh.getRange(row, 2, 1, 8).setValues([[L.b || '', L.c || '', L.d || '', L.e || '', '', '', '', false]]);   // B–I
  sh.getRange(row, 10).setValue(L.j && !/(^|\s)\?(\s|$)/.test(L.j) ? L.j : '');
  sh.getRange(row, 2).clearNote(); sh.getRange(row, 8).clearNote();
}
