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

// Menu: abre uma janelinha com a data do DL já sugerida (a data do título DIÁRIO DO LEGISLATIVO da aba ativa);
// dá para trocar a data e puxar outro diário para a mesma aba.
function diarioLegislativoAbaAtiva() {
  try { garantirPrazoRqc_(); } catch (e) {}   // só garante o gatilho diário do prazo dos RQC (rodar o prazo aqui estourava o tempo do menu)
  const sh = SpreadsheetApp.getActiveSheet();
  const vals = sh.getRange(1, 1, Math.max(sh.getLastRow(), 1), 3).getDisplayValues();
  let sug = '';
  for (let r = 5; r < vals.length; r++) if (vals[r][2].trim() === 'DIÁRIO DO LEGISLATIVO') { sug = vals[r][1].trim(); break; }
  const p = sug.split('/'), iso = p.length === 3 ? p[2] + '-' + p[1] + '-' + p[0] : '';
  const html = HtmlService.createHtmlOutput(
    '<style>body{font-family:Arial,sans-serif;margin:0;padding:14px 16px;color:#202124}' +
    'label{font-size:12px;color:#5f6368}input{display:block;width:100%;box-sizing:border-box;margin:6px 0 4px;padding:8px 10px;' +
    'font-size:15px;border:1px solid #dadce0;border-radius:6px}input:focus{outline:none;border-color:#1a73e8}' +
    '.aba{font-size:12px;color:#5f6368;margin-bottom:14px}.bt{display:flex;justify-content:flex-end;gap:8px}' +
    'button{padding:8px 18px;border-radius:6px;font-size:13px;cursor:pointer;border:1px solid #dadce0;background:#fff;color:#1a73e8}' +
    'button.ok{background:#1a73e8;border-color:#1a73e8;color:#fff}button:disabled{opacity:.6;cursor:default}</style>' +
    '<label>Data do Diário do Legislativo</label><input type="date" id="d" value="' + iso + '">' +
    '<div class="aba">Preenche a seção DIÁRIO DO LEGISLATIVO da aba <b>' + sh.getName() + '</b>.</div>' +
    '<div class="bt"><button onclick="google.script.host.close()">Cancelar</button>' +
    '<button class="ok" id="ok" onclick="ir()">Preencher</button></div>' +
    '<script>function ir(){var d=document.getElementById("d").value;if(!d)return;var b=document.getElementById("ok");' +
    'b.disabled=true;b.textContent="Preenchendo…";google.script.run.withSuccessHandler(function(){google.script.host.close()})' +
    '.withFailureHandler(function(e){b.disabled=false;b.textContent="Preencher";alert(e.message)}).dlPreencherData(d,' + JSON.stringify(sh.getName()) + ');}' +
    'document.getElementById("d").addEventListener("keydown",function(e){if(e.key==="Enter")ir();});</script>'
  ).setWidth(320).setHeight(190);
  SpreadsheetApp.getUi().showModalDialog(html, 'MATE · Diário do Legislativo');
}
// Preenche sempre a aba que estava aberta quando o menu foi acionado (não a que estiver ativa na hora do clique em Preencher).
function dlPreencherData(iso, nomeAba) {
  const sh = nomeAba ? SpreadsheetApp.getActiveSpreadsheet().getSheetByName(nomeAba) : SpreadsheetApp.getActiveSheet();
  if (!sh) throw new Error('Não achei a aba ' + nomeAba + '.');
  dlPreencher_(sh, iso);
}

function dlNorm_(s) {
  return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9/]+/g, ' ').trim();
}
// "A" é o começo de "B" (palavra inteira)
function dlPrefixo_(a, b) {   // "... DE LEI" não casa com "... DE LEI COMPLEMENTAR"
  return !!a && b.length > a.length && b.indexOf(a) === 0 && b.charAt(a.length) === ' ' && !/^ COMPLEMENTAR( |$)/.test(b.slice(a.length));
}
// linha de pareceres? (com ou sem "TRAMITAÇÃO DE PROPOSIÇÕES:" na frente); sub = já tem o tipo ("PARECERES - PROJETOS DE LEI")
function dlParecer_(n) {
  const x = String(n || '').replace(/^TRAMITACAO DE PROPOSICOES /, '');
  if (!/^PARECERES( |$)/.test(x) || /VETO/.test(x)) return null;
  return { sub: x !== 'PARECERES' };
}
// tira o "TRAMITAÇÃO DE PROPOSIÇÕES:" da frente (linhas da matéria de reunião do Plenário vêm com ele do DL; na aba, às vezes sem)
function dlSemTram_(n) { return String(n || '').replace(/^TRAMITACAO DE PROPOSICOES /, ''); }
function dlVazio_(v) { v = String(v || '').trim(); return v === '' || v === '?'; }

