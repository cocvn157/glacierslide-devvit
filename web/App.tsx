import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Award,
  Calendar,
  Check,
  CheckCircle2,
  Compass,
  Copy,
  HelpCircle,
  Lightbulb,
  Mountain,
  Repeat,
  RotateCcw,
  Send,
  Undo2,
  Volume2,
  VolumeX,
  Waves,
  X,
} from 'lucide-react';
import {
  buildSpoilerFreeShareCard,
  computeRatingTier,
  createInitialState,
  formatElapsedTime,
  generateDailyPuzzle,
  generatePracticePuzzle,
  getOptimalHint,
  getPrevUtcDateKey,
  getRecentUtcDateKeys,
  getUtcDateKey,
  simulateSlide,
  type Coord,
  type Direction,
  type GameState,
  type GlacierPuzzle,
  type HintResult,
  type RatingTier,
  type RoverId,
  type SlideMove,
} from '../shared/glacierEngine';
import { GlacierBoard } from './components/GlacierBoard';
import { playCue, setSoundMuted } from './utils/sound';

type TabMode = 'daily' | 'archive' | 'practice';

interface LeaderboardRow {
  username: string;
  slidesUsed: number;
  elapsedSec: number;
  hintsUsed: number;
  streak: number;
  tier: RatingTier;
}

interface HistoryFrame {
  state: GameState;
  moves: SlideMove[];
  crackedCounts: number[];
  lastPath: Coord[];
  lastMoveRover: RoverId | null;
}

const STORAGE_STREAK = 'glacierslide_streak_v1';
const STORAGE_LAST_SOLVED = 'glacierslide_last_solved_v1';
const STORAGE_SOLVED_PREFIX = 'glacierslide_solved_v1_';

function readLocalStreak(todayKey: string): number {
  try {
    const raw = localStorage.getItem(STORAGE_STREAK);
    const last = localStorage.getItem(STORAGE_LAST_SOLVED);
    const prev = getPrevUtcDateKey(todayKey, 1);
    let streak = parseInt(raw || '0', 10) || 0;
    if (last && last !== todayKey && last !== prev) {
      streak = 0;
    }
    return streak;
  } catch {
    return 0;
  }
}

function recordLocalSolve(
  dateKey: string,
  slidesUsed: number,
  elapsedSec: number,
  hintsUsed: number,
  tier: RatingTier
): number {
  try {
    const solvedKey = `${STORAGE_SOLVED_PREFIX}${dateKey}`;
    const already = localStorage.getItem(solvedKey);
    const currentStreak = readLocalStreak(dateKey);
    const last = localStorage.getItem(STORAGE_LAST_SOLVED);
    const prev = getPrevUtcDateKey(dateKey, 1);

    let nextStreak = currentStreak;
    if (!already) {
      nextStreak = last === prev ? currentStreak + 1 : 1;
      localStorage.setItem(STORAGE_STREAK, String(nextStreak));
      localStorage.setItem(STORAGE_LAST_SOLVED, dateKey);
      localStorage.setItem(
        solvedKey,
        JSON.stringify({
          slidesUsed,
          elapsedSec,
          hintsUsed,
          tier,
          solvedAt: new Date().toISOString(),
        })
      );
    }
    return nextStreak;
  } catch {
    return 1;
  }
}

function isLocalDateSolved(dateKey: string): boolean {
  try {
    return Boolean(localStorage.getItem(`${STORAGE_SOLVED_PREFIX}${dateKey}`));
  } catch {
    return false;
  }
}

function formatDirLabel(dir: Direction): string {
  switch (dir) {
    case 'U':
      return 'North (Up)';
    case 'D':
      return 'South (Down)';
    case 'L':
      return 'West (Left)';
    case 'R':
      return 'East (Right)';
  }
}

