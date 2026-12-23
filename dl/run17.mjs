import fs from "node:fs";
import { planilhaDL } from "./planilha.mjs";
const raw=fs.readFileSync("/tmp/dl17.txt","utf8").split("\n");
const out=[];
for(const x of raw){const m=x.match(/^(\d+)([* ])\| (.*)$/);if(!m)continue;const o={p:+m[1],t:m[3].replace(/(\d) \/ ?(\d{4})/g,"$1/$2").replace(/(\d) ?\/ (\d{4})/g,"$1/$2"),b:m[2]=="*"?1:0};const pv=out[out.length-1];
 if(pv&&pv.p===o.p&&o.b&&pv.b&&false)pv.t+=" "+o.t;else out.push(o);}
fs.writeFileSync("/tmp/ll17.json",JSON.stringify(out));
const P=planilhaDL(out);
fs.writeFileSync("/tmp/p17.json",JSON.stringify(P,null,1));
for(const l of P.linhas)console.log(l.b,"|",l.c,"|",l.d||"","|",l.e);
console.log("pend",P.pendentes.length);
