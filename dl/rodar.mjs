// MATE · DL e DE (roda no GitHub Actions)
// 1. Lê as edições recentes do Diário do Legislativo (PDF), separa por seção/página como na planilha
//    e confere no MATE se cada proposição tem o "Publicado no DL em <data>".
// 2. Lê as leis publicadas no Diário do Executivo (API de legislação) e confere o
//    "Lei N publicada no Diário do Executivo em <data>" na proposição de origem.
// Saída: dados/dl/<id>.json, dados/de/<data>.json e dados/indice.json (servidos pelo GitHub Pages).
import fs from "node:fs";
import path from "node:path";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { extrairDL, refs, refsErrata } from "./extrair.js";
import { planilhaDL } from "./planilha.mjs";

const API = "https://dadosabertos.almg.gov.br/api/v2";
const VERSAO = 40;                 // muda quando a extração muda: reprocessa as edições
const JANELA = 14;                // dias para trás
const CARENCIA = 2;               // dias úteis
const CARENCIA_VN = 0;            // votação nominal publicada no DL: lança no mesmo dia (depois disso é pendente)
const RAIZ = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const DIR_DL = path.join(RAIZ, "dados", "dl"), DIR_DE = path.join(RAIZ, "dados", "de"), DIR_PZ = path.join(RAIZ, "dados", "prazo"), DIR_PL = path.join(RAIZ, "dados", "planilha");
const VERSAO_PLANILHA = 26;         // muda quando a montagem das linhas da planilha muda: refaz
for (const d of [DIR_DL, DIR_DE, DIR_PZ, DIR_PL]) fs.mkdirSync(d, { recursive: true });

const sleep = ms => new Promise(r => setTimeout(r, ms));
let ultimo = 0;
// ponte pelo worker da Cloudflare: usada quando a ALMG recusa a conexão vinda do GitHub
const PONTE = "https://mate.diogocascimiro.workers.dev";
let viaPonte = false;
async function api(p){
  const w = ultimo + 1100 - Date.now(); if (w > 0) await sleep(w);
  ultimo = Date.now();
  for (let t = 0; t < 6; t++) {
    try {
      const r = await fetch(viaPonte ? PONTE + "/api/almg?p=" + encodeURIComponent(p) : API + p, { headers: { Accept: "application/json", "User-Agent": "almg.digital-mate/1.0" } });
      ultimo = Date.now();
      if (r.status === 404) return null;
      if (!r.ok) throw new Error("HTTP " + r.status);
      return await r.json();
    } catch (e) { if (t === 5) throw e; if (!viaPonte && t >= 1) { viaPonte = true; console.log("ALMG sem resposta direta: usando a ponte pela Cloudflare"); continue; } await sleep(10000 * (t + 1)); }
  }
}
const brHoje = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
const ymd = d => d.toISOString().slice(0, 10);
const compact = s => s.replace(/-/g, "");
// Feriados e recessos da ALMG (calendário oficial, o mesmo do ponto.almg.digital): não contam como dia útil.
// 2027: feriados + emendas e pontos facultativos deduzidos do padrão de 2026 (o calendário oficial ainda não saiu; o mais incerto é 29/10, Dia do Servidor).
// Ano sem calendário aqui: valem só sábado e domingo.
const SEM_EXPEDIENTE = {
  2026: ["01-01", "01-02", "02-16", "02-17", "02-18", "04-02", "04-03", "04-20", "04-21", "05-01", "06-04", "06-05", "09-07", "10-12", "10-30", "11-02", "11-20", "12-07", "12-08", "12-24", "12-25", "12-31"],
  2027: ["01-01", "02-08", "02-09", "02-10", "03-25", "03-26", "04-21", "05-27", "05-28", "09-06", "09-07", "10-11", "10-12", "10-29", "11-01", "11-02", "11-15", "12-08", "12-24", "12-31"]
};
const ehUtil = d => { const w = d.getUTCDay(); if (w === 0 || w === 6) return false; const s = ymd(d); return !(SEM_EXPEDIENTE[s.slice(0, 4)] || []).includes(s.slice(5)); };
function uteisDesde(data){
  const d = new Date(data + "T12:00:00Z"), h = new Date(brHoje() + "T12:00:00Z"); let n = 0;
  while (d < h) { d.setUTCDate(d.getUTCDate() + 1); if (ehUtil(d)) n++; }
  return n;
}
const lerJSON = (f, def) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return def; } };
const gravar = (f, o) => fs.writeFileSync(f, JSON.stringify(o, null, 1));

// ---------- PDF → linhas {p, t, b} ----------
async function linhasPDF(url){
  let r = null;
  if (!viaPonte) { try { r = await fetch(url); } catch (e) { viaPonte = true; } }
  if (viaPonte) r = await fetch(PONTE + "/api/almgpdf?u=" + encodeURIComponent(url));
  if (!r.ok) throw new Error("PDF " + r.status);
  const data = new Uint8Array(await r.arrayBuffer());
  const doc = await getDocument({ data, isEvalSupported: false, useSystemFonts: false, verbosity: 0 }).promise;
  const out = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const pg = await doc.getPage(i);
    await pg.getOperatorList();                       // carrega as fontes (para saber o que é negrito)
    const c = await pg.getTextContent();
    const negrito = {};
    for (const x of c.items) if (x.fontName && !(x.fontName in negrito)) { let n = ""; try { n = pg.commonObjs.get(x.fontName).name || ""; } catch {} negrito[x.fontName] = /bold|black|heavy/i.test(n); }
    let cur = "", b = 0, tot = 0;
    for (const x of c.items) {
      cur += x.str; const n = x.str.trim().length; tot += n; if (negrito[x.fontName]) b += n;
      if (x.hasEOL) { if (cur.trim()) out.push({ p: i, t: cur.trim(), b: tot ? b / tot : 0 }); cur = ""; b = 0; tot = 0; }
    }
    if (cur.trim()) out.push({ p: i, t: cur.trim(), b: tot ? b / tot : 0 });
    pg.cleanup();
  }
  await doc.destroy();
  return out;
}