export function App() {
  const todayKey = useMemo(() => getUtcDateKey(), []);
  const archiveDates = useMemo(() => getRecentUtcDateKeys(7, todayKey), [todayKey]);

  const [tab, setTab] = useState<TabMode>('daily');
  const [archiveDate, setArchiveDate] = useState<string>(todayKey);
  const [practiceDifficulty, setPracticeDifficulty] = useState<'easy' | 'master'>('easy');
  const [practiceNonce, setPracticeNonce] = useState<number>(1);

  const [serverPuzzle, setServerPuzzle] = useState<GlacierPuzzle | null>(null);
  const [devvitAvailable, setDevvitAvailable] = useState<boolean>(false);
  const [username, setUsername] = useState<string>('redditor');
  const [streak, setStreak] = useState<number>(() => readLocalStreak(todayKey));
  const [leaderboard, setLeaderboard] = useState<LeaderboardRow[]>([]);

  const puzzle: GlacierPuzzle = useMemo(() => {
    if (tab === 'daily') {
      return serverPuzzle ?? generateDailyPuzzle(todayKey);
    }
    if (tab === 'archive') {
      return generateDailyPuzzle(archiveDate);
    }
    return generatePracticePuzzle(practiceDifficulty, `sector-${practiceNonce}`);
  }, [tab, serverPuzzle, todayKey, archiveDate, practiceDifficulty, practiceNonce]);

  const [gameState, setGameState] = useState<GameState>(() => createInitialState(puzzle));
  const [activeRover, setActiveRover] = useState<RoverId>('N');
  const [moves, setMoves] = useState<SlideMove[]>([]);
  const [crackedCounts, setCrackedCounts] = useState<number[]>([]);
  const [history, setHistory] = useState<HistoryFrame[]>([]);
  const [lastPath, setLastPath] = useState<Coord[]>([]);
  const [lastMoveRover, setLastMoveRover] = useState<RoverId | null>(null);
  const [hoverDir, setHoverDir] = useState<Direction | null>(null);

  const [elapsedSec, setElapsedSec] = useState<number>(0);
  const [hintsUsed, setHintsUsed] = useState<number>(0);
  const [activeHint, setActiveHint] = useState<HintResult | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [shareCard, setShareCard] = useState<string | null>(null);
  const [solvedTier, setSolvedTier] = useState<RatingTier | null>(null);
  const [copied, setCopied] = useState<boolean>(false);
  const [commentPosted, setCommentPosted] = useState<boolean>(false);
  const [postingComment, setPostingComment] = useState<boolean>(false);
  const [muted, setMuted] = useState<boolean>(false);
  const [showHelp, setShowHelp] = useState<boolean>(false);

  // Fetch Devvit state when running inside Reddit (avoids 404 console error on static web)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const host = window.location.hostname;
    const devvitHint =
      host.endsWith('devvit.net') || window.location.search.includes('devvit=1');
    if (!devvitHint) return;

    let active = true;
    fetch(`/api/state?date=${encodeURIComponent(todayKey)}`)
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error('offline'))))
      .then((data) => {
        if (!active) return;
        setDevvitAvailable(true);
        if (data.puzzle) setServerPuzzle(data.puzzle as GlacierPuzzle);
        if (typeof data.username === 'string') setUsername(data.username);
        if (typeof data.streak === 'number') setStreak(data.streak);
        if (Array.isArray(data.leaderboard)) {
          setLeaderboard(data.leaderboard as LeaderboardRow[]);
        }
      })
      .catch(() => {
        if (!active) return;
        setDevvitAvailable(false);
      });
    return () => {
      active = false;
    };
  }, [todayKey]);

  // Reset board cleanly whenever active puzzle changes
  useEffect(() => {
    setGameState(createInitialState(puzzle));
    setActiveRover('N');
    setMoves([]);
    setCrackedCounts([]);
    setHistory([]);
    setLastPath([]);
    setLastMoveRover(null);
    setHoverDir(null);
    setElapsedSec(0);
    setHintsUsed(0);
    setActiveHint(null);
    setStatusBanner(null);
    setShareCard(null);
    setSolvedTier(null);
    setCopied(false);
    setCommentPosted(false);
  }, [puzzle.id]);

  // Timer tick while puzzle is active
  useEffect(() => {
    if (gameState.isSolved || gameState.sunk) return;
    const timer = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [gameState.isSolved, gameState.sunk]);

  const previewPath = useMemo(() => {
    if (!hoverDir || gameState.sunk || gameState.isSolved) return null;
    const sim = simulateSlide(puzzle, gameState, { rover: activeRover, dir: hoverDir });
    return sim.moved ? sim.path : null;
  }, [hoverDir, puzzle, gameState, activeRover]);

  const finalizeSolve = useCallback(
    async (nextMoves: SlideMove[], nextCrackedCounts: number[]) => {
      playCue('dock');
      const finalElapsed = Math.max(1, elapsedSec);
      const tier = computeRatingTier(nextMoves.length, puzzle.parSlides, hintsUsed);
      setSolvedTier(tier);

      let nextStreak = streak;
      if (tab === 'daily') {
        nextStreak = recordLocalSolve(
          todayKey,
          nextMoves.length,
          finalElapsed,
          hintsUsed,
          tier
        );
        setStreak(nextStreak);
      } else if (tab === 'archive') {
        recordLocalSolve(
          archiveDate,
          nextMoves.length,
          finalElapsed,
          hintsUsed,
          tier
        );
      }

      const localCard = buildSpoilerFreeShareCard({
        puzzle,
        moves: nextMoves,
        crackedCountsPerMove: nextCrackedCounts,
        elapsedSec: finalElapsed,
        hintsUsed,
        streak: nextStreak,
      });
      setShareCard(localCard);

      if (devvitAvailable && (tab === 'daily' || tab === 'archive')) {
        const submitDate = tab === 'daily' ? todayKey : archiveDate;
        try {
          const resp = await fetch('/api/submit', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              dateKey: submitDate,
              moves: nextMoves,
              crackedCountsPerMove: nextCrackedCounts,
              elapsedSec: finalElapsed,
              hintsUsed,
            }),
          });
          if (resp.ok) {
            const payload = await resp.json();
            if (typeof payload.streak === 'number') setStreak(payload.streak);
            if (typeof payload.shareCard === 'string') setShareCard(payload.shareCard);
            if (Array.isArray(payload.leaderboard)) {
              setLeaderboard(payload.leaderboard as LeaderboardRow[]);
            }
          }
        } catch {
          // Local card already rendered
        }
      }
    },
    [archiveDate, devvitAvailable, elapsedSec, hintsUsed, puzzle, streak, tab, todayKey]
  );

  const handleSelectRover = useCallback((rover: RoverId) => {
    setActiveRover((prev) => {
      if (prev !== rover) playCue('select');
      return rover;
    });
  }, []);

  const handleSlide = useCallback(
    (rover: RoverId, dir: Direction) => {
      if (gameState.isSolved || gameState.sunk) return;
      const move: SlideMove = { rover, dir };
      const sim = simulateSlide(puzzle, gameState, move);
      if (!sim.moved) {
        playCue('stop');
        setStatusBanner(
          sim.blockedBy === 'headwind'
            ? 'Blocked by opposing katabatic wind shear'
            : sim.blockedBy === 'rover'
              ? 'Anchor rover already occupies adjacent tile'
              : 'Path blocked directly ahead'
        );
        return;
      }

      setHistory((prev) => [
        ...prev,
        {
          state: gameState,
          moves,
          crackedCounts,
          lastPath,
          lastMoveRover,
        },
      ]);

      const nextMoves = [...moves, move];
      const nextCracked = [...crackedCounts, sim.crackedNow.length];
      setGameState(sim.nextState);
      setMoves(nextMoves);
      setCrackedCounts(nextCracked);
      setLastPath(sim.path);
      setLastMoveRover(rover);
      setActiveHint(null);

      if (sim.nextState.sunk) {
        playCue('splash');
        setStatusBanner('Rover breached open meltwater. Undo last slide or reset');
      } else if (sim.crackedNow.length > 0) {
        playCue('crack');
        setStatusBanner('Thermal ice plate fractured into open water behind rover');
      } else if (sim.deflected) {
        playCue('wind');
        setStatusBanner('Katabatic wind shear deflected rover trajectory');
      } else if (sim.warped) {
        playCue('wind');
        setStatusBanner('Rover traversed sub-glacial relay portal');
      } else {
        playCue('slide');
        setStatusBanner(null);
      }

      if (sim.nextState.isSolved) {
        setStatusBanner(null);
        void finalizeSolve(nextMoves, nextCracked);
      }
    },
    [crackedCounts, finalizeSolve, gameState, lastMoveRover, lastPath, moves, puzzle]
  );

  const handleUndo = useCallback(() => {
    if (history.length === 0) return;
    const prev = history[history.length - 1];
    setHistory((h) => h.slice(0, -1));
    setGameState(prev.state);
    setMoves(prev.moves);
    setCrackedCounts(prev.crackedCounts);
    setLastPath(prev.lastPath);
    setLastMoveRover(prev.lastMoveRover);
    setActiveHint(null);
    setStatusBanner(null);
    setShareCard(null);
    setSolvedTier(null);
    playCue('select');
  }, [history]);

  const handleReset = useCallback(() => {
    setGameState(createInitialState(puzzle));
    setMoves([]);
    setCrackedCounts([]);
    setHistory([]);
    setLastPath([]);
    setLastMoveRover(null);
    setActiveHint(null);
    setStatusBanner(null);
    setShareCard(null);
    setSolvedTier(null);
    playCue('select');
  }, [puzzle]);

  const handleHint = useCallback(() => {
    if (gameState.isSolved) return;
    if (gameState.sunk) {
      setStatusBanner('Rover is in meltwater. Undo or reset before requesting a hint');
      return;
    }
    const hint = getOptimalHint(puzzle, gameState);
    setActiveHint(hint);
    setHintsUsed((h) => h + 1);
    playCue('hint');
    if (hint.unreachable || !hint.move) {
      setStatusBanner('Current meltwater state has no valid path. Undo or reset sector');
    } else {
      setActiveRover(hint.move.rover);
      setStatusBanner(
        `Optimal next slide: ${hint.move.rover === 'N' ? 'North' : 'South'} rover ${formatDirLabel(
          hint.move.dir
        )}`
      );
    }
  }, [gameState, puzzle]);

  const handleCopyShare = useCallback(async () => {
    if (!shareCard) return;
    try {
      await navigator.clipboard.writeText(shareCard);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }, [shareCard]);

  const handlePostComment = useCallback(async () => {
    if (!shareCard || !devvitAvailable || postingComment || commentPosted) return;
    setPostingComment(true);
    try {
      const resp = await fetch('/api/share-comment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ shareCard }),
      });
      if (resp.ok) {
        setCommentPosted(true);
      }
    } finally {
      setPostingComment(false);
    }
  }, [commentPosted, devvitAvailable, postingComment, shareCard]);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return;
      }
      if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') {
        e.preventDefault();
        handleSlide(activeRover, 'U');
      } else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') {
        e.preventDefault();
        handleSlide(activeRover, 'D');
      } else if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
        e.preventDefault();
        handleSlide(activeRover, 'L');
      } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
        e.preventDefault();
        handleSlide(activeRover, 'R');
      } else if (e.key === '1') {
        handleSelectRover('N');
      } else if (e.key === '2') {
        handleSelectRover('S');
      } else if (e.key === 'Tab' || e.key === ' ') {
        e.preventDefault();
        handleSelectRover(activeRover === 'N' ? 'S' : 'N');
      } else if (e.key === 'z' || e.key === 'Z') {
        e.preventDefault();
        handleUndo();
      } else if (e.key === 'r' || e.key === 'R') {
        e.preventDefault();
        handleReset();
      } else if (e.key === 'h' || e.key === 'H') {
        e.preventDefault();
        handleHint();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeRover, handleHint, handleReset, handleSelectRover, handleSlide, handleUndo]);

  const toggleSound = () => {
    const next = !muted;
    setMuted(next);
    setSoundMuted(next);
  };

  return (
    <div className="app-shell">
      <header className="top-bar">
        <div className="brand-group">
          <span className="brand-mark" aria-hidden="true">
            <Compass size={18} strokeWidth={1.6} />
          </span>
          <span className="brand-name">GlacierSlide Daily</span>
          <span className="brand-meta">Sector #{puzzle.puzzleNumber}</span>
        </div>

        <nav className="mode-tabs" aria-label="Puzzle modes">
          <button
            type="button"
            className={`tab-btn ${tab === 'daily' ? 'tab-btn-active' : ''}`}
            onClick={() => setTab('daily')}
          >
            Daily
          </button>
          <button
            type="button"
            className={`tab-btn ${tab === 'archive' ? 'tab-btn-active' : ''}`}
            onClick={() => setTab('archive')}
          >
            Archive
          </button>
          <button
            type="button"
            className={`tab-btn ${tab === 'practice' ? 'tab-btn-active' : ''}`}
            onClick={() => setTab('practice')}
          >
            Practice
          </button>
        </nav>

        <div className="header-actions">
          <button
            type="button"
            className="icon-btn"
            onClick={toggleSound}
            aria-label={muted ? 'Unmute sound' : 'Mute sound'}
            title={muted ? 'Unmute sound' : 'Mute sound'}
          >
            {muted ? <VolumeX size={16} strokeWidth={1.5} /> : <Volume2 size={16} strokeWidth={1.5} />}
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={() => setShowHelp((s) => !s)}
            aria-label="Field manual"
            title="Field manual"
          >
            {showHelp ? <X size={16} strokeWidth={1.5} /> : <HelpCircle size={16} strokeWidth={1.5} />}
          </button>
        </div>
      </header>

      <main className="workspace">
        <section className="chart-column">
          <div className="sector-header">
            <div className="sector-title-block">
              <h1 className="sector-title">{puzzle.title}</h1>
              <span className="sector-coords">{puzzle.sectorCode}</span>
            </div>

            <div className="telemetry-strip">
              <div className="telemetry-item">
                <span className="telemetry-label">Slides</span>
                <span className="telemetry-value">
                  {moves.length} / {puzzle.parSlides}
                </span>
              </div>
              <div className="telemetry-item">
                <span className="telemetry-label">Time</span>
                <span className="telemetry-value">{formatElapsedTime(elapsedSec)}</span>
              </div>
              <div className="telemetry-item">
                <span className="telemetry-label">Streak</span>
                <span className="telemetry-value">{streak}d</span>
              </div>
            </div>
          </div>

          <GlacierBoard
            puzzle={puzzle}
            state={gameState}
            activeRover={activeRover}
            onSelectRover={handleSelectRover}
            onSlide={handleSlide}
            lastPath={lastPath}
            lastMoveRover={lastMoveRover}
            previewPath={previewPath}
            hintMove={activeHint?.move ?? null}
          />

          <div className="control-deck">
            <div className="rover-switcher" role="group" aria-label="Active rover selection">
              <button
                type="button"
                className={`rover-btn ${activeRover === 'N' ? 'rover-btn-active-n' : ''}`}
                onClick={() => handleSelectRover('N')}
              >
                <span className="rover-dot rover-dot-n" />
                <span>North</span>
                <kbd className="keycap">1</kbd>
              </button>
              <button
                type="button"
                className={`rover-btn ${activeRover === 'S' ? 'rover-btn-active-s' : ''}`}
                onClick={() => handleSelectRover('S')}
              >
                <span className="rover-dot rover-dot-s" />
                <span>South</span>
                <kbd className="keycap">2</kbd>
              </button>
            </div>

            <div className="dpad-cluster" role="group" aria-label="Slide direction controls">
              <button
                type="button"
                className={`dpad-btn ${
                  activeHint?.move?.dir === 'L' ? 'dpad-btn-hint' : ''
                }`}
                onClick={() => handleSlide(activeRover, 'L')}
                onMouseEnter={() => setHoverDir('L')}
                onMouseLeave={() => setHoverDir(null)}
                aria-label="Slide left"
              >
                <ArrowLeft size={16} strokeWidth={1.6} />
              </button>
              <button
                type="button"
                className={`dpad-btn ${
                  activeHint?.move?.dir === 'U' ? 'dpad-btn-hint' : ''
                }`}
                onClick={() => handleSlide(activeRover, 'U')}
                onMouseEnter={() => setHoverDir('U')}
                onMouseLeave={() => setHoverDir(null)}
                aria-label="Slide up"
              >
                <ArrowUp size={16} strokeWidth={1.6} />
              </button>
              <button
                type="button"
                className={`dpad-btn ${
                  activeHint?.move?.dir === 'D' ? 'dpad-btn-hint' : ''
                }`}
                onClick={() => handleSlide(activeRover, 'D')}
                onMouseEnter={() => setHoverDir('D')}
                onMouseLeave={() => setHoverDir(null)}
                aria-label="Slide down"
              >
                <ArrowDown size={16} strokeWidth={1.6} />
              </button>
              <button
                type="button"
                className={`dpad-btn ${
                  activeHint?.move?.dir === 'R' ? 'dpad-btn-hint' : ''
                }`}
                onClick={() => handleSlide(activeRover, 'R')}
                onMouseEnter={() => setHoverDir('R')}
                onMouseLeave={() => setHoverDir(null)}
                aria-label="Slide right"
              >
                <ArrowRight size={16} strokeWidth={1.6} />
              </button>
            </div>

            <div className="utility-actions">
              <button
                type="button"
                className="action-btn"
                onClick={handleUndo}
                disabled={history.length === 0}
              >
                <Undo2 size={16} strokeWidth={1.5} />
                <span>Undo</span>
              </button>
              <button
                type="button"
                className="action-btn"
                onClick={handleReset}
                disabled={moves.length === 0}
              >
                <RotateCcw size={16} strokeWidth={1.5} />
                <span>Reset</span>
              </button>
              <button
                type="button"
                className="action-btn action-btn-hint"
                onClick={handleHint}
                disabled={gameState.isSolved}
              >
                <Lightbulb size={16} strokeWidth={1.5} />
                <span>Hint</span>
              </button>
            </div>
          </div>
        </section>

        <aside className="manual-column">
          {statusBanner && (
            <div
              className={`notice-card ${gameState.sunk ? 'notice-card-danger' : ''}`}
              role="status"
            >
              <AlertTriangle size={16} strokeWidth={1.5} />
              <span>{statusBanner}</span>
            </div>
          )}

          {gameState.isSolved && shareCard && (
            <div className="panel-card solve-card">
              <div className="solve-header">
                <div className="solve-title-row">
                  <CheckCircle2 size={18} strokeWidth={1.6} className="solve-check-icon" />
                  <h2 className="panel-heading">Beacons docked</h2>
                </div>
                {solvedTier && (
                  <span className={`medal-tag medal-${solvedTier.toLowerCase()}`}>
                    <Award size={14} strokeWidth={1.6} />
                    <span>{solvedTier}</span>
                  </span>
                )}
              </div>

              <p className="solve-summary">
                Both rovers reached sector beacons in {moves.length} slides (Par {puzzle.parSlides})
                and {formatElapsedTime(elapsedSec)}
              </p>

              <pre className="share-preview">{shareCard}</pre>

              <div className="solve-actions">
                <button
                  type="button"
                  className="primary-btn"
                  onClick={handleCopyShare}
                >
                  {copied ? <Check size={16} strokeWidth={1.5} /> : <Copy size={16} strokeWidth={1.5} />}
                  <span>{copied ? 'Copied' : 'Copy result'}</span>
                </button>
                {devvitAvailable && (
                  <button
                    type="button"
                    className="secondary-btn"
                    onClick={handlePostComment}
                    disabled={postingComment || commentPosted}
                  >
                    <Send size={16} strokeWidth={1.5} />
                    <span>{commentPosted ? 'Posted' : 'Post to Reddit'}</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {showHelp && (
            <div className="panel-card">
              <h2 className="panel-heading">Field survey rules</h2>
              <ul className="rules-list">
                <li>Select North or South rover, then slide in any cardinal direction</li>
                <li>Rovers glide across frictionless ice until hitting rock, board edge, or the other rover</li>
                <li>Use one rover as a mobile anchor to stop the other mid-shelf</li>
                <li>Thermal melt plates crack into open water after one pass</li>
                <li>Katabatic wind shears block opposing entry and deflect perpendicular slides</li>
                <li>Dock both rovers on their matching beacons simultaneously within par slides</li>
              </ul>
            </div>
          )}

          {tab === 'archive' && (
            <div className="panel-card">
              <div className="panel-header-row">
                <Calendar size={16} strokeWidth={1.5} />
                <h2 className="panel-heading">7-day archive</h2>
              </div>
              <div className="archive-list">
                {archiveDates.map((d) => {
                  const solved = isLocalDateSolved(d);
                  const active = d === archiveDate;
                  return (
                    <button
                      key={d}
                      type="button"
                      className={`archive-row ${active ? 'archive-row-active' : ''}`}
                      onClick={() => setArchiveDate(d)}
                    >
                      <span className="archive-date">{d}</span>
                      <span className="archive-status">
                        {solved ? 'Solved' : d === todayKey ? 'Today' : 'Open'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {tab === 'practice' && (
            <div className="panel-card">
              <h2 className="panel-heading">Practice sector generator</h2>
              <div className="practice-controls">
                <div className="difficulty-group">
                  <button
                    type="button"
                    className={`seg-btn ${practiceDifficulty === 'easy' ? 'seg-btn-active' : ''}`}
                    onClick={() => setPracticeDifficulty('easy')}
                  >
                    Easy (4–5)
                  </button>
                  <button
                    type="button"
                    className={`seg-btn ${practiceDifficulty === 'master' ? 'seg-btn-active' : ''}`}
                    onClick={() => setPracticeDifficulty('master')}
                  >
                    Master (7–9)
                  </button>
                </div>
                <button
                  type="button"
                  className="secondary-btn"
                  onClick={() => setPracticeNonce((n) => n + 1)}
                >
                  New sector
                </button>
              </div>
            </div>
          )}

          <div className="panel-card">
            <h2 className="panel-heading">Chart legend</h2>
            <div className="legend-grid">
              <div className="legend-item">
                <span className="legend-swatch swatch-rock">
                  <Mountain size={14} strokeWidth={1.5} />
                </span>
                <span>Basalt ridge</span>
              </div>
              <div className="legend-item">
                <span className="legend-swatch swatch-melt" />
                <span>Thermal melt (1 pass)</span>
              </div>
              <div className="legend-item">
                <span className="legend-swatch swatch-water">
                  <Waves size={14} strokeWidth={1.5} />
                </span>
                <span>Open meltwater</span>
              </div>
              <div className="legend-item">
                <span className="legend-swatch swatch-wind">
                  <ArrowRight size={14} strokeWidth={1.5} />
                </span>
                <span>One-way wind shear</span>
              </div>
              <div className="legend-item">
                <span className="legend-swatch swatch-portal">
                  <Repeat size={14} strokeWidth={1.5} />
                </span>
                <span>Relay portal</span>
              </div>
              <div className="legend-item">
                <span className="legend-swatch swatch-dock" />
                <span>Beacon dock (N / S)</span>
              </div>
            </div>
          </div>

          <div className="panel-card">
            <div className="panel-header-row">
              <h2 className="panel-heading">Daily standings</h2>
              <span className="panel-meta">{devvitAvailable ? `u/${username}` : 'Local mode'}</span>
            </div>
            {leaderboard.length === 0 ? (
              <p className="empty-meta">
                {devvitAvailable
                  ? 'No solves recorded yet for this UTC sector'
                  : 'Connect via Reddit Devvit post for live subreddit standings'}
              </p>
            ) : (
              <div className="lb-table">
                {leaderboard.slice(0, 6).map((row, idx) => (
                  <div key={row.username} className="lb-row">
                    <span className="lb-rank">{idx + 1}</span>
                    <span className="lb-user">u/{row.username}</span>
                    <span className="lb-score">
                      {row.slidesUsed}/{puzzle.parSlides}
                    </span>
                    <span className="lb-time">{formatElapsedTime(row.elapsedSec)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </aside>
      </main>
    </div>
  );
}
