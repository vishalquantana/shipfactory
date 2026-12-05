---
description: QA checklist for a showpilot or client site - screenshots of every step, highlights, branding, noindex + preview bots, OG image, pronunciation, no pricing
argument-hint: "<live URL> [repo path]"
---

Run the showpilot QA on: $ARGUMENTS

Load the `showpilot-playbook` and `og-meta-image` skills (plus any team rules skill you have installed). Run every check yourself with curl and Playwright (`npx playwright` or a headless browser tool); don't ask the user to check. If there's no local repo, check the live URL only. Then report a table: **check | result (PASS / FAIL / N/A) | evidence | fix**. End with a one-line verdict.

1. **Every step screenshotted.**
   - Start the tour the way a viewer would: click "▶ Play demo (with sound)" (or the site's play button).
   - Step through every step with → and take a 1440×900 screenshot of each.
   - Read the screenshots. Note broken layouts, overlaps, empty states and console errors.
2. **Highlight on target.** In each step's screenshot, the highlight ring or box sits exactly on the element it describes, after transitions and zoom. Report any step where it's off.
3. **Sound.**
   - The tour cannot start silently: there's no "Tap for sound" and no autoplay without a click.
   - Audio is playing at step 1 and after a → jump (check the `audio` element's `paused` / `currentTime`).
   - Check the ← → / Space / Home / End keys and the 1× / 1.25× / 1.5× speed control.
4. **Branding.**
   - Grep the served HTML/JS/CSS for "Powered by", your own company name and other company names.
   - Flag every hit unless the user says that branding is allowed for this deal.
   - Logos must be images.
5. **Noindex on 3 layers + preview bots.**
   - `curl -sI <url> | grep -i x-robots-tag` shows `noindex, nofollow`.
   - The HTML has `<meta name="robots" content="noindex,nofollow">`.
   - `curl -s <origin>/robots.txt` has `Disallow: /` for `*` **and** an `Allow: /` block naming WhatsApp, facebookexternalhit, LinkedInBot, Slackbot, Twitterbot (and the others in `og-meta-image`).
6. **OG image.**
   - `curl -s -A "WhatsApp/2.23.20.0 A" <url>` shows og:title, og:description, og:image (absolute), og:url and twitter:card=summary_large_image.
   - The image returns 200 and is a 1200×630 PNG under ~600 KB. Open it and check it's branded, not a raw screenshot.
7. **Pronunciation.**
   - Download 3–5 narration clips, including any with names, acronyms or numbers, and transcribe them with Whisper if it's installed (`mlx_whisper` or `whisper`).
   - Compare each transcript with its subtitle and list words that come out wrong.
   - If Whisper isn't installed, list the risky words for a human listen.
8. **No pricing.**
   - Grep the page text, narration JSON and subtitles for currency amounts (`$`, `₹`, `AED`, `USD`, `INR`, `£`, `€` or any currency code followed by digits), "per month", "pricing", "quote" and "rate card".
   - Any hit is a FAIL.
9. **Client-safe extras.** Look for these:
   - internal words ("TODO", "unverified", "illustrative", "mock-up" outside photo labels)
   - verbatim quotes or call timestamps
   - figures without a source
   - `?play_demo=true` links

Don't fix anything unless the user asks; list the fixes.
