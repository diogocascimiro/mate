import fs from "node:fs"; import { extrairDL } from "./extrair.js";
const L=JSON.parse(fs.readFileSync("/tmp/ll17.json"));
fs.writeFileSync("/tmp/g17.json",JSON.stringify(extrairDL(L)));
