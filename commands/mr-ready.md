---
description: Get the current branch merge-ready - run lint/test/build, check the diff against dev-standards, draft the MR/PR description and print a pass/fail checklist (never pushes without confirmation)
argument-hint: "[base branch, default: main] [ticket id]"
---

Make the current branch merge-ready. Base branch and ticket: $ARGUMENTS (default base: `main`, or `origin/HEAD`'s branch).

Load the `dev-standards` and `secrets` skills.

1. **Context.**
   - Run `git fetch` (read-only).
   - Get the branch name, `git status`, `git diff --stat <base>...HEAD`, and `git log --oneline <base>..HEAD`.
   - Note uncommitted changes; don't commit them for the user.
2. **Detect and run the checks.**
   - Find the project's scripts:
     - `package.json` scripts: `lint`, `typecheck`/`check`, `test`, `build`. Use pnpm, yarn or npm per the lockfile.
     - `pyproject.toml`/`Makefile`/`justfile`: ruff, mypy, pytest.
     - `wrangler.jsonc`: `wrangler deploy --dry-run`.
     - Plus the project's CI file, to mirror what CI runs.
   - Run lint → typecheck → tests → build, and capture pass/fail with the key output lines.
   - Don't install new tools or change config to make something pass.
3. **Check the diff** (`git diff <base>...HEAD`) against dev-standards:
   - **Secrets:** key patterns, `.env` files, private keys. Run `gitleaks git --log-opts="<base>..HEAD"` if installed, else grep for the patterns in the secrets skill.
   - **Debug code:** `console.log`, `print(`, `debugger`, `.only(`, commented-out blocks, TODOs without a ticket.
   - **Tests:** source files changed with no test file changed. Any deleted or skipped tests.
   - **Size:** changed lines excluding lockfiles and generated files. Over 400 means suggest a split. Also flag more than one concern.
   - **Branch name and commit messages** (Conventional Commits).
   - **UI changes** (components, CSS, pages) mean screenshots are needed.
4. **Draft the MR/PR description** from the template, filled from the diff and the check results:
   - What and why
   - How it was tested: commands + results
   - Screenshots (placeholders listing which screens)
   - Risks and rollback
   - Linked ticket
   Use the repo's own template if it has one (`.github/pull_request_template.md` or `.gitlab/merge_request_templates/`).
5. **Print a checklist table:** check | PASS / FAIL / WARN | detail. Then the drafted description in a code block.
6. **Stop.** Ask whether to push and open the MR/PR (`gh pr create` / `glab mr create`). **Never push or open it without the user's explicit yes.** Never force-push.
