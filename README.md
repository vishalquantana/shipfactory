# ShipFactory

A collection of production-tested feature specs, ready to hand to AI or developers for quick implementation.

## What is this?

ShipFactory is an open-source library of `.md` feature specifications. Each file describes a common product feature in enough detail — user flows, components, APIs, database schemas, integrations, and a porting checklist — that you can hand it to an AI coding assistant or a developer and get a working implementation fast.

These specs are extracted from real, shipped products. No theory — just battle-tested patterns.

## Who is this for?

- **Teams porting features across products** — grab a spec, hand it to your AI assistant, ship it
- **Solo founders & developers** — skip the design phase for common features and go straight to building
- **Anyone using AI-assisted development** — these specs are structured to work well as AI prompts

## How to use

1. Browse the [`/features`](./features) directory
2. Pick a feature spec
3. Feed it to your AI coding assistant (Claude, Cursor, Copilot, etc.) or use it as a reference for manual implementation
4. Adapt to your stack and ship

Each spec includes a **Porting Checklist** at the bottom — a step-by-step list of everything you need to implement.

## Skills (Claude Code plugin)

Drop-in skills, commands and an agent for AI coding agents. ShipFactory is a **Claude Code plugin marketplace**, so you can install everything at once:

```bash
claude plugin marketplace add vishalquantana/shipfactory
claude plugin install shipfactory@shipfactory
```

Or inside a session: `/plugin marketplace add vishalquantana/shipfactory`, then `/plugin install shipfactory@shipfactory`. On Claude Code 2.1.275 or later, one step also works: `/plugin install shipfactory --marketplace vishalquantana/shipfactory`.
- **Desktop app (Code tab) and VS Code / Cursor:** these share settings with the CLI. You can also use **+ → Add plugins** (desktop) or `/plugins` → **Marketplaces** (VS Code).
- **Updates:** turn on auto-update under `/plugin` → **Marketplaces** → shipfactory.
- **Other agents** (Codex, Cursor rules and others that read `SKILL.md`): copy a folder from [`skills/`](./skills) into your agent's skills directory.

| Skill | What it is |
|---|---|
| [Shipshape](./skills/shipshape) | One design skill for pages, product UI, dashboards, charts, decks and briefs: a short plan-build-look process, 22 core rules, surface-by-surface boldness, client-safe output rules, a catalogue of generated-design tells and a 20-point QA checklist. Distilled from a dozen leading design skills (credited) plus Quantana's own practice. |
| [Showpilot Playbook](./skills/showpilot-playbook) | Narrated, self-driving product demos: build recipe, voices per audience (free, local), the never-silent sound rule, arrow keys, speed control, highlights, client-safe branding, hosting and an embed protocol. Ships `tourkeys.js`, `audiogate.js` and `embed-shim.js`. The engine spec is [Guided Demo Autopilot](./features/guided-demo-autopilot.md). |
| [SVG Story](./skills/svg-story) | A 3-scene animated SVG "story" (no JS, 12 s loop, under 9 KB) for every card, idea or step, with a reference file and a screenshot self-check. |
| [Screen Comp](./skills/screen-comp) | Put UI screenshots onto devices in photos so they look real: design photo-legible screens, then composite with OpenCV (fingers stay in front of the glass). |
| [OG Meta Image](./skills/og-meta-image) | Link previews that work: og/twitter tags, a 1200×630 image per key page, and noindex on 3 layers with the preview bots still allowed. |
| [Pexels Photos](./skills/pexels-photos) | Stock photos via the Pexels API, with your key kept in the Keychain and the photographer credited. |
| [Dev Standards](./skills/dev-standards) | v1 defaults for agency teams: branches, Conventional Commits, small MRs, the MR description, tests, security basics, accessibility and performance budgets, deploy rules, stack notes. |
| [Secrets](./skills/secrets) | Where secrets live (password manager, Keychain, CI secrets, Worker secrets), how to read them, least-privilege tokens and a leaked-key rotation runbook. |

| Command / agent | What it does |
|---|---|
| `/shipfactory:showpilot [name]` | Guided build of a narrated demo, step by step. |
| `/shipfactory:showpilot-check <url>` | QA of a live demo: a screenshot of every step, highlights, sound and keys, branding, noindex + preview bots, OG image, pronunciation, no pricing. Returns a PASS/FAIL table. |
| `/shipfactory:mr-ready [base]` | Runs lint, tests and the build, checks the diff against dev-standards, and drafts the MR/PR description. It never pushes without asking. |
| `/shipfactory:preview [folder]` | A live-reloading local preview of the site in your browser (no dependencies). |
| Agent `shipfactory:code-reviewer` | A read-only review of the current diff; findings are ranked, with file:line. |

