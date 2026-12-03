import express from 'express';
import { createServer, getServerPort, redis, reddit, context } from '@devvit/web/server';
import {
  applyMoves,
  buildSpoilerFreeShareCard,
  computeRatingTier,
  generateDailyPuzzle,
  getPrevUtcDateKey,
  getUtcDateKey,
  type SlideMove,
} from '../../shared/glacierEngine.js';

const app = express();
app.use(express.json());

export interface LeaderboardEntry {
  username: string;
  slidesUsed: number;
  elapsedSec: number;
  hintsUsed: number;
  streak: number;
  tier: 'Gold' | 'Silver' | 'Bronze';
}

function isValidDateKey(raw: unknown): raw is string {
  return typeof raw === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw);
}

function sanitizeMoves(raw: unknown): SlideMove[] {
  if (!Array.isArray(raw)) return [];
  const out: SlideMove[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const m = item as Record<string, unknown>;
    if ((m.rover === 'N' || m.rover === 'S') && (m.dir === 'U' || m.dir === 'D' || m.dir === 'L' || m.dir === 'R')) {
      out.push({ rover: m.rover, dir: m.dir });
    }
  }
  return out;
}

app.get('/api/daily', async (req, res) => {
  try {
    const requestedDate = req.query.date;
    const dateKey = isValidDateKey(requestedDate) ? requestedDate : getUtcDateKey();
    const puzzle = generateDailyPuzzle(dateKey);
    res.json({
      dateKey,
      puzzle,
    });
  } catch (err) {
    console.error('GET /api/daily error:', err);
    res.status(500).json({ error: 'Failed to generate daily GlacierSlide puzzle' });
  }
});

app.get('/api/state', async (req, res) => {
  try {
    const requestedDate = req.query.date;
    const todayKey = getUtcDateKey();
    const dateKey = isValidDateKey(requestedDate) ? requestedDate : todayKey;
    const puzzle = generateDailyPuzzle(dateKey);
    const user = await reddit.getCurrentUser().catch(() => null);
    const username = user?.username || 'redditor';

    const streakKey = `glacierslide:streak:${username}`;
    const lastSolvedKey = `glacierslide:last_solved:${username}`;
    const solvedKey = `glacierslide:solved:${dateKey}:${username}`;
    const lbKey = `glacierslide:leaderboard:${dateKey}`;

    const [streakRaw, lastSolved, solvedRaw, lbRaw] = await Promise.all([
      redis.get(streakKey),
      redis.get(lastSolvedKey),
      redis.get(solvedKey),
      redis.get(lbKey),
    ]);

    const prevDay = getPrevUtcDateKey(todayKey, 1);
    let streak = parseInt(streakRaw || '0', 10);
    if (lastSolved && lastSolved !== todayKey && lastSolved !== prevDay) {
      streak = 0;
    }

    const leaderboard: LeaderboardEntry[] = lbRaw ? JSON.parse(lbRaw) : [];

    res.json({
      mode: 'devvit',
      username,
      dateKey,
      todayKey,
      puzzle,
      streak,
      todayResult: solvedRaw ? JSON.parse(solvedRaw) : null,
      leaderboard: leaderboard.slice(0, 10),
    });
  } catch (err) {
    console.error('GET /api/state error:', err);
    res.status(500).json({ error: 'Failed to load daily GlacierSlide state' });
  }
});

