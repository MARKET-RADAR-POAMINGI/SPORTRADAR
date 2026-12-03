// Esecuzione su GitHub Actions: legge/scrive lo stato su file e usa il motore comune (cycle.mjs).
import fs from "node:fs";
import path from "node:path";
import { runCycleCore } from "./cycle.mjs";

const env = process.env;
const STATE_FILE = env.STATE_FILE || "state/sport.json";

function load(){ try{ return JSON.parse(fs.readFileSync(STATE_FILE, "utf8")); }catch(e){ return null; } }
function save(s){
  fs.mkdirSync(path.dirname(STATE_FILE), { recursive: true });
  fs.writeFileSync(STATE_FILE + ".tmp", JSON.stringify(s));
  fs.renameSync(STATE_FILE + ".tmp", STATE_FILE);
}

export async function runCycle(deps = {}){
  const r = await runCycleCore(load(), env, { now: deps.now, reset: env.RESET === "1", resume: env.RESUME === "1", force: env.FORCE === "1", fetcher: deps.fetcher, oddsApi: deps.oddsApi, noNotify: deps.noNotify });
  console.log(r.log);
  if(r.changed) save(r.state);
  return r.state;
}

if(import.meta.url === "file://" + process.argv[1]){
  runCycle().catch(e => { console.error(e); process.exit(1); });
}
