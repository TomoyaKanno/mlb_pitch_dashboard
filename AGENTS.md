# Agent operating guide

This repository is a refreshable MLB pitch-workload dashboard. Read `README.md`, `docs/data-contract.md`, and `docs/deployment.md` before changing architecture, storage, refresh behavior, or deployment.

## Supported design

- `web/` is the only supported UI: a static React and TypeScript app built with Vite and served by GitHub Pages.
- `pipeline/` owns MLB access, classification, persistence, validation, checking, and build-time export. `pipeline/views/` builds each page's data.
- `pipeline/contract.py` defines every file the browser loads. `web/src/contract.ts` is generated from it; never edit that file by hand.
- `main` contains human-maintained source. The orphan `dashboard-data-v2` branch contains machine-managed validated snapshots and is never merged into `main`.
- Pages output is an ephemeral Actions artifact. Never commit `web/dist/` or `web/public/data/`.
- The browser makes no MLB data requests. Public CDN logos and portraits are permitted display assets.
- Fonts, scripts and styles ship with the build. Nothing the site needs to render comes from a third-party CDN.

Do not add a runtime backend, database, client-side refresh path, deployment target, credentialed integration, or automatic merge path without a concrete product need and explicit approval.

## Engineering philosophy

Favor durable structure over defensive volume. The supported refresh/build/deploy path is the whole system, not one possible caller among many.

- Encode guarantees in types, required data shapes, and the dataflow. Code consuming a validated snapshot should trust those guarantees instead of rechecking them throughout export, build, and UI layers.
- Validate an invariant at the boundary that owns it. Production checks are justified only for uncertainty that still exists at that boundary; repeating an upstream contract check is maintenance cost, not extra correctness.
- There is one live application/data contract. A snapshot schema change bumps `SCHEMA_VERSION` and builds a new data branch; do not retain parsers, defaults, migrations, or UI branches for obsolete shapes.
- Handle domain failures that occur in the supported system, such as MLB request failures and partial snapshots. Do not add guards, fallback paths, abstractions, or configuration for hypothetical external callers, alternate pipelines, or legacy deployments.
- Prefer a small design correction that removes an invalid state or obsolete branch. A fix that adds checks, wrappers, flags, or explanatory caveats should demonstrate that its complexity is cheaper than the reachable failure it prevents.
- Review findings are leads, not obligations. Reproduce a claimed failure through the supported lifecycle and assess its likelihood and impact. Reject unreachable scenarios, stylistic churn, speculative flexibility, and technically true but immaterial nitpicks.
- Keep responses proportional. Do not turn a local bug into a framework, broad hardening pass, or new policy unless the same cause is demonstrably systemic.

Documentation should explain architecture, durable semantics, operational choices, and non-obvious constraints. Do not duplicate implementation that an agent can learn by reading the code.

## Domain invariants

1. Team total pitches equal both `official_sp + official_rp` and `adjusted_sp + adjusted_rp`.
2. Official SP/RP is MLB's per-game `gamesStarted` value. Never infer it from order, pitch count, duration, or result.
3. Role adjustment is conservative and covers the regular season only: openers pair with their bulk follower, ambiguous long relief stays RP with an auditable review reason, and reviewed per-season exceptions live in the strictly validated `config/role_overrides.json` (full rule: `docs/data-contract.md`).
4. Failed refetches preserve last-known-good appearances as stale; first-time failures are missing. Neither may be silently reported current.
5. Reject a completed-game schedule that loses a persisted game.
6. Validate before writing and after reload. Manifest hashes and coverage counts are part of the contract.
7. Production season comes from `config/dashboard.json`, never the current calendar year.
8. Season totals, records and ERA are regular season only. Postseason work appears in recent views and is never mixed into them.
9. Recent windows end the day before the as-of date, so off days count as rest.
10. A club's roster freezes when it has no game ahead.

## Workflow boundaries

- `Refresh dashboard data` is the sole automated writer to the data branch and refreshes incrementally by default.
- A failed refresh must not start deployment; a failed build must not replace the last successful Pages artifact.
- Pull requests build the real-data artifact but never deploy. Do not path-filter that required PR workflow.
- `workflow_run` handoffs and manual production runs remain restricted to `main`.
- CI is read-only. Refresh receives contents-write only. Pages and id-token permissions belong only to the deployment job.
- Changes under `pipeline/**`, `web/**` and `config/` must continue to trigger the real-data Pages build.
- The browser check runs on the same files that are deployed, before they are uploaded. Do not skip or soften it to get a deploy through.

