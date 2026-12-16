import { useState } from 'react';
import type { PlayerId } from '@engine/types/game';
import { cardName } from '@engine/types/card';
import type { DecisionSnapshot } from '@engine/types/snapshot';
import { snapshotsForView, type SnapshotViewMode } from '@rz-client/components/snapshotPanelState';
import { downloadSnapshotsAsYaml, snapshotFileName } from '@rz-client/utils/snapshotYaml';
import type { useTableSession } from '../../core/useTableSession';
import { Icon, Tile } from './art';

type Session = ReturnType<typeof useTableSession>;

const seats: PlayerId[] = [0, 1, 2, 3];
const date = new Intl.DateTimeFormat('zh-CN', {
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
});
function playerName(session: Session, id: PlayerId) {
  if (id === session.state.selfPlayerId) return '你';
  return (
    session.roomNames?.[id] ??
    session.state.players.find((p) => p.id === id)?.name ??
    '玩家' + 'ABCD'[id]
  );
}

function Score({ score }: { score: number }) {
  return (
    <b className={score < 0 ? 'loss' : ''}>
      {score > 0 ? '+' : ''}
      {score}
    </b>
  );
}

export function PlayerHistory({ session, initial }: { session: Session; initial: PlayerId }) {
  const [selected, setSelected] = useState(initial);
  const name = (id: PlayerId) => playerName(session, id);
  const games = session.scoreLedger.games
    .map((game, index) => ({ game, round: index + 1 }))
    .filter(({ game }) => (game.activePlayerIds ?? seats).includes(selected))
    .reverse();
  return (
    <>
      <div className="record-tools">
        <div className="record-tabs" role="group" aria-label="选择玩家">
          {session.state.players.map((p) => (
            <button
              key={p.id}
              title={name(p.id)}
              aria-pressed={selected === p.id}
              onClick={() => setSelected(p.id)}
            >
              {name(p.id)}
            </button>
          ))}
        </div>
        <small>{games.length} 局</small>
      </div>
      <div className="record-pages" key={selected}>
        {!games.length && <p>这位玩家还没有已结算的对局。</p>}
        {games.map(({ game, round }) => {
          const winners = game.winners.map(name).join('、');
          const result =
            game.paymentType === 'liuju'
              ? '流局'
              : game.paymentType === 'zimo'
                ? winners + '自摸'
                : (game.dianPaoPlayer === undefined ? '' : name(game.dianPaoPlayer) + '点炮 · ') +
                  winners +
                  '胡牌';
          return (
            <details key={game.id}>
              <summary>
                <span>第 {round} 局</span>
                <div>
                  {result}
                  <small>{date.format(game.playedAt)}</small>
                </div>
                <Score score={game.scores[selected]} />
                <Icon name="down" size={14} />
              </summary>
              <div className="round-scores">
                {(game.activePlayerIds ?? seats).map((id) => (
                  <span key={id}>
                    {name(id)} <Score score={game.scores[id]} />
                  </span>
                ))}
              </div>
            </details>
          );
        })}
      </div>
    </>
  );
}

function Context({ decisionContext: context }: DecisionSnapshot) {
  if (context.kind === 'opening_exchange') return <>开局换牌</>;
  const response = context.kind === 'discard_response';
  const card = response ? context.discard.card : context.drawnCard;
  return card ? (
    <>
      {response ? '响应' : '摸牌'}
      <Tile card={card} />
      {cardName(card)}
    </>
  ) : (
    <>出牌决策</>
  );
}

export function PaperSnapshots({ session }: { session: Session }) {
  const [mode, setMode] = useState<SnapshotViewMode>('all');
  const { snapshots, selfPlayerId } = session.state;
  const visible = snapshotsForView(snapshots, mode, selfPlayerId);
  return (
    <>
      <div className="record-tools">
        <div className="record-tabs" role="group" aria-label="快照显示范围">
          <button aria-pressed={mode === 'all'} onClick={() => setMode('all')}>
            全部
          </button>
          <button aria-pressed={mode === 'player'} onClick={() => setMode('player')}>
            仅自己
          </button>
        </div>
        <button
          className="export-list"
          disabled={!visible.length}
          onClick={() => downloadSnapshotsAsYaml(visible, snapshotFileName())}
        >
          导出 {visible.length} 条
        </button>
      </div>
      <div className="record-pages" aria-label="决策快照列表" key={mode}>
        {!visible.length && <p>暂无决策快照。</p>}
        {visible
          .slice()
          .reverse()
          .map((snapshot) => (
            <div className="snapshot-line" key={snapshot.decisionId}>
              <small>#{snapshot.decisionId}</small>
              <strong>{playerName(session, snapshot.playerId)}</strong>
              <span>
                <Context {...snapshot} />
              </span>
              <button
                aria-label={'导出快照 #' + snapshot.decisionId}
                onClick={() => downloadSnapshotsAsYaml([snapshot], snapshotFileName(snapshot))}
              >
                导出
              </button>
            </div>
          ))}
      </div>
    </>
  );
}
