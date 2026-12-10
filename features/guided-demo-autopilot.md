# Guided Demo Autopilot (narrated, self-driving product tour)

## Feature Specification for Porting

This document describes an **autopilot product tour**: press Play and the real application drives itself. A visible cursor glides along a curved path to each control, a spotlight dims everything else, a voice narrates each beat while subtitles reveal word by word, real clicks happen, and pages change. The tour pauses the instant the viewer touches anything, and resumes on the same page and step. It runs on a phone, a tablet or a laptop, offline, with pre-recorded studio-quality narration, and degrades gracefully to browser speech and then to subtitles only.

It is **not a video and not a mock**. Every click goes to the real app, so the demo can never drift from the product, and a viewer can take over at any moment ("let me try that").

> Reference build: a React 19 + Vite + Tailwind + `motion` PWA (a B2B reinsurance platform demo, Sep 2026). Two tours, 47 + 41 steps, 79 narrated lines, ~6,100 characters of audio (~7 min), about 4.5 min per tour at 1×. Narration is now rendered locally with Kokoro `af_heart` by default, at no cost per line (§7). Built and hardened in a few days with Claude Code. The code in §12 is lifted from that build and is unit- and e2e-tested there.

Everything needed to rebuild it is here: the UX, the architecture, every algorithm and timing constant, the tested core code, the narration pipeline, the test harness, the lessons from 13 rounds of fixes, how to tell it as a story (§4.5), how to tailor that story to each audience (§4.4), and the **prompts** (§14) that make an AI coding agent build it end to end.

---

## 1. Overview

| Capability | What the viewer experiences |
|---|---|
| **Self-driving tour** | An ordered script of steps; each step navigates, finds a real element, scrolls it into comfortable view, glides the cursor there, optionally clicks, and narrates one line |
| **Spotlight** | Everything except the target dims; a soft ring springs from target to target and follows it through layout shifts |
| **Cursor** | A large branded pointer with a breathing halo moves on a curved, spring-eased path; a press plus a double-ring ripple on click |
| **Narration** | Pre-rendered MP3 per line, voice chosen by region (Kokoro `af_heart` by default, Edge voices for India, Australia and the Gulf, §7.3) → browser speech synthesis → silent timer. Subtitles reveal word by word in sync |
| **Subtitle dock** | Frosted-glass bar, at most 2 lines (3 on a phone), bottom of the screen; jumps to the top only if it would cover the target |
| **Controls** | Play/pause, previous/next step, chapter overview, voice menu (voice, subtitles-only, replay line), speed 1× / 1.25×, seat (persona) switch, exit. Auto-hide after 2 s idle |
| **Interruptible** | Any real tap or keypress pauses. Resume returns to the same seat, page and step. Esc exits |
| **Chapters** | A full-screen grid of chapter cards with thumbnails. Jumping to a chapter resets the data and fast-forwards state, so any chapter plays cold |
| **Up next** | Between chapters, a 3 s countdown card ("Stay here" / "Go now") |
| **Multiple tours** | E.g. "the owner's view" and an "end-to-end lifecycle" that hops between personas, with a colour-wash seat title card at each switch |
| **Deep links** | `?play_demo=true` autostarts (no splash); `&tour=`, `&chapter=`, `&speed=`, `&voice=`, `&mute=1`. `?demo=1` shows the splash |
| **Autoplay-safe** | If the browser blocks sound, the tour keeps running on subtitles at the recorded pace and shows a pulsing **Tap for sound** pill. The first tap is consumed (no pause, no click-through) and replays the line with audio |
| **Offline** | As a PWA, everything including the audio is precached; Safari range requests are served from cache; app updates never reload mid-tour |
| **Testable** | The overlay exposes its state as `data-autopilot-*` attributes and a timing log; an e2e harness plays the whole tour on phone and desktop and fails on skipped steps, slow targets, or dead air over 1.2 s |

**States:** `idle → splash → running ⇄ paused → finished` (Esc from any → `idle`).

---

## 2. User Flow

### 2.1 Starting

```
User menu "Play guided demo"          ?demo=1                    ?play_demo=true[&tour=&chapter=&speed=&voice=&mute=1]
  (a click = user gesture)              │                            │  (no gesture: audio may be blocked)
        │                               ▼                            │
        │                     ┌──────────────────────┐               │
        │                     │ Splash                │               │
        │                     │  Tour tabs            │               │
        │                     │  Voice picker         │               │
        │                     │  [ ▶ Play ]  (gesture) │               │
        │                     └──────────┬───────────┘               │
        ▼                                ▼                            ▼
  unlockMedia() synchronously in the click ─┐          strip params from the URL (reload won't restart)
                                            ▼                            │
                   reset demo data → primary persona → navigate('/') ◄──┘
                                            │
                                            ▼
                                       runFrom(0)
```

### 2.2 One step (the heartbeat)

```
playStep(i)
 ├─ preload audio for step i+1
 ├─ skip if a step it `requires` was skipped
 ├─ seat change?  → seat title card (380 ms) → setPersona → navigate → hold (1220 ms) → card out
 ├─ route?        → navigate, wait 480 ms
 ├─ page?         → wait until pathname matches, ≥320 ms since navigation, and the outgoing page has unmounted
 ├─ target?       → waitForTarget (MutationObserver + 120 ms poll, timeout 2.5 s)
 │                   not found → fallbackRoute | fallback() | mark skipped & return
 ├─ ▶ START NARRATION NOW (line plays *under* the movement: no dead air)
 ├─ spotlight → target;  scroll into the comfort zone (clear of top bar + dock), wait until still
 ├─ action ≠ none/wait → cursor glides along a curve (0.6–0.9 s)
 ├─ action = click → wait clickDelay (650 ms) → re-aim if the page moved → press + ripple + real click
 │                    → if something opened on top of the target, drop the spotlight
 ├─ await narration end
 └─ dwell (600 ms default) with a draining progress line
```

### 2.3 Interrupting

```
Real pointerdown / key (isTrusted)  →  pause: abort the run, stop audio, show the full line, remember the page
Space / k                           →  toggle pause/resume
← / →                               →  previous / next step (→ still performs this step's click so later steps find their state)
Esc                                 →  exit: stop, clear the overlay, hand the app back in the primary seat
Resume                              →  restore the seat this step needs → return to the remembered page → runFrom(index)
Chapter card                        →  reset data → prepare(actions) fast-forward → navigate → run from the chapter's first step
```

---

## 3. Architecture

```
src/demo/
  types.ts          # DemoStep, DemoChapter, DemoTour, FindText, DemoAction   (§12.1)
  runner.ts         # pure: target resolution, waits, timing math, voice pick (§12.2), unit-tested
  narrator.ts       # narrator choice (persisted) + audio path per step           (§12.3)
  start.ts          # startGuidedDemo(): window event, called inside a click       (§12.4)
  script.ts         # Tour A steps + NARRATION export + CHAPTER_META               (pure data)
  lifecycle.ts      # Tour B steps (multi-persona) + its NARRATION + CHAPTER_META
  chapters.ts       # TOURS registry, chapter prepare() fast-forwards, seatAt()
  Autopilot.tsx     # the controller: state machine, playStep, narrate, cursor, scroll, input handling,
                    #   portal with all overlay UI, SubtitleDock + dockEdge()       (§5, §12.5–12.8)
  panels.tsx        # ChapterOverview, UpNextCard, ProgressRail, NarratorMenu, SeatMenu, TourTabs
  overlay/
    tokens.ts       # colours, z-index (2147483000), Rect type
    Spotlight.tsx   # one div + a giant box-shadow (§12.6)
    Cursor.tsx      # pointer SVG + halo + ripple
    Splash.tsx      # tour tabs, voice picker, Play
    SeatCard.tsx    # full-screen colour-wash "Now in <persona>'s seat"
    EndCard.tsx     # finale lines + Replay / Close
  runner.test.ts, dock.test.ts
scripts/
  gen-narration-kokoro.mjs  # default: local Kokoro → public/audio/demo/heart/<stepId>.mp3 + manifest.json (§7, §12.9a)
  gen-narration.mjs     # optional: ElevenLabs voices, same output shape (§7, §12.9)
  autopilot-e2e.mjs     # Playwright: full tours, chapter jumps, autoplay policy, audio (§9.3)
  capture-thumbs.mjs    # chapter thumbnails from a muted 2× run → public/demo/thumbs/<chapter>.webp
public/
  audio/demo/<voice>/<id>.mp3, manifest.json
  demo/thumbs/<chapter>.webp
  sw-range.js           # (PWA) answers Range requests for precached mp3 with 206 (§12.11)
```

Mounted once inside the app shell (inside the router and the store provider): `<Autopilot />`. Started from anywhere with `startGuidedDemo()`.

**Data flow.** The script is *data*. The controller reads it, drives the router and the store (`navigate`, `actions.reset`, `actions.setPersona`, and the chapter `prepare` actions), and clicks real DOM elements. The overlay is a portal at the top of the z-order, marked `data-autopilot-ui`, so target lookups and the e2e harness can tell it apart from the app.

**Why a long-running async loop and refs.** The tour is one `async for` loop over steps, cancelled with an `AbortController`. React state is stale inside a long loop, so every value the loop needs (seat, muted, narrator, speed, reduced motion, pathname, dock height, "blocked") lives in a `live` ref, refreshed in a `useLayoutEffect` on every render. Steps read `tourRef.current` so a tour switch applies immediately. Every `sleep()` takes the abort signal, so pause and exit are instant.

---

## 4. The Step Script

### 4.1 Step fields (see §12.1 for the type)

