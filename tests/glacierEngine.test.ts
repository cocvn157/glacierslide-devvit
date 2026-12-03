import { describe, expect, it } from 'vitest';
import {
  applyMoves,
  buildSpoilerFreeShareCard,
  computeRatingTier,
  coordKey,
  createInitialState,
  formatElapsedTime,
  generateDailyPuzzle,
  generatePracticePuzzle,
  getOptimalHint,
  getPrevUtcDateKey,
  getPuzzleNumber,
  getRecentUtcDateKeys,
  getUtcDateKey,
  GRID_SIZE,
  isTileCracked,
  sameCoord,
  simulateSlide,
  solvePuzzleBfs,
  type GlacierPuzzle,
  type TileType,
} from '../shared/glacierEngine';

function makeBlankPuzzle(overrides: Partial<GlacierPuzzle> = {}): GlacierPuzzle {
  const grid: TileType[][] = Array.from({ length: GRID_SIZE }, () =>
    Array.from({ length: GRID_SIZE }, () => 'ice' as TileType)
  );
  return {
    id: 'test-puzzle',
    dateKey: '2026-12-03',
    puzzleNumber: 337,
    title: 'Test Sector',
    sectorCode: "78°00'N · 15°00'E",
    difficulty: 'daily',
    grid,
    startN: { r: 0, c: 0 },
    startS: { r: 7, c: 7 },
    dockN: { r: 0, c: 7 },
    dockS: { r: 7, c: 0 },
    meltCoords: [],
    portals: null,
    parSlides: 2,
    optimalSolution: [],
    ...overrides,
  };
}

describe('GlacierSlide physics engine — momentum & collisions', () => {
  it('slides across frictionless ice until hitting north/south/east/west board edges', () => {
    const p = makeBlankPuzzle({ startN: { r: 3, c: 3 }, startS: { r: 7, c: 7 } });
    const s0 = createInitialState(p);

    const right = simulateSlide(p, s0, { rover: 'N', dir: 'R' });
    expect(right.moved).toBe(true);
    expect(right.blockedBy).toBe('edge');
    expect(right.nextState.posN).toEqual({ r: 3, c: 7 });

    const up = simulateSlide(p, right.nextState, { rover: 'N', dir: 'U' });
    expect(up.blockedBy).toBe('edge');
    expect(up.nextState.posN).toEqual({ r: 0, c: 7 });

    const left = simulateSlide(p, up.nextState, { rover: 'N', dir: 'L' });
    expect(left.blockedBy).toBe('edge');
    expect(left.nextState.posN).toEqual({ r: 0, c: 0 });

    const down = simulateSlide(p, left.nextState, { rover: 'N', dir: 'D' });
    expect(down.blockedBy).toBe('edge');
    expect(down.nextState.posN).toEqual({ r: 7, c: 0 });
  });

  it('stops on the tile right before a basalt rock ridge', () => {
    const p = makeBlankPuzzle({ startN: { r: 2, c: 1 } });
    p.grid[2][5] = 'rock';
    const res = simulateSlide(p, createInitialState(p), { rover: 'N', dir: 'R' });
    expect(res.moved).toBe(true);
    expect(res.blockedBy).toBe('rock');
    expect(res.nextState.posN).toEqual({ r: 2, c: 4 });
    expect(res.path).toHaveLength(4);
  });

  it('uses the paired rover as a solid anchor bumper (N stops against S)', () => {
    const p = makeBlankPuzzle({ startN: { r: 4, c: 0 }, startS: { r: 4, c: 5 } });
    const res = simulateSlide(p, createInitialState(p), { rover: 'N', dir: 'R' });
    expect(res.moved).toBe(true);
    expect(res.blockedBy).toBe('rover');
    expect(res.nextState.posN).toEqual({ r: 4, c: 4 });
    expect(res.nextState.posS).toEqual({ r: 4, c: 5 });
  });

  it('uses North rover as an anchor bumper for South rover', () => {
    const p = makeBlankPuzzle({ startN: { r: 2, c: 3 }, startS: { r: 6, c: 3 } });
    const res = simulateSlide(p, createInitialState(p), { rover: 'S', dir: 'U' });
    expect(res.moved).toBe(true);
    expect(res.blockedBy).toBe('rover');
    expect(res.nextState.posS).toEqual({ r: 3, c: 3 });
  });

  it('returns moved=false when directly adjacent to edge, rock, or other rover', () => {
    const p = makeBlankPuzzle({ startN: { r: 0, c: 0 }, startS: { r: 0, c: 1 } });
    p.grid[1][0] = 'rock';
    const s0 = createInitialState(p);

    const edgeBlocked = simulateSlide(p, s0, { rover: 'N', dir: 'U' });
    expect(edgeBlocked.moved).toBe(false);
    expect(edgeBlocked.blockedBy).toBe('edge');

    const rockBlocked = simulateSlide(p, s0, { rover: 'N', dir: 'D' });
    expect(rockBlocked.moved).toBe(false);
    expect(rockBlocked.blockedBy).toBe('rock');

    const roverBlocked = simulateSlide(p, s0, { rover: 'N', dir: 'R' });
    expect(roverBlocked.moved).toBe(false);
    expect(roverBlocked.blockedBy).toBe('rover');
  });
});

