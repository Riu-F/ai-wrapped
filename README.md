# AI Wrapped

A year-in-review of how you used AI, made from the usage data already on your Mac, in the style of a music
streaming year in review: minutes with AI, tokens generated, what it would have cost at API prices, your top
models, your top month, your longest streak, and more, as animated cards and a LinkedIn-ready video.

It reads Claude Code (and the Claude desktop app's Cowork sessions) and Cursor. Everything stays on your machine.

<p align="center">
  <img src="docs/film.gif" width="320" alt="The first ten seconds of the film: the 2026 intro, then the minutes count">
</p>

## The cards

These are my numbers from 2026, across two Macs. Yours come from your own transcripts.

<p align="center">
  <img src="docs/minutes.jpg" width="19%" alt="My Minutes with AI: 24,247">
  <img src="docs/tokens.jpg" width="19%" alt="My Tokens Generated: 78.3M">
  <img src="docs/cost.jpg" width="19%" alt="What That Would Cost: $18,700">
  <img src="docs/top-model.jpg" width="19%" alt="My Top Model: Opus 5.5, as a foil trading card">
  <img src="docs/top-models.jpg" width="19%" alt="My Top Models: five cards and a ranked list">
</p>
<p align="center">
  <img src="docs/top-month.jpg" width="19%" alt="My Top Month: August, as a calendar">
  <img src="docs/lines.jpg" width="19%" alt="Lines Cursor's Agent Wrote: 24,601">
  <img src="docs/streak.jpg" width="19%" alt="My Longest Streak: 48 days">
  <img src="docs/summary.jpg" width="19%" alt="The summary card">
  <img src="docs/intro.jpg" width="19%" alt="The 2026 intro card">
</p>

## The LinkedIn video

A 16:9 frame for posting: the film plays in one phone while the summary card holds in the other.

<p align="center">
  <img src="docs/showcase.jpg" width="100%" alt="Two phones side by side: the film on the left, the summary card on the right">
</p>

## Make yours

The easiest way: clone this repo, open it in Claude Code (or Cursor), and say:

> Make my AI Wrapped.

The agent follows [AGENTS.md](AGENTS.md): it collects the counts from your Mac, builds your numbers, asks you the
few things only you know, and shows you the result in a local viewer.

By hand:

```bash
python3 -I scripts/collect_claude.py data/raw/my-mac
python3 -I scripts/collect_cursor.py data/raw/my-mac
python3 -I scripts/build_wrapped.py
node serve.mjs            # then open http://localhost:3120
```

Without your own data it shows the example in `data/wrapped.example.json`.

## What's in here

| Path | What it is |
|---|---|
| `scripts/` | the collectors (counts only, never prompt text), the build step, the API price table |
| `cards/` | the cards (`index.html`), the data binding (`bind.js`), the backgrounds, motion and counters (`wrapped.js`) |
| `viewer.html` | the local viewer: stills at 9:16 and 4:5, the animation, the LinkedIn frame |
| `showcase.html` | the 16:9 LinkedIn frame: the film in one phone, the summary card in the other |
| `render.sh`, `export.mjs` | still PNGs and MP4s, made with headless Chrome |
| `docs/` | the images in this README |

## Notes

- **Requirements:** macOS, Python 3, Node 18+, Google Chrome. For video, `ffmpeg` (via `imageio-ffmpeg`).
- **The cost card is an estimate:** every Claude token priced at Anthropic's list prices (`scripts/pricing.json`,
  check it's current). Subscription users didn't pay that.
- **Transcripts age out:** Claude Code deletes old ones (`cleanupPeriodDays`), so your year may start late.
- **Logos:** the Claude and Cursor marks come from [Simple Icons](https://simpleicons.org) and belong to their
  owners.
- **Licence:** the code is MIT ([LICENSE](LICENSE)). The visual style ([NOTICE](NOTICE)) is a parody of Spotify Wrapped: it
  belongs to Spotify, all rights reserved, and isn't covered by the MIT licence. Personal, non-commercial use only.
- Not affiliated with Spotify, Anthropic or Cursor.
