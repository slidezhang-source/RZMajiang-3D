import {
  DEFAULT_BLAST,
  MATCH_BLAST_POWER,
  MATCH_WIND_POWER,
  blastPresets,
  type BlastLevel,
} from '../world/KongBlast';
import { original } from './originalEffects';
import { isHu3DCue } from './hu3d';
import { catalog, sequences } from './catalog';
import { createTablePreview } from './tablePreview';
import './style.css';
const byId = <E extends HTMLElement>(id: string) => document.getElementById(id) as E;
const scene = createTablePreview(byId('stage'));
const picker = byId<HTMLSelectElement>('event'),
  actor = byId<HTMLSelectElement>('actor'),
  source = byId<HTMLSelectElement>('source'),
  slider = byId<HTMLInputElement>('time');
const buttons = new Map<string, HTMLButtonElement>();
const entries = [
  ...catalog,
  ...Object.keys(sequences).map((id) => ({ id, name: id, group: '连续演出' })),
];
for (const group of new Set(entries.map((c) => c.group))) {
  const opt = document.createElement('optgroup');
  opt.label = group;
  picker.append(opt);
  const title = document.createElement('h3');
  title.textContent = group;
  byId('library').append(title);
  for (const c of entries.filter((c) => c.group === group)) {
    opt.append(new Option(c.name, c.id));
    const b = document.createElement('button');
    b.textContent = c.name;
    b.onclick = () => select(c.id);
    buttons.set(c.id, b);
    byId('library').append(b);
  }
}
for (const [i, name] of ['自己', '右家', '对家', '左家'].entries()) {
  actor.add(new Option(name, String(i)));
  source.add(new Option(name, String(i)));
}
actor.value = '3';
source.value = '0';
function seats() {
  if (source.value === actor.value) source.value = String((Number(actor.value) + 1) % 4);
  for (const o of Array.from(source.options)) o.disabled = o.value === actor.value;
}
actor.onchange = seats;
seats();
let list = [catalog[0]],
  duration = 1,
  time = 0,
  playing = true,
  loop = true,
  loopBlast = false,
  rate = 1,
  style = 'A',
  compare2d = false;
function restart() {
  time = 0;
  playing = true;
}
const blastMenu = byId('blast');
const levels = Object.keys(blastPresets) as BlastLevel[];
const params = new URLSearchParams(location.search);
const requested = params.get('blast');
let blastLevel: BlastLevel = levels.find((key) => key === requested) ?? DEFAULT_BLAST;
const tuning = byId('blast-tuning');
const powerInput = byId<HTMLInputElement>('blast-power');
const BLAST_MIN = 0.5;
const BLAST_MAX = 2;
const BLAST_KEY = 'rzmj.kongBlast.power';
let blastPower: number = MATCH_BLAST_POWER;
try {
  const saved = Number(localStorage.getItem(BLAST_KEY));
  if (saved >= BLAST_MIN && saved <= BLAST_MAX) blastPower = saved;
} catch {
  // 禁用本地存储时从实战倍率开始预览。
}
powerInput.min = String(BLAST_MIN);
powerInput.max = String(BLAST_MAX);
powerInput.value = String(blastPower);
byId('blast-hint').textContent = `仅预览 · 实战固定 ${MATCH_BLAST_POWER.toFixed(1)}×`;
function setPower(value: number) {
  if (!Number.isFinite(value)) {
    powerInput.value = String(blastPower);
    return;
  }
  blastPower = Math.max(BLAST_MIN, Math.min(BLAST_MAX, value));
  powerInput.value = String(blastPower);
  try {
    localStorage.setItem(BLAST_KEY, String(blastPower));
  } catch {
    // 存储不可用时仍允许本次预览调节。
  }
  restart();
}
powerInput.onchange = () => setPower(powerInput.valueAsNumber);
powerInput.onkeydown = (event) => {
  if (event.key === 'Enter') powerInput.blur();
};
byId('blast-reset').onclick = () => setPower(MATCH_BLAST_POWER);
const windInput = byId<HTMLInputElement>('wind-power');
const windRange = byId<HTMLInputElement>('wind-range');
windRange.min = windInput.min;
windRange.max = windInput.max;
windRange.step = windInput.step;
byId('wind-hint').textContent = `仅预览 · 实战固定 ${MATCH_WIND_POWER.toFixed(1)}×`;
let windPower: number = MATCH_WIND_POWER;
function setWind(value: number, replay: boolean) {
  if (Number.isFinite(value)) {
    windRange.value = String(value);
    windPower = windRange.valueAsNumber;
  }
  windInput.value = windRange.value = windPower.toFixed(1);
  if (replay && (playing || time >= duration)) restart();
}
setWind(windPower, false);
windRange.oninput = () => setWind(windRange.valueAsNumber, false);
windRange.onchange = () => setWind(windRange.valueAsNumber, true);
windInput.onchange = () => setWind(windInput.valueAsNumber, true);
windInput.onkeydown = (event) => {
  if (event.key === 'Enter') windInput.blur();
};
byId('wind-reset').onclick = () => setWind(MATCH_WIND_POWER, true);
const blastButtons = levels.map((level) => {
  const button = document.createElement('button');
  button.dataset.blast = level;
  const { name, count } = blastPresets[level];
  button.textContent = count ? level + ' ' + name : name;
  button.title = count ? '爆心附近最多倒下 ' + count + ' 张手牌' : '原始幅度';
  button.setAttribute('aria-pressed', String(level === blastLevel));
  button.onclick = () => {
    blastLevel = level;
    tuning.hidden = level !== DEFAULT_BLAST;
    for (const b of blastButtons) b.setAttribute('aria-pressed', String(b === button));
    if (playing || time >= duration) restart();
  };
  blastMenu.append(button);
  return button;
});
function select(id: string) {
  picker.value = id;
  blastMenu.hidden = id !== 'after';
  tuning.hidden = blastMenu.hidden || blastLevel !== DEFAULT_BLAST;
  byId('wind-tuning').hidden = id !== 'rob' && id !== '抢杠结算';
  byId('loop').setAttribute('aria-pressed', String(isDuel() ? loopBlast : loop));
  list = (sequences[id] ?? [id]).map((k) => catalog.find((c) => c.id === k)!);
  duration = list.reduce((n, c) => n + c.seconds, 0);
  buttons.forEach((b, k) => b.setAttribute('aria-pressed', String(k === id)));
  source.disabled = !list.some((c) => c.source);
  restart();
}
picker.onchange = () => select(picker.value);
const initialCue = params.get('effect');
select(initialCue && buttons.has(initialCue) ? initialCue : 'peng');
byId<HTMLSelectElement>('camera').onchange = (e) => scene.setView((e.target as HTMLSelectElement).value);
byId<HTMLSelectElement>('speed').onchange = (e) =>
  (rate = Number((e.target as HTMLSelectElement).value));