describe('GlacierSlide physics engine — thermal melt tiles', () => {
  it('cracks a melt tile into open water after 1 pass through it', () => {
    const p = makeBlankPuzzle({
      startN: { r: 3, c: 0 },
      meltCoords: [{ r: 3, c: 3 }],
    });
    p.grid[3][3] = 'melt';
    p.grid[3][6] = 'rock';

    const s0 = createInitialState(p);
    const res = simulateSlide(p, s0, { rover: 'N', dir: 'R' });
    expect(res.moved).toBe(true);
    expect(res.nextState.posN).toEqual({ r: 3, c: 5 });
    expect(res.crackedNow).toEqual([{ r: 3, c: 3 }]);
    expect(isTileCracked(p, res.nextState.crackedMask, { r: 3, c: 3 })).toBe(true);
  });

  it('keeps melt tile intact while resting on it, then cracks when rover slides off', () => {
    const p = makeBlankPuzzle({
      startN: { r: 3, c: 0 },
      meltCoords: [{ r: 3, c: 3 }],
    });
    p.grid[3][3] = 'melt';
    p.grid[3][4] = 'rock';

    const s0 = createInitialState(p);
    const step1 = simulateSlide(p, s0, { rover: 'N', dir: 'R' });
    expect(step1.nextState.posN).toEqual({ r: 3, c: 3 });
    expect(isTileCracked(p, step1.nextState.crackedMask, { r: 3, c: 3 })).toBe(false);

    const step2 = simulateSlide(p, step1.nextState, { rover: 'N', dir: 'D' });
    expect(step2.moved).toBe(true);
    expect(step2.crackedNow).toEqual([{ r: 3, c: 3 }]);
    expect(isTileCracked(p, step2.nextState.crackedMask, { r: 3, c: 3 })).toBe(true);
  });

  it('does not crack melt tile if rover fails to move from it', () => {
    const p = makeBlankPuzzle({
      startN: { r: 0, c: 0 },
      meltCoords: [{ r: 0, c: 0 }],
    });
    p.grid[0][0] = 'melt';
    const res = simulateSlide(p, createInitialState(p), { rover: 'N', dir: 'L' });
    expect(res.moved).toBe(false);
    expect(res.nextState.crackedMask).toBe(0);
  });

  it('sinks rover when sliding onto already cracked open meltwater', () => {
    const p = makeBlankPuzzle({
      startN: { r: 3, c: 0 },
      meltCoords: [{ r: 3, c: 3 }],
    });
    p.grid[3][3] = 'melt';
    p.grid[3][6] = 'rock';

    const s0 = createInitialState(p);
    const pass1 = simulateSlide(p, s0, { rover: 'N', dir: 'R' });
    expect(pass1.nextState.sunk).toBe(false);

    const pass2 = simulateSlide(p, pass1.nextState, { rover: 'N', dir: 'L' });
    expect(pass2.moved).toBe(true);
    expect(pass2.blockedBy).toBe('water');
    expect(pass2.nextState.sunk).toBe(true);
    expect(pass2.nextState.sunkRover).toBe('N');
    expect(pass2.nextState.sunkAt).toEqual({ r: 3, c: 3 });
  });

  it('ignores further slides once sunk', () => {
    const p = makeBlankPuzzle({
      startN: { r: 3, c: 0 },
      meltCoords: [{ r: 3, c: 2 }],
    });
    p.grid[3][2] = 'melt';
    const state1 = simulateSlide(p, createInitialState(p), { rover: 'N', dir: 'R' }).nextState;
    const sunkState = simulateSlide(p, state1, { rover: 'N', dir: 'L' }).nextState;
    expect(sunkState.sunk).toBe(true);

    const after = simulateSlide(p, sunkState, { rover: 'S', dir: 'U' });
    expect(after.moved).toBe(false);
    expect(after.nextState.sunk).toBe(true);
  });
});

