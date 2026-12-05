---
name: screen-comp
description: Use when UI screenshots need to go onto screens (TV, kiosk, phone, tablet, laptop) in a photo or AI-generated interior, e.g. "embed the screens in the mockup" or device mockups from a photo. Covers designing photo-legible screenshots, the screen-comp OpenCV compositor and when to use an image model instead.
---

# Screens into photos

## 1. Design the screenshot for the photo, not the desk
At photo scale a phone is ~150–300 px wide, so 12–16 px UI text turns to mush. For each screen make a **photo variant**:
- 3–5 elements max; one hero number or message (e.g. "A-42", "BP 148/92", "You're next").
- Body text ≥ 6% of screen height on phones and ≥ 4% on TVs; no footnotes, tables or tiny chips.
- High contrast and solid colour blocks; bold filled icons; avoid thin lines and light grey text.
- Fill the screen edge to edge (no empty bottom halves). Match the device's aspect ratio exactly (phone 9:19.5, tablet 4:3, TV 16:9, kiosk 9:16).
- Keep the full-detail version for live demo pages; use the photo variant only for compositing.
- Render it with Playwright at the device's pixel size.

## 2. Composite locally with screen-comp (exact text, free)
**Setup (once).** The compositor is [screen-comp](https://github.com/vishalquantana/screen-comp). The repo is private for now, so request access from its maintainer. Then:
```bash
git clone https://github.com/vishalquantana/screen-comp ~/Code/screen-comp
cd ~/Code/screen-comp && python3 -m venv .venv && .venv/bin/pip install opencv-python numpy
```

**Run:**
```bash
~/Code/screen-comp/.venv/bin/python ~/Code/screen-comp/comp.py BASE.png OUT.png \
  --layer SHOT.png "x1,y1 x2,y2 x3,y3 x4,y4" [--layer …] [--no-key]
```
- Corners are rough TL TR BR BL in base-image pixels; the tool refines them from the dark glass.
- It keeps **skin in front of the glass** (fingers and thumbs occlude correctly), blends the glass's reflections back in, matches brightness, blur and grain, and feathers the edges.
- Use `--no-key` when the screen in the photo already shows light content.
- **Always crop-check** each result (open a crop around each device) before showing it. Watch for halos on thumbs and for the screen spilling over the bezel.

## 3. Image models for realism
An image model (e.g. Gemini) is better at lighting and hands but garbles small screen text. Use it to generate scenes with **blank** screens, then composite the real screenshots with screen-comp. If you do let it draw a screen, check every word.

## Don'ts
- No CSS / `matrix3d` "paste" composites: they draw over fingers and look flat.
- Label AI-generated interiors as mock-ups where the page needs it.
