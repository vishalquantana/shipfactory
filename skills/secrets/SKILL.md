---
name: secrets
description: Use whenever code, config, CI, a deploy or a conversation involves an API key, token, password, private key, .env file or credential - storing, fetching, sharing, rotating or spotting a leaked one. Covers where secrets live (team password manager, macOS Keychain, CI secrets, Cloudflare Worker secrets), how to read them at runtime, least-privilege tokens and a rotation runbook for a leak.
---

# Secrets

## Rules
- **Never paste a key into chat, code, commits, issues, screenshots or a published page.** If one shows up in a chat or a diff, treat it as leaked (see the runbook below).
- Code reads secrets from the **environment** at runtime. The repo holds only `.env.example` with empty values; `.env*` is git-ignored.
- **Least privilege:** one scoped token per purpose and environment, with an expiry where the provider allows it. Never use a personal "all access" token in CI.
- Prefer short-lived credentials (OIDC from CI to the cloud) over long-lived keys where possible.

## Where secrets live
| Kind | Where | How to read it |
|---|---|---|
| Team / shared | your team's **password manager** (e.g. Bitwarden, 1Password), in collections per client or project | Bitwarden CLI: `bw login` → `export BW_SESSION=$(bw unlock --raw)` → `bw get password "<item>"` or `bw get item "<item>" \| jq …`. 1Password CLI: `op read "op://<vault>/<item>/<field>"` |
| Personal (your own API keys) | **macOS Keychain**, under a clear generic name | Store: `security add-generic-password -a "$USER" -s <service>-api-key -w` (it prompts). Read: `security find-generic-password -s <service>-api-key -w` |
| CI | the repo's CI secrets (GitHub Actions secrets, GitLab CI/CD variables marked *masked* and *protected*) | `${{ secrets.NAME }}` / `$NAME` |
| Cloudflare Workers | Worker secrets | `npx wrangler secret put NAME` (prompts), read as `env.NAME`. Local dev: `.dev.vars` (git-ignored) |
| Local dev | `.env` / `.env.local` (git-ignored), filled from the password manager | `direnv` or your framework's env loading |

Fill a local `.env` from the manager instead of copy-pasting by hand:
```bash
echo "STRIPE_KEY=$(bw get password 'acme/stripe-test')" >> .env      # never commit .env
```

## Spotting secrets before they ship
- Run a scanner in CI and before pushing: [gitleaks](https://github.com/gitleaks/gitleaks) (`gitleaks git --staged` or `gitleaks dir .`). The starter CI files in `templates/ci/` include it.
- Common patterns: `sk-…`, `ghp_…`/`github_pat_…`, `AKIA…`, `xox[bp]-…`, `AIza…`, `-----BEGIN … PRIVATE KEY-----`, and long base64 strings next to `key`, `secret`, `token` or `password`.

## Rotation runbook (a key leaked)
1. **Revoke or rotate first, clean up second.** In the provider's console, create a new key, then **revoke the leaked one**. History rewriting doesn't un-leak it: forks, clones and caches keep it.
2. **Update every consumer:** the password manager item, CI secrets, `wrangler secret put`, servers and teammates' `.env` files.
3. **Redeploy** whatever reads it, and confirm the app works with the new key.
4. **Check for abuse:** the provider's usage and audit logs since the leak (unusual spend, regions or calls).
5. **Remove it from the code going forward** (a commit that deletes it). Only if the repo is public or widely shared, also purge history with `git filter-repo` and ask the host to clear caches, and tell anyone who cloned it.
6. **Write a 3-line note** in the ticket or MR: what leaked, when, and what was rotated. Add a test or scanner rule if it slipped past one.

## Example
"Add the Stripe key to the Worker":
1. Get it from the password manager.
2. Run `npx wrangler secret put STRIPE_KEY` and paste it at the prompt (not into chat).
3. Read it as `env.STRIPE_KEY`.
4. Add `STRIPE_KEY=` to `.env.example`, and the local value to `.dev.vars` (git-ignored).
