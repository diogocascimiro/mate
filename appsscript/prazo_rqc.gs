// ===== Prazo dos RQC (gatilho diário à meia-noite) =====
// RQC que sai no resultado de reunião entra em laranja (aguardando) na seção REQUERIMENTOS DE COMISSÕES.
// O lançamento é devido 2 dias úteis depois da reunião: a partir da 0h desse dia, a linha ainda não baixada
// (I desmarcado) passa de laranja para vermelho (B–N), e a aba, se estiver laranja, fica vermelha.
// Ex.: RQC da reunião de 01/12 (terça) → vermelho a partir da 0h de 03/12 (quinta).
const PRAZO_RQC = { uteis: 2, laranja: '#ff9900', vermelho: '#ff0000', diasAtras: 20 };

function prazoRqc() {
  const ss = SpreadsheetApp.getActive();
  const hoje = new Date(); hoje.setHours(0, 0, 0, 0);
  const limite = new Date(hoje.getTime() - PRAZO_RQC.diasAtras * 864e5);
  const log = [];
  ss.getSheets().forEach(sh => {
    const m = sh.getName().match(/^(\d{1,2})\/(\d{1,2})$/);
    if (!m) return;
    const last = sh.getLastRow(); if (last < 6) return;
    const vals = sh.getRange(1, 1, last, 9).getValues();
    const disp = sh.getRange(1, 1, last, 3).getDisplayValues();
    const fontes = sh.getRange(1, 3, last, 1).getFontColors();
    let viradas = 0, sec = null;
    for (let r = 5; r < last; r++) {
      const b = disp[r][1].trim(), c = disp[r][2].trim();
      const dm = b.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
      if (dm && c) {                                   // título de seção: guarda a data se for a de requerimentos
        sec = /^REQUERIMENTOS DE COMISS/.test(c) ? new Date(+dm[3], +dm[2] - 1, +dm[1]) : null;
        continue;
      }
      if (!sec || sec < limite || !/^RQC:/.test(c)) continue;
      if (String(fontes[r][0]).toLowerCase() !== PRAZO_RQC.laranja) continue;   // só o que ainda está laranja
      if (vals[r][8] === true) continue;                                       // já baixado
      if (hoje < prazoUtil_(sec, PRAZO_RQC.uteis)) continue;
      sh.getRange(r + 1, 2, 1, 13).setFontColor(PRAZO_RQC.vermelho);
      viradas++;
    }
    if (viradas) {
      if (corDaAba_(sh) === PRAZO_RQC.laranja) sh.setTabColor(PRAZO_RQC.vermelho);
      log.push(sh.getName() + ': ' + viradas);
    }
  });
  return log;
}

// data + n dias úteis (sábado e domingo não contam)
function prazoUtil_(d, n) {
  const x = new Date(d.getTime());
  while (n > 0) { x.setDate(x.getDate() + 1); const w = x.getDay(); if (w !== 0 && w !== 6) n--; }
  return x;
}

// gatilho diário entre 0h e 1h (o Google escolhe o minuto dentro da hora); não duplica
function ativarPrazoRqc() {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'prazoRqc').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('prazoRqc').timeBased().everyDays(1).atHour(0).create();
}
function garantirPrazoRqc_() {
  if (!ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === 'prazoRqc')) ativarPrazoRqc();
}
