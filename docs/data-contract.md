# Data contract

There are two contracts: the snapshots on the data branch, and the JSON files the site loads. Each has one definition in code.

| Contract | Definition |
| --- | --- |
| Snapshot records | `pipeline/schema.py` |
| Site files | `pipeline/contract.py`, which generates `web/src/contract.ts` |

## Snapshots

```text
seasons/2026/
  games/2026-03.jsonl
  appearances/2026-03.jsonl
  fetch-state.json
  next-games.json
  roster-pitchers.json
  manifest.json
```

Games and appearances are split by month to keep diffs small. The manifest records the schema version, season dates, coverage, failure counts and a SHA-256 hash of every other file.

**One branch per schema version.** `SCHEMA_VERSION` 2 lives on `dashboard-data-v2`. Code reads exactly one version and has no compatibility paths. A schema change bumps `SCHEMA_VERSION`, builds a new branch, and points `refresh-data.yml` and `deploy-pages.yml` at it in the same pull request. That request is then tested against the new data while the live site keeps using the old branch. Version 1 is `dashboard-data`; nothing writes to it anymore.

### Games

Completed regular-season and postseason games (`R`, and `F`, `D`, `L`, `W` by round) with final scores. Every scheduled completed game is one of:

- **current**: the last fetch worked;
- **stale**: a refetch failed, so the previous numbers are kept;
- **missing**: it has never loaded, and is retried on the next refresh.

A snapshot is `complete` only when every game is current. A schedule that loses a game already saved is rejected.

### Appearances

One row per pitcher per game with his full line: pitches, strikes, outs, batters faced, hits, runs, earned runs, walks, strikeouts and home runs. Innings are stored as outs so they add up.

### Rosters

`roster-pitchers.json` combines the pitching depth chart (`SP`, `RP`, closer `CP`) with the full 40-man roster. Position players are included because any of them can pitch in a blowout. Status `A` is active; anything else becomes an availability badge.

Rosters refresh only for clubs with a game ahead. A club whose season is over keeps its last in-season roster, so winter signings never rewrite the bullpen that finished the year. Seasons bootstrapped after they ended have no roster and show no badges.

## Starter and bullpen roles

- **Official** is MLB's `gamesStarted` for that game. It is never inferred from order, pitch count, length or results.
- **Adjusted** changes regular-season games only when the evidence is strong. An opener counts as bullpen, and the bulk pitcher behind him counts as a starter. `pipeline/classify.py` holds the thresholds, and the Roles page explains them.
- **Long relief without that evidence** stays bullpen and is flagged for review.
- **Postseason games** always keep the official role and never influence a regular-season decision.

For every team, `official_sp + official_rp` and `adjusted_sp + adjusted_rp` both equal total pitches.

`config/role_overrides.json` records decisions made by hand, by season:

```json
"overrides": {"777001:123456": {"role": "SP", "reason": "Planned bulk outing behind an opener"}},
"reviewed_through": "2026-08-08"
```

Keys are `game_pk:pitcher_id`. A malformed entry, or a key that matches no saved appearance, fails the refresh. An override on an opener does not change the pitcher behind him; set both. `reviewed_through` is the last game date whose flags were reviewed. Refresh saves it with the snapshot, so changes to this file show on the site after the next refresh.

## Site files

| File | Contents |
| --- | --- |
| `meta.json` | Season, generation time, coverage, season dates, clubs and favorites, whether MLB is serving player photos, and the morning kept in `replay/`, if any |
| `teams/<abbr>.json` | Last and next game, 14-day bullpen and rotation boards, the bullpen's place among teams still playing, and season staff |
| `bullpens.json` | Relief pitches and games by day for all 30 clubs, and each one's next game |
| `season.json`, `trends.json` | Team totals, complete games, and daily counts behind the trend charts |
| `pitchers.json`, `pitchers/<id>.json` | Everyone's season line; one pitcher's outings and four-season comparison |
| `reviews.json` | Role decisions and flagged outings |
| `replay/` | The same files as they stood a week before the regular season ended. Written only between the last game of the postseason and the next Opening Day |

The site opens `replay/` at `?replay`, linked from each team page, so there is an in-season morning to look at all winter. Its games, starters and pitch counts are exactly what was known that morning. Its rosters are the final ones, and the page says so.

After editing `pipeline/contract.py`, regenerate the TypeScript. A test fails if the two differ.

```bash
python -m pipeline.contract > web/src/contract.ts
```

### Dates and windows

- **As-of date.** Recent views look ahead from the Eastern schedule date of the refresh. When a club has nothing scheduled, they look from its last game.
- **Windows end the day before the as-of date.** An off day therefore counts as rest: a reliever who threw Sunday shows nothing for Monday when his club was idle. Doubleheaders add up within a date.
- **Days of rest** are full days off since a starter's last official start, for any club. For a next starter who has relieved since then, the page gives the date of that start and the relief pitches since instead.

### Bullpen board

- **Active relievers** are on the depth chart and always listed, even with no pitches.
- **Also pitched in relief** covers other active pitchers who relieved or opened in the window.
- **No longer active** covers injured, optioned or departed arms, listed only for work inside the window. `Gone` means the pitcher is not on the club's 40-man roster.

Counts include everything a listed arm threw for the club, starts included; a peg above the number marks a start. A day without a game has no slot. League bullpen totals use adjusted roles, so openers count and planned bulk pitchers do not.

The **bullpen rank** compares three-day relief pitches among teams with a game ahead, and says how many threw more and fewer. The **rotation** lists active depth-chart starters with everything they threw in the window, for any club.

### Season numbers

Season totals, records, ERA and trends cover the regular season. Postseason outings appear in the last game, the bullpen board, the rotation and pitcher pages, and are totaled separately. Pitcher totals follow the player across clubs; the Team page's staff table counts only work for that club.

Trends pool a club's last 14 days: pitches divided by games, not an average of averages. The MLB line pools all clubs the same way. Multi-season comparisons line up by days since each season's opening day, and a year without MLB pitches is an explicit zero.
