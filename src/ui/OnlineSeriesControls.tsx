import { useState } from 'react';
import type { PlayerId } from '@engine/types/game';
import { totalScores, type LocalScoreLedger } from '@rz-client/state/localScoreLedger';

export const DEFAULT_ROUND_LIMIT = 8;
export const ROUND_LIMIT_PRESETS = [8, 16, 24, 32] as const;

export function normalizeRoundLimit(raw: unknown, fallback = DEFAULT_ROUND_LIMIT): number {
  const n = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(1, Math.min(999, Math.floor(n)));
}

export function OnlineRoundLimitField({
  value,
  onChange,
  readOnly = false,
  title = '对局次数',
  variant = 'lobby',
}: {
  value: number;
  onChange: (next: number) => void;
  readOnly?: boolean;
  title?: string;
  variant?: 'lobby' | 'modal';
}) {
  return (
    <div
      className={`rz3d-coin-config ${variant === 'lobby' ? 'is-lobby' : 'is-modal-limit'}`}
      aria-label={title}
    >
      <div className="rz3d-coin-config-head">
        <label htmlFor={`rz3d-round-limit-${variant}`}>
          <span>{title}</span>
        </label>
        <small>{readOnly ? '仅房主可设置 · 满局弹出汇总' : '满局后弹出得分汇总面板'}</small>
      </div>
      <div className="rz3d-coin-config-controls">
        <input
          id={`rz3d-round-limit-${variant}`}
          type="number"
          min={1}
          max={999}
          step={1}
          disabled={readOnly}
          value={value}
          aria-label="自定义对局次数"
          onChange={(e) => onChange(normalizeRoundLimit(e.target.value, 1))}
        />
        <div className="rz3d-coin-presets" role="group" aria-label="对局次数快捷选择">
          {ROUND_LIMIT_PRESETS.map((preset) => (
            <button
              key={preset}
              type="button"
              disabled={readOnly}
              className={value === preset ? 'is-active' : ''}
              onClick={() => onChange(preset)}
            >
              {preset}局
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

export function OnlineSeriesSummaryModal({
  roomCode,
  roundsPlayed,
  roundLimit,
  activeIds,
  names,
  selfPlayerId,
  isHost,
  ledger,
  seatCoins,
  initialCoins,
  onContinue,
  onEnd,
  onViewTable,
  onLeaveRoom,
}: {
  roomCode: string;
  roundsPlayed: number;
  roundLimit: number;
  activeIds: readonly PlayerId[];
  names: Record<PlayerId, string>;
  selfPlayerId: PlayerId;
  isHost: boolean;
  ledger: LocalScoreLedger;
  seatCoins: Record<PlayerId, number>;
  initialCoins: number;
  onContinue: (nextRoundLimit: number) => void;
  onEnd: () => void;
  onViewTable: () => void;
  onLeaveRoom: () => void;
}) {
  const [pickingNextLimit, setPickingNextLimit] = useState(false);
  const [nextRoundLimit, setNextRoundLimit] = useState(() =>
    normalizeRoundLimit(roundLimit, DEFAULT_ROUND_LIMIT),
  );

  const ledgerTotals = totalScores(ledger);
  const ranking = [...activeIds].sort((a, b) => {
    const diffCoins = (seatCoins[b] ?? initialCoins) - (seatCoins[a] ?? initialCoins);
    if (diffCoins !== 0) return diffCoins;
    return (ledgerTotals[b] ?? 0) - (ledgerTotals[a] ?? 0);
  });

  return (
    <div
      className="rz3d-series-overlay"
      onClick={(e) => {
        if (e.target === e.currentTarget) onViewTable();
      }}
    >
      <section
        className="rz3d-series-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="rz3d-series-summary-title"
      >
        <header className="rz3d-series-head">
          <div>
            <h2 id="rz3d-series-summary-title">本场得分汇总</h2>
            <p>
              已完成 {roundsPlayed} / {roundLimit} 局 · 房号 {roomCode}
            </p>
          </div>
          <button
            type="button"
            className="rz3d-series-close"
            onClick={onViewTable}
            aria-label="查看牌桌"
          >
            ×
          </button>
        </header>

        <div className="rz3d-series-ranking" aria-label="本场得分排行榜">
          {ranking.map((playerId, index) => {
            const coins = seatCoins[playerId] ?? initialCoins;
            const net = ledgerTotals[playerId] ?? coins - initialCoins;
            return (
              <article
                key={playerId}
                className={`rz3d-series-row ${playerId === selfPlayerId ? 'is-self' : ''}`}
              >
                <span className="rz3d-series-rank">第 {index + 1} 名</span>
                <strong className="rz3d-series-name">
                  {names[playerId]}
                  {playerId === selfPlayerId ? '（你）' : ''}
                </strong>
                <span className={`rz3d-series-net ${net >= 0 ? 'is-pos' : 'is-neg'}`}>
                  {net > 0 ? `+${net}` : net}
                </span>
                <span className="rz3d-seat-coins" aria-label={`金币 ${coins}`}>
                  <span className="rz3d-coin-icon" aria-hidden="true" />
                  <b>{coins}</b>
                </span>
              </article>
            );
          })}
        </div>

        {isHost && pickingNextLimit && (
          <div className="rz3d-series-next-picker">
            <OnlineRoundLimitField
              value={nextRoundLimit}
              onChange={setNextRoundLimit}
              title="选择新一轮对局次数"
              variant="modal"
            />
          </div>
        )}

        <footer className="rz3d-series-actions">
          <button type="button" className="rz3d-btn" onClick={onViewTable}>
            查看牌桌
          </button>

          {isHost ? (
            pickingNextLimit ? (
              <>
                <button
                  type="button"
                  className="rz3d-btn"
                  onClick={() => setPickingNextLimit(false)}
                >
                  返回
                </button>
                <button
                  type="button"
                  className="rz3d-btn rz3d-btn-gold"
                  onClick={() => onContinue(nextRoundLimit)}
                >
                  确认继续（{nextRoundLimit}局）
                </button>
              </>
            ) : (
              <>
                <button type="button" className="rz3d-btn rz3d-btn-danger" onClick={onEnd}>
                  结束对局
                </button>
                <button
                  type="button"
                  className="rz3d-btn rz3d-btn-gold"
                  onClick={() => {
                    setNextRoundLimit(normalizeRoundLimit(roundLimit, DEFAULT_ROUND_LIMIT));
                    setPickingNextLimit(true);
                  }}
                >
                  继续游戏
                </button>
              </>
            )
          ) : (
            <>
              <span className="rz3d-series-wait-note">等待房主选择继续游戏或结束对局…</span>
              <button type="button" className="rz3d-btn" onClick={onLeaveRoom}>
                退出房间
              </button>
            </>
          )}
        </footer>
      </section>
    </div>
  );
}
