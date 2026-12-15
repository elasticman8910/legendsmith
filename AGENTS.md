# AGENTS.md

Standing instructions for AI coding agents (Codex, Claude Code) working in this repo.
Read this file, `docs/DESIGN.md` and `docs/BATTLE_SCHEMA.md` before every task.
If a task touches screens, also read `docs/ui/`.

## Project

A hybrid visual-novel + tactical RPG. An LLM writes the story; a deterministic
battle engine runs the fights. They communicate ONLY through the JSON contract in
`docs/BATTLE_SCHEMA.md`. This is a solo-directed project: the maintainer directs
and reviews, often from a phone, and does not hand-write code. Clarity beats
cleverness everywhere.

## Stack

- **Next.js (App Router) + React + TypeScript in strict mode.** Use the current
  stable versions; pin the Node major in `package.json` `engines`.
- **Phaser 3** for the battle screen only, rendered inside a React component.
  Phaser must load client-side only (dynamic import with SSR disabled).
- **zod** for every schema check (battle configs, registries, LLM output).
- **Vitest** for unit tests (`npm test`). Playwright for browser checks when a
  task asks for it.
- **Hosting: Vercel.** Every PR gets a preview deployment; the maintainer tests on
  the preview link.

### Not yet — do not add unless a task explicitly says so

- No database, accounts or Supabase (planned for when saves must sync or other
  players join).
- No LLM or AI SDK calls before Phase 4. When added, they use the Vercel AI SDK
  from server routes only.
- No image generation (fal.ai / Replicate) until a task introduces it.
- No payments or credits code until a task introduces it.

## Architecture rules (non-negotiable)

1. **The battle engine never calls an LLM.** It reads a validated battle config
   and emits telemetry. Nothing else crosses the boundary.
2. **Config-driven from day one.** No battle content hardcoded in engine logic.
   Units, mechanics, maps and vocabularies live in `data/` registries.
3. **Combat logic is pure TypeScript** in `src/engine/core/`: input → output, no
   side effects, no Phaser, no React imports. Rendering and input live in
   `src/engine/scene/`. This is what makes the engine testable.
4. **Closed vocabularies.** Dispositions, behaviors, mechanics, condition types and
   event tags come from `data/` registries. Never invent a new value inside code:
   add it to the registry, then handle it.
5. **Validate before use.** Every battle config passes the zod validator in
   `src/translate/` before the engine sees it, including handwritten test configs.
6. **The schema is versioned.** Any change to the structures in `BATTLE_SCHEMA.md`
   bumps `schema_version` and updates the validator in the same task.

## Secrets (non-negotiable)

- No API keys, tokens or connection strings in code, docs, tests, fixtures or
  commits. Secrets live only in Vercel environment settings and an ignored
  `.env.local`.
- Never expose a secret to the browser: no `NEXT_PUBLIC_` secrets; AI and paid
  calls happen in server routes only.
- Commit a `.env.example` with variable names and blank values.
- Future paid AI calls must reserve the cost (or player credits) before the call
  and settle after it, with an idempotency key so a double tap can't charge twice.
  Default limits are zero (disabled).

## Docs and who owns them

The docs are the project's memory. If a decision isn't in the docs, it doesn't exist.

| Docs | Decides | Owner |
|---|---|---|
| `docs/DESIGN.md`, `docs/BATTLE_SCHEMA.md`, `data/` registries | How the game works: rules, data, contracts | Systems design |
| `docs/ui/` | How the game looks: layouts, styles, screen behavior | UI design |

- **UI docs decide how data looks, never what data exists.** If a screen needs new
  data, stop and flag it: the schema changes first.
- Agents implement the docs; they don't change design decisions. If a task
  requires a design change, list it in the PR summary and update the doc only if
  the task explicitly says to.
- If a task conflicts with this file or any doc, stop and flag the conflict. Do
  not silently pick one.

## Roles and territory

- **Director (maintainer):** decides what gets built, tests previews, handles sign-ins, secrets and payments.
- **Lead:** owns the design docs, writes every task brief, reviews every pull request.
- **Builder (coding agents):** owns everything inside this repository: code, tests and config files.
- **Platform operator:** owns the platforms around the repository: hosting, repository settings, merging pull requests, and later the database and AI provider dashboards.

Rules:
- Coding agents never assume a platform setting exists. If a task needs one (an environment variable, a domain, a service), say so in the PR summary under "Ops needed" instead of working around it.
- If a setting can live in a file in this repository, it lives here, not only in a dashboard.
- Every platform change is recorded in `docs/OPS.md`.
- Pull requests are merged by the platform operator or the Director, only after the Lead's review and a preview check. Coding agents never merge.

## Code rules

- Files under ~300 lines. Split before you exceed it.
- Small, named functions. No clever one-liners the maintainer can't read aloud.
- Every task that touches `src/engine/core/` or `src/translate/` MUST add or
  update unit tests for the changed logic.
- No new dependencies without saying why in the PR summary. Prefer none.
- Comments explain WHY, not what.
- Mobile first: every screen must work on a phone in portrait.

## Workflow rules

- **One feature per task.** If a task seems to need more than ~5 files, stop and
  say so instead of making a sprawling change.
- Start from the latest main branch. One agent per branch.
- Don't refactor, rename or "clean up" code outside the task's scope.
- Never weaken or delete a test to make it pass.
- If something is ambiguous, choose the simplest reading and state the assumption.

## PR summary (required, in plain language)

1. What changed and why.
2. How to check it on the phone using the preview link (exact taps).
3. Which tests cover it, and the result of `npm test` and `npm run build`.
4. Any design questions, assumptions or doc changes needed.
5. Ops needed: any platform setting this change depends on, or 'none'.

## Directory layout

```
app/                Next.js routes and pages
app/api/            server routes (Phase 4+; empty until then)
components/         React UI (VN screens, menus, overlays)
src/engine/core/    pure battle logic (tested)
src/engine/scene/   Phaser battle scene and input
src/translate/      zod validator (inbound) and battle summary compressor (outbound)
src/story/          story layer and story state (Phase 4+; empty until then)
data/               registries: mechanics, units, maps, vocab
docs/               DESIGN.md, ROADMAP.md, BATTLE_SCHEMA.md, OPS.md, ui/
tests/              unit tests
```

## Definition of done

Tests pass, `npm run build` passes, the preview deployment loads on a phone, the
PR summary is complete, and nothing outside the task scope changed.
