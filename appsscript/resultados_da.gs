// ===== Resultados de reunião: confirmação direta nos Dados Abertos =====
// O painel (api.almg.digital) às vezes fica sem atualizar (a ALMG recusa a Cloudflare de madrugada).
// Quando a reunião ainda não aparece com resultado no painel, o script pergunta direto aos Dados Abertos:
//   desconvocada → "cancelada"; não ocorrida com resultado completo → "não houve";
//   ocorrida com resultado completo → segue o fluxo normal lendo o resultado no portal
//   (proposições pelo texto e linhas de RQC pelo texto, já que o painel ainda não tem os itens).
const _da = {};
function confirmarDA_(r, iso) {
  if (r.ocorrida === 'NH' || r.ocorrida === 'D') return;
  const k = iso.replace(/-/g, '');
  if (!_da[k]) {
    _da[k] = [];
    try {
      for (let p = 1; p <= 3; p++) {
        const u = 'https://dadosabertos.almg.gov.br/api/v2/comissoes/reunioes/pesquisa?ini=' + k + '&fim=' + k + '&tp=100&p=' + p + '&formato=json';
        const j = JSON.parse(UrlFetchApp.fetch(u, { muteHttpExceptions: true, headers: { Accept: 'application/json' } }).getContentText());
        const rp = j.resultadoPesquisa || {};
        _da[k] = _da[k].concat(rp.lista || []);
        if (!rp.totalPaginas || p >= rp.totalPaginas) break;
      }
    } catch (e) {}
  }
  const x = _da[k].find(y => y.comissao && y.comissao.id === r.comissao_id && y.tipoReuniao && y.tipoReuniao.id === r.tipo_id && y.hora === r.hora);
  if (!x) return;
  if (x.reuniaoDesconvocada === 'S') r.ocorrida = 'D';
  else if (x.reuniaoOcorrida === 'N' && x.resultadoCompleto === 'S') r.ocorrida = 'NH';
  // não ocorrida e o dia já passou: "não houve" mesmo antes de a ALMG marcar o resultado como completo
  else if (x.reuniaoOcorrida === 'N' && iso < Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd')) r.ocorrida = 'NH';
  else if (x.reuniaoOcorrida === 'S' && x.resultadoCompleto === 'S') { r.ocorrida = 'S'; r.res_em = 'dadosabertos'; r._da = true; }
}

// RQC citados no texto do resultado, com o resultado de cada um (mesmo formato dos itens do painel)
function rqcDoTexto_(t) {
  const out = [], re = /(?:^|\n)RQC\n(\d+)\/(\d{4})\n/g;
  let m;
  while (t && (m = re.exec(t))) {
    let seg = t.slice(m.index + m[0].length, m.index + m[0].length + 3000);
    const nx = seg.search(/\n[A-Z]{2,4}\n\d+\/\d{4}\n/);
    if (nx >= 0) seg = seg.slice(0, nx);
    const res = (seg.match(/Resultado: ([^\n]*)/) || [])[1] || '';
    out.push({ prop: 'RQC ' + m[1] + '/' + m[2], acao: res });
  }
  return out;
}

