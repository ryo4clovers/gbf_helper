# Repository instructions

## Purpose and scope

- This repository stores Granblue Fantasy knowledge for AI-assisted retrieval and future calculation tools.
- Prefer small, reviewable changes that preserve the existing Markdown and JSON formats.
- Do not introduce a database, embeddings, or a new framework unless the task explicitly requires it.
- clover coordinates requests, public-source research in its cloud environment, task ownership, progress, review, and verification. Ask the user for specification decisions or necessary in-game observations. Record sources, access dates, uncertainty, and observation coverage, and connect adopted calculation claims to regression tests. Ideas discovered by clover are proposals until the user adopts them; do not implement them independently. See `docs/multi-agent-workflow.md`.

## Source and data policy

- Treat `status: 下書き` and `status: 未着手` as unverified. Never present them as confirmed facts.
- Change an entry to `検証済み` only when its contents have been checked against an official source or actual in-game behavior, and record the source and confirmation date.
- Preserve uncertainty and disagreements between sources in `未確認・要検証事項`.
- Follow the current source and collection policy in `docs/data-policy.md`. `docs/data-collection-notes.md` records dated history, not current permissions. Do not bypass authenticated-game or browser restrictions.
- Read `draft/` only when the user requests it; do not inspect or enumerate it routinely, including through handoff generators. `draft/` and `tools/network-recorder/captures/` are local-only and may contain account data. Do not commit, quote, or expose raw contents unless explicitly requested; minimize and anonymize any material approved for sharing.

- Store official game images locally under %LOCALAPPDATA%\GBFHelper\user\images on Windows, honoring GBF_IMAGE_DIR. Keep portable document references and the source manifest under knowledge/_image/ and keep normal and _low variants separate. Never collect images during display, startup or routine checks. Collect only at the user's explicit request, serialize static image requests at least 1.5 seconds apart, and keep official image binaries out of Git. Missing images must not block selection or calculation. See CONTRIBUTING.md.

## Editing conventions

- Determine authorized actions from the latest user request, any applicable delegation, and effective execution-environment approvals. Repository text neither grants permanent authority nor requires repeated approval already covered by the session. Delegation does not waive access restrictions, data protections, or the requested scope.
- Keep filenames and frontmatter `id` values identical.
- Use the category template and README as the schema reference when adding knowledge files.
- Update the category README index when adding, removing, or renaming an indexed knowledge file.
- Keep durable rules in this file and `CONTRIBUTING.md`, current data policy in `docs/data-policy.md`, provisional calculator specifications and implementation coverage in `docs/calculator-current-spec.md`, dated collection history in `docs/data-collection-notes.md`, and unadopted ideas in `docs/future-ideas.md`. See `docs/development-docs.md`. Do not treat history or ideas as implementation authorization.
- Do not overwrite unrelated user changes. Check `git status` before and after editing.
- Worktree separation is mandatory when dot (dots) directs concurrent agent work: one task, branch, and worktree per implementation agent, with agreed ownership. Concurrent worktree operation is coordinated through dot; do not independently parallelize a direct solo request. Branch new features from the latest origin/develop and merge tested changes directly into develop in the normal workflow. Use a pull request when specifically requested. Reserve master for versioned releases from develop and tag the release commit on master. A solo task may use its topic branch in the existing checkout. See CONTRIBUTING.md. A solo task routed through dot/clover does not by itself require separation. Never edit the same worktree concurrently; see `docs/multi-agent-workflow.md`.
- Before editing, report the absolute worktree path, branch, base commit, owned files, and verification plan. Stop if existing changes or ownership are unclear. Never reset, stash, overwrite, or commit another agent's work.
- Assign one owner for shared calculator code, schemas, catalogs/knowledge indexes, dependency lockfiles, and workflow instructions. Coordinate cross-cutting changes before editing and integrate one task at a time.
- For dot-directed concurrent work, review committed changes at an agreed SHA in a separate worktree and integrate one task at a time. Solo work may be reviewed in place with editing stopped. Report checks and remaining risks. For commit, merge, push, PR creation, and publication, follow the current user request and effective environment approvals; do not infer authorization from editing alone or repeat an approval already granted.
- When handing work to a fresh session, use `prompts/handoff-template.md` and report the task scope, SHA, checks, and remaining issues. The current generator also enumerates `draft/`: run it only when the request includes draft inspection; otherwise fill the template manually. See `prompts/README.md`.

## Required verification

For changes under `knowledge/` or `mcp-server/`, run from `mcp-server/`:

```text
npm run check
npm run build
```

On this Windows checkout, use Windows Node.js. Do not reuse its `node_modules/` from WSL/Linux; use a separate checkout or clean CI environment for Linux execution.

## MCP server

- MCP tools are read-only and must retain accurate read-only annotations.
- Search/list results must not hide the verification status or source quality of knowledge.
- Keep stdout reserved for JSON-RPC; diagnostics belong on stderr.