function dlPreencher_(sh, isoEscolhida) {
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
  const dt = vals[ini][1].trim().split('/');           // data do título da seção, salvo se outra foi escolhida
  const iso = isoEscolhida || (dt[2] + '-' + dt[1] + '-' + dt[0]);
  const rotulo = iso.split('-').reverse().join('/');
  let dados = null;
  for (const u of DL_FONTES) {
    try {
      const r = UrlFetchApp.fetch(u + iso + '.json?t=' + Date.now(), { muteHttpExceptions: true });
      if (r.getResponseCode() === 200) { dados = JSON.parse(r.getContentText()); break; }
    } catch (e) {}
  }
  if (!dados || !dados.edicoes || !dados.edicoes.length) {
    ss.toast('O DL de ' + rotulo + ' ainda não foi lido (a leitura roda de 2 em 2 horas depois da publicação).', 'MATE', 10);
    return;
  }
  let modelo = dlModelo_(sh, vals);                  // linha comum já pronta da aba (formato e fórmulas)
  // molde da fórmula do A e das listas de F e G: 1ª linha da seção do DL que tem a fórmula no A
  let refDL = 0;
  { const fa = sh.getRange(ini + 2, 1, Math.max(fim - ini - 1, 1), 1).getFormulas();
    for (let k = 0; k < fa.length; k++) if (fa[k][0]) { refDL = ini + 2 + k; break; } }
  const linhas = [].concat.apply([], dados.edicoes.map(function (e) { return e.linhas || []; }));
  const usadas = {};
  let preenchidas = 0, criadas = 0, brancas = 0;
  let ultimoPar = -1, linhaPar = null;                 // última linha de pareceres usada (os grupos seguintes entram logo abaixo dela)
  // tudo em memória: uma leitura só no começo (cada leitura no meio força o recálculo das fórmulas pesadas da aba
  // e estourava o tempo máximo de execução); as escritas vão sendo acumuladas pelo Apps Script
  vals = sh.getRange(1, 1, fim + 1, 10).getDisplayValues();
  const notas = sh.getRange(1, 2, fim + 1, 7).getNotes();            // [r][0] = nota do B, [r][6] = nota do H
  function abrir_(r) {                                               // linha inserida na posição r (0-based)
    vals.splice(r, 0, ['', '', '', '', '', '', '', '', '', '']);
    notas.splice(r, 0, ['', '', '', '', '', '', '']);
  }
  linhas.forEach(function (L) {
    const cN = dlNorm_(L.c), dN = dlNorm_(L.d), par = dlParecer_(cN);
    let alvo = -1, nova = false, parcial = false;
    for (let r = ini + 1; r < fim; r++) if (!usadas[r] && dlNorm_(vals[r][2]) === cN && dlNorm_(vals[r][3]) === dN) { alvo = r; break; }
    if (alvo < 0) {                                     // mesma linha sem a subdivisão (coluna D vazia na aba)
      for (let r = ini + 1; r < fim; r++) if (!usadas[r] && cN && dlNorm_(vals[r][2]) === cN && !vals[r][3].trim()) { alvo = r; break; }
    }
    if (alvo < 0 && cN) {                               // casamento parcial: nome da aba incompleto (começo do nome do DL) ou o contrário;
      const cands = [];                                 // pareceres casam com qualquer linha de PARECERES sem subdivisão
      for (let r = ini + 1; r < fim; r++) {
        if (usadas[r]) continue;
        const cs = dlNorm_(vals[r][2]); if (!cs) continue;
        const ok = par ? (dlParecer_(cs) && (cs === 'PARECERES' || cs === 'TRAMITACAO DE PROPOSICOES PARECERES' || dlPrefixo_(cs, cN)) && !vals[r][3].trim())
                       : (dlSemTram_(cs) === dlSemTram_(cN) || dlPrefixo_(dlSemTram_(cs), dlSemTram_(cN)) || dlPrefixo_(dlSemTram_(cN), dlSemTram_(cs)));
        if (ok) cands.push(r);
      }
      if (cands.length) {
        const mesmaQtd = cands.filter(function (r) { return String(vals[r][4]).trim() === String(L.e); });
        alvo = (mesmaQtd.length ? mesmaQtd : cands)[0]; parcial = true;
      }
    }
    if (alvo < 0 && par && ultimoPar >= 0) {            // grupo de pareceres seguinte: nova linha logo abaixo do anterior
      sh.insertRowAfter(ultimoPar + 1);
      if (modelo > ultimoPar + 1) modelo++;
      alvo = ultimoPar + 1; fim++; nova = true; criadas++; abrir_(alvo);
      for (const k of Object.keys(usadas).map(Number).sort(function (x, y) { return y - x; })) if (k >= alvo) { usadas[k + 1] = true; delete usadas[k]; }
    }
    if (alvo < 0) {                                     // primeira linha em branco da seção
      for (let r = ini + 1; r < fim; r++) if (!usadas[r] && !vals[r][1].trim() && !vals[r][2].trim()) { alvo = r; nova = true; brancas++; break; }
    }
    if (alvo < 0) {                                     // acabaram as brancas: insere no fim da seção
      sh.insertRowBefore(fim + 1);
      if (modelo >= fim + 1) modelo++;                  // o molde estava abaixo e desceu uma linha
      alvo = fim; fim++; nova = true; criadas++; abrir_(alvo);
    }
    usadas[alvo] = true;
    const row = alvo + 1, v = vals[alvo], nt = notas[alvo];
    if (nova) {
      dlMontarLinha_(sh, row, modelo, L, par ? linhaPar : null, refDL);
      const f = par && linhaPar && linhaPar[0] ? linhaPar[0] : '?', g = par && linhaPar && linhaPar[1] ? linhaPar[1] : '?';
      vals[alvo] = [v[0], L.b || '', L.c || '', L.d || '', String(L.e || ''), f, g, '?', 'FALSE', L.j && !/(^|\s)\?(\s|$)/.test(L.j) ? L.j : ''];
      nt[0] = ''; nt[6] = '';
    }
    const w = vals[alvo];
    let mexeu = nova;
    if (parcial) {                                      // completa o nome (C) e a subdivisão (D) como no DL
      const cAntes = w[2];
      if (dlNorm_(w[2]) !== cN) { sh.getRange(row, 3).setValue(L.c); w[2] = L.c; mexeu = true; }
      if (L.d && !w[3].trim()) { sh.getRange(row, 3, 1, 2).breakApart(); sh.getRange(row, 4).setValue(L.d); w[3] = L.d; mexeu = true; }
      // linha única de pareceres dividida por grupo: a quantidade e as páginas passam a ser as do grupo
      if (par && !dlParecer_(dlNorm_(cAntes)).sub) {
        if (String(w[4]).trim() !== String(L.e)) { sh.getRange(row, 5).setValue(L.e); w[4] = String(L.e); mexeu = true; }
        if (L.b && w[1].trim() !== L.b) { sh.getRange(row, 2).setValue(L.b); w[1] = L.b; mexeu = true; }
      }
    }
    if (dlVazio_(w[1]) && L.b) { sh.getRange(row, 2).setValue(L.b); w[1] = L.b; mexeu = true; }
    if (dlVazio_(w[4]) && L.e) { sh.getRange(row, 5).setValue(L.e); w[4] = String(L.e); mexeu = true; }
    if (dlVazio_(w[9]) && L.j && !/(^|\s)\?(\s|$)/.test(L.j)) { sh.getRange(row, 10).setValue(L.j); w[9] = L.j; mexeu = true; }
    if (!nt[0] && L.nb) { sh.getRange(row, 2).setNote(L.nb); nt[0] = L.nb; mexeu = true; }
    if (!nt[6] && L.h) { sh.getRange(row, 8).setNote(L.h); nt[6] = L.h; mexeu = true; }
    if (par) { ultimoPar = alvo; if (!linhaPar) linhaPar = [w[5], w[6]]; }
    if (mexeu) preenchidas++;
  });
  // linhas da aba que o DL não trouxe (montagem antecipada que não saiu, título diferente…) e brancas que sobraram
  const sobras = []; let sobraBranca = 0;
  for (let r = ini + 1; r < fim; r++) {
    if (usadas[r]) continue;
    const c = vals[r][2].trim();
    if (!c && !vals[r][1].trim()) sobraBranca++;
    else if (c && c !== '-') sobras.push((r + 1) + ': ' + c);
  }
  ss.toast(preenchidas + ' linha(s) preenchida(s): ' + brancas + ' em branco usada(s), ' + criadas + ' inserida(s).' +
    (sobraBranca ? ' Sobrou ' + sobraBranca + ' linha(s) em branco.' : '') +
    (sobras.length ? ' Sem correspondência no DL: ' + sobras.join(' | ') : ''), 'MATE · DL de ' + rotulo, 15);
}

