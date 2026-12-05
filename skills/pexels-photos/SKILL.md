---
name: pexels-photos
description: Use whenever a deck, slide, site, page, newsletter or prototype needs stock photos or real-world imagery (people, places, scenes, hero images, card photos). Covers storing your own Pexels API key in the macOS Keychain, the search endpoint, photographer credit, and when to use Wikimedia Commons / NASA / NOAA instead.
---

# Stock photos: Pexels

## One-time setup (each person)
1. Get a free API key at https://www.pexels.com/api/ .
2. Store it in your Mac Keychain under the shared name `pexels-api-key`:
   ```bash
   security add-generic-password -a "$USER" -s pexels-api-key -w   # paste the key when prompted
   ```
   On Linux, put it in an env var `PEXELS_API_KEY` from your shell profile instead (never in a repo).

## Use
- Read the key at runtime: `KEY=$(security find-generic-password -s pexels-api-key -w 2>/dev/null || echo "$PEXELS_API_KEY")`
- Request: header `Authorization: $KEY`, endpoint `https://api.pexels.com/v1/search?query=<words>&per_page=15&orientation=landscape`
  ```bash
  curl -s -H "Authorization: $KEY" "https://api.pexels.com/v1/search?query=nurse%20clinic&per_page=5" | jq '.photos[] | {src: .src.large2x, by: .photographer, url: .url}'
  ```
- Download the sizes you need into the project (e.g. `public/img/`) and compress them; don't hotlink.

## Rules
- **Never paste the key into code, repos, chat or a published page.** Read it from the Keychain (or an uncommitted env var) at build time.
- **Credit the photographer** (name + link to the Pexels page) on the page or slide, or in a credits section.
- Prefer photos of real people from the audience's region over generic stock.
- For real places, landmarks and events use **Wikimedia Commons** (check the licence and credit as it asks) or **NASA/NOAA** public-domain images.
- Don't use paid AI image generators for imagery unless the project owner approves the cost first.
