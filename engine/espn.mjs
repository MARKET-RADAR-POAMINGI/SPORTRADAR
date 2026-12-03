// Lettura del feed pubblico ESPN: calendario, quote (dove ESPN le espone), risultati, punteggi live, dove vederla.
const HOSTS = ["https://site.api.espn.com/apis/site/v2/sports", "https://site.web.api.espn.com/apis/site/v2/sports"];
const UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";

export async function getJson(url, ms = 15000){
  const r = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json" }, signal: AbortSignal.timeout(ms) });
  if(!r.ok) throw new Error(r.status + "");
  return r.json();
}

export const ymd = (t) => new Date(t).toISOString().slice(0, 10).replace(/-/g, "");

export async function scoreboard(path, day, fetcher = getJson){
  let last = null;
  for(const h of HOSTS){
    try{ return await fetcher(h + "/" + path + "/scoreboard?dates=" + day + "&limit=300"); }catch(e){ last = e; }
  }
  throw last || new Error("irraggiungibile");
}

function americanToDec(a){
  if(a === null || a === undefined || a === "") return null;
  const n = Number(String(a).replace("+", ""));
  if(!isFinite(n) || n === 0) return null;
  return n > 0 ? 1 + n / 100 : 1 + 100 / Math.abs(n);
}
function side(node){
  if(node == null) return null;
  if(typeof node === "number" || typeof node === "string") return americanToDec(node);
  if(typeof node !== "object") return null;
  for(const k of ["close", "open", "current"]){
    const v = node[k];
    if(v && typeof v === "object" && v.odds != null){ const d = americanToDec(v.odds); if(d) return d; }
  }
  if(node.odds != null) return americanToDec(node.odds);
  if(node.moneyLine != null) return americanToDec(node.moneyLine);
  return null;
}
export function oddsOf(arr){
  if(!Array.isArray(arr) || !arr.length || !arr[0]) return null;
  const o = arr[0];
  const ml = o.moneyline;
  if(ml){ const r = { home: side(ml.home), away: side(ml.away), draw: side(ml.draw) }; if(r.home || r.away) return { ...r, book: (o.provider && o.provider.name) || "ESPN" }; }
  const flat = { home: side(o.homeTeamOdds) || side(o.homeOdds), away: side(o.awayTeamOdds) || side(o.awayOdds), draw: side(o.drawOdds) };
  if(flat.home || flat.away) return { ...flat, book: (o.provider && o.provider.name) || "ESPN" };
  return null;
}

// dove vederla: emittenti dichiarate da ESPN + pagina ufficiale dell'incontro
function watchInfo(e, c){
  const tv = new Set();
  (c.broadcasts || []).forEach(b => (b.names || []).forEach(n => tv.add(n)));
  (c.geoBroadcasts || []).forEach(g => { const n = g.media && (g.media.shortName || g.media.name); if(n) tv.add(n); });
  let url = "";
  (e.links || []).forEach(l => { if(!url && l.href && (l.rel || []).some(r => r === "summary" || r === "event" || r === "live")) url = l.href; });
  return { url, tv: [...tv].slice(0, 4) };
}

// estrae da un blocco scoreboard i confronti a due (squadre o atleti)
export function parseBlock(blk, lg){
  const out = [];
  for(const e of (blk.events || [])){
    for(const c of (e.competitions || [])){
      const comps = c.competitors || [];
      if(comps.length !== 2) continue;
      let home = comps.find(x => x.homeAway === "home"), away = comps.find(x => x.homeAway === "away");
      if(!home || !away){ home = comps.find(x => x.order === 1) || comps[0]; away = comps.find(x => x.order === 2) || comps[1]; }
      const nm = (x) => (x.team && x.team.displayName) || (x.athlete && x.athlete.displayName) || "?";
      const st = (c.status && c.status.type) || (e.status && e.status.type) || {};
      let hs = home.score != null && home.score !== "" ? Number(home.score) : null;
      let as = away.score != null && away.score !== "" ? Number(away.score) : null;
      if(lg.sport === "tennis" || lg.sport === "mma"){     // qui il punteggio non è affidabile: conta chi ha vinto
        hs = st.completed ? (home.winner ? 1 : 0) : null; as = st.completed ? (away.winner ? 1 : 0) : null;
        if(st.completed && home.winner !== true && away.winner !== true){ hs = null; as = null; }
      }
      out.push({
        id: String(c.id && (lg.sport === "tennis" || lg.sport === "mma") ? e.id + ":" + c.id : e.id),
        sport: lg.sport, league: lg.path, leagueName: lg.name, country: lg.country,
        date: c.date || e.date, home: nm(home), away: nm(away),
        homeForm: home.form || null, awayForm: away.form || null, homeRec: home.records || [], awayRec: away.records || [],
        odds: oddsOf(c.odds), watch: watchInfo(e, c),
        state: st.state || "pre", completed: !!st.completed, statusName: st.name || "",
        detail: st.shortDetail || st.detail || "", clock: (c.status && c.status.displayClock) || "",
        hs, as
      });
    }
  }
  return out;
}

async function pool(fns, limit){
  const res = new Array(fns.length); let i = 0;
  await Promise.all(Array.from({ length: Math.min(limit, fns.length) }, async () => {
    while(i < fns.length){ const k = i++; try{ res[k] = { ok: true, v: await fns[k]() }; }catch(e){ res[k] = { ok: false, e }; } }
  }));
  return res;
}

// scarica oggi e domani per ogni campionato (+ i giorni delle scommesse aperte, per liquidarle)
export async function collect(leagues, openBets, now, fetcher){
  const days = [ymd(now), ymd(now + 86400000)];
  const need = {};   // league path -> set di giorni
  leagues.forEach(l => { need[l.path] = new Set(days); });
  (openBets || []).forEach(b => {
    if(!need[b.league]) need[b.league] = new Set();
    const k = new Date(b.kickoff).getTime();
    if(isFinite(k)){ need[b.league].add(ymd(k - 86400000)); need[b.league].add(ymd(k)); need[b.league].add(ymd(k + 86400000)); }
  });
  const byPath = {}; leagues.forEach(l => { byPath[l.path] = l; });
  const jobs = [];
  for(const path of Object.keys(need)){
    const lg = byPath[path] || { path, name: path, sport: path.split("/")[0], country: "" };
    for(const d of need[path]) jobs.push(async () => parseBlock(await scoreboard(path, d, fetcher), lg));
  }
  const res = await pool(jobs, 8);
  const events = {}; const errors = new Set(); let okLeagues = 0;
  res.forEach((r, i) => {
    if(!r.ok){ errors.add(String(r.e && r.e.message || r.e)); return; }
    okLeagues++;
    r.v.forEach(ev => { events[ev.league + "#" + ev.id] = ev; });
  });
  return { events, requests: jobs.length, okRequests: okLeagues, errors: [...errors].slice(0, 4) };
}