[`templates/`](./templates) holds MR/PR templates, starter CI (GitHub Actions and GitLab, with a gitleaks secret scan) and a CODEOWNERS example.

## Feature Specs

Browse by category. Each link opens a self-contained spec with code, schema, and a porting checklist.

### Content, SEO & Growth

| Feature | What the file is |
|---------|------------------|
| [Automated Blog Content Engine](./features/automated-blog-content-engine.md) | A GEO-optimized, AI-driven content pipeline: discovers topics from live SERP data, generates an article + matching SVG illustration with an LLM, stores it as MDX with typed metadata, renders it with rich JSON-LD, then commits, indexes, and notifies — fully unattended |
| [Weekly Social Carousel Generator](./features/weekly-social-carousel-generator.md) | An agent-curated "this week in…" Instagram carousel: styled HTML rendered to PNG slides via Playwright, with a sourced-only (no hallucination) news brief, then auto-posted as one carousel |
| [SEO/GEO Component Kit](./features/seo-geo-component-kit.md) | Drop-in React components + JSON-LD generators that make content pages citable by AI Overviews/ChatGPT/Perplexity — TL;DR box, FAQ (+FAQPage), breadcrumbs (+BreadcrumbList), key takeaways, comparison table, related content, and Article/Speakable schema |
| [Google Indexing API Integration](./features/google-indexing-api.md) | Push freshly published URLs to Google for near-instant crawl via service-account JWT auth, plus Google/Bing sitemap pinging |
| [Dynamic Sitemap + ISR Revalidation](./features/dynamic-sitemap-isr-revalidation.md) | A DB-driven Next.js sitemap and a secret-protected `revalidatePath` endpoint so static pages refresh the moment content changes |
| [Next.js PageSpeed Optimization](./features/nextjs-pagespeed-optimization.md) | A recipe for a 99+ PageSpeed score — self-hosted fonts, AVIF/WebP images, CSS-only animations, and Nginx/Cloudflare caching, with measured Core Web Vitals targets |

### Auth, Onboarding & Billing

| Feature | What the file is |
|---------|------------------|
| [Passwordless OTP Email Auth](./features/otp-email-auth.md) | A two-step, passwordless 6-digit email OTP login flow with rate limiting and NextAuth session creation (email provider swappable) |
| [Waitlist Capture](./features/waitlist-capture.md) | An email/waitlist capture endpoint with honeypot + timing bot detection, IP rate limiting, dedupe, UTM tracking, and team notification |
| [Subscription Billing](./features/subscription-billing.md) | A recurring-billing lifecycle (trial → active → past_due → cancelled) with HMAC webhook verification and state-derived access gating — built on Cashfree, designed for provider swap (Stripe/Razorpay) |

### Data, Analytics & Automation

| Feature | What the file is |
|---------|------------------|
| [CSV Ingestion Pipeline](./features/csv-ingestion-pipeline.md) | Multi-source CSV onboarding — sniff the format from header signatures, map columns via a registry, coerce types, batch-insert with dedupe, and archive the raw file |
| [Pluggable Insights Engine](./features/insights-engine.md) | A framework that runs N modular analysis passes over your data and rolls them into an LLM executive summary — swap the domain passes, keep the engine |
| [AI Recommendation Engine](./features/ai-recommendation-engine.md) | Concurrent LLM analyzers produce scored, de-duplicated, actionable recommendations with an approve/reject/modify workflow and behavioral learning from user decisions |
| [Threshold Alert Monitoring](./features/threshold-alert-monitoring.md) | An aggregate → compare-to-configurable-threshold → severity-scored-alert pattern for real-time anomaly detection, with thresholds stored as JSONB |
| [Data Freshness Tracking](./features/data-freshness-tracking.md) | Per-source staleness status (fresh / stale / outdated by age thresholds) with a dashboard widget and an onboarding checklist — for any upload/sync/scraper SaaS |
| [Playwright Vendor-Portal Automation](./features/playwright-portal-automation.md) | A template for integrating a vendor that has a web portal but no API — OTP login, persisted browser session (`storageState`), report generation, table scraping, and concurrent-session management |

### Feedback & Support

| Feature | What the file is |
|---------|------------------|
| [Right-Click Bug Reporter](./features/rightclickbugreport.md) | In-app feedback & screenshot bug reporter with auto-capture, S3 upload, email notifications, and Jira integration |
| [Right-Click Bug Reporter (Plane)](./features/rightclickbugreport-plane.md) | The same in-app feedback & screenshot reporter, wired to Plane project management instead of Jira |

### AI, Chat & Documents