describe('GlacierSlide physics engine — one-way katabatic wind shears', () => {
  it('allows sliding with wind_e and blocks opposing West entry', () => {
    const p = makeBlankPuzzle({ startN: { r: 2, c: 0 }, startS: { r: 2, c: 7 } });
    p.grid[2][3] = 'wind_e';

    const withWind = simulateSlide(p, createInitialState(p), { rover: 'N', dir: 'R' });
    expect(withWind.moved).toBe(true);
    expect(withWind.deflected).toBe(false);
    expect(withWind.nextState.posN).toEqual({ r: 2, c: 6 });

    const againstWind = simulateSlide(p, createInitialState(p), { rover: 'S', dir: 'L' });
    expect(againstWind.moved).toBe(true);
    expect(againstWind.blockedBy).toBe('headwind');
    expect(againstWind.nextState.posS).toEqual({ r: 2, c: 4 });
  });

  it('deflects perpendicular slides onto wind_e, wind_n, wind_s, wind_w', () => {
    const p = makeBlankPuzzle({ startN: { r: 0, c: 3 } });
    p.grid[2][3] = 'wind_e';
    p.grid[2][6] = 'rock';

    const deflectE = simulateSlide(p, createInitialState(p), { rover: 'N', dir: 'D' });
    expect(deflectE.deflected).toBe(true);
    expect(deflectE.nextState.posN).toEqual({ r: 2, c: 5 });

    const pN = makeBlankPuzzle({ startN: { r: 4, c: 0 } });
    pN.grid[4][3] = 'wind_n';
    pN.grid[1][3] = 'rock';
    const deflectN = simulateSlide(pN, createInitialState(pN), { rover: 'N', dir: 'R' });
    expect(deflectN.deflected).toBe(true);
    expect(deflectN.nextState.posN).toEqual({ r: 2, c: 3 });

    const pS = makeBlankPuzzle({ startN: { r: 1, c: 6 } });
    pS.grid[1][2] = 'wind_s';
    const deflectS = simulateSlide(pS, createInitialState(pS), { rover: 'N', dir: 'L' });
    expect(deflectS.deflected).toBe(true);
    expect(deflectS.nextState.posN).toEqual({ r: 7, c: 2 });

    const pW = makeBlankPuzzle({ startN: { r: 7, c: 5 } });
    pW.grid[3][5] = 'wind_w';
    const deflectW = simulateSlide(pW, createInitialState(pW), { rover: 'N', dir: 'U' });
    expect(deflectW.deflected).toBe(true);
    expect(deflectW.nextState.posN).toEqual({ r: 3, c: 0 });
  });

  it('blocks opposing entry for wind_n, wind_s, wind_w', () => {
    const p = makeBlankPuzzle({ startN: { r: 0, c: 2 }, startS: { r: 7, c: 4 } });
    p.grid[3][2] = 'wind_n';
    p.grid[4][4] = 'wind_s';

    const resN = simulateSlide(p, createInitialState(p), { rover: 'N', dir: 'D' });
    expect(resN.blockedBy).toBe('headwind');
    expect(resN.nextState.posN).toEqual({ r: 2, c: 2 });

    const resS = simulateSlide(p, createInitialState(p), { rover: 'S', dir: 'U' });
    expect(resS.blockedBy).toBe('headwind');
    expect(resS.nextState.posS).toEqual({ r: 5, c: 4 });
  });
});

