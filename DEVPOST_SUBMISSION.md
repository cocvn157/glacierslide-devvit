# GlacierSlide Daily — Devpost Submission Checklist

**Hackathon:** Reddit Game of the Day Hackathon ($35,000 USD Prize Pool)  
**Deadline:** December 9, 2026 (09:00 VN)  
**Project Name:** GlacierSlide Daily (`glacierslide-devvit`)  
**GitHub Repo:** https://github.com/cocvn157/glacierslide-devvit  
**Live Playable Demo:** https://cocvn157.github.io/glacierslide-devvit/  
**Demo Video CDN:** https://cdn.jsdelivr.net/gh/cocvn157/glacierslide-devvit@media/glacierslide-demo.mp4

---

## Pre-Submission Verification Status

- **`devvit.json` (`v1` schema):** Configured for `@devvit/web@0.15.6` (`post.dir: "dist"`, `post.entrypoints.default.height: "tall"`, `server.dir: "dist-server"`, `server.entry: "index.cjs"`, `permissions: { redis: true, reddit: true }`, `triggers.onAppInstall: "/internal/on-app-install"`, `menu.items[0].endpoint: "/internal/menu/post-create"`).
- **Shared Polar Ice-Momentum Engine (`shared/glacierEngine.ts`):** Pure TypeScript deterministic `8×8` polar sector generator, momentum slide physics (`simulateSlide`) with basalt ridges, paired-rover collisions, 1-pass thermal melt plates cracking into open meltwater, one-way katabatic wind shears, and sub-glacial relay portals, exact BFS solver (`solvePuzzleBfs`) computing `parSlides`, 1-step optimal hint (`getOptimalHint`), Gold/Silver/Bronze rating calculator, and spoiler-free Reddit comment share card formatter (`❄`, `◆`, `▲`).
- **Nordic Cartographic Field Manual UI (`web/`):** React 19 + Vite 6 + bundled `@fontsource/ibm-plex-sans` & `@fontsource/ibm-plex-mono` + `lucide-react` icons + Web Audio tactile cues on an Arctic snow & slate cartographic chart (`#F1F5F9`, `#FFFFFF`, `#0F172A`, `#0284C7`, `#EA580C`).
- **Devvit Server (`src/server/index.ts`):** Express endpoints for `GET /api/daily`, `GET /api/state`, `POST /api/submit`, `POST /api/share-comment`, `POST /internal/on-app-install`, and `POST /internal/menu/post-create`.
- **Verification:** `npm.cmd run typecheck` (0 errors), `npm.cmd test` (47/47 Vitest tests passing), `npm.cmd run build` (clean `dist/` and `dist-server/index.cjs`), and headless Chrome QA (`1280×720` and `390×844` with `CONSOLE_ERR=0`, `PAGE_ERR=0`, `DESKTOP_OVERFLOW=False`, `MOBILE_OVERFLOW=False`).

---

## Remaining Manual Steps (PowerShell)

Run inside `C:\Users\NITRO\.gemini\antigravity\scratch\reddit-glacierslide-devvit`:

### 1. Authenticate with Reddit Devvit CLI
```powershell
npx.cmd devvit login
```

### 2. Build & Upload App to Devvit
```powershell
npm.cmd run build
npx.cmd devvit upload
```

### 3. Playtest in Your Test Subreddit (<200 subscribers)
```powershell
npx.cmd devvit playtest <your-test-subreddit>
```
1. Wait for Devvit to install `glacierslide-daily` on `r/<your-test-subreddit>`.
2. Open `https://www.reddit.com/r/<your-test-subreddit>/` — `onAppInstall` creates today's interactive post, or trigger **"Create GlacierSlide Daily Post"** from the subreddit moderator menu.
3. Solve a puzzle inside Reddit, verify **"Post to Reddit"**, and copy the Reddit Interactive Post URL for Devpost.

### 4. Submit on Devpost (Before December 9, 2026 09:00 VN)
- Attach the demo video (`https://cdn.jsdelivr.net/gh/cocvn157/glacierslide-devvit@media/glacierslide-demo.mp4` or upload to YouTube) and screenshot (`demo/screenshot.png`).
- Link the GitHub repo (`https://github.com/cocvn157/glacierslide-devvit`), live playable demo (`https://cocvn157.github.io/glacierslide-devvit/`), and Reddit Interactive Post URL.