| Field | Purpose |
|---|---|
| `id` | Stable id. Also the audio filename and the thumbnail key. **Never reuse or rename casually** (it orphans audio) |
| `chapter` | Chapter title; changes trigger "Up next" |
| `seat?` | Persona to play this step in (title card → setPersona → navigate). Later steps inherit it |
| `route?` | Navigate here first (if not already there) |
| `page?` | Path prefix the target belongs to: don't look for it until this page has settled |
| `target?` | CSS selector(s), tried in order. Prefer `[data-demo="…"]` |
| `findText?` | Fallback: `{ role: 'button'|'link'|'tab'|'heading'|'any', text: string|RegExp }` on accessible text |
| `closest?` | Widen the found element to an ancestor (spotlight the whole card, not its heading) |
| `action` | `click` · `hover` (cursor rests, no click) · `scroll` (spotlight, no cursor) · `wait` · `none` (line only) |
| `subtitle` | The spoken line (also the subtitle) |
| `dwellMs?` | Hold after the line (default 600). Use ~1000 after a visible state change and ~3500 on the finale |
| `clickDelayMs?` | Cursor lands → click (default 650). 900 when the viewer should read the button first |
| `timeoutMs?` | Wait for the target (default 2500). 700 for nav links that may be hidden on a phone; 9000 for long in-app animations |
| `deliberate?` | Reason this step waits on purpose (e.g. "extraction animation ~3.9 s"); excluded from the gap metric. The screen **must show progress** meanwhile |
| `requires?` | Skip if the named step was skipped (follow-ups to an optional control) |
| `fallbackRoute?` | Target not found (nav hidden in a phone's "More" menu) → just navigate there |
| `fallback?` | Target not found → run this (e.g. dispatch an app event that opens the panel) |
| `before?` | Run first (e.g. dispatch Escape to close leftover sheets before the finale) |
| `audioSrc?` | Override the audio path |

### 4.2 Example (generic)

```ts
const nav = (href: string) => [
  `[data-demo="nav-${href.split('/')[1] || 'home'}"]`,
  `nav[aria-label="Primary"] a[href="${href}"]`,
  `aside a[href="${href}"]`,
  `nav a[href="${href}"]`,
]

const STEPS: DemoStep[] = [
  { id: 'intro', chapter: 'Dashboard', route: '/', action: 'none',
    subtitle: 'This is Acme. One deal, from a messy upload to cash reconciled.' },
  { id: 'kpis', page: '/', chapter: 'Dashboard', target: '[data-demo="kpis"]', closest: 'section',
    action: 'scroll', subtitle: 'Targets against actuals, every morning.' },
  { id: 'nav-pipeline', chapter: 'Pipeline', target: nav('/pipeline'), timeoutMs: 700,
    fallbackRoute: '/pipeline', action: 'click', subtitle: 'Your pipeline, in your words.' },
  { id: 'open-deal', page: '/pipeline', chapter: 'Pipeline', target: '[data-demo="deal-northwind"]',
    findText: { role: 'button', text: /Northwind/ }, action: 'click',
    subtitle: 'Every conversation is logged against the account.' },
  { id: 'advance', page: '/pipeline', chapter: 'Pipeline', findText: { role: 'button', text: /^Advance to/ },
    action: 'click', clickDelayMs: 900, dwellMs: 1000,
    subtitle: 'One tap moves it forward, and the whole team sees it happen.' },
  { id: 'upload', page: '/intake', chapter: 'Intake', findText: { role: 'button', text: /^Use sample/ },
    action: 'click', clickDelayMs: 500, dwellMs: 1000, subtitle: 'The customer sends its pack, in whatever format.' },
  { id: 'extraction', page: '/intake', chapter: 'Intake', target: '[data-demo="extracted-fields"]', closest: 'section',
    deliberate: 'waits for the extraction animation (~3.9 s after Use sample)', timeoutMs: 9000,
    action: 'scroll', dwellMs: 1000, subtitle: 'Sixteen fields in seconds, and it’s honest about the two it isn’t sure of.' },
  { id: 'finale', chapter: 'Finale', before: closeOverlays, route: '/', action: 'none', dwellMs: 3500,
    subtitle: 'Owned by you. Live in January.' },
]

export const DEMO_SCRIPT = STEPS
/** Single source of truth for the audio generator (Node imports this .ts file directly). */
export const NARRATION = STEPS.map(({ id, subtitle }) => ({ id, subtitle }))
export const CHAPTER_META = [
  { id: 'dashboard', title: 'Dashboard', thumbStep: 'kpis' },
  { id: 'pipeline', title: 'Pipeline', thumbStep: 'advance' },
  { id: 'intake', title: 'Intake', thumbStep: 'extraction' },
  { id: 'finale', title: 'Finale', thumbStep: 'finale' },
]
```

Keep script files **free of runtime imports** (type-only imports), so `node scripts/gen-narration.mjs` can `import()` them directly (Node ≥ 22.6 strips TypeScript types natively; Node 23.6+ does it without a flag).

### 4.3 Writing the lines (the part that makes people love it)

- **One idea per step, two lines max** (~12–22 words). Spoken aloud, so plain words, short sentences, contractions.
- **Use the customer's own vocabulary and phrases.** Mine call transcripts for their exact words ("kit the submission", "suspects") and put them in the lines. Hearing their own words is what sells it.
- **Say the outcome, not the UI.** "One tap moves it into vetting, and the whole team sees it" beats "Click the Advance button".
- **Concrete numbers** that are visible on screen ("47% against a 55% target").
- **The action happens during the line.** The line starts before the cursor moves, so write lines that are true *while* the click happens.
- **Name the human guardrail** wherever AI acts: "Nothing goes out until you approve it."
- **Chapters of 3–6 steps**, 8–11 chapters per tour, ~4–5 min per tour at 1×. A finale of one or two lines, then the end card.
- **Spell numbers the way they should be spoken** if the TTS stumbles ("ninety percent", "1 January").
- **Write for the ear.** One idea per sentence. A comma is a short pause and a full stop is a reset, so "Pack read. Gap closed. Score up." sounds more human than one long clause. Use contractions, and vary sentence length so the voice doesn't settle into one rhythm. Fix the script before touching voice settings.
- **Say who does the work.** Name the product for platform work and the AI for AI work: "Acme will post the entry", "Acme AI will read every file". Keep human approvals in the present tense ("A person approves it"), because that never changes. If the product hasn't launched, use "will" for what it does and the present tense only for today's problem, so the tour never claims something is live.

### 4.4 Tailoring the story to the audience

The engine is the same for every audience; the **story** is not. A CFO, an operations lead, a CTO and the person who will use the screen every day all watch the same clicks and care about different things. Write one script per audience (they're cheap: the steps and targets are shared, only the lines, the order and the emphasis change). Four artefacts, in order; §14 Prompts 2A–2D produce each one.

**1. Audience brief** (one page, before any line is written)

| Field | What to capture | Example (CFO of a mid-size distributor) |
|---|---|---|
| Who | Role, seniority, technical depth, how they'll watch (live with a presenter, or alone on a phone link) | CFO, non-technical, watching a link the CEO forwarded |
| Job to be done | What they're accountable for, the number on their scorecard | Cash conversion, audit-clean books, headcount flat |
| Pain today | The status quo in their words, and what it costs (time, money, risk, embarrassment) | "Month-end takes nine days and I still don't trust the AR number" |
| Trigger | Why now: the event that makes this urgent | New auditor; a missed covenant last quarter |
| Their words | Verbatim phrases from calls, emails, notes (with the source) | "single source of truth", "I don't want another tool to babysit" |
| Objections | What they'll be thinking while watching | Cost; "will my team actually use it"; AI making changes to the books |
| What "yes" looks like | The decision or next step this demo should earn | Approves a 6-week pilot |
| Time budget | Minutes they'll realistically give it | 3 minutes alone; 6 with a presenter |
| Avoid | Topics, features or words that lose this person | Integration details; anything that sounds like more work for finance |

Facts come from sources (transcripts, emails, CRM notes, the customer's site). If something is a guess, mark it `ASSUMPTION` so a human checks it before the audio is generated.

**2. Protagonist and case**

Tell the story of **one** concrete case, not a feature list: one named customer, deal, claim or order, with realistic numbers that are actually on screen. The viewer should be able to retell it ("it took the Northwind order from a messy PDF to cash in the bank"). Use the app's seed data; if the seed lacks a case that fits this audience, add one (deterministic, §8) rather than narrating around it.

**3. Story spine** (maps beats to chapters before any line is written)

| Beat | Purpose | Typical length |
|---|---|---|
| **Hook** | Open on *their* problem or the outcome they want, in their words, not on the logo or the dashboard | 1–2 steps |
| **Stakes** | What the status quo costs this person; one number if you have it | 1 step |
| **The turn** | The first moment the product does something they couldn't before: the first "aha" | 1 chapter |
| **Rising proof** | 2–3 escalating wins, each tied to a field in the brief (a KPI, a pain, an objection) | 3–6 chapters |
| **Guardrail** | Answer the biggest objection on screen: who approves, what's audited, what can't go wrong | 1 chapter or woven in |
| **Resolution** | The after-state for the protagonist case, measured, with a callback to the hook | 1 chapter |
| **Close** | One line that sets up what "yes" looks like (the pilot, the next meeting); no hard sell | 1–2 steps |

Order the chapters by **this person's priorities**, not by the app's navigation. Cut every chapter that doesn't serve a row in the brief: a shorter tour that lands beats a complete one that drifts.

**4. Audience lens** (same screen, different line)

| Screen | Operations lead | CFO | CTO / IT | Daily user |
|---|---|---|---|---|
| AI extraction | "Sixteen fields filled in seconds; your team only checks the two it flags." | "Fewer hours per order, and every number links back to the page it came from." | "Each field carries its source and a confidence score; low confidence routes to a person." | "Drop the PDF in. It fills the form; you fix what's highlighted." |
| Approval | "Nothing goes out until you approve it." | "Every approval is logged against a named person: audit-ready by default." | "Role-based approvals, an immutable audit trail, exportable." | "One tap to approve, and it's off your list." |
| Dashboard | "See what's stuck before it's late." | "Cash position today, not at month-end." | "One source of truth; no syncing spreadsheets." | "Your queue, sorted by what's due." |

**Storytelling rules that make it compelling**
- **The viewer is the hero, the product is the guide.** Lines talk about what *they* can now do ("you see it before it's late"), not what the product "leverages".
- **Specific beats general.** "$41,200 short, and it shows you the three endorsements why" beats "powerful reconciliation".
- **Show, then say.** The line names the payoff while the click reveals it; never describe what they can already see.
- **Open a loop, close it later.** Raise a question in the hook ("Where did that $41,200 go?") and pay it off in the resolution.
- **Rule of three, rising.** Group wins in threes, each bigger than the last; save the strongest for just before the resolution.
- **Callback ending.** The last line echoes the first, now resolved ("Nine days became one morning").
- **Read it aloud.** About 150 spoken words a minute: a 22-word line is ~9 s. If you stumble reading it, the voice will too.
- **No invented facts.** Every number, name and quote must exist in the app or the sources; flag anything else.

**Variants in code:** keep shared step builders (targets, actions, timing) in one module and one script file per audience that supplies the lines, the order and the chapter titles. Prefix step ids with the audience (`cfo-hook`, `ops-hook`) so each variant gets its own audio files, export each as a separate tour, and pick it with `&tour=cfo` (§5.10, §7). Regenerate narration only for the variant that changed.

### 4.5 Telling it as a story (so anyone understands it from the first second)

A tour fails when it's a list of features. It works when a stranger who knows nothing can answer three questions within 30 seconds of pressing Play: **what is this, why should I care, and who am I following?** Assume no presenter is there to fill the gaps, because a forwarded link has none.

**The structure**

| # | Beat | What it does | Shown on | Example line |
|---|---|---|---|---|
| 1 | **Welcome** | Says what the product is, in one sentence | Full-screen slide | "Welcome to Acme. One end-to-end platform for freight claims." |
| 2 | **Problem** | The pain today, in the audience's terms, with one number | Full-screen slide | "Today, carriers wait six weeks to learn what a claim will cost." |
| 3 | **The big picture** | The solution, on its single most impressive screen | The app's overview screen | "Acme will show every claim, from first report to final payment, in one place." |
| 4 | **The cast** | Announces how the story will be told and who is in it | Full-screen slide, naming each party as the voice does | "Now let's follow one claim through the eyes of everyone who touches it." |
| 5 | **The journey** | One concrete case, moving from party to party in order | The real app, seat by seat | "It starts where the business starts: a shipper with a damaged load." |
| 6 | **The turn** | The first thing nobody could do before | One chapter | "Acme AI will read every file, and say what's missing." |
| 7 | **Rising proof** | Two or three wins, each bigger than the last | Later chapters | A specific number the viewer can see on screen |
| 8 | **Guardrail** | Answers the biggest fear on screen: who approves, what's audited | Woven in, or one chapter | "Nothing moves until a person approves it." |
| 9 | **Payoff** | Returns to the overview, now earned, and echoes the problem | The overview screen again | "Every party's work adds up to one picture." |
| 10 | **Close** | One line, then the end card with a single next step | End card | Tagline plus one call to action |

**Show the big picture before the people.** Open on the welcome and the problem, then let the overview screen do the impressing, and only then introduce the cast. The whole-system view is what makes a viewer want to see how it works. Starting straight in one persona's screen feels like being dropped into someone else's job.

**Never let a slide stay silent.** A seat change is a scene change, and a scene change without a narrator is where viewers get lost. Speak over every title card and hold the card until the line ends. Each transition line says who we're meeting and why the story has moved to them: "The program is bound. Back to the reinsurer, to see what it now holds."

**Make the title cards readable by a stranger.** Show the organisation and its full role ("Managing general agent"), never internal shorthand like "Now in Maya's seat". Keep a small row of all the parties on every card with the current one highlighted, so the viewer always knows where they are in the journey.

**Keep the end card out of the way.** It should appear only on the very last step. If a chapter called Finale has a spoken line before the sign-off, that line must play on its own screen, not behind the end card.

**Rules that keep it clear**
- **One protagonist case, start to finish.** The viewer should be able to retell it in a sentence. Don't swap examples midway.
- **Chronological beats clever.** Follow the order things happen in real life, so each scene gives a reason for the next.
- **Introduce before you use.** Name a company, role or term the first time, in plain words, before relying on it.
- **Write to the viewer, not your first customer.** Lines written for one buyer ("you told us") become baffling when that person forwards the link. Remove "you", "tonight" and insider phrases from any tour that travels.
- **Check each line against who's watching.** Read it as each audience. A line that delights the buyer ("nobody else sees your margin") can alarm the partner hearing it.
- **Say it's sample data.** Say so early, and keep a small label on screen for the whole tour. Without it, a demo metric sounds like a real result.
- **Avoid claims you can't defend.** "First of its kind" invites a counter-example, and "no latency" is rarely true. "One end-to-end platform" says the same thing safely.

**The cold-open test.** Show the first 30 seconds to someone outside the project, with no introduction. Ask what the product is, what problem it solves and who the story follows. If they can't answer all three, fix the opening before polishing anything else.

---

## 5. Engine Algorithms

### 5.1 Target resolution (§12.2)
- Selectors in order; the first **visible** match wins (rendered, has client rects, not `visibility:hidden`/`display:none`), so the hidden phone tab bar on a desktop is ignored.
- Never match inside the overlay (`[data-autopilot-ui]`).
- Text fallback by role (button/link/tab/heading), or `any` = the innermost element whose own text matches (TreeWalker over text nodes).
- `closest` widens the element after it is found.
- **Wait** with a `MutationObserver` *and* a 120 ms poll (layout and visibility changes don't always mutate the DOM). On timeout: `console.warn` and skip.

### 5.2 Page settling (the #1 source of flaky tours)
Route transitions with exit animations keep the **outgoing page mounted** for a moment, still rendering the *new* route's content. Clicking into it opens a sheet that is then destroyed when the page remounts. So, for a step with `page`:
1. Wait (≤2.5 s) until `pathname` matches `page`.
2. Wait until ≥320 ms since the last route change.
3. Wait (≤2.5 s) until the element that was `main > :first-child` at navigation time is gone or replaced. After 400 ms, nudge the shell to re-render with a same-URL `navigate(..., { replace: true, state: { flush: Date.now() } })`; some devices don't flush the finished exit otherwise.
4. If any of that took more than 60 ms, settle another 200 ms.

Also make exiting pages ignore taps (`pointer-events: none` while `!isPresent`).

### 5.3 Narration (fallback chain, §12.5)
```
muted or blocked?            → timer
audio file for this voice?   → <audio>.play()
                                 ├─ ended          → done
                                 ├─ error          → speech
                                 └─ NotAllowedError → BLOCKED: set needsGesture, timer at the *recorded* duration (manifest)
otherwise                    → speechSynthesis (best voice, §12.2 pickVoice)
                                 ├─ onend → done; onerror 'not-allowed' → BLOCKED
                                 └─ no onstart within 1.2 s → cancel → timer
timer                        → words × 380 ms / speed  (or the manifest duration when blocked)
safety guard                 → always resolve after fallback × 2.5 + 4 s
```
- **Word reveal:** interval = `max(60, totalMs × 0.82 / words)` (finish slightly before the voice). For audio, start on `loadedmetadata` using `duration / playbackRate`. For speech, also bump on `onboundary` word events. Reduced motion shows the whole line at once.
- **Speed** sets `audio.playbackRate`, `utterance.rate`, and divides every wait.
- **Preload** the next step's MP3 with `fetch()` while the current one plays.
- **The narrator is read per line**, so changing voice mid-tour applies from the next line; "Subtitles only" stops the current line immediately.
- **Audio unlock:** inside the user's click, synchronously, `play()` the first file **muted**, then pause, unmute and rewind; also `speak()` a zero-volume space. Without this, iOS/Safari refuse every later `play()`.

### 5.4 Cursor (§12.7)
- Landing point: small targets → centre; big targets (>280×120) → 62% across and ≤110 px down (look at the content, not the corner). Clamp inside the viewport (top ≥72 px for the sticky bar). If the point falls on the subtitle dock, slide it above or below the dock within the target.
- Path: a **quadratic Bézier** whose control point is pushed perpendicular to the straight line by `min(140, dist × 0.22)`, always bowing the same way (feels hand-moved). Animate t 0→1 with a spring (bounce 0.16), duration `clamp(0.45 + dist/1800, 0.6, 0.9) s / speed`. Reduced motion: jump.
- At rest: the halo breathes (scale 1→1.16, 2.2 s loop).
- Click: `pointerdown` → 110 ms → `pointerup` + `el.click()`, with a press state, a double-ring ripple and a spotlight flash. Before clicking, re-resolve if the element detached and re-glide if it moved >6 px.
- After the click, wait ~500 ms; if `elementFromPoint` at the target's centre is no longer the target (a sheet or viewer opened on top), **drop the spotlight** rather than ring something underneath.
- When controls are hidden, hide the real mouse pointer (`@media (pointer: fine) { html, html * { cursor: none !important } }`).

### 5.5 Spotlight (§12.6)
One absolutely positioned div animated to the target rect (padding 7 px; 10 px for big targets; radius = the target's radius + padding, ≤30) with
`box-shadow: 0 0 0 2px paper, 0 0 0 7px accent/26%, 0 0 0 200vmax ink/44%`. The 200vmax shadow dims the whole screen except the hole. Spring: stiffness 170, damping 26, mass 0.9. A `requestAnimationFrame` loop re-measures the tracked element every frame (only setting state on >0.5 px change), so the ring follows sheets sliding in, accordions and scroll.

### 5.6 Scroll comfort
Comfort zone = from 76 px (below the sticky top bar) to `innerHeight − max(130 px desktop | 150 px phone, dockHeight + 24)`. If the target is outside it or horizontally clipped, `scrollIntoView({ block: tall ? 'start' : 'center', inline: 'center', behavior: smooth })` with a temporary `scroll-margin-top`, then wait until the rect is still for 4 frames (≤1.4 s).

### 5.7 Subtitle dock placement (§12.8)
The dock sits at the bottom; it moves to the top only if it would cover the spotlit target **and** the top zone is completely clear of it. A target taller than the gap keeps the dock at the bottom (its heading is at its top). Both zones are padded by `SETTLE_PAD = 56` px, and after a big target jump (>24 px) the dock keeps using the previous rect for 750 ms, so it never flips under a spotlight ring that is still springing into place. The dock reports its height (ResizeObserver) to the scroll and cursor logic.

### 5.8 Pause, resume, jump, replay
- **Pause:** abort the run controller, cancel narration, remember `pathname`, reveal the full line.
- **Resume:** restore the seat `seatAt(steps, index)`, navigate back to the remembered page (wait 450–550 ms), then `runFrom(index)` (the step replays its line; a click already done is not repeated, because `actionDone` remembers it).
- **Next:** if the current step is a click not yet done, click it now, then run from i+1 after 250 ms.
- **Replay line:** abort and `runFrom(index)` (no repeated click).
- **Real input only:** listeners on `window` in the capture phase ignore `!e.isTrusted` (the tour's own clicks) and events inside `[data-autopilot-controls]`.

### 5.9 Chapters and cold jumps
`chapter.prepare(actions)` fast-forwards from a **clean reset** using the app's real store actions (not DOM clicks), e.g. "advance this deal, finish intake, build the placement", and may return the route to open. Example: the "Ledger" chapter prepares everything *before* the approval, because the approval is what the chapter shows. Every chapter must play correctly when jumped to cold; the e2e harness checks each one.

### 5.10 Multi-persona tours
`seatAt(steps, i)` = the nearest earlier `seat`. On a change: show the seat card (colour wash in the persona's brand colour, with the organisation, its full role and a row of all parties, §4.5), wait 380 ms, `setPersona`, navigate to `step.route ?? persona.home`, speak the step's optional `seatLine` over the card and hold until it ends (or hold 1220 ms if there's no line), hide. Persona **before** navigation: a persona's guard won't render another persona's routes. Exiting the tour always returns the app to the primary persona.

### 5.11 Up next
Between chapters (when `tour.upNext`): a card with the next chapter's thumbnail and a 3 s draining countdown; "Go now" resolves early and "Stay here" pauses. The multi-persona tour uses seat cards instead.

---

## 6. Controls and Overlay UI

| Element | Detail |
|---|---|
| **Dock** | Frosted ink glass, max ~720 px wide, 2 lines (3 on a phone), word-by-word reveal (future words at 25% opacity), chapter name + `n / total`, a draining dwell line |
| **Progress rail** | A 2 px bar on the dock edge; chapter ticks; hover or drag shows a thumbnail tooltip; click jumps to that chapter |
| **Buttons** | ◀ ▶ ⏯, chapter grid, voice (Heart / any other recorded voice / Browser voice / Subtitles only / Replay line), seat chip (pauses and switches persona), 1× / 1.25×, ✕ |
| **Tap for sound pill** | Shown when autoplay is blocked; pulses |
| **Chapter overview** | Full-screen grid: thumbnail, title, step count and approximate duration (`estimateDurationMs`), seat badge; tour tabs; keyboard-navigable; owns the keyboard while open |
| **Splash** | Tour tabs + blurb, voice picker, a big Play button |
| **End card** | Two finale lines, Replay, Close |
| **Auto-hide** | Controls hide after 2 s without pointer movement; always shown while paused or while a menu is open |
| **Accessibility** | `prefers-reduced-motion` → no glide, instant spotlight, full lines; Esc always exits; the dock is `aria-live="polite"` |
| **z-index** | Overlay at 2147483000 (above every sheet, popover and toast) |

---

## 7. Narration Pipeline (Kokoro by default, ElevenLabs optional)

**Default voice: Kokoro `af_heart`.** Kokoro-82M is an open-weight model (Apache 2.0) that runs on your own machine. It needs no API key and has no per-character cost, so a script change is re-recorded in seconds. On an Apple Silicon Mac it takes about 3–4 seconds per line through `mlx-audio` (§12.9a). Use the recorded voice as the app's default narrator, under a friendly label such as "Heart".

Use ElevenLabs (§12.9) when you want a specific paid voice. The generators write the same files, so the app doesn't care which one made them.

**Kokoro pronunciation (check this before shipping):**
- **Scan for unknown words.** Run the script through Kokoro's phonemiser (misaki) and list anything it can't resolve. Brand and place names are the usual problem, and an unknown word can be mispronounced or dropped with no error.
- **Fix them in a `SPOKEN` map, not in the script.** The subtitle keeps the real spelling and only the text sent to the model changes: `Acmeline` → `Acme line`. For stress problems, use inline phonemes: `[August's](/ˈɔɡəsts/)`. Words that depend on tense need help too, such as past-tense "read" → "red".
- **Transcribe the audio back** with the audio check in §7.1. It catches dropped and misheard words, which you'd otherwise only find by listening to the whole tour.
- **Then listen once, start to finish.** Machines can't judge whether a word sounds right to a customer.
- **Include the hash of the spoken text,** not the subtitle, so changing a pronunciation re-records that line.

- **One source of truth:** `NARRATION` exports from the script files. The generator imports them directly.
- **Output:** `public/audio/demo/<voice>/<stepId>.mp3` + `manifest.json` `{ id: { hash, chars, durationMs, text } }`, kept in script order.
- **Incremental:** hash = sha256 of `{ text, voiceId, model, format, settings }`. Only changed lines are regenerated (`--force` and `--only=a,b` to override). Lines that no longer exist are dropped from the manifest.
- **Request stitching (ElevenLabs):** send `previous_text` / `next_text` (within a tour, not across tours) so intonation flows across separate files.
- **Duration** without decoding (CBR): 128 kbps → `bytes × 8 / 128` ms. For Kokoro, read it with `ffprobe`. The app fetches the manifest and uses these durations to pace subtitles when audio is blocked.
- **ElevenLabs settings that worked:** `eleven_multilingual_v2`, `mp3_44100_128`, `{ stability: 0.5, similarity_boost: 0.8, style: 0.25, use_speaker_boost: true }`. Two voices (one bright and warm, one relaxed) let the presenter choose.
- **Key handling (ElevenLabs):** read `ELEVENLABS_API_KEY` from a git-ignored env file; never print it. Retries 3× on 5xx/429.
- **Cost guide:** ~6,100 characters for 79 lines ≈ 7 min of audio per voice (~6.7 MB per voice at 128 kbps). Kokoro: no per-character cost, and ~2.5 MB for a 3.5-minute tour at 96 kbps mono.
- **Watch your plan limits (ElevenLabs).** A month's characters can run out mid-project, and a renewal payment can hold up the refill for hours. A local voice means a release never waits on billing.


### 7.1 Audio check: let the narrator hear itself

A rendered line can be wrong without any error: a place name read the American way, a brand split in two, or a word dropped. Don't wait for a person to notice in the meeting. After every render, **transcribe each clip locally, compare it with the subtitle, and fix the lines that don't come back right by changing only the spoken text.** The subtitle on screen never changes.

**The loop (run it until every line passes):**

1. **Render** the changed lines (§12.9a).
2. **Transcribe** each MP3 locally with Whisper (`mlx-whisper` on Apple Silicon, `faster-whisper` elsewhere). Keep it offline and free, like the voice. Pass `language="en"` (or the tour's language) so Whisper doesn't guess.
3. **Compare** the transcript with the subtitle after normalising both: lower case, no punctuation, numbers as digits ("twenty twenty-six" and "2026" are the same). Flag a line if any word from the subtitle is missing, or if a **watch word** (brand, product, place or person name) is not heard exactly.
4. **Find the risky words before you listen.** Run the subtitles through misaki (`G2P(trf=False, british=...)`), the phonemiser Kokoro uses. Any word it marks `❓` is unknown and will be guessed, so put it on the watch list.
5. **Respell** each flagged word in the `SPOKEN` map using literal, sound-it-out text, the way you'd write it for a newsreader: `Chalo` → `Chalow`, `Hussain Sagar` → `Husain Saagar`, `Acmeline` → `Acme line`. Plain respelling is easier to review than phonemes. Use inline phonemes (`[Chalo](/ʧʌloʊ/)`) only when no respelling works.
6. **Re-render only those lines.** The cache hash covers the spoken text, so they re-record automatically. Then transcribe them again.
7. **Stop when every line passes, or after three tries on a line.** If a line still fails after three tries, reword it in the script, or accept it and record why in the `ACCEPTED` list (for example, Whisper hears "border row" for "bordereau", which sounds right when you listen).
8. **Listen once, start to finish.** Whisper confirms what was said, not whether it sounds natural to this audience.

**Try respellings in the real sentence.** The same respelling can work in one sentence and fail in another, because the voice changes stress with context. In testing, `Chuh-lo` came back as "cello" and `Chah-low` as "Jalo", while `Chalow` came back exactly right. Try three or four candidates in the real sentence and keep the first one that transcribes exactly.

**Whisper spells some sounds differently.** "Hussein", "Husein" and "Hussain" sound the same, so list same-sound spellings in `HEARD_AS` rather than fighting them with respellings.

**What to put on the watch list:** the product name, every place and person the tour names, local words (festival names, dishes, transport such as `TGSRTC`), and any acronym. Read these from the subtitles automatically (capitalised words and acronyms) and add the rest by hand.

### 7.2 Indian names: respell them before you render

English-trained voices read Indian names with English vowel rules, so `Neha` comes out "Nah-ha" instead of "Nay-ha" and `Priya` can lose its first vowel. Whisper will still transcribe the mangled clip as "Neha", so the audio check in §7.1 **cannot catch this**; the respelling has to be in the `SPOKEN` map before the first render, and a person has to listen once. Found the hard way on 3 Dec 2026: a live demo said "Nah-ha" for a week.

Rules:
- **Every Indian first name and surname in the script goes on the watch list and gets a respelling**, even when Whisper reads it back correctly. Treat the Whisper pass as a check for dropped words only, not for vowel quality.
- **Respell with English syllables that carry the Indian vowels,** hyphenated, stress on the first syllable unless the name says otherwise: long "aa" as `aa`, "e" as `ay`, "i" as `ee`, "u" as `oo`, "o" as `o`. Keep the subtitle spelling untouched.
- **Start from this table** (used across the Quantana showpilots; keep it in `SPOKEN`, add to it as scripts add names, and keep the same respelling for the same name in every tour):

| Written | Spoken | Written | Spoken |
|---|---|---|---|
| Neha | `Nay-ha` | Priya | `Pree-ya` |
| Meghana | `May-gha-na` | Swarna | `Swar-na` |
| Vamshi | `Vum-shee` | Ramesh | `Ruh-maysh` |
| Hema | `Hay-ma` | Bindiya | `Bin-dee-ya` |
| Jyothi | `Jyo-thee` | Karthik | `Kaar-thik` |
| Sabila | `Sa-bee-la` | Tejasvi | `Tay-jus-vee` |
| Ananya | `Uh-nun-ya` | Kavya | `Kaav-ya` |
| Aarav | `Aa-ruv` | Rohan | `Ro-hun` |
| Rohit | `Ro-hit` | Meera | `Mee-ra` |
| Asha | `Aa-sha` | Aditi | `Uh-dee-thee` |
| Meena | `Mee-na` | Rahul | `Raa-hul` |
| Deepa | `Dee-pa` | Lakshmi | `Luk-shmee` |
| Suresh | `Soo-raysh` | Ravi | `Ruh-vee` |
| Pooja | `Poo-ja` | Nikhil | `Nik-hil` |
| Sneha | `Snay-ha` | Divya | `Div-ya` |
| Vikram | `Vik-rum` | Arjun | `Ur-jun` |
| Iyer | `Eye-yer` | Rao | `Raow` |
| Maya | `Maa-ya` | Kaviya | `Kaa-vi-ya` |

- **Pocket TTS (an optional custom clone, voice Q), Edge and Kokoro all need the same table,** but roll-to-roll variance differs: Pocket is stochastic, so re-roll a clip that sounds off rather than changing the respelling first; Kokoro is deterministic, so change the respelling.
- **Try the respelling in the real sentence** (§7.1): a name at the start of a sentence often needs a different form from the same name mid-sentence.
- **Honorifics and place names follow the same rule:** `Amma` → `Um-ma`, `Hyderabad` → `Hy-der-a-baad`, `Bengaluru` → `Ben-ga-loo-roo`.
- **Record the choice:** keep the table in the repo (`SPOKEN` map or `pronunciation.md`) so a re-render a month later doesn't regress, and note any name you decided to leave as written in `ACCEPTED` with the reason.

**What Whisper can't tell you:** a correct transcript doesn't mean the right accent or stress. Whisper often corrects a mispronounced but well-known name back to its usual spelling. For names that matter, also check that the clip isn't unusually long or short for its word count (more than about 25% off the voice's normal pace), and listen to those lines yourself.

**Pick the voice for the audience before you tune the words.** A respelling that fixes one voice can break another, so choose the voice first (§7.3), then run the loop. The default for an Indian audience is Edge `en-IN-NeerjaNeural`. If you need a local voice instead, Kokoro's `hf_alpha` (Indian female) works with `--lang_code b`. In a Nov 2026 test, its Hindi mode (`h`) truncated long English lines and switched language mid-sentence. Re-check this with your own script before you rely on it. Store the voice and language in the generator, and include both in the cache hash.

**Real example** (Chalo Telangana tour, `hf_alpha`):

| Subtitle (unchanged) | First transcript | Spoken text after the fix |
|---|---|---|
| She opens Chalo Telangana | She opens **Charlo** Telangana | She opens **Chalow** Telangana |
| the crowd building at Hussain Sagar | the crowd building at **Hassan** Sagar | the crowd building at **Husain Saagar** |

The check script is §12.9b. Run it after every render, and before you ship.

### 7.3 Choosing the voice by region

Match the narrator to where the audience is. A local accent makes a demo feel built for them, and a wrong one is the first thing a client notices. These are the defaults (Dec 2026). Anyone asking for a showpilot can still name a different voice for that one job.

| Region | Default voice | Engine | Alternatives auditioned |
|---|---|---|---|
| Caribbean (e.g. Jamaica) and USA | **Heart** (`af_heart`, American female) | Kokoro, local | Edge `en-US-AriaNeural` |
| India | **Neerja** (`en-IN-NeerjaNeural`, Indian female) | Edge, online | Edge `en-IN-PrabhatNeural` (male); Kokoro `hf_alpha` (female), `hm_omega` (male) |
| Australia | **Natasha** (`en-AU-NatashaNeural`, Australian female) | Edge, online | Edge `en-AU-WilliamNeural` (male); British voices below |
| UAE and the Gulf | **Sonia** (`en-GB-SoniaNeural`, British female) | Edge, online | Edge Arabic voices reading English: `ar-AE-FatimaNeural`, `ar-AE-HamdanNeural`, `ar-SA-ZariyahNeural`, `ar-EG-SalmaNeural` |
| Anywhere else | Heart | Kokoro, local | |

There is no English voice with a Gulf Arabic accent. The Arabic Edge voices can read English text and give an Arabic-accented English, but check every line with the audio check (§7.1): they can stumble on English words. British English is the safe, familiar default for Gulf clients.

**Decide the region from the deal, not the brand.** Use what you already know about the opportunity: its country, the client's city, the currency in the brief (INR, AUD, AED, JMD), or a state or emirate name. Only switch away from the default when that signal is clear. An explicit request ("use an Indian accent") always wins.

**How each engine generates audio:**

- **Kokoro** (default for Heart). Kokoro-82M is an open-weight model (Apache 2.0) that runs on your own machine: no key, no per-line cost, nothing leaves the machine, and the same text always gives the same audio. Generate with `kokoro-onnx` on a server or `mlx-audio` on an Apple Silicon Mac (§12.9a):
  ```bash
  python -m mlx_audio.tts.generate --model prince-canuma/Kokoro-82M --voice af_heart --lang_code a --text "Good morning." --file_prefix line01
  ```
  Use `--lang_code a` for American voices (`af_*`, `am_*`), `b` for British (`bf_*`, `bm_*`) and, for the Indian voices `hf_alpha` and `hm_omega`, `b` as well (see §7.2).
- **Edge** (Neerja, Natasha, Sonia and the Arabic voices). These are Microsoft's neural voices, the ones behind "Read aloud" in the Edge browser. The open-source `edge-tts` Python package calls that same online service. It needs no account or API key and costs nothing, but it needs internet, the script text is sent to Microsoft, and it isn't an official, supported API, so it can be rate-limited or change without notice. Keep Kokoro as the fallback.
  ```bash
  pip install edge-tts
  edge-tts --list-voices | grep -E "en-IN|en-AU|en-GB|ar-AE"
  edge-tts --voice en-IN-NeerjaNeural --text "Good morning." --write-media line01.mp3
  ```
  Edge returns MP3 directly. Put the voice id in the cache hash just like Kokoro's, and keep audio files for different voices in separate folders (`public/audio/demo/<voice>/`).

**Audition before you commit.** Render the same two-sentence line from your real script in each candidate voice, put the clips on one page with a play button each, and let the person who owns the client relationship pick. It takes ten minutes and avoids re-recording a whole tour.

**Engine gotcha:** if your generator writes to a temp file and then renames it into place, use a copy-and-delete move (`shutil.move`), not `os.replace`. On servers where `/tmp` is a separate filesystem, the rename fails with "Invalid cross-device link" and every line silently has no audio.

---

## 8. Requirements on the Host App

The autopilot is only as reliable as the app's cooperation. Put these in place first:

| Requirement | Why |
|---|---|
| **`data-demo="…"` ids** on every element the tour touches (nav items `nav-<section>`, cards, buttons, tabs, the hero sections) | Stable targets that survive copy changes. `findText` is the fallback, not the plan |
| **Deterministic demo data + `reset()`** | Every run and every chapter starts from the same state |
| **A fixed demo clock** (`now()` = anchor + time since load) | "Today", "overdue" and timestamps read the same at every showing |
| **Store actions for every handoff** (used by `prepare`) | Cold chapter jumps without DOM clicking |
| **Personas in the store** (`setPersona`), each with a `home` route and route guards | Multi-seat tours |
| **Overlays close on `Escape` dispatched on `window`** | `before: closeOverlays` cleans up between chapters |
| **App events for hard-to-click UI** (`window.dispatchEvent(new Event('open-audit'))`) | `fallback` when a control exists only in one tab |
| **Exiting route pages ignore pointer events** | Clicks never land on a page that is about to be destroyed |
| **In-app "AI" animations with visible progress** (file-by-file, step list) | `deliberate` waits never look frozen |
| **Responsive nav with the same hrefs** in the sidebar and the phone tab bar / More menu | `nav()` selectors + `fallbackRoute` work on every size |
| **No `transform` on `html`/`body`** | Fixed-position overlay coordinates match `getBoundingClientRect` |

---

## 9. Observability and Tests

### 9.1 Overlay attributes (read by tests and scripts)
`data-autopilot-state` (idle|splash|running|paused|finished), `data-autopilot-step`, `data-autopilot-index`, `data-autopilot-skipped` (csv), `data-autopilot-gliding`, `data-autopilot-clicks` (count), `data-autopilot-audio` (idle|playing|paused). The dock has `data-demo="dock"` and `data-edge`.

### 9.2 Timing log
`window.__autopilotLog: { id, resolveMs, skipped, lineStart, lineEnd, source }[]`, where `source` is `audio:<ms>` | `speech` | `timer`.

### 9.3 E2E harness (`scripts/autopilot-e2e.mjs`, Playwright, against `vite preview`, not dev)
| Case | Pass criteria |
|---|---|
| `tour` (desktop 1180×820 and phone 390×844, `speed=2&mute=1`) | Reaches `finished`; no console errors; **no skipped steps**; every target resolves in ≤1.5 s (except `deliberate`); **line-to-line gap ≤1.2 s** within chapters (prints max and p95); screenshots of key moments |
| `jump` | Open the overview right after start, jump to a late chapter, reach the end. Repeat for **every chapter** |
| `autoplay` | Chromium with `--autoplay-policy=document-user-activation-required`: running within 2 s, the "Tap for sound" pill shows; one tap starts audio **without pausing**; completes |
| `audio` | Default voice, unmuted at 1× through the first chapter: each MP3 returns 200 and plays with duration > 0 |

Both tours run in all cases (`TOUR=lifecycle`).

### 9.4 Unit tests
`runner.test.ts` (jsdom, visibility injected): selector order and hidden duplicates, role and innermost text lookup, `closest`, never matching the overlay, invalid selectors, `waitForTarget` resolving on mutation and timing out, `requires`, `pickVoice` ranking, duration estimates, **every step has an id and a unique audio file, every chapter has a first step and a thumbnail step**. `dock.test.ts`: the dockEdge cases including the tall-target and settling-ring regressions.

### 9.5 Thumbnails
`capture-thumbs.mjs` runs the tour muted at 2× at 1280×800, hides the overlay, screenshots each chapter's `thumbStep` once it has been on screen for 1.3 s (the finale keeps the end card), and encodes 800×500 WebP with `cwebp -q 82` (~20–30 KB each).

---

## 10. Offline / PWA (optional, recommended for live presentations)

- Precache everything, including `**/*.mp3` (raise `maximumFileSizeToCacheInBytes`).
- **Safari plays `<audio>` only from a 206 response to its Range request**; Workbox's precache route returns 200. Import `sw-range.js` (§12.11) ahead of Workbox to slice cached MP3s.
- **Never reload mid-demo:** `registerType: 'prompt'`, no `skipWaiting`/`clientsClaim`. Apply a waiting update only when the tour isn't running **and** (the page is hidden **or** idle >60 s); otherwise show "Update ready — applies next launch" (§12.10).
- **Before a live showing:** install to the home screen, open it twice (the first launch fills the cache), reset inside the installed app, and test in airplane mode with sound.

---

## 11. Lessons Learned (each one cost a fix round)

1. **Start the line before moving the cursor.** Sequential "move, then talk" leaves ~1.5 s of dead air per step. Measure gaps and fail the build over 1.2 s.
2. **Wait for the outgoing page to unmount** before clicking (§5.2). This was the cause of "the sheet opened and vanished".
3. **Unlock audio synchronously inside the click.** Any `await` before `play()` loses the gesture on iOS.
4. **Autoplay will be blocked.** Never stall: run on subtitles at the recorded pace, offer "Tap for sound", and consume that tap so it neither pauses the tour nor clicks the app.
5. **Only `isTrusted` events pause.** The tour's own synthetic clicks must not pause it.
6. **Make "next" perform the skipped click,** or later steps can't find their state.
7. **Cold chapter jumps via store actions,** never by replaying earlier steps.
8. **Drop the spotlight when a click opens something on top** (`elementFromPoint`).
9. **The dock must never cover the target or its heading,** including during the ring's spring settle (SETTLE_PAD + a 750 ms hold). Write a regression test with the exact rects.
10. **Keep the cursor off the dock** (re-aim within the target).
11. **Nav targets differ by device;** list several selectors, use a short timeout, and fall back to the route.
12. **Hidden duplicates exist** (the phone nav on desktop); check visibility.
13. **Seat before route** in multi-persona tours; exit returns to the primary seat.
14. **Deliberate waits need a reason and visible progress,** and are excluded from gap metrics.
15. **Fixed demo clock and resettable data,** or the narration ("three exceptions tonight") stops matching the screen.
16. **Test on `vite preview`, not dev;** HMR reloads mid-tour.
17. **Safari range requests and PWA update reloads** will break an offline showing unless handled (§10).
18. **Measure real duration** with the harness and quote that, not the estimate.
19. **Step ids are audio filenames;** renaming one silently falls back to browser speech. The unit test checks every step has an audio file.
20. **Strip `?play_demo` from the URL** after starting, so a reload doesn't restart the tour.
21. **A silent title card loses people.** Viewers can't decode a 1.6-second slide on their own; speak over it and hold it for the line (§4.5).
22. **Start on the big picture, then the people.** A persona screen as the opening feels confusing; the overview first feels impressive (§4.5).
23. **A chapter-based end card can cover a spoken line.** Trigger the end card on the last step, not on the Finale chapter.
24. **Local TTS fails quietly on names.** Scan for unknown words and transcribe the audio back (§7).
25. **Load the audio manifest before step 1.** On the first run the manifest was fetched lazily, step 1 found no entry, and the first line fell back to browser speech or silence. Fetch it at boot (`ensureManifest()`), and have `start()` await it before the first step.
26. **The muted unlock play must not pause a real clip.** iOS needs a play inside the click, so we play a silent or first clip muted. Its promise resolved *after* the real first line had taken the element and paused it. Undo only your own unlock: compare the generation counter and `src` before pausing, and unmute either way.
27. **The Play button can sit under something.** A "by Quantana" credit overlapped the Play button on one showpilot; the click landed on the credit. A forced click in a test hides this. Click like a person (no `force`), and keep credits out of the hero's tap area.
28. **Short sentence-initial words are fragile in some voices.** "So bid teams…" came out "big teams", even respelled "bidd". Reword so the word sits mid-sentence ("That way, bid teams…"). Also check acronyms ("AI" as "I", "APIs" as "APs": spell them "A. I.", "A. P. I.s").
29. **Indian first names are mispronounced systematically** (a viewer heard "Nah-ha" for Neha). Respell from the table in §7.2 for every Indian-audience tour, and transcribe back; the transcriber will spell names the usual way, so it can't confirm the sound: spot-check by ear.
30. **Lovable (design-tool) mocks are not product truth.** Mocks show screens the product doesn't have. Read the real code, mirror what it does, and take only palette and polish from the mock. If no real repo exists, say so.
31. **Menu buttons look like Play to a monitor.** A top-bar "Tours" menu matches "play" and "watch". Rank anything with `aria-haspopup`, `aria-expanded` or inside `nav`/`header` last (§16.7).
32. **Hub pages need click-through.** A host that opens on a hub page has a "Watch the tour" button that only navigates. A health check must re-rank candidates after each click and follow it to the real player, or it reports a false failure.
33. **A credit or dock can overlap Play at one viewport only.** The 1280 px layout broke where 390 and 1440 were fine. Test Play and the first-step target at 390, 768, 1280 and 1440, with a real click.
34. **Re-rolling a stochastic voice is not a fix; respelling is.** A sampling voice reads the same line differently on each run. Re-rendering "until clean" works once and regresses on the next render. Respell the spoken text so a clean read is the likely one, then re-render at most two or three times, and record the winning spelling in the shared pronunciation file.

---

## 12. Reference Code (tested in the original build)

### 12.1 `types.ts`
```ts
export type DemoAction = 'click' | 'hover' | 'scroll' | 'wait' | 'none'

export interface FindText {
  /** Restrict to an accessible role. `any` matches the smallest element whose text matches. */
  role?: 'button' | 'link' | 'tab' | 'heading' | 'any'
  text: string | RegExp
}

/** Persona kinds in the host app (rename to yours). */
export type SeatKind = string
export type TourId = string

export interface DemoStep {
  id: string
  seat?: SeatKind
  chapter: string
  page?: string
  route?: string
  target?: string | string[]
  findText?: FindText
  closest?: string
  action: DemoAction
  subtitle: string
  /** Spoken over the seat's title card, which stays up until the line ends (§4.5). */
  seatLine?: { id: string; subtitle: string }
  /** Plays on a full-screen slide instead of the app (the tour's opening, §4.5). */
  opening?: { title: string; sub: string; cast?: boolean }
  dwellMs?: number
  deliberate?: string
  timeoutMs?: number
  audioSrc?: string
  clickDelayMs?: number
  requires?: string
  fallbackRoute?: string
  fallback?: () => void
  before?: () => void
}

export interface DemoChapter {
  id: string
  tourId: TourId
  seat?: SeatKind
  /** Matches DemoStep.chapter. */
  title: string
  /** Step whose key frame is the thumbnail (public/demo/thumbs/<id>.webp). */
  thumbStep: string
  route?: string
  /** Fast-forward from a clean reset to what the first step expects. May return the route to open. */
  prepare?: (actions: StoreActions) => string | void
}

export interface DemoTour {
  id: TourId
  title: string
  blurb: string
  steps: DemoStep[]
  chapters: DemoChapter[]
  /** Show the Up next countdown between chapters. */
  upNext: boolean
  finale: [string, string]
}
```

### 12.2 `runner.ts` (pure, framework-free; copy verbatim)
```ts
import type { DemoStep, FindText } from './types'

export type VisibleFn = (el: Element) => boolean

export function isVisible(el: Element): boolean {
  if (!(el instanceof HTMLElement) && !(el instanceof SVGElement)) return false
  if (el.getClientRects().length === 0) return false
  const style = getComputedStyle(el)
  return style.visibility !== 'hidden' && style.display !== 'none'
}

const ROLE_SELECTORS: Record<NonNullable<FindText['role']>, string> = {
  button: 'button, [role="button"]',
  link: 'a[href], [role="link"]',
  tab: '[role="tab"]',
  heading: 'h1, h2, h3, h4, h5, h6, [role="heading"]',
  any: '*',
}

function accessibleText(el: Element): string {
  const label = el.getAttribute('aria-label')
  const text = (el.textContent ?? '').replace(/\s+/g, ' ').trim()
  return label ? `${label} ${text}` : text
}

function matches(text: string, want: string | RegExp): boolean {
  return typeof want === 'string' ? text.toLowerCase().includes(want.toLowerCase()) : want.test(text)
}

export function findByText(root: ParentNode, find: FindText, visible: VisibleFn = isVisible): Element | null {
  const role = find.role ?? 'any'
  const usable = (el: Element) => !el.closest('[data-autopilot-ui]') && visible(el)
  if (role !== 'any') {
    return Array.from(root.querySelectorAll(ROLE_SELECTORS[role])).find((el) => matches(accessibleText(el), find.text) && usable(el)) ?? null
  }
  const doc = (root as Node).ownerDocument ?? (root as Document)
  const walker = doc.createTreeWalker(root as Node, NodeFilter.SHOW_TEXT)
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const parent = node.parentElement
    if (!parent || !node.textContent?.trim() || /^(SCRIPT|STYLE)$/.test(parent.tagName)) continue
    if (matches(accessibleText(parent), find.text) && usable(parent)) return parent
  }
  return null
}

export function resolveTarget(step: Pick<DemoStep, 'target' | 'findText' | 'closest'>, root: ParentNode = document, visible: VisibleFn = isVisible): Element | null {
  const selectors = step.target == null ? [] : Array.isArray(step.target) ? step.target : [step.target]
  let found: Element | null = null
  for (const sel of selectors) {
    let all: Element[] = []
    try { all = Array.from(root.querySelectorAll(sel)) } catch { continue }
    found = all.find((el) => !el.closest('[data-autopilot-ui]') && visible(el)) ?? null
    if (found) break
  }
  if (!found && step.findText) found = findByText(root, step.findText, visible)
  if (found && step.closest) found = found.closest(step.closest) ?? found
  return found
}

export function hasTarget(step: Pick<DemoStep, 'target' | 'findText'>): boolean {
  return step.target != null || step.findText != null
}

export function waitForTarget(
  step: DemoStep,
  opts: { timeoutMs?: number; signal?: AbortSignal; root?: ParentNode; visible?: VisibleFn; pollMs?: number } = {},
): Promise<Element | null> {
  const { timeoutMs = step.timeoutMs ?? 2500, signal, root = document, visible = isVisible, pollMs = 120 } = opts
  return new Promise((resolve) => {
    const now = resolveTarget(step, root, visible)
    if (now || signal?.aborted) return resolve(now)
    let done = false
    const finish = (el: Element | null) => {
      if (done) return
      done = true
      observer?.disconnect()
      window.clearInterval(poll)
      window.clearTimeout(timer)
      signal?.removeEventListener('abort', onAbort)
      resolve(el)
    }
    const check = () => { const el = resolveTarget(step, root, visible); if (el) finish(el) }
    const onAbort = () => finish(null)
    const observeRoot = (root as Node).nodeType ? (root as Node) : document
    const observer = typeof MutationObserver !== 'undefined' ? new MutationObserver(check) : null
    observer?.observe(observeRoot, { childList: true, subtree: true, attributes: true })
    const poll = window.setInterval(check, pollMs)
    const timer = window.setTimeout(() => {
      console.warn(`[autopilot] step "${step.id}": target not found within ${timeoutMs}ms, skipping`)
      finish(null)
    }, timeoutMs)
    signal?.addEventListener('abort', onAbort)
  })
}

export function shouldSkipForDependency(step: DemoStep, skipped: ReadonlySet<string>): boolean {
  return step.requires != null && skipped.has(step.requires)
}

export const MS_PER_WORD = 380
export const DEFAULT_DWELL_MS = 600
export const DEFAULT_CLICK_DELAY_MS = 650
const CURSOR_MS = 1500
const ROUTE_MS = 480

export function wordCount(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length
}
export function speechFallbackMs(text: string, speed = 1): number {
  return (wordCount(text) * MS_PER_WORD) / speed
}
export function estimateDurationMs(steps: DemoStep[], speed = 1): number {
  return steps.reduce((sum, s) => {
    const travel = (hasTarget(s) ? CURSOR_MS : 0) + (s.route ? ROUTE_MS : 0)
    const click = s.action === 'click' ? (s.clickDelayMs ?? DEFAULT_CLICK_DELAY_MS) : 0
    return sum + (travel + click + (s.dwellMs ?? DEFAULT_DWELL_MS)) / speed + speechFallbackMs(s.subtitle, speed)
  }, 0)
}

const PREFERRED_NAMES = ['Samantha', 'Ava', 'Allison', 'Daniel', 'Serena']
/** Premium/Enhanced English voices first, then classic macOS narrators, then any en-US/en-GB, local before network. */
export function pickVoice(voices: SpeechSynthesisVoice[]): SpeechSynthesisVoice | null {
  const english = voices.filter((v) => /^en[-_](US|GB)/i.test(v.lang))
  const pool = english.length ? english : voices.filter((v) => /^en/i.test(v.lang))
  const quality = (v: SpeechSynthesisVoice) => /premium|enhanced|natural|neural/i.test(v.name)
  const rankName = (v: SpeechSynthesisVoice) => { const i = PREFERRED_NAMES.findIndex((n) => v.name.includes(n)); return i === -1 ? PREFERRED_NAMES.length : i }
  const sorted = [...pool].sort((a, b) =>
    Number(quality(b)) - Number(quality(a)) ||
    rankName(a) - rankName(b) ||
    Number(b.localService) - Number(a.localService) ||
    Number(/en[-_]US/i.test(b.lang)) - Number(/en[-_]US/i.test(a.lang)))
  const best = sorted[0]
  if (!best) return null
  if (!quality(best) && rankName(best) === PREFERRED_NAMES.length) return pool.find((v) => v.default) ?? best
  return best
}

/** Voices load asynchronously in Chromium; wait briefly for `voiceschanged`. */
export function loadVoices(timeoutMs = 1500): Promise<SpeechSynthesisVoice[]> {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return Promise.resolve([])
  const synth = window.speechSynthesis
  const now = synth.getVoices()
  if (now.length) return Promise.resolve(now)
  return new Promise((resolve) => {
    const done = () => { synth.removeEventListener('voiceschanged', done); window.clearTimeout(t); resolve(synth.getVoices()) }
    const t = window.setTimeout(done, timeoutMs)
    synth.addEventListener('voiceschanged', done)
  })
}

export class Aborted extends Error { constructor() { super('aborted') } }

export function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new Aborted())
    const t = window.setTimeout(() => { signal?.removeEventListener('abort', onAbort); resolve() }, ms)
    const onAbort = () => { window.clearTimeout(t); reject(new Aborted()) }
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}
```

### 12.3 `narrator.ts`
```ts
import type { DemoStep } from './types'

export type Narrator = 'voiceA' | 'voiceB' | 'browser' | 'subtitles'
export const NARRATOR_VOICES = ['voiceA', 'voiceB'] as const // keep in sync with VOICES in gen-narration.mjs
export const NARRATORS: { id: Narrator; label: string; hint: string }[] = [
  { id: 'voiceA', label: 'Bella', hint: 'Bright and warm' },
  { id: 'voiceB', label: 'Samantha', hint: 'Relaxed' },
  { id: 'browser', label: 'Browser voice', hint: 'Built into this device' },
  { id: 'subtitles', label: 'Subtitles only', hint: 'No sound' },
]
const KEY = 'app-narrator'
export const DEFAULT_NARRATOR: Narrator = 'voiceA'
export function loadNarrator(): Narrator {
  try { const v = localStorage.getItem(KEY); if (v && NARRATORS.some((n) => n.id === v)) return v as Narrator } catch { /* no storage */ }
  return DEFAULT_NARRATOR
}
export function saveNarrator(n: Narrator) { try { localStorage.setItem(KEY, n) } catch { /* no storage */ } }
export function audioSrcFor(step: DemoStep, narrator: Narrator): string | undefined {
  if (step.audioSrc) return step.audioSrc
  if (!(NARRATOR_VOICES as readonly string[]).includes(narrator)) return undefined
  return `/audio/demo/${narrator}/${step.id}.mp3`
}
```

### 12.4 `start.ts`
```ts
export const START_EVENT = 'autopilot:start'
/** Call from a click handler: audio can only be unlocked inside a user gesture. */
export function startGuidedDemo() { window.dispatchEvent(new Event(START_EVENT)) }
```

### 12.5 Controller core (React; condensed from `Autopilot.tsx`, logic unchanged)
```tsx
// State: status, index, subtitle, revealed, narrator/sessionVoice, needsGesture, speed, spot, cursor (cx, cy motion values),
// pressed, ripple, flash, dwell, upNext, overview/narrator/seat menus, controlsShown, dockH, tourId.
// Refs: tourRef, runRef (AbortController), indexRef, skipped (Set), actionDone (Set), tracked (Element), audioRef,
// voiceRef (SpeechSynthesisVoice), stopNarration, durations (manifest), tourPath, navAt, outgoing, live (all loop inputs).

function unlockMedia() {                       // MUST run synchronously inside the user's click
  const a = audio()
  const first = audioSrcFor(S()[indexRef.current] ?? S()[0], live.current.narrator)
  if (first) {
    a.src = first; a.muted = true
    a.play().then(() => { a.pause(); a.muted = false; a.currentTime = 0 }).catch(() => { a.muted = false })
  }
  if ('speechSynthesis' in window) { try { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; speechSynthesis.speak(u) } catch {} }
}

function narrate(step: DemoStep, signal: AbortSignal): Promise<void> {
  const text = step.subtitle, words = wordCount(text)
  const { muted, narrator, speed: rate, reduce } = live.current
  const src = audioSrcFor(step, narrator)
  let revealTimer = 0, revealing = false
  const startReveal = (totalMs: number) => {
    if (revealing) return; revealing = true; clearInterval(revealTimer)
    if (reduce) return setRevealed(words)
    const per = Math.max(60, (totalMs * 0.82) / words); let n = 0; setRevealed(0)
    const tick = () => { n += 1; setRevealed(n); if (n >= words) clearInterval(revealTimer) }
    tick(); revealTimer = window.setInterval(tick, per)
  }
  return new Promise<void>((resolve) => {
    let settled = false, detach = () => {}
    const done = () => {
      detach(); if (settled) return; settled = true
      clearInterval(revealTimer); clearTimeout(guard); setRevealed(words)
      logStep(step.id, { lineEnd: performance.now() })
      signal.removeEventListener('abort', onAbort); resolve()
    }
    const onAbort = () => { detach(); clearInterval(revealTimer); settled = true; resolve() }
    signal.addEventListener('abort', onAbort, { once: true })
    stopNarration.current = done                      // muting mid-line finishes the line now
    const mark = (source: string) => logStep(step.id, { lineStart: performance.now(), source })
    const fallbackMs = speechFallbackMs(text, rate)
    let guard = window.setTimeout(done, fallbackMs * 2.5 + 4000)
    const timerOnly = () => {
      const recorded = live.current.blocked ? durations.current[step.id] : undefined   // recorded pace when blocked
      const ms = recorded ? recorded / rate : fallbackMs
      mark('timer'); startReveal(ms); clearTimeout(guard); guard = window.setTimeout(done, ms)
    }
    const blocked = () => { live.current.blocked = true; setNeedsGesture(true); timerOnly() }
    const speak = () => {
      if (!('speechSynthesis' in window)) return timerOnly()
      speechSynthesis.cancel()
      const u = new SpeechSynthesisUtterance(text)
      if (voiceRef.current) u.voice = voiceRef.current
      u.lang = voiceRef.current?.lang ?? 'en-US'; u.rate = rate
      let started = false
      u.onstart = () => { started = true; mark('speech'); startReveal(fallbackMs) }
      u.onboundary = (e) => { if (!e.name || e.name === 'word') setRevealed((r) => Math.max(r, wordCount(text.slice(0, e.charIndex + 1)))) }
      u.onend = () => done()
      u.onerror = (e) => (e.error === 'not-allowed' ? (settled ? undefined : blocked()) : done())
      speechSynthesis.speak(u)
      window.setTimeout(() => { if (!started && !settled) { speechSynthesis.cancel(); timerOnly() } }, 1200)
    }
    if (muted || live.current.blocked) return timerOnly()
    if (src) {
      const a = audio()
      const cleanup = (next: () => void) => { detach(); if (!settled) next() }
      const onEnded = () => cleanup(done), onError = () => cleanup(speak)
      const onMeta = () => { if (Number.isFinite(a.duration)) startReveal((a.duration * 1000) / rate) }
      detach = () => { a.removeEventListener('ended', onEnded); a.removeEventListener('error', onError); a.removeEventListener('loadedmetadata', onMeta) }
      a.addEventListener('ended', onEnded); a.addEventListener('error', onError); a.addEventListener('loadedmetadata', onMeta)
      a.muted = false; a.src = src; a.playbackRate = rate
      a.play().then(() => { mark(`audio:${Math.round((a.duration || 0) * 1000)}`); if (a.readyState >= 1) onMeta() })
        .catch((err: unknown) => cleanup((err as Error)?.name === 'NotAllowedError' ? blocked : speak))
      return
    }
    speak()
  })
}

async function playStep(i: number, signal: AbortSignal) {
  const step = S()[i]
  indexRef.current = i; setIndex(i); preload(S()[i + 1])
  if (shouldSkipForDependency(step, skipped.current)) { skipped.current.add(step.id); return }
  step.before?.()

  const seat = seatAt(S(), i); let routed = false
  if (seat !== live.current.seatKind) {                       // persona switch: card → persona → route
    tracked.current = null; setSubtitle(null); setSeatCard(seat)
    try {
      await sleep(380 / live.current.speed, signal)
      actions.setPersona(personaFor(seat)); live.current.seatKind = seat
      await sleep(40, signal)
      navigate(step.route ?? homeFor(seat)); routed = true
      await sleep(1220 / live.current.speed, signal)
    } finally { setSeatCard(null) }
    await sleep(250, signal)
  }
  if (!routed && step.route && live.current.pathname !== step.route) { tracked.current = null; navigate(step.route); await sleep(480, signal) }

  if (step.page) {                                             // §5.2 page settling
    const onPage = () => (step.page === '/' ? live.current.pathname === '/' : live.current.pathname.startsWith(step.page!))
    const t0 = performance.now()
    while (!onPage() && performance.now() - t0 < 2500) await sleep(50, signal)
    const settle = 320 - (performance.now() - navAt.current); if (settle > 0) await sleep(settle, signal)
    const t1 = performance.now()
    const swapped = () => { const cur = document.querySelector('main')?.firstElementChild ?? null; return !outgoing.current || !outgoing.current.isConnected || cur !== outgoing.current }
    let nudged = false
    while (!swapped() && performance.now() - t1 < 2500) {
      await sleep(40, signal)
      if (!nudged && performance.now() - t1 > 400) { nudged = true; navigate(location.pathname + location.search, { replace: true, state: { autopilotFlush: Date.now() } }) }
    }
    if (performance.now() - t1 > 60) await sleep(200, signal)
  }

  let el: Element | null = null
  if (hasTarget(step)) {
    const t0 = performance.now()
    el = await waitForTarget(step, { signal })
    if (signal.aborted) throw new Aborted()
    logStep(step.id, { resolveMs: Math.round(performance.now() - t0), skipped: !el && !step.fallbackRoute && !step.fallback })
    if (!el) {
      if (step.fallbackRoute) { tracked.current = null; navigate(step.fallbackRoute); actionDone.current.add(step.id) }
      else if (step.fallback) { step.fallback(); actionDone.current.add(step.id) }
      else { skipped.current.add(step.id); return }
    }
  }

  setSubtitle(step.subtitle); setRevealed(0)
  const narration = narrate(step, signal)                      // line starts NOW, under the movement

  if (el) {
    tracked.current = step.action === 'wait' ? null : el
    await scrollIntoComfort(el, signal)
    if (step.action !== 'wait' && step.action !== 'none') { setCursorOn(true); const p = pointFor(el); await glideTo(p.x, p.y, signal); setIdleOver(true) }
    if (step.action === 'click' && !actionDone.current.has(step.id)) {
      await sleep((step.clickDelayMs ?? DEFAULT_CLICK_DELAY_MS) / live.current.speed, signal)
      const target = el.isConnected ? el : resolveTarget(step)
      if (target) {
        const p = pointFor(target)
        if (Math.hypot(p.x - cx.get(), p.y - cy.get()) > 6) await glideTo(p.x, p.y, signal)
        actionDone.current.add(step.id)
        pressAndClick(target)
        await sleep(500, signal)
        const b = target.getBoundingClientRect()
        const top = target.isConnected ? document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2) : null
        if (!top || !(target === top || target.contains(top))) tracked.current = null   // something opened on top
      }
    }
  } else tracked.current = null

  await narration
  if (signal.aborted) throw new Aborted()
  const hold = (step.dwellMs ?? DEFAULT_DWELL_MS) / live.current.speed
  setDwell({ key: i, ms: hold })
  try { await sleep(hold, signal) } finally { setDwell(null) }
}

const runFrom = async (start: number) => {
  runRef.current?.abort(); const ctrl = new AbortController(); runRef.current = ctrl; setStatus('running')
  try {
    for (let i = start; i < S().length; i++) {
      await playStep(i, ctrl.signal)
      const next = S()[i + 1]
      if (tourRef.current.upNext && next && next.chapter !== S()[i].chapter && next.chapter !== 'Finale') await upNextPause(i + 1, ctrl.signal)
    }
    if (!ctrl.signal.aborted) { tracked.current = null; setSpot(null); setCursorOn(false); setStatus('finished') }
  } catch (err) { if (!(err instanceof Aborted)) { console.warn('[autopilot] step failed, pausing', err); setStatus('paused') } }
}

// Track route changes for page settling:
useEffect(() => {
  navAt.current = performance.now()
  outgoing.current = firstPath.current ? null : (document.querySelector('main')?.firstElementChild ?? null)
  firstPath.current = false
}, [location.pathname])

// ?play_demo=true: strip params, then begin({ gesture: false }). ?demo=1: show the splash.
// Blocked autoplay: on the first trusted pointerdown/keydown (capture phase), preventDefault + stopImmediatePropagation,
// also swallow the following pointerup/mouseup/click for 700 ms, set blocked=false, unlockMedia(), abort, runFrom(index).
// Pause on trusted input outside [data-autopilot-controls]; Space/k toggles; ←/→ jump; Esc exits (closes a menu first).
```

### 12.6 `Spotlight.tsx`
```tsx
export function Spotlight({ rect, flash, reduce }: { rect: Rect | null; flash: number; reduce: boolean }) {
  const spring = reduce ? { duration: 0 } : { type: 'spring' as const, stiffness: 170, damping: 26, mass: 0.9 }
  const [lastRect, setLastRect] = useState<Rect | null>(rect)
  if (rect && rect !== lastRect) setLastRect(rect)
  const r = rect ?? lastRect                                   // keep the last rect while fading out
  return (
    <motion.div aria-hidden className="pointer-events-none fixed inset-0" style={{ zIndex: Z - 3 }}
      initial={false} animate={{ opacity: rect ? 1 : 0 }} transition={{ duration: reduce ? 0 : 0.35 }}>
      {r ? (
        <motion.div className="absolute top-0 left-0" initial={false}
          animate={{ x: r.x, y: r.y, width: r.w, height: r.h, borderRadius: r.r }} transition={spring}
          style={{ boxShadow: `0 0 0 2px rgba(243,239,230,.95), 0 0 0 7px rgba(168,67,45,.26), 0 0 0 200vmax rgba(21,33,59,.44)` }}>
          <AnimatePresence>
            {flash ? (
              <motion.span key={flash} className="absolute inset-0" style={{ borderRadius: 'inherit', boxShadow: `0 0 0 3px ${ACCENT}, 0 0 24px 6px rgba(168,67,45,.45)` }}
                initial={{ opacity: 0.95 }} animate={{ opacity: 0 }} transition={{ duration: reduce ? 0 : 0.9 }} />
            ) : null}
          </AnimatePresence>
        </motion.div>
      ) : null}
    </motion.div>
  )
}

// Tracking loop (runs while running/paused):
useEffect(() => {
  if (status !== 'running' && status !== 'paused') return
  let raf = 0, last: Rect | null = null
  const loop = () => {
    const el = tracked.current; let next: Rect | null = null
    if (el?.isConnected) {
      const b = el.getBoundingClientRect()
      if (b.width > 0 && b.height > 0) {
        const pad = b.width > 520 || b.height > 320 ? 10 : 7
        const radius = parseFloat(getComputedStyle(el).borderTopLeftRadius) || 8
        next = { x: b.left - pad, y: b.top - pad, w: b.width + pad * 2, h: b.height + pad * 2, r: Math.min(30, radius + pad) }
      }
    }
    const moved = (last == null) !== (next == null) || (last && next && (Math.abs(last.x - next.x) > 0.5 || Math.abs(last.y - next.y) > 0.5 || Math.abs(last.w - next.w) > 0.5 || Math.abs(last.h - next.h) > 0.5))
    if (moved) { last = next; setSpot(next) }
    raf = requestAnimationFrame(loop)
  }
  raf = requestAnimationFrame(loop)
  return () => cancelAnimationFrame(raf)
}, [status])
```

### 12.7 Cursor motion, scroll and click
```ts
function pointFor(el: Element) {
  const b = el.getBoundingClientRect(), vw = innerWidth, vh = innerHeight
  const big = b.width > 280 || b.height > 120
  let x = big ? b.left + Math.min(b.width * 0.62, b.width - 24) : b.left + b.width / 2
  let y = big ? b.top + Math.min(b.height * 0.4, 110) : b.top + b.height / 2
  x = Math.max(12, Math.min(vw - 24, x)); y = Math.max(72, Math.min(vh - 24, y))
  const dock = document.querySelector('[data-demo="dock"]')?.getBoundingClientRect()
  if (dock && dock.height > 0 && y > dock.top - 24 && y < dock.bottom + 24 && x > dock.left && x < dock.right) {
    const above = Math.max(b.top + 12, 72), below = Math.min(b.bottom - 12, vh - 24)
    if (dock.top - 28 >= above) y = dock.top - 28
    else if (dock.bottom + 28 <= below) y = dock.bottom + 28
  }
  return { x, y }
}

async function glideTo(x: number, y: number, signal: AbortSignal) {
  const x0 = cx.get(), y0 = cy.get()
  if (live.current.reduce || x0 < 0) { cx.set(x); cy.set(y); return }
  const dx = x - x0, dy = y - y0, dist = Math.hypot(dx, dy)
  if (dist < 2) return
  const bow = Math.min(140, dist * 0.22)
  const mx = (x0 + x) / 2 - (dy / dist) * bow, my = (y0 + y) / 2 + (dx / dist) * bow   // control point, perpendicular
  const duration = Math.min(0.9, Math.max(0.6, 0.45 + dist / 1800)) / live.current.speed
  setIdleOver(false); setGliding(true)
  await new Promise<void>((resolve) => {
    const c = animate(0, 1, { type: 'spring', duration, bounce: 0.16, onComplete: resolve, onUpdate: (t) => {
      const u = 1 - t
      cx.set(u * u * x0 + 2 * u * t * mx + t * t * x); cy.set(u * u * y0 + 2 * u * t * my + t * t * y)
    } })
    signal.addEventListener('abort', () => { c.stop(); resolve() }, { once: true })
  })
  setGliding(false)
  if (signal.aborted) throw new Aborted()
}

async function scrollIntoComfort(el: Element, signal: AbortSignal) {
  const b = el.getBoundingClientRect(), vh = innerHeight, top = 76
  const bottom = vh - Math.max(phone ? 150 : 130, live.current.dockH + 24)
  if (b.top >= top && b.bottom <= bottom && b.left >= 0 && b.right <= innerWidth) return
  const tall = b.height > (bottom - top) * 0.8
  const html = el as HTMLElement, prev = html.style.scrollMarginTop
  html.style.scrollMarginTop = `${top + 12}px`
  el.scrollIntoView({ behavior: live.current.reduce ? 'auto' : 'smooth', block: tall ? 'start' : 'center', inline: 'center' })
  html.style.scrollMarginTop = prev
  let last = el.getBoundingClientRect(), still = 0; const t0 = performance.now()
  while (still < 4 && performance.now() - t0 < 1400) {
    await sleep(40, signal)
    const now = el.getBoundingClientRect()
    still = Math.abs(now.top - last.top) < 0.5 && Math.abs(now.left - last.left) < 0.5 ? still + 1 : 0
    last = now
  }
}

function pressAndClick(el: Element) {
  const b = el.getBoundingClientRect()
  const init = { bubbles: true, cancelable: true, clientX: b.left + b.width / 2, clientY: b.top + b.height / 2, pointerId: 1, isPrimary: true, button: 0 }
  setPressed(true); setRipple((r) => r + 1); setFlash((f) => f + 1)
  try { el.dispatchEvent(new PointerEvent('pointerdown', init)) } catch {}
  window.setTimeout(() => { try { el.dispatchEvent(new PointerEvent('pointerup', init)) } catch {}; (el as HTMLElement).click(); setPressed(false) }, 110)
}
```

### 12.8 `dockEdge` (+ tests)
```ts
const SETTLE_PAD = 56
export function dockEdge(avoid: Rect | null, vh: number, dockH: number, bottomGap: number, topGap: number): 'top' | 'bottom' {
  if (!avoid) return 'bottom'
  const overlap = (a0: number, a1: number) => Math.max(0, Math.min(a1, avoid.y + avoid.h) - Math.max(a0, avoid.y))
  const bottom = overlap(vh - bottomGap - dockH - SETTLE_PAD, vh - bottomGap + SETTLE_PAD)
  if (bottom === 0) return 'bottom'
  const top = overlap(topGap - SETTLE_PAD, topGap + dockH + SETTLE_PAD)
  return top === 0 ? 'top' : 'bottom'
}
// In SubtitleDock: bottomGap = phone ? 76 : 20 (above a phone tab bar), topGap = phone ? 68 : 76.
// Hold the previous avoid rect for 750 ms when it jumps by > 24 px before passing it to dockEdge.
```
```ts
// dock.test.ts
const vh = 820, dockH = 69, bottomGap = 20, topGap = 76
expect(dockEdge({ x: 0, y: 100, w: 300, h: 200, r: 14 }, vh, dockH, bottomGap, topGap)).toBe('bottom')   // clear
expect(dockEdge({ x: 0, y: 500, w: 300, h: 300, r: 14 }, vh, dockH, bottomGap, topGap)).toBe('top')      // low target
expect(dockEdge({ x: 769, y: 78, w: 373, h: 797, r: 14 }, vh, dockH, bottomGap, topGap)).toBe('bottom')  // taller than gap
expect(dockEdge({ x: 15, y: 760.4, w: 318, h: 61.98, r: 14 }, 844, 84.16, 76, 68)).toBe('top')           // ring still settling
```

### 12.9 `scripts/gen-narration.mjs` (optional, ElevenLabs)
```js
#!/usr/bin/env node
// node scripts/gen-narration.mjs --voice voiceA | --voice all [--force] [--only=intro,finale]
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const AUDIO = join(APP, 'public/audio/demo')
const VOICES = { voiceA: '<elevenlabs-voice-id>', voiceB: '<elevenlabs-voice-id>' } // keep in sync with narrator.ts
const MODEL_ID = 'eleven_multilingual_v2', OUTPUT_FORMAT = 'mp3_44100_128'
const VOICE_SETTINGS = { stability: 0.5, similarity_boost: 0.8, style: 0.25, use_speaker_boost: true }
const TOURS = [['src/demo/script.ts', 'NARRATION'] /*, ['src/demo/lifecycle.ts', 'LIFECYCLE_NARRATION'] */]

const args = process.argv.slice(2)
const force = args.includes('--force')
const only = args.find((a) => a.startsWith('--only='))?.slice(7).split(',').filter(Boolean)
const voiceArg = args.find((a) => a.startsWith('--voice='))?.slice(8) ?? args[args.indexOf('--voice') + 1]
const voiceNames = !voiceArg || voiceArg.startsWith('--') ? [Object.keys(VOICES)[0]] : voiceArg === 'all' ? Object.keys(VOICES) : [voiceArg]

function readKey() {
  if (process.env.ELEVENLABS_API_KEY) return process.env.ELEVENLABS_API_KEY
  for (const f of [resolve(APP, '.dev.vars'), resolve(APP, '..', '.dev.vars'), resolve(APP, '.env')]) {
    if (!existsSync(f)) continue
    const line = readFileSync(f, 'utf8').split('\n').find((l) => /^\s*ELEVENLABS_API_KEY\s*=/.test(l))
    const key = line?.split('=').slice(1).join('=').trim().replace(/^["']|["']$/g, '')
    if (key) return key
  }
  throw new Error('ELEVENLABS_API_KEY not set (env, .dev.vars or .env)')
}
const hashOf = (text, voiceId) => createHash('sha256').update(JSON.stringify({ text, voiceId, MODEL_ID, OUTPUT_FORMAT, VOICE_SETTINGS })).digest('hex').slice(0, 16)

async function synth(key, voiceId, text, previous, next) {
  const url = `https://api.elevenlabs.io/v1/text-to-speech/${voiceId}?output_format=${OUTPUT_FORMAT}`
  for (let attempt = 1; attempt <= 3; attempt++) {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'xi-api-key': key, 'content-type': 'application/json', accept: 'audio/mpeg' },
      body: JSON.stringify({ text, model_id: MODEL_ID, voice_settings: VOICE_SETTINGS, ...(previous ? { previous_text: previous } : {}), ...(next ? { next_text: next } : {}) }),
    })
    if (res.ok) return Buffer.from(await res.arrayBuffer())
    const detail = (await res.text()).slice(0, 300)
    if (attempt === 3 || (res.status < 500 && res.status !== 429)) throw new Error(`ElevenLabs ${res.status}: ${detail}`)
    await new Promise((r) => setTimeout(r, 1500 * attempt))
  }
}

async function generate(key, tours, voice) {
  const voiceId = VOICES[voice], OUT = join(AUDIO, voice), MANIFEST = join(OUT, 'manifest.json')
  mkdirSync(OUT, { recursive: true })
  const manifest = existsSync(MANIFEST) ? JSON.parse(readFileSync(MANIFEST, 'utf8')) : {}
  let generated = 0, chars = 0
  for (const lines of tours) {
    for (let i = 0; i < lines.length; i++) {
      const { id, subtitle } = lines[i], file = join(OUT, `${id}.mp3`), hash = hashOf(subtitle, voiceId)
      if ((only && !only.includes(id)) || (!force && existsSync(file) && manifest[id]?.hash === hash)) continue
      const audio = await synth(key, voiceId, subtitle, lines[i - 1]?.subtitle, lines[i + 1]?.subtitle)  // stitching within a tour
      writeFileSync(file, audio)
      const durationMs = Math.round((audio.length * 8) / 128) // 128 kbps CBR
      manifest[id] = { hash, chars: subtitle.length, durationMs, text: subtitle }
      chars += subtitle.length; generated++
      console.log(`  ${voice} ${id.padEnd(18)} ${(durationMs / 1000).toFixed(1)}s`)
    }
  }
  const ordered = {}
  for (const lines of tours) for (const { id } of lines) if (manifest[id]) ordered[id] = manifest[id]
  writeFileSync(MANIFEST, JSON.stringify(ordered, null, 2) + '\n')
  console.log(`${voice}: generated ${generated}, ${chars} chars, total ${(Object.values(ordered).reduce((s, m) => s + m.durationMs, 0) / 1000).toFixed(0)} s`)
}

const tours = []
for (const [file, name] of TOURS) tours.push((await import(join(APP, file)))[name])   // Node ≥ 22.6 imports .ts
const key = readKey()
for (const v of voiceNames) await generate(key, tours, v)
```

### 12.9a `scripts/gen-narration-kokoro.mjs` (default)
Needs `ffmpeg` and a Python virtualenv with `mlx-audio` and `misaki[en]` (Apple Silicon). On other platforms use the `kokoro` Python package and swap the one `execFileSync` that renders the wav.
```js
#!/usr/bin/env node
// node scripts/gen-narration-kokoro.mjs [--force]   Renders changed lines locally. No API, no credits.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const OUT = join(APP, 'public/audio/demo/heart')
const MANIFEST = join(OUT, 'manifest.json')
const VENV = process.env.TTS_VENV ?? join(homedir(), 'tts/venv')
const MODEL = 'mlx-community/Kokoro-82M-bf16'
const VOICE = process.env.TTS_VOICE ?? 'af_heart'  // e.g. hf_alpha for an Indian audience (§7.1)
const LANG = process.env.TTS_LANG ?? 'a'           // hf_alpha: use 'b'

// Words Kokoro misreads, respelled. Shared with the audio check (§12.9b).
const { spoken } = await import(join(APP, 'scripts/spoken.mjs'))
const hashOf = (text) => createHash('sha256').update(`${MODEL}|${VOICE}|${LANG}|${text}`).digest('hex').slice(0, 16)

const { NARRATION } = await import(join(APP, 'src/demo/script.ts'))
const force = process.argv.includes('--force')
mkdirSync(OUT, { recursive: true })
const manifest = existsSync(MANIFEST) ? JSON.parse(readFileSync(MANIFEST, 'utf8')) : {}
const tmp = mkdtempSync(join(tmpdir(), 'kokoro-'))
const env = { ...process.env, VIRTUAL_ENV: VENV, PATH: `${VENV}/bin:${process.env.PATH}` }

for (const { id, subtitle } of NARRATION) {
  const hash = hashOf(spoken(subtitle))
  const file = join(OUT, `${id}.mp3`)
  if (!force && existsSync(file) && manifest[id]?.hash === hash) continue
  execFileSync('mlx_audio.tts.generate', ['--model', MODEL, '--voice', VOICE, '--lang_code', LANG, '--text', spoken(subtitle),
    '--output_path', tmp, '--file_prefix', id, '--join_audio'], { env, stdio: 'ignore' })
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', join(tmp, `${id}.wav`), '-ar', '44100', '-ac', '1', '-b:a', '96k', file])
  const seconds = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file], { encoding: 'utf8' })
  manifest[id] = { hash, chars: subtitle.length, durationMs: Math.round(Number(seconds) * 1000), text: subtitle }
  console.log(`  ${id}`)
}
rmSync(tmp, { recursive: true, force: true })
// Next: node scripts/check-narration.mjs  (§7.1). Don't ship until it passes.
const ordered = Object.fromEntries(NARRATION.filter(({ id }) => manifest[id]).map(({ id }) => [id, manifest[id]]))
writeFileSync(MANIFEST, JSON.stringify(ordered, null, 2) + '\n')
```

### 12.9b `scripts/check-narration.mjs` (audio check, §7.1)
Needs the same virtualenv plus `mlx-whisper` (`uv pip install mlx-whisper`). Keep `SPOKEN` in one shared module (here `scripts/spoken.mjs`) so the generator and the checker use the same map.
```js
#!/usr/bin/env node
// node scripts/check-narration.mjs [--only=id1,id2]   Transcribes every clip locally and flags lines that don't come back right.
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const OUT = join(APP, 'public/audio/demo/alpha')          // same folder as the generator
const VENV = process.env.TTS_VENV ?? join(homedir(), 'tts/venv')
const WHISPER = 'mlx-community/whisper-small-mlx'
const REPORT = join(OUT, 'audio-check.json')

/** Lines you've listened to and accepted despite a transcript mismatch, with the reason. */
const ACCEPTED = {
  // 'step-12': 'Whisper hears "border row" for "bordereau"; sounds right',
}
/** Names that must be heard exactly. Capitalised words and acronyms in subtitles are added automatically. */
const WATCH = ['Chalo Telangana', 'Hussain Sagar', 'Golconda', 'Charminar', 'TGSRTC']
/** Same-sound spellings Whisper may write for a name. These count as heard correctly. */
const HEARD_AS = { 'Hussain Sagar': ['Hussein Sagar', 'Husein Sagar'] }
const IGNORE = new Set(['I', 'A', 'The', 'Then', 'Now', 'Meet', 'She', 'He', 'They', 'We', 'You'])

// Whisper writes numbers and dates as digits ("26 January", "2026"), so normalise both sides the same way.
const UNITS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve']
const ORD = ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth']
const num = (w) => (UNITS.includes(w) ? UNITS.indexOf(w) : ORD.indexOf(w))
const SMALL = new Set(['the', 'of', 'a', 'an', 'and', 'st', 'nd', 'rd', 'th'])  // dropped or added freely by Whisper
const norm = (t) => t.toLowerCase().replace(/[-–]/g, ' ')
  .replace(/twenty twenty (\w+)/g, (m, n) => (num(n) >= 0 ? `20${20 + num(n)}` : m))
  .replace(/\b(twenty|thirty) (\w+)/g, (m, tens, n) => (num(n) > 0 ? String((tens === 'twenty' ? 20 : 30) + num(n)) : m))
  .replace(/\b(\d+)(st|nd|rd|th)\b/g, '$1')
  .replace(/\b[a-z]+\b/g, (w) => (num(w) > 0 ? String(num(w)) : w))
  .replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim()
const words = (t) => norm(t).split(' ').filter((w) => w && !SMALL.has(w))

const { NARRATION } = await import(join(APP, 'src/demo/script.ts'))
const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7).split(',')
const manifest = JSON.parse(readFileSync(join(OUT, 'manifest.json'), 'utf8'))
const env = { ...process.env, PATH: `${VENV}/bin:${process.env.PATH}` }
const py = `import json,sys,mlx_whisper
for p in sys.argv[1:]:
  print(json.dumps({"p":p,"t":mlx_whisper.transcribe(p,path_or_hf_repo="${WHISPER}",language="en")["text"]}))`

const lines = NARRATION.filter(({ id }) => (!only || only.includes(id)) && existsSync(join(OUT, `${id}.mp3`)))
const out = execFileSync(join(VENV, 'bin/python'), ['-c', py, ...lines.map(({ id }) => join(OUT, `${id}.mp3`))], { env, encoding: 'utf8', maxBuffer: 64 << 20 })
const heard = Object.fromEntries(out.trim().split('\n').map((l) => JSON.parse(l)).map(({ p, t }) => [p, t]))

const msPerChar = lines.reduce((a, { id }) => a + manifest[id].durationMs / manifest[id].chars, 0) / lines.length
const report = []
for (const { id, subtitle } of lines) {
  // Map same-sound spellings back to the real name before comparing.
  const transcript = Object.entries(HEARD_AS).reduce((t, [name, alts]) =>
    alts.reduce((u, alt) => u.replace(new RegExp(alt, 'gi'), name), t), heard[join(OUT, `${id}.mp3`)])
  const got = new Set(words(transcript))
  const missing = words(subtitle).filter((w) => !got.has(w))
  const names = [...new Set([...WATCH.filter((n) => subtitle.includes(n)),
    ...(subtitle.match(/\b[A-Z][a-zA-Z]+(?:\s[A-Z][a-zA-Z]+)*|\b[A-Z]{2,}\b/g) ?? []).filter((n) => !IGNORE.has(n))])]
  const misheard = names.filter((n) => !norm(transcript).includes(norm(n)))
  const pace = manifest[id].durationMs / manifest[id].chars / msPerChar
  const ok = (missing.length === 0 && misheard.length === 0) || id in ACCEPTED
  report.push({ id, ok, subtitle, transcript: transcript.trim(), missing, misheard, pace: +pace.toFixed(2) })
  if (!ok) console.log(`✗ ${id}\n   said:  ${subtitle}\n   heard: ${transcript.trim()}\n   ${misheard.length ? `names: ${misheard.join(', ')}  ` : ''}${missing.length ? `missing: ${missing.join(' ')}` : ''}`)
  else if (Math.abs(pace - 1) > 0.25) console.log(`~ ${id} pace ${pace.toFixed(2)}x normal: listen to it`)
}
writeFileSync(REPORT, JSON.stringify(report, null, 2) + '\n')
const bad = report.filter((r) => !r.ok)
console.log(`\n${report.length - bad.length}/${report.length} lines pass. Fix failures in SPOKEN (respell), re-render, re-run.`)
process.exit(bad.length ? 1 : 0)
```
`scripts/spoken.mjs`, shared by the generator (§12.9a) and the checker:
```js
/** Literal respellings for the voice. Subtitles keep the real spelling. */
export const SPOKEN = [
  [/Chalo/g, 'Chalow'],
  [/Hussain Sagar/g, 'Husain Saagar'],
  // [/August's/g, "[August's](/ˈɔɡəsts/)"],  // inline phonemes only when no respelling works
]
export const spoken = (text) => SPOKEN.reduce((t, [from, to]) => t.replace(from, to), text)
```

### 12.10 PWA update policy (pure, unit-testable)
```ts
export const IDLE_MS = 60_000
export function canApplyUpdate(env: { isTourRunning(): boolean; isHidden(): boolean; now(): number; lastInputAt(): number }) {
  if (env.isTourRunning()) return false
  return env.isHidden() || env.now() - env.lastInputAt() > IDLE_MS
}
// isTourRunning = () => document.querySelector('[data-autopilot-ui]')?.getAttribute('data-autopilot-state') === 'running'
// vite-plugin-pwa: registerType 'prompt'; onNeedRefresh → pending; check on a timer and on visibilitychange → updateSW(true).
```

### 12.11 `public/sw-range.js` (Safari audio from the precache)
```js
self.addEventListener('fetch', (event) => {
  const req = event.request, range = req.headers.get('range')
  if (req.method !== 'GET' || !range) return
  const url = new URL(req.url)
  if (url.origin !== self.location.origin || !url.pathname.endsWith('.mp3')) return
  event.stopImmediatePropagation()
  event.respondWith((async () => {
    const cached = await caches.match(url.pathname, { ignoreSearch: true })
    if (!cached) return fetch(req)
    const blob = await cached.blob(), size = blob.size
    const m = /^bytes=(\d*)-(\d*)$/.exec(range.trim())
    let start = m && m[1] ? Number(m[1]) : 0, end = m && m[2] ? Number(m[2]) : size - 1
    if (m && !m[1] && m[2]) { start = Math.max(0, size - Number(m[2])); end = size - 1 }
    end = Math.min(end, size - 1)
    if (!m || start > end) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } })
    return new Response(blob.slice(start, end + 1), { status: 206, statusText: 'Partial Content', headers: {
      'Content-Type': cached.headers.get('Content-Type') || 'audio/mpeg', 'Content-Length': String(end - start + 1),
      'Content-Range': `bytes ${start}-${end}/${size}`, 'Accept-Ranges': 'bytes' } })
  })())
})
// workbox: { importScripts: ['/sw-range.js'], globPatterns: ['**/*.{js,css,html,svg,png,webp,woff2,json,mp3}'], maximumFileSizeToCacheInBytes: 6 * 1024 * 1024 }
```

---

## 13. Dependencies

| Package | Purpose |
|---|---|
| `motion` (Framer Motion v11+; `motion/react`) | Springs for the cursor, spotlight, dock, cards; `useMotionValue`, `animate`, `AnimatePresence`, `useReducedMotion` |
| `react-router` (v6.4+/v7) | `useNavigate`, `useLocation` |
| `lucide-react` | Control icons |
| `@playwright/test` | E2E harness, thumbnail capture |
| `vitest` + `jsdom` | Unit tests |
| `vite-plugin-pwa` (optional) | Offline precache |
| `cwebp` (CLI) | Thumbnail encoding |
| Kokoro-82M + `mlx-audio`, `misaki[en]`, `ffmpeg` | Default narration, rendered locally (§7) |
| `mlx-whisper` (optional) | Transcribes clips back to check for dropped words |
| ElevenLabs API (optional) | Paid narration voices (`ELEVENLABS_API_KEY`) |

Browser APIs: `MutationObserver`, `requestAnimationFrame`, `HTMLAudioElement`, `speechSynthesis`, `PointerEvent`, `elementFromPoint`, `ResizeObserver`, `matchMedia`.

Other frameworks: `runner.ts`, `narrator.ts`, `dockEdge`, the narration script and the harness are framework-free. Port the controller (§12.5) as a store or class; the only React-specific parts are state setters and motion values.

---

## 14. The Prompt Kit (drop-in)

Use these with Claude Code (or any coding agent) in the target repo. **Copy this file into the repo first** (e.g. `docs/features/guided-demo-autopilot.md`) so every prompt can reference it. Run them in order; each ends at a verifiable checkpoint. Prompt 0 alone does the whole build when the app is small; for a large app, run 1–8 one at a time. For the story, run 2A → 2B → 2 → 2C for each audience; 2D re-cuts an existing tour for a new one.

### Prompt 0 · Whole build in one go
```
Read docs/features/guided-demo-autopilot.md end to end. Build that feature in this app exactly as specified:
the self-driving narrated tour with cursor, spotlight, subtitle dock, controls, chapters, deep links,
autoplay-safe narration (pre-recorded MP3 → speech → timer), unit tests and the Playwright e2e harness.