describe('GlacierSlide physics engine — sub-glacial relay portals', () => {
  it('warps from portal A to portal B and preserves momentum', () => {
    const pA = { r: 1, c: 3 };
    const pB = { r: 5, c: 2 };
    const p = makeBlankPuzzle({ startN: { r: 1, c: 0 }, portals: [pA, pB] });
    p.grid[pA.r][pA.c] = 'portal';
    p.grid[pB.r][pB.c] = 'portal';
    p.grid[5][6] = 'rock';

    const res = simulateSlide(p, createInitialState(p), { rover: 'N', dir: 'R' });
    expect(res.warped).toBe(true);
    expect(res.nextState.posN).toEqual({ r: 5, c: 5 });
  });

  it('stops on entry portal if exit portal is occupied by the paired rover', () => {
    const pA = { r: 1, c: 3 };
    const pB = { r: 5, c: 2 };
    const p = makeBlankPuzzle({
      startN: { r: 1, c: 0 },
      startS: { r: 5, c: 2 },
      portals: [pA, pB],
    });
    p.grid[pA.r][pA.c] = 'portal';
    p.grid[pB.r][pB.c] = 'portal';
    p.grid[1][4] = 'rock';

    const res = simulateSlide(p, createInitialState(p), { rover: 'N', dir: 'R' });
    expect(res.warped).toBe(false);
    expect(res.nextState.posN).toEqual(pA);
  });

  it('terminates safely on cyclic portal+wind loop via step cap', () => {
    const pA = { r: 2, c: 2 };
    const pB = { r: 2, c: 5 };
    const p = makeBlankPuzzle({ startN: { r: 2, c: 0 }, portals: [pA, pB] });
    p.grid[pA.r][pA.c] = 'portal';
    p.grid[pB.r][pB.c] = 'portal';
    p.grid[2][6] = 'wind_w';

    const res = simulateSlide(p, createInitialState(p), { rover: 'N', dir: 'R' });
    expect(res.moved).toBe(true);
    expect(res.path.length).toBeLessThanOrEqual(60);
  });
});

describe('GlacierSlide BFS optimality & 14-day UTC determinism', () => {
  const DATES_14 = [
    '2026-12-01',
    '2026-12-02',
    '2026-12-03',
    '2026-12-04',
    '2026-12-05',
    '2026-12-06',
    '2026-12-07',
    '2026-12-08',
    '2026-12-09',
    '2026-12-10',
    '2026-12-11',
    '2026-12-12',
    '2026-12-13',
    '2026-12-14',
  ];

  it.each(DATES_14)(
    'generates deterministic, BFS-optimal daily puzzle for UTC %s',
    (dateKey) => {
      const p1 = generateDailyPuzzle(dateKey);
      const p2 = generateDailyPuzzle(dateKey);
      expect(p1).toEqual(p2);
      expect(p1.parSlides).toBeGreaterThanOrEqual(5);
      expect(p1.parSlides).toBeLessThanOrEqual(7);
      expect(p1.optimalSolution).toHaveLength(p1.parSlides);

      // Verify optimalSolution actually solves the puzzle without sinking
      const end = applyMoves(p1, p1.optimalSolution);
      expect(end.sunk).toBe(false);
      expect(end.isSolved).toBe(true);

      // Verify solving in < parSlides is mathematically impossible
      const impossible = solvePuzzleBfs(p1, undefined, p1.parSlides - 1);
      expect(impossible).toBeNull();
    }
  );

  it('produces distinct puzzles across consecutive UTC dates', () => {
    const a = generateDailyPuzzle('2026-12-03');
    const b = generateDailyPuzzle('2026-12-04');
    expect(a.id).not.toBe(b.id);
    expect(a.puzzleNumber + 1).toBe(b.puzzleNumber);
    expect(JSON.stringify(a.grid)).not.toBe(JSON.stringify(b.grid));
  });

  it('computes UTC date utilities and 7-day archive keys accurately', () => {
    expect(getUtcDateKey(new Date('2026-12-03T23:59:59Z'))).toBe('2026-12-03');
    expect(getPrevUtcDateKey('2026-12-03', 1)).toBe('2026-12-02');
    expect(getPrevUtcDateKey('2026-03-01', 1)).toBe('2026-02-28');
    expect(getRecentUtcDateKeys(7, '2026-12-03')).toEqual([
      '2026-12-03',
      '2026-12-02',
      '2026-12-01',
      '2026-11-30',
      '2026-11-29',
      '2026-11-28',
      '2026-11-27',
    ]);
    expect(getPuzzleNumber('2026-01-01')).toBe(1);
    expect(getPuzzleNumber('2026-12-03')).toBeGreaterThan(300);
  });
});

