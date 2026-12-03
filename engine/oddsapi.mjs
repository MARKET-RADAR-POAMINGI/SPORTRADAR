// Fonte quote opzionale: The Odds API (aggregatore di molti bookmaker nel mondo). Serve ODDS_API_KEY.
// Strategia: probabilità "di consenso" (media dei bookmaker senza margine) contro la quota migliore disponibile.
// Il piano gratuito concede pochi crediti al mese: le richieste sono limitate (ODDS_EVERY_MIN, ODDS_MAX_SPORTS).
const BASE = "https://api.the-odds-api.com/v4";

async function j(url){
  const r = await fetch(url, { signal: AbortSignal.timeout(20000) });
  if(!r.ok) throw new Error("oddsapi " + r.status);
  return r.json();
}

export async function activeSports(key){
  const list = await j(BASE + "/sports/?apiKey=" + encodeURIComponent(key));
  return list.filter(s => s.active && !s.has_outrights).map(s => ({ key: s.key, group: s.group, title: s.title }));
}

export async function fetchOdds(key, sportKey, regions){
  return j(BASE + "/sports/" + sportKey + "/odds/?apiKey=" + encodeURIComponent(key) + "&regions=" + encodeURIComponent(regions) + "&markets=h2h&oddsFormat=decimal");
}

export async function fetchScores(key, sportKey){
  return j(BASE + "/sports/" + sportKey + "/scores/?apiKey=" + encodeURIComponent(key) + "&daysFrom=3");
}

// per ogni evento: probabilità di consenso e miglior prezzo per esito
export function valueCandidates(ev, minBooks, minEdge){
  const books = (ev.bookmakers || []).map(b => {
    const m = (b.markets || []).find(x => x.key === "h2h");
    return m ? { title: b.title, out: m.outcomes } : null;
  }).filter(Boolean);
  if(books.length < minBooks) return [];
  const names = [...new Set(books.flatMap(b => b.out.map(o => o.name)))];
  if(names.length < 2 || names.length > 3) return [];
  const fair = {}; names.forEach(n => { fair[n] = []; });
  const best = {};
  for(const b of books){
    const sum = b.out.reduce((s, o) => s + 1 / o.price, 0);
    if(!isFinite(sum) || sum <= 0 || b.out.length !== names.length) continue;
    for(const o of b.out){
      fair[o.name].push((1 / o.price) / sum);
      if(!best[o.name] || o.price > best[o.name].price) best[o.name] = { price: o.price, book: b.title };
    }
  }
  const cands = [];
  for(const n of names){
    if(fair[n].length < minBooks || !best[n]) continue;
    const p = fair[n].reduce((s, v) => s + v, 0) / fair[n].length;
    const edge = p * best[n].price - 1;                 // valore atteso per 1 unità
    if(edge >= minEdge) cands.push({ name: n, p, odds: best[n].price, book: best[n].book, edge, books: fair[n].length });
  }
  return cands;
}
