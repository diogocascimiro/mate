// MATE · DL → linhas da planilha MATE2026 (seção DIÁRIO DO LEGISLATIVO)
// Entrada: linhas do PDF {p, t, b} (página, texto, fração em negrito), como em rodar.mjs.
// Saída: { linhas: [{ b, c, d, e, j, h, nb }], pendentes: [...] }
//   b = páginas ("154 - 161"), c = título (coluna C), d = subdivisão (coluna D), e = quantidade,
//   j = lista horizontal (coluna J), h = nota vertical (coluna H), nb = nota da coluna B (trecho do diário).
// Proposições de Lei/Resoluções trazem o número da PRL/RN; o projeto de origem é resolvido em rodar.mjs
// (Dados Abertos) e entra no lugar de "{PRL 27.078}" / "{RN 5.673}".

import { extrairDL, refs } from "./extrair.js";

const MESES = { janeiro: 1, fevereiro: 2, "março": 3, abril: 4, maio: 5, junho: 6, julho: 7, agosto: 8, setembro: 9, outubro: 10, novembro: 11, dezembro: 12 };
const SIGLAS = [
  [/agropecu/i, "AAG"], [/administra[cç][aã]o p[uú]blica/i, "APU"], [/assuntos municipais/i, "AMR"], [/constitui[cç][aã]o e justi/i, "CCJ"],
  [/direitos da mulher/i, "CDM"], [/^cultura|de cultura/i, "CTA"], [/defesa do consumidor/i, "DCC"], [/desenvolvimento econ/i, "DEC"],
  [/direitos humanos/i, "DHU"], [/pessoa com defici/i, "DPD"], [/educa[cç][aã]o/i, "ECT"], [/esporte/i, "ELJ"],
  [/fiscaliza[cç][aã]o financeira/i, "FFO"], [/meio ambiente/i, "MAD"], [/minas e energia/i, "MEN"], [/crack/i, "PCD"],
  [/sa[uú]de/i, "SAU"], [/seguran[cç]a p[uú]blica/i, "SPU"], [/transporte/i, "TCO"], [/trabalho/i, "TPA"],
  [/turismo e gastronomia/i, "CTG"], [/participa[cç][aã]o popular/i, "PPO"], [/reda[cç][aã]o/i, "RED"],
];
const sigla = nome => { for (const [rx, s] of SIGLAS) if (rx.test(nome)) return s; return "?"; };
const siglaPrimeira = nome => { let b = null; for (const [rx, s] of SIGLAS) { const m = nome.match(rx); if (m && (!b || m.index < b.i)) b = { i: m.index, s }; } return b ? b.s : "?"; };   // reunião conjunta: vale a primeira comissão
const STOP = new Set(["de", "da", "do", "das", "dos", "e"]);
const comCurta = c => c.replace(/,/g, "").split(/\s+/).filter(w => !STOP.has(w.toLowerCase())).join(" ");
const flat = s => String(s).replace(/\s+/g, " ").trim();
const num = s => String(s).replace(/\./g, "");
const faixa = ps => { const a = Math.min(...ps), b = Math.max(...ps); return a === b ? String(a) : a + " - " + b; };
const dataBR = s => { const m = String(s).match(/(\d{1,2})º? de (\w+) de (\d{4})/); return m ? `${+m[1]} ${MESES[m[2].toLowerCase()]} ${m[3]}` : "?"; };