describe('GlacierSlide 1-step Optimal Hint & Practice modes', () => {
  it('follows getOptimalHint step-by-step to solve daily puzzle in exact parSlides', () => {
    const puzzle = generateDailyPuzzle('2026-12-03');
    let state = createInitialState(puzzle);
    let steps = 0;

    while (!state.isSolved && steps < puzzle.parSlides + 2) {
      const hint = getOptimalHint(puzzle, state);
      expect(hint.unreachable).toBe(false);
      expect(hint.move).not.toBeNull();
      expect(hint.remainingSlides).toBe(puzzle.parSlides - steps);
      const res = simulateSlide(puzzle, state, hint.move!);
      expect(res.moved).toBe(true);
      expect(res.nextState.sunk).toBe(false);
      state = res.nextState;
      steps++;
    }

    expect(state.isSolved).toBe(true);
    expect(steps).toBe(puzzle.parSlides);
  });

  it('reports unreachable hint when rover is sunk and 0 remaining when solved', () => {
    const p = makeBlankPuzzle({
      startN: { r: 3, c: 0 },
      meltCoords: [{ r: 3, c: 2 }],
    });
    p.grid[3][2] = 'melt';
    const s1 = simulateSlide(p, createInitialState(p), { rover: 'N', dir: 'R' }).nextState;
    const sunkState = simulateSlide(p, s1, { rover: 'N', dir: 'L' }).nextState;
    const sunkHint = getOptimalHint(p, sunkState);
    expect(sunkHint.unreachable).toBe(true);
    expect(sunkHint.move).toBeNull();

    const daily = generateDailyPuzzle('2026-12-05');
    const solvedState = applyMoves(daily, daily.optimalSolution);
    const solvedHint = getOptimalHint(daily, solvedState);
    expect(solvedHint.unreachable).toBe(false);
    expect(solvedHint.remainingSlides).toBe(0);
    expect(solvedHint.move).toBeNull();
  });

  it('generates solvable Easy and Master practice puzzles within target par bounds', () => {
    const easy = generatePracticePuzzle('easy', 'seed-alpha');
    expect(easy.difficulty).toBe('easy');
    expect(easy.parSlides).toBeGreaterThanOrEqual(4);
    expect(easy.parSlides).toBeLessThanOrEqual(6);
    expect(applyMoves(easy, easy.optimalSolution).isSolved).toBe(true);

    const master = generatePracticePuzzle('master', 'seed-omega');
    expect(master.difficulty).toBe('master');
    expect(master.parSlides).toBeGreaterThanOrEqual(6);
    expect(applyMoves(master, master.optimalSolution).isSolved).toBe(true);
  });
});

describe('GlacierSlide medals, formatting & spoiler-free share card', () => {
  it('assigns Gold, Silver, and Bronze tiers accurately', () => {
    expect(computeRatingTier(6, 6, 0)).toBe('Gold');
    expect(computeRatingTier(5, 6, 0)).toBe('Gold');
    expect(computeRatingTier(6, 6, 1)).toBe('Silver');
    expect(computeRatingTier(8, 6, 0)).toBe('Silver');
    expect(computeRatingTier(9, 6, 0)).toBe('Bronze');
  });

  it('formats elapsed time cleanly', () => {
    expect(formatElapsedTime(0)).toBe('0:00');
    expect(formatElapsedTime(9)).toBe('0:09');
    expect(formatElapsedTime(65)).toBe('1:05');
    expect(formatElapsedTime(-4)).toBe('0:00');
  });

  it('builds a spoiler-free share card containing ❄, ◆, ▲ without leaking coordinates or directions', () => {
    const puzzle = generateDailyPuzzle('2026-12-03');
    const card = buildSpoilerFreeShareCard({
      puzzle,
      moves: puzzle.optimalSolution,
      crackedCountsPerMove: puzzle.optimalSolution.map((_, i) => (i === 1 ? 1 : 0)),
      elapsedSec: 42,
      hintsUsed: 0,
      streak: 4,
    });

    expect(card).toContain(`GlacierSlide #${puzzle.puzzleNumber}`);
    expect(card).toContain('2026-12-03');
    expect(card).toContain('Gold');
    expect(card).toContain('0:42');
    expect(card).toContain('Streak 4d');
    expect(card).toContain('❄');
    expect(card).toContain('◆');
    expect(card).toContain('▲');
    // Must never leak coordinates or raw direction sequences
    expect(card).not.toMatch(/\(\d,\s*\d\)/);
    expect(card).not.toMatch(/\b(U|D|L|R)\b/);
  });

  it('pluralizes hint counts properly in share card', () => {
    const puzzle = generateDailyPuzzle('2026-12-06');
    const c1 = buildSpoilerFreeShareCard({
      puzzle,
      moves: puzzle.optimalSolution,
      elapsedSec: 30,
      hintsUsed: 1,
      streak: 1,
    });
    const c2 = buildSpoilerFreeShareCard({
      puzzle,
      moves: puzzle.optimalSolution,
      elapsedSec: 30,
      hintsUsed: 2,
      streak: 1,
    });
    expect(c1).toContain('1 hint ·');
    expect(c2).toContain('2 hints ·');
  });
});

