---
name: showpilot-playbook
description: Use when building, changing or reviewing a "showpilot" - a narrated, auto-playing product walkthrough (a self-driving demo with a fake or real UI, moving cursor, highlights, subtitles and voice-over), a client demo or pitch tour, or a "play the demo" button. Covers the build recipe, voices per audience, the never-silent sound rule, arrow keys, speed control, highlights, client-safe branding, hosting, embedding and live verification. Pairs with the full spec in features/guided-demo-autopilot.md and the /shipfactory:showpilot and /shipfactory:showpilot-check commands.
---

# Showpilot: narrated, self-driving demos

A **showpilot** is an auto-guided flow. The tour drives a UI by itself (moving a cursor, clicking, typing, highlighting) while a voice explains. The viewer just watches, like a video they can also click through. It is not slides and not a static page.

- **The full engineering spec** is ShipFactory's [`features/guided-demo-autopilot.md`](../../features/guided-demo-autopilot.md). It covers the step script, engine algorithms, reference code, narration pipeline, tests and lessons. Read it for the engine.
- **This skill** adds the production rules that make a demo land with an audience.
- Where the spec allows a silent "Tap for sound" fallback or `?play_demo=true` autostart, **this skill's stricter rules win.**

## Shared modules (in `assets/` next to this file)
Plain scripts, no dependencies. Copy them next to your `tour.js`.
- **`tourkeys.js`:** video-player keys.
  - ← → jump steps and restart that step's audio. Space pauses. Home/End go to the first step or the finale. Keys work before start too.
  - The one-line engine hook is in its header comment.
- **`audiogate.js`:** the never-silent start.
  - A full-screen "▶ Play demo (with sound)" card, and every clip preloaded.
  - A spinner instead of silence when a clip is slow, and a re-gate if audio gets blocked mid-tour.
- **`embed-shim.js`:** lets a parent page embed and drive the player (see Embedding). Append it after `tour.js`.
  - Set `window.SHOWPILOT_EMBED_ORIGIN` to a RegExp of trusted parent origins. The default is same-origin only.

## Build recipe
1. **Read the brief:** the RFP, spec or call notes. Extract the requirements as a numbered list and draft the demo script.
2. **Storyboard:** 13–22 steps, 3–5 minutes.
   - Order: opener → the problem → the product flow → the proof → a finale with 3 animated value-adds.
   - Make a free wireframe storyboard (a table of step, screen, action, line) before any paid asset.
3. **Build:**
   - A fake-but-real UI (phone mockup and/or desktop console), or drive the real app (spec §8).
   - Use one consistent fictional data set everywhere: one person, one ID, one set of numbers. For example "Marcia Reid, ticket A-42, BP 148/92 at Acme Clinic".
   - A "Requirements covered" panel mapping steps to the client's clauses.
   - A `/flow/` page with every screen in one scroll.
4. **Narration:**
   - Write one line per step, with subtitles, in `narration.json`. Render the clips (see Voices).
   - **Check pronunciation in context.** For example, "go-live" gets read as "go-liv". Respell the *spoken* text ("go lyve" or "launch") and keep the subtitle correct.
   - Whisper read-back every clip: `mlx-whisper` on Apple Silicon, `openai-whisper` elsewhere.
5. **Design:**
   - Use the client's brand if they have one, otherwise a deliberate direction (see `shipshape`).
   - SVG icons, never emojis, with fade-ups on scroll.
   - **Every card gets a photo, thumbnail or animated SVG story** (`svg-story`). No homogeneous text tables.
   - Credited stock photos (`pexels-photos`). Screens inside photos follow `screen-comp`.
6. **Hosting:**
   - One subdomain per client (e.g. `acme.your-domain.com`), so a client never sees other clients' work. Keep internal prep pages off it.
   - A static site or a Cloudflare Worker with static assets works well.
   - On Cloudflare, if a zone hits its custom-domain limit, attach Workers with a **route** (`"routes": [{ "pattern": "acme.your-domain.com/*", "zone_name": "your-domain.com" }]`) behind a proxied wildcard DNS record.
   - Keep demos out of search, but make previews work (`og-meta-image`: noindex on 3 layers + a preview-bot allow-list + a 1200×630 OG image).
7. **Repo:** a new **private** repo per demo, never inside the product's own repo.
8. **Verify on the LIVE URL with Playwright:**
   - Click Play. Audio plays at step 1, and again after a → jump. The tour runs to the end.
   - Every highlight sits on its target. Curl the OG and robots tags.
   - Then run `/shipfactory:showpilot-check <url>`.

