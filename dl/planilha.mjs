// MATE · DL → linhas da planilha MATE2026 (seção DIÁRIO DO LEGISLATIVO)
// Entrada: linhas do PDF {p, t, b} (página, texto, fração em negrito), como em rodar.mjs.
// Saída: { linhas: [{ b, c, d, e, j, h, nb }], pendentes: [...] }
//   b = páginas ("154 - 161"), c = título (coluna C), d = subdivisão (coluna D), e = quantidade,
//   j = lista horizontal (coluna J), h = nota vertical (coluna H), nb = nota da coluna B (trecho do diário).
// Proposições de Lei/Resoluções trazem o número da PRL/RN; o projeto de origem é resolvido em rodar.mjs
// (Dados Abertos) e entra no lugar de "{PRL 27.078}" / "{RN 5.673}".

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
const STOP = new Set(["de", "da", "do", "das", "dos", "e"]);
const comCurta = c => c.replace(/,/g, "").split(/\s+/).filter(w => !STOP.has(w.toLowerCase())).join(" ");
const flat = s => String(s).replace(/\s+/g, " ").trim();
const num = s => String(s).replace(/\./g, "");
const faixa = ps => { const a = Math.min(...ps), b = Math.max(...ps); return a === b ? String(a) : a + " - " + b; };
const dataBR = s => { const m = String(s).match(/(\d{1,2})º? de (\w+) de (\d{4})/); return m ? `${+m[1]} ${MESES[m[2].toLowerCase()]} ${m[3]}` : "?"; };

