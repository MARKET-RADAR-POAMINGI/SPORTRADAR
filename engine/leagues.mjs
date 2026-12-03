// Campionati e sport letti dal feed pubblico ESPN. Un percorso inesistente non rompe nulla: viene segnalato e saltato.
const S = (sport, list) => list.map(([id, name, country]) => ({ path: sport + "/" + id, name, sport, country: country || "" }));

export const LEAGUES = [
  ...S("soccer", [
    ["ita.1","Serie A","Italia"],["ita.2","Serie B","Italia"],["ita.coppa_italia","Coppa Italia","Italia"],
    ["eng.1","Premier League","Inghilterra"],["eng.2","Championship","Inghilterra"],["eng.3","League One","Inghilterra"],["eng.fa","FA Cup","Inghilterra"],["eng.league_cup","EFL Cup","Inghilterra"],
    ["esp.1","LaLiga","Spagna"],["esp.2","LaLiga 2","Spagna"],["esp.copa_del_rey","Copa del Rey","Spagna"],
    ["ger.1","Bundesliga","Germania"],["ger.2","2. Bundesliga","Germania"],["ger.dfb_pokal","DFB-Pokal","Germania"],
    ["fra.1","Ligue 1","Francia"],["fra.2","Ligue 2","Francia"],["fra.coupe_de_france","Coupe de France","Francia"],
    ["ned.1","Eredivisie","Paesi Bassi"],["por.1","Primeira Liga","Portogallo"],["bel.1","Pro League","Belgio"],["tur.1","Süper Lig","Turchia"],
    ["sco.1","Scottish Premiership","Scozia"],["gre.1","Super League","Grecia"],["rus.1","Premier Liga","Russia"],["sui.1","Super League","Svizzera"],
    ["aut.1","Bundesliga","Austria"],["den.1","Superliga","Danimarca"],["swe.1","Allsvenskan","Svezia"],["nor.1","Eliteserien","Norvegia"],
    ["pol.1","Ekstraklasa","Polonia"],["cze.1","Fortuna Liga","Rep. Ceca"],["ukr.1","Premier League","Ucraina"],["cro.1","HNL","Croazia"],["rou.1","SuperLiga","Romania"],
    ["usa.1","MLS","USA"],["usa.nwsl","NWSL","USA"],["mex.1","Liga MX","Messico"],["can.1","Canadian Premier League","Canada"],
    ["bra.1","Brasileirão","Brasile"],["bra.2","Série B","Brasile"],["arg.1","Liga Profesional","Argentina"],["col.1","Primera A","Colombia"],
    ["chi.1","Primera División","Cile"],["per.1","Liga 1","Perù"],["uru.1","Primera División","Uruguay"],["ecu.1","LigaPro","Ecuador"],["par.1","Primera División","Paraguay"],
    ["jpn.1","J1 League","Giappone"],["chn.1","Super League","Cina"],["kor.1","K League 1","Corea del Sud"],["aus.1","A-League","Australia"],["ind.1","Indian Super League","India"],
    ["sau.1","Saudi Pro League","Arabia Saudita"],["qat.1","Stars League","Qatar"],["uae.1","Pro League","Emirati"],["egy.1","Premier League","Egitto"],["rsa.1","Premiership","Sudafrica"],
    ["uefa.champions","Champions League","Europa"],["uefa.europa","Europa League","Europa"],["uefa.europa.conf","Conference League","Europa"],["uefa.nations","Nations League","Europa"],
    ["conmebol.libertadores","Libertadores","Sudamerica"],["conmebol.sudamericana","Sudamericana","Sudamerica"],["concacaf.champions","CONCACAF Champions Cup","Nord America"],
    ["afc.champions","AFC Champions League","Asia"],["caf.champions","CAF Champions League","Africa"],["fifa.friendly","Amichevoli","Mondo"],["fifa.worldq.uefa","Qualificazioni Mondiali UEFA","Europa"]
  ]),
  ...S("basketball", [
    ["nba","NBA","USA"],["wnba","WNBA","USA"],["mens-college-basketball","NCAA uomini","USA"],["womens-college-basketball","NCAA donne","USA"],["euroleague","EuroLeague","Europa"]
  ]),
  ...S("football", [["nfl","NFL","USA"],["college-football","NCAA Football","USA"]]),
  ...S("baseball", [["mlb","MLB","USA"],["college-baseball","NCAA Baseball","USA"]]),
  ...S("hockey", [["nhl","NHL","USA/Canada"],["mens-college-hockey","NCAA Hockey","USA"]]),
  ...S("tennis", [["atp","ATP","Mondo"],["wta","WTA","Mondo"]]),
  ...S("mma", [["ufc","UFC","Mondo"]]),
  ...S("australian-football", [["afl","AFL","Australia"]])
];

export const SPORT_LABEL = {
  soccer: "Calcio", basketball: "Basket", football: "Football USA", baseball: "Baseball", hockey: "Hockey",
  tennis: "Tennis", mma: "MMA", "australian-football": "Football australiano", volleyball: "Pallavolo"
};

// elenco ridotto: i campionati principali (meno richieste)
export const CORE = new Set([
  "soccer/ita.1","soccer/eng.1","soccer/esp.1","soccer/ger.1","soccer/fra.1","soccer/ned.1","soccer/por.1","soccer/usa.1","soccer/bra.1","soccer/uefa.champions","soccer/uefa.europa",
  "basketball/nba","basketball/euroleague","football/nfl","baseball/mlb","hockey/nhl","tennis/atp","tennis/wta","mma/ufc"
]);