describe('GlacierSlide additional edge cases & coordinate helpers', () => {
  it('validates sameCoord, coordKey, and isTileCracked defaults', () => {
    expect(sameCoord({ r: 2, c: 5 }, { r: 2, c: 5 })).toBe(true);
    expect(sameCoord({ r: 2, c: 5 }, { r: 5, c: 2 })).toBe(false);
    expect(coordKey({ r: 3, c: 7 })).toBe('3,7');

    const p = makeBlankPuzzle({ meltCoords: [{ r: 4, c: 4 }] });
    p.grid[4][4] = 'melt';
    expect(isTileCracked(p, 0, { r: 4, c: 4 })).toBe(false);
    expect(isTileCracked(p, 1, { r: 4, c: 4 })).toBe(true);
    expect(isTileCracked(p, 1, { r: 0, c: 0 })).toBe(false);
  });

  it('blocks Eastward entry into wind_w and stops on wind tile if exit is rock', () => {
    const p = makeBlankPuzzle({ startN: { r: 3, c: 0 }, startS: { r: 0, c: 3 } });
    p.grid[3][4] = 'wind_w';
    const blocked = simulateSlide(p, createInitialState(p), { rover: 'N', dir: 'R' });
    expect(blocked.blockedBy).toBe('headwind');
    expect(blocked.nextState.posN).toEqual({ r: 3, c: 3 });

    const p2 = makeBlankPuzzle({ startN: { r: 0, c: 3 } });
    p2.grid[3][3] = 'wind_e';
    p2.grid[3][4] = 'rock';
    const stopOnWind = simulateSlide(p2, createInitialState(p2), { rover: 'N', dir: 'D' });
    expect(stopOnWind.deflected).toBe(true);
    expect(stopOnWind.blockedBy).toBe('rock');
    expect(stopOnWind.nextState.posN).toEqual({ r: 3, c: 3 });
  });

  it('handles applyMoves with empty list and stops early when sunk', () => {
    const p = makeBlankPuzzle({
      startN: { r: 3, c: 0 },
      meltCoords: [{ r: 3, c: 2 }],
    });
    p.grid[3][2] = 'melt';
    const empty = applyMoves(p, []);
    expect(empty.posN).toEqual({ r: 0, c: 0 }.r === 0 ? { r: 3, c: 0 } : empty.posN);
    expect(empty.sunk).toBe(false);

    const sunkRun = applyMoves(p, [
      { rover: 'N', dir: 'R' },
      { rover: 'N', dir: 'L' },
      { rover: 'S', dir: 'U' },
    ]);
    expect(sunkRun.sunk).toBe(true);
    expect(sunkRun.posS).toEqual({ r: 7, c: 7 });
  });

  it.each(['s1', 's2', 's3', 's4', 's5'])(
    'generates deterministic solvable practice easy & master puzzles for seed %s',
    (seed) => {
      const e1 = generatePracticePuzzle('easy', seed);
      const e2 = generatePracticePuzzle('easy', seed);
      expect(e1).toEqual(e2);
      expect(applyMoves(e1, e1.optimalSolution).isSolved).toBe(true);

      const m1 = generatePracticePuzzle('master', seed);
      const m2 = generatePracticePuzzle('master', seed);
      expect(m1).toEqual(m2);
      expect(applyMoves(m1, m1.optimalSolution).isSolved).toBe(true);
    }
  );
});