Context you must gather first (don't ask me unless truly ambiguous):
- the app's framework, router, state store, styling system and brand colours (match them in the overlay);
- the main user journey a buyer should see in ~4–5 minutes (read README, docs/, notes/, any demo or sales
  script; if none exists, propose one: 8–10 chapters, 35–50 steps, ending on the strongest outcome);
- the vocabulary customers use (transcripts, notes); use their words in the lines;
- who the audience is: if I named one, build the audience brief and story spine (§4.4, Prompts 2A–2B)
  before writing any line; if not, ask me once, then default to the economic buyer.

Then work in this order, committing after each stage and running the checks named in the spec:
1. Host-app readiness (§8): data-demo ids, deterministic reset(), fixed demo clock, store actions for
   chapter prepare(), Escape closes overlays, exiting pages ignore taps.
2. src/demo/types.ts, runner.ts, narrator.ts, start.ts copied from §12 (adapt names only) + runner.test.ts.
3. The script(s) (§4) with NARRATION and CHAPTER_META exports. Follow §4.3 for every line and the §4.4
   story spine for the chapter order; run the table read (Prompt 2C) before generating any audio.
4. Autopilot.tsx controller (§5, §12.5) + overlay (Spotlight, Cursor, SubtitleDock with dockEdge, Splash,
   EndCard, ChapterOverview, UpNextCard, ProgressRail, NarratorMenu) + dock.test.ts. Mount it once in the
   app shell; add "Play guided demo" to the user menu (calls startGuidedDemo() inside the click).
5. scripts/gen-narration.mjs (§12.9). If ELEVENLABS_API_KEY is available, generate one voice; otherwise
   leave the browser-voice fallback working and tell me the command to run.
6. scripts/autopilot-e2e.mjs (§9.3) against `vite preview`; iterate on the script/app until it passes on
   desktop 1180×820 and phone 390×844: no skipped steps, targets ≤1.5 s, line gaps ≤1.2 s, every chapter
   jump completes, autoplay case passes.
7. scripts/capture-thumbs.mjs (§9.5) for the chapter thumbnails.
8. (If the app is a PWA) §10: precache mp3, sw-range.js, never reload mid-tour.

Respect every item in §11 (Lessons learned). Report the measured tour length, the step count, any steps
you had to skip or mark deliberate (with reasons), and the e2e summary.
```

### Prompt 1 · Readiness audit and instrumentation
```
Read docs/features/guided-demo-autopilot.md §8 and §11. Audit this app for autopilot readiness and fix the gaps:
- add data-demo="..." to every element the demo journey touches (list them as a table: page, element,
  id, why); nav items as data-demo="nav-<section>" in BOTH the desktop nav and the phone nav/More menu;
- a deterministic seed + store reset(); a fixed demo clock (anchor + time since load) used everywhere a
  date or relative time is displayed (add a test that greps for new Date()/Date.now() outside the clock);
- store actions for every state change the tour performs, so chapters can fast-forward without DOM clicks;
- overlays/sheets close on a window Escape keydown; exiting route pages ignore pointer events;
- any in-app "AI is working" animation shows visible step-by-step progress for its whole duration.
Don't build the tour yet. Run the existing tests and show me the table.
```

### Prompt 2A · Audience brief (run before writing any line)
```
Read docs/features/guided-demo-autopilot.md §4.4. The audience for this tour is: <ROLE + COMPANY, e.g.
"the CFO of Northwind Distribution, watching alone on a link the CEO forwarded">.

Build the audience brief as docs/demo/<audience>-brief.md using the table in §4.4 (Who, Job to be done,
Pain today, Trigger, Their words, Objections, What "yes" looks like, Time budget, Avoid).
Sources: <transcripts / emails / CRM notes / their website / LinkedIn / our proposal: paths or pastes>.
- Quote their words verbatim with the source (file + line, or meeting + date). Prefer the audience's own
  words over our marketing words.
- Every claim needs a source; anything you infer is marked ASSUMPTION.
- Rank their top 3 pains and top 3 objections by how much they'd change the decision.
- Pick the protagonist case (§4.4 step 2) from the app's seed data that best shows their top pain being
  solved. If none fits, propose the seed record to add (deterministic, with on-screen numbers).
Finish with a 2-sentence "If they remember one thing" statement. Don't write the script yet.
```

### Prompt 2B · Story spine and chapter plan
```
Read docs/features/guided-demo-autopilot.md §4.4 and docs/demo/<audience>-brief.md.
Design the story for this audience before any line is written.

1. Give me 3 different story angles in 2-3 sentences each (for example: "a day in their life", "one deal,
   end to end", "before / after month-end", "the audit question they dread"). Pick the strongest one for
   this brief and say why, in one line.
2. For that angle, fill the story spine (Hook, Stakes, The turn, Rising proof ×2-3, Guardrail,
   Resolution, Close). For each beat: the screen(s) and data-demo targets that show it, the brief field
   it serves (pain / KPI / objection / "yes"), and a draft headline line.
3. Turn it into a chapter plan ordered by this audience's priorities: chapter title (their words, not
   our menu names), beat, steps, estimated seconds. Total within their time budget (~150 spoken words per
   minute + click time). List the app features you deliberately left out and why.
4. Write the hook line and the closing callback line first, as a pair, so the ending pays off the opening.
5. Follow §4.5: welcome, problem, big picture, cast, journey, payoff, close. Write a spoken line for every
   title card, and say what a stranger will understand after 30 seconds (what it is, why it matters, who
   we're following).
Show the spine and chapter plan as tables. Don't write the full script yet.
```

### Prompt 2 · Write the script (the talk track)
```
Read docs/features/guided-demo-autopilot.md §4 (especially §4.3 and §4.4). Write src/demo/<audience>.ts:
the guided tour for <AUDIENCE, e.g. "the CFO evaluating us">, within the brief's time budget (default
about 4–5 minutes at 1×, 8–10 chapters, 35–50 steps).

Inputs: docs/demo/<audience>-brief.md and the story spine + chapter plan from Prompts 2A–2B (run them
first if they don't exist), plus <the demo script / journey / transcript excerpts, or point to files>.
Follow the spine's chapter order; open with the agreed hook line and end with its callback.
Rules: one idea per step, ≤22 words, spoken English, the customer's own phrases verbatim where possible,
outcomes not UI instructions, concrete on-screen numbers, name the human approval wherever AI acts,
the line must be true *while* its click happens. Every target uses data-demo ids from Prompt 1 with a
findText fallback; nav steps use nav() + timeoutMs 700 + fallbackRoute; long in-app animations get
deliberate + timeoutMs 9000 + dwellMs 1000; the finale has dwellMs 3500.
Export DEMO_SCRIPT, NARRATION and CHAPTER_META (type-only imports so Node can import the file).
Then print the script as a table (chapter, id, action, target, words, line) and the estimateDurationMs total.
```

### Prompt 2C · Table read (critique, then tighten)
```
Read src/demo/<audience>.ts (or the draft lines), docs/demo/<audience>-brief.md and §4.3-§4.4.
Do a table read as this audience: you are <ROLE>, sceptical, short on time, seeing this for the first time.

For every line, score 1-5 on: clear to them, matters to them (which brief field?), specific (a real
number or name on screen?), sounds human spoken aloud, true while its click happens. Then:
- flag jargon they wouldn't use, claims without a source, features with no "so what" for them, lines
  that describe what's already visible, and any number not on screen or in the sources;
- list where their top 3 objections are answered (step ids); if one isn't, add or change a step;
- check the arc: is there a clear hook, an aha by ~30 s, rising proof, a guardrail and a callback
  ending? Where would they stop watching? Fix that spot first.
Rewrite the weak lines (keep step ids unless the step's meaning changed), cut steps that don't earn
their time, and show a before/after table plus the new total duration. Only after I approve, regenerate
narration for the changed lines.
```

### Prompt 2D · Re-cut the tour for another audience
```
We have a working tour for <AUDIENCE A> (src/demo/<a>.ts). Make a variant for <AUDIENCE B>.
Follow §4.4: build B's brief (Prompt 2A), then the spine (Prompt 2B), then the script, then the table
read (Prompt 2C).
Reuse the shared step builders (targets, actions, timing); change the lines, the chapter order, chapter
titles and the protagonist case where B cares about something else. Prefix B's step ids with "<b>-" so
it gets its own audio; export it as a separate tour selectable with &tour=<b>; add it to the splash tabs.
Show a side-by-side table of the same screens with A's line and B's line, then run the e2e for both
tours and generate narration only for B.
```

### Prompt 3 · Engine and overlay
```
Implement the controller and overlay from docs/features/guided-demo-autopilot.md §5, §6 and §12.5–12.8,
matching this app's design system (fonts, colours, radii) for the dock, cursor, cards and splash.
Requirements: the async step loop with AbortController and a `live` ref; page settling (§5.2) using the
router's location; narration fallback chain with word reveal and a blocked-autoplay path; curved spring
cursor; giant-box-shadow spotlight tracked every frame; scroll comfort zone; dockEdge with SETTLE_PAD and
the 750 ms hold; pause on trusted input only; Space/k, ←/→, Esc; chapter overview with cold jumps via
prepare(); up-next countdown; 1×/1.25×; voice menu persisted; deep links (?play_demo=true&tour=&chapter=
&speed=&voice=&mute=1, ?demo=1 splash; strip params after start); data-autopilot-* attributes and
window.__autopilotLog. Mount once in the app shell; add "Play guided demo" to the user menu.
Add runner.test.ts and dock.test.ts from §9.4. Run the unit tests and play the tour once in a browser.
```

### Prompt 4 · Narration audio
```
Create scripts/gen-narration-kokoro.mjs from docs/features/guided-demo-autopilot.md §7 and §12.9a, with
Kokoro af_heart as the default narrator (label it "Heart"). Generate every line. Then:
1. Scan the script with Kokoro's phonemiser and list unknown words; fix them in the SPOKEN map.
2. Transcribe every clip back with Whisper and diff it against the script; report anything dropped or misread.
3. Add a unit test that every NARRATION id has an mp3 and a manifest entry.
4. Report audio minutes, and play the first chapter in a browser to confirm the subtitles track the voice.
Tell me which words need a human ear. Only if I name a paid voice, add scripts/gen-narration.mjs (§12.9).
```

### Prompt 5 · Chapters, thumbnails and a second tour
```
Using docs/features/guided-demo-autopilot.md §5.9–5.11 and §9.5:
- write chapters.ts with a prepare() per chapter that fast-forwards from a clean reset using store actions
  (the chapter's own key action must still be pending, because that's what it shows);
- add capture-thumbs.mjs and generate public/demo/thumbs/<chapter>.webp;
- (optional) add a second tour "<NAME>" that follows one record across personas <LIST>, with a seat title
  card per switch (persona BEFORE navigation), its own NARRATION and CHAPTER_META, and generate its audio.
Verify every chapter of every tour plays correctly when jumped to cold.
```

### Prompt 6 · E2E harness and the tuning loop
```
Create scripts/autopilot-e2e.mjs per docs/features/guided-demo-autopilot.md §9.3 (Playwright, against
`npm run build && vite preview`, never the dev server). Cases: tour (desktop 1180×820, phone 390×844,
speed 2, muted), jump (every chapter), autoplay (--autoplay-policy=document-user-activation-required:
pill shows, one tap starts audio without pausing), audio (default voice unmuted, files 200, duration>0),
for each tour. Print gaps (max, p95, anything >1.2 s within a chapter fails), slow targets (>1.5 s,
except deliberate), skipped steps, console errors; save screenshots and e2e-summary.txt.
Then loop: run it, fix the root cause of every failure in the app or the script (not by loosening
thresholds), rerun, until all PASS on both sizes. Report the final summary and measured durations.
```

### Prompt 7 · Offline / live-presentation hardening (PWA apps)
```
Apply docs/features/guided-demo-autopilot.md §10 and §12.10–12.11: precache all assets including the mp3s,
import sw-range.js ahead of Workbox, registerType 'prompt' with the pure canApplyUpdate policy (unit-tested)
so an update never reloads during a running tour. Write a check script that loads once, goes offline,
reloads and plays the tour with audio; and one that publishes an update mid-tour and asserts no reload.
Add a "before you present" checklist to the README (install to the home screen, open twice, reset inside
the app, airplane-mode audio test).
```

### Prompt 8 · Polish review (run after any UI change)
```
Play both tours at 1× with sound on an iPhone-sized (390×844), an iPad-sized (1024×1366) and a laptop
(1440×900) viewport. For every step, check against docs/features/guided-demo-autopilot.md §11: the dock
never covers the target or its heading (including while the ring settles), the cursor never sits on the
dock, nothing is clicked on a page that is leaving, the spotlight drops when a sheet opens on top, no
sideways scrolling on the phone, no dead air >1.2 s, the subtitle matches what's on screen (numbers,
names, dates). List each issue with step id, viewport and a screenshot; fix them; rerun the e2e.
```

### Prompt 9 · Keep it in sync (whenever a screen or a line changes)
```
I changed <screens / lines>. Update the demo: fix any data-demo ids or targets the change broke, edit the
affected subtitles, regenerate only the changed narration (gen-narration.mjs, hash-based), recapture the
thumbnails for affected chapters, update chapter prepare() if the state flow changed, and rerun the e2e
for both tours. Don't rename step ids unless the step's meaning changed (ids are audio filenames).
```

### Prompt 10 · Publish, track and health-check (run after the tour is built and narrated)
```
Publish the showpilot per docs/features/guided-demo-autopilot.md §16. Work through these in order and
stop at the first failure:
1. Hosting: its own Worker with static assets on <name>.<our-domain>; use a route (not custom_domain)
   if the zone is at its custom-domain cap; confirm the name returns 522 before deploying. Noindex on all
   three layers (X-Robots-Tag header, robots.txt Disallow with the preview-bot allow-list, meta tag on
   every page including /flow/). A 1200x630 og.png and og:/twitter: tags on every page.
2. Repo: a new private <project>-showpilot repo (never the product repo); add the standing collaborators
   with push access; no secrets committed.
3. Tracker: add the t.js tag with data-sp="<catalog id>" before </body> on the tour page and /flow/.
   Confirm the embed shim (§16.5) is appended to the engine and the showpilot:step/finish events fire.
4. Live-URL QA with Playwright at 1440x900 and 390x844 (§16.6): Play starts sound; audio at step 1 and
   after an arrow-key jump; the tour completes; every highlight sits on its target (look at the
   screenshots); no console errors; no horizontal scroll at 390 px on the landing page, in the tour and
   on /flow/; noindex header; tracker tag; og.png 200. Also test Play at 768 and 1280 with a real click.
5. Voice: Indian audience = the Indian-English voice, otherwise Kokoro af_heart; rendered serially under
   the shared lock. Run the listen-through pass (transcribe every clip, respell the spoken text only) and
   the mobile-layout pass for any desktop-console step.
6. Portal: POST the catalog entry (id, a 1-2 sentence salesperson summary, anonymised client, industry,
   region, capabilities, length, voice, date, repo, 640 px webp thumb from step 1). Confirm 200 and that the
   thumb loads. Note the access policy (open under 14 days, email request after) when you hand out the link.
7. Share only the plain URL, never ?play_demo=true. Add the showpilot to the health monitor's catalog and
   run it once: Play button found, audio <= 6 s, step 2 <= 30 s, tracker found, console clean.
Report each check pass/fail with the evidence (URL, screenshot path, status code).
```

---

## 15. Porting Checklist

- [ ] **Host readiness:** `data-demo` ids, deterministic `reset()`, fixed demo clock, store actions for handoffs, Escape closes overlays, exiting pages ignore taps, visible progress during in-app animations (§8)
- [ ] **Core:** `types.ts`, `runner.ts`, `narrator.ts`, `start.ts` (§12.1–12.4) + `runner.test.ts`
- [ ] **Story:** audience brief, protagonist case and story spine written and sourced; chapters ordered by the audience's priorities; opens with welcome, problem, big picture and cast; every title card is spoken; cold-open test passed (§4.4–4.5, Prompts 2A–2B)
- [ ] **Script:** steps with ids/chapters/targets/lines; `NARRATION` + `CHAPTER_META`; lines follow §4.3; table read done (Prompt 2C)
- [ ] **Controller:** async loop + AbortController + `live` ref; seat → route → page settle → target → **narrate first** → scroll → glide → click → await line → dwell (§2.2, §12.5)
- [ ] **Audio check:** voice chosen for the audience; `check-narration.mjs` passes on every line (transcribed locally, names heard exactly, respellings in `SPOKEN`, subtitles unchanged); one full listen (§7.1, §12.9b)
- [ ] **Narration chain:** MP3 → speech → timer; synchronous unlock in the click; blocked-autoplay path with "Tap for sound" and gesture consumption; word reveal; preload next
- [ ] **Overlay:** Spotlight (box-shadow hole, rAF tracking, drop when covered), Cursor (Bézier spring, halo, ripple), SubtitleDock (dockEdge + SETTLE_PAD + hold), progress rail, controls with auto-hide, Splash, EndCard, ChapterOverview, UpNext, SeatCard
- [ ] **Input:** pause on trusted input only; Space/k, ←/→, Esc; Resume restores seat and page; Next performs the pending click
- [ ] **Chapters:** `prepare()` cold jumps; thumbnails; up-next countdown; multi-persona seat cards (persona before route); exit to the primary seat
- [ ] **Deep links:** `?play_demo=true&tour&chapter&speed&voice&mute`, `?demo=1`; strip params after start
- [ ] **Audio:** `gen-narration-kokoro.mjs` with `af_heart` (hash manifest, durations, `SPOKEN` fixes, clips transcribed back); a test that every step has audio for every voice
- [ ] **Observability:** `data-autopilot-*` attributes, `window.__autopilotLog`
- [ ] **E2E:** tour / jump-every-chapter / autoplay / audio on desktop + phone, on `vite preview`; gaps ≤1.2 s, targets ≤1.5 s, no skips
- [ ] **(PWA)** precache mp3, `sw-range.js`, no reload mid-tour, offline check
- [ ] **Accessibility:** reduced motion, Esc, `aria-live` dock, 44 px controls

### Acceptance criteria (copy into the PR)
1. "Play guided demo" from the user menu starts with sound on iOS Safari, Android Chrome and desktop Chrome/Safari/Arc.
2. `/?play_demo=true` starts within 2 s with no tap; if sound is blocked, the pill shows and one tap enables it without pausing or clicking the app.
3. Both tours finish on phone and desktop with **0 skipped steps, 0 console errors, max line gap ≤1.2 s** (excluding deliberate and chapter transitions).
4. Every chapter plays correctly when jumped to cold.
5. Any tap pauses; Resume continues on the same step, seat and page; Esc exits and returns the app to the primary persona.
6. The subtitle dock never covers the spotlit target or its heading; the cursor never sits on the dock.
7. (PWA) Works in airplane mode after two launches; an app update never reloads during a running tour.

---

## 16. Publishing and Operating a Showpilot

A showpilot is a static page plus audio, so "done" means something specific: the live URL plays with sound, nobody can index it, and we find out the day it breaks. These rules come from shipping about 50 of them in one week. Each one cost a fix round.

### 16.1 Hosting
- **One Worker per showpilot** with static assets, on its own host (`<name>.example.app`). One host per client, so a client never sees another client's work.
- **Routes, not custom domains, when the zone is near its custom-domain cap.** Ours sat at 100. Use `"routes": [{ "pattern": "<name>.example.app/*", "zone_name": "example.app" }]` plus a proxied wildcard DNS record, so a new host needs no DNS change.
- **Check the name is free first:** `curl -s -o /dev/null -w "%{http_code}" https://<name>.example.app/` must print **522** (wildcard resolves, nothing serves it). Anything else means the name is taken. A new route takes up to 60 s to go live and answers 522 until then; don't "fix" it.
- **Noindex on three layers**, because each one fails alone: an `X-Robots-Tag: noindex, nofollow` header on every response (Worker plus `_headers`), a `robots.txt` with `Disallow: /` that still allows the link-preview bots (WhatsApp, Slack, LinkedIn, iMessage), and `<meta name="robots" content="noindex,nofollow">` in every HTML page, including `/flow/`.
- **Link preview:** a 1200×630 `og.png` plus `og:title/description/image(+width/height)` and `twitter:card` tags on the tour page, the landing page and `/flow/`. Verify with `curl`, not by eye.
- **Repo:** a new private repo named `<project>-showpilot` with the real project name. Never push showpilot code into the product's own repo: it ships with the product's deploys, leaks to people who have product access but shouldn't see the demo, and a deploy from the wrong folder publishes other people's work in progress. Add the standing collaborators with push access (`gh api -X PUT repos/<org>/<repo>/collaborators/<user> -f permission=push`).
- **Never commit secrets** (photo API keys, ingest tokens). Keep them in the keychain and read them at run time.

### 16.2 The tracker tag and the portal
- **Tracker.** Before `</body>` on the tour page and on `/flow/`: `<script src="https://<portal>/t.js" data-sp="<catalog id>" defer></script>`. It records opens, plays, completion, step drop-off, time per step and the (truncated) viewer, and it applies the access policy below. It reads the engine's `showpilot:step` / `showpilot:finish` window events (§16.5), or falls back to the dock DOM and `window.__tourStep`. Retrofitting old repos stalls on dirty working trees and repos with no remote, so make the tag part of the kit, not an afterthought.
- **Portal ingest.** After the live QA passes, `POST /api/ingest/showpilot` with a bearer token from the keychain. The body is a catalog entry:
  - `id` (stable, anonymised, e.g. `farm-operations-erp`), `title`, `url`, `flow_url`;
  - `summary`: one or two sentences **written for a salesperson** ("what it shows, who it is for"), not a feature list;
  - `client`: an anonymised descriptor ("Farm-to-kitchen food business, India"); `brand`; `industry`; `region`; `capabilities`; `length` ("18 steps, about 3.9 min"); `voice`; `date`; `repo`; `partner` (null unless built for one);
  - `thumbnail_b64` + `thumbnail_type`: a 640 px wide webp cut from the step-1 screenshot.
  
  URLs must be https on the company's own host pattern. A git-defined entry with the same id or URL wins and the ingest is acknowledged as "shadowed". Re-ingesting the same id updates it, so re-ingest after every content change. Confirm a 200 and that `/thumbs/<id>.webp` loads.
- **Access policy** (per showpilot, enforced by the portal): Open, Email request (name, email, company; unlocks at once, logged, alerted), Email code, Approved emails only, Hidden. The default follows the catalog date: **under 14 days Open, 14 days or older Email request.** So a showpilot you hand to a prospect a month later asks them for an email once. Say so when you share the link. The on-site gate is client-side (a deterrent, not security); the portal routes are the enforced part.
- **Client-safe and partner tags.** Only entries marked client-safe leave the building. A partner sees only showpilots tagged to it; untagged means internal. Partner portals can be reached by path or by `<partner>-portal` subdomain and are re-branded server-side. Entries are pulled into packs (slide collections); a pack can't be shared while any slide in it is not client-safe, and share links expire after 14 days.

### 16.3 Sharing links
- **Share the plain URL.** Never `?play_demo=true`: the browser blocks audio on auto-start, so the viewer sees a silent tour and decides it is broken. `?play_demo=true` is for our own tests and for in-app launches that already have a user click (§2.1).
- The viewer must click "Play demo (with sound)". That click unlocks audio. A shared showpilot has **no "Tap for sound" fallback and no silent mode**; §11 lessons 3 and 4 still apply to the engine, but the product rule is: no click, no tour.
- Give the Play button a real label ("Play demo (with sound)"). A button called "Watch the demo" works for people, but check the monitor's wording list (§16.7).
- Quote times in the viewer's clock, not yours, when you promise "by tonight".

### 16.4 Voice, rendering and the two passes
- **Voice by audience.** Indian audiences: the cloned Indian-English voice ("Q", Pocket TTS). Everything else: Kokoro `af_heart` (US) or `bf_emma` (UK). Australian: an AU neural voice. Check that a voice exists for the region before promising it.
- **Render serially under one shared lock.** Local TTS is heavy and the voice is stochastic, so parallel renders from several agents compete for the machine. Take a lock directory (`/tmp/<fleet>-tts.lock`) before rendering, release it in a `finally`, never steal a lock younger than 30 minutes, and never kill another job's process. A file `flock` blocked other renderers; a directory lock with a stale-age check did not.
- **Listen-through pass.** Transcribe every clip with the strongest local model, compare to the subtitle word by word, and keep only real pronunciation errors (not "catalog/catalogue"). Respell the **spoken** text only; subtitles stay correct. Re-transcribe to confirm. In the first sweep most tours had one to three errors: acronyms ("AI" heard as "I"; "APIs" as "APs"), brand names, Indian first names (§7.2), and sentence-initial short words (lesson 28). The brand name needs one respelling per voice; record it in a shared pronunciation file so the next build starts with it.
- **Mobile-layout pass.** A desktop-console step shrunk to 30% at 390 px is unreadable. Re-flow the console at viewport width below 820 px (sidebar to a top strip, one card per row, tables as cards, charts full width, the highlighted panel scrolled to the top at 14 px or more), keep the desktop layout untouched above 900 px, and compare 1440 px screenshots before and after. Phone-mockup steps are fine as they are.

### 16.5 Embedding handshake (parent page ↔ player)
Embed the **player URL** (the page that calls `Tour.start`, e.g. `/3d/tour/?v=manufacturing`), never a marketing page. Every message carries `ns: "showpilot"`. The engine ends with an additive shim (a few dozen lines, no dependencies); standalone viewers see no change.

| Direction | type | Fields | Meaning |
|---|---|---|---|
| player → parent | `ready` | `n` | Player loaded; `n` = step count |
| player → parent | `step` | `index` (0-based), `n`, `id`, `title` | A step started |
| player → parent | `finish` | `n` | Tour completed |
| parent → player | `hello` | | Player replies `ready`; retry until it does, the player may load late |
| parent → player | `play` / `pause` | | Drive playback |
| parent → player | `goto` | `index` | Jump to a step, restarting its audio |

- The player accepts only messages whose `source` is `window.parent` and whose origin matches the company's own host pattern. Everything else is ignored.
- Messages are only posted when `window.parent !== window`. Always, embedded or not, the player also fires window `CustomEvent`s `showpilot:step` and `showpilot:finish` (the tracker listens to these).
- **Sound still needs one click inside the iframe.** The parent's click cannot unlock the child's audio, so keep the in-frame audio-gate card.
- Hand-rolled engine? Append the shim after the final `})();` and test with a parent that logs what it receives.

### 16.6 Live-URL QA checklist (run on the live URL, not localhost)
- [ ] Click Play: **sound starts** (not just a dock).
- [ ] **Audio at step 1**, and **audio after an arrow-key jump** (→, then ←).
- [ ] The tour **completes** and the end card shows.
- [ ] **Highlights sit on their targets** (screenshot every step and look at it).
- [ ] **No console errors** across the whole run.
- [ ] **No horizontal scroll at 390 px** on the landing page, during the tour and on `/flow/`.
- [ ] `curl -sI` shows `X-Robots-Tag: noindex`; `robots.txt` has the allow-list; the meta tag is present.
- [ ] The **tracker tag** is in the HTML of the tour page and of `/flow/`.
- [ ] `og.png` returns 200 at 1200×630 and the `og:`/`twitter:` tags are present.
- [ ] Screenshots saved to `shots/` (step 1 doubles as the portal thumbnail).

### 16.7 The daily health monitor
A scheduled job (we run it at 05:30 local, concurrency 3, nice 15) loads every catalog entry in headless Chromium at 1280×800 and checks, in order: HTTP 200 within 5 s plus the noindex header; `og.png`; `/flow/`; a Play button; **audio within 6 s of clicking Play**; **step 2 within 30 s**; the tracker tag; no console errors. Lighthouse mobile runs weekly and flags a score under 80. Results are `pass`, `FAIL`, or `recheck` (failed once, passed on retry, or the entry is not live yet). It diffs against the last report and posts only **new** failures to chat.

The first run produced 20 rechecks; 6 were the monitor's own mistakes. Play-button detection rules that came out of it:
- **Menu buttons rank last.** A top-bar "Tours" or "Play" menu has `aria-haspopup`/`aria-expanded` or sits in `nav`/`header`; it matches the word "play" and sends the monitor into a menu. Score by id (`#playDemo`) first, then "demo/guided/walkthrough/tour" wording, then generic "play/watch", and add a penalty to anything menu-like.
- **Recognise real wording.** "Watch the demo", "Watch the tour", "Take the tour", "Start the demo", "Guided walkthrough" all count; "Pause", "Replay", "Skip", "Playground" do not.
- **Hub landing pages need click-through.** Some hosts open on a hub whose first button ("Watch the tour") navigates to the real tour page. Re-rank candidates after each click (up to four rounds) and only fail if none starts audio.
- **A dead first button is not a failure** if the second one works; try the candidates in rank order.
- **Some engines have no dock counter.** Don't wait for "2 / 18"; also accept a step event, or two different audio sources, as proof that step 2 started.
- A real failure the monitor caught that day: the Play button sat under a credit line at 1280 px (§11 lesson 27). It only counts as found if the click is a real one, so don't use a forced click for the final pass.

---

## 17. Narrative and Design Patterns That Worked

Eight kinds of showpilot (~50 tours) settled into a few repeatable shapes. For each: what it is, where it worked (host names are the `sp-*` builds), and when **not** to use it. The shape comes from §4.5; these are the moves inside it.

1. **Hero moment first.** Open on the one scene the audience came to see, then explain the machinery. `sp-catering` opens on the daily kitchen, then jumps to the feast planner (a customer builds a wedding menu from a nine-course template) as the hero; the corporate flows follow. `sp-nutriscan` opens on the scan: one family member at a shop, the camera, the verdict. *Not for* products with no single wow (an ERP back-office): there, a two-sentence problem first works better.
2. **Two-sided tour: customer, then operator.** Walk the consumer app, then switch to the people who run it. `sp-sufalbangla`: citizen app (sign-in, outlet, basket, pickup slot, QR) → outlet staff (orders, scan at pickup) → admin console (centres, outlets, prices that cascade). `sp-tourapp`: traveller app → the tourism board's command centre fed by the same taps. `sp-nutriscan`: consumer → nutritionist portal → admin. Mark the hand-over with a **seat card** (§5.10) ("Now the outlet staff"), and say who is speaking from the second screen. *Not for* single-user tools; a fake second side adds minutes and nothing else.
3. **As-is vs to-be swap, and before/after.** Show today's mess in the same frame the fix will occupy, then swap it live. The briefing site for a utility's data team swaps today's as-is view of the asset register for the to-be view, with a narrated "At a glance" that states the problem, the one-off clean-up, and the steady state before any detail. `sp-hai-farm`'s problem step shows phone calls and spreadsheets, and the same frame later shows the prep sheet that replaced them. *Not for* when the "before" is something the client built; call it "today's process", never "the old system".
4. **Side-by-side views.** Put the two things that explain each other on screen together, so nobody has to remember the first. `sp-hospitality` and the phone-first builds: a phone frame beside the desktop console, with the seat card naming who holds the phone. `sp-tfg` keeps the customer chat and the supervisor's analytics console in one tour, and the same conversation reappears flagged on the console, so the two views tie together. `sp-sufalbangla` near the end: a problem board beside the architecture board, with a **proof strip** under it (tests green, deployed, sources) so the architecture claim is backed by evidence on the same screen. *Not for* narrow phones: stack them below 820 px (§16.4).
5. **Audience variants by URL parameter, with a voice swap.** One console, two stories. The AI-OS demo (`?v=manufacturing|insurance`) shares the opening, swaps a six-step variant chapter (different data, same screens) and shares the finale; a toggle in the controls swaps the narrator between the Indian voice and an American one **and the names in the script with it** (a second clip folder, `audio/us/<id>.mp3`, built from a names table). Build the variant list in data, not in code, and let the unit test fail when any variant lacks a clip for either voice. *Not for* when the variants differ in more than a chapter: that is two showpilots.
6. **The 3D walkthrough variant.** For an abstract product, a second tour (`/3d/tour/`) that moves through a spatial scene (a company as a building, agents as staff) rather than screens, built on the same engine and the same shim, so the web deck can embed either. Keep the console tour as the default; the 3D one is the memorable intro. *Not for* concrete operational products, where the screens are the point; and never make 3D the only path (older phones).
7. **A named-reader briefing.** A tour written for one person, in her words. The briefing for a master-data lead opens "Hi, thanks for sending the four site extracts", quotes her own phrases back (the 50-result "Pump" search), runs her own standard through the data first (what is already 100% right), and ends on the one decision she can say yes to. The audience brief (§4.4) lists words to avoid (blame, commercials, "replaces people") and the single yes. Gate the site and keep costs and commercials off it. *Not for* a reader who will forward it to ten people unedited; use the generic version.
8. **Finale with three value adds.** End on three things that changed, each with its own animated beat: `sp-catering` ("cutoffs enforce themselves, cost per plate is live, …"), `sp-hai-farm` (one live picture from field to outlet, prep sheets without manual maths, every loss costed), `sp-tfg` (answers in seconds, every answer cites a policy, supervisors see risk early). Three is memorable; five is a list. Speak them, animate them, then stop. *Not for* when the true value is one thing: say it once.
9. **The `/flow/` all-screens page.** Every screen of the product in one scroll, with a styled back link to the tour. It is the sales follow-up ("here is everything we showed") and the QA artefact: screens that look wrong in `/flow/` look wrong in the tour. Build it from the same screen functions, never a copy. *Not for* tours whose value is the live interaction (a chat); there, link a transcript instead.
10. **Embedding players in a web deck, with per-slide URLs.** The web deck gives every slide its own URL (`/s/4`), embeds the player URL in an iframe, and listens for `ready/step/finish` to show a live caption and drive `goto` (§16.5). A slide can start at a given step. Keep the iframe one click from sound. *Not for* a printout: provide a still screenshot and a link.
11. **Style presets for consistency.** Pick one named preset per deck or tour and keep it on every screen: `xlri` (cinematic metaphor), `sufal` (warm, community), `tender` (dense, credentials), `composite` (product UI). The style guide site holds tokens and rules; without one, a fleet of 50 drifts into 50 looks. Photos from a stock library with credits, never emoji icons. *Not for* a client with its own brand: use theirs and say so in the brief.
12. **Anonymised product names.** A showpilot made from a client's product will be shown to other prospects, so use a neutral product name ("Investment banking deal platform"), no logo, no staff names, and Quantana branding unless the deal says otherwise. Our own products keep their names. The portal `client` field gets a descriptor, not a name, and the host uses the `sp-` prefix. *Not for* when the client has said, in writing, that they may be named (then record who said it and when).
13. **Illustrative data rules.** Use invented but plausible records: names from the right country, believable amounts, a fixed demo clock (§8). Never copy a real name, email, phone number or amount from a repo's seed data. Keep numbers consistent across steps (the total in step 5 is the sum in step 9). Don't write the word "illustrative" or "mock-up" on the screen; the data being invented is a build rule, not a disclaimer. Never put prices, investors or other clients' tools in anything a client sees.
14. **Build from real code; Lovable only for visuals.** Read the real front-end and API code, mirror its screens, terms and flows, and use design-tool mockups only for palette and polish. Mockups routinely show features that were never built or flows in the wrong order. Where no real repo exists, say so in the notes and keep the story on what the mockups claim, no further.

## 18. Lessons from PB Agrifood showcase (Dec 2026)

Source build: a six-persona agri-trade showpilot (live 7 Dec 2026, branch `showcase-six-personas`). These extend the sections named in each point; nothing above is replaced. Reference code for the client's own build lives in its repo, not here.

1. **Persona journey map** (extends §4.5 and §5.10). Between personas and at the end, show a full-stage timeline: the business journey as numbered steps on a line, each persona's portrait pill over the steps they own, done steps filled, current step highlighted. Done states come from real engine state (selectors over the primary case's records), never from the step index, so a cold jump (§5.9) never shows a false "done". Every workspace also gets a slim footer journey bar ("Journey 3 of 7: <area>", Back and Next in journey order, ending at a control-tower view). Code in that build: `journey.js` (`JSTEPS`, `JPERSONAS`, `journeyDone`), `shell.js journeyBar()`.
2. **Persona portraits** (extends §4.4). One licensed photo per persona (stock with credit, or client-supplied; keep a credits file), cropped to circles on cards, the journey map and the role switcher, larger in the persona's own workspace. A missing file falls back to a neutral placeholder so photos can arrive one at a time. Names are invented and match the client's country (see §17, rule 13).
3. **Voice and language match the client's country** (extends §7). Kokoro stays the default. For a client in a specific country, audition 4-5 regional library voices from ElevenLabs on one real line of the script and let the owner pick; library voices work by id without being added to the account. When the accent changes, the language changes too: that country's spelling and terms, natural business tone, no slang. The API key is read from macOS Keychain (service `elevenlabs`) and never lands in a repo, spec or log.
4. **Narration can't go stale** (extends §5.3 and §11). Play a clip only when `manifest[id].text === caption`; otherwise show the caption silently on a timer. Editing a line can then never play old audio. Re-render only lines whose hash (voice + text) changed.
5. **Speak the client's words from day one** (extends §4.3 and §4.4). Section titles, role names and record-id prefixes come from one config. Keep the main record's noun and the area titles as config and ask for the client's own terms, and the product list from their current system, in discovery. In the PB build a post-demo rename of one noun touched 38 files because it was hard-coded in copy.
6. **Client feedback: one journey, everything visible** (extends §4.4 and §16). When a client sends a list of points, keep the guided story a single end-to-end journey. Narrate the points on that path at the step where they happen; show every other point on screen (field, column, panel, button, tile) so the client sees room for it even if nobody clicks it. Number the points verbatim in the repo (`docs/client-points-<date>.md`) and in the scope sheet's Feedback Log with source, affected modules and status (built and narrated / shown on screen / to discuss).
7. **Demo state hygiene** (extends §8 and §11). Persisted demo state carries a schema number. Bump it whenever seed data or record shapes change, so returning browsers drop stale state instead of breaking.
8. **Before redeploying a client-facing showpilot** (extends §16). Diff the live site against git first and fold any live-only fixes back into git; the PB site had a CSS fix that was never committed and an older brand name. Give the client-facing site its own wrangler config (own Worker name) with no `routes` block, so a deploy never re-binds or steals the domain; the internal preview keeps its own config.

---

<!-- Part of the ShipFactory feature spec library — https://github.com/vishalquantana/shipfactory -->

## About Us

We are [Quantana](https://quantana.com.au), an AI-first design and development agency working with Fortune 500s to build bespoke AI solutions and provide the audit and training needed to ensure success. [Click here to learn more](https://quantana.com.au).

## License

MIT
