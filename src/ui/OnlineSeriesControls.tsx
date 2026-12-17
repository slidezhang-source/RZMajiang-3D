import { useLayoutEffect, useState } from 'react';
import { createPortal } from 'react-dom';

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

/**
 * 复用现有 ScoreLedgerModal（总得分面板），当联机达到设定对局次数时，
 * 通过 Portal 在弹窗底部注入本场完成提示与「继续游戏（重选局数）/ 结束对局」操作区。
 */
export function OnlineSeriesActionsPortal({
  inline = false,
  roundsPlayed,
  roundLimit,
  isHost,
  onContinue,
  onEnd,
  onLeaveRoom,
}: {
  inline?: boolean;
  roundsPlayed: number;
  roundLimit: number;
  isHost: boolean;
  onContinue: (nextRoundLimit: number) => void;
  onEnd: () => void;
  onLeaveRoom: () => void;
}) {
  const [slot] = useState(() => document.createElement('div'));
  const [pickingNextLimit, setPickingNextLimit] = useState(false);
  const [nextRoundLimit, setNextRoundLimit] = useState(() =>
    normalizeRoundLimit(roundLimit, DEFAULT_ROUND_LIMIT),
  );

  useLayoutEffect(() => {
    if (inline) return;
    const dialog = document.querySelector('section[aria-labelledby="score-ledger-title"]');
    if (dialog) {
      dialog.append(slot);
    }
    return () => slot.remove();
  }, [slot, inline]);

  const actions = (
    <div className="rz3d-ledger-series-footer" role="region" aria-label="本场对局已结束操作">
      <div className="rz3d-ledger-series-banner">
        <span>
          本场已完成 <strong>{roundsPlayed} / {roundLimit}</strong> 局
        </span>
      </div>

      {isHost && pickingNextLimit && (
        <OnlineRoundLimitField
          value={nextRoundLimit}
          onChange={setNextRoundLimit}
          title="选择新一轮对局次数"
          variant="modal"
        />
      )}

      <div className="rz3d-series-actions">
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
      </div>
    </div>
  );
  return inline ? actions : createPortal(actions, slot);
}
