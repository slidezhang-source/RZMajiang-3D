import { useState, type ReactNode } from 'react';
import { DEFAULT_AGENT_STRATEGY, type AgentStrategyProfile } from '@engine/agent/types';
import { activePlayerIds, validateGameExchange } from '@engine/config/game';
import { AI_HINT_STRATEGY_OPTIONS, strategyLabel } from '@rz-client/agent/agentHint';
import { DEFAULT_RULE_PRESET, matchingRulePreset, RULE_PRESETS, type RuleProfile } from '@rz-client/rules/ruleProfiles';
import { loadRuleProfile } from '@rz-client/rules/ruleProfileStorage';
import { PaperRulesDialog } from './PaperRulesDialog';
import ExchangeRulesEditor from '@rz-client/components/ExchangeRulesEditor';
import shell from '@rz-client/components/dialogShell.module.css';
import type { useOnlineRoomGame } from '../../core/useOnlineRoomGame';
import { PaperDialog } from './PaperDialogs';
import { Icon, Landscape } from './art';
import './lobby.css';

export function PaperLobby({ online, invite, coins, rounds, children, onExit }: {
  online: ReturnType<typeof useOnlineRoomGame>;
  invite: string | null;
  coins: number;
  rounds: number;
  children: ReactNode;
  onExit: () => void;
}) {
  const { room, error, connected, reconnecting } = online.lobby;
  const [nickname, setNickname] = useState('玩家');
  const [code, setCode] = useState(invite ?? '');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [settings, setSettings] = useState(false);
  const [editingRules, setEditingRules] = useState(false);
  const [creationProfile, setCreationProfile] = useState<RuleProfile>(() => loadRuleProfile() ?? DEFAULT_RULE_PRESET);
  const profile: RuleProfile = room ? {
    schemaVersion: 3, name: '自定义规则', gameRules: room.gameRules,
    scoringRules: room.scoringRules ?? DEFAULT_RULE_PRESET.scoringRules,
    chickenRules: room.chickenRules ?? DEFAULT_RULE_PRESET.chickenRules,
  } : creationProfile;
  const preset = RULE_PRESETS.find(item => matchingRulePreset({ ...profile, name: item.name }));
  const ruleName = preset?.name ?? '自定义规则';
  const self = room?.seats[room.selfPlayerId];
  const canEdit = !room || Boolean(connected && self?.isHost && room.status === 'waiting');
  const empty = room?.seats.some(s => !s);
  const ready = room?.seats.every(s => s && (s.isHost || s.ready));
  const copyCode = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setMessage('房号已复制');
    } catch {
      setMessage('请手动复制房号 ' + value);
    }
  };
  async function enter(join: boolean) {
    if (busy || reconnecting) return;
    setBusy(true);
    setMessage('');
    try {
      if (join) await online.joinRoom(code, nickname);
      else await online.createRoom(nickname, coins, rounds, creationProfile);
    } catch {
      setMessage('连接失败，请检查网络后重试');
    } finally {
      setBusy(false);
    }
  }
  const info = reconnecting ? '正在恢复连接…' : room && !connected ? '连接已断开' : error || message;
  return (
    <main className={shell.theme + ' paper-lobby'} data-waiting={Boolean(room)}>
      <div className="hall-brand"><span>黔</span>黔中牌室</div>
      <section aria-label="联机房间" className={shell.surface + ' hall-panel'}>
        <header>
          <h1>{room ? '房间 ' + room.roomCode : '联机对战'}</h1>
          {room && <button className="hall-link" onClick={() => copyCode(room.roomCode)}>复制房号</button>}
          <button className="hall-link" onClick={onExit}>
            <Icon name={room ? 'exit' : 'back'} size={16} />{room ? '退出房间' : '返回首页'}
          </button>
        </header>
        {!room ? (
          <form onSubmit={e => { e.preventDefault(); void enter(true); }}>
            <label>昵称<input maxLength={16} value={nickname} onChange={e => setNickname(e.target.value)} /></label>
            <div className="hall-join">
              <label>房号<input aria-label="房间码" inputMode="numeric" maxLength={6} placeholder="六位房间码"
                value={code} onChange={e => setCode(e.target.value.replace(/\D/g, ''))} /></label>
              <button className={'paper-btn' + (invite ? ' primary' : '')} disabled={busy || reconnecting || code.length !== 6}>加入房间</button>
            </div>
            {invite && <button className="hall-link" type="button" onClick={() => copyCode(invite)}>复制邀请房号 {invite}</button>}
            <button className={'paper-btn' + (invite ? '' : ' primary')} type="button"
              disabled={busy || reconnecting} onClick={() => enter(false)}>创建房间</button>
          </form>
        ) : (
          <>
            <ol className="hall-seats">
              {room.seats.map((s, index) => (
                <li key={index} aria-current={s?.playerId === room.selfPlayerId} data-vacant={!s}>
                  <Landscape side={index} />
                  <small>{index + 1} 号位</small>
                  <strong title={s?.nickname}>{s?.nickname ?? '空位'}</strong>
                  {!s ? <span>等待加入</span> : s.control !== 'bot' ?
                    <span>{s.isHost ? '房主' : s.ready ? '已准备' : '未准备'}{!s.connected && ' · 已断线'}</span>
                    : canEdit ? (
                      <div>
                        <select aria-label={s.nickname + '策略'} value={s.strategy}
                          onChange={e => online.setSeatStrategy(s.playerId, e.target.value as AgentStrategyProfile)}>
                          {AI_HINT_STRATEGY_OPTIONS.map(o => <option key={o.profile} value={o.profile}>{o.label}</option>)}
                        </select>
                        <button className="hall-link" onClick={() => online.removeBot(s.playerId)}>移除</button>
                      </div>
                    ) : <span>{strategyLabel(s.strategy)}</span>}
                </li>
              ))}
            </ol>
            <div className="hall-actions">
              {self?.isHost ? <>
                {!ready && <small>{empty ? '等待座位补齐' : '等待其他玩家准备'}</small>}
                {empty && <button className="paper-btn" disabled={!canEdit} onClick={() => online.addBot(DEFAULT_AGENT_STRATEGY)}>添加人机</button>}
                <button className="paper-btn primary" disabled={!ready || !canEdit} onClick={online.startGame}>开始牌局</button>
              </> : <button className="paper-btn primary" disabled={!connected} onClick={() => online.setReady(!self?.ready)}>
                {self?.ready ? '取消准备' : '准备'}
              </button>}
            </div>
          </>
        )}
        <button className="hall-options" onClick={() => setSettings(true)}>
          <Icon name="settings" />{room ? '房间设置' : '建房设置'}
          <small>
            {room && <>
              {room.gameRules?.mode === 'three' ? '三丁拐' : room.gameRules?.mode === 'two' ? '二丁拐' : '标准模式'} ·
              {room.gameRules?.missingSuit && ' 缺一门 ·'}
              {room.openingExchange && ' 开局换牌 ·'} {(room.aiActionIntervalMs ?? 500) / 1000} 秒 ·{' '}
            </>}
            {room?.initialCoins ?? coins} 金币 · {room?.roundLimit ?? rounds} 局
          </small>
          <Icon name="right" size={15} />
        </button>
        {info && <p role="status">{info}</p>}
      </section>
      {settings && <PaperDialog kind="rules" title={room ? '房间设置' : '建房设置'} id="room-settings" onClose={() => setSettings(false)}>
        <div className="room-fields">
          <fieldset disabled={!canEdit}>{children}</fieldset>
          <button className="hall-options" onClick={() => setEditingRules(true)}>
            规则设置 <small>{ruleName}</small><Icon name="right" size={15} />
          </button>
          {room && <>
            <label className="room-pace">人机响应间隔（秒）
              <input type="number" min="0" max="5" step="0.1" disabled={!canEdit}
                key={room.aiActionIntervalMs} defaultValue={(room.aiActionIntervalMs ?? 500) / 1000}
                onBlur={e => {
                  const input = e.currentTarget;
                  if (input.validity.valid && Number.isFinite(input.valueAsNumber)) online.setAIInterval(Math.round(input.valueAsNumber * 1000));
                  else input.value = String((room.aiActionIntervalMs ?? 500) / 1000);
                }} />
            </label>
            <ExchangeRulesEditor book value={room.openingExchange} onChange={online.setExchangeRules} disabled={!canEdit} />
          </>}
          {error && <p role="alert">{error}</p>}
        </div>
        <footer><button className="paper-btn primary" onClick={() => setSettings(false)}>完成</button></footer>
      </PaperDialog>}
      {settings && editingRules && <PaperRulesDialog room profile={{ ...profile, name: ruleName }}
        readOnly={!canEdit} onClose={() => setEditingRules(false)} onSave={next => {
          if (room) {
            const count = activePlayerIds(next.gameRules).length;
            if (room.seats.slice(count).some(Boolean)) throw new Error('请先移除超出新模式人数的座位');
            if (next.gameRules) validateGameExchange(next.gameRules, room.openingExchange);
            online.setRuleProfile(next);
          } else {
            setCreationProfile(next);
          }
          setEditingRules(false);
        }} />}
    </main>
  );
}
