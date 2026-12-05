---
name: svg-story
description: Use whenever building any idea list, solution cards, use-case catalogue, problem/solution section, proposal site, explainer, one-pager or deck. Every idea, problem, step or use case gets a small animated SVG "story" (3 scenes, 12s loop, no JS) by default, without being asked. Covers the format, palette, reference file, a screenshot self-check harness and a test that enforces it.
---

# Animated SVG stories are standard

**Default:** every card, idea, problem, use case or step on anything we publish gets a 3-scene animated SVG story. Static icons or text-only cards are a gap to fix, not a nice-to-have. The only exception is when the project owner says otherwise for that project.

## How
1. Write one exemplar story first and check it. Then fan out batches of about 15 stories per subagent (a cheaper model is fine) with the brief below. 70 stories take about 25 min wall-clock across 5 agents.
2. Store files at `public/stories/<id>.svg`. Render them with `<img src="stories/<id>.svg" loading="lazy" alt="How it works: <title>" onerror="this.parentNode.remove()">` in a 16:9 figure at the top of the card.
3. Add a test that every data item has a story file, so new items can't ship without one.
4. Adapt the palette to the project. The rules below use an example palette (navy, paper, sand, green and gold accents); swap in the project's own colours and keep everything else.
5. Serve `public/` locally (e.g. `python3 -m http.server 8765`) and screenshot 3 frames per story with `assets/storyshot.mjs` from this skill's folder. Playwright must be importable, so run it from a folder with `playwright` installed (`npm i -D playwright && npx playwright install chromium`).

# SVG animation story brief (one per card)

Every card gets a tiny animated "story": 3 scenes that show the idea working, in the style of a hand-drawn notebook sketch made clean. Reference file (copy its structure exactly): `assets/reference-story.svg` in this skill's folder.

## Hard rules
- File: `public/stories/<id>.svg`, self-contained, **no JS, no external fonts/images/links**. Under 9 KB.
- `viewBox="0 0 320 180"`, `role="img"`, `<title>` = idea title, `<desc>` = the 3 scenes in plain words (screen-reader text).
- Copy the `<style>` block from the reference verbatim (classes .bg .ln .fl .paper .gr .gd .tx .sm .mono .cap .n .s .s2 .s3 .pulse .walk, the keyframes and the reduced-motion rule). You may add 1–2 extra keyframes of your own.
- Background `<rect class="bg" width="320" height="180" rx="12"/>`. 3 scene groups `<g class="s s1">`, `<g class="s s2">`, `<g class="s s3">` (12 s loop, 4 s each).
- Each scene ends with the numbered caption at the bottom: circle at (22,164) r9 + number, caption text at x=38 y=168, class `cap`, **max ~38 characters** (must fit inside 300px). Plain English, no jargon.
- Drawing area is y 10–148. Keep everything inside x 8–312. Nothing may overlap the caption row.
- Palette only (example; swap per project): navy #14213B (lines, fills), paper #FBFAF6/#fff, sand #ECE7DA, ink-2 #39425A, green #009B3A and gold #FED100 as small accents, warning red #B42318 only for alerts. Lines 2px, round caps.
- People are simple stick figures (circle head r10 + strokes), like the reference. Nurses get a small cap, doctors a small cross badge. No faces, no skin tones, no text on people.
- Scene logic: 1 = the problem moment or trigger, 2 = the thing working, 3 = the outcome for the person. Show the actual UI where there is one (phone message, TV board, dashboard tile, ticket), with real-looking short text, e.g. "You're next", "Room 3", "BP 128/82". Use local names and context where natural. No prices, no money.
- Client-safe: no company names other than the client's own where the idea needs it, no agency or vendor names, no prices.
- Movement: at least one small motion per scene (.pulse on a phone/alert, .walk on a person, or your own translate/draw keyframe). Respect reduced motion (static final scene).

## Self-check (required for every file)
With a static server on http://localhost:8765 serving `public/`, run:
`node <this skill's folder>/assets/storyshot.mjs <id> /tmp/story-<id>.png`, then open the PNG (3 frames side by side).
Fix any overlap, clipped text, text running past 312px, or an unreadable scene. Also run `xmllint --noout public/stories/<id>.svg`.

## Example
An idea "SMS reminder the day before an appointment":
1. "Marcia forgets her check-up" (calendar, empty chair)
2. "A text arrives: See you at 9" (phone with a pulsing message)
3. "She's seen on time" (stick figure at the door, tick)