export function planilhaDL(linhas){
  // texto contínuo com marcas de página; sem cabeçalho/rodapé
  const ls = linhas.filter(l => !/^P[áa]gina \d+ de \d+/.test(l.t) && !/^(Segunda|Terça|Quarta|Quinta|Sexta)-feira, \d+ de \w+ de \d{4}$|^S[áa]bado, \d+ de/.test(l.t));
  let full = "", marcas = [];   // [pos, pagina]
  let pAnt = 0;
  for (const l of ls) { if (l.p !== pAnt) { marcas.push([full.length, l.p]); pAnt = l.p; } full += l.t + "\n"; }
  const pagDe = pos => { let p = 1; for (const [i, pg] of marcas) { if (i <= pos) p = pg; else break; } return p; };
  const negrito = new Set(); { let pos = 0; for (const l of ls) { if (l.b > 0.8) negrito.add(pos); pos += l.t.length + 1; } }
  // títulos de seção em negrito (linha inteira)
  const titulo = (rx, de = 0) => { const r = new RegExp(rx.source, "gm"); r.lastIndex = de; let m; while ((m = r.exec(full))) if (negrito.has(m.index)) return m.index; return -1; };
  const SECOES = ["RESOLUÇÕES", "PROPOSIÇÕES DE LEI COMPLEMENTAR", "PROPOSIÇÕES DE LEI", "LEIS", "ATAS", "MATÉRIA DE REUNIÃO DO PLENÁRIO", "MATÉRIA VOTADA", "ORDENS DO DIA", "EDITAIS DE CONVOCAÇÃO", "PARECERES", "RELATÓRIOS DE VISITA", "MATÉRIA ADMINISTRATIVA", "ERRATAS", "MANIFESTAÇÕES", "CORRESPONDÊNCIA DESPACHADA PELO 1º-SECRETÁRIO", "TRAMITAÇÃO DE PROPOSIÇÕES", "COMUNICAÇÕES DESPACHADAS PELO PRESIDENTE"];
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
      J.push(`{${tp} ${m[1]}} e pág ${p}`); H.push(`{${tp} ${m[1]}} – ${tp} ${m[1]} – pág ${p}`);
      NB.push(rot + " Nº " + m[1] + "\n" + em);
    }
    add({ b: pags(s.a, s.b), c: sec, e: its.length, j: J.join(" ou "), h: H.join("\n"), nb: NB.join("\n") });
  }
  // 4. ATAS DE COMISSÃO: RQC recebidos e aprovados, relatórios aprovados
  { const s = secao("ATAS"); const ini = s ? s.a : 0, fim = s ? s.b : (posSec["MATÉRIA DE REUNIÃO DO PLENÁRIO"] || full.length);
    const txt = full.slice(ini, fim);
    const atas = [...txt.matchAll(/ATA DA \d+ª REUNIÃO [\s\S]*?(?=ATA DA \d+ª REUNIÃO|$)/g)];
    for (const m of atas) {
      const a = ini + m.index, f = flat(m[0]);
      const cab = f.match(/^ATA DA \d+ª REUNIÃO (?:ORDINÁRIA|EXTRAORDINÁRIA|ESPECIAL|CONJUNTA)?\s*D[AO] (COMISSÃO .*?) NA \d+ª SESSÃO.*?EM (\d{1,2})º?\/(\d{1,2})\/\d{4}/);
      if (!cab) continue;   // ata de Plenário: votações nominais ficam fora (não há linha na planilha)
      const sg = sigla(cab[1]), dt = `${+cab[2]}/${+cab[3]}`, pg = pagDe(a), cabTxt = f.slice(0, f.indexOf(" Às ") > 0 ? f.indexOf(" Às ") : 160);
      const rec = [];
      for (const r of f.matchAll(/(É recebido pela presidência, submetido a votação e aprovado o Requerimento(?: em Comissão)? nº ([\d.]+)\/(\d{4}).*?)(?= Cumprida| É recebido| São recebidos| Em seguida|$)/g)) rec.push({ trecho: r[1], ns: [[num(r[2]), r[3]]] });
      for (const r of f.matchAll(/(São recebidos pela presidência, submetidos a votação, cada um por sua vez, e aprovados os seguintes requerimentos:.*?)(?= Cumprida| Em seguida| É recebido|$)/g))
        rec.push({ trecho: r[1], ns: [...r[1].matchAll(/nº (\d{1,2}\.\d{3})\/(\d{4})/g)].map(x => [num(x[1]), x[2]]) });
      const ns = rec.flatMap(r => r.ns);
      if (ns.length) add({ b: faixa([pg, pagDe(ini + m.index + m[0].length - 2)]), c: `REQUERIMENTOS DE COMISSÃO: ${sg}, ${dt} - RECEBIDOS E APROVADOS`, e: ns.length,
        j: ns.map(([n, y]) => `RQC ${n} ${y}`).join(" ou "), h: ns.map(([n, y]) => `RQC ${n} ${y}`).join("\n"), nb: cabTxt + "\n(...)\n" + rec.map(r => r.trecho).join("\n") });
      for (const r of f.matchAll(/((?:Em seguida, )?é aprovado o relatório da visita (?:a|ao|à|aos|às) .*?realizada em (\d{1,2})\/(\d{1,2})\/(\d{4})\.)/gi))
        add({ b: faixa([pg, pagDe(ini + m.index + m[0].length - 2)]), c: `REQUERIMENTOS DE COMISSÃO: ${sg}, ${dt} - RELATÓRIO`, e: 1, j: "{VISITA}", h: "{VISITA}", nb: cabTxt + "\n(...)\n" + r[1], visita: { sigla: sg, data: `${r[4]}-${r[3].padStart(2, "0")}-${r[2].padStart(2, "0")}` } });
    } }
  // 5. MATÉRIA DE REUNIÃO DO PLENÁRIO
  { const s = secao("MATÉRIA DE REUNIÃO DO PLENÁRIO"); if (s) {
    const t = s.txt;
    // mensagens do governador com emenda/substitutivo
    for (const m of t.matchAll(/MENSAGEM Nº (\d+)\/(\d{4})\n([\s\S]*?)(?=\nMENSAGEM Nº|\nRECEBIMENTO DE PROPOSI|\nOF[IÍ]CIO|$)/g)) {
      const a = s.a + m.index, f = flat(m[3]);
      const alvo = f.match(/(emendas?|substitutivo) ao Projeto de Lei( Complementar)? nº ([\d.]+)\/(\d{4})/i);
      if (!alvo) continue;
      const tp = alvo[2] ? "PLC" : "PL", anex = f.match(/Anexe-se ao Projeto de Lei( Complementar)? nº ([\d.]+)\/(\d{4})/i);
      const desp = anex ? "ANEXAÇÃO" : (f.match(/– À (Comissão[^.]*)\./) || [, ""])[1];
      const J = [`${tp} ${num(alvo[3])} ${alvo[4]} e pág ${pagDe(a)}`];
      if (anex) J.push(`${anex[1] ? "PLC" : "PL"} ${num(anex[2])} ${anex[3]} e pág ${pagDe(a + m[0].length - 2)}`);
      J.push(`MSG ${m[1]} ${m[2]} e pág ${pagDe(a)}`);
      const corpo = m[3].slice(0, m[3].indexOf("governador do Estado.") + 21);
      add({ b: faixa([pagDe(a), pagDe(a + m[0].length - 2)]), c: "MENSAGEM DO GOVERNADOR QUE ENCAMINHA EMENDA OU SUBSTITUTIVO" + (desp ? ", " + desp.toUpperCase() : ""), e: J.length, j: J.join(" ou "), h: J.map(x => x.replace(" e pág ", " – pág ")).join("\n"),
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
        add({ b: faixa(L.map(x => x.p)), c: "APRESENTAÇÃO DE PROPOSIÇÕES: REQUERIMENTOS - " + cat, e: L.length,
          j: L.map(x => `RQN ${x.n} ${ano} e pág ${x.p}`).join(" ou "),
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
      if (ps.size) add({ b: faixa([pagDe(a0), pagDe(a0 + bloco.length - 2)]), c: "EMENDAS OU SUBSTITUTIVOS PUBLICADOS", e: ps.size,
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
      if (lista.length) add({ b: String(pagDe(s.a + i + 1)), c: "COMUNICAÇÃO DA PRESIDÊNCIA", e: lista.length, j: lista.map(n => `RQN ${n} ${ano}`).join(" ou "), h: lista.map(n => `RQN ${n} ${ano}`).join("\n"), nb: bl.trim() });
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
      if (Ls.length) add({ b: faixa([pagDe(s.a + i + 1), pagDe(s.a + i + bl.length)]), c: "LEITURA DE COMUNICAÇÕES", e: Ls.length, j: Ls.join(" ou "), h: Ls.join("\n"), nb: bl.trim() });
    } }
    // Parecer de Plenário sobre emendas (relator designado)
    for (const m of t.matchAll(/PARECER SOBRE AS? EMENDAS? (?:NºS? [\d E,]+ )?AO (PROJETO DE LEI COMPLEMENTAR|PROJETO DE LEI) Nº ([\d.]+)\/(\d{4})\n([\s\S]*?)Sala das Reuniões, ([^\n]*)\n([^\n]*), relator/g)) {
      const a = s.a + m.index, tp = /COMPLEMENTAR/.test(m[1]) ? "PLC" : "PL";
      const c = flat((m[4].match(/Conclusão\n([\s\S]*?)(\nSUBSTITUTIVO|$)/) || [, ""])[1]);
      const sub = c.match(/na forma do Substitutivo nº (\d+)/i);
      const turno = /2º turno/.test(m[4]) ? "2º turno" : "1º turno";
      const comissao = (m[4].match(/esta (Comissão de [^,]+?)(,| opinou| emit)/) || [, ""])[1];
      add({ b: faixa([pagDe(a), pagDe(a + m[0].length - 2)]), c: "PARECERES - " + (tp === "PLC" ? "PROJETOS DE LEI COMPLEMENTAR" : "PROJETOS DE LEI"), d: turno, e: 1,
        j: `${tp} ${num(m[2])} ${m[3]} e pág ${pagDe(a)} mesmo ${comCurta(comissao)} mesmo ${m[6].trim()} mesmo ${dataBR(m[5])} mesmo ${sub ? "aprovação na forma do substitutivo " + sub[1] : "aprovação"}`,
        h: `${tp} ${num(m[2])} ${m[3]} – pág ${pagDe(a)} – parecer de Plenário – relator ${m[6].trim()}`, nb: m[0].split("\n")[0] + "\nConclusão\n" + c + "\nSala das Reuniões, " + m[5] + "\n" + m[6] + ", relator." });
    }
  } }
  // 9. PARECERES
  { const s = secao("PARECERES"); if (s) {
    const TP = { "PROJETO DE LEI": "PL", "PROJETO DE LEI COMPLEMENTAR": "PLC", "PROJETO DE RESOLUÇÃO": "PRE" };
    const grupos = new Map();
    const re = /PARECER (PARA O 1º TURNO|PARA O 2º TURNO|DE 1º TURNO|DE 2º TURNO|PARA TURNO ÚNICO|DE TURNO ÚNICO|DE REDAÇÃO FINAL) DO (PROJETO DE LEI COMPLEMENTAR|PROJETO DE LEI|PROJETO DE RESOLUÇÃO) Nº ([\d.]+)\/(\d{4})\n/g;
    const ms = [...s.txt.matchAll(re)];
    ms.forEach((m, k) => {
      const a = s.a + m.index, fimB = k + 1 < ms.length ? ms[k + 1].index : s.txt.length;
      const bl = s.txt.slice(m.index, fimB), f = flat(bl);
      const com = (bl.split("\n")[1] || "").trim();
      const sala = (f.match(/Sala das Comissões, ([^.]*)\. (.*?)\.(?= |$)/) || []);
      const rel = sala[2] ? ((sala[2].match(/([^–]*?), (?:presidente e )?relatora?/) || [, "?"])[1].trim()) : "?";
      const rf = /REDAÇÃO FINAL/.test(m[1]);
      const conc = rf ? (f.match(/(O Projeto .*?)(?= Vem agora|$)/) || [, ""])[1] : (f.match(/Conclus[ãa]o (.*?)(?= SUBSTITUTIVO Nº| Sala das Comissões|$)/) || [, ""])[1];
      const sub = !rf && conc.match(/Substitutivo nº (\d+)/i);
      const cl = rf ? "aprovação" : sub ? "aprovação na forma do substitutivo " + sub[1] : /constitucionalidade/.test(conc) && /Justiça/.test(com) ? "constitucionalidade" : "aprovação";
      const turno = rf ? "redação final" : /2º/.test(m[1]) ? "2º turno" : /1º/.test(m[1]) ? "1º turno" : "turno único";
      const tp = TP[m[2]], ch = m[2] + "|" + turno;
      if (!grupos.has(ch)) grupos.set(ch, []);
      grupos.get(ch).push({ p: pagDe(a), pf: pagDe(a + bl.length - 2), tp, n: num(m[3]), ano: m[4], com, rel, data: dataBR(sala[1] || ""), cl,
        nb: bl.split("\n")[0] + "\n" + com + "\n" + (rf ? "" : "Conclusão ") + conc.slice(0, 330) + "\n" + (sala[0] || "") });
    });
    const plural = { "PROJETO DE LEI": "PROJETOS DE LEI", "PROJETO DE LEI COMPLEMENTAR": "PROJETOS DE LEI COMPLEMENTAR", "PROJETO DE RESOLUÇÃO": "PROJETOS DE RESOLUÇÃO" };
    const ordT = ["turno único", "1º turno", "2º turno", "redação final"];
    for (const [ch, L] of [...grupos].sort((x, y) => ordT.indexOf(x[0].split("|")[1]) - ordT.indexOf(y[0].split("|")[1]))) {
      const [tipo, turno] = ch.split("|");
      add({ b: faixa([L[0].p, L[L.length - 1].pf]), c: "PARECERES - " + plural[tipo], d: turno, e: L.length,
        j: L.map(x => `${x.tp} ${x.n} ${x.ano} e pág ${x.p} mesmo ${comCurta(x.com)} mesmo ${x.rel} mesmo ${x.data} mesmo ${x.cl}`).join(" ou "),
        h: L.map(x => `${x.tp} ${x.n} ${x.ano} – pág ${x.p} – ${x.com.replace(/^Comissão (de|do|da|dos) /, "")} – ${x.rel} – ${x.cl}`).join("\n"),
        nb: L.map(x => x.nb).join("\n\n") });
    }
  } }
  // 10. RELATÓRIOS DE VISITA
  { const s = secao("RELATÓRIOS DE VISITA"); if (s) {
    for (const m of s.txt.matchAll(/RELATÓRIO DE VISITA\n(Comissão [^\n]*)\n[\s\S]*?Requerimento de Comissão nº ([\d.]+)\/(\d{4})[\s\S]*?visitou,? em (\d{1,2})\/(\d{1,2})\/\d{4}/g)) {
      const a = s.a + m.index;
      add({ b: faixa([pagDe(a), pagDe(s.b - 2)]), c: `RELATÓRIO DE VISITA: ${sigla(m[1])}, ${+m[4]}/${+m[5]}`, e: 1, j: `RQC ${num(m[2])} ${m[3]}`, h: `RQC ${num(m[2])} ${m[3]}`, nb: s.txt.slice(m.index, m.index + 900).trim() + "\n(...)" });
    }
  } }
  for (const o of out) if (o.nb.length > 45000) o.nb = o.nb.slice(0, 45000) + "\n(...)";
  return { linhas: out, pendentes: pend };
}