app.post('/api/submit', async (req, res) => {
  try {
    const {
      dateKey: requestedDate,
      moves: rawMoves,
      crackedCountsPerMove,
      elapsedSec,
      hintsUsed,
    } = req.body as {
      dateKey?: string;
      moves: SlideMove[];
      crackedCountsPerMove?: number[];
      elapsedSec: number;
      hintsUsed?: number;
    };

    const todayKey = getUtcDateKey();
    const dateKey = isValidDateKey(requestedDate) ? requestedDate : todayKey;
    const puzzle = generateDailyPuzzle(dateKey);
    const moves = sanitizeMoves(rawMoves);
    const finalState = applyMoves(puzzle, moves);

    if (!finalState.isSolved || finalState.sunk) {
      res.status(400).json({
        error: finalState.sunk
          ? 'Rover breached polar meltwater before reaching beacons'
          : 'Submitted slide sequence does not dock both rovers',
        sunk: finalState.sunk,
      });
      return;
    }

    const user = await reddit.getCurrentUser().catch(() => null);
    const username = user?.username || 'redditor';
    const streakKey = `glacierslide:streak:${username}`;
    const lastSolvedKey = `glacierslide:last_solved:${username}`;
    const solvedKey = `glacierslide:solved:${dateKey}:${username}`;
    const lbKey = `glacierslide:leaderboard:${dateKey}`;

    const [alreadySolved, lastSolved, streakRaw, lbRaw] = await Promise.all([
      redis.get(solvedKey),
      redis.get(lastSolvedKey),
      redis.get(streakKey),
      redis.get(lbKey),
    ]);

    let streak = parseInt(streakRaw || '0', 10);
    if (!alreadySolved && dateKey === todayKey) {
      const prevDay = getPrevUtcDateKey(dateKey, 1);
      streak = lastSolved === prevDay ? streak + 1 : 1;
      await Promise.all([
        redis.set(streakKey, String(streak)),
        redis.set(lastSolvedKey, dateKey),
      ]);
    }

    const slidesUsed = moves.length;
    const safeElapsed = Math.max(1, Math.floor(Number(elapsedSec) || 1));
    const safeHints = Math.max(0, Math.floor(Number(hintsUsed) || 0));
    const tier = computeRatingTier(slidesUsed, puzzle.parSlides, safeHints);

    const resultRecord = {
      slidesUsed,
      elapsedSec: safeElapsed,
      hintsUsed: safeHints,
      streak,
      tier,
      solvedAt: new Date().toISOString(),
    };

    if (!alreadySolved) {
      await redis.set(solvedKey, JSON.stringify(resultRecord));
    }

    const leaderboard: LeaderboardEntry[] = lbRaw ? JSON.parse(lbRaw) : [];
    const existingIdx = leaderboard.findIndex((e) => e.username === username);
    const entry: LeaderboardEntry = {
      username,
      slidesUsed,
      elapsedSec: safeElapsed,
      hintsUsed: safeHints,
      streak,
      tier,
    };

    if (existingIdx >= 0) {
      const prev = leaderboard[existingIdx];
      const better =
        entry.slidesUsed < prev.slidesUsed ||
        (entry.slidesUsed === prev.slidesUsed && entry.hintsUsed < prev.hintsUsed) ||
        (entry.slidesUsed === prev.slidesUsed &&
          entry.hintsUsed === prev.hintsUsed &&
          entry.elapsedSec < prev.elapsedSec);
      if (better) {
        leaderboard[existingIdx] = entry;
      }
    } else {
      leaderboard.push(entry);
    }

    leaderboard.sort(
      (a, b) =>
        a.slidesUsed - b.slidesUsed ||
        a.hintsUsed - b.hintsUsed ||
        a.elapsedSec - b.elapsedSec
    );
    await redis.set(lbKey, JSON.stringify(leaderboard.slice(0, 50)));

    if (context.subredditName && username !== 'redditor') {
      await reddit
        .setUserFlair({
          subredditName: context.subredditName,
          username,
          text: `${streak}d GlacierSlide Streak`,
        })
        .catch(() => {});
    }

    const shareCard = buildSpoilerFreeShareCard({
      puzzle,
      moves,
      crackedCountsPerMove,
      elapsedSec: safeElapsed,
      hintsUsed: safeHints,
      streak,
    });

    res.json({
      ok: true,
      streak,
      tier,
      shareCard,
      leaderboard: leaderboard.slice(0, 10),
    });
  } catch (err) {
    console.error('POST /api/submit error:', err);
    res.status(500).json({ error: 'Failed to submit GlacierSlide solution' });
  }
});

app.post('/api/share-comment', async (req, res) => {
  try {
    const { shareCard } = req.body as { shareCard?: string };
    if (!shareCard || !context.postId) {
      res.status(400).json({ error: 'Missing shareCard or postId' });
      return;
    }
    await reddit.submitComment({
      id: context.postId,
      text: shareCard,
    });
    res.json({ ok: true });
  } catch (err) {
    console.error('POST /api/share-comment error:', err);
    res.status(500).json({ error: 'Failed to post Reddit comment' });
  }
});

async function createGlacierSlidePost() {
  const dateKey = getUtcDateKey();
  const daily = generateDailyPuzzle(dateKey);
  return reddit.submitCustomPost({
    subredditName: context.subredditName,
    title: `GlacierSlide #${daily.puzzleNumber} — Daily 8×8 Polar Ice-Shelf Survey (${dateKey})`,
    entry: 'default',
  });
}

app.post('/internal/on-app-install', async (_req, res) => {
  try {
    const post = await createGlacierSlidePost();
    res.json({ status: 'ok', postId: post.id, url: post.url });
  } catch (err) {
    console.error('POST /internal/on-app-install error:', err);
    res.status(500).json({ error: 'Failed to create GlacierSlide post on install' });
  }
});

app.post('/internal/menu/post-create', async (_req, res) => {
  try {
    const post = await createGlacierSlidePost();
    const shortId = post.id.replace(/^t3_/, '');
    res.json({
      navigateTo: post.url || `https://reddit.com/r/${context.subredditName}/comments/${shortId}`,
    });
  } catch (err) {
    console.error('POST /internal/menu/post-create error:', err);
    res.status(400).json({ status: 'error', message: 'Failed to create post' });
  }
});

const server = createServer(app);
server.on('error', (err) => console.error(`Server error: ${err.stack}`));
server.listen(getServerPort());
