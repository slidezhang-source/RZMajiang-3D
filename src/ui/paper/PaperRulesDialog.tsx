import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { getPatternScore, type FixedScores, type ScoringRules } from '@engine/config/scoring';
import { calcPatternScore } from '@engine/core/settlement';
import type { Pattern } from '@engine/types/game';
import { cardEq } from '@engine/types/card';
import type { ChickenRules } from '@engine/config/chicken';
import { cloneRuleProfile, matchingRulePreset, resolveRuleProfileGameRules, RULE_PRESETS,
  type RuleProfile } from '@rz-client/rules/ruleProfiles';
import ExchangeRulesEditor from '@rz-client/components/ExchangeRulesEditor';
import shell from '@rz-client/components/dialogShell.module.css';
import { Icon, Tile, type SymbolName } from './art';
import styles from './PaperRulesDialog.module.css';

const suits = [['wan', '万'], ['tiao', '条'], ['tong', '筒']] as const;
const modes = [['standard', '标准'], ['three', '三丁拐'], ['two', '二丁拐']] as const;
const ranks = [1, 2, 3, 4, 5, 6, 7, 8, 9];
const pure = [
  ['清大对', 'qing_da_dui', 'da_dui_zi'], ['清单吊', 'qing_dan_diao', 'dan_diao'],
  ['清七对', 'qing_qi_dui', 'qi_dui'], ['清龙七', 'qing_long_qi', 'long_qi_dui'],
] as const;

