// Un ciclo di Sport Radar: legge i campionati, liquida le scommesse chiuse, applica il limite di perdita,
// piazza nuove puntate simulate e (se richiesto) prepara la coda per la modalità reale.
import { LEAGUES, CORE, SPORT_LABEL } from "./leagues.mjs";
import { collect } from "./espn.mjs";
import { modelProbs } from "./model.mjs";
import { activeSports, fetchOdds, fetchScores, valueCandidates } from "./oddsapi.mjs";
import { telegram } from "./notify.mjs";

const num = (v, d) => (v !== undefined && v !== null && v !== "" && isFinite(Number(v)) ? Number(v) : d);
const r2 = (x) => Math.round(x * 100) / 100;
const iso = (t) => new Date(t).toISOString();
const dayOf = (t) => new Date(t).toISOString().slice(0, 10);
const norm = (x) => String(x || "").toLowerCase().replace(/[^a-z0-9]/g, "");

export function cfgFromEnv(env){
  return {
    start: num(env.SIM_START, 1000), stakePct: num(env.STAKE_PCT, 2) / 100, stakeMax: num(env.STAKE_MAX, 25),
    minEdge: num(env.MIN_EDGE, 4) / 100, maxPerCycle: num(env.MAX_PER_CYCLE, 12), maxOdds: num(env.MAX_ODDS, 6),
    lossLimitPct: num(env.LOSS_LIMIT_PCT, 10), lossMode: String(env.LOSS_MODE || "strict").toLowerCase(),
    dailyBudgetPct: num(env.DAILY_BUDGET_PCT, 50) / 100, leagues: String(env.LEAGUES || "all").toLowerCase(),
    realMode: String(env.REAL_MODE || "off").toLowerCase(), realBankroll: num(env.REAL_BANKROLL, 0),
    killSwitch: env.KILL_SWITCH === "1",
    oddsKey: env.ODDS_API_KEY || "", oddsRegions: env.ODDS_REGIONS || "eu,uk,us,au", oddsEveryMin: num(env.ODDS_EVERY_MIN, 30),
    oddsMaxSports: num(env.ODDS_MAX_SPORTS, 6), oddsMinBooks: num(env.ODDS_MIN_BOOKS, 3), oddsMinEdge: num(env.ODDS_MIN_EDGE, 3) / 100,
    everySec: num(env.CYCLE_SEC, 300)
  };
}

function blank(cfg, now){
  return {
    version: 9, mode: "SERVER-SIM", created: iso(now), cycle: 0, last_cycle_at: null, last_tick_at: null,
    daily_budget: r2(cfg.start * cfg.dailyBudgetPct), budget_day: dayOf(now), staked_today: 0,
    bankroll_start: cfg.start, bankroll: cfg.start, open: [], closed: [], curve: [{ t: iso(now), equity: cfg.start }],
    live: {}, log: [], sources: {}, risk: {}, real: {}, oddsapi: {}
  };
}

// esito di una puntata: "won" | "lost" | "void" | null (non ancora decidibile)
export function decide(b, h, a){
  if(h == null || a == null) return null;
  const tie = h === a;
  if(!b.three){ if(tie) return "void"; return (b.selection === "home") === (h > a) ? "won" : "lost"; }
  if(b.selection === "draw") return tie ? "won" : "lost";
  if(b.selection === "home") return h > a ? "won" : "lost";
  return a > h ? "won" : "lost";
}

function closeBet(s, b, status, h, a, now){
  b.status = status; b.settledAt = iso(now); b.result = { hs: h, as: a };
  b.payout = status === "won" ? r2(b.stake * b.odds) : status === "void" ? b.stake : 0;
  b.profit = r2(b.payout - b.stake);
  s.bankroll = r2(s.bankroll + b.payout);
  s.closed.unshift(b);
}

