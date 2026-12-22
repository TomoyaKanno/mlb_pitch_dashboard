# Deployment and operations

The site is static and hosted on GitHub Pages. `main` holds source, `dashboard-data-v2` holds validated snapshots, and the built site exists only as a short-lived Actions artifact.

## Workflows

| Workflow | Runs on | Does | Permission |
| --- | --- | --- | --- |
| `CI` | Pull requests, pushes to `main` | Python tests; web type check, tests and build | Read |
| `Refresh dashboard data` | Nightly dispatch, or by hand | Fetches from MLB and commits a validated snapshot. The only writer to the data branch. | Contents write |
| `Build and deploy dashboard` | Every pull request, relevant pushes to `main`, successful refreshes, or by hand | Exports real data, builds, opens every page in a browser, then deploys | Read; Pages access only in the deploy job |

Pull requests build with real data but never deploy. Do not path-filter that trigger: a skipped required check blocks merging. Refreshes and manual deploys run only from `main`.

Each build keeps full-page screenshots of the site for 14 days, under **Artifacts** on the run page. They are the quickest way to review a visual change from a phone.

## Nightly refresh

A systemd timer on the operator's server starts the refresh at 03:17 and 05:17 Eastern from March through November. The first run has numbers ready for the morning; the second catches very late games. GitHub's own cron was dropped because it ran hours late.

The months are only a wake-up window. Each nightly run sets `only_when_due` and checks MLB's official dates:

- before opening day, it skips;
- from opening day through the World Series, it refreshes;
- afterwards, it continues until a complete snapshot is a week past the final game, then skips. A missed or failed run near the end catches up by itself.

A skipped run changes no data, but the build still runs and redeploys the same revision. Runs started by hand always refresh.

### The trigger

`ops/refresh-trigger/` holds the script, service and timer. The server cannot write to the repository. It uses a fine-grained token limited to this repository with **Actions: Read and write**, stored at `~/.config/mlb-refresh/token` (mode `600`). To renew the token, overwrite that file.

Install or update as the operator user:

```bash
install -Dm755 ops/refresh-trigger/mlb-refresh-dispatch ~/.local/bin/mlb-refresh-dispatch
install -Dm644 -t ~/.config/systemd/user ops/refresh-trigger/mlb-refresh.{service,timer}
systemctl --user daemon-reload
systemctl --user enable --now mlb-refresh.timer
loginctl enable-linger "$USER"   # run without an active login session
```

`Persistent=true` runs a missed job after a reboot, and the service retries for half an hour. Inspect it with `systemctl --user list-timers mlb-refresh.timer`, `journalctl --user -u mlb-refresh.service` and `systemctl --user --failed`. While the server is down nothing refreshes, and the last site stays online.

## Manual runs

**Refresh data:** Actions → Refresh dashboard data → Run workflow, on `main`. The defaults do a normal incremental refresh of the published season. A successful refresh starts a deploy.

- **Season**: blank uses `config/dashboard.json`.
- **Force**: refetches every game. A full season takes about eight minutes.
- **Reconcile days**: how far back to recheck for scoring corrections. Seven is normal.
- **Only when due**: leave off; the nightly trigger sets it.

**Redeploy without fetching:** Actions → Build and deploy dashboard → Run workflow, on `main`.

## Starting a new season

The site compares each pitcher with his previous three seasons, so all four must be on the data branch.

1. Wait until all 30 clubs have completed a game. Opening day alone is not enough, and the export refuses to publish before then.
2. Run **Refresh dashboard data** on `main` with **Season** set to the new year.
3. Change `season` in `config/dashboard.json` in a pull request. Its build shows the new season before anything goes live.

The old season's data stays as it finished.

## If something fails

| Symptom | Where to look |
| --- | --- |
| Refresh failed | Failed games in the run summary. The last good snapshot and site are untouched. |
| Notice that some games are stale or missing | MLB did not return them. The next refresh retries. |
| Export failed | The message names the problem, such as a hash mismatch or fewer than 30 clubs. |
| Browser check failed | It lists each page and problem. Open the run's screenshots. |
| Site looks old | Compare the footer's time and data revision with the latest refresh. |

To undo a release, revert its pull request on `main`. The revert restores the workflows too, including which data branch they use.
