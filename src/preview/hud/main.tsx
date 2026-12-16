import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import shell from '@rz-client/components/dialogShell.module.css';
import { Icon, Landscape, Coin, Tile, type SymbolName } from '../../ui/paper/art';
import '../../ui/paper/theme.css';
import { card, mountTable, views, scenes, faces, label, type Scene, type View } from './table';
import './style.css';

const players = [
  { name: '你', wind: '南', coins: 1068, score: 68, delta: 24, tag: '' },
  { name: '竹间客', wind: '东', coins: 984, score: -16, delta: 0, tag: '听' },
  { name: '云中鹤', wind: '北', coins: 1024, score: 24, delta: 0, tag: '庄' },
  { name: '松风', wind: '西', coins: 924, score: -76, delta: -24, tag: '' },
];
const panelTitle = {
  menu: '牌桌菜单',
  settings: '对局设置',
  snapshot: '牌局快照',
  rules: '规则速查',
  tile: '牌面大小',
  exit: '退出房间',
  ledger: '累计得分',
  players: '在座玩家',
  hint: '出牌提示',
  ting: '听牌详情',
  result: '胡牌结算',
  demo: '演示场景',
  camera: '切换视角',
  practice: '搓牌练习',
};
type Panel = keyof typeof panelTitle;
const groups: { name: string; items: (Panel & SymbolName)[] }[] = [
  { name: '偏好', items: ['camera', 'tile', 'settings'] },
  { name: '本局', items: ['players', 'snapshot', 'ledger'] },
  { name: '帮助', items: ['rules', 'exit'] },
];
const signed = (v: number) => (v > 0 ? '+' + v : String(v));
const format = (v: number) => v.toLocaleString('en-US');
const exchangeTiles = [0, 1, 2];
const samples = ['开局配牌', '第一次摸牌', '上家打出五万'];
const tips: Record<Scene, string> = {
  碰杠胡: '建议胡五万。上家打出的五万可以和手牌组成四组面子与一对将牌。',
  出牌: '建议打出九条，保留三万、四万的两面搭子。',
  报听: '选择九条后可以报听。报听后，手牌会进入锁定状态。',
  换三张: '建议换出三万、四万和一张五万，保留条子与筒子的组合。',
  单局结算: '本局已结束。',
};
function App() {
  const [scene, setScene] = useState<Scene>(
    () => scenes.find((s) => s === new URLSearchParams(location.search).get('scene')) ?? scenes[0],
  );
  const [view, setView] = useState<View>(views[0]);
  const [panel, setPanel] = useState<Panel | null>(scene === '单局结算' ? 'result' : null);
  const [fromMenu, setFromMenu] = useState(false);
  const [large, setLarge] = useState(true);
  const [auto, setAuto] = useState(false);
  const [selected, setSelected] = useState<number[]>([]);
  const [toast, setToast] = useState('');
  const [ready, setReady] = useState(false);
  const [practice, setPractice] = useState(false);
  const [snapshot, setSnapshot] = useState(2);
  const [speed, setSpeed] = useState('标准');
  const [strategy, setStrategy] = useState('均衡');
  const [shuffle, setShuffle] = useState(true);
  const host = useRef<HTMLDivElement>(null);
  const table = useRef<ReturnType<typeof mountTable>>();
  const dialog = useRef<HTMLDialogElement>(null);
  const timeout = useRef<number>();
  const activeScene = useRef(scene);
  const isEnd = scene === '单局结算',
    exchange = scene === '换三张',
    response = scene === '碰杠胡';
  const canTing = !exchange && !isEnd;
  const notify = (text: string) => {
    window.clearTimeout(timeout.current);
    setToast(text);
    timeout.current = window.setTimeout(() => setToast(''), 1700);
  };
  const open = (p: Panel | null, back = false) => {
    setFromMenu(back);
    setPanel(p);
    setToast('');
  };
  const changeScene = (s: Scene) => {
    setSelected([]);
    setScene(s);
    setAuto(false);
    setReady(false);
    open(s === '单局结算' ? 'result' : null);
  };
  useEffect(() => {
    const board = mountTable(host.current!, (i) => {
      setSelected((old) => {
        if (activeScene.current !== '换三张') return old.includes(i) ? [] : [i];
        if (old.includes(i)) return old.filter((j) => j !== i);
        return old.length === 3 ? old : [...old, i];
      });
    });
    table.current = board;
    return () => {
      board.dispose();
      window.clearTimeout(timeout.current);
    };
  }, []);
  useEffect(() => {
    activeScene.current = scene;
    table.current?.update({ scene, view, large, selected, hint: panel === 'hint' });
  }, [scene, view, large, selected, panel]);
  useEffect(() => {
    const el = dialog.current!;
    if (panel) {
      if (!el.open) el.showModal();
      el.querySelector('section')?.scrollTo(0, 0);
      el.querySelector('button')?.focus({ preventScroll: true });
    } else if (el.open) el.close();
  }, [panel]);
  function seat(side: number) {
    const p = players[side];
    return (
      <button
        key={side}
        className={'seat s' + side}
        aria-label={p.name + '，查看玩家'}
        onClick={() => open('players')}
      >
        <Landscape side={side} />
        <span className="who">
          <strong>
            {p.name}
            {p.tag && !exchange && <em className={p.tag === '庄' ? 'red' : ''}>{p.tag}</em>}
          </strong>
          <span className="coins">
            <Coin />
            {format(p.coins + (isEnd ? p.delta : 0))}
          </span>
        </span>
      </button>
    );
  }
  function actions() {
    if (isEnd)
      return (
        <>
          <button onClick={() => open('result')}>查看结算</button>
          <button
            className="primary"
            onClick={() => (practice ? changeScene('换三张') : setReady(!ready))}
          >
            {practice ? '再来一局' : ready ? '取消准备' : '准备下一局'}
          </button>
        </>
      );
    if (auto)
      return (
        <>
          <span>托管中</span>
          <button className="primary" onClick={() => setAuto(false)}>
            取消托管
          </button>
        </>
      );
    if (view === '自由观赏') return <button onClick={() => setView(views[0])}>回到实战视角</button>;
    if (response)
      return (
        <>
          <span className="from">
            上家打出 <Tile card={card(5)} />
          </span>
          {['碰', '杠', '胡', '过'].map((t) => (
            <button
              key={t}
              className={'decision ' + (t === '胡' ? 'win' : t === '过' ? 'pass' : 'primary')}
              onClick={() => {
                if (t === '胡') changeScene('单局结算');
                else {
                  changeScene('出牌');
                  notify('已选「' + t + '」 · 出牌演示');
                }
              }}
            >
              {t}
            </button>
          ))}
        </>
      );
    if (exchange)
      return (
        <>
          <span>已选 {selected.length} / 3</span>
          <button onClick={() => setSelected(selected.length ? [] : exchangeTiles)}>
            {selected.length ? '清空' : '推荐'}
          </button>
          <button
            className="primary"
            disabled={selected.length !== 3}
            onClick={() => changeScene('出牌')}
          >
            换三张
          </button>
        </>
      );
    if (selected.length)
      return (
        <>
          <button onClick={() => setSelected([])}>取消</button>
          <button
            className="primary"
            onClick={() => {
              changeScene('碰杠胡');
              notify('打出' + label(faces[selected[0]] ?? 19) + ' · 响应演示');
            }}
          >
            {scene === '报听' ? '报听 · ' : '打出'}
            {label(faces[selected[0]] ?? 19)}
          </button>
        </>
      );
    if (scene === '报听')
      return (
        <>
          <span>选择一张牌报听</span>
          <button onClick={() => changeScene('出牌')}>过</button>
        </>
      );
    return (
      <>
        <span>请选择手牌</span>
        <button className="primary" onClick={() => changeScene('报听')}>
          报听
        </button>
      </>
    );
  }
  function choices<T extends string>(items: readonly T[], value: T, onPick: (v: T) => void) {
    return (
      <div className="options">
        {items.map((v) => (
          <button key={v} aria-pressed={v === value} onClick={() => onPick(v)}>
            {v}
          </button>
        ))}
      </div>
    );
  }
  function row(name: string, icon: SymbolName, onClick: () => void, extra?: ReactNode) {
    return (
      <button className="row" key={name} onClick={onClick}>
        <Icon name={icon} />
        {name}
        <small>{extra}</small>
        <Icon name="right" size={15} />
      </button>
    );
  }
  function content() {
    switch (panel) {
      case 'demo':
        return (
          <>
            <p className="intro">界面预览 · 使用样例牌局，不计入战绩</p>
            {scenes.map((s) => (
              <button key={s} className="row" onClick={() => changeScene(s)}>
                {s}
                <small />
                {scene === s && <Icon name="check" />}
              </button>
            ))}
            <h3>牌桌模式</h3>
            {choices(['好友对局', '单机练习'], practice ? '单机练习' : '好友对局', (v) =>
              setPractice(v === '单机练习'),
            )}
          </>
        );
      case 'menu':
        return groups.map(({ name, items }) => (
          <div key={name}>
            <h3>{name}</h3>
            {items.map((k) =>
              row(
                panelTitle[k],
                k,
                () => open(k, true),
                k === 'camera' ? view : k === 'tile' ? (large ? '大号' : '标准') : null,
              ),
            )}
            {practice && name === '本局' && row('搓牌练习', 'tile', () => open('practice', true))}
          </div>
        ));
      case 'camera':
        return views.map((v, i) => (
          <button
            className="row"
            key={v}
            onClick={() => {
              setView(v);
              open(null);
            }}
          >
            {v}
            <small>{['默认', '全桌', '拖动旋转'][i]}</small>
            {v === view && <Icon name="check" />}
          </button>
        ));
      case 'tile':
        return (
          <>
            <h3>本家手牌</h3>
            {choices(['标准', '大号'], large ? '大号' : '标准', (s) => {
              setLarge(s === '大号');
              open(null);
            })}
          </>
        );
      case 'settings':
        return (
          <>
            <h3>托管策略</h3>
            {choices(['稳健', '均衡', '进攻'], strategy, setStrategy)}
            {practice && (
              <>
                <h3>人机出牌速度</h3>
                {choices(['慢速', '标准', '快速'], speed, setSpeed)}
                <h3>重新洗牌</h3>
                {choices(['开启', '关闭'], shuffle ? '开启' : '关闭', (v) => setShuffle(v === '开启'))}
              </>
            )}
            <p className="intro">本页偏好仅用于演示</p>
          </>
        );
      case 'players':
      case 'ledger':
      case 'result':
        return (
          <>
            {panel === 'result' && (
              <div className="result">
                <em className="red">胡</em> 你胡了松风的五万 <b>+24 分</b>
              </div>
            )}
            {players.map((p, i) => (
              <div key={i} className="person">
                <Landscape side={i} />
                <div>
                  <strong>{p.name}</strong>
                  <small>
                    {p.wind}位 · {['本家', '下家', '对家', '上家'][i]}
                    {panel === 'players'
                      ? ' · ' + (i === 0 && !response && !exchange ? '14' : '13') + ' 张'
                      : ''}
                  </small>
                </div>
                {panel === 'players' ? (
                  <span className="coins">
                    <Coin />
                    {format(p.coins + (isEnd ? p.delta : 0))}
                  </span>
                ) : (
                  <b className={(panel === 'result' ? p.delta : p.score) < 0 ? 'loss' : ''}>
                    {signed(panel === 'result' ? p.delta : p.score + (isEnd ? p.delta : 0))}
                  </b>
                )}
              </div>
            ))}
            {panel === 'result' && (
              <div className="endButtons">
                <button onClick={() => open(null)}>回看牌桌</button>
                <button
                  className="primary"
                  onClick={() => {
                    if (practice) changeScene('换三张');
                    else {
                      setReady(!ready);
                      open(null);
                    }
                  }}
                >
                  {practice ? '再来一局' : ready ? '取消准备' : '准备下一局'}
                </button>
              </div>
            )}
          </>
        );
      case 'snapshot':
        return (
          <>
            {samples.map((s, i) => (
              <button key={s} className="row" onClick={() => setSnapshot(i)}>
                {s}
                <small />
                {snapshot === i && <Icon name="check" />}
              </button>
            ))}
            <div className="tiles">
              {[
                ...faces.slice(0, 10),
                ...[
                  [1, 8, 16],
                  [8, 16, 29],
                  [28, 29, 29],
                ][snapshot],
              ].map((n, i) => (
                <Tile card={card(n)} key={i} />
              ))}
            </div>
          </>
        );
      case 'hint':
        return (
          <>
            <div className="suggest">
              <Tile card={card(response ? 5 : exchange ? 3 : 19)} />
              <strong>{response ? '胡五万' : exchange ? '推荐换牌' : '打九条'}</strong>
            </div>
            <p>{tips[scene]}</p>
            {!response && (
              <button
                className="primary"
                onClick={() => {
                  setSelected(exchange ? exchangeTiles : [13]);
                  open(null);
                }}
              >
                选中推荐牌
              </button>
            )}
          </>
        );
      case 'ting':
        return (
          <>
            <p>{response ? '当前听牌' : '打出九条后'} · 2 种听口</p>
            <div className="waits">
              <Tile card={card(2)} /> 剩 4 张 <Tile card={card(5)} /> 剩 {response ? 0 : 1} 张
            </div>
            {response && <p>上家刚打出最后一张五万，可以胡牌。</p>}
          </>
        );
      case 'rules':
        return (
          <>
            <h3>贵州捉鸡麻将 · 四人</h3>
            <p>使用万、条、筒三门，共 108 张。可碰、可杠、不可吃。</p>
            <h3>报听</h3>
            <p>报听后锁定手牌，等待胡牌。</p>
            <h3>捉鸡</h3>
            <p>一条、八筒为常鸡。翻牌后，同花色的下一张为翻牌鸡，九之后回到一。</p>
          </>
        );
      case 'practice':
        return (
          <>
            <p>选择要换入的牌</p>
            <div className="tiles">
              {[1, 2, 3, 6, 8, 11, 12, 17, 21, 23, 26, 27, 28].map((n) => (
                <button
                  key={n}
                  onClick={() => {
                    open(null);
                    notify('搓牌预览 · 已选' + label(n));
                  }}
                >
                  <Tile card={card(n)} />
                </button>
              ))}
            </div>
          </>
        );
      case 'exit':
        return (
          <>
            <p>当前是演示牌局，退出后将回到初始场景。</p>
            <div className="endButtons">
              <button onClick={() => open(null)}>取消</button>
              <button
                className="win"
                onClick={() => {
                  setPractice(false);
                  setView(views[0]);
                  changeScene('碰杠胡');
                }}
              >
                退出演示局
              </button>
            </div>
          </>
        );
    }
  }
  return (
    <main className={shell.theme + ' ink-layout ink-hud'}>
      <div className="wash west" />
      <div className="wash east" />
      <header>
        <div className="room">
          <span className="seal">黔</span>
          <div>
            <strong>{practice ? '单机练习' : '好友对局'}</strong>
            <small>{practice ? '四人 · 标准模式' : '房号  628516'}</small>
          </div>
          {!practice && (
            <span className="round">
              第 <b>3</b> / 8 局
            </span>
          )}
        </div>
        {seat(2)}
        <nav>
          <button onClick={() => open('demo')} aria-label="演示场景">
            <Icon name="demo" />
            <span>演示</span>
            <Icon name="down" size={12} />
          </button>
          <button onClick={() => open('camera')} aria-label="切换视角">
            <Icon name="camera" />
            <span>{view}</span>
            <Icon name="down" size={12} />
          </button>
          <button onClick={() => open('menu')} aria-label="牌桌菜单">
            <Icon name="menu" />
            <span>菜单</span>
          </button>
        </nav>
      </header>
      <div className="arena">
        <div className="table" ref={host} aria-label="模拟四人麻将桌" />
        {seat(3)}
        {seat(1)}
        {toast && (
          <div className="toast" role="status">
            {toast}
          </div>
        )}
      </div>
      <footer>
        <div className="self">
          {seat(0)}
          <button className="score" onClick={() => open('ledger')}>
            <span>总得分</span>
            <b>+{isEnd ? 92 : 68}</b>
            <Icon name="right" size={13} />
          </button>
        </div>
        <div className="actions" key={scene} aria-label="当前操作">
          {actions()}
        </div>
        <div className="assist">
          {canTing && (
            <button onClick={() => open('ting')} aria-label="听牌详情">
              <em>听</em>
              <span>{response ? 4 : 5} 张</span>
            </button>
          )}
          {isEnd ? (
            <button onClick={() => open('ledger')}>
              <Icon name="ledger" />
              得分汇总
            </button>
          ) : (
            <>
              <button onClick={() => open('hint')} disabled={auto}>
                <Icon name="hint" />
                提示
              </button>
              <button onClick={() => setAuto(!auto)} aria-pressed={auto}>
                <Icon name="auto" />
                托管
              </button>
            </>
          )}
        </div>
      </footer>
      <dialog
        ref={dialog}
        aria-labelledby="heading"
        onCancel={() => open(null)}
        onClick={(e) => {
          if (e.target === e.currentTarget) open(null);
        }}
        className={shell.surface + ' ' + panel}
      >
        <div className={shell.header + ' panelTitle'}>
          {fromMenu && (
            <button aria-label="返回菜单" onClick={() => open('menu')}>
              <Icon name="back" />
            </button>
          )}
          <h2 className={shell.title} id="heading">
            {panel && panelTitle[panel]}
          </h2>
          <button aria-label="关闭" onClick={() => open(null)}>
            <Icon name="close" size={21} />
          </button>
        </div>
        <section>{content()}</section>
      </dialog>
    </main>
  );
}
createRoot(document.getElementById('root')!).render(<App />);
