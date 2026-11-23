# Metrix

**Track it · Measure it · Level up.**

A local-first personal dashboard for the job hunt, interview prep and fitness, with a rewards
system that turns real progress into points you can spend on treats.

Everything runs in the browser against plain JSON files on your machine: no accounts, no backend,
no cloud.

> **About this branch:** `demo` ships with **fictional sample data**. Every company, story, workout
> and note in it is made up. Run `npm run seed` to regenerate it relative to today's date.

![Applications pipeline](docs/screenshots/pipeline.png)

---

## Features

### Job applications
- **Pipeline** board by stage (Applied → Screening → Technical → Full Loop → Offer), with Markdown company notes.
- **Table** view with search, filters, batch stage/status updates, and inline résumé tracking.
- **Funnel:** a hand-built SVG Sankey chart of where applications go, with date-range and résumé filters.
- Stats bar, applications-per-day timeline, company-size mix (with an optional Wikidata size lookup), and a one-click **Purge** that marks stale applications as ghosted.

| Table | Funnel |
|---|---|
| ![Table](docs/screenshots/table.png) | ![Funnel](docs/screenshots/funnel.png) |

### Interview prep
- **Algorithms:** practice log with inline editing, points per day, a coverage chart by topic, and gap detection (Never / Stale / Thin).
- **Behavioral:** question bank with STAR deep dives in Markdown, status tracking, pinning and drag-to-reorder.
- **System Design:** a senior-level question bank (message queues so far) with a cheat sheet, confidence tracking, quiz mode and personal notes.
- **Projects:** STAR write-ups of the projects you'll talk about, with a 30-second pitch and notes.

| Algorithms | Behavioral |
|---|---|
| ![Algorithms](docs/screenshots/algorithms.png) | ![Behavioral](docs/screenshots/behavioral.png) |

| System Design | Projects |
|---|---|
| ![System Design](docs/screenshots/system-design.png) | ![Projects](docs/screenshots/projects.png) |

### Fitness
- **Strength:** workouts typed in plain notation (`Squat 95x8 95x8`, `Plank 60s 45s`), per-exercise goals tracked for the current week, and grouping by muscle.
- **Cardio:** sessions with type, duration, effort (1–3) and optional average/max heart rate.

| Strength | Cardio |
|---|---|
| ![Strength](docs/screenshots/strength.png) | ![Cardio](docs/screenshots/cardio.png) |

### Rewards
- Each task has daily and weekly **minimum / target** tiers, a **grace period** with an optional penalty, and a **streak bonus** list (e.g. `1, 1, 1, 2, 2`).
- Tasks can be **tracked from real data:** applications, algorithm practice, finished strength workouts and cardio minutes. Every finished week is **credited automatically** to the wallet.
- Change a past entry and a toast offers to **recalculate** the affected weeks.
- Rules are **versioned per week**: edits apply from next Monday, so the current week never changes mid-way.
- A points meter, a prize shop, and an **RP-per-week timeline** you can drill into by day.

![Rewards](docs/screenshots/rewards.png)

### Everywhere
- Drag-to-reorder navigation (sections and sub-sections), remembered per browser.
- A tiny, safe Markdown renderer for notes: headings, lists, tables, bold, italic and code. HTML is always escaped.

Music (Piano, Ear Training, Production) and Japanese (Kana, Textbook) are placeholders for now.

---

## Getting started

Requires **Node 18+** (developed on Node 22).

```bash
npm install
npm run seed   # optional: regenerate the sample data relative to today
npm run dev    # http://127.0.0.1:5174
```

| Command | What it does |
|---|---|
| `npm run dev` | Start the app (Vite dev server with the save plugin) |
| `npm test` | Run the Vitest suite |
| `npm run build` | Production build into `dist/` |
| `npm run seed` | Overwrite `data/*.json` with fresh fictional sample data |

### How data is stored
- Each section reads and writes its own JSON file in `data/` (`data.json`, `practice.json`, `workouts.json`, …) through a small Vite dev-server plugin (`vite.config.js`). Changes autosave after a short pause.
- The dev server listens on `127.0.0.1` only, and the save endpoints have no authentication. **Don't expose it to the internet.**
- Only keep one window open while editing, since each window saves its whole copy of a file.

## Tech
- React 18 + Vite 6, plain CSS, no UI or chart libraries. The charts, including the Sankey funnel and timelines, are hand-rolled SVG.
- The logic lives in pure modules (`src/features/*/*.js`) covered by Vitest (`tests/`).
- `CONTEXT.md` is the detailed architecture and behavior guide, and `BACKLOG.md` lists ideas not built yet.

```
data/                 JSON data files (sample data on this branch)
scripts/seed-demo.mjs sample-data generator
src/lib/              shared helpers (dates, constants, markdown, nav order)
src/components/       shared UI (timeline chart, editable cell, toast, …)
src/features/<name>/  one folder per section: logic module(s) + views
tests/                Vitest, one file per area
docs/screenshots/     images used in this README
```
