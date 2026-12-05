---
name: og-meta-image
description: Use before calling any site, page, report or deck "deployed", "live" or "shared" (Cloudflare or elsewhere), and whenever building HTML that will be linked in WhatsApp, Slack, LinkedIn, iMessage or email. Covers the required og:/twitter: link-preview tags, a branded 1200x630 PNG per key page, the robots.txt allow-list for preview bots alongside noindex, and how to verify.
---

# Every published page needs a meta image

Any site or page we deploy must ship link-preview tags so WhatsApp, Slack, LinkedIn, iMessage and email show a proper card:

- `og:title`, `og:description`, `og:image` (**1200×630 PNG, absolute URL**), `og:url`, `og:type`
- `twitter:card=summary_large_image` with matching `twitter:*` tags
- on **every HTML page**, one image per key page. Per-entity sub-pages get their own image and tags, injected server-side (e.g. a Cloudflare Worker `HTMLRewriter`), because crawlers don't run JS.
- **Design the image in the project's brand, not a raw screenshot.** Keep it under ~600 KB (WhatsApp drops big images).

## Noindex on 3 layers, with preview bots allowed
Staging sites, client previews and demos should stay out of search engines while still showing link previews:
1. `X-Robots-Tag: noindex, nofollow` on every response (`_headers` file for static assets, plus Worker middleware).
2. `<meta name="robots" content="noindex,nofollow">` in every HTML page.
3. `robots.txt`: `Disallow: /` for `*`, **plus** an explicit allow block for the link-preview bots:
   ```
   User-agent: facebookexternalhit
   User-agent: Facebot
   User-agent: Twitterbot
   User-agent: LinkedInBot
   User-agent: Slackbot
   User-agent: Slackbot-LinkExpanding
   User-agent: WhatsApp
   User-agent: TelegramBot
   User-agent: Discordbot
   User-agent: Applebot
   Allow: /

   User-agent: *
   Disallow: /
   ```
   A bare `User-agent: * / Disallow: /` silently breaks WhatsApp and LinkedIn previews.

## Before calling a deploy done
```bash
curl -s https://<site>/robots.txt                                   # has the Allow block above
curl -sI https://<site>/ | grep -i x-robots-tag                     # noindex, nofollow
curl -s -A "WhatsApp/2.23.20.0 A" https://<site>/<page> | grep -i 'og:\|twitter:\|name="robots"'
curl -sI <og:image URL>                                             # 200, image/png, < ~600 KB
```
Then open the PNG and look at it.

WhatsApp and Cloudflare cache by URL: when you change an image, version it (`og.png?v=2`). Already-sent chat messages won't re-render; re-paste the link.