| Feature | What the file is |
|---------|------------------|
| [AI Chatbot with RAG](./features/chatbotrag.md) | Intent-routed AI chatbot with pgvector RAG pipeline, proposed-changes review UI, 3-layer deduplication, voice/file input, and meeting prep |
| [Chatbot Test & Self-Improvement Harness](./features/chatbot-test-harness.md) | A closed-loop harness for LLM chatbots — an LLM plays the user to simulate hundreds of full conversations, scores every transcript, visualizes each chat as a live tree, then runs a simulate → score → analyze → fix → re-test loop until the bot passes a stability bar |
| [Self-Learning FAQ Chatbot (Human-in-the-Loop)](./features/self-learning-faq-chatbot.md) | An intent-routed support bot that answers from a growing FAQ + live SQL context (no vector DB), and when its confidence is low, escalates the question into a staff chat channel — then a background job harvests the human's reply, delivers it to the original user, and promotes it into a permanent FAQ so the same question is never asked twice. The staff channel *is* the training interface |
| [Voice Conversational Intake](./features/voice-conversational-intake-prd.md) | Voice-powered form intake using ElevenLabs Conversational AI — full WebSocket protocol, agent setup, state machine, and client/server implementation |
| [Guided Demo Autopilot](./features/guided-demo-autopilot.md) | A "press Play" product tour that drives the real app end to end: scripted steps with spotlight highlights, an ElevenLabs voice-over that pauses at the right moments, captions, and pause/skip controls, plus the exact prompts to drop it into a new product |
| [Meeting Transcript Intelligence & RAG](./features/meeting-transcripts-rag.md) | End-to-end meeting-transcript pipeline — ingest from recorder bot / Google Meet / paste / file / API, LLM extraction into actions, notes, contacts & deal signals (auto-apply vs review), pgvector RAG over the whole collection, and a cited "Ask anything" agentic chat |
| [E-Signature Documents (Self-Hosted DocuSign)](./features/esignature-docusign.md) | DocuSign-style e-signature module — PDF field builder, ordered token-based signers, type/draw/upload signatures, server flatten + Certificate of Completion, tamper-evident hash-chained audit trail, plus client-side PDF compress & merge |
| [AI Email Intake Agent](./features/email-intake-agent.md) | An agent that works a shared mailbox — n8n forwards each email to one secret-authenticated webhook, a strict sender gate admits only registered users, an ack goes out in seconds, then a serialized pipeline matches the email to a record, extracts the attachments, captures facts stated in prose (verbatim-quote gated), runs a deterministic gap analysis and replies in the same thread. Code picks the reply, the LLM only words it (OpenRouter-routed, tiered, nullable), and every hop is idempotent |
| [Document Extraction Pipeline](./features/document-extraction-pipeline.md) | PDF/image → structured JSON per document section: content-hash dedupe, a layered OCR/result cache invalidated by prompt version, page classification into typed page ranges, parallel per-section extraction streamed key-by-key over NDJSON, JSON repair + domain validators, and an honest status (`completed` / `partial` / `failed` / `insufficient`) |

### Engineering & Agent Orchestration

| Feature | What the file is |
|---------|------------------|
| [Parallel Multi-Agent Dev System (cmux)](./features/orchestrator-cmux-multiagent.md) | An orchestrator supervising a fleet of coding agents (Claude/Codex/Gemini) across parallel cmux panes — each in an isolated git worktree on a `feat/*` branch, integrated by a single-writer merge-train (theirs-wins + post-merge integrity gate + one version stamp) and shipped by hands-off autodeploy. Merge conflicts are designed out, not resolved. Includes every script, the git hooks, the orchestrator runbook, and hard-won best practices |

## Spec Structure

Every feature spec follows a consistent format:

- **Overview** — what the feature does
- **User Flow** — step-by-step interaction diagram
- **Frontend Components** — component breakdown with props, triggers, and behavior
- **Frontend Dependencies** — packages and versions
- **Backend API** — endpoints, auth, request/response formats
- **Database Schema** — table definitions with constraints
- **Integrations** — third-party services (S3, email, issue trackers, etc.)
- **Data Collected** — what's captured automatically vs. manually
- **Porting Checklist** — actionable implementation steps

## Contributing

Have a feature you've shipped, or a skill that works? PRs are welcome. See [CONTRIBUTING.md](./CONTRIBUTING.md).

1. Add your spec to `/features` as a `.md` file
2. Follow the structure above (adapt sections as needed — not every feature needs all of them)
3. Include a porting checklist at the end
4. Update the feature table in this README

## About Us

We are [Quantana](https://quantana.com.au), an AI-first design and development agency working with Fortune 500s to build bespoke AI solutions and provide the audit and training needed to ensure success. [Click here to learn more](https://quantana.com.au).

## License

MIT
