import { useRef } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Mountain,
  Repeat,
  Waves,
} from 'lucide-react';
import {
  GRID_SIZE,
  isTileCracked,
  sameCoord,
  type Coord,
  type Direction,
  type GameState,
  type GlacierPuzzle,
  type RoverId,
  type SlideMove,
} from '../../shared/glacierEngine';

interface GlacierBoardProps {
  puzzle: GlacierPuzzle;
  state: GameState;
  activeRover: RoverId;
  onSelectRover: (rover: RoverId) => void;
  onSlide: (rover: RoverId, dir: Direction) => void;
  lastPath: Coord[];
  lastMoveRover: RoverId | null;
  previewPath: Coord[] | null;
  hintMove: SlideMove | null;
}

const COL_LABELS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
const ROW_LABELS = ['1', '2', '3', '4', '5', '6', '7', '8'];

function renderWindArrow(tile: string) {
  const props = { size: 16, strokeWidth: 1.75, className: 'tile-wind-icon' };
  switch (tile) {
    case 'wind_n':
      return <ArrowUp {...props} />;
    case 'wind_s':
      return <ArrowDown {...props} />;
    case 'wind_e':
      return <ArrowRight {...props} />;
    case 'wind_w':
      return <ArrowLeft {...props} />;
    default:
      return null;
  }
}

function buildSvgPolyline(path: Coord[]): string {
  if (path.length < 2) return '';
  return path
    .map((p) => `${(p.c + 0.5) * 100},${(p.r + 0.5) * 100}`)
    .join(' ');
}