function settleAll(s, events, ext, now){
  const still = []; let n = 0;
  for(const b of s.open){
    let res = null;
    if(b.source === "oddsapi"){ res = ext[b.eventId] || null; }
    else{
      const ev = events[b.league + "#" + b.eventId];
      if(ev){
        if(/POSTPONED|CANCELED|CANCELLED|ABANDONED/.test(ev.statusName)) res = { void: true };
        else if(ev.completed && ev.hs != null && ev.as != null) res = { h: ev.hs, a: ev.as };
        else if(ev.completed) res = { void: true };
      }
    }
    if(!res && now - new Date(b.kickoff).getTime() > 4 * 86400000) res = { void: true };      // dati introvabili: si annulla
    if(!res){ still.push(b); continue; }
    if(res.void){ closeBet(s, b, "void", null, null, now); n++; continue; }
    const st = decide(b, res.h, res.a);
    if(st == null){ still.push(b); continue; }
    closeBet(s, b, st, res.h, res.a, now); n++;
  }
  s.open = still;
  if(s.closed.length > 500) s.closed.length = 500;
  return n;
}

function equityOf(s){ return r2(s.bankroll + s.open.reduce((x, b) => x + b.stake, 0)); }

// limite di perdita sul capitale iniziale
function riskUpdate(s, cfg, now, opts){
  const r = s.risk || (s.risk = {});
  const stakeOpen = s.open.reduce((x, b) => x + b.stake, 0);
  const equity = equityOf(s);
  const floor = r2(s.bankroll_start * (1 - cfg.lossLimitPct / 100));
  if(opts.resume || opts.reset){ r.halted = false; r.reason = ""; r.haltedAt = null; }
  r.limitPct = cfg.lossLimitPct; r.mode = cfg.lossMode; r.startCapital = s.bankroll_start; r.floor = floor; r.equity = equity;
  r.lossPct = r2((1 - equity / s.bankroll_start) * 100);
  r.room = Math.max(0, r2(equity - floor - (cfg.lossMode === "strict" ? stakeOpen : 0)));   // quanto si può ancora rischiare
  if(!r.halted && equity <= floor){
    r.halted = true; r.haltedAt = iso(now);
    r.reason = "Limite di perdita del " + cfg.lossLimitPct + "% raggiunto: nuove puntate sospese";
  }
  r.kill = !!cfg.killSwitch;
  r.blocked = !!(r.halted || r.kill);
  if(r.kill && !r.halted) r.reason = "KILL_SWITCH attivo: nuove puntate sospese";
  if(!r.blocked) r.reason = r.room < 1 ? "Margine di rischio esaurito: si attende l'esito delle puntate aperte" : "";
  return r;
}

function pickLeagues(cfg){
  if(cfg.leagues === "core") return LEAGUES.filter(l => CORE.has(l.path));
  if(cfg.leagues === "all") return LEAGUES;
  const want = new Set(cfg.leagues.split(",").map(x => x.trim()));
  return LEAGUES.filter(l => want.has(l.path) || want.has(l.sport));
}

function newBet(s, base, now, idx){
  return {
    id: "S" + now + "-" + idx, cycle: s.cycle + 1, status: "open", placedAt: iso(now), ...base
  };
}