// Linha comum de lançamento já pronta na aba: data em B fora de título não conta; precisa de C preenchida,
// checkbox no I e J mesclada. Serve de molde de formato (A:O) e de fórmulas (P em diante).
function dlModelo_(sh, vals) {
  const dvs = sh.getRange(1, 9, vals.length, 1).getDataValidations();   // uma leitura só
  for (let r = vals.length - 1; r >= 5; r--) {
    const b = vals[r][1].trim(), c = vals[r][2].trim();
    if (!c || c === 'DIÁRIO DO LEGISLATIVO' || /^\d{2}\/\d{2}\/\d{4}$/.test(b)) continue;
    const dv = dvs[r][0];
    if (!dv || dv.getCriteriaType() !== SpreadsheetApp.DataValidationCriteria.CHECKBOX) continue;
    if (!sh.getRange(r + 1, 10).isPartOfMerge()) continue;
    return r + 1;
  }
  return 0;
}

// Monta o bloco B–N de uma linha nova (ou em branco) e completa as fórmulas P em diante.
// F, G e H entram com "?" (pendente); o checkbox fica só no I. impl = [F, G] da linha de pareceres de origem, quando houver.
function dlMontarLinha_(sh, row, modelo, L, impl, refDL) {
  const larg = sh.getMaxColumns();
  if (modelo && modelo !== row) {
    sh.getRange(row, 1, 1, larg).breakApart();
    sh.getRange(modelo, 1, 1, 15).copyTo(sh.getRange(row, 1, 1, 15), SpreadsheetApp.CopyPasteType.PASTE_FORMAT, false);
    if (larg > 15) sh.getRange(modelo, 16, 1, larg - 15).copyTo(sh.getRange(row, 16, 1, larg - 15));
  }
  if (L.d) sh.getRange(row, 3, 1, 2).breakApart();
  sh.getRange(row, 10, 1, 5).merge();
  sh.getRange(row, 8).setDataValidation(null);
  sh.getRange(row, 9).setDataValidation(SpreadsheetApp.newDataValidation().requireCheckbox().build());
  const f = impl && impl[0] ? impl[0] : '?', g = impl && impl[1] ? impl[1] : '?';
  sh.getRange(row, 2, 1, 8).setValues([[L.b || '', L.c || '', L.d || '', L.e || '', f, g, '?', false]]);   // B–I
  sh.getRange(row, 3).setHorizontalAlignment('left');
  if (refDL && refDL !== row) {                       // fórmula do A e listas (dropdown) de F e G iguais às das linhas do DL
    sh.getRange(refDL, 1).copyTo(sh.getRange(row, 1), SpreadsheetApp.CopyPasteType.PASTE_FORMULA, false);
    sh.getRange(refDL, 6, 1, 2).copyTo(sh.getRange(row, 6, 1, 2), SpreadsheetApp.CopyPasteType.PASTE_DATA_VALIDATION, false);
  }
  sh.getRange(row, 10).setValue(L.j && !/(^|\s)\?(\s|$)/.test(L.j) ? L.j : '');
  sh.getRange(row, 2).clearNote(); sh.getRange(row, 8).clearNote();
}
