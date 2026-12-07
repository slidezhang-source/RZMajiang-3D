import { createActionScene } from './actionScene';
import type { Action } from './ink';
import './style.css';
const scene = createActionScene(document.querySelector('main')!);
function resize() {
  scene.resize();
  dirty = true;
}
let style = 'A',
  action: Action = '碰';
let duration = 2.4,
  time = 0,
  playing = true,
  loop = true,
  dirty = true;
const play = document.querySelector<HTMLButtonElement>('#play')!;
const slider = document.querySelector<HTMLInputElement>('#time')!;
const output = document.querySelector('output')!;
const choices = document.querySelectorAll<HTMLButtonElement>('nav button');
function restart() {
  time = 0;
  playing = true;
  duration = action === '碰' ? 2.4 : action === '杠' ? 2.8 : 3.2;
  for (const button of choices)
    button.setAttribute(
      'aria-pressed',
      String(button.dataset.style === style || button.dataset.action === action),
    );
}
for (const button of choices)
  button.onclick = () => {
    style = button.dataset.style ?? style;
    action = (button.dataset.action as Action) ?? action;
    restart();
  };
play.onclick = () => {
  if (time >= duration) restart();
  else playing = !playing;
  dirty = true;
};
document.querySelector<HTMLButtonElement>('#restart')!.onclick = restart;
document.querySelector<HTMLButtonElement>('#loop')!.onclick = (event) => {
  loop = !loop;
  (event.currentTarget as HTMLButtonElement).setAttribute('aria-pressed', String(loop));
};
slider.oninput = () => {
  playing = false;
  time = (Number(slider.value) * duration) / 1000;
  dirty = true;
};
window.addEventListener('resize', resize);
resize();
restart();
let previous = performance.now();
requestAnimationFrame(function tick(now) {
  requestAnimationFrame(tick);
  const dt = Math.min(0.08, Math.max(0, (now - previous) / 1000));
  previous = now;
  if (!playing && !dirty) return;
  dirty = false;
  if (playing) {
    time += dt;
    if (time >= duration) {
      time = loop ? 0 : duration;
      playing = loop;
    }
  }
  play.setAttribute('aria-label', playing ? '暂停' : '播放');
  slider.value = String(Math.round((time / duration) * 1000));
  output.value = time.toFixed(1) + ' / ' + duration.toFixed(1) + ' s';
  scene.render(time / duration, style, action);
});