async function oddsApiStep(s, cfg, now, deps){
  const oa = s.oddsapi || (s.oddsapi = {});
  const out = { cands: [], ext: {}, info: "" };
  if(!cfg.oddsKey) return out;
  const api = deps.oddsApi || { activeSports, fetchOdds, fetchScores };
  const due = !oa.lastFetch || now - oa.lastFetch >= cfg.oddsEveryMin * 60000;
  try{
    // risultati delle puntate aperte provenienti da questa fonte
    const keys = [...new Set(s.open.filter(b => b.source === "oddsapi" && now - new Date(b.kickoff).getTime() > 2 * 3600000).map(b => b.league))];
    if(keys.length && (!oa.lastScores || now - oa.lastScores >= cfg.oddsEveryMin * 60000)){
      oa.lastScores = now;
      for(const k of keys.slice(0, cfg.oddsMaxSports)){
        const list = await api.fetchScores(cfg.oddsKey, k);
        for(const e of list){
          if(!e.completed || !e.scores) continue;
          const sc = {}; e.scores.forEach(x => { sc[x.name] = Number(x.score); });
          out.ext["ext:" + e.id] = { h: sc[e.home_team], a: sc[e.away_team] };
        }
      }
    }
    if(due){
      oa.lastFetch = now;
      const sports = await api.activeSports(cfg.oddsKey);
      const total = sports.length;
      const cur = oa.cursor || 0;
      const chosen = []; for(let i = 0; i < Math.min(cfg.oddsMaxSports, total); i++) chosen.push(sports[(cur + i) % total]);
      oa.cursor = total ? (cur + chosen.length) % total : 0;
      for(const sp of chosen){
        const evs = await api.fetchOdds(cfg.oddsKey, sp.key, cfg.oddsRegions);
        for(const ev of evs){
          const t = new Date(ev.commence_time).getTime();
          if(!(t > now && t - now < 48 * 3600000)) continue;
          for(const c of valueCandidates(ev, cfg.oddsMinBooks, cfg.oddsMinEdge)){
            const sel = c.name === ev.home_team ? "home" : c.name === ev.away_team ? "away" : "draw";
            out.cands.push({ ev, sp, c, sel, t });
          }
        }
      }
      oa.sportsChecked = chosen.map(x => x.key); oa.lastError = null;
    }
  }catch(e){ oa.lastError = String(e.message || e).slice(0, 120); }
  out.info = oa.lastError ? "errore: " + oa.lastError : "ok";
  return out;
}