function Section({ title, icon, children }: { title: string; icon: SymbolName; children: ReactNode }) {
  return (
    <section aria-label={title}>
      <h3><Icon name={icon} size={20} />{title}</h3>
      <div className={styles.group}>{children}</div>
    </section>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return <div className={styles.row}><span>{label}</span>{children}</div>;
}

type SwitchProps = { checked: boolean; change: (enabled: boolean) => void };

function Toggle({ label, checked, change, disabled }: SwitchProps & { label: string; disabled?: boolean }) {
  return (
    <label className={styles.toggle}>
      <input type="checkbox" role="switch" aria-label={label} disabled={disabled}
        checked={checked} onChange={event => change(event.target.checked)} />
    </label>
  );
}

type Unit = '分' | '倍';
type ScoreProps = {
  label: string;
  value: number;
  update: (value: number, unit: Unit) => void;
  unit?: Unit;
  toggle?: SwitchProps;
  disabled?: boolean;
  children?: ReactNode;
};

function Score({ label, value, update, unit, toggle, disabled, children }: ScoreProps) {
  const [empty, setEmpty] = useState(false);
  const active = toggle?.checked ?? true;
  return (
    <div className={styles.rule} aria-disabled={disabled}>
      <Row label={label}>
        {toggle && <Toggle label={label} {...toggle} disabled={disabled} />}
        <div className={styles.score}>
          <input aria-label={label + '数值'} type="number" inputMode="decimal" step="any" min="0" required
            value={empty ? '' : value} disabled={!active || disabled} onChange={event => {
              const number = event.target.valueAsNumber;
              setEmpty(!Number.isFinite(number));
              if (Number.isFinite(number)) update(number, unit ?? '分');
            }} />
          {unit ? (
            <label className={styles.dropdown}>
              <select aria-label={label + '单位'} value={unit} disabled={!active || disabled}
                onChange={e => update(value, e.target.value as Unit)}>
                <option>分</option><option>倍</option>
              </select>
              <Icon name="down" size={14} />
            </label>
          ) : <span>分</span>}
        </div>
      </Row>
      {children && <div hidden={!active} className={styles.details}>{children}</div>}
    </div>
  );
}

type Props = {
  profile: RuleProfile;
  onClose: () => void;
  onSave: (profile: RuleProfile) => void;
  readOnly?: boolean;
  room?: boolean;
};

export function PaperRulesDialog({ profile, onClose, onSave, readOnly, room }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const [changes, setDraft] = useState<RuleProfile>();
  const draft = changes ?? profile;
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const preset = matchingRulePreset(draft)?.id ?? '';
  const game = draft.gameRules ?? resolveRuleProfileGameRules(draft);
  const { scoringRules: scores, chickenRules: chicken } = draft;
  const [seaOverride, setSeaEnabled] = useState<boolean>();
  const seaEnabled = seaOverride ?? Boolean(game.seaBottom);
  const sea = game.seaBottom ?? { multiplier: 2, mustWin: false };
  const fixed = scores.fixedScores ?? {};

  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    dialog.querySelector('h2')?.focus();
    return () => dialog.close();
  }, []);

  function choosePreset(id: string) {
    const selected = RULE_PRESETS.find(item => item.id === id);
    if (!selected) return;
    setDraft(cloneRuleProfile(selected));
    setError('');
    setSeaEnabled(Boolean(selected.gameRules?.seaBottom));
    setRevision(n => n + 1);
  }

  function edit(fields: Partial<RuleProfile>) {
    setError('');
    setDraft({ ...draft, ...fields, name: '自定义规则' });
  }
  function changeScore(fields: Partial<ScoringRules>) {
    const scoringMode = fields.ji ? scores.scoringMode : 'detailed';
    edit({ scoringRules: { ...scores, scoringMode, ...fields } });
  }
  function pattern(key: keyof ScoringRules['patternScores']) {
    return { value: scores.patternScores[key], update: (value: number) =>
      changeScore({
        patternScores: { ...scores.patternScores, [key]: value },
        // 预设未单列十三烂时，首次修改普通报听也保留原先显示的十三烂分数。
        ...(key === 'bao_ting_hu' && fixed.shi_san_lan === undefined
          ? { fixedScores: { ...fixed, shi_san_lan: scores.patternScores.bao_ting_hu } } : {}),
      }) };
  }
  function independent(key: keyof FixedScores, patterns: Pattern[]) {
    const detailed = { ...scores, scoringMode: 'detailed' as const };
    const value = patterns.length === 1 ? getPatternScore(scores, patterns[0]) : calcPatternScore(patterns, [], false, detailed);
    return { value, update: (next: number) => changeScore({ fixedScores: { ...fixed, [key]: next } }) };
  }
  function special(key: 'qiang_gang' | 'gang_shang_hua' | 'gang_shang_pao' | 'suGuaDou' | 'seaBottom' | 'jinJi' | 'chongFengJi',
    multiplier: number): Pick<ScoreProps, 'unit' | 'value' | 'update'> {
    return {
      unit: fixed[key] === undefined ? '倍' : '分',
      value: fixed[key] ?? multiplier,
      update(value, unit) {
        const fixedScores = { ...fixed };
        if (unit === '分') fixedScores[key] = value;
        else delete fixedScores[key];
        const factor = unit === '倍' ? value : 1;
        if (key === 'seaBottom') {
          edit({ gameRules: { ...game, seaBottom: { ...sea, multiplier: factor } },
            scoringRules: { ...scores, fixedScores } });
        } else if (key === 'suGuaDou') {
          changeScore({ fixedScores, suGuaDouMultiplier: factor });
        } else if (key === 'jinJi' || key === 'chongFengJi') {
          const field = key === 'jinJi' ? 'jinJiMultiplier' : 'chongFengJiMultiplier';
          changeScore({ fixedScores, ji: { ...scores.ji, [field]: factor } });
        } else {
          changeScore({ fixedScores, specialHuMultipliers: { ...scores.specialHuMultipliers, [key]: factor } });
        }
      },
    };
  }
  function changeChicken(fields: Partial<ChickenRules>) {
    edit({ chickenRules: { ...chicken, ...fields } });
  }
  function chickenSwitch(key: keyof ChickenRules['enabled']): SwitchProps {
    return { checked: chicken.enabled[key], change: checked =>
      changeChicken({ enabled: { ...chicken.enabled, [key]: checked } }) };
  }

  function save() {
    if (readOnly || !changes) return onClose();
    try {
      if (preset) return onSave(cloneRuleProfile(draft));
      const result = cloneRuleProfile({
        ...draft, schemaVersion: 3,
        gameRules: { ...game, seaBottom: seaEnabled ? { range: 'round', ...sea } : undefined },
      });
      onSave(result);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '请检查规则设置');
    }
  }

  return (
    <dialog ref={ref} className={[shell.theme, shell.nativeBackdrop, styles.dialog].join(' ')}
      aria-labelledby="rules-heading" onCancel={onClose}
      onClick={event => {
        if (event.target !== event.currentTarget) return;
        const { left, right, top, bottom } = event.currentTarget.getBoundingClientRect();
        if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) onClose();
      }}>
      <header className={styles.header}>
        <span aria-hidden="true">黔</span>
        <h2 id="rules-heading" tabIndex={-1}>规则设置</h2>
        <label className={styles.preset}>
          <select aria-label="快捷选择" disabled={readOnly} value={preset} onChange={e => choosePreset(e.target.value)}>
            <option disabled value="">自定义</option>
            {RULE_PRESETS.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
          <Icon name="down" size={16} />
        </label>
        <button type="submit" form="paper-rules">{readOnly ? '关闭' : '完成'}</button>
        {error && <div role="alert">{error}</div>}
      </header>
      <form id="paper-rules" className={styles.list} onSubmit={e => { e.preventDefault(); save(); }}>
        <fieldset key={revision} disabled={readOnly}>
          <Section title="对局设置" icon="players">
            <Row label="人数">
              <div role="radiogroup" aria-label="人数" className={styles.modes}>
                {modes.map(([mode, name]) => (
                  <label key={mode}>
                    <input type="radio" name="players" checked={game.mode === mode}
                      onChange={() => edit({ gameRules: { ...game, mode } })} />
                    <span>{name}</span>
                  </label>
                ))}
              </div>
            </Row>
            <Row label="花色">
              <div role="group" aria-label="花色" className={styles.suits}>
                {suits.map(([suit, name]) => {
                  const selected = game.allowedSuits.includes(suit);
                  return (
                    <label key={suit}>
                      <input type="checkbox" aria-label={name} checked={selected}
                        disabled={selected && game.allowedSuits.length === 2}
                        onChange={() => edit({ gameRules: { ...game, allowedSuits: selected
                          ? game.allowedSuits.filter(item => item !== suit) : [...game.allowedSuits, suit] } })} />
                      <span><Tile card={{ suit, rank: 1 }} />{name}<Icon name="check" size={14} /></span>
                    </label>
                  );
                })}
              </div>
            </Row>
            <Row label="缺一门"><Toggle label="缺一门" checked={game.missingSuit}
              change={missingSuit => edit({ gameRules: { ...game, missingSuit } })} /></Row>
            {!room && <details className={styles.exchange}>
              <summary>开局换牌 · {draft.openingExchange ? '已开启' : '关闭'}</summary>
              <ExchangeRulesEditor book value={draft.openingExchange}
                onChange={openingExchange => edit({ openingExchange })} />
            </details>}
          </Section>
          <Section title="胡牌设置" icon="tile">
            {scores.scoringMode === 'simple' && <p>当前按阶计分，修改牌型分值后将使用详细计分。</p>}
            <Score label="小牌" {...pattern('normal')} />
            <Score label="大对子" {...pattern('da_dui_zi')} />
            <Score label="单吊" {...independent('dan_diao', ['dan_diao'])} />
            <Score label="七对" {...pattern('qi_dui')} />
            <Score label="清一色" {...pattern('qing_yi_se')} />
            <Score label="龙七对" {...pattern('long_qi_dui')} />
            {pure.map(([label, key, pair]) => (
              <Score key={key} label={label} {...independent(key, ['qing_yi_se', pair])} />
            ))}
            <Score label="报听" {...pattern('bao_ting_hu')} toggle={{ checked: game.baoTing !== false,
              change: baoTing => edit({ gameRules: { ...game, baoTing } }) }} />
            <Score label="十三烂" {...independent('shi_san_lan', ['shi_san_lan'])}
              toggle={{ checked: game.shiSanLan !== false, change: shiSanLan => edit({ gameRules: { ...game, shiSanLan } }) }} />
            <Score label="地龙" {...independent('di_long', ['di_long'])} toggle={{ checked: scores.enabledPatterns.diLong,
              change: diLong => changeScore({ enabledPatterns: { diLong } }) }} />
          </Section>
          <Section title="特殊胡" icon="rules">
            <Score label="抢杠胡" {...special('qiang_gang', scores.specialHuMultipliers.qiang_gang)} />
            <Score label="杠上花" {...special('gang_shang_hua', scores.specialHuMultipliers.gang_shang_hua)} />
            <Score label="杠上炮" {...special('gang_shang_pao', scores.specialHuMultipliers.gang_shang_pao)} />
            <Score label="素瓜豆" {...special('suGuaDou', scores.suGuaDouMultiplier)}
              toggle={{ checked: scores.suGuaDouEnabled !== false, change: suGuaDouEnabled => changeScore({ suGuaDouEnabled }) }} />
            <Score label="海底捞月" {...special('seaBottom', sea.multiplier)} toggle={{ checked: seaEnabled,
              change: enabled => { setSeaEnabled(enabled); edit({}); } }}>
              <Row label="海底必胡"><Toggle label="海底必胡" checked={sea.mustWin}
                change={mustWin => edit({ gameRules: { ...game, seaBottom: { ...sea, mustWin } } })} /></Row>
              <Row label="海底范围">
                <label className={styles.dropdown}>
                  <select aria-label="海底范围" value={sea.range ?? 'round'} onChange={e =>
                    edit({ gameRules: { ...game, seaBottom: { ...sea, range: e.target.value === 'last' ? 'last' : 'round' } } })}>
                    <option value="round">一圈</option><option value="last">一张</option>
                  </select>
                  <Icon name="down" size={14} />
                </label>
              </Row>
            </Score>
          </Section>
          <Section title="杠牌" icon="camera">
            {([['明杠', 'ming'], ['暗杠', 'an'], ['补杠', 'bu']] as const).map(([label, key]) => (
              <Score key={key} label={label} value={scores.gangScores[key]}
                update={value => edit({ scoringRules: { ...scores, gangScores: { ...scores.gangScores, [key]: value } } })} />
            ))}
          </Section>
          <Section title="捉鸡设置" icon="settings">
            <Score label="常鸡" value={scores.ji.changJiScore} toggle={chickenSwitch('changJi')}
              update={changJiScore => changeScore({ ji: { ...scores.ji, changJiScore } })}>
              <div className={styles.tiles} role="group" aria-label="常鸡牌选择">
                {suits.map(([suit, name]) => ranks.map(rank => {
                  const card = { suit, rank };
                  const cards = chicken.changJiCards;
                  const selected = cards.some(item => cardEq(item, card));
                  return (
                    <label key={suit + rank}>
                      <input type="checkbox" aria-label={rank + name} checked={selected}
                        disabled={!game.allowedSuits.includes(suit)}
                        onChange={() => changeChicken({ changJiCards: selected
                          ? cards.filter(item => !cardEq(item, card)) : [...cards, card] })} />
                      <Tile card={card} />
                    </label>
                  );
                }))}
              </div>
            </Score>
            <Score label="翻牌鸡" value={scores.ji.fanPaiJiScore} toggle={chickenSwitch('fanPaiJi')}
              update={fanPaiJiScore => changeScore({ ji: { ...scores.ji, fanPaiJiScore } })}>
              <div className={styles.checks}>
                {([['上下鸡', 'shangXiaJi'], ['本局', 'benJi']] as const).map(([label, key]) => (
                  <label key={key} title={key === 'benJi' ? '本鸡，翻出的牌本身也算鸡' : undefined}>
                    <input type="checkbox" checked={chicken.fanPai[key]} onChange={e =>
                    changeChicken({ fanPai: { ...chicken.fanPai, [key]: e.target.checked } })} />{label}</label>
                ))}
              </div>
            </Score>
            <Score label="金鸡" {...special('jinJi', scores.ji.jinJiMultiplier)} toggle={chickenSwitch('jinJi')} />
            <Score label="冲锋鸡" {...special('chongFengJi', scores.ji.chongFengJiMultiplier)} toggle={chickenSwitch('chongFengJi')} />
            <Row label="跟冲"><Toggle label="跟冲" {...chickenSwitch('followChong')} /></Row>
          </Section>
        </fieldset>
      </form>
    </dialog>
  );
}