## Voices (match the audience; free and local by default)
| Audience | Voice | How |
|---|---|---|
| American, Caribbean | Kokoro **af_heart** | Mac (Apple Silicon): `pip install mlx-audio`, model `mlx-community/Kokoro-82M-bf16`, `voice="af_heart"`, `lang_code="a"`. Elsewhere: Kokoro ONNX. |
| British | Kokoro **bf_emma** | as above, `lang_code="b"` |
| Australian | Microsoft **Natasha** | `pip install edge-tts`; `edge-tts --voice en-AU-NatashaNeural --text "…" --write-media out.mp3` |
| Indian | a Pocket TTS voice clone from an en-IN reference | Make a reference clip (e.g. `edge-tts --voice en-IN-NeerjaNeural`), then clone it with a Pocket TTS model in `mlx-audio`: `model.generate(text=…, ref_audio="ref.wav")` |

Kokoro sketch:
```python
from mlx_audio.tts.utils import load; from mlx_audio.audio_io import write; import numpy as np
m = load("mlx-community/Kokoro-82M-bf16")
a = np.concatenate([np.array(r.audio) for r in m.generate(text=say, voice="af_heart", speed=1.0, lang_code="a")])
write("step01.wav", a, m.sample_rate)   # then: ffmpeg -i step01.wav -ac 1 -b:a 96k step01.mp3
```
**Licences:** edge-tts uses Microsoft's consumer endpoint and has no licence for commercial use. For a client deliverable, render the same voice through Azure Speech (licensed, a few cents per demo). Check the terms of any cloned reference voice before you ship it. Get approval before using paid voice APIs.

## Hard rules
- **Sound never off.** The tour starts from a "▶ Play demo (with sound)" click (`audiogate.js`). No "Tap for sound", no silent fallback.
- **Never share autostart links** (`?play_demo=true`). Browsers block audio on auto-start, so the demo plays silently. Share the plain URL.
- **Keys:** ← → jump steps like a video, restarting that step's audio. Space pauses. Home/End go to the first step or the finale. On long pages, ← → move between sections.
- **Speed:** a 1× / 1.25× / 1.5× control, remembered per site in localStorage (e.g. key `sp_speed`).
- **Highlights follow their target live**, through transforms, zoom and transitions. Screenshot every step to check.
- **Client-safe branding:** brand as the client unless you've agreed otherwise. Logos are images, never typed text. Don't name sub-contractors, technology vendors, investors or other clients.
- **No disclaimers** ("illustrative", "mock-up"), except labelling AI-generated photo interiors as mock-ups where needed.
- **Never quote meeting participants verbatim** and never show call timestamps. Paraphrase as "what we understood". Cite public sources only.
- **No prices** in a demo.
- **Facts:** every figure on screen needs a public source URL. Flag what you can't verify instead of publishing it.
- **Paid AI images:** make a free wireframe first, then get approval with the cost stated.

## The demo button runs a showpilot
On a proposal or client site, "Live demo" and "▶ Play the demo (with sound)" start a narrated, self-driving tour of about 4–5 minutes through the best assets, never a bare dashboard:
- the hero slides
- a photo zooming into a device, then that live screen in an overlay with "Back to tour"
- a live page where the AI acts
- a finale on next steps

Number the chapters as a story (Why → Where → Journey → Inside → Proof → Next steps). Put long reference libraries late.

## Embedding (parent page handshake)
- Embed the **player URL** (the page that runs `Tour.start`), not a marketing page.
- All messages carry `ns:'showpilot'`.
- **Player → parent** (only when `window.parent !== window`): `ready` {n}, `step` {index (0-based), n, id, title}, `finish`.
- **Parent → player:**
  - `hello`: the player replies `ready`. Retry until it does, because the player may load late.
  - `play`, `pause`, `goto` {index}.
- The player accepts messages only from `window.parent`, and only from origins matching `window.SHOWPILOT_EMBED_ORIGIN`.
- It always fires the window CustomEvents `showpilot:step` and `showpilot:finish`, so analytics can listen.
- Sound still needs one click inside the iframe. The parent's click can't unlock it.

## Quality bar
- Put it side by side with your best previous demo. If it looks plainer, it isn't done.
- **Never:** emoji icons, a text-only card grid, the same layout repeated, or flat colour with no photography or animation.

## Credits
- Voices: [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) (Apache-2.0), [mlx-audio](https://github.com/Blaizzy/mlx-audio), [edge-tts](https://github.com/rany2/edge-tts), [Kyutai Pocket TTS](https://github.com/kyutai-labs/pocket-tts).
- Read-back: [Whisper](https://github.com/openai/whisper).
- The rules were distilled from Quantana's demo practice.