Nightly refresh is dispatched by an approved systemd timer on the operator's server (`ops/refresh-trigger/`, `docs/deployment.md`); GitHub cron is retired. The server's token may only dispatch Actions. Do not promise exact freshness: a refresh still depends on that machine being up. Any other scheduler is a new integration requiring approval.

## Interface

- Design for a phone in the morning first, then widen for desktop. No table scrolls sideways: a phone drops columns instead.
- Every page has one `Board`: its title, a sentence or two that answers the page's question, and the plates behind it. Everything else sits on the page below, without cards or boxes.
- Say what was counted, in plain words. Never imply fatigue, readiness or availability. `lib/briefing.ts` writes the bullpen sentences and is tested.
- Colors and typefaces are tokens in `web/src/styles/global.css`, each with a light and a dark value that follow the device. The site is neutral. `--mark` purple is its only accent and means "look here": the heaviest work, what is selected, or a favorite team. Do not add other colors or large purple areas.
- Plates run through grays with more work, and purple is only for the heaviest. Their steps are set in `components/PlateGrid.tsx`.
- Headings name what a section holds ("Last game", "Next game"). The sentence under it says what happened.
- Styles are CSS Modules beside the component they belong to. `global.css` holds only tokens and element defaults.
- `lib/workload.ts` holds the calculations done in the browser. Keep them pure and tested, and do everything else in `pipeline/views/`.

## Change discipline

- Start from current `main`, use a focused `codex/` branch, and preserve unrelated worktree changes.
- Keep domain calculations pure and separate from HTTP, persistence, and UI where practical.
- Keep displayed values, sort keys, and ranks semantically aligned.
- Update documentation when user-facing concepts, architecture, contracts, configuration, or operations change; omit code narration.
- Never commit caches, virtual environments, `node_modules`, disposable snapshots, or build output.
- Treat automated review according to the engineering philosophy above, not as a checklist to apply mechanically.
- Do not ship suppressed errors, duplicated sources of truth, temporary workarounds, or appearance-only migrations. Resolve the underlying assumption or discuss it with the user.
- Surface material concerns found during the task, but weigh their real likelihood and maintenance cost. Do not add generalized guardrails for hypothetical integrations or legacy states.

## Validation

Pipeline, storage, classification, or export changes:

```bash
python -m pip install -r requirements-dev.txt
python -m pytest -q
```

Web app changes:

```bash
cd web
npm ci
npm run typecheck
npm test
npm run build
```

Changes to the UI, exporter, schema, validation or deployment also need real data and the browser check:

```bash
python -m pipeline.export --data-dir <checkout of the data branch>
cd web && npm run build && SMOKE_SCREENSHOTS=/tmp/shots npm run smoke
```

`npm run smoke` opens every page at phone size (light and dark) and desktop size. It fails on script errors, missing content, tables that do not fit, pages wider than the screen, and accessibility problems such as low contrast. It cannot judge whether a page reads well, so look at the screenshots too.

The current season may be over. Export with `--as-of` to see in-season screens, and check the moments your change affects: opening week, an off day, the All-Star break, or October.

Exercise a real degraded state when the change affects one. Do not manufacture broad edge-state infrastructure for unrelated code.

Workflow changes require parsing the YAML and checking triggers, permissions, concurrency, PR non-deployment, refresh-failure handoff, and relevant source coverage.

## Failure triage

- **Refresh failed:** inspect failed games and upstream HTTP behavior; keep the last Pages site.
- **Partial snapshot:** distinguish stale retained data from missing games and keep that status visible.
- **Build failed:** read the export or browser-check message; never bypass integrity checks.
- **Blank deployed page:** inspect console and network output and asset paths.
- **Old-looking data:** compare footer generation time and data revision with the latest refresh before forcing a full fetch.

## GitHub and pull-request handoff

In ChatGPT Work mode, use the native GitHub integration for repository state, pull requests, checks, and logs rather than assuming local `gh` authentication.

Codex only: if `gh auth status` appears unauthenticated inside the sandbox, retry it with escalated permissions outside the sandbox before concluding that authentication is missing; the sandbox can mask a valid login.

A PR description should state what and why, user/data/operational impact, checks run, and any post-merge verification. Delivery or rendering changes are not complete solely because Actions is green; verify the public page after merge. When waiting for GitHub Codex review, inspect written feedback and reactions: a 👍 from `chatgpt-codex-connector[bot]` on the current head is its clean terminal response.
