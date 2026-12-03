# Sport Radar · repository autonomo

Il motore gira sui server di GitHub ogni 5 minuti, anche a computer spento, e pubblica uno stato **cifrato**. Il cruscotto (`sport/index.html`) lo apre con utente e password: gli stessi secret `DASH_USER` e `DASH_PASS` di Market Radar.

## Attivazione
1. Carica nel repository tutto il contenuto di questa cartella (`index.html`, `engine`, `test`, `package.json`).
2. Crea a mano il file `.github/workflows/sport.yml` (Add file → Create new file) incollando il contenuto di `sport.yml`.
3. **Actions → Sport Radar server → Run workflow**, `force = 1`.
4. Apri `https://UTENTE.github.io/NOME-REPO/` ed entra con utente e password.

In un repository nuovo vanno impostati: **Settings → Actions → General → Workflow permissions → Read and write**, i secret `DASH_USER` e `DASH_PASS`, e **Settings → Pages** (ramo `main`, cartella `/ (root)`).

## Cosa fa
- **Continuo:** a ogni ciclo legge calendario, quote e risultati, liquida le puntate chiuse e ne piazza di nuove (simulate).
- **Sport e nazioni:** circa 80 campionati ESPN: calcio di 40 paesi più coppe internazionali, NBA/WNBA/NCAA/EuroLeague, NFL, MLB, NHL, ATP/WTA, UFC, AFL. Un percorso che non risponde viene saltato e segnalato.
- **Limite di perdita 10% del capitale iniziale** (`LOSS_LIMIT_PCT`). Modo **rigido** (predefinito, `LOSS_MODE=strict`): le puntate si pagano solo con la cassa sopra la soglia, quindi la perdita massima non può superare il 10%. Con `LOSS_MODE=soft` il blocco scatta quando il capitale raggiunge la soglia. Il blocco è permanente finché non lanci il workflow con `resume = 1`. `KILL_SWITCH=1` ferma subito le nuove puntate.
- **Dove vederla:** per ogni puntata il cruscotto mostra le emittenti indicate da ESPN e il link alla pagina ufficiale dell'incontro. Niente flussi video incorporati e niente link a flussi non autorizzati.
- **Quote di molti bookmaker (facoltativo):** con il secret `ODDS_API_KEY` (The Odds API) il motore confronta le quote di più bookmaker nel mondo, calcola la probabilità di consenso e punta dove una quota supera il consenso; la puntata indica su quale bookmaker conviene giocarla. Il piano gratuito ha pochi crediti al mese: `ODDS_EVERY_MIN` (30), `ODDS_MAX_SPORTS` (6).

## Modalità reale (manuale)
Variabili: `REAL_MODE=manual`, `REAL_BANKROLL=<capitale reale>`. Il motore prepara la coda delle puntate da giocare (partita, esito, quota, bookmaker, importo scalato sul capitale reale), con lo stesso limite di perdita, e le invia su Telegram se imposti `TELEGRAM_BOT_TOKEN` e `TELEGRAM_CHAT_ID`. Le puntate le giochi tu sul sito del bookmaker.
- Il programma non chiede e non conserva numeri di carta o credenziali dei bookmaker.
- Non sa se hai davvero giocato una puntata: il conto reale presume che tu le abbia giocate tutte.
- Piazzamento automatico: possibile solo con un bookmaker che offra un'API ufficiale (per esempio un exchange di scommesse). Richiede il tuo account e si aggiunge come adattatore, da provare prima su un conto di prova.

## Variabili (Settings → Secrets and variables → Actions → Variables)
`SIM_START` (1000), `STAKE_PCT` (2), `STAKE_MAX` (25), `MIN_EDGE` (4), `MAX_ODDS` (6), `MAX_PER_CYCLE` (12), `LOSS_LIMIT_PCT` (10), `LOSS_MODE` (strict), `DAILY_BUDGET_PCT` (50), `LEAGUES` (`all`, `core` oppure un elenco), `REAL_MODE`, `REAL_BANKROLL`, `KILL_SWITCH`, `ODDS_REGIONS`, `ODDS_EVERY_MIN`, `ODDS_MAX_SPORTS`, `ODDS_MIN_EDGE`.

## Limiti da conoscere
- Il ciclo più frequente su GitHub Actions è ogni 5 minuti.
- ESPN espone le quote solo per una parte delle partite (soprattutto sport USA e grandi campionati): dove non ci sono quote non si punta, a meno di attivare The Odds API.
- Il modello (forma recente + record + fattore campo) è semplice e non ha un vantaggio dimostrato. Le quote includono il margine del bookmaker: a lungo andare il risultato atteso è negativo. Il limite del 10% contiene la perdita, non la evita.
- In Italia si può giocare solo su operatori con licenza ADM.
- Non ho potuto provare ESPN, The Odds API e Telegram dal vivo: i test usano dati finti.

## Test
`node test/offline.mjs`
