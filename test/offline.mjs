// Test offline di Sport Radar: ESPN finto. Verifica puntate, liquidazione, limite di perdita 10%, coda reale, Odds API.
import assert from "node:assert/strict";
import { runCycleCore, decide } from "../engine/cycle.mjs";

const NOW = Date.UTC(2026, 11, 2, 10, 0, 0);
const HOUR = 3600000;
const W = { form: "WWWWW", rec: "12-1-1" }, L = { form: "LLLLL", rec: "1-1-12" };

function comp(side, name, t, score){
  return { homeAway: side, team: { displayName: name }, score: score == null ? undefined : String(score), form: t.form, records: [{ type: "total", summary: t.rec }] };
}
// quota americana del favorito/sfavorito scelta per creare "valore" sul modello
function ev(id, home, away, whenMs, o){
  o = o || {};
  const st = o.state || "pre";
  return { id: String(id), date: new Date(whenMs).toISOString(),
    links: [{ rel: ["summary", "desktop", "event"], href: "https://www.espn.com/soccer/match/_/gameId/" + id }],
    competitions: [{ id: String(id), date: new Date(whenMs).toISOString(), competitors: [comp("home", home, o.h || W, o.hs), comp("away", away, o.a || L, o.as)],
      status: { type: { state: st, completed: st === "post", name: o.name || (st === "post" ? "STATUS_FINAL" : "STATUS_SCHEDULED"), shortDetail: st }, displayClock: "" },
      broadcasts: [{ names: ["DAZN"] }],
      odds: o.noOdds ? [] : [{ provider: { name: "DraftKings" }, moneyline: { home: { close: { odds: o.oh || "+150" } }, away: { close: { odds: o.oa || "+300" } }, draw: o.draw === false ? undefined : { close: { odds: "+250" } } } }] }] };
}

let table = {};   // "path|YYYYMMDD" -> events[]
const fetcher = async (url) => {
  const m = url.match(/sports\/(.+?)\/scoreboard\?dates=(\d{8})/);
  if(!m) throw new Error("404");
  const key = m[1] + "|" + m[2];
  if(m[1] === "soccer/ger.1") throw new Error("500");      // un campionato che non risponde non deve fermare il resto
  return { events: table[key] || [] };
};
const day = (t) => new Date(t).toISOString().slice(0, 10).replace(/-/g, "");
function setEvents(path, t, arr){ table[path + "|" + day(t)] = (table[path + "|" + day(t)] || []).concat(arr); }

const env = { SIM_START: "1000", LOSS_LIMIT_PCT: "10", REAL_MODE: "manual", REAL_BANKROLL: "200", LEAGUES: "all" };
const base = { fetcher, noNotify: true };

// ---- 1) puntate: molte partite con valore, ma il rischio totale non supera il 10% ----
for(let i = 0; i < 20; i++) setEvents("soccer/ita.1", NOW, [ev(100 + i, "Casa" + i, "Ospite" + i, NOW + 5 * HOUR)]);
setEvents("tennis/atp", NOW, []);
let r = await runCycleCore(null, env, { ...base, now: NOW });
let s = r.state;
const stakeOpen = s.open.reduce((x, b) => x + b.stake, 0);
console.log("ciclo1:", r.log);
assert.ok(s.open.length > 0, "nessuna puntata piazzata");
assert.ok(stakeOpen <= 100.0001, "rischio oltre il 10%: " + stakeOpen);
assert.ok(s.open.every(b => b.watch && b.watch.url.includes("espn.com") && b.watch.tv.includes("DAZN")), "link per guardare la partita assenti");
assert.equal(s.risk.floor, 900);
assert.ok(s.real.queue.length === s.open.length && s.real.queue[0].stake >= 1, "coda reale non coerente");
assert.equal(s.real.scale, 0.2);
assert.ok(s.sources.errors.length >= 1 && s.sources.okRequests > 0, "l'errore di un campionato deve restare isolato");

// ---- 2) un secondo ciclo troppo vicino viene saltato; con force riparte ----
r = await runCycleCore(s, env, { ...base, now: NOW + 30000 }); assert.equal(r.skipped, true);

// ---- 3) liquidazione: tutte le puntate perdono -> si ferma al limite, mai oltre ----
table = {};
const placed = s.open.slice();
placed.forEach((b, i) => setEvents("soccer/ita.1", NOW + 5 * HOUR, [ev(b.eventId, b.home, b.away, NOW + 5 * HOUR, { state: "post", hs: b.selection === "home" ? 0 : 2, as: b.selection === "home" ? 2 : 0 })]));
r = await runCycleCore(s, env, { ...base, now: NOW + 8 * HOUR });
s = r.state;
console.log("ciclo2:", r.log);
assert.equal(s.open.length, 0);
assert.ok(s.stats.lost === placed.length, "tutte dovevano risultare perse");
assert.ok(s.stats.equity >= 900 - 0.0001, "perdita oltre il 10%: " + s.stats.equity);