// ---------- histórico no MATE (cache por rodada) ----------
const cacheHist = new Map(), cacheAnex = new Map();
// proposições anexadas à principal, inclusive as anexadas às anexadas
async function anexadas(prop, vistos = new Set([prop])){
  const out = [];
  if (await historico(prop) === undefined) return null;
  for (const a of cacheAnex.get(prop) || []) { if (vistos.has(a)) continue; vistos.add(a); out.push(a); const f = await anexadas(a, vistos); if (f === null) return null; out.push(...f); }
  return out;
}
async function historico(prop){
  if (cacheHist.has(prop)) return cacheHist.get(prop);
  const [tipo, na] = prop.split(" "); const [num, ano] = na.split("/");
  let h = null;
  try { const j = await api(`/proposicoes/${encodeURIComponent(tipo)}/${num}/${ano}`); const o = j && j.resultado && j.resultado.listaItem && j.resultado.listaItem[0]; h = o ? (o.listaHistoricoTramitacoes || []) : null; if (o) cacheAnex.set(prop, (o.linksProposicoesAnexadas || []).map(a => String(a.descricao || "").replace(/[.\s]+/g, " ").trim().replace(/^(\S+) (\d+) (\d{4})$/, "$1 $2/$3")).filter(x => /^[A-Z]{2,4} \d+\/\d{4}$/.test(x))); }
  catch (e) { h = undefined; }
  cacheHist.set(prop, h); return h;
}
const dataRx = d => { const [y, m, dd] = d.split("-"); return `0?${+dd}[\\/ .]0?${+m}[\\/ .]${y}`; };

function avaliar(data, hist, rx, carenciaTxt){
  if (hist === undefined) return null;                      // erro de rede: tenta de novo depois
  if (hist === null) return { status: uteisDesde(data) <= CARENCIA ? "aguardando" : "nao_cadastrada", mate: "" };
  for (const h of hist) {
    const txt = String(h.historico || "").replace(/\s+/g, " ");
    const m = txt.match(rx);
    if (m) return { status: "ok", mate: m[0] };
  }
  return { status: uteisDesde(data) <= CARENCIA ? "aguardando" : "pendente", mate: "" };
}

