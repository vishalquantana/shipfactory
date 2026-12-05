---
name: dev-standards
description: Use when writing or changing code, making commits, creating branches, or preparing, reviewing or describing a merge request / pull request in an agency or multi-client codebase. Gives default engineering standards (v1) - branch and commit naming, small MRs, the required MR description, tests, no secrets, lint/format, security basics, accessibility and performance budgets, deploy rules, client-site rules and short stack notes. Pairs with /shipfactory:mr-ready and the code-reviewer agent.
---

# Dev standards (v1: sensible defaults for leads to refine)

These are defaults for a team shipping many client builds. A project's own `CONTRIBUTING.md` or lead overrides them; say so in the MR when you deviate.

## Branches and commits
- **Branches:** `feat/<short-name>`, `fix/<short-name>`, `chore/<short-name>` (plus `docs/`, `refactor/`, `test/` when it fits). Lowercase, hyphens.
- **Commits:** [Conventional Commits](https://www.conventionalcommits.org/): `feat(auth): add OTP login`, `fix(api): handle empty CSV`, `chore(deps): bump astro`. Imperative mood, ≤ 72-char subject, body says *why*.
- **Pull before push. Never force-push a shared branch** (`main`, `develop`, anyone else's branch). On your own branch, use `--force-with-lease` only.

## Merge requests / pull requests
- **Small:** aim for **≤ 400 changed lines** (excluding lockfiles and generated files). **One concern per MR.** Split refactors from behaviour changes.
- **The description must include** (use `templates/.github/pull_request_template.md` or `templates/.gitlab/merge_request_templates/Default.md`):
  1. **What and why**
  2. **How it was tested:** the exact commands and their results
  3. **Screenshots or a short video** for any UI change (desktop + mobile)
  4. **Risks and rollback:** what could break and how to undo it
  5. **Linked ticket**
- **Merge rules:** CI green, **one approving review**, no unresolved threads. Protect `main`: no direct pushes.

## Tests
- Every behaviour change adds or adjusts a test: unit for logic, e2e (Playwright) for user flows.
- **Never delete or skip a failing test to get green.** Fix the code, or fix the test with a reason in the MR.
- Bug fixes start with a failing test that reproduces the bug.

## Code hygiene
- Lint and format clean (the project's ESLint/Prettier/Ruff/Black config). No stray `console.log`, `print`, `debugger`, commented-out code or TODOs without a ticket.
- Use types where the stack has them (TypeScript strict, Python type hints). No `any` without a comment saying why.
- Keep dependencies lean. Review dependency updates (changelog plus a test run), don't rubber-stamp them.

## Secrets
**Never commit secrets or `.env` files.** Use env vars, CI secrets, `wrangler secret` and a password manager. See the `secrets` skill. Add `.env*` (except `.env.example`) to `.gitignore` on day one.

## Security basics
- Validate and sanitise all input at the boundary (schemas: zod, pydantic).
- **Parameterised queries** or an ORM; never string-built SQL.
- Least-privilege, scoped, expiring tokens, one per purpose.
- Know the [OWASP Top 10](https://owasp.org/www-project-top-ten/): access control, injection, XSS, SSRF, insecure defaults.
- Auth on every non-public endpoint; rate-limit forms and login; escape output.

## Sites: accessibility and performance
- **WCAG 2.2 AA:** semantic HTML, labels, keyboard access, visible focus, contrast ≥ 4.5:1, alt text, `prefers-reduced-motion`.
- **Lighthouse mobile ≥ 90** for Performance, Accessibility, Best Practices and SEO, on the key pages.
- Images optimised (AVIF/WebP, sized, lazy below the fold); fonts subset and `font-display: swap`; no layout shift.

## Client sites
- Staging and preview sites are **noindex**, with the link-preview bots allowed and OG tags plus a 1200×630 image (`og-meta-image`).
- **One private repo per build.**
- No agency branding, internal notes or prices in client material unless agreed.

## Stack notes (short; follow the official docs)
- **Cloudflare Workers / Pages:**
  - Use `wrangler` with config in `wrangler.jsonc`, and keep secrets in `wrangler secret put`.
  - If a zone is at its custom-domain limit, attach Workers with `routes` + `zone_name` instead of `custom_domain`.
  - Docs: https://developers.cloudflare.com/workers/
- **Astro:** static by default, islands only where needed, and `astro check` in CI. Docs: https://docs.astro.build/
- **Next.js:** App Router, Server Components by default, `next lint` + `tsc --noEmit` in CI, images through `next/image`. Docs: https://nextjs.org/docs
- **Python:** `uv` or `pip-tools` with pinned deps, Ruff + type hints, pytest, and a `pyproject.toml`. Docs: https://docs.python.org/3/

## Before you open an MR
Run `/shipfactory:mr-ready`. It runs lint, tests and the build, checks the diff against this page, and drafts the description. For a second opinion, ask the `code-reviewer` agent to review the diff.

## Example
A change that adds a CSV upload and refactors the parser gets split into two MRs:
1. `refactor/csv-parser`, with no behaviour change and the existing tests green.
2. `feat/csv-upload`, with a new unit test for the size limit, a Playwright test for the upload flow, screenshots, and rollback "revert the MR; no migration".