export async function runCycleCore(state, env, opts = {}){
  const now = opts.now || Date.now();
  const cfg = cfgFromEnv(env);
  const t0 = Date.now();
  let s = state;
  if(!s || opts.reset) s = blank(cfg, now);
  if(!s.risk) s.risk = {}; if(!s.real) s.real = {}; if(!s.oddsapi) s.oddsapi = {};
  s.cfg = cfg;

  if(!opts.force && !opts.reset && s.last_cycle_at && now - new Date(s.last_cycle_at).getTime() < 90000){
    return { state: s, skipped: true, log: "Ciclo eseguito meno di 90 secondi fa: salto." };
  }

  const today = dayOf(now);
  if(s.budget_day !== today){ s.budget_day = today; s.staked_today = 0; }
  s.daily_budget = r2(s.bankroll_start * cfg.dailyBudgetPct);

  const leagues = pickLeagues(cfg);
  const col = await collect(leagues, s.open, now, opts.fetcher);
  const events = col.events;
  const oa = await oddsApiStep(s, cfg, now, opts);

  // nessuna risposta da nessun campionato (rete o fonte giù): non si inventa un ciclo
  if(col.requests > 0 && col.okRequests === 0){
    s.sources = { leagues: leagues.length, fixtures: 0, withOdds: 0, requests: col.requests, okRequests: 0, errors: col.errors, elapsed_s: 0, oddsapi: cfg.oddsKey ? oa.info : "non attivo" };
    s.updatedAt = now;
    return { state: s, changed: true, log: "Nessun dato dai campionati (" + col.errors.join(" | ") + "): ciclo saltato." };
  }

  // 1) liquidazione
  const closedN = settleAll(s, events, oa.ext, now);

  // punteggi live per le puntate ancora aperte
  s.live = {};
  s.open.forEach(b => {
    const ev = events[b.league + "#" + b.eventId];
    if(ev && (ev.state === "in" || ev.state === "post")) s.live[b.eventId] = { state: ev.state, hs: ev.hs, as: ev.as, detail: ev.detail, clock: ev.clock, period: null };
  });

  // 2) limite di perdita
  const risk = riskUpdate(s, cfg, now, opts);

  // 3) nuove puntate
  const placedBets = [];
  if(!risk.blocked){
    const seen = new Set(s.open.map(b => norm(b.home) + "|" + norm(b.away) + "|" + dayOf(b.kickoff)));
    const cands = [];
    let withOdds = 0, fixtures = 0;
    for(const ev of Object.values(events)){
      if(ev.state !== "pre") continue;
      const k = new Date(ev.date).getTime();
      if(!(k > now)) continue;
      fixtures++;
      if(!ev.odds || !ev.odds.home || !ev.odds.away) continue;
      withOdds++;
      const three = !!(ev.odds.draw && ev.sport === "soccer");
      const mp = modelProbs(ev, three);
      if(!mp) continue;
      const list = [{ sel: "home", p: mp.home, odd: ev.odds.home, label: ev.home }, { sel: "away", p: mp.away, odd: ev.odds.away, label: ev.away }];
      if(three) list.push({ sel: "draw", p: mp.draw, odd: ev.odds.draw, label: "Pareggio" });
      let best = null;
      for(const c of list){
        if(!c.odd || c.odd < 1.2 || c.odd > cfg.maxOdds) continue;
        const edge = c.p - 1 / c.odd;
        if(edge >= cfg.minEdge && (!best || edge > best.edge)) best = { c, edge };
      }
      if(!best) continue;
      cands.push({ edge: best.edge, make: (idx) => newBet(s, {
        sport: ev.sport, league: ev.league, leagueName: ev.leagueName, country: ev.country, eventId: ev.id, home: ev.home, away: ev.away, kickoff: ev.date,
        market: three ? "1X2" : "ML", three, selection: best.c.sel, sel_label: best.c.label, odds: best.c.odd, source: "espn", book: ev.odds.book || "ESPN",
        model_p: Math.round(best.c.p * 10000) / 10000, implied_p: Math.round((1 / best.c.odd) * 10000) / 10000, edge: Math.round(best.edge * 10000) / 10000,
        form_home: ev.homeForm, form_away: ev.awayForm, watch: ev.watch
      }, now, idx), key: norm(ev.home) + "|" + norm(ev.away) + "|" + dayOf(ev.date) });
    }
    for(const x of oa.cands){
      const { ev, sp, c, sel, t } = x;
      cands.push({ edge: c.edge, make: (idx) => newBet(s, {
        sport: sp.key.split("_")[0], league: sp.key, leagueName: sp.title, country: "", eventId: "ext:" + ev.id, home: ev.home_team, away: ev.away_team, kickoff: ev.commence_time,
        market: sel === "draw" || (ev.bookmakers[0] && ev.bookmakers[0].markets[0].outcomes.length === 3) ? "1X2" : "ML",
        three: (ev.bookmakers[0] && ev.bookmakers[0].markets[0].outcomes.length === 3) || false,
        selection: sel, sel_label: sel === "draw" ? "Pareggio" : c.name, odds: c.odds, source: "oddsapi", book: c.book,
        model_p: Math.round(c.p * 10000) / 10000, implied_p: Math.round((1 / c.odds) * 10000) / 10000, edge: Math.round(c.edge * 10000) / 10000,
        books: c.books, watch: { url: "", tv: [] }
      }, now, idx), key: norm(ev.home_team) + "|" + norm(ev.away_team) + "|" + dayOf(ev.commence_time) });
    }
    cands.sort((a, b) => b.edge - a.edge);
    withOdds += oa.cands.length;
    let idx = 0;
    for(const cd of cands){
      if(placedBets.length >= cfg.maxPerCycle) break;
      if(seen.has(cd.key)) continue;
      const roomNow = cfg.lossMode === "strict" ? risk.room - placedBets.reduce((x, b) => x + b.stake, 0) : Infinity;
      const dailyLeft = s.daily_budget - s.staked_today - placedBets.reduce((x, b) => x + b.stake, 0);
      const stake = r2(Math.min(s.bankroll * cfg.stakePct, cfg.stakeMax, roomNow, dailyLeft, s.bankroll));
      if(stake < 1) break;
      const bet = cd.make(idx++);
      bet.stake = stake; bet.potential = r2(stake * bet.odds);
      s.bankroll = r2(s.bankroll - stake);
      s.open.push(bet); placedBets.push(bet); seen.add(cd.key);
    }
    s.staked_today = r2(s.staked_today + placedBets.reduce((x, b) => x + b.stake, 0));
    s.sources = { leagues: leagues.length, fixtures, withOdds, requests: col.requests, okRequests: col.okRequests, errors: col.errors, elapsed_s: 0, oddsapi: cfg.oddsKey ? oa.info : "non attivo" };
  }else{
    s.sources = { leagues: leagues.length, fixtures: 0, withOdds: 0, requests: col.requests, okRequests: col.okRequests, errors: col.errors, elapsed_s: 0, oddsapi: cfg.oddsKey ? oa.info : "non attivo" };
  }

  // 4) modalità reale: coda delle puntate da giocare (stesso rischio, scalato sul capitale reale)
  const re = s.real;
  re.mode = cfg.realMode; re.bankroll = cfg.realBankroll; re.queue = re.queue || [];
  const scale = cfg.realBankroll > 0 ? cfg.realBankroll / s.bankroll_start : 0;
  re.scale = r2(scale * 1000) / 1000;
  re.equity = r2(scale * equityOf(s)); re.pnl = r2(re.equity - cfg.realBankroll); re.floor = r2(scale * risk.floor);
  re.blocked = risk.blocked;
  if(cfg.realMode !== "off" && scale > 0 && placedBets.length){
    const items = placedBets.map(b => ({
      id: b.id, t: iso(now), match: b.home + " – " + b.away, league: b.leagueName, sport: b.sport, selection: b.sel_label, odds: b.odds, book: b.book,
      stake: Math.max(1, r2(b.stake * scale)), kickoff: b.kickoff, watch: b.watch && b.watch.url || ""
    }));
    re.queue = items.concat(re.queue).slice(0, 60);
    if(!opts.noNotify){
      const msg = "Sport Radar · " + items.length + " puntate da giocare\n" + items.slice(0, 8).map(i => "• " + i.match + " → " + i.selection + " @" + i.odds + " (" + i.book + ") stake " + i.stake).join("\n");
      await telegram(env, msg);
    }
  }

  // 5) statistiche, curva, registro
  const won = s.closed.filter(c => c.status === "won").length, lost = s.closed.filter(c => c.status === "lost").length;
  const voided = s.closed.filter(c => c.status === "void").length;
  const stakeOpen = r2(s.open.reduce((x, b) => x + b.stake, 0)), equity = equityOf(s);
  s.stats = { won, lost, void: voided, open: s.open.length, equity, cash: s.bankroll, openStake: stakeOpen, pnl: r2(equity - s.bankroll_start), pnlPct: Math.round((equity - s.bankroll_start) / s.bankroll_start * 10000) / 100 };
  s.cycle++;
  s.last_cycle_at = iso(now); s.last_tick_at = s.last_cycle_at;
  s.curve.push({ t: s.last_cycle_at, equity });
  if(s.curve.length > 400) s.curve = s.curve.slice(-400);
  s.log.unshift({ t: s.last_cycle_at, cycle: s.cycle, placed: placedBets.length, closed: closedN, equity });
  s.log = s.log.slice(0, 40);
  s.sources.elapsed_s = Math.round((Date.now() - t0) / 100) / 10;
  s.sports = [...new Set(Object.values(events).map(e => e.sport))].map(k => ({ key: k, label: SPORT_LABEL[k] || k }));
  s.updatedAt = now;
  return { state: s, changed: true, log: "Ciclo " + s.cycle + " · campionati " + leagues.length + " · partite " + (s.sources.fixtures || 0) + " · puntate " + placedBets.length + " · chiuse " + closedN + " · capitale " + equity + (risk.blocked ? " · BLOCCATO" : "") };
}
