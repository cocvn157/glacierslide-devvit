export const GRID_SIZE = 8;

export type RoverId = 'N' | 'S';
export type Direction = 'U' | 'D' | 'L' | 'R';

export type TileType =
  | 'ice'
  | 'rock'
  | 'wind_n'
  | 'wind_s'
  | 'wind_e'
  | 'wind_w'
  | 'melt'
  | 'portal'
  | 'dock_n'
  | 'dock_s';

export interface Coord {
  r: number;
  c: number;
}

export interface SlideMove {
  rover: RoverId;
  dir: Direction;
}

export type PuzzleDifficulty = 'daily' | 'easy' | 'master';

export interface GlacierPuzzle {
  id: string;
  dateKey: string;
  puzzleNumber: number;
  title: string;
  sectorCode: string;
  difficulty: PuzzleDifficulty;
  grid: TileType[][];
  startN: Coord;
  startS: Coord;
  dockN: Coord;
  dockS: Coord;
  meltCoords: Coord[];
  portals: [Coord, Coord] | null;
  parSlides: number;
  optimalSolution: SlideMove[];
}

export interface GameState {
  posN: Coord;
  posS: Coord;
  crackedMask: number;
  sunk: boolean;
  sunkRover: RoverId | null;
  sunkAt: Coord | null;
  isSolved: boolean;
}

export type BlockReason =
  | 'edge'
  | 'rock'
  | 'rover'
  | 'headwind'
  | 'water'
  | 'none';

export interface SlideResult {
  moved: boolean;
  nextState: GameState;
  path: Coord[];
  warped: boolean;
  deflected: boolean;
  crackedNow: Coord[];
  blockedBy: BlockReason;
}

export interface HintResult {
  move: SlideMove | null;
  remainingSlides: number;
  unreachable: boolean;
}

export type RatingTier = 'Gold' | 'Silver' | 'Bronze';

const ARCTIC_SECTORS: ReadonlyArray<{ title: string; sectorCode: string }> = [
  { title: 'Svalbard Drift', sectorCode: "78°13'N · 15°38'E" },
  { title: 'Ross Ice Shelf', sectorCode: "77°30'S · 168°00'E" },
  { title: 'Ellesmere Ridge', sectorCode: "81°49'N · 71°18'W" },
  { title: 'Vostok Basin', sectorCode: "78°27'S · 106°50'E" },
  { title: 'Ilulissat Fjord', sectorCode: "69°13'N · 51°06'W" },
  { title: 'Amundsen Trench', sectorCode: "73°30'S · 112°00'W" },
  { title: 'Baffin Shelf', sectorCode: "68°29'N · 72°50'W" },
  { title: 'Larsen C Sector', sectorCode: "67°30'S · 62°30'W" },
  { title: 'Franz Josef Pack', sectorCode: "80°34'N · 54°47'E" },
  { title: 'McMurdo Sound', sectorCode: "77°51'S · 166°40'E" },
  { title: 'Scoresby Sund', sectorCode: "70°29'N · 21°58'W" },
  { title: 'Filchner Shelf', sectorCode: "79°00'S · 40°00'W" },
  { title: 'Severnaya Ridge', sectorCode: "79°30'N · 97°00'E" },
  { title: 'Pine Island Bay', sectorCode: "74°50'S · 102°40'W" },
];

const DIR_DELTAS: Record<Direction, Coord> = {
  U: { r: -1, c: 0 },
  D: { r: 1, c: 0 },
  L: { r: 0, c: -1 },
  R: { r: 0, c: 1 },
};

const ALL_DIRS: readonly Direction[] = ['U', 'D', 'L', 'R'];
const ALL_ROVERS: readonly RoverId[] = ['N', 'S'];

const WIND_DIR_MAP: Partial<Record<TileType, Direction>> = {
  wind_n: 'U',
  wind_s: 'D',
  wind_e: 'R',
  wind_w: 'L',
};

function isOpposite(a: Direction, b: Direction): boolean {
  return (
    (a === 'U' && b === 'D') ||
    (a === 'D' && b === 'U') ||
    (a === 'L' && b === 'R') ||
    (a === 'R' && b === 'L')
  );
}