for (const b of document.querySelectorAll<HTMLButtonElement>('[data-style]')) {
  b.setAttribute('aria-pressed', String(b.dataset.style === style));
  b.onclick = () => {
    style = b.dataset.style!;
    document
      .querySelectorAll<HTMLButtonElement>('[data-style]')
      .forEach((n) => n.setAttribute('aria-pressed', String(n.dataset.style === style)));
  };
}
byId('play').onclick = () => {
  if (time >= duration) restart();
  else playing = !playing;
};
byId('restart').onclick = restart;
function isDuel() {
  return picker.value === 'after' || picker.value === 'rob';
}
byId('loop').onclick = () => {
  if (isDuel()) loopBlast = !loopBlast;
  else loop = !loop;
  byId('loop').setAttribute('aria-pressed', String(isDuel() ? loopBlast : loop));
};
const compareBtn = byId<HTMLButtonElement>('compare2d');
compareBtn.onclick = () => {
  compare2d = !compare2d;
  compareBtn.setAttribute('aria-pressed', String(compare2d));
};
slider.oninput = () => {
  playing = false;
  time = (duration * Number(slider.value)) / 1000;
};
new ResizeObserver(() => scene.resize()).observe(byId('stage'));
let previous = performance.now();
function tick(now: number) {
  requestAnimationFrame(tick);
  if (playing) time += Math.min(0.1, (now - previous) / 1000) * rate;
  previous = now;
  if (time >= duration && playing) {
    playing = isDuel() ? loopBlast : loop;
    time = playing ? time % duration : duration;
  }
  let offset = time,
    idx = 0;
  while (idx < list.length - 1 && offset >= list[idx].seconds) {
    offset -= list[idx++].seconds;
  }
  const c = list[idx];
  const choices = document.querySelector<HTMLElement>('nav[aria-label="风格"]')!;
  const hu3dActive =
    isHu3DCue(c.id) || c.id === 'self' || c.id === 'win' || c.id === 'multiWin';
  choices.hidden = hu3dActive || original(c.id) || c.group === '翻鸡与结算';
  compareBtn.hidden = !hu3dActive;
  document.querySelector('h2')!.textContent = list.length > 1 ? picker.value + ' · ' + c.name : c.name;
  byId('play').textContent = playing ? '暂停' : '播放';
  slider.value = String(Math.round((time / duration) * 1000));
  document.querySelector('output')!.value = time.toFixed(1) + ' / ' + duration.toFixed(1) + ' s';
  scene.render(
    c,
    Math.min(1, offset / c.seconds),
    style,
    Number(picker.value === '抢杠结算' && c.id === 'bu' ? source.value : actor.value),
    Number(source.value),
    picker.value,
    compare2d,
    blastLevel,
    blastLevel === DEFAULT_BLAST ? blastPower : 1,
    windPower,
  );
}
requestAnimationFrame(tick);
