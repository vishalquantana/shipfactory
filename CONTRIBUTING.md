# Contributing to ShipFactory

Community PRs are welcome: feature specs, skills, commands, agents and templates. Everything here is **public and MIT-licensed**, so contribute only what you're free to share.

## What goes where
```
features/<name>.md                    feature specs (see "Spec Structure" in the README)
skills/<kebab-name>/SKILL.md          skills; assets/ or references/ inside the folder
commands/<name>.md                    slash commands → /shipfactory:<name>
agents/<name>.md                      subagents → shipfactory:<name>
scripts/                              scripts used by commands (${CLAUDE_PLUGIN_ROOT}/scripts/…) and repo checks
templates/                            files teams copy into their own projects
.claude-plugin/plugin.json            plugin manifest (name: shipfactory, version)
.claude-plugin/marketplace.json       marketplace manifest (lists the plugin at ./)
```

## Writing a skill
- **Folder:** kebab-case. The frontmatter `name` equals the folder name.
- **`description`:** says **"Use when…"** with trigger words and tasks; it decides when an agent loads the skill. CI checks for it.
- **Body:** what it's for, the steps or rules, exact commands, **at least one example**, and setup for any tool it needs.
- **Portable:** no personal paths (`/Users/<you>`), no machine-specific setup. Keys go in env vars or the Keychain under a generic name (`<service>-api-key`).
- **Fictional examples only:** e.g. "Marcia Reid", "Acme Clinic", `acme.your-domain.com`.
- **Credit your sources** like `skills/shipshape/references/credits.md`: link the tools, papers and skills you drew on, with their licences.

## Never put these in (public repo)
- client names tied to a deal, or a client's internal information
- prices, rates or deal amounts
- internal URLs (staging or demo hosts, password-manager or admin hosts)
- emails, phone numbers or other personal details
- secrets, API keys, tokens or private keys
- Keychain item names from your own machine, or personal paths

CI runs `scripts/confidentiality-scan.sh` on every PR. It catches the obvious cases: emails, phones, currency amounts, internal URLs, personal paths, Keychain names and tokens. Teams can add their own private patterns, such as client names, with `SCAN_DENYLIST=<file>` before opening a PR. If a flagged line is genuinely safe, add a regex to `scripts/scan-allow.txt` and explain why in the PR.

## Test locally
```bash
scripts/confidentiality-scan.sh
scripts/validate-skills.sh
claude plugin validate .
claude --plugin-dir .                     # a session with your working copy loaded
```
Or end to end: `/plugin marketplace add ./`, then `/plugin install shipfactory@shipfactory`.

## Pull requests
- Branch from `main` (`feat/…`, `fix/…`, `docs/…`). **Don't push to main. Never force-push.**
- **One concern per PR.** The description says what, why and how you tested it.
- If the PR changes the plugin, add a line to `CHANGELOG.md` under "Unreleased", and bump `version` in both `.claude-plugin/plugin.json` and `.claude-plugin/marketplace.json` (patch for fixes, minor for a new skill or command). Installs update when the version changes.
- A maintainer reviews and merges.