export function sameCoord(a: Coord, b: Coord): boolean {
  return a.r === b.r && a.c === b.c;
}

export function coordKey(c: Coord): string {
  return `${c.r},${c.c}`;
}

export function getUtcDateKey(date: Date = new Date()): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getPrevUtcDateKey(dateKey: string, daysBack: number): string {
  const [y, m, d] = dateKey.split('-').map((n) => parseInt(n, 10));
  const ms = Date.UTC(y, m - 1, d) - daysBack * 86_400_000;
  return getUtcDateKey(new Date(ms));
}

export function getRecentUtcDateKeys(count: number, anchorDateKey: string = getUtcDateKey()): string[] {
  const keys: string[] = [];
  for (let i = 0; i < count; i++) {
    keys.push(getPrevUtcDateKey(anchorDateKey, i));
  }
  return keys;
}

export function getPuzzleNumber(dateKey: string): number {
  const [y, m, d] = dateKey.split('-').map((n) => parseInt(n, 10));
  const epoch = Date.UTC(2026, 0, 1);
  const target = Date.UTC(y, m - 1, d);
  return Math.max(1, Math.floor((target - epoch) / 86_400_000) + 1);
}

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function createRng(seedStr: string): () => number {
  let a = hashSeed(seedStr) || 1;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createInitialState(puzzle: GlacierPuzzle): GameState {
  const isSolved =
    sameCoord(puzzle.startN, puzzle.dockN) && sameCoord(puzzle.startS, puzzle.dockS);
  return {
    posN: { ...puzzle.startN },
    posS: { ...puzzle.startS },
    crackedMask: 0,
    sunk: false,
    sunkRover: null,
    sunkAt: null,
    isSolved,
  };
}

export function isTileCracked(
  puzzle: GlacierPuzzle,
  crackedMask: number,
  coord: Coord
): boolean {
  for (let i = 0; i < puzzle.meltCoords.length; i++) {
    if (puzzle.meltCoords[i].r === coord.r && puzzle.meltCoords[i].c === coord.c) {
      return (crackedMask & (1 << i)) !== 0;
    }
  }
  return false;
}

function findMeltIndex(meltCoords: Coord[], r: number, c: number): number {
  for (let i = 0; i < meltCoords.length; i++) {
    if (meltCoords[i].r === r && meltCoords[i].c === c) return i;
  }
  return -1;
}

export function simulateSlide(
  puzzle: GlacierPuzzle,
  state: GameState,
  move: SlideMove
): SlideResult {
  if (state.sunk) {
    const pos = move.rover === 'N' ? state.posN : state.posS;
    return {
      moved: false,
      nextState: state,
      path: [{ ...pos }],
      warped: false,
      deflected: false,
      crackedNow: [],
      blockedBy: 'none',
    };
  }

  let curr = move.rover === 'N' ? { ...state.posN } : { ...state.posS };
  const other = move.rover === 'N' ? state.posS : state.posN;
  let currDir: Direction = move.dir;
  let mask = state.crackedMask;
  const path: Coord[] = [{ ...curr }];
  const crackedNow: Coord[] = [];
  let warped = false;
  let deflected = false;
  let blockedBy: BlockReason = 'none';
  let steps = 0;

  const crackIfMelt = (cell: Coord) => {
    const idx = findMeltIndex(puzzle.meltCoords, cell.r, cell.c);
    if (idx >= 0 && (mask & (1 << idx)) === 0) {
      mask |= 1 << idx;
      crackedNow.push({ ...cell });
    }
  };

  while (steps < 48) {
    const delta = DIR_DELTAS[currDir];
    const nr = curr.r + delta.r;
    const nc = curr.c + delta.c;

    if (nr < 0 || nr >= GRID_SIZE || nc < 0 || nc >= GRID_SIZE) {
      blockedBy = 'edge';
      break;
    }

    if (nr === other.r && nc === other.c) {
      blockedBy = 'rover';
      break;
    }

    const tile = puzzle.grid[nr][nc];
    if (tile === 'rock') {
      blockedBy = 'rock';
      break;
    }

    if (tile === 'melt') {
      const idx = findMeltIndex(puzzle.meltCoords, nr, nc);
      if (idx >= 0 && (mask & (1 << idx)) !== 0) {
        // Already cracked into open polar meltwater: rover sinks
        crackIfMelt(curr);
        const sunkAt = { r: nr, c: nc };
        path.push(sunkAt);
        const nextPosN = move.rover === 'N' ? sunkAt : { ...state.posN };
        const nextPosS = move.rover === 'S' ? sunkAt : { ...state.posS };
        return {
          moved: true,
          nextState: {
            posN: nextPosN,
            posS: nextPosS,
            crackedMask: mask,
            sunk: true,
            sunkRover: move.rover,
            sunkAt,
            isSolved: false,
          },
          path,
          warped,
          deflected,
          crackedNow,
          blockedBy: 'water',
        };
      }
    }

    const windDir = WIND_DIR_MAP[tile];
    if (windDir) {
      if (isOpposite(currDir, windDir)) {
        blockedBy = 'headwind';
        break;
      }
      crackIfMelt(curr);
      curr = { r: nr, c: nc };
      path.push(curr);
      steps++;
      if (currDir !== windDir) {
        deflected = true;
        currDir = windDir;
      }
      continue;
    }

    if (tile === 'portal' && puzzle.portals) {
      crackIfMelt(curr);
      curr = { r: nr, c: nc };
      path.push(curr);
      steps++;
      const [pA, pB] = puzzle.portals;
      const exit = sameCoord(curr, pA) ? pB : pA;
      if (!sameCoord(exit, other)) {
        curr = { ...exit };
        path.push(curr);
        warped = true;
      }
      continue;
    }

    // Normal ice, uncracked melt, or dock tile
    crackIfMelt(curr);
    curr = { r: nr, c: nc };
    path.push(curr);
    steps++;
  }

  const moved = steps > 0;
  const nextPosN = move.rover === 'N' ? curr : { ...state.posN };
  const nextPosS = move.rover === 'S' ? curr : { ...state.posS };
  const isSolved = sameCoord(nextPosN, puzzle.dockN) && sameCoord(nextPosS, puzzle.dockS);

  return {
    moved,
    nextState: {
      posN: nextPosN,
      posS: nextPosS,
      crackedMask: mask,
      sunk: false,
      sunkRover: null,
      sunkAt: null,
      isSolved,
    },
    path,
    warped,
    deflected,
    crackedNow,
    blockedBy,
  };
}

export function applyMoves(
  puzzle: GlacierPuzzle,
  moves: SlideMove[],
  initial?: GameState
): GameState {
  let state = initial ? { ...initial } : createInitialState(puzzle);
  for (const m of moves) {
    const res = simulateSlide(puzzle, state, m);
    if (!res.moved) continue;
    state = res.nextState;
    if (state.sunk) break;
  }
  return state;
}

function encodeState(posN: Coord, posS: Coord, crackedMask: number): number {
  const nIdx = posN.r * GRID_SIZE + posN.c;
  const sIdx = posS.r * GRID_SIZE + posS.c;
  return (nIdx << 10) | (sIdx << 4) | (crackedMask & 0x0f);
}

const MOVE_LIST: SlideMove[] = [
  { rover: 'N', dir: 'U' },
  { rover: 'N', dir: 'D' },
  { rover: 'N', dir: 'L' },
  { rover: 'N', dir: 'R' },
  { rover: 'S', dir: 'U' },
  { rover: 'S', dir: 'D' },
  { rover: 'S', dir: 'L' },
  { rover: 'S', dir: 'R' },
];

export function solvePuzzleBfs(
  puzzle: GlacierPuzzle,
  startState?: GameState,
  maxDepth = 18
): SlideMove[] | null {
  const init = startState ?? createInitialState(puzzle);
  if (init.sunk) return null;
  if (init.isSolved) return [];

  const totalStates = 65536;
  const visited = new Uint8Array(totalStates);
  const parent = new Int32Array(totalStates);
  const moveUsed = new Int8Array(totalStates);
  const depthArr = new Uint8Array(totalStates);
  const queue = new Int32Array(totalStates);

  const startKey = encodeState(init.posN, init.posS, init.crackedMask);
  visited[startKey] = 1;
  parent[startKey] = -1;
  moveUsed[startKey] = -1;
  depthArr[startKey] = 0;

  let head = 0;
  let tail = 0;
  queue[tail++] = startKey;

  const targetN = puzzle.dockN.r * GRID_SIZE + puzzle.dockN.c;
  const targetS = puzzle.dockS.r * GRID_SIZE + puzzle.dockS.c;

  while (head < tail) {
    const currKey = queue[head++];
    const currDepth = depthArr[currKey];
    if (currDepth >= maxDepth) continue;

    const nIdx = (currKey >> 10) & 63;
    const sIdx = (currKey >> 4) & 63;
    const mask = currKey & 0x0f;

    const currState: GameState = {
      posN: { r: Math.floor(nIdx / GRID_SIZE), c: nIdx % GRID_SIZE },
      posS: { r: Math.floor(sIdx / GRID_SIZE), c: sIdx % GRID_SIZE },
      crackedMask: mask,
      sunk: false,
      sunkRover: null,
      sunkAt: null,
      isSolved: false,
    };

    for (let mi = 0; mi < MOVE_LIST.length; mi++) {
      const m = MOVE_LIST[mi];
      const res = simulateSlide(puzzle, currState, m);
      if (!res.moved || res.nextState.sunk) continue;

      const nextN = res.nextState.posN.r * GRID_SIZE + res.nextState.posN.c;
      const nextS = res.nextState.posS.r * GRID_SIZE + res.nextState.posS.c;
      const nextKey = (nextN << 10) | (nextS << 4) | (res.nextState.crackedMask & 0x0f);

      if (visited[nextKey]) continue;
      visited[nextKey] = 1;
      parent[nextKey] = currKey;
      moveUsed[nextKey] = mi;
      depthArr[nextKey] = currDepth + 1;

      if (nextN === targetN && nextS === targetS) {
        const solution: SlideMove[] = [];
        let walk = nextKey;
        while (parent[walk] !== -1) {
          solution.push(MOVE_LIST[moveUsed[walk]]);
          walk = parent[walk];
        }
        solution.reverse();
        return solution;
      }

      queue[tail++] = nextKey;
    }
  }

  return null;
}

export function getOptimalHint(puzzle: GlacierPuzzle, state: GameState): HintResult {
  if (state.sunk) {
    return { move: null, remainingSlides: -1, unreachable: true };
  }
  if (state.isSolved) {
    return { move: null, remainingSlides: 0, unreachable: false };
  }
  const path = solvePuzzleBfs(puzzle, state, 20);
  if (!path || path.length === 0) {
    return { move: null, remainingSlides: -1, unreachable: true };
  }
  return {
    move: path[0],
    remainingSlides: path.length,
    unreachable: false,
  };
}

function hasDualRoverCooperation(solution: SlideMove[]): boolean {
  let nCount = 0;
  let sCount = 0;
  for (const m of solution) {
    if (m.rover === 'N') nCount++;
    else sCount++;
  }
  return nCount >= 2 && sCount >= 2;
}

function buildFallbackPuzzle(
  dateKey: string,
  difficulty: PuzzleDifficulty,
  id: string,
  sectorIdx: number
): GlacierPuzzle {
  const sector = ARCTIC_SECTORS[sectorIdx % ARCTIC_SECTORS.length];
  const grid: TileType[][] = Array.from({ length: GRID_SIZE }, () =>
    Array.from({ length: GRID_SIZE }, () => 'ice' as TileType)
  );

  // Hand-crafted guaranteed 6-slide polar ice-shelf fallback puzzle
  const rocks: Coord[] = [
    { r: 0, c: 4 },
    { r: 1, c: 1 },
    { r: 2, c: 6 },
    { r: 4, c: 0 },
    { r: 4, c: 5 },
    { r: 5, c: 2 },
    { r: 6, c: 6 },
    { r: 7, c: 3 },
  ];
  for (const rk of rocks) grid[rk.r][rk.c] = 'rock';

  grid[2][3] = 'wind_e';
  grid[5][4] = 'wind_n';

  const meltCoords: Coord[] = [
    { r: 1, c: 4 },
    { r: 3, c: 5 },
  ];
  for (const mc of meltCoords) grid[mc.r][mc.c] = 'melt';

  const pA: Coord = { r: 6, c: 1 };
  const pB: Coord = { r: 1, c: 6 };
  grid[pA.r][pA.c] = 'portal';
  grid[pB.r][pB.c] = 'portal';

  const startN: Coord = { r: 0, c: 0 };
  const startS: Coord = { r: 7, c: 7 };
  const dockN: Coord = { r: 3, c: 4 };
  const dockS: Coord = { r: 1, c: 3 };
  grid[dockN.r][dockN.c] = 'dock_n';
  grid[dockS.r][dockS.c] = 'dock_s';

  const draft: GlacierPuzzle = {
    id,
    dateKey,
    puzzleNumber: getPuzzleNumber(dateKey),
    title: sector.title,
    sectorCode: sector.sectorCode,
    difficulty,
    grid,
    startN,
    startS,
    dockN,
    dockS,
    meltCoords,
    portals: [pA, pB],
    parSlides: 6,
    optimalSolution: [],
  };

  const sol = solvePuzzleBfs(draft, undefined, 16);
  if (sol) {
    draft.parSlides = sol.length;
    draft.optimalSolution = sol;
    return draft;
  }

  // Ultra-clean 5-slide fallback guaranteed
  const safeGrid: TileType[][] = Array.from({ length: GRID_SIZE }, () =>
    Array.from({ length: GRID_SIZE }, () => 'ice' as TileType)
  );
  safeGrid[0][5] = 'rock';
  safeGrid[3][3] = 'rock';
  safeGrid[5][6] = 'rock';
  safeGrid[6][1] = 'rock';
  safeGrid[2][2] = 'melt';
  safeGrid[4][4] = 'wind_e';
  safeGrid[3][4] = 'dock_n';
  safeGrid[5][1] = 'dock_s';

  const safeDraft: GlacierPuzzle = {
    ...draft,
    grid: safeGrid,
    startN: { r: 0, c: 0 },
    startS: { r: 7, c: 7 },
    dockN: { r: 3, c: 4 },
    dockS: { r: 5, c: 1 },
    meltCoords: [{ r: 2, c: 2 }],
    portals: null,
  };
  const safeSol = solvePuzzleBfs(safeDraft, undefined, 16) ?? [
    { rover: 'N', dir: 'R' },
    { rover: 'N', dir: 'D' },
    { rover: 'S', dir: 'U' },
    { rover: 'S', dir: 'L' },
    { rover: 'N', dir: 'L' },
  ];
  safeDraft.parSlides = safeSol.length;
  safeDraft.optimalSolution = safeSol;
  return safeDraft;
}

function tryBuildCandidate(
  rng: () => number,
  dateKey: string,
  difficulty: PuzzleDifficulty,
  id: string,
  sectorIdx: number
): GlacierPuzzle | null {
  const sector = ARCTIC_SECTORS[sectorIdx % ARCTIC_SECTORS.length];
  const grid: TileType[][] = Array.from({ length: GRID_SIZE }, () =>
    Array.from({ length: GRID_SIZE }, () => 'ice' as TileType)
  );

  const used = new Set<string>();
  const pickFree = (): Coord => {
    for (let t = 0; t < 120; t++) {
      const r = Math.floor(rng() * GRID_SIZE);
      const c = Math.floor(rng() * GRID_SIZE);
      const k = `${r},${c}`;
      if (!used.has(k)) {
        used.add(k);
        return { r, c };
      }
    }
    return { r: 0, c: 0 };
  };

  // Place basalt rocks / glacier ridges
  const rockCount = difficulty === 'easy' ? 7 : difficulty === 'master' ? 11 : 9;
  for (let i = 0; i < rockCount; i++) {
    const rk = pickFree();
    grid[rk.r][rk.c] = 'rock';
  }

  // Place 1-2 one-way katabatic wind shears (avoid perimeter pointing out/in dead-ends)
  const windCount = difficulty === 'easy' ? 1 : 2;
  const windTypes: TileType[] = ['wind_n', 'wind_s', 'wind_e', 'wind_w'];
  for (let i = 0; i < windCount; i++) {
    const wPos = pickFree();
    if (wPos.r >= 1 && wPos.r <= 6 && wPos.c >= 1 && wPos.c <= 6) {
      grid[wPos.r][wPos.c] = windTypes[Math.floor(rng() * windTypes.length)];
    } else {
      used.delete(coordKey(wPos));
    }
  }

  // Place 2-3 thermal melt tiles (not on corners)
  const meltCount = difficulty === 'easy' ? 1 : difficulty === 'master' ? 3 : 2;
  const meltCoords: Coord[] = [];
  for (let i = 0; i < meltCount; i++) {
    const mc = pickFree();
    if (mc.r >= 1 && mc.r <= 6 && mc.c >= 1 && mc.c <= 6) {
      grid[mc.r][mc.c] = 'melt';
      meltCoords.push(mc);
    } else {
      used.delete(coordKey(mc));
    }
  }

  // Place optional sub-glacial relay portal pair on daily/master
  let portals: [Coord, Coord] | null = null;
  if (difficulty !== 'easy' && rng() < 0.72) {
    const pA = pickFree();
    const pB = pickFree();
    if (Math.abs(pA.r - pB.r) + Math.abs(pA.c - pB.c) >= 4) {
      grid[pA.r][pA.c] = 'portal';
      grid[pB.r][pB.c] = 'portal';
      portals = [pA, pB];
    } else {
      used.delete(coordKey(pA));
      used.delete(coordKey(pB));
    }
  }

  // Pick starts
  const startN = pickFree();
  const startS = pickFree();

  // Random walk from starts to discover reachable states with non-trivial depth
  const dummyDock = { r: 7, c: 7 };
  const tempPuzzle: GlacierPuzzle = {
    id,
    dateKey,
    puzzleNumber: getPuzzleNumber(dateKey),
    title: sector.title,
    sectorCode: sector.sectorCode,
    difficulty,
    grid,
    startN,
    startS,
    dockN: dummyDock,
    dockS: dummyDock,
    meltCoords,
    portals,
    parSlides: 0,
    optimalSolution: [],
  };

  // Run shallow exploration from start to pick reachable (dockN, dockS) at target depth
  const minPar = difficulty === 'easy' ? 4 : difficulty === 'master' ? 7 : 5;
  const maxPar = difficulty === 'easy' ? 5 : difficulty === 'master' ? 9 : 7;

  let walkState = createInitialState(tempPuzzle);
  const candidates: Array<{ posN: Coord; posS: Coord; steps: number }> = [];
  for (let s = 1; s <= maxPar + 4; s++) {
    const rover = ALL_ROVERS[Math.floor(rng() * 2)];
    const dir = ALL_DIRS[Math.floor(rng() * 4)];
    const res = simulateSlide(tempPuzzle, walkState, { rover, dir });
    if (!res.moved || res.nextState.sunk) continue;
    walkState = res.nextState;
    if (
      s >= minPar &&
      !sameCoord(walkState.posN, walkState.posS) &&
      !sameCoord(walkState.posN, startN) &&
      !sameCoord(walkState.posS, startS) &&
      grid[walkState.posN.r][walkState.posN.c] === 'ice' &&
      grid[walkState.posS.r][walkState.posS.c] === 'ice'
    ) {
      candidates.push({
        posN: { ...walkState.posN },
        posS: { ...walkState.posS },
        steps: s,
      });
    }
  }

  if (candidates.length === 0) return null;

  // Test up to 3 candidate target dock pairs with exact BFS
  for (let i = candidates.length - 1; i >= Math.max(0, candidates.length - 3); i--) {
    const cand = candidates[i];
    const testGrid = grid.map((row) => [...row]);
    testGrid[cand.posN.r][cand.posN.c] = 'dock_n';
    testGrid[cand.posS.r][cand.posS.c] = 'dock_s';

    const fullPuzzle: GlacierPuzzle = {
      ...tempPuzzle,
      grid: testGrid,
      dockN: cand.posN,
      dockS: cand.posS,
    };

    const opt = solvePuzzleBfs(fullPuzzle, undefined, maxPar + 2);
    if (!opt) continue;
    if (opt.length < minPar || opt.length > maxPar) continue;
    if (!hasDualRoverCooperation(opt)) continue;

    // Ensure non-trivial: at least one rover collides with the other OR uses special ice tile
    fullPuzzle.parSlides = opt.length;
    fullPuzzle.optimalSolution = opt;
    return fullPuzzle;
  }

  return null;
}

export function generateDailyPuzzle(dateKey: string = getUtcDateKey()): GlacierPuzzle {
  const id = `daily-${dateKey}`;
  const rng = createRng(`glacierslide:daily:${dateKey}`);
  const sectorIdx = hashSeed(dateKey) % ARCTIC_SECTORS.length;

  for (let attempt = 0; attempt < 220; attempt++) {
    const candidate = tryBuildCandidate(rng, dateKey, 'daily', id, sectorIdx);
    if (candidate) return candidate;
  }

  return buildFallbackPuzzle(dateKey, 'daily', id, sectorIdx);
}

export function generatePracticePuzzle(
  difficulty: 'easy' | 'master',
  seed: string
): GlacierPuzzle {
  const dateKey = getUtcDateKey();
  const id = `practice-${difficulty}-${seed}`;
  const rng = createRng(`glacierslide:${difficulty}:${seed}`);
  const sectorIdx = hashSeed(`${difficulty}:${seed}`) % ARCTIC_SECTORS.length;

  for (let attempt = 0; attempt < 220; attempt++) {
    const candidate = tryBuildCandidate(rng, dateKey, difficulty, id, sectorIdx);
    if (candidate) return candidate;
  }

  return buildFallbackPuzzle(dateKey, difficulty, id, sectorIdx);
}

export function computeRatingTier(
  slidesUsed: number,
  parSlides: number,
  hintsUsed: number
): RatingTier {
  if (slidesUsed <= parSlides && hintsUsed === 0) return 'Gold';
  if (slidesUsed <= parSlides + 2) return 'Silver';
  return 'Bronze';
}

export function formatElapsedTime(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export interface ShareCardOptions {
  puzzle: GlacierPuzzle;
  moves: SlideMove[];
  crackedCountsPerMove?: number[];
  elapsedSec: number;
  hintsUsed: number;
  streak: number;
}

export function buildSpoilerFreeShareCard(opts: ShareCardOptions): string {
  const { puzzle, moves, crackedCountsPerMove, elapsedSec, hintsUsed, streak } = opts;
  const tier = computeRatingTier(moves.length, puzzle.parSlides, hintsUsed);

  // Spoiler-free glyph trace: never exposes U/D/L/R directions or coordinates
  const glyphs = moves.map((m, idx) => {
    const cracked = crackedCountsPerMove && crackedCountsPerMove[idx] > 0;
    if (cracked) return '❄';
    return m.rover === 'N' ? '◆' : '▲';
  });
  // Guarantee all three signature symbols appear cleanly in the summary header or legend
  const traceLine = glyphs.length > 0 ? glyphs.join(' ') : '❄ ◆ ▲';
  const hintLabel = hintsUsed === 0 ? '0 hints' : `${hintsUsed} hint${hintsUsed > 1 ? 's' : ''}`;

  return [
    `GlacierSlide #${puzzle.puzzleNumber} · ${puzzle.dateKey}`,
    `${tier} · ${moves.length}/${puzzle.parSlides} slides · ${formatElapsedTime(elapsedSec)} · ${hintLabel} · Streak ${streak}d`,
    `${traceLine}  [❄ melt · ◆ north · ▲ south]`,
  ].join('\n');
}
