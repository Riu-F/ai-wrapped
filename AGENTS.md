# AI Wrapped: instructions for the agent

You are helping someone make their own **AI Wrapped**: a year-in-review of how they used AI, shown as animated
cards in the style of a music-streaming year in review. Everything runs on their own Mac. Nothing is uploaded
anywhere.

Work through the steps in order. Tell the person what you found at each step, in plain words, and ask before
anything that takes more than a minute or two to run.

## 1. Collect the counts from this Mac

Pick a short name for the machine (for example `work-laptop`) and run, from this folder:

```bash
python3 -I scripts/collect_claude.py data/raw/work-laptop
python3 -I scripts/collect_cursor.py data/raw/work-laptop
```

- `collect_claude.py` reads Claude Code's transcripts (`~/.claude/projects`) and, if present, the Claude desktop
  app's Cowork sessions. `collect_cursor.py` reads Cursor's local chat database and its commit tracking. Either can
  find nothing; that's fine, the cards for it are skipped.
- They write **counts and times only**: minutes per day, prompts per session, tokens per model per month, API
  calls per hour. No prompt text, file paths or project names are read out. Don't change that.
- If the person uses more than one Mac, run both scripts on each, into its own `data/raw/<name>` folder, and copy
  the folders onto one machine. The build adds them up.
- Claude Code deletes old transcripts after a while (the `cleanupPeriodDays` setting, 30 days by default), so the
  year may start later than they remember. Say so rather than guessing at the missing months.

## 2. Build `data/wrapped.json`

```bash
python3 -I scripts/build_wrapped.py
```

It prints the headline numbers. Read them back to the person and check they look right. It works out:

| Card | From |
|---|---|
| Minutes with AI | time with transcript or chat activity, gaps over 5 minutes left out, Claude and Cursor added |
| Tokens generated | Claude output tokens; cache reads in the line under it |
| What that would cost | every Claude token at the prices in `scripts/pricing.json`, cache writes at their real 5-minute or 1-hour rate |
| First prompt | the earliest activity of the year, in Claude or Cursor |
| Top model, top models | Claude output tokens by model |
| Top month | the month with the most minutes, drawn as a calendar |
| Prompting place | the busiest hour (the place is theirs to say: see step 3) |
| AI status | how prompts per session and output per session changed from the first months to the last |
| Lines of code | Cursor's commit tracking: lines its agent wrote against lines typed by hand (skipped if absent) |
| Longest streak | the longest run of days with any activity |

**Check `scripts/pricing.json` against Anthropic's current pricing page before trusting the cost card**, and add
any model the build reports as having no price. The cost is an estimate of the API equivalent: people on a
subscription didn't pay it.

## 3. Ask the person what only they know

Copy `data/answers.example.json` to `data/answers.json` and fill it in with them, then run the build again:

- `footer`: the link at the bottom of every card (their repo, their site, or leave the default).
- `place.title` and `place.line`: where and when they actually prompt ("Home, at 10pm"). The data only knows the hour.
- `status.line`: their own words for the status card, if they want them.

Anything in `answers.json` overrides the computed value.

## 4. Look at it

```bash
node serve.mjs
```

Then open http://localhost:3120 (the viewer). **Stills** shows each card at 9:16 and 4:5, **Animation** plays the
film, **LinkedIn post** shows the 16:9 frame with two phones. Go through it with the person and change what they
ask for. The cards are `cards/index.html`; the backgrounds, motion and counters are `cards/wrapped.js`.

## 5. Export, only when they say so

Exports take a while (15 minutes or more for the video), so ask first.

```bash
./render.sh 1920          # still PNGs, 9:16, into out/story
./render.sh 1350          # still PNGs, 4:5, into out/post
node export.mjs showcase  # the 16:9 LinkedIn video, exports/ai-wrapped-showcase.mp4
node export.mjs story     # the 9:16 film, exports/ai-wrapped-story.mp4
```

Exports need Google Chrome and the server from step 4 running. The MP4s need `ffmpeg`; `export.mjs` uses the copy
bundled with the Python package `imageio-ffmpeg` (`python3 -m pip install --user imageio-ffmpeg`), so check its
path at the top of `export.mjs`.

## Rules

- Keep everything local. Don't upload the data, the transcripts or the cards anywhere unless the person asks.
- `data/raw`, `data/wrapped.json`, `data/answers.json`, `out/` and `exports/` are git-ignored. Keep them that way: they are the
  person's own usage.
- The cards use the Claude and Cursor marks (from Simple Icons) to name the tools. They belong to Anthropic and
  Anysphere; check their brand guidelines before publishing anything commercial.
