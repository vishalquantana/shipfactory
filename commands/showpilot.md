---
description: Guided build of a showpilot (narrated, self-driving demo) following the showpilot skill
argument-hint: "[project or client name]"
---

Build a showpilot for: $ARGUMENTS

Load the `showpilot-playbook` skill first (and the spec features/guided-demo-autopilot.md for the engine), and follow it, `svg-story`, `og-meta-image` and `pexels-photos`. Work through these steps in order. At each step marked **Ask**, put the questions to the user in one message (use the AskUserQuestion tool if it's available), then continue without further check-ins.

1. **Brief.** Ask for the RFT, spec, transcript or notes if none were given. Extract the requirements as a numbered list and draft the demo script.
2. **Audience → voice (Ask).** Who watches it?
   - American or Caribbean → Kokoro `af_heart`
   - British → Kokoro `bf_emma`
   - Australian → edge-tts `en-AU-NatashaNeural` (Natasha)
   - Indian → a Pocket TTS clone of an en-IN reference voice
   Also ask about **branding**: client only, co-branded with a partner, "Powered by <your company>", or none. Ask for the subdomain name too.
3. **Structure.** Write a 13–22 step storyboard (3–5 min): opener → problem → product flow → proof → finale with 3 animated value-adds. Show it as a table (step, screen, what happens, narration line). This is the free wireframe stage; make no paid images.
4. **Repo.** Create a new private repo `<project>-showpilot` (`gh repo create <owner>/<project>-showpilot --private`). Build the engine from features/guided-demo-autopilot.md §12 (or reuse one the user already has). Copy `tourkeys.js`, `audiogate.js` and `embed-shim.js` from the skill's `assets/`.
5. **UI.** Build a fake-but-real UI with consistent demo data, a "Requirements covered" panel and a `/flow/` page.
   - **Every card gets an SVG story** (`svg-story`); add the test that enforces it.
   - Use photos from Pexels with credit.
   - Use client-only branding.
6. **Tour.**
   - Wire steps, cursor, clicks and highlights that follow their target.
   - **← → keys** jump steps and restart that step's audio; Space pauses; Home/End.
   - **Speed control** 1× / 1.25× / 1.5× (`sp_speed`).
   - **Sound-on start:** the tour begins only from "▶ Play demo (with sound)".
7. **Narration.** Write `narration.json`, render the clips in the chosen voice, respell any mispronounced words in the spoken text only, and Whisper read-back every clip.
8. **Ship.**
   - Deploy (e.g. a Cloudflare Worker on its own client subdomain).
   - Noindex on 3 layers plus the preview-bot allow-list.
   - OG image and tags.
   - Push to the repo.
9. **Verify.** Run `/shipfactory:showpilot-check <live URL>` and fix everything it flags.

Report progress with a ready / in-progress table, ETAs and the live URL. Never share `?play_demo=true` links.
