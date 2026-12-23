import fs from "node:fs"; import { extrairDL } from "./extrair.js";
const L=JSON.parse(fs.readFileSync("/tmp/ll17.json"));
for(const g of extrairDL(L)) console.log(g.pag,"|",g.desc,"|",g.props.length,"|",g.props.slice(0,4).map(x=>x.prop).join(","));
