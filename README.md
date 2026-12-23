# MLB Pitch Workload

[Open the live dashboard](https://tomoyakanno.github.io/mlb_pitch_dashboard/)

Who threw yesterday, how hard has the bullpen been worked, and how does that compare with the rest of the league? This site answers those questions for every MLB team and pitcher. It started as one table of season pitch counts and has grown into a full workload dashboard, but the job is the same: open it in the morning and know where a pitching staff stands.

It counts work. It does not measure fatigue or predict availability.

## Pages

| Page | What it answers |
| --- | --- |
| **Team** (`#/team/lad`) | Who pitched yesterday, who pitched two days in a row, and who hasn't pitched in three, then every arm's last 14 days and the rotation. Below that: the last game, who starts next, how the two bullpens compare, the workload trend against MLB, and each pitcher's season line. |
| **Bullpens** (`#/bullpens`) | All 30 bullpens on one board: relief pitches by day, sorted by the last 3, 5 or 14 days or by rested arms. Also every upcoming game with its two bullpens side by side, and who has pitched on each team. |
| **Season** (`#/season`) | How each team splits its pitches between starters and bullpen, then every staff ranked against the MLB average, with its trend. Also every complete game. |
| **Pitchers** (`#/pitchers`) | Everyone who has thrown a pitch, searchable and sortable. Each pitcher has a page with a calendar of his season, every outing, and a comparison with his last three seasons. |
| **Roles** (`#/roles`) | How openers and bulk pitchers are counted, every decision made by hand, and the outings still waiting for one. |

Each page opens with a scoreboard: a sentence or two that answers its question, then the numbers behind it as plates. The plates are gray, and roughly the heaviest tenth are purple. The site follows your device's light or dark theme.

Every page has its own link, so any of them can be bookmarked. The site opens on the first club in `favorite_team_ids`.

## How it works

```mermaid
flowchart LR
    A["MLB Stats API"] --> B["Refresh<br/>pipeline.update"]
    B --> C["Validated snapshots<br/>dashboard-data-v2 branch"]
    C --> D["Export<br/>pipeline.export"]
    D --> E["React app<br/>web/"]
    E --> F["Browser check"]
    F --> G["GitHub Pages"]
```

1. **Refresh** fetches new and recent games from MLB's public API, checks the numbers against each other, and commits a snapshot to the data branch. A game that fails to load is shown as stale or missing, never as current.
2. **Export** turns snapshots into one small JSON file per page, team and pitcher. The browser loads only what the open page needs.
3. **Build** compiles the app, opens every page in Chrome at phone and desktop size, checks them for accessibility problems, and publishes only if all of them pass. A failure at any step leaves the previous site online.

There is no server, database or browser request to MLB's data API. Team logos and player photos load from MLB's public image CDN. When MLB takes its player photos down, as during a lockout, each build notices and leaves them out until they return.

| Location | Contents |
| --- | --- |
| `pipeline/` | Fetching, role classification, validation, storage, and the page data (`views/`) |
| `pipeline/contract.py` | The definition of every JSON file the site loads; `web/src/contract.ts` is generated from it |
| `web/` | The React and TypeScript app |
| `config/dashboard.json` | Published season and favorite clubs |
| `config/role_overrides.json` | Role decisions made by hand |
| `dashboard-data-v2` branch | Snapshots written by the refresh workflow; never merged into `main` |

[The data contract](docs/data-contract.md) covers what each number means. [Deployment](docs/deployment.md) covers schedules, manual runs, season rollover and recovery.

## Run it locally

You need Python 3.12 and Node.js 24.

```bash
git worktree add ../mlb-data dashboard-data-v2
python -m pipeline.export --data-dir ../mlb-data

cd web
npm ci
npm run dev
```

The exporter uses only the Python standard library.

**See any day of the season.** Most of the site is about the next game, so it goes quiet in winter. The site itself then keeps [one September morning](https://tomoyakanno.github.io/mlb_pitch_dashboard/?replay). Replay any other to work on it all year:

```bash
python -m pipeline.export --data-dir ../mlb-data --as-of 2026-09-22
```

Games, starters and pitch counts are exactly what was known that morning. Rosters are the latest ones, because MLB does not publish past depth charts.

**Run the checks.**

```bash
python -m pip install -r requirements-dev.txt
python -m pytest -q

cd web
npm run typecheck && npm test
npm run build && npm run smoke   # needs exported data and Google Chrome
```

**Fetch from MLB into a scratch folder.** An empty folder downloads the whole season; later runs are incremental.

```bash
python -m pip install -r requirements.txt
python -m pipeline.update --season 2026 --data-dir ./tmp-data
```

## Note

This is an unofficial personal project. MLB can change its API without notice. The adjusted starter and bullpen roles are a transparent rule of thumb, not an MLB designation.