export function GlacierBoard({
  puzzle,
  state,
  activeRover,
  onSelectRover,
  onSlide,
  lastPath,
  lastMoveRover,
  previewPath,
  hintMove,
}: GlacierBoardProps) {
  const pointerStart = useRef<{ x: number; y: number } | null>(null);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    pointerStart.current = { x: e.clientX, y: e.clientY };
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!pointerStart.current) return;
    const dx = e.clientX - pointerStart.current.x;
    const dy = e.clientY - pointerStart.current.y;
    pointerStart.current = null;
    if (Math.abs(dx) < 24 && Math.abs(dy) < 24) return;
    if (Math.abs(dx) >= Math.abs(dy)) {
      onSlide(activeRover, dx > 0 ? 'R' : 'L');
    } else {
      onSlide(activeRover, dy > 0 ? 'D' : 'U');
    }
  };

  const handleCellClick = (r: number, c: number) => {
    const clicked: Coord = { r, c };
    if (sameCoord(clicked, state.posN)) {
      onSelectRover('N');
      return;
    }
    if (sameCoord(clicked, state.posS)) {
      onSelectRover('S');
      return;
    }

    // If user clicks in a cardinal row/column aligned with active rover, slide toward that click
    const roverPos = activeRover === 'N' ? state.posN : state.posS;
    if (r === roverPos.r && c !== roverPos.c) {
      onSlide(activeRover, c > roverPos.c ? 'R' : 'L');
    } else if (c === roverPos.c && r !== roverPos.r) {
      onSlide(activeRover, r > roverPos.r ? 'D' : 'U');
    }
  };

  const lastPathPoints = buildSvgPolyline(lastPath);
  const previewPoints = previewPath ? buildSvgPolyline(previewPath) : '';

  return (
    <div className="chart-frame" aria-label="Polar ice-shelf 8 by 8 survey chart">
      <div className="chart-col-axis" aria-hidden="true">
        <span className="axis-corner" />
        {COL_LABELS.map((col) => (
          <span key={col} className="axis-label">
            {col}
          </span>
        ))}
      </div>

      <div className="chart-body-row">
        <div className="chart-row-axis" aria-hidden="true">
          {ROW_LABELS.map((row) => (
            <span key={row} className="axis-label">
              {row}
            </span>
          ))}
        </div>

        <div
          className="glacier-grid-wrap"
          onPointerDown={handlePointerDown}
          onPointerUp={handlePointerUp}
        >
          <div className="glacier-grid" role="grid" aria-label="Ice shelf grid">
            {puzzle.grid.map((row, r) =>
              row.map((tile, c) => {
                const coord: Coord = { r, c };
                const cracked = tile === 'melt' && isTileCracked(puzzle, state.crackedMask, coord);
                const isN = sameCoord(coord, state.posN);
                const isS = sameCoord(coord, state.posS);
                const isDockN = sameCoord(coord, puzzle.dockN);
                const isDockS = sameCoord(coord, puzzle.dockS);
                const isHintOrigin =
                  hintMove &&
                  ((hintMove.rover === 'N' && isN) || (hintMove.rover === 'S' && isS));

                const roverPos = activeRover === 'N' ? state.posN : state.posS;
                const isCardinalTarget =
                  !isN &&
                  !isS &&
                  tile !== 'rock' &&
                  ((r === roverPos.r && c !== roverPos.c) || (c === roverPos.c && r !== roverPos.r));

                let tileClass = 'ice-cell';
                if (tile === 'rock') tileClass += ' tile-rock';
                else if (cracked) tileClass += ' tile-water';
                else if (tile === 'melt') tileClass += ' tile-melt';
                else if (tile.startsWith('wind_')) tileClass += ' tile-wind';
                else if (tile === 'portal') tileClass += ' tile-portal';
                if (isDockN) tileClass += ' tile-dock-n';
                if (isDockS) tileClass += ' tile-dock-s';
                if (isCardinalTarget) tileClass += ' tile-aligned';
                if (isHintOrigin) tileClass += ' tile-hint-origin';

                return (
                  <button
                    key={`${r}-${c}`}
                    type="button"
                    className={tileClass}
                    onClick={() => handleCellClick(r, c)}
                    aria-label={`Row ${r + 1} Column ${COL_LABELS[c]} ${
                      cracked ? 'open meltwater' : tile.replace('_', ' ')
                    }${isN ? ', North Rover' : ''}${isS ? ', South Rover' : ''}`}
                  >
                    {/* Topographic tile glyphs */}
                    {tile === 'rock' && (
                      <span className="tile-glyph tile-glyph-rock" aria-hidden="true">
                        <Mountain size={16} strokeWidth={1.6} />
                      </span>
                    )}

                    {tile === 'melt' && !cracked && (
                      <span className="melt-fracture" aria-hidden="true">
                        <svg viewBox="0 0 32 32" className="melt-svg">
                          <path
                            d="M5 9 L14 14 L11 23 M14 14 L25 11 M18 27 L21 18 L28 20"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="1.4"
                            strokeLinecap="round"
                          />
                        </svg>
                      </span>
                    )}

                    {cracked && (
                      <span className="tile-glyph tile-glyph-water" aria-hidden="true">
                        <Waves size={16} strokeWidth={1.6} />
                      </span>
                    )}

                    {tile.startsWith('wind_') && (
                      <span className="tile-glyph tile-glyph-wind" aria-hidden="true">
                        {renderWindArrow(tile)}
                      </span>
                    )}

                    {tile === 'portal' && (
                      <span className="tile-glyph tile-glyph-portal" aria-hidden="true">
                        <Repeat size={15} strokeWidth={1.6} />
                      </span>
                    )}

                    {isDockN && (
                      <span className="dock-ring dock-ring-n" aria-hidden="true">
                        <span className="dock-tag">N</span>
                      </span>
                    )}

                    {isDockS && (
                      <span className="dock-ring dock-ring-s" aria-hidden="true">
                        <span className="dock-tag">S</span>
                      </span>
                    )}

                    {/* Rovers */}
                    {isN && (
                      <span
                        className={`rover-puck rover-n ${
                          activeRover === 'N' ? 'rover-active' : ''
                        } ${state.sunk && state.sunkRover === 'N' ? 'rover-sunk' : ''}`}
                      >
                        N
                      </span>
                    )}

                    {isS && (
                      <span
                        className={`rover-puck rover-s ${
                          activeRover === 'S' ? 'rover-active' : ''
                        } ${state.sunk && state.sunkRover === 'S' ? 'rover-sunk' : ''}`}
                      >
                        S
                      </span>
                    )}
                  </button>
                );
              })
            )}
          </div>

          {/* Trajectory & Preview SVG overlay */}
          <svg
            className="trajectory-overlay"
            viewBox={`0 0 ${GRID_SIZE * 100} ${GRID_SIZE * 100}`}
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            {lastPathPoints && (
              <polyline
                points={lastPathPoints}
                fill="none"
                stroke={lastMoveRover === 'S' ? '#EA580C' : '#0284C7'}
                strokeWidth="7"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeOpacity="0.34"
              />
            )}
            {previewPoints && (
              <polyline
                points={previewPoints}
                fill="none"
                stroke={activeRover === 'S' ? '#EA580C' : '#0284C7'}
                strokeWidth="5"
                strokeDasharray="14 10"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeOpacity="0.6"
              />
            )}
          </svg>
        </div>
      </div>
    </div>
  );
}
