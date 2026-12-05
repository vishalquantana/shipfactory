# Templates

Copy what you need into a project. Nothing here runs in ShipFactory itself.

| File | Copy to |
|---|---|
| `.github/pull_request_template.md` | `.github/pull_request_template.md` |
| `.gitlab/merge_request_templates/Default.md` | `.gitlab/merge_request_templates/Default.md` |
| `ci/github-actions.yml` | `.github/workflows/ci.yml` (lint, typecheck, test, build + gitleaks) |
| `ci/gitlab-ci.yml` | `.gitlab-ci.yml` (same stages) |
| `CODEOWNERS.example` | `.github/CODEOWNERS` or `.gitlab/CODEOWNERS` |

They match the `dev-standards` skill. `/shipfactory:mr-ready` fills in the MR/PR template for you.