export function planilhaDL(linhas){
  let gruposDL = []; try { gruposDL = extrairDL(linhas); } catch {}
  // texto contínuo com marcas de página; sem cabeçalho/rodapé
  const ls = linhas.filter(l => !/^P[áa]gina \d+ de \d+/.test(l.t) && !/^(Segunda|Terça|Quarta|Quinta|Sexta)-feira, \d+ de \w+ de \d{4}$|^S[áa]bado, \d+ de/.test(l.t));
  let full = "", marcas = [];   // [pos, pagina]
  let pAnt = 0;
  for (const l of ls) { if (l.p !== pAnt) { marcas.push([full.length, l.p]); pAnt = l.p; } full += l.t + "\n"; }
  const pagDe = pos => { let p = 1; for (const [i, pg] of marcas) { if (i <= pos) p = pg; else break; } return p; };
  const negrito = new Set(); { let pos = 0; for (const l of ls) { if (l.b > 0.8) negrito.add(pos); pos += l.t.length + 1; } }
  // títulos de seção em negrito (linha inteira)
  const titulo = (rx, de = 0) => { const r = new RegExp(rx.source, "gm"); r.lastIndex = de; let m; while ((m = r.exec(full))) if (negrito.has(m.index)) return m.index; return -1; };
  const SECOES = ["RESOLUÇÕES", "PROPOSIÇÕES DE LEI COMPLEMENTAR", "PROPOSIÇÕES DE LEI", "LEIS", "EMENDAS A MATÉRIA ORÇAMENTÁRIA", "ATAS", "MATÉRIA DE REUNIÃO DO PLENÁRIO", "MATÉRIA VOTADA", "ORDENS DO DIA", "EDITAIS DE CONVOCAÇÃO", "PARECERES", "RELATÓRIOS DE VISITA", "MATÉRIA ADMINISTRATIVA", "ERRATAS", "MANIFESTAÇÕES", "CORRESPONDÊNCIA DESPACHADA PELO 1º-SECRETÁRIO", "TRAMITAÇÃO DE PROPOSIÇÕES", "COMUNICAÇÕES DESPACHADAS PELO PRESIDENTE"];
  const inicioSumario = full.indexOf("SUMÁRIO");
  const fimSumario = inicioSumario < 0 ? 0 : (() => { let i = inicioSumario; for (const s of SECOES) { const k = full.indexOf("\n" + s + "\n", inicioSumario); if (k > i) i = Math.max(i, 0); } return inicioSumario + 1; })();
  const posSec = {};
  for (const s of SECOES) {
    const esc = s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    let k = titulo(new RegExp("^" + esc + "$"), fimSumario);
    // a lista do sumário também vem em negrito: pula ocorrências antes do fim do sumário ("1 – RESOLUÇÕES" não casa, pois tem o número)
    if (k >= 0) posSec[s] = k;
  }
  const ordem = Object.entries(posSec).sort((a, b) => a[1] - b[1]);
  const secao = nome => { const i = ordem.findIndex(x => x[0] === nome); if (i < 0) return null; const a = ordem[i][1], b = i + 1 < ordem.length ? ordem[i + 1][1] : full.length; return { a, b, txt: full.slice(a, b) }; };
  const pags = (a, b) => faixa([pagDe(a), pagDe(Math.max(a, b - 2))]);
  const out = [], pend = [];
  // ano da edição (cabeçalho "Sábado, 5 de dezembro de 2026"): número da Proposição de Lei é do ano do DL
  const anoDL = ((linhas.find(l => /(-feira|^S[áa]bado), \d+ de \w+ de \d{4}$/.test(l.t)) || {}).t || "").match(/(\d{4})$/)?.[1] || String(new Date().getFullYear());
  const add = o => out.push(Object.assign({ d: "", e: 0, h: "", nb: "" }, o));

  // 1. RESOLUÇÕES
  { const s = secao("RESOLUÇÕES"); if (s) {
    const its = [...s.txt.matchAll(/RESOLUÇÃO Nº ([\d.]+), DE[^\n]*\n([\s\S]*?)(?=\n(?:Faço saber|A Assembleia))/g)];
    if (its.length) {
      const J = [], H = [];
      for (const m of its) {
        const p = pagDe(s.a + m.index), em = flat(m[2]);
        const nome = (em.match(/ a (.+?)\.$/) || [])[1] || "";
        pend.push({ tipo: "RN", num: num(m[1]), chave: nome, ementa: em });
        J.push(`{RN ${m[1]}} e pág ${p}`); H.push(`{RN ${m[1]}} – RN ${m[1]} – pág ${p} – ${nome}`);
      }
      add({ b: pags(s.a, s.b), c: "RESOLUÇÃO", e: its.length, j: J.join(" ou "), h: H.join("\n"), nb: s.txt.trim() });
    } } }
  // 2. PROPOSIÇÕES DE LEI COMPLEMENTAR / 3. PROPOSIÇÕES DE LEI
  for (const [sec, rot, tp] of [["PROPOSIÇÕES DE LEI COMPLEMENTAR", "PROPOSIÇÃO DE LEI COMPLEMENTAR", "PRLC"], ["PROPOSIÇÕES DE LEI", "PROPOSIÇÃO DE LEI", "PRL"]]) {
    const s = secao(sec); if (!s) continue;
    const its = [...s.txt.matchAll(new RegExp(rot + " Nº ([\\d.]+)\\n([\\s\\S]*?)(?=\\nA Assembleia|\\nO povo)", "g"))];
    if (!its.length) continue;
    const J = [], H = [], NB = [sec];
    for (const m of its) {
      const p = pagDe(s.a + m.index), em = flat(m[2]);
      pend.push({ tipo: tp, num: num(m[1]), ementa: em });
      J.push(`{${tp} ${m[1]}} e ${tp} ${num(m[1])} ${anoDL} e pág ${p}`);   // "PL 71 2023 e PRL 27115 2026 e pág 1" (formato da equipe) H.push(`{${tp} ${m[1]}} – ${tp} ${m[1]} – pág ${p}`);
      NB.push(rot + " Nº " + m[1] + "\n" + em);
    }
    add({ b: pags(s.a, s.b), c: sec, e: its.length, j: J.join(" ou "), h: H.join("\n"), nb: NB.join("\n") });
  }
  // 3b. EMENDAS A MATÉRIA ORÇAMENTÁRIA (emendas recebidas pela FFO, art. 204, § 3º): uma linha "EMENDAS OU SUBSTITUTIVOS PUBLICADOS"
  //     com o projeto emendado ("as seguintes emendas ao Projeto de Lei nº 6.208/2026"; títulos "EMENDAS AO PROJETO DE LEI Nº ...")
  { const s = secao("EMENDAS A MATÉRIA ORÇAMENTÁRIA");
    if (s) {
      const TP = { "PROJETO DE LEI": "PL", "PROJETO DE LEI COMPLEMENTAR": "PLC", "PROPOSTA DE EMENDA À CONSTITUIÇÃO": "PEC" };
      const u = new Map();
      for (const m of s.txt.matchAll(/emendas? ao (Projeto de Lei Complementar|Projeto de Lei|Proposta de Emenda à Constituição) n[º°]\s*([\d.]+)\/(\d{4})/gi)) {
        const k = `${TP[m[1].toUpperCase()] || "PL"} ${num(m[2])} ${m[3]}`;
        if (!u.has(k)) u.set(k, pagDe(s.a + m.index));
      }
      const nEm = (s.txt.match(/^EMENDA N[º°]\s*\d+/gm) || []).length;
      if (u.size) add({ b: pags(s.a, s.b), c: "EMENDAS OU SUBSTITUTIVOS PUBLICADOS", e: u.size, j: [...u.keys()].join(" ou "),
        h: [...u].map(([k, pg]) => `${k} – pág ${pg} – ${nEm} ${nEm === 1 ? "emenda" : "emendas"}`).join("\n"),
        nb: s.txt.split("\n").slice(0, 3).join("\n").trim() + "\n(...)\n" + (s.txt.match(/^EMENDA N[º°]\s*\d+/gm) || []).join("\n") });
    }
  }
  // 4a. ATA DE PLENÁRIO: ofícios, apresentação de proposições, proposições não recebidas, despacho de requerimentos,
  //     decisão da presidência e votações nominais. O que a ata diz que "foi publicado na edição anterior" não entra.
  const MAIOR = /^(Comparecimento|Abertura|[123]ª (Parte|Fase)\b.*|Ata|Correspond[eê]ncia|OF[IÍ]CIOS?|MENSAGENS? POR CORREIO ELETR[OÔ]NICO|Apresenta[cç][aã]o de Proposi[cç][oõ]es|Proposi[cç][oõ]es N[aã]o Recebidas|Comunica[cç][oõ]es|Quest(ão|ões) de Ordem|Comunica[cç][aã]o da Presid[eê]ncia|Leitura de Comunica[cç][oõ]es|Decis(ão|ões) da Presid[eê]ncia|Despacho de Requerimentos?|Discuss[aã]o e Vota[cç][aã]o d.*|Registro de Presen[cç]a|Encerramento|Acordo de L[ií]deres|Vota[cç][aã]o de Requerimentos?|Homenagem P[oó]stuma|Suspens.*|Reabertura.*|Palavras d.*|Designa[cç][aã]o de Comiss.*|Oradores Inscritos|Abertura de Inscri.*|Inexist[eê]ncia de Qu[oó]rum|Falta de Qu[oó]rum)$/i;
  const negritos = (a, b) => { const L = []; const r = /[^\n]*\n/g; r.lastIndex = a; let m; while ((m = r.exec(full)) && m.index < b) { if (negrito.has(m.index)) L.push({ pos: m.index, t: m[0].trim() }); } return L; };
  const ano4 = s => s.replace(/^(\w+) (\d+)\/(\d{4})$/, "$1 $2 $3");
  let vnBest = null;   // votações nominais: lançadas uma vez só, na ata de Plenário onde estão as votações
  function ataPlenario(a0, b0){
    const bs = negritos(a0, b0), maiores = bs.filter(x => MAIOR.test(x.t));
    const bloco = (rx, ate = MAIOR) => { const i = maiores.findIndex(x => rx.test(x.t)); if (i < 0) return null; const a = maiores[i].pos; const prox = bs.find(x => x.pos > a && ate.test(x.t)); const b = prox ? prox.pos : b0; return { a, b, txt: full.slice(a, b) }; };
    const blocos = (rx) => maiores.filter(x => rx.test(x.t)).map(x => { const prox = bs.find(y => y.pos > x.pos && MAIOR.test(y.t)); const b = prox ? prox.pos : b0; return { a: x.pos, b, txt: full.slice(x.pos, b) }; });
    // OFÍCIOS e MENSAGENS POR CORREIO ELETRÔNICO: um documento por parágrafo terminado em "(– Anexe-se ao ...)"
    { const docs = [];
      for (const bl of blocos(/^(OF[IÍ]CIOS?|MENSAGENS? POR CORREIO ELETR[OÔ]NICO)$/i)) {
        const t = bl.txt.slice(bl.txt.indexOf("\n") + 1);
        for (const m of t.matchAll(/[\s\S]*?\(\s*[–-]\s*Anexe-se a[oà]s?\s+([^)]*?)\.?\s*\)/g)) {
          const alvo = refs(m[1].replace(/\s+/g, " "));
          if (!alvo.length || /publicad[oa] na edi[cç][aã]o anterior/.test(m[0])) continue;
          const pos = bl.a + bl.txt.indexOf("\n") + 1 + m.index + m[0].length - 2;
          // "Anexe-se aos Requerimentos nºs 19.407 e 19.408/2026": um lançamento em cada proposição
          for (const al of new Set(alvo)) docs.push({ p: pagDe(pos), alvo: al, txt: flat(m[0]) });
        }
      }
      for (const [rot, rx] of [["OFÍCIOS - PROJETOS DE LEI COMPLEMENTAR", /^PLC /], ["OFÍCIOS - REQUERIMENTOS", /^(RQN|RQC) /], ["OFÍCIOS - PROJETOS DE LEI", /^(PL|PRE|PEC) /]]) {
        const D = docs.filter(d => rx.test(d.alvo)); if (!D.length) continue;
        const u = new Map(); for (const d of D) if (!u.has(d.alvo)) u.set(d.alvo, d.p);
        add({ b: faixa(D.map(d => d.p)), c: rot, e: D.length, j: [...u].map(([k, p]) => `${ano4(k)} e pág ${p}`).join(" ou "),
          h: [...u].map(([k, p]) => `${ano4(k)} – pág ${p}` + (D.filter(d => d.alvo === k).length > 1 ? ` – ${D.filter(d => d.alvo === k).length} documentos` : "")).join("\n"),
          nb: (rot.startsWith("OFÍCIOS - P") ? "OFÍCIOS\n" : "OFÍCIOS\n") + D.map(d => d.txt).join("\n") });
      } }
    // APRESENTAÇÃO DE PROPOSIÇÕES: cada projeto termina no despacho ("– Recebido e publicado, vai o projeto..." ou "– Semelhante proposição... Anexe-se ao ...")
    { const bl = bloco(/^Apresenta[cç][aã]o de Proposi[cç][oõ]es$/i, new RegExp(MAIOR.source.replace("^(", "^(REQUERIMENTOS|"), "i"));
      if (bl) {
        const its = [];
        const cabs = negritos(bl.a, bl.b).filter(x => /^(PROJETO DE LEI COMPLEMENTAR|PROJETO DE LEI|PROJETO DE RESOLUÇÃO|PROPOSTA DE EMENDA À CONSTITUIÇÃO) Nº [\d.]+\.?\/\d{4}/.test(x.t));
        cabs.forEach((c, k) => {
          const fim = k + 1 < cabs.length ? cabs[k + 1].pos : bl.b, t = full.slice(c.pos, fim);
          const mm = c.t.match(/^(PROJETO DE LEI COMPLEMENTAR|PROJETO DE LEI|PROJETO DE RESOLUÇÃO|PROPOSTA DE EMENDA À CONSTITUIÇÃO) Nº ([\d.]+?)\.?\/(\d{4})/);
          const tp = { "PROJETO DE LEI": "PL", "PROJETO DE LEI COMPLEMENTAR": "PLC", "PROJETO DE RESOLUÇÃO": "PRE", "PROPOSTA DE EMENDA À CONSTITUIÇÃO": "PEC" }[mm[1]];
          const ds = [...flat(t).matchAll(/[–-]\s*((?:Recebid[oa] e publicad[oa]|Semelhante proposi[cç][aã]o)[^]*?Regimento Interno\.)/g)];
          const desp = ds.length ? ds[ds.length - 1][1] : "";
          const anex = desp.match(/Anexe-se a[o]? (Projeto de Lei Complementar|Projeto de Lei|Projeto de Resolu[cç][aã]o|Proposta de Emenda [àa] Constitui[cç][aã]o) n[º°]\s*([\d.]+)\/(\d{4})/i);
          const cat = anex ? "ANEXADOS" : /à Mesa da Assembleia/i.test(desp) ? "MESA DA ASSEMBLEIA" : "COMISSÕES TEMÁTICAS";
          const princ = anex ? refs(anex[0])[0] : "";
          its.push({ tp, n: num(mm[2]), ano: mm[3], p: pagDe(c.pos), pf: pagDe(fim - 2), cat, desp, princ, cab: c.t.replace(/:$/, "").replace(/\.\//, "/") });
        });
        const NOME = { PLC: "PROJETOS DE LEI COMPLEMENTAR", PRE: "PROJETOS DE RESOLUÇÃO", PEC: "PROPOSTAS DE EMENDA À CONSTITUIÇÃO", PL: "PROJETOS DE LEI" };
        for (const tp of ["PLC", "PRE", "PEC", "PL"]) for (const cat of ["COMISSÕES TEMÁTICAS", "MESA DA ASSEMBLEIA", "ANEXADOS"]) {
          const L = its.filter(x => x.tp === tp && x.cat === cat); if (!L.length) continue;
          add({ b: faixa([L[0].p, L[L.length - 1].pf]), c: `APRESENTAÇÃO DE PROPOSIÇÕES: ${NOME[tp]} - ${cat}`, e: cat === "ANEXADOS" ? 2 * L.length : L.length,
            j: L.map(x => cat === "ANEXADOS" && x.princ ? `${tp} ${x.n} ${x.ano} e ${ano4(x.princ)}` : `${tp} ${x.n} ${x.ano} e pág ${x.p}`).join(" ou "),   // anexados: "anexado e principal" (a busca confere os dois)
            h: L.map(x => `${tp} ${x.n} ${x.ano} – pág ${x.p}` + (x.princ ? ` – anexado ao ${ano4(x.princ)}` : "")).join("\n"),
            nb: L.map(x => x.cab + "\n(...)\n– " + x.desp).join("\n\n") });
        }
      } }
    // PROPOSIÇÕES NÃO RECEBIDAS
    { const bl = bloco(/^Proposi[cç][oõ]es N[aã]o Recebidas$/i); if (bl) {
      const L = []; let base = "RQN";
      for (const ln of bl.txt.split("\n")) {
        if (/^REQUERIMENTOS?$/.test(ln.trim())) base = "RQN"; else if (/^PROJETOS? DE LEI COMPLEMENTAR$/.test(ln.trim())) base = "PLC"; else if (/^PROJETOS? DE LEI$/.test(ln.trim())) base = "PL";
        const m = ln.match(/^Nº ([\d.]+)\/(\d{4}),/); if (m) L.push({ k: `${base} ${num(m[1])} ${m[2]}`, p: pagDe(bl.a + bl.txt.indexOf(ln)) });
        // uma proposição só: "REQUERIMENTO Nº 20.557/2026" (título da própria proposição)
        const u = ln.trim().match(/^(REQUERIMENTO|PROJETO DE LEI COMPLEMENTAR|PROJETO DE LEI) Nº ([\d.]+)\/(\d{4})$/);
        if (u) L.push({ k: `${/COMPLEMENTAR/.test(u[1]) ? "PLC" : /PROJETO/.test(u[1]) ? "PL" : "RQN"} ${num(u[2])} ${u[3]}`, p: pagDe(bl.a + bl.txt.indexOf(ln)) });
      }
      if (L.length) add({ b: faixa(L.map(x => x.p)), c: "PROPOSIÇÕES NÃO RECEBIDAS", e: L.length, j: L.map(x => `${x.k} e pág ${x.p}`).join(" ou "), h: L.map(x => `${x.k} – pág ${x.p}`).join("\n"), nb: bl.txt.trim() });
    } }
    // DESPACHO DE REQUERIMENTOS e DECISÃO DA PRESIDÊNCIA
    for (const [rx, rot] of [[/^Despacho de Requerimentos?$/i, "DESPACHO DE REQUERIMENTOS"], [/^Decis(ão|ões) da Presid[eê]ncia$/i, "DECISÃO DA PRESIDÊNCIA"]]) {
      const B = blocos(rx).filter(x => !/publicad[oa]s? na edi[cç][aã]o anterior/.test(flat(x.txt)));
      if (!B.length) continue;
      // no despacho, o pedido de retirada de tramitação não é cadastrado: o lançamento vai na proposição retirada (linha própria, sem o RQN)
      const u = new Map(), ret = new Map();
      for (const x of B) {
        const corpo = flat(x.txt.slice(x.txt.indexOf("\n") + 1));
        const partes = rot === "DESPACHO DE REQUERIMENTOS" ? corpo.split(/(?=\bRequerimentos? n[º°o]s?\s)/) : [corpo];
        for (const pt of partes) {
          const eRet = rot === "DESPACHO DE REQUERIMENTOS" && /retirada de tramita[cç][aã]o/i.test(pt);
          for (const r of refs(pt)) { if (eRet && /^RQN /.test(r)) continue; const alvo = eRet ? ret : u; if (!alvo.has(r)) alvo.set(r, pagDe(x.a)); }
        }
      }
      const bb = faixa(B.flatMap(x => [pagDe(x.a), pagDe(x.b - 2)])), nb = B.map(x => x.txt.trim()).join("\n\n");
      if (u.size) add({ b: bb, c: rot, e: u.size, j: [...u.keys()].map(ano4).join(" ou "), h: [...u].map(([k, p]) => `${ano4(k)} – pág ${p}`).join("\n"), nb });
      if (ret.size) add({ b: bb, c: rot + ", RETIRADA DE TRAMITAÇÃO", e: ret.size, j: [...ret.keys()].map(ano4).join(" ou "), h: [...ret].map(([k, p]) => `${ano4(k)} – pág ${p}`).join("\n"), nb });
    }
    // VOTAÇÕES NOMINAIS (mesma regra do extrator: manual GGA 4.12)
    { const vn = (gruposDL || []).find(g => g.desc === "VOTAÇÕES NOMINAIS");
      // cada votação é um lançamento, mesmo que seja da mesma proposição
      if (vn && vn.props.length) { const txts = (() => { const dv = maiores.find(x => /^Discuss[aã]o e Vota[cç][aã]o de Proposi/i.test(x.t)); const T = flat(full.slice(dv ? dv.pos : a0, b0)); let de = 0; const NOMES = { PL: "Projeto de Lei", PLC: "Projeto de Lei Complementar", PRE: "Projeto de Resolu[cç][aã]o", PEC: "Proposta de Emenda [àa] Constitui[cç][aã]o", VET: "Veto" };
          const ja = new Map();   // proposição já vista: posição do item e quantas votações já usadas
          return vn.props.map(x => { const [, t, n, y] = x.prop.match(/^(\w+) (\d+)\/(\d{4})$/);
            const vj = ja.get(x.prop);
            if (vj) {   // 2ª votação (substitutivo, emenda...) dentro do mesmo item da ata
              vj.k++; const rv = /votaram “sim”/gi; rv.lastIndex = vj.pos; let v = -1; for (let q = 0; q < vj.k; q++) { const mv = rv.exec(T); if (!mv) { v = -1; break; } v = mv.index; }
              if (v < 0 || v > vj.fim) return x.prop;
              const ev = T.lastIndexOf("Em votação", v); const ini = ev > vj.pos ? ev : Math.max(vj.pos, v - 200);
              // começa no "Em votação" e corta o miolo de "Registrem-se os votos..." até o resultado
              const ini2 = T.indexOf(". –", ini); const corte = ini2 > 0 && ini2 < v ? T.slice(ini, ini2 + 1) + " (...) " : T.slice(ini, v).trim() + " ";
              return corte + T.slice(v, v + 140) + " (...)"; }
            const rx = new RegExp("(Prosseguimento da (?:vota|discuss)[cç][aã]o|Vota[cç][aã]o|Discuss[aã]o), em [^.]{0,40}?, d[oa] " + (NOMES[t] || t) + " n[º°]\\s*" + n.replace(/(\d+)(\d{3})$/, "$1\\.?$2") + "\\/" + y, "g");
            rx.lastIndex = de; const m = rx.exec(T); if (!m) return x.prop; de = m.index + 1;
            const prox = T.slice(m.index + 20).search(/(Prosseguimento da (vota|discuss)[cç][aã]o|O presidente – (Vota[cç][aã]o|Discuss[aã]o)), em /); const fim = prox < 0 ? T.length : m.index + 20 + prox;
            const v = T.indexOf("Votaram", m.index); ja.set(x.prop, { pos: m.index, fim, k: 1 });
            return T.slice(m.index, m.index + 300) + " (...)" + (v > 0 && v < fim ? " " + T.slice(v, v + 140) + " (...)" : ""); }); })();
        const n = txts.filter((t, i) => t !== vn.props[i].prop).length;
        if (!vnBest || n > vnBest.n) vnBest = { n, txts, vn, pos: out.length };
      }
    }
  }
  // 4. ATAS DE COMISSÃO: RQC recebidos e aprovados, relatórios aprovados
  { const s = secao("ATAS"); const ini = s ? s.a : 0, fim = s ? s.b : (posSec["MATÉRIA DE REUNIÃO DO PLENÁRIO"] || full.length);
    const txt = full.slice(ini, fim);
    const atas = [...txt.matchAll(/ATA DA \d+ª REUNIÃO [\s\S]*?(?=ATA DA \d+ª REUNIÃO|$)/g)];
    for (const m of atas) {
      const a = ini + m.index, f = flat(m[0]);
      const cab = f.match(/^ATA DA \d+ª REUNIÃO (?:ORDINÁRIA|EXTRAORDINÁRIA|ESPECIAL|CONJUNTA)?\s*D(?:A|O|AS) (COMISS(?:ÃO|ÕES) .*?) NA \d+ª SESSÃO.*?EM (\d{1,2})º?\/(\d{1,2})\/\d{4}/);
      if (!cab) { if (/^ATA DA \d+ª REUNIÃO (ORDINÁRIA|EXTRAORDINÁRIA) DA \d+ª SESSÃO/.test(f)) ataPlenario(a, a + m[0].length); continue; }
      const sg = /^COMISSÕES/.test(cab[1]) ? siglaPrimeira(cab[1]) : sigla(cab[1]), dt = `${+cab[2]}/${+cab[3]}`, pg = pagDe(a), cabTxt = f.slice(0, f.indexOf(" Às ") > 0 ? f.indexOf(" Às ") : 160);
      const rec = [];
      for (const r of f.matchAll(/(É recebido pela presidência, submetido a votação e aprovado o Requerimento(?: em Comissão)? (?:nº )?nº ([\d.]+)\/(\d{4}).*?)(?= Cumprida| É recebido| São recebidos| Em seguida|$)/g)) rec.push({ trecho: r[1], ns: [[num(r[2]), r[3]]] });
      for (const r of f.matchAll(/(São recebidos pela presidência, submetidos a votação, cada um por sua vez, e aprovados os seguintes requerimentos:.*?)(?= Cumprida| Em seguida| É recebido| São recebidos|$)/g))
        rec.push({ trecho: r[1], ns: [...r[1].matchAll(/[:;]\s*nº (\d{1,3}(?:\.\d{3})*)\/(\d{4})/g)].map(x => [num(x[1]), x[2]]) });
      const ns = rec.flatMap(r => r.ns);
      if (ns.length) add({ b: faixa([pg, pagDe(ini + m.index + m[0].length - 2)]), c: `REQUERIMENTOS DE COMISSÃO: ${sg}, ${dt} - RECEBIDOS E APROVADOS`, e: ns.length,
        j: ns.map(([n, y]) => `RQC ${n} ${y}`).join(" ou "), h: ns.map(([n, y]) => `RQC ${n} ${y}`).join("\n"), nb: cabTxt + "\n(...)\n" + rec.map(r => r.trecho).join("\n") });
      // "Submetidos a votação, são aprovados os Requerimentos nºs 19.400, ... 19.451 a 19.453 e 19.504/2026", na fase das proposições da comissão
      // (3ª Fase da 2ª Parte ou 2ª Fase da 3ª Parte): RQC recebidos em reunião anterior
      const recA = [];
      for (const r of f.matchAll(/(Submetidos? a votação[^.]{0,40}? aprovados? os? Requerimentos? n[º]s? .*?\/\d{4}\.)/g)) {
        const fs = [...f.slice(0, r.index).matchAll(/([123])ª Fase da ([123])ª Parte/g)].pop(); if (!fs || !/^(32|23)$/.test(fs[1] + fs[2])) continue;
        const L = refs(r[1]).map(x => x.match(/(\d+)\/(\d{4})$/)).filter(Boolean).map(x => [x[1], x[2]]); if (L.length) recA.push({ trecho: r[1], ns: L });
      }
      const nsA = recA.flatMap(r => r.ns);
      if (nsA.length) add({ b: String(pg), c: `REQUERIMENTOS DE COMISSÃO: ${sg}, ${dt} - APROVADOS`, e: nsA.length,
        j: nsA.map(([n, y]) => `RQC ${n} ${y}`).join(" ou "), h: nsA.map(([n, y]) => `RQC ${n} ${y}`).join("\n"), nb: cabTxt + "\n(...)\n" + recA.map(r => r.trecho).join("\n") });
      // recebidos para posterior apreciação (sem votação na reunião)
      const recP = [];
      for (const r of f.matchAll(/(É recebido pela presidência, para posterior apreciação, o Requerimento(?: em Comissão)? nº ([\d.]+)\/(\d{4}).*?)(?= Cumprida| É recebido| São recebidos| Em seguida|$)/g)) recP.push({ trecho: r[1], ns: [[num(r[2]), r[3]]] });
      for (const r of f.matchAll(/(São recebidos pela presidência, para posterior apreciação, os seguintes requerimentos:.*?)(?= Cumprida| Em seguida| É recebido| São recebidos|$)/g))
        recP.push({ trecho: r[1], ns: [...r[1].matchAll(/[:;]\s*nº (\d{1,3}(?:\.\d{3})*)\/(\d{4})/g)].map(x => [num(x[1]), x[2]]) });
      const nsP = recP.flatMap(r => r.ns);
      if (nsP.length) add({ b: faixa([pg, pagDe(ini + m.index + m[0].length - 2)]), c: `REQUERIMENTOS DE COMISSÃO: ${sg}, ${dt} - RECEBIDOS`, e: nsP.length,
        j: nsP.map(([n, y]) => `RQC ${n} ${y}`).join(" ou "), h: nsP.map(([n, y]) => `RQC ${n} ${y}`).join("\n"), nb: cabTxt + "\n(...)\n" + recP.map(r => r.trecho).join("\n") });
      for (const r of f.matchAll(/((?:Em seguida, )?é aprovado o relatório da visita (?:a|ao|à|aos|às) .*?realizada em (\d{1,2})\/(\d{1,2})\/(\d{4})\.)/gi))
        add({ b: faixa([pg, pagDe(ini + m.index + m[0].length - 2)]), c: `REQUERIMENTOS DE COMISSÃO: ${sg}, ${dt} - RELATÓRIO`, e: 1, j: "{VISITA}", h: "{VISITA}", nb: cabTxt + "\n(...)\n" + r[1], visita: { sigla: sg, data: `${r[4]}-${r[3].padStart(2, "0")}-${r[2].padStart(2, "0")}` } });
    } }
  if (vnBest) { const { vn, txts, pos } = vnBest;   // uma linha só; cada votação conta (a 2ª da mesma proposição entra com a sua página)
    out.splice(pos, 0, Object.assign({ d: "", e: 0, h: "", nb: "" }, { b: faixa(vn.props.map(x => x.pag)), c: "VOTAÇÕES NOMINAIS", e: vn.props.length,
      j: vn.props.map(x => `${ano4(x.prop)} e pág ${x.pag}`).join(" ou "), h: vn.props.map(x => `${ano4(x.prop)} – pág ${x.pag}`).join("\n"), nb: txts.join("\n\n") })); }
  // 4b. DECISÃO DA PRESIDÊNCIA publicada solta (fora da ata de Plenário): título em maiúsculas, em negrito
  { const vistos = new Set();
    for (const m of full.matchAll(/^DECISÃO DA PRESIDÊNCIA\n/gm)) {
      if (!negrito.has(m.index) || m.index < fimSumario) continue;
      let a = m.index; while (full.startsWith("DECISÃO DA PRESIDÊNCIA\n", a + 23)) a += 23;   // título repetido
      if (vistos.has(a)) continue; vistos.add(a);
      const corpo0 = a + 23, prox = negritos(corpo0, full.length).find(x => /^[A-ZÁÉÍÓÚÂÊÔÃÕÇ0-9ºª ,.–-]{6,}$/.test(x.t) && x.t !== "DECISÃO DA PRESIDÊNCIA");
      const b = prox ? prox.pos : Math.min(full.length, corpo0 + 3000), txt = full.slice(m.index, b);
      const u = new Map(); for (const r of refs(flat(full.slice(corpo0, b)))) if (!u.has(r)) u.set(r, pagDe(corpo0));
      if (u.size) add({ b: faixa([pagDe(m.index), pagDe(b - 2)]), c: "DECISÃO DA PRESIDÊNCIA", e: u.size,
        j: [...u].map(([k, p]) => `${ano4(k)} e pág ${p}`).join(" ou "), h: [...u].map(([k, p]) => `${ano4(k)} – pág ${p}`).join("\n"), nb: txt.trim() });
    } }
  // 5. MATÉRIA DE REUNIÃO DO PLENÁRIO
  { const s = secao("MATÉRIA DE REUNIÃO DO PLENÁRIO"); if (s) {
    const addT = o => add({ ...o, c: "TRAMITAÇÃO DE PROPOSIÇÕES: " + o.c });   // linhas desta seção levam o prefixo (a fórmula do T usa a data da reunião)
    const t = s.txt;
    // mensagens do governador com emenda/substitutivo
    for (const m of t.matchAll(/MENSAGEM Nº (\d+)\/(\d{4})\n([\s\S]*?)(?=\nMENSAGEM Nº|\nRECEBIMENTO DE PROPOSI|\nOF[IÍ]CIO|$)/g)) {
      const a = s.a + m.index, f = flat(m[3]);
      const alvo = f.match(/(emendas?|substitutivo) ao Projeto de Lei( Complementar)? nº ([\d.]+)\/(\d{4})/i);
      if (!alvo) continue;
      const tp = alvo[2] ? "PLC" : "PL", anex = f.match(/Anexe-se ao Projeto de Lei( Complementar)? nº ([\d.]+)\/(\d{4})/i);
      const desp = anex ? "ANEXAÇÃO" : (f.match(/– À (Comissão[^.]*)\./) || [, ""])[1];
      // um lançamento só, na proposição que recebe a emenda/substitutivo (a mensagem não é processo no Silegis).
      // Anexação a outra proposição é quase sempre erro do DL, retificado por errata (MSG 304/2026: "Anexe-se ao PLC 72" -> PLC 71)
      const J = [`${tp} ${num(alvo[3])} ${alvo[4]} e pág ${pagDe(a)}`];
      const corpo = m[3].slice(0, m[3].indexOf("governador do Estado.") + 21);
      addT({ b: faixa([pagDe(a), pagDe(a + m[0].length - 2)]), c: "MENSAGEM DO GOVERNADOR QUE ENCAMINHA EMENDA OU SUBSTITUTIVO" + (desp ? ", " + desp.toUpperCase() : ""), e: J.length, j: J.join(" ou "), h: J.map(x => x.replace(" e pág ", " – pág ")).join("\n"),
        nb: "MENSAGEM Nº " + m[1] + "/" + m[2] + "\n" + corpo + (anex ? "\n(...)\n" + anex[0] + "." : "") });
    }
    // requerimentos recebidos
    const ir = t.search(/\nREQUERIMENTOS\n/);
    if (ir >= 0) {
      const fr = t.slice(ir).search(/\n(RECEBIMENTO DE SUBSTITUTIVO|RECEBIMENTO DE EMENDA|COMUNICAÇÃO DA PRESIDÊNCIA|LEITURA DE COMUNICAÇÕES|OFÍCIOS?\n|PARECER )/);
      const bloco = t.slice(ir, fr < 0 ? t.length : ir + fr);
      const com = new Set();
      const cp = t.match(/Comunicação da Presidência\n([\s\S]*?)Publique-se/);
      if (cp) for (const x of flat(cp[1]).matchAll(/(\d{1,2}\.\d{3})(?=[\s,e/]|$)/g)) com.add(num(x[1]));
      const itens = [];
      for (const m of bloco.matchAll(/(?:^|\n)(Nº (\d{1,2}\.\d{3})(?:\/\d{4})?, [\s\S]*?)(?=\nNº \d{1,2}\.\d{3}|$)/g)) {
        const a = s.a + ir + m.index + (m[0][0] === "\n" ? 1 : 0); let f = flat(m[1]);
        // dois requerimentos na mesma linha ("... (– À Comissão X.) Nº 20.734, da ...")
        const partes = f.split(/(?<=\.\))\s+(?=Nº \d{1,2}\.\d{3})/);
        for (const pt of partes) {
          const n = num(pt.match(/Nº (\d{1,2}\.\d{3})/)[1]);
          const d = pt.match(/\(–\s*([^)]*?)\.?\)\s*$/); const desp = d ? d[1] : "";
          let cat;
          if (/Anexe-se/.test(desp)) cat = "ANEXAÇÃO";
          else if (/^À(s)? Comiss/.test(desp)) cat = "COMISSÕES TEMÁTICAS";
          else if (/^À Mesa/.test(desp)) cat = /em que requer(em)? (à Mesa|a realização de semin|a realização de ciclo|a realização de f[oó]rum)/.test(pt) ? "MESA DA ASSEMBLEIA, ENCAMINHADOS PARA PROVIDÊNCIA INTERNA" : "MESA DA ASSEMBLEIA, VOTADO EM PLENÁRIO";
          else cat = com.has(n) ? "SEM DESPACHO, COM COMUNICAÇÃO" : "SEM DESPACHO, SEM COMUNICAÇÃO";
          const aut = (pt.match(/^Nº [\d./]+, d[aoe]s? (.*?)(?:,| e outros,)? em que/) || [, ""])[1];
          itens.push({ n, p: pagDe(a), cat, desp, aut, pt });
        }
      }
      const ord = ["COMISSÕES TEMÁTICAS", "MESA DA ASSEMBLEIA, VOTADO EM PLENÁRIO", "MESA DA ASSEMBLEIA, ENCAMINHADOS PARA PROVIDÊNCIA INTERNA", "SEM DESPACHO, COM COMUNICAÇÃO", "SEM DESPACHO, SEM COMUNICAÇÃO", "ANEXAÇÃO"];
      for (const cat of ord) {
        const L = itens.filter(x => x.cat === cat).sort((x, y) => +x.n - +y.n);
        if (!L.length) continue;
        const ano = (bloco.match(/Nº \d{1,2}\.\d{3}\/(\d{4})/) || [, ""])[1];
        addT({ b: faixa(L.map(x => x.p)), c: "APRESENTAÇÃO DE PROPOSIÇÕES: REQUERIMENTOS - " + cat, e: L.length,
          j: L.map(x => `RQN ${x.n} ${ano} e pág ${x.p}` + (cat === "COMISSÕES TEMÁTICAS" ? " e " + sigla(x.desp) : "")).join(" ou "),
          h: L.map(x => `RQN ${x.n} ${ano} – pág ${x.p}` + (cat === "COMISSÕES TEMÁTICAS" ? " – " + x.desp.replace(/^Às? /, "") : cat === "ANEXAÇÃO" ? " – " + (x.desp.match(/Anexe-se a[o]? (.*?)(,|$)/) || [, ""])[1] : "")).join("\n"),
          nb: "REQUERIMENTOS\n" + L.map(x => cat === "COMISSÕES TEMÁTICAS" ? `Nº ${x.n.replace(/(\d+)(\d{3})$/, "$1.$2")}/${ano} – ${x.aut} → ${x.desp.replace(/^Às? /, "")}` : x.pt).join("\n") });
      }
    }
    // substitutivos e emendas recebidos
    const ie = t.search(/\nRECEBIMENTO DE (SUBSTITUTIVO|EMENDA)/);
    if (ie >= 0) {
      const fe = t.slice(ie + 5).search(/\n(COMUNICAÇÃO DA PRESIDÊNCIA|LEITURA DE COMUNICAÇÕES|RECEBIMENTO DE PROPOSI|PARECER )/);
      const bloco = t.slice(ie + 1, fe < 0 ? t.length : ie + 5 + fe), a0 = s.a + ie + 1;
      const ps = new Map();
      for (const m of bloco.matchAll(/(?:SUBSTITUTIVO Nº \d+ AO|EMENDAS? (?:Nº \d+ )?AO) (PROJETO DE LEI COMPLEMENTAR|PROJETO DE LEI|PROJETO DE RESOLUÇÃO|PROPOSTA DE EMENDA À CONSTITUIÇÃO) Nº ([\d.]+)\/(\d{4})/g)) {
        const tp = { "PROJETO DE LEI": "PL", "PROJETO DE LEI COMPLEMENTAR": "PLC", "PROJETO DE RESOLUÇÃO": "PRE", "PROPOSTA DE EMENDA À CONSTITUIÇÃO": "PEC" }[m[1]];
        const k = `${tp} ${num(m[2])} ${m[3]}`; if (!ps.has(k)) ps.set(k, { p: pagDe(a0 + m.index), o: [] });
        ps.get(k).o.push(m[0]);
      }
      if (ps.size) addT({ b: faixa([pagDe(a0), pagDe(a0 + bloco.length - 2)]), c: "EMENDAS OU SUBSTITUTIVOS PUBLICADOS", e: ps.size,
        j: [...ps].map(([k, v]) => `${k} e pág ${v.p}`).join(" ou "), h: [...ps].map(([k, v]) => `${k} – pág ${v.p} – ${v.o.length} ${v.o.length > 1 ? "itens" : "item"}`).join("\n"),
        nb: bloco.split("\n").filter(l => /^(RECEBIMENTO|– Fo|seguinte|SUBSTITUTIVO Nº|EMENDAS? )/.test(l)).join("\n") });
    }
    // Comunicação da Presidência (aprovação conclusiva)
    { const i = t.indexOf("\nCOMUNICAÇÃO DA PRESIDÊNCIA\n"); if (i >= 0) {
      const f = t.indexOf("Publique-se", i); const bl = t.slice(i + 1, f > 0 ? t.indexOf("\n", f) : i + 3000);
      const ns = [...flat(bl.slice(bl.indexOf("Requerimentos"))).matchAll(/(\d{1,2}\.\d{3})(?:\/(\d{4}))?/g)];
      const ano = (bl.match(/\/(\d{4}), d/) || [, ""])[1];
      // faixas "20.428 a 20.434"
      const lista = []; const fb = flat(bl);
      for (const x of fb.matchAll(/(\d{1,2}\.\d{3})(?:\/\d{4})?(?:\s+a\s+(\d{1,2}\.\d{3}))?/g)) { const a = +num(x[1]), b = x[2] ? +num(x[2]) : a; for (let k = a; k <= b; k++) lista.push(String(k)); }
      if (lista.length) addT({ b: String(pagDe(s.a + i + 1)), c: "COMUNICAÇÃO DA PRESIDÊNCIA", e: lista.length, j: lista.map(n => `RQN ${n} ${ano}`).join(" ou "), h: lista.map(n => `RQN ${n} ${ano}`).join("\n"), nb: bl.trim() });
    } }
    // Leitura de Comunicações
    { const i = t.indexOf("\nLEITURA DE COMUNICAÇÕES\n"); if (i >= 0) {
      const f = t.indexOf("(Ciente. Publique-se.)", i); const bl = t.slice(i + 1, f > 0 ? f + 22 : i + 4000);
      const L = []; let tp = "RQN", ano = "";
      const fb = flat(bl);
      for (const x of fb.matchAll(/(Requerimentos?|Projetos? de Lei Complementar|Projetos? de Lei|Propostas? de A[cç][aã]o Legislativa)|(\d{1,2}\.\d{3}|\d{1,4})(?:\/(\d{4}))?(?:\s+a\s+(\d{1,2}\.\d{3}|\d{1,4})(?:\/(\d{4}))?)?/g)) {
        if (x[1]) { tp = /Complementar/.test(x[1]) ? "PLC" : /^Proj/.test(x[1]) ? "PL" : /^Prop/.test(x[1]) ? "PLE" : "RQN"; continue; }
        const y = x[3] || x[5]; const a = +num(x[2]), b = x[4] ? +num(x[4]) : a;
        if (!y && !/^\d{1,2}\.\d{3}$/.test(x[2]) && !L.some(z => z.semAno)) continue;   // número solto (ordinal etc.)
        if (/ª|º/.test(fb.slice(x.index + x[0].length, x.index + x[0].length + 1))) continue;
        for (let k = a; k <= b; k++) L.push({ tp, n: k, ano: y || "", semAno: !y });
        if (y) for (const z of L) if (z.semAno) { z.ano = y; z.semAno = false; }
      }
      const Ls = [...new Set(L.filter(z => z.ano && z.n > 31).map(z => `${z.tp} ${z.n} ${z.ano}`))];
      if (Ls.length) addT({ b: faixa([pagDe(s.a + i + 1), pagDe(s.a + i + bl.length)]), c: "LEITURA DE COMUNICAÇÕES", e: Ls.length, j: Ls.join(" ou "), h: Ls.join("\n"), nb: bl.trim() });
    } }
    // Parecer de Plenário sobre emendas (relator designado)
    for (const m of t.matchAll(/PARECER SOBRE AS? EMENDAS? (?:NºS? [\d E,]+ )?AO (PROJETO DE LEI COMPLEMENTAR|PROJETO DE LEI) Nº ([\d.]+)\/(\d{4})\n([\s\S]*?)Sala das Reuniões, ([^\n]*)\n([^\n]*), relator/g)) {
      const a = s.a + m.index, tp = /COMPLEMENTAR/.test(m[1]) ? "PLC" : "PL";
      const c = flat((m[4].match(/Conclusão\n([\s\S]*?)(\nSUBSTITUTIVO|$)/) || [, ""])[1]);
      const sub = c.match(/na forma do Substitutivo nº (\d+)/i);
      const turno = /2º turno/.test(m[4]) ? "2º turno" : "1º turno";
      const comissao = (m[4].match(/esta (Comissão de [^,]+?)(,| opinou| emit)/) || [, ""])[1];
      add({ b: faixa([pagDe(a), pagDe(a + m[0].length - 2)]), c: "PARECERES - " + (tp === "PLC" ? "PROJETOS DE LEI COMPLEMENTAR" : "PROJETOS DE LEI"), d: turno, e: 1,
        j: `${tp} ${num(m[2])} ${m[3]} e pág ${pagDe(a)} mesmo Plenário mesmo ${m[6].trim()} mesmo ${dataBR(m[5])} mesmo ${sub ? "aprovação na forma do substitutivo " + sub[1] : "aprovação"}`,
        h: `${tp} ${num(m[2])} ${m[3]} – pág ${pagDe(a)} – parecer de Plenário – relator ${m[6].trim()}`, nb: m[0].split("\n")[0] + "\nConclusão\n" + c + "\nSala das Reuniões, " + m[5] + "\n" + m[6] + ", relator." });
    }
  } }
  // 9. PARECERES
  { const s = secao("PARECERES"); if (s) {
    const TP = { "PROJETO DE LEI": "PL", "PROJETO DE LEI COMPLEMENTAR": "PLC", "PROJETO DE RESOLUÇÃO": "PRE" };
    const grupos = new Map();
    // "PARECER SOBRE AS EMENDAS NºS 1 A 12 AO PROJETO DE LEI Nº ..." vira o grupo "PARECERES - EMENDAS" (sem turno)
    const re = /PARECER (?:(PARA O 1º TURNO|PARA O 2º TURNO|DE 1º TURNO|DE 2º TURNO|PARA TURNO ÚNICO|DE TURNO ÚNICO|DE REDAÇÃO FINAL) DO|SOBRE AS? EMENDAS?[^\n]*? AO) (PROJETO DE LEI COMPLEMENTAR|PROJETO DE LEI|PROJETO DE RESOLUÇÃO) Nº ([\d.]+)\/(\d{4})\n/g;
    const ms = [...s.txt.matchAll(re)];
    ms.forEach((m, k) => {
      const em = !m[1];
      const a = s.a + m.index, fimB = k + 1 < ms.length ? ms[k + 1].index : s.txt.length;
      const bl = s.txt.slice(m.index, fimB), f = flat(bl);
      const com = (bl.split("\n")[1] || "").trim();
      const sala = (f.match(/Sala (?:das Comissões|de Reuniões da Mesa da Assembleia|das Reuniões)[^,]*, ([^.]*?\d{4})\.? (.*?)\.(?= |$)/) || []);   // às vezes sem ponto depois da data; parecer da Mesa: "Sala de Reuniões da Mesa da Assembleia"
      const rel = sala[2] ? ((sala[2].match(/([^–]*?), (?:presidente e )?relatora?/) || [, "?"])[1].trim()) : "?";
      const rf = !em && /REDAÇÃO FINAL/.test(m[1]);
      const conc = rf ? (f.match(/(O Projeto .*?)(?= Vem agora|$)/) || [, ""])[1] : (f.match(/Conclus[ãa]o (.*?)(?= SUBSTITUTIVO Nº| Sala das Comissões|$)/) || [, ""])[1];
      const sub = !rf && conc.match(/Substitutivo nº (\d+)/i);
      const cl = rf ? "aprovação" : sub ? "aprovação na forma do substitutivo " + sub[1] : /constitucionalidade/.test(conc) && /Justiça/.test(com) ? "constitucionalidade" : "aprovação";
      const turno = em ? "" : rf ? "redação final" : /2º/.test(m[1]) ? "2º turno" : /1º/.test(m[1]) ? "1º turno" : "turno único";
      const tp = TP[m[2]], ch = (em ? "EMENDAS" : m[2]) + "|" + turno;
      if (!grupos.has(ch)) grupos.set(ch, []);
      grupos.get(ch).push({ p: pagDe(a), pf: pagDe(a + bl.length - 2), tp, n: num(m[3]), ano: m[4], com, rel, data: dataBR(sala[1] || ""), cl,
        nb: bl.split("\n")[0] + "\n" + com + "\n" + (rf ? "" : "Conclusão ") + conc.slice(0, 330) + "\n" + (sala[0] || "") });
    });
    const plural = { "PROJETO DE LEI": "PROJETOS DE LEI", "PROJETO DE LEI COMPLEMENTAR": "PROJETOS DE LEI COMPLEMENTAR", "PROJETO DE RESOLUÇÃO": "PROJETOS DE RESOLUÇÃO", "EMENDAS": "EMENDAS" };
    const ordT = ["turno único", "1º turno", "2º turno", "redação final", ""];
    for (const [ch, L] of [...grupos].sort((x, y) => ordT.indexOf(x[0].split("|")[1]) - ordT.indexOf(y[0].split("|")[1]))) {
      const [tipo, turno] = ch.split("|");
      add({ b: faixa([L[0].p, L[L.length - 1].pf]), c: "PARECERES - " + plural[tipo], ...(turno ? { d: turno } : {}), e: L.length,
        j: L.map(x => `${x.tp} ${x.n} ${x.ano}${turno ? " e " + ({ "1º turno": "primeiro turno", "2º turno": "segundo turno" }[turno] || turno) : ""} e pág ${x.p} mesmo ${comCurta(x.com)} mesmo ${x.rel} mesmo ${x.data} mesmo ${x.cl}`).join(" ou "),
        h: L.map(x => `${x.tp} ${x.n} ${x.ano} – pág ${x.p} – ${x.com.replace(/^Comissão (de|do|da|dos) /, "")} – ${x.rel} – ${x.cl}`).join("\n"),
        nb: L.map(x => x.nb).join("\n\n") });
    }
  } }
  // 10. RELATÓRIOS DE VISITA: uma linha por relatório (o DL pode trazer vários da mesma comissão, DL 23/12/2026).
  //     J = todos os RQC de origem ("Atendendo aos Requerimentos de Comissão nº 23.983/2026, 23.984/2026 e 23.985/2026";
  //     às vezes só "Requerimento nº 12.530/2025", que também é RQC); E = quantidade de RQC.
  //     Título com a data de aprovação ("Sala das Comissões, 10 de dezembro de 2026") em dd/mm/aaaa; páginas até o início do próximo.
  { const s = secao("RELATÓRIOS DE VISITA"); if (s) {
    const ini = [...s.txt.matchAll(/RELATÓRIO DE VISITA\n(Comissão [^\n]*)\n/g)];
    ini.forEach((m, k) => {
      const fim = k + 1 < ini.length ? ini[k + 1].index : s.txt.length, corpo = s.txt.slice(m.index, fim);
      const at = corpo.match(/Atendendo\s+a[os]{0,2}\s+Requerimentos?\s+(?:de\s+Comissão\s+)?n[º°o]s?\s*((?:[\d.]+\/\d{4}(?:\s*,\s*|\s+e\s+)?)+)/i);
      const rqs = at ? [...at[1].matchAll(/([\d.]+)\/(\d{4})/g)].map(x => `RQC ${num(x[1])} ${x[2]}`) : [];
      const fe = corpo.match(/Sala das (?:Comissões|Reuniões)[^,\n]*,\s*(\d{1,2})\s*º?\s+de\s+([a-zç]+)\s+de\s+(\d{4})/i);
      const vis = corpo.match(/(?:visitou|realizou),? em (\d{1,2})\/(\d{1,2})\/(\d{4})/);
      const dd = (d, mm, a) => `${String(d).padStart(2, "0")}/${String(mm).padStart(2, "0")}/${a}`;
      const dia = fe && MESES[fe[2].toLowerCase()] ? dd(+fe[1], MESES[fe[2].toLowerCase()], fe[3]) : vis ? dd(+vis[1], +vis[2], vis[3]) : "?";
      if (!rqs.length) rqs.push("?");   // RQC de origem não citado: fica "?" para preencher à mão
      add({ b: faixa([pagDe(s.a + m.index), pagDe(s.a + Math.max(m.index, fim - 2))]), c: `RELATÓRIO DE VISITA: ${sigla(m[1])}, ${dia}`, e: rqs.length,
        j: rqs.join(" ou "), h: rqs.join("\n"), nb: corpo.slice(0, 900).trim() + "\n(...)" + (fe ? "\n" + fe[0] + "." : "") });
    });
  } }
  // 11. ERRATAS: uma por matéria ("PROJETO DE RESOLUÇÃO Nº 148/2026", "MENSAGEM Nº 304/2026"...)
  { const s = secao("ERRATAS"); if (s) {
    const TPE = { "PROJETO DE LEI COMPLEMENTAR": "PLC", "PROJETO DE LEI": "PL", "PROJETO DE RESOLUÇÃO": "PRE", "PROPOSTA DE EMENDA À CONSTITUIÇÃO": "PEC", "REQUERIMENTO": "RQN", "REQUERIMENTO DE COMISSÃO": "RQC", "MENSAGEM": "MSG", "VETO": "VET" };
    const L = [];
    const RE_TIT = /^(PROJETO DE LEI COMPLEMENTAR|PROJETO DE LEI|PROJETO DE RESOLUÇÃO|PROPOSTA DE EMENDA À CONSTITUIÇÃO|REQUERIMENTO DE COMISSÃO|REQUERIMENTO|MENSAGEM|VETO) Nº ([\d.]+)\/(\d{4})$/gm;
    const tits = [...s.txt.matchAll(RE_TIT)];
    tits.forEach((m, i) => {
      const p = pagDe(s.a + m.index);
      // errata do próprio número ("onde se lê: “2.630/2026”, leia-se: “20.630/2026”", DL 18/12/2026): lança no número certo
      const cp = s.txt.slice(m.index + m[0].length, i + 1 < tits.length ? tits[i + 1].index : undefined)
        .match(/onde se l[eê]\s*:?\s*[“"]\s*(?:n[º°o]\s*)?([\d.]+)\/(\d{4})\s*[”"]\s*,?\s*leia-se\s*:?\s*[“"]\s*(?:n[º°o]\s*)?([\d.]+)\/(\d{4})\s*[”"]/i);
      const k = cp && num(cp[1]) === num(m[2]) && cp[2] === m[3] ? `${TPE[m[1]]} ${num(cp[3])} ${cp[4]}` : `${TPE[m[1]]} ${num(m[2])} ${m[3]}`;
      // errata de mensagem: a mensagem não é processo no Silegis, tramita dentro da proposição a que foi anexada.
      // O lançamento vai na proposição citada no "leia-se" (a do "onde se lê" fica de fora)
      if (TPE[m[1]] === "MSG") {
        // só a proposição do "leia-se": a do "onde se lê" nunca recebeu a mensagem no Silegis (DL 04/12/2026: MSG 304 -> PLC 71, não PLC 72)
        const corpo0 = s.txt.slice(m.index + m[0].length, i + 1 < tits.length ? tits[i + 1].index : undefined);
        const corpo = /leia-se/i.test(corpo0) ? corpo0.replace(/onde se l[eê]\s*:?\s*[“"][^”"]*[”"]/gi, " ") : corpo0;
        const cit = [...corpo.matchAll(/(Projeto de Lei Complementar|Projeto de Lei|Projeto de Resolução|Proposta de Emenda à Constituição)\s+nº\s+([\d.]+)\/(\d{4})/gi)]
          .map(r => `${TPE[r[1].toUpperCase()]} ${num(r[2])} ${r[3]}`);
        if (cit.length) { for (const kr of cit) if (!L.some(x => x.k === kr)) L.push({ k: kr, p }); return; }
      }
      if (!L.some(x => x.k === k)) L.push({ k, p });
    });
    if (L.length) add({ b: faixa(L.map(x => x.p)), c: "ERRATAS", e: L.length, j: L.map(x => `${x.k} e pág ${x.p}`).join(" ou "), h: L.map(x => `${x.k} – pág ${x.p}`).join("\n"), nb: s.txt.trim().slice(0, 3000) });
  } }
  for (const o of out) if (o.nb.length > 45000) o.nb = o.nb.slice(0, 45000) + "\n(...)";
  return { linhas: out, pendentes: pend };
}
