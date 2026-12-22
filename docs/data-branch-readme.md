# MLB pitch workload data

Machine-written snapshots of MLB games and pitching lines, plus upcoming games and pitching rosters.

- Source code and tests live on `main`.
- The refresh workflow validates every snapshot before committing it here.
- This branch is never merged into `main`, and the built site is never committed.
- The number in the branch name is the snapshot schema version.

See `docs/data-contract.md` on `main` for the schema and failure behavior.