// ---------- erratas: a proposição está na matéria corrigida (edição/página citadas no texto) ----------
const normT = s => String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/\s+/g, " ").trim();
const cachePDF = new Map();
async function paginasEdicao(data, pag){
  if (!cachePDF.has(data)) {
    const out = [];
    try {
      const j = await api(`/diario_legislativo/pesquisa?ini=${compact(data)}&fim=${compact(data)}&tp=20&p=1`);
      for (const x of ((j && j.list && j.list.lista) || [])) { try { out.push(...(await linhasPDF(x.url))); } catch {} }
    } catch {}
    cachePDF.set(data, out);
  }
  return cachePDF.get(data).filter(l => l.p >= pag && l.p <= pag + 1);
}
async function propsErrata(g){
  for (const e of g.erratas || []) {
    // título, trecho acrescentado entre aspas ou texto da errata (ver refsErrata); sem número, vai à página corrigida
    const diretos = refsErrata(e);
    if (diretos.length) { for (const r of diretos) if (!g.props.some(p => p.prop === r)) g.props.push({ prop: r, pag: e.pag }); continue; }
    const achados = new Set();
    const chave = normT(e.titulo).slice(0, 45);
    // errata de ata que só acrescenta/corrige texto sem número de proposição (ex.: comunicado da presidência acrescentado à ata):
    // não há proposição a lançar; ir à página corrigida pegaria todas as proposições da reunião
    if (/^ATA D/.test(chave) && /[“"][^”"]{5,}[”"]/.test(e.texto)) continue;
    // errata de "RECEBIMENTO DE SUBSTITUTIVOS/EMENDAS" (ex.: só a reunião estava errada, DL 18/12/2026 pág 238): o lançamento vai em cada
    // proposição que recebeu substitutivo/emenda naquele bloco, que pode seguir por várias páginas (texto do substitutivo),
    // com acordo de líderes e decisão da presidência no meio. Aspas do texto do substitutivo não são o trecho corrigido.
    if (/^RECEBIMENTO DE (SUBSTITUTIVOS?|EMENDAS?)/.test(chave)) {
      for (const m of e.texto.matchAll(/edi[cç][aã]o de (\d{1,2})\/(\d{1,2})\/(\d{4}),?\s*(?:na\s+)?p[áa]gs?\.?\s*(\d+)/gi)) {
        const data = `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`, pag = +m[4];
        await paginasEdicao(data, pag);
        const ls = cachePDF.get(data).filter(l => l.p >= pag && l.p <= pag + 30);
        const i0 = ls.findIndex(l => l.b > 0.8 && normT(l.t).startsWith(chave.slice(0, 22)));
        if (i0 < 0) continue;
        for (let j = i0 + 1; j < ls.length; j++) {
          const l = ls[j]; if (!(l.b > 0.8)) continue;
          const t = normT(l.t);
          const sm = t.match(/^(SUBSTITUTIVO|EMENDA)S?\b.*?\b(?:AO|A|À)\s+(PROJETO DE LEI COMPLEMENTAR|PROJETO DE LEI|PROJETO DE RESOLUCAO|PROPOSTA DE EMENDA A CONSTITUICAO)\s+N[º°O]?\s*([\d.]+)\/(\d{4})/);
          if (sm) { for (const r of refs(l.t)) achados.add(r); continue; }
          if (/^(ACORDO DE LIDERES|DECISAO DA PRESIDENCIA|CAPITULO|SECAO|SUBSECAO|TITULO|ANEXO|ART\.|“?ACORDO)/.test(t) || !/^[A-Z0-9ºª ,–\-“”".\/]{4,}$/.test(t)) continue;
          if (/^RECEBIMENTO DE (SUBSTITUTIVOS?|EMENDAS?)/.test(t) || t.length > 3) break;   // outra matéria: o bloco acabou
        }
      }
      for (const r of achados) if (!g.props.some(p => p.prop === r)) g.props.push({ prop: r, pag: e.pag });
      continue;
    }
    for (const m of e.texto.matchAll(/edi[cç][aã]o de (\d{1,2})\/(\d{1,2})\/(\d{4}),?\s*(?:na\s+)?p[áa]gs?\.?\s*(\d+)/gi)) {
      const data = `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
      const ls = await paginasEdicao(data, +m[4]);
      for (let i = 0; i < ls.length; i++) {
        if (!(ls[i].b > 0.8) || !chave || !normT(ls[i].t + " " + (ls[i + 1] ? ls[i + 1].t : "")).startsWith(chave.slice(0, 30))) continue;
        let txt = ""; for (let j = i; j < ls.length && j < i + 60; j++) {
          if (j > i + 2 && ls[j].b > 0.8 && /^ERRATAS?$/.test(ls[j].t)) break;
          // epígrafe que é a própria seção ("LEIS", "ACORDO DE LÍDERES"): o trecho acaba na seção seguinte
          if (!/^ATA D/.test(chave) && j > i + 1 && ls[j].b > 0.8 && /^[A-ZÀ-Ú0-9ºª ,–-]{4,}$/.test(ls[j].t) && !/^PROPOSI[CÇ][AÃ]O DE LEI/.test(ls[j].t) && normT(ls[j].t) !== chave) break;
          // "LEIS" × "PROPOSIÇÕES DE LEI": o lançamento vai no projeto de origem da proposição de lei
          const pl = ls[j].b > 0.8 && ls[j].t.match(/^PROPOSI[CÇ][AÃ]O DE LEI N[º°]\s*([\d.]+)$/i); if (pl) achados.add("PROPLEI " + pl[1].replace(/\./g, ""));
          txt += " " + ls[j].t;
        }
        // o que foi acrescentado/corrigido vem entre aspas: “nº 3.670/2023, do deputado ...”
        const cit = [...txt.matchAll(/[“"]([^”"]{5,})[”"]/g)].map(x => x[1]).join(" ; ");
        const base = /COMISS/.test(chave) ? "RQC" : null;
        for (const r of (cit ? refs(cit, !!base, false, base) : refs(txt, !!base))) achados.add(r);
      }
    }
    for (const r of achados) if (!g.props.some(p => p.prop === r)) g.props.push({ prop: r, pag: e.pag });
  }
}

// ---------- preclusão de prazo (art. 104): requerimentos aprovados conclusivamente na Comunicação da Presidência ----------
// Recesso parlamentar (Constituição Estadual, art. 53: sessão legislativa de 1º/2 a 18/7 e de 1º/8 a 20/12):
// prazo regimental não corre no recesso, mesmo com expediente na Casa.
const emSessao = d => { const md = ymd(d).slice(5); return (md >= "02-01" && md <= "07-18") || (md >= "08-01" && md <= "12-20"); };
const contaPrazo = d => ehUtil(d) && emSessao(d);
function somaUteis(data, n){ const d = new Date(data + "T12:00:00Z"); while (n > 0) { d.setUTCDate(d.getUTCDate() + 1); if (contaPrazo(d)) n--; } return ymd(d); }
// Diário publicado em dia sem expediente ou no recesso: o prazo conta a partir do dia útil seguinte dentro da sessão legislativa.
function inicioUtil(data){ const d = new Date(data + "T12:00:00Z"); while (!contaPrazo(d)) d.setUTCDate(d.getUTCDate() + 1); return ymd(d); }
async function rodarPrazos(){
  const resumo = [];
  for (const f of fs.readdirSync(DIR_DL)) {
    const ed = lerJSON(path.join(DIR_DL, f), null); if (!ed) continue;
    // requerimentos aprovados conclusivamente (Comunicação da Presidência) e o que a presidência deu ciência na Leitura de Comunicações
    // (projetos e requerimentos aprovados nas comissões): todos aguardam o prazo de recurso do art. 104
    const rqn = [], pl = [];
    for (const g of ed.grupos) {
      if (!/^(COMUNICA[CÇ][AÃ]O DA PRESID|LEITURA DE COMUNICA)/i.test(g.desc)) continue;
      for (const p of g.props) {
        if (/^RQN /.test(p.prop) && !rqn.includes(p.prop)) rqn.push(p.prop);
        else if (/^(PL|PLC) /.test(p.prop) && /^LEITURA/i.test(g.desc) && !pl.includes(p.prop)) pl.push(p.prop);
      }
    }
    if (!rqn.length && !pl.length) continue;
    const inicio = inicioUtil(ed.data), alvo = somaUteis(inicio, 3);
    const arq = path.join(DIR_PZ, ed.id + ".json");
    const ant = lerJSON(arq, { grupos: [] }); const antigo = new Map(); for (const g of ant.grupos || []) for (const p of g.props) antigo.set(p.prop, p);
    const [y, m, d] = inicio.split("-");   // a linha mostra a data em que o prazo começa a contar, como na planilha
    const grupos = [];
    if (rqn.length) grupos.push({ desc: "PRECLUSÃO DE PRAZO: REQUERIMENTOS, APROVADOS", pag: `${d}/${m}/${y}`, props: rqn.map(p => antigo.get(p) || { prop: p, status: "novo", mate: "" }) });
    if (pl.length) grupos.push({ desc: "PRECLUSÃO DE PRAZO: PROJETOS DE LEI", pag: `${d}/${m}/${y}`, props: pl.map(p => antigo.get(p) || { prop: p, status: "novo", mate: "" }) });
    for (const grupo of grupos) for (const p of grupo.props) {
      if (p.status === "ok") continue;
      if (brHoje() < alvo) { p.status = "aguardando"; continue; }
      const h = await historico(p.prop); if (h === undefined) continue;
      const x = (h || []).find(x => x.data >= ed.data && /encerrado o prazo do artigo 104/i.test(String(x.historico || "")));
      // a preclusão é lançada no dia do vencimento (alvo): passado esse dia sem o lançamento, já é pendente (sem carência)
      p.status = x ? "ok" : h === null ? "nao_cadastrada" : brHoje() > alvo ? "pendente" : "aguardando";
      p.mate = x ? String(x.historico).replace(/\s+/g, " ").match(/Encerrado o prazo[^.]*\./i)[0] : "";
    }
    gravar(arq, { data: alvo, referencia: ed.data, grupos, conferido_em: new Date().toISOString() });
    resumo.push({ fonte: "PRAZO", id: ed.id, data: alvo, arquivo: "dados/prazo/" + ed.id + ".json", contagem: contar(grupos) });
  }
  return resumo;
}


// ---------- linhas prontas para a planilha MATE2026 (menu MATE > Diário do Legislativo) ----------
// dados/planilha/<data>.json: { data, edicoes: [{ id, url, linhas: [{ b, c, d, e, j, h, nb }] }] }
async function gerarPlanilha(e){
  if (uteisDesde(e.data) > 5) return;
  const f = path.join(DIR_PL, e.data + ".json");
  const atual = lerJSON(f, { data: e.data, edicoes: [] });
  const ja = atual.edicoes.find(x => x.id === e.id);
  if (ja && ja.versao === VERSAO_PLANILHA && !ja.linhas.some(l => /(^|[^\w])\?([^\w]|$)/.test(l.j))) return;
  const linhas = await linhasPDF(e.url);
  // texto da edição (para ensinar seções novas ao script sem baixar o PDF): guarda as 12 edições mais recentes
  try {
    const DT = path.join(DIR_PL, "texto"); fs.mkdirSync(DT, { recursive: true });
    fs.writeFileSync(path.join(DT, e.data + "_" + e.id + ".txt"), linhas.map(l => `${l.p}${l.b > 0.8 ? "*" : " "}| ${l.t}`).join("\n"));
    const arqs = fs.readdirSync(DT).filter(n => n.endsWith(".txt")).sort();
    for (const n of arqs.slice(0, Math.max(0, arqs.length - 12))) fs.unlinkSync(path.join(DT, n));
  } catch {}
  const plan = planilhaDL(linhas);
  // erratas sem número no título (ex.: "RECEBIMENTO DE SUBSTITUTIVOS", DL 18/12/2026 pág 238 -> PLC 25/2015 e PL 5234/2026):
  // as proposições estão na matéria corrigida (edição/página citadas), que só se acha lendo a edição anterior.
  // Errata que só corrige texto que não é lançado não traz proposição e fica de fora.
  try {
    const ge = extrairDL(linhas).find(g => g.desc === "ERRATAS");
    const sem = ((ge && ge.erratas) || []).filter(er => !refs(er.titulo || "").length);
    if (sem.length) {
      const g = { erratas: sem, props: [] }; await propsErrata(g);
      if (g.props.length) {
        const k = p => p.prop.replace("/", " "), it = g.props.map(p => ({ k: k(p), p: p.pag }));
        let l = plan.linhas.find(x => x.c === "ERRATAS");
        if (!l) { l = { b: "", c: "ERRATAS", e: 0, j: "", h: "", nb: sem.map(er => [er.titulo, er.texto].join("\n")).join("\n\n") }; plan.linhas.push(l); }
        const ja = new Set(l.j ? l.j.split(" ou ").map(x => x.replace(/ e pág \d+$/, "")) : []);
        const novos = it.filter(x => !ja.has(x.k));
        if (novos.length) {
          l.j = [l.j, ...novos.map(x => `${x.k} e pág ${x.p}`)].filter(Boolean).join(" ou ");
          l.h = [l.h, ...novos.map(x => `${x.k} – pág ${x.p}`)].filter(Boolean).join("\n");
          l.e = l.j.split(" ou ").length;
          const ps = l.j.split(" ou ").map(x => +x.match(/pág (\d+)$/)[1]); const a = Math.min(...ps), b = Math.max(...ps);
          l.b = a === b ? String(a) : a + " - " + b;
        }
      }
    }
  } catch (err) { console.log("erratas da planilha:", err.message); }
  const mapa = {};
  for (const p of plan.pendentes) {
    let achado = null;
    try {
      if (p.tipo === "RN") {
        const j = await api(`/proposicoes/pesquisa/avancada?tp=10&p=1&expr=${encodeURIComponent('"' + p.chave + '"')}`);
        const it = ((j && j.resultado && j.resultado.listaItem) || []).find(o => o.siglaTipoProjeto === "PRE");
        if (it) achado = `PRE ${it.numero} ${it.ano}`;
      } else {
        const rot = p.tipo === "PRLC" ? "Proposição de Lei Complementar " : "Proposição de Lei ";
        const rx = new RegExp("Proposi[cç][aã]o de Lei " + (p.tipo === "PRLC" ? "Complementar " : "") + "(n[º°]\\s*)?" + p.num.replace(/(\d+)(\d{3})$/, "$1\\.?$2") + "\\b", "i");
        for (const expr of [p.num, '"' + rot + p.num + '"']) {
          const j = await api(`/proposicoes/pesquisa/avancada?tp=20&p=1&expr=${encodeURIComponent(expr)}`);
          const it = ((j && j.resultado && j.resultado.listaItem) || []).find(o => /^(PL|PLC)$/.test(o.siglaTipoProjeto) && (o.listaHistoricoTramitacoes || []).some(h => rx.test(String(h.historico || "").replace(/\s+/g, " "))));
          if (it) { achado = `${it.siglaTipoProjeto} ${it.numero} ${it.ano}`; break; }
        }
        if (!achado) {   // ainda sem o lançamento da sanção: procura pela ementa (frase exata)
          const pal = p.ementa.replace(/[.;]$/, "").split(/\s+/);
          for (const n of [10, 7]) {
            const j = await api(`/proposicoes/pesquisa/avancada?tp=10&p=1&expr=${encodeURIComponent('"' + pal.slice(0, n).join(" ") + '"')}`);
            const its = ((j && j.resultado && j.resultado.listaItem) || []).filter(o => o.siglaTipoProjeto === (p.tipo === "PRLC" ? "PLC" : "PL"));
            if (its.length === 1) { achado = `${its[0].siglaTipoProjeto} ${its[0].numero} ${its[0].ano}`; break; }
          }
        }
      }
    } catch {}
    mapa[`{${p.tipo} ${p.tipo === "RN" ? p.num.replace(/(\d+)(\d{3})$/, "$1.$2") : p.num.replace(/(\d+)(\d{3})$/, "$1.$2")}}`] = achado || "?";
  }
  const troca = s => String(s).replace(/\{(RN|PRLC|PRL) [\d.]+\}/g, k => mapa[k] || "?").replace(/\{VISITA\}/g, "?");
  for (const l of plan.linhas) { l.j = troca(l.j); l.h = troca(l.h); }
  atual.edicoes = atual.edicoes.filter(x => x.id !== e.id).concat({ id: e.id, url: e.url, obs: e.obs, versao: VERSAO_PLANILHA, gerado_em: new Date().toISOString(), linhas: plan.linhas });
  gravar(f, atual);
}

// ---------- Diário do Legislativo ----------
async function edicoesDL(){
  const fim = new Date(Date.now() - 3 * 3600e3), ini = new Date(fim.getTime() - JANELA * 864e5);
  const lista = [];
  for (let p = 1; p <= 5; p++) {
    const j = await api(`/diario_legislativo/pesquisa?ini=${compact(ymd(ini))}&fim=${compact(ymd(fim))}&tp=20&p=${p}`);
    const l = (j && j.list) || {};
    for (const x of l.lista || []) lista.push({ id: String(x.id), data: x.metadados.data, url: x.url, obs: x.metadados.observacao || "" });
    if (!l.totalPaginas || p >= l.totalPaginas) break;
  }
  return lista.sort((a, b) => a.data.localeCompare(b.data) || a.id.localeCompare(b.id));
}

async function rodarDL(){
  const eds = await edicoesDL();
  const resumo = [];
  // 1ª passada: extrai (ou lê) todas as edições da janela
  const edsLidas = [];
  for (const e of eds) {
    const f = path.join(DIR_DL, e.id + ".json");
    let ed = lerJSON(f, null);
    if (!ed || ed.versao !== VERSAO) {
      try {
        const linhas = await linhasPDF(e.url);
        const grupos = extrairDL(linhas);
        for (const g of grupos) if (g.erratas) await propsErrata(g);
        const antigo = new Map(); if (ed) for (const g of ed.grupos) for (const p of g.props) antigo.set(p.prop, p);
        for (const g of grupos) g.props = g.props.map(p => { const a = antigo.get(p.prop); return a && a.status === "ok" ? { ...p, status: "ok", mate: a.mate } : { ...p, status: "novo", mate: "" }; });
        ed = { versao: VERSAO, id: e.id, data: e.data, url: e.url, obs: e.obs, paginas: linhas.length ? linhas[linhas.length - 1].p : 0, extraido_em: new Date().toISOString(), grupos };
      } catch (err) { console.log("falha no PDF", e.id, err.message); continue; }
    }
    edsLidas.push([e, f, ed]);
    try { await gerarPlanilha(e); } catch (err) { console.log("planilha falhou", e.id, err.message); }
  }
  // erratas que suprimem a publicação de uma proposição ("suprima-se ... o seguinte requerimento: “Nº 20.313/2026 ...”"):
  // a proposição sai da edição corrigida (não há o que lançar nem cadastrar). Ex.: RQN 20313/2026, DL 20/11 pág 64 (errata no DL 24/11 pág 35)
  const suprimidas = new Map();   // "AAAA-MM-DD" -> Set("20313/2026")
  for (const [, , ed] of edsLidas) for (const g of ed.grupos) for (const er of g.erratas || []) {
    const tx = String(er.texto || "").replace(/\s+/g, " ");
    for (const m of tx.matchAll(/edi[cç][aã]o de (\d{1,2})\/(\d{1,2})\/(\d{4})(.*?)(?=edi[cç][aã]o de \d|$)/gi)) {
      const data = `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
      for (const s of m[4].matchAll(/suprima[m]?-se[^“"]*?(?:o seguinte|a seguinte|os seguintes|as seguintes)[^“"]*?:\s*([“"][^”"]+[”"](?:\s*(?:,|e)\s*[“"][^”"]+[”"])*)/gi))
        for (const n of s[1].matchAll(/[“"]\s*N[º°o]\s*([\d.]+)\/(\d{4})/gi)) {
          if (!suprimidas.has(data)) suprimidas.set(data, new Set());
          suprimidas.get(data).add(n[1].replace(/\./g, "") + "/" + n[2]);
        }
    }
  }
  // erratas que corrigem o número de uma proposição ("onde se lê: “... nº 2.630/2026 ...”, leia-se: “... nº 20.630/2026 ...”"):
  // a pendência sai do dia que saiu errado (dá baixa) e passa para a errata, lançada no número certo no dia dela.
  // Até a errata sair, o número errado fica aguardando/pendente, como deve. Ex.: RQN 2630/2026, DL 17/12 pág 172
  const corrigidas = new Map();   // "AAAA-MM-DD" -> Map("2630/2026" -> texto da baixa)
  for (const [ee, , ed] of edsLidas) for (const g of ed.grupos) for (const er of g.erratas || []) {
    const tx = String(er.texto || "").replace(/\s+/g, " ");
    for (const m of tx.matchAll(/edi[cç][aã]o de (\d{1,2})\/(\d{1,2})\/(\d{4})(.*?)(?=edi[cç][aã]o de \d|$)/gi)) {
      const data = `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
      if (data >= ee.data) continue;
      for (const c of m[4].matchAll(/onde se l[eê]\s*:?\s*[“"]([^”"]*)[”"]\s*,?\s*leia-se\s*:?\s*[“"]([^”"]*)[”"]/gi)) {
        const nums = t => [...t.matchAll(/(?:n[º°o]\s*)?\b(\d{1,3}(?:\.\d{3})+|\d+)\/(\d{4})\b/gi)].map(x => x[1].replace(/\./g, "") + "/" + x[2]);
        const errados = nums(c[1]), certos = nums(c[2]);
        const so1 = errados.filter(n => !certos.includes(n)), so2 = certos.filter(n => !errados.includes(n));
        if (so1.length !== 1 || so2.length !== 1) continue;
        if (!corrigidas.has(data)) corrigidas.set(data, new Map());
        corrigidas.get(data).set(so1[0], `Errata no DL de ${ee.data.split("-").reverse().join("/")}, pág ${er.pag}: o número certo é ${so2[0]}`);
      }
    }
  }
  for (const [e, f, ed] of edsLidas) {
    const cor = corrigidas.get(e.data);
    if (cor) for (const g of ed.grupos) for (const p of g.props) { const t = cor.get(p.prop.split(" ")[1]); if (t && p.status !== "ok") { p.status = "ok"; p.mate = t; } }
    const sup = suprimidas.get(e.data);
    if (sup) for (const g of ed.grupos) {
      const fora = g.props.filter(p => sup.has(p.prop.split(" ")[1]));
      if (fora.length) { g.props = g.props.filter(p => !fora.includes(p)); g.suprimidas = [...new Set([...(g.suprimidas || []), ...fora.map(p => p.prop)])]; }
    }
    // conferência: "Publicado(a) no DL em <data>"
    const rx = new RegExp(`publicad[oa]s?(\\s+na\\s+[íi]ntegra[^.]{0,80}?,)?\\s+no\\s+DL\\s+em\\s+${dataRx(e.data)}(,?\\s*p[áa]gs?\\.?\\s*[\\d, e-]+)?`, "i");
    // votações nominais: cada votação é um lançamento "Votação nominal publicada no DL em <data>, pág N" (2 votações da mesma proposição = 2 lançamentos)
    const rxVN = new RegExp(`vota[cç][aã]o\\s+nominal\\s+publicada\\s+no\\s+DL\\s+em\\s+${dataRx(e.data)}(,?\\s*p[áa]gs?\\.?\\s*(\\d+))?`, "gi");
    for (const g of ed.grupos) if (g.desc === "VOTAÇÕES NOMINAIS") {
      const porProp = new Map(); for (const p of g.props) { if (!porProp.has(p.prop)) porProp.set(p.prop, []); porProp.get(p.prop).push(p); }
      for (const [prop, itens] of porProp) {
        const h = await historico(prop);
        if (h === undefined) continue;
        const achados = []; for (const x of h || []) for (const m of String(x.historico || "").replace(/\s+/g, " ").matchAll(rxVN)) achados.push({ txt: m[0], pag: m[2] ? +m[2] : null });
        const livres = [...achados];
        const pegar = it => { let k = livres.findIndex(a => a.pag !== null && a.pag === +it.pag); if (k < 0) k = livres.findIndex(a => a.pag === null || !itens.some(o => +o.pag === a.pag)); return k < 0 ? null : livres.splice(k, 1)[0]; };
        for (const it of itens) {
          const a = pegar(it);
          if (a) { it.status = "ok"; it.mate = a.txt; }
          else { it.status = uteisDesde(e.data) <= CARENCIA_VN ? "aguardando" : h === null ? "nao_cadastrada" : "pendente"; it.mate = ""; }
        }
      }
    }
    for (const g of ed.grupos) for (const p of g.props) {
      if (p.status === "ok" || g.desc === "VOTAÇÕES NOMINAIS") continue;
      if (/^(PROPLEI|PROPLC|RESOL|LEIPROM) /.test(p.prop)) {   // Proposição de Lei (Complementar) / Resolução promulgada: o lançamento vai no projeto de origem
        const n = p.prop.split(" ")[1], nome = /^LEIPROM/.test(p.prop) ? "Lei" : /^RESOL/.test(p.prop) ? "Resolução" : /^PROPLC/.test(p.prop) ? "Proposição de Lei Complementar" : "Proposição de Lei", rxN = /^LEIPROM/.test(p.prop) ? "promulgada\\.\\s+Lei " : /^RESOL/.test(p.prop) ? "Resolu[cç][aã]o " : /^PROPLC/.test(p.prop) ? "Proposi[cç][aã]o de Lei Complementar " : "Proposi[cç][aã]o de Lei ";
        let o = null;
        try { const j = await api(`/proposicoes/pesquisa/avancada?tp=10&p=1&expr=${encodeURIComponent('"' + nome + ' ' + n + '"')}`); o = ((j && j.resultado && j.resultado.listaItem) || []).find(o => (o.listaHistoricoTramitacoes || []).some(h => new RegExp(rxN + n + "\\b").test(h.historico || ""))); } catch {}
        if (!o) { p.status = uteisDesde(e.data) <= CARENCIA ? "aguardando" : "revisar"; continue; }
        p.origem = nome + " " + n; p.prop = o.siglaTipoProjeto + " " + o.numero + "/" + o.ano;
        cacheHist.set(p.prop, o.listaHistoricoTramitacoes || []);
      }
      const h = await historico(p.prop);
      const a = avaliar(e.data, h, rx);
      if (a) { p.status = a.status; p.mate = a.mate; }
      // Comunicação da Presidência republicada: a decisão já foi lançada com a publicação anterior, não há lançamento novo
      if (p.status !== "ok" && g.desc === "COMUNICAÇÃO DA PRESIDÊNCIA") { const ant = republicada(e.data, h); if (ant) { p.status = "ok"; p.mate = "Republicação; já lançado: " + ant; } }
    }
    ed.conferido_em = new Date().toISOString();
    gravar(f, ed);
    resumo.push({ fonte: "DL", id: e.id, data: e.data, url: e.url, obs: e.obs, arquivo: "dados/dl/" + e.id + ".json", contagem: contar(ed.grupos) });
  }
  return resumo;
}

// decisão já publicada em DL anterior à edição (republicação): devolve o trecho do lançamento
function republicada(data, h){
  for (const x of h || []) { const t = String(x.historico || "").replace(/\s+/g, " "); for (const m of t.matchAll(/Decis[ãa]o publicada no DL em (\d{1,2}) (\d{1,2}) (\d{4})(,? p[áa]gs?\.? ?[\d, e-]+)?/gi)) {
    const d = `${m[3]}-${String(m[2]).padStart(2, "0")}-${String(m[1]).padStart(2, "0")}`; if (d < data) return m[0]; } }
  return null;
}

// ---------- Diário do Executivo (leis sancionadas) ----------
async function rodarDE(){
  const ini = ymd(new Date(Date.now() - 3 * 3600e3 - JANELA * 864e5));
  const porData = new Map();
  for (const tipo of ["LEI", "LCP", "EMC"]) {
    const ano = brHoje().slice(0, 4);
    const j = await api(`/legislacao/mineira/pesquisa/direcionada?tp=50&p=1&tipo=${tipo}&ano=${ano}`);
    for (const x of (j && j.resultado && j.resultado.listaItem) || []) {
      const m = String(x.fonte || "").replace(/<[^>]+>/g, "").match(/Di[áa]rio do Executivo\s*-\s*(\d{2})\/(\d{2})\/(\d{4})(?:\s*P[áa]g\.\s*(\d+))?/i);
      if (!m) continue;
      const data = `${m[3]}-${m[2]}-${m[1]}`; if (data < ini) continue;
      const desc = tipo === "LCP" ? "LEI COMPLEMENTAR" : tipo === "EMC" ? "EMENDA À CONSTITUIÇÃO" : "LEIS";
      if (!porData.has(data)) porData.set(data, new Map());
      const g = porData.get(data); if (!g.has(desc)) g.set(desc, { desc, pags: new Set(), props: [] });
      const gg = g.get(desc); if (m[4]) gg.pags.add(+m[4]);
      gg.props.push({ prop: tipo + " " + x.numero + "/" + x.ano, pag: m[4] ? +m[4] : null, norma: x.norma });
    }
  }
  const resumo = [];
  for (const [data, g] of porData) {
    const f = path.join(DIR_DE, data + ".json");
    const ant = lerJSON(f, { grupos: [] }); const antigo = new Map(); for (const gg of ant.grupos) for (const p of gg.props) antigo.set(p.prop, p);
    let grupos = [...g.values()].map(gg => { const ps = [...gg.pags].sort((a, b) => a - b); return { desc: gg.desc, pag: ps.length ? (ps[0] === ps[ps.length - 1] ? String(ps[0]) : ps[0] + " - " + ps[ps.length - 1]) : "", props: gg.props.map(p => antigo.get(p.prop) && antigo.get(p.prop).status === "ok" ? antigo.get(p.prop) : { ...p, status: "novo", mate: "", origem: (antigo.get(p.prop) || {}).origem || "" }) }; });
    for (const gg of grupos) for (const p of gg.props) {
      if (p.status === "ok") continue;
      const [tp, na] = p.prop.split(" "); const [num, ano] = na.split("/");
      const rx = new RegExp(`(Lei|Lei Complementar|Emenda à Constituição)\\s+(n[º°.]\\s*)?${num}\\s+publicada\\s+no\\s+Di[áa]rio\\s+do\\s+Executivo\\s+em\\s+${dataRx(data)}`, "i");
      // proposição de origem: pesquisa pelo número da norma (entre aspas, frase exata: sem aspas a busca traz PECs que não têm a lei) e confirma no histórico
      let achou = null, existe = false;
      const cands = p.origem ? [p.origem] : [];
      if (!cands.length) {
        const nome = (tp === "LCP" ? "Lei Complementar " : tp === "EMC" ? "Emenda à Constituição " : "Lei ") + num;
        for (const expr of ['"' + nome + '"', nome]) {
          try { const j = await api(`/proposicoes/pesquisa/avancada?tp=10&p=1&expr=${encodeURIComponent(expr)}`); for (const it of (j && j.resultado && j.resultado.listaItem) || []) cands.push(it.siglaTipoProjeto + " " + it.numero + "/" + it.ano); } catch {}
          if (cands.length) break;
        }
      }
      for (const c of cands.slice(0, 5)) {
        const h = await historico(c); if (!h) continue;
        for (const x of h) {
          const txt = String(x.historico || "").replace(/\s+/g, " ");
          if (new RegExp(`\\b${num}\\b`).test(txt) && /sancionad|publicada no Di[áa]rio do Executivo/i.test(txt)) existe = true, p.origem = c;
          const m = txt.match(rx); if (m) { achou = m[0]; p.origem = c; break; }
        }
        if (achou) break;
      }
      p.status = achou ? "ok" : uteisDesde(data) <= CARENCIA ? "aguardando" : "pendente";
      p.mate = achou || "";
    }
    grupos = await separarAnexadas(grupos, data, ant);
    gravar(f, { data, grupos, conferido_em: new Date().toISOString() });
    resumo.push({ fonte: "DE", data, arquivo: "dados/de/" + data + ".json", contagem: contar(grupos) });
  }
  return resumo;
}

// Lei cuja proposição tem anexadas: linha própria, "LEI, COM PROPOSIÇÃO ANEXADA", como na planilha. Cada anexada também recebe lançamento
// ("Arquivado em função do encerramento da tramitação da proposição à qual estava anexado"), então conta na quantidade.
const RX_ANEX = /arquivad[oa] em fun[cç][aã]o do encerramento da tramita[cç][aã]o da proposi[cç][aã]o [àa] qual estava anexad[oa][^.]*\.?/i;
async function separarAnexadas(grupos, data, ant){
  const NOME = "LEI, COM PROPOSIÇÃO ANEXADA", leis = grupos.find(g => g.desc === "LEIS"); if (!leis) return grupos;
  const antes = new Map(); for (const g of ant.grupos || []) if (g.desc === NOME) for (const p of g.props) antes.set(p.prop, p);
  const novo = { desc: NOME, pag: "", props: [] };
  for (const p of [...leis.props]) {
    if (!p.origem) continue;
    const an = await anexadas(p.origem); if (!an || !an.length) continue;
    leis.props.splice(leis.props.indexOf(p), 1); novo.props.push(p);
    for (const a of an) {
      let st = antes.get(a);
      if (!st || st.status !== "ok") {
        const h = await historico(a), x = (h || []).map(y => String(y.historico || "").replace(/\s+/g, " ").match(RX_ANEX)).find(Boolean);
        // anexada que saiu por outro motivo (arquivada, retirada ou desanexada antes da sanção) não tem lançamento a fazer
        st = { prop: a, pag: p.pag, status: x ? "ok" : uteisDesde(data) <= CARENCIA ? "aguardando" : "pendente", mate: x ? x[0] : "", origem: "anexado ao " + p.origem };
      }
      novo.props.push(st);
    }
  }
  if (!novo.props.length) return grupos;
  const pag = ps => { const v = [...new Set(ps.map(p => p.pag).filter(Boolean))].sort((a, b) => a - b); return v.length ? (v.length === 1 ? String(v[0]) : v[0] + " - " + v[v.length - 1]) : ""; };
  leis.pag = pag(leis.props); novo.pag = pag(novo.props);
  const out = grupos.filter(g => g !== leis || g.props.length); out.splice(out.indexOf(leis) + 1, 0, novo); return out;
}

function contar(grupos){ const c = {}; for (const g of grupos) for (const p of g.props) c[p.status] = (c[p.status] || 0) + 1; return c; }

const t0 = Date.now();
// ALMG fora do ar (ex.: HTTP 522 na ponte da Cloudflare) é passageiro: pula esta rodada sem falhar
// (sem e-mail de "Run failed"); a próxima rodada, 30 min depois, tenta de novo.
let dl;
try { dl = await rodarDL(); }
catch (e) {
  const msg = String((e && e.message) || e) + " " + String((e && e.cause && e.cause.code) || "");
  if (/HTTP (5\d\d|429)|fetch failed|ECONNRESET|ECONNREFUSED|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|UND_ERR|socket hang up|aborted/i.test(msg)) {
    console.log("::warning::ALMG indisponível (" + msg.trim() + "): rodada pulada, tenta de novo na próxima.");
    process.exit(0);
  }
  throw e;
}
let de = [];
try { de = await rodarDE(); } catch (e) { console.log("DE falhou:", e.message); }
let pz = [];
try { pz = await rodarPrazos(); } catch (e) { console.log("prazos falhou:", e.message); }
const anterior = lerJSON(path.join(RAIZ, "dados", "indice.json"), { edicoes: [] });
const mapa = new Map(anterior.edicoes.map(x => [x.arquivo, x]));
for (const x of [...dl, ...de, ...pz]) mapa.set(x.arquivo, x);
const limite = ymd(new Date(Date.now() - 60 * 864e5));
const edicoes = [...mapa.values()].filter(x => x.data >= limite).sort((a, b) => b.data.localeCompare(a.data));
gravar(path.join(RAIZ, "dados", "indice.json"), { atualizado_em: new Date().toISOString(), edicoes });
console.log("ok", dl.length, "edições DL,", de.length, "datas DE,", Math.round((Date.now() - t0) / 1000) + "s");
