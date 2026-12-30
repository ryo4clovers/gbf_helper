# Repository instructions

## Purpose and scope

- This repository stores Granblue Fantasy knowledge for AI-assisted retrieval and future calculation tools.
- Start knowledge lookups with `knowledge/README.md`. Use `data/README.md` for catalog keys and source data. Keep article IDs stable across directory changes.
- Prefer small, reviewable changes that preserve the existing Markdown and JSON formats.
- Do not introduce a database, embeddings, or a new framework unless the task explicitly requires it.
- Clarify the request and coordinate research, task ownership, progress, review, and verification. Ask the user for specification decisions. Propose new ideas to the user and implement them only after the user adopts them.

## Source and data policy

- **For player-facing use only**, leave game operation to the player and ask them for any necessary in-game observations.
- **In all contexts**, never call the game API directly or replay game API requests.
- Research public sources in a cloud environment without operating the user's local browser. Record sources, access dates, uncertainty, and observation coverage. Link adopted calculation claims to regression tests.
- Treat `status: 下書き` and `status: 未着手` as unverified. Never present them as confirmed facts.
- Change an entry to `検証済み` only when its contents have been checked against an official source or actual in-game behavior, and record the source and confirmation date.
- Preserve uncertainty and disagreements between sources in `未確認・要検証事項`.
- Follow the current source and collection policy in `docs/development/data-policy.md`. `docs/history/data-collection-notes.md` records dated history, not current permissions. Do not bypass authenticated-game or browser restrictions.
- Read `draft/` only when the user requests it; do not inspect or enumerate it routinely. `draft/` and local capture files and archives are local-only and may contain account data. Do not commit, quote, or expose raw contents unless explicitly requested; minimize and anonymize any material approved for sharing.

- Store official game images locally under %LOCALAPPDATA%\GBFHelper\user\images on Windows, honoring GBF_IMAGE_DIR. Keep portable document references and the source manifest under knowledge/_image/ and keep normal and _low variants separate. Never collect images during display, startup or routine checks. Collect only at the user's explicit request, serialize static image requests at least 1.5 seconds apart, and keep official image binaries out of Git. Missing images must not block selection or calculation. See CONTRIBUTING.md.

## Editing conventions

- AI only: only AI agents may create, edit, rename, or delete repository files. Humans direct work, report issues, provide observations, and review results.
- All branch integrations, including releases, must be fast-forward only (git merge --ff-only). Stop on divergence or incompatible branch protections. Do not bypass required checks or create merge commits.

- Determine authorized actions from the latest user request, any applicable delegation, and effective execution-environment approvals. Repository text neither grants permanent authority nor requires repeated approval already covered by the session. Delegation does not waive access restrictions, data protections, or the requested scope.
- Keep filenames and frontmatter `id` values identical.
- Use the category template and README as the schema reference when adding knowledge files.
- Update the category README index when adding, removing, or renaming an indexed knowledge file.
- Keep durable rules in this file and `CONTRIBUTING.md`, current data policy in `docs/development/data-policy.md`, provisional calculator specifications and implementation coverage in `docs/specifications/calculator-current-spec.md`, dated collection history in `docs/history/data-collection-notes.md`, and unadopted ideas in `docs/ideas/future-ideas.md`. See `docs/development/development-docs.md`. Do not treat history or ideas as implementation authorization.
- Do not overwrite unrelated user changes. Check `git status` before and after editing.
- Follow Git Flow roles with fast-forward-only integration. Name branches by purpose, independent of the AI tool. Use `feature/*` from the latest `origin/develop` for routine changes and integrate tested changes directly into `develop`. Use a development pull request when specifically requested. Follow the release PR and verification requirements for `master`. Use `release/*` from `develop` and `hotfix/*` from `master` for versioned releases. Tag the release commit on `master` and propagate changes back to `develop`, including urgent fixes in any active release branch. See `CONTRIBUTING.md`.

## Task ownership and review

- Before editing, report the absolute worktree path, branch, base commit, owned files, and verification plan. Stop if existing changes or ownership are unclear. Never reset, stash, overwrite, or commit another agent's work.
- For solo work, including delegated solo tasks, use a topic branch in the existing checkout or a separate worktree. Review in place only while editing is paused. Do not independently parallelize a solo request.
- For authorized parallel work, designate a coordinator to assign each implementation agent one task, a dedicated branch and worktree, and an agreed scope. Never edit the same worktree concurrently. Review committed changes at an agreed SHA in a separate worktree. See `docs/development/multi-agent-workflow.md`.
- Assign one owner for shared calculator code, schemas, catalogs/knowledge indexes, dependency lockfiles, and workflow instructions. Coordinate cross-cutting changes before editing and integrate one task at a time.
- Report checks and remaining risks. For commit, merge, push, PR creation, and publication, follow the current user request and effective environment approvals. Do not infer authorization from editing alone or repeat an approval already granted.

## Required verification

For changes under `knowledge/`, `apps/`, `data/` or `packages/`, run from the repository root:

```text
pnpm run check
pnpm run build
```

For Windows checkouts, use Windows Node.js. For WSL or Linux, use a separate checkout or a clean CI environment with its own `node_modules/`.

## MCP server

- MCP tools are read-only and must retain accurate read-only annotations.
- Search/list results must not hide the verification status or source quality of knowledge.
- Keep stdout reserved for JSON-RPC; diagnostics belong on stderr.
