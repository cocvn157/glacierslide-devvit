# GlacierSlide Daily — 8×8 Polar Ice-Momentum & Paired-Rover Anchor Puzzle (Reddit Devvit Web)

Built for **Reddit's Game of the Day Hackathon** (`$35,000 USD` prize pool) using **Devvit Web** (`@devvit/web@0.15.6`).

- **Live Playable Demo:** https://cocvn157.github.io/glacierslide-devvit/
- **Demo Walkthrough Video:** https://cdn.jsdelivr.net/gh/cocvn157/glacierslide-devvit@media/glacierslide-demo.mp4

## Core Mechanics & Features

- **Paired-Rover Ice Momentum (`shared/glacierEngine.ts`):** Control two expedition rovers (**North** in Arctic Cobalt, **South** in Flare Orange) across a frictionless `8×8` polar ice shelf. Slides travel continuously until hitting a **basalt ridge**, the **board boundary**, an **opposing katabatic wind shear**, or the **other rover** acting as a mobile anchor.
- **Dynamic Polar Terrain:**
  - **Thermal Melt Plates:** Fractured ice tiles that hold for one pass and crack into deep **open meltwater** behind the rover; entering meltwater sinks the rover.
  - **One-Way Katabatic Wind Shears:** Block opposing entry and deflect perpendicular slides along the wind vector.
  - **Sub-Glacial Relay Portals:** Linked portal pairs that warp a sliding rover while preserving momentum.
- **Deterministic Daily Generator & Exact BFS Solver:** Every UTC date (`YYYY-MM-DD`) deterministically generates an `8×8` sector puzzle verified solvable by an exact breadth-first search solver (`solvePuzzleBfs`) that computes `parSlides` (`5–7` slides for Daily).
- **1-Step Optimal Hint, Undo, Reset & Trajectory Preview:** Hovering any D-pad direction previews the live slide vector; **Hint** (`H`) runs exact BFS from the current board state to show the optimal next slide; **Undo** (`Z`) and **Reset** (`R`) support rapid experimentation alongside keyboard (`WASD`/Arrows, `1`/`2`/`Tab`/`Space`), swipe, and click-to-slide controls.
- **Gold / Silver / Bronze Medals, 7-Day Archive & Practice Modes:** Earn **Gold** (`<= parSlides`, `0` hints), **Silver**, or **Bronze**, replay any of the past 7 UTC days in **Archive**, or generate **Easy** (`4–5` par) and **Master** (`7–9` par) sectors in **Practice**.
- **Spoiler-Free Reddit Comment Card & Devvit Server (`src/server/index.ts`):** Validates slide sequences server-side, tracks UTC streaks and leaderboards in Devvit Redis, updates user flair, and posts spoiler-free run cards (`❄`, `◆`, `▲`) via `POST /api/share-comment`.

## Build & Verification

```powershell
npm.cmd install
npm.cmd run typecheck
npm.cmd test
npm.cmd run build
```

## Deploy to Reddit (Devvit)

```powershell
npx.cmd devvit login
npm.cmd run build
npx.cmd devvit upload
npx.cmd devvit playtest <your-test-subreddit>
```

## License

MIT — 2026 Luu Quoc Trung (`@cocvn157`)
