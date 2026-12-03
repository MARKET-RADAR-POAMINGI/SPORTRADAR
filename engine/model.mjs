// Modello di probabilità: forma recente + record stagionale + vantaggio di casa (indipendente dalle quote).
export const HOME_ADV = 0.10;

export function formScore(form){
  if(!form || typeof form !== "string") return null;
  let pts = 0, n = 0;
  for(const ch0 of form){
    const ch = ch0.toUpperCase();
    if(ch === "W"){ pts += 1; n++; } else if(ch === "D"){ pts += 0.5; n++; } else if(ch === "L"){ n++; }
  }
  return n ? pts / n : null;
}

export function recordScore(summary){
  if(!summary) return null;
  let m = String(summary).match(/^(\d+)-(\d+)-(\d+)$/);        // v-p-s (calcio, hockey con OT)
  if(m){ const w = +m[1], d = +m[2], l = +m[3], g = w + d + l; return g ? (w * 3 + d) / (g * 3) : null; }
  m = String(summary).match(/^(\d+)-(\d+)$/);                   // v-s (basket, baseball, football, tennis)
  if(m){ const w = +m[1], l = +m[2], g = w + l; return g ? w / g : null; }
  return null;
}

export function teamStrength(form, records){
  const f = formScore(form);
  let r = null;
  for(const rec of (records || [])){ if(rec && rec.type === "total"){ r = recordScore(rec.summary); break; } }
  if(f == null && r == null) return null;                       // nessun dato: non si inventa
  if(f == null) return r;
  if(r == null) return f;
  return 0.6 * f + 0.4 * r;
}

// null se mancano i dati di una delle due parti
export function modelProbs(fx, threeWay){
  const sh = teamStrength(fx.homeForm, fx.homeRec), sa = teamStrength(fx.awayForm, fx.awayRec);
  if(sh == null || sa == null) return null;
  const diff = (sh + HOME_ADV) - sa;
  const ph = 1 / (1 + Math.exp(-4.2 * diff));
  const pDraw = threeWay ? 0.24 * (1 - Math.min(1, Math.abs(diff) * 1.6)) : 0;
  const rest = 1 - pDraw;
  return { home: rest * ph, away: rest * (1 - ph), draw: pDraw };
}
