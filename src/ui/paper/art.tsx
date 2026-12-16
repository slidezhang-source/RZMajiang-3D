import { cardName, type Card } from '@engine/types/card';

const paths = {
  camera: 'M2 8 12 3 22 8 12 13Z M2 12l10 5 10-5 M2 16l10 5 10-5',
  menu: 'M3 6h18M3 12h18M3 18h18',
  down: 'M6 9l6 6 6-6',
  right: 'm9 6 6 6-6 6',
  back: 'm15 6-6 6 6 6',
  demo: 'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z M10 8l6 4-6 4Z',
  close: 'M6 6l12 12M6 18 18 6',
  check: 'm4 12 5 5L20 6',
  hint: 'M9 17c0-3-4-3.6-4-8a7 7 0 1 1 14 0c0 4.4-4 5-4 8Z M10 21h4 M12 17v-6l-2-2m2 2 2-2',
  auto: 'M12 2 3.5 5v6c0 5 4 9 8.5 11 4.5-3 8.5-7 8.5-11V5Z M8 11.5l3 3 5-5.5',
  ledger: 'M5 20V5q0-2 2-2h12v15H7a2 2 0 0 0 0 4h12M9 3v15m4-10h3m-3 4h2',
  settings:
    'M3 6h4m4 0h10M3 12h10m4 0h4M3 18h4m4 0h10 M7 6a2 2 0 1 0 4 0 2 2 0 1 0-4 0M13 12a2 2 0 1 0 4 0 2 2 0 1 0-4 0M7 18a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
  snapshot: 'M3 6h5l2-3h4l2 3h5v14H3Z M8 13a4 4 0 1 0 8 0 4 4 0 1 0-8 0',
  rules: 'M12 6Q8 3 2 5v14q6-2 10 1 4-3 10-1V5q-6-2-10 1v14',
  exit: 'M10 3H4v18h6m-1-9h12m-5-5 5 5-5 5',
  players: 'M7 12a4 4 0 1 0 0-8 4 4 0 1 0 0 8ZM1 20a6 6 0 0 1 12 0M15 5a4 4 0 0 1 0 7m1 2a6 6 0 0 1 6 6',
  tile: 'M7 2h10a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2ZM9 12a3 3 0 1 0 6 0 3 3 0 1 0-6 0',
};
export type SymbolName = keyof typeof paths;
export function Icon({ name, size = 18 }: { name: SymbolName; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d={paths[name]} />
    </svg>
  );
}
export function Tile({ card }: { card: Card }) {
  const { rank, suit } = card;
  return (
    <span className="tile">
      <img
        src={import.meta.env.BASE_URL + 'tiles/mahjong_tiles/' + rank + suit + '.png'}
        alt={cardName(card)}
      />
    </span>
  );
}
export function Coin() {
  return (
    <svg width="15" height="15" viewBox="0 0 20 20" aria-label="金币">
      <circle cx="10" cy="10" r="9" fill="#c0974c" stroke="#946c2c" />
      <circle cx="10" cy="10" r="7.3" fill="none" stroke="#fde8a4" />
      <path d="M7 7h6v6H7Z" fill="#785223" stroke="#fbe29b" />
    </svg>
  );
}

// 四方小景，共用留白水面和远山，近景按座位变化。
export function Landscape({ side }: { side: number }) {
  const color = ['#315946', '#536f79', '#96533a', '#5d6a42'][side];
  return (
    <svg className="portrait" viewBox="0 0 80 80" style={{ color }} aria-hidden>
      <rect width="80" height="80" fill="#f4ecd5" />
      <circle cx={side % 2 ? 51 : 31} cy="22" r="10" fill="#be5d40" opacity=".88" />
      <path
        d="M0 48 10 29 14 30 19 22 33 41 40 35 43 37 48 30 55 38 66 15 78 30 80 4V56H0"
        fill="currentColor"
        opacity=".24"
      />
      <path
        d="M0 18 6 23 12 37 19 33 36 52 49 45 55 46 64 32 69 35 80 21V56H0"
        fill="currentColor"
        opacity=".52"
      />
      <path
        d="M0 56Q17 47 36 55H0M80 57Q68 46 46 56Z M32 61h34l-17 1ZM13 65h22l-11 1ZM27 68h30l-18 1Z"
        fill="currentColor"
      />
      <g fill="currentColor" transform={side % 2 ? 'translate(80)scale(-1 1)' : ''}>
        {side === 0 ? (
          <path d="M36 59h30l-6 4H41ZM48 25l2 34h-2zm-1 4-15 24h15zm4 5 9 18h-9Z" />
        ) : side === 1 ? (
          <path d="M0 61Q21 37 42 58L20 61ZM19 56V45h-6l9-7h-5l6-6h-4l6-10 6 10h-4l6 6h-5l9 7h-6v11ZM1 39l8-20 7 20h-4l6 9H0Z" />
        ) : side === 2 ? (
          <path d="M80 8 64 29 61 25 54 38 51 36 39 51 53 45 62 50 80 47ZM0 15l8 5 20 31-28 7Z M46 59h18l-4 3h-9Z" />
        ) : (
          <path d="M0 61 36 55 21 51l-1-9 16 3-10-10 6 1-13-11 8 1L14 8 4 28l7-2L0 42l13-5L1 51l16-7v8Z" />
        )}
        <path d="M32 14q6 0 8 4 3-6 11-6-7 2-11 10-2-5-8-8M43 24q3 0 5 2 3-4 8-4-6 2-8 7Z" />
      </g>
      <path d="M0 69q21-8 46 3 10-6 34-9v20H0" fill="currentColor" opacity=".84" />
    </svg>
  );
}
