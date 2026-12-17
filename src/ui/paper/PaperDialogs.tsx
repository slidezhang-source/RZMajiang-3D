import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { totalScores, type LocalScoreGame, type LocalScoreLedger } from '@rz-client/state/localScoreLedger';
import { settlementPlayerNames } from '@rz-client/components/settlementExplanation';
import type { PlayerId } from '@engine/types/game';
import shell from '@rz-client/components/dialogShell.module.css';
import { Icon } from './art';

export function PaperDialog({ title, id, onClose, children, kind }: {
  title: string;
  id: string;
  onClose: () => void;
  children: ReactNode;
  kind: 'leave' | 'ledger' | 'rules';
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  const leaving = kind === 'leave';
  return (
    <dialog ref={ref} className={[shell.theme, shell.surface, shell.nativeBackdrop, 'paper-dialog', kind].join(' ')}
      role={leaving ? 'alertdialog' : 'dialog'} aria-labelledby={id}
      aria-describedby={leaving ? 'leave-reason' : undefined}
      onCancel={onClose} onClick={e => {
        if (e.target !== e.currentTarget) return;
        const box = e.currentTarget.getBoundingClientRect();
        if (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom) onClose();
      }}>
      <header className={shell.header}>
        <h2 id={id} className={shell.title}>{title}</h2>
        <button aria-label={kind === 'ledger' ? '关闭总得分面板' : '关闭'} onClick={onClose}><Icon name="close" /></button>
      </header>
      {children}
    </dialog>
  );
}

export function PaperExit({ online, onClose, onConfirm }: {
  online: boolean; onClose: () => void; onConfirm: () => void;
}) {
  return (
    <PaperDialog kind="leave" title={online ? '确定退出当前联机对局？' : '确定退出当前牌局？'}
      id={online ? 'online-exit-title' : 'exit-game-title'} onClose={onClose}>
      <p id="leave-reason">{online
        ? '退出后将离开房间并放弃断线重连资格，本局金币数量将全部清零。'
        : '尚未结算的牌局不会计入总得分，已完成的历史记录会保留。本局金币将清零。'}</p>
      <footer>
        <button className="paper-btn" onClick={onClose}>{online ? '继续对局' : '继续牌局'}</button>
        <button className="paper-btn danger" onClick={onConfirm}>确认退出</button>
      </footer>
    </PaperDialog>
  );
}

const signed = (value: number) => (value > 0 ? '+' : '') + value;
const date = new Intl.DateTimeFormat('zh-CN', {
  month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
});
function outcome(game: LocalScoreGame, names: string[]) {
  if (game.paymentType === 'liuju') return '流局';
  const winners = game.winners.map(id => names[id]).join('、');
  if (game.paymentType === 'zimo') return winners + '自摸';
  return (game.dianPaoPlayer === undefined ? '' : names[game.dianPaoPlayer] + '点炮 · ') + winners + '胡牌';
}

export function PaperLedger({ ledger, selfPlayerId, roomNames, onClear, onClose, children }: {
  ledger: LocalScoreLedger; selfPlayerId: PlayerId; roomNames?: string[];
  onClear?: () => void; onClose: () => void; children?: ReactNode;
}) {
  const [confirm, setConfirm] = useState(false);
  const names = roomNames ?? settlementPlayerNames(selfPlayerId);
  const totals = totalScores(ledger);
  const players = [...new Set(ledger.games.flatMap(g => g.activePlayerIds ?? [0, 1, 2, 3] as PlayerId[]))];
  players.sort((a, b) => totals[b] - totals[a]);
  return (
    <PaperDialog kind="ledger" title="总得分" id="score-ledger-title" onClose={onClose}>
      <div className="ledger-pages">
        {players.length > 0 && (
          <ol aria-label="截至目前得分概览">
            {players.map((id, i) => (
              <li key={id} aria-current={id === selfPlayerId}>
                <small>第 {i + 1} 名</small><strong>{names[id]}</strong>
                <b data-loss={totals[id] < 0}>{signed(totals[id])}</b>
              </li>
            ))}
          </ol>
        )}
        <div className="ledger-tools">
          <strong>{roomNames ? '本房间' : '本机'} · {ledger.games.length} 局</strong>
          {onClear && (confirm ? (
            <div role="group" aria-label="确认清零总得分">
              确定清零？
              <button onClick={() => setConfirm(false)}>取消</button>
              <button onClick={() => { onClear(); setConfirm(false); }}>确认</button>
            </div>
          ) : <button disabled={!players.length} onClick={() => setConfirm(true)}>清零记录</button>)}
        </div>
        {!players.length && <p>完成一局后，这里会显示每位玩家的得分。</p>}
        {[...ledger.games].reverse().map((game, index) => (
          <article key={game.id}>
            <div>
              <strong>第 {ledger.games.length - index} 局　{outcome(game, names)}</strong>
              <small>{date.format(game.playedAt)} · 种子 {game.seed}</small>
            </div>
            <div>{(game.activePlayerIds ?? players).map(id => (
              <span key={id}>{names[id]} <b data-loss={game.scores[id] < 0}>{signed(game.scores[id])}</b></span>
            ))}</div>
          </article>
        ))}
      </div>
      {children}
    </PaperDialog>
  );
}
