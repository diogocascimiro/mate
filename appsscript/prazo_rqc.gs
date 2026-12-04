// ===== Prazo dos RQC (gatilho diário à meia-noite) =====
// RQC que sai no resultado de reunião entra em laranja (aguardando) na seção REQUERIMENTOS DE COMISSÕES.
// O lançamento é devido 2 dias úteis depois da reunião (sem fins de semana, feriados e emendas): a partir da 0h desse dia, a linha ainda não baixada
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
    // só abre as abas dos últimos dias (ler as 200+ abas do ano estourava o tempo máximo de execução)
    let dAba = new Date(hoje.getFullYear(), +m[2] - 1, +m[1]);
    if (dAba > hoje) dAba = new Date(hoje.getFullYear() - 1, +m[2] - 1, +m[1]);
    if (dAba < limite) return;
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

// data + n dias úteis (não contam sábado, domingo, feriados nem emendas)
function prazoUtil_(d, n) {
  const x = new Date(d.getTime());
  while (n > 0) { x.setDate(x.getDate() + 1); if (ehUtil_(x)) n--; }
  return x;
}
function ehUtil_(d) {
  const w = d.getDay();
  return w !== 0 && w !== 6 && !feriados_(d.getFullYear()).has(dKey_(d));
}
const dKey_ = d => d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
// Feriados nacionais, de MG e de BH (15/08 Assunção, 08/12 Imaculada Conceição), Carnaval (seg e ter),
// Sexta-feira Santa e Corpus Christi; feriado na terça emenda a segunda, feriado na quinta emenda a sexta.
// Dia do Servidor (ponto facultativo com data móvel) e recesso de fim de ano: acrescentar em FERIADOS_EXTRAS.
const FERIADOS_EXTRAS = [];   // ex.: '2026-10-30'
const _feriados = {};
function feriados_(ano) {
  if (_feriados[ano]) return _feriados[ano];
  const ds = [[1, 1], [4, 21], [5, 1], [8, 15], [9, 7], [10, 12], [11, 2], [11, 15], [11, 20], [12, 8], [12, 25]]
    .map(([m, d]) => new Date(ano, m - 1, d));
  const p = pascoa_(ano), mais = k => new Date(p.getFullYear(), p.getMonth(), p.getDate() + k);
  ds.push(mais(-48), mais(-47), mais(-2), mais(60));   // Carnaval, Sexta-feira Santa, Corpus Christi
  const set = new Set();
  ds.forEach(d => {
    set.add(dKey_(d));
    if (d.getDay() === 2) set.add(dKey_(new Date(ano, d.getMonth(), d.getDate() - 1)));   // emenda da segunda
    if (d.getDay() === 4) set.add(dKey_(new Date(ano, d.getMonth(), d.getDate() + 1)));   // emenda da sexta
  });
  FERIADOS_EXTRAS.forEach(s => { const [a, m, d] = s.split('-').map(Number); if (a === ano) set.add(a + '-' + m + '-' + d); });
  return (_feriados[ano] = set);
}
function pascoa_(a) {   // algoritmo de Meeus/Jones/Butcher
  const b = a % 19, c = Math.floor(a / 100), d = a % 100, e = Math.floor(c / 4), f = c % 4, g = Math.floor((c + 8) / 25),
    h = Math.floor((c - g + 1) / 3), i = (19 * b + c - e - h + 15) % 30, k = Math.floor(d / 4), l = d % 4,
    m = (32 + 2 * f + 2 * k - i - l) % 7, n = Math.floor((b + 11 * i + 22 * m) / 451), mes = Math.floor((i + m - 7 * n + 114) / 31),
    dia = ((i + m - 7 * n + 114) % 31) + 1;
  return new Date(a, mes - 1, dia);
}

// gatilho diário entre 0h e 1h (o Google escolhe o minuto dentro da hora); não duplica
function ativarPrazoRqc() {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'prazoRqc').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('prazoRqc').timeBased().everyDays(1).atHour(0).create();
}
function garantirPrazoRqc_() {
  if (!ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === 'prazoRqc')) ativarPrazoRqc();
}