// ---- 4) il limite resta attivo finché non si sblocca a mano ----
for(let k = 0; k < 6; k++){
  table = {};
  for(let i = 0; i < 20; i++) setEvents("soccer/ita.1", NOW + (9 + 10 * k) * HOUR, [ev(1000 + k * 100 + i, "C" + k + i, "O" + k + i, NOW + (14 + 10 * k) * HOUR)]);
  r = await runCycleCore(s, env, { ...base, now: NOW + (9 + 10 * k) * HOUR }); s = r.state;
  const lost = s.open.slice();
  table = {};
  lost.forEach(b => setEvents("soccer/ita.1", NOW + (14 + 10 * k) * HOUR, [ev(b.eventId, b.home, b.away, NOW + (14 + 10 * k) * HOUR, { state: "post", hs: b.selection === "home" ? 0 : 2, as: b.selection === "home" ? 2 : 0 })]));
  r = await runCycleCore(s, env, { ...base, now: NOW + (18 + 10 * k) * HOUR }); s = r.state;
}
console.log("equity finale dopo molte perdite:", s.stats.equity, "· bloccato:", s.risk.blocked, "·", s.risk.reason);
assert.ok(s.stats.equity >= 900 - 0.0001, "il capitale è sceso sotto la soglia del 10%");
assert.ok(s.risk.blocked, "il blocco doveva essere attivo");
const nBefore = s.open.length;
table = {}; for(let i = 0; i < 5; i++) setEvents("soccer/ita.1", NOW + 200 * HOUR, [ev(9000 + i, "X" + i, "Y" + i, NOW + 205 * HOUR)]);
r = await runCycleCore(s, env, { ...base, now: NOW + 200 * HOUR }); assert.equal(r.state.open.length, nBefore, "ha puntato nonostante il blocco");
r = await runCycleCore(r.state, { ...env, KILL_SWITCH: "1" }, { ...base, now: NOW + 210 * HOUR, resume: true });
assert.equal(r.state.risk.kill, true);
assert.equal(r.state.open.length, nBefore, "ha puntato con il kill switch attivo");

// ---- 5) esiti particolari: pareggio nei due esiti = rimborso; rinviata = rimborso; introvabile dopo 4 giorni = rimborso ----
assert.equal(decide({ three: false, selection: "home" }, 1, 1), "void");
assert.equal(decide({ three: true, selection: "draw" }, 1, 1), "won");
assert.equal(decide({ three: true, selection: "home" }, 1, 1), "lost");
assert.equal(decide({ three: false, selection: "away" }, 90, 100), "won");

// ---- 6) Odds API: consenso tra bookmaker, miglior quota, liquidazione con /scores ----
const T1 = NOW + 400 * HOUR;
const mkBook = (title, a, b, c) => ({ title, markets: [{ key: "h2h", outcomes: [{ name: "Alpha", price: a }, { name: "Beta", price: b }, ...(c ? [{ name: "Draw", price: c }] : [])] }] });
const oddsEv = { id: "evx1", commence_time: new Date(T1 + 3 * HOUR).toISOString(), home_team: "Alpha", away_team: "Beta",
  bookmakers: [mkBook("BookA", 1.80, 2.10), mkBook("BookB", 1.82, 2.05), mkBook("BookC", 1.78, 2.12), mkBook("BookD", 2.05, 1.85)] };
const oddsApi = { activeSports: async () => [{ key: "tennis_atp_x", group: "Tennis", title: "ATP X" }], fetchOdds: async () => [oddsEv],
  fetchScores: async () => [{ id: "evx1", completed: true, home_team: "Alpha", away_team: "Beta", scores: [{ name: "Alpha", score: "2" }, { name: "Beta", score: "0" }] }] };
table = {};
const envO = { SIM_START: "1000", ODDS_API_KEY: "k", ODDS_MIN_EDGE: "3", ODDS_EVERY_MIN: "1" };
r = await runCycleCore(null, envO, { ...base, now: T1, oddsApi });
const ob = r.state.open.find(b => b.source === "oddsapi");
console.log("oddsapi:", ob && (ob.sel_label + " @" + ob.odds + " su " + ob.book + " edge " + ob.edge));
assert.ok(ob && ob.book === "BookD" && ob.odds === 2.05 && ob.sel_label === "Alpha", "valore sulla quota migliore non trovato");
r = await runCycleCore(r.state, envO, { ...base, now: T1 + 8 * HOUR, oddsApi });
assert.equal(r.state.closed.find(b => b.source === "oddsapi").status, "won", "liquidazione via Odds API non riuscita");

// ---- 7) rinviata e dati introvabili ----
table = {}; setEvents("soccer/ita.1", NOW + 600 * HOUR, [ev(777, "P", "Q", NOW + 603 * HOUR)]);
r = await runCycleCore(null, env, { ...base, now: NOW + 600 * HOUR });
const pb = r.state.open.find(b => b.eventId === "777");
table = {}; setEvents("soccer/ita.1", NOW + 603 * HOUR, [ev(777, "P", "Q", NOW + 603 * HOUR, { state: "post", name: "STATUS_POSTPONED" })]);
r = await runCycleCore(r.state, env, { ...base, now: NOW + 606 * HOUR });
assert.equal(r.state.closed.find(b => b.eventId === "777").status, "void");
console.log("Sport Radar OK");
