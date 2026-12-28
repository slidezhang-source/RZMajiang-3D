import { useEffect, useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { artwork } from './illustration';
import { pieces } from './pieces';
import type { LoadingTheme } from './theme';
import css from './TableLoading.module.css';

interface Props {
  theme: LoadingTheme;
  progress: number;
  failed: boolean;
  compact: boolean;
  onExpand: () => void;
  onDismiss?: () => void;
  queued: boolean;
  onRetry: () => void;
}

function LoadingArt({ theme, progress }: Pick<Props, 'theme' | 'progress'>) {
  const base = useRef<HTMLCanvasElement>(null);
  const objects = useRef<HTMLCanvasElement>(null);
  const glints = useRef<HTMLCanvasElement>(null);
  const fraction = useRef(0);
  useLayoutEffect(() => {
    fraction.current = progress / 100;
  }, [progress]);

  useEffect(() => {
    const background = base.current?.getContext('2d');
    const foreground = glints.current?.getContext('2d');
    const canvas = objects.current;
    if (!background || !foreground || !canvas) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    let illustration: ReturnType<typeof artwork>;
    let models: ReturnType<typeof pieces> | undefined;
    let previous = 0;
    let elapsed = 0;
    let frame: number;

    function render(now: number) {
      frame = requestAnimationFrame(render);
      // 限制装饰动画的帧率，优先让牌桌预热和编译着色器。
      if (now - previous < 32) return;
      if (previous) elapsed += Math.min(0.1, (now - previous) / 1000);
      previous = now;
      const quiet = reduced.matches;
      illustration(quiet ? 0 : elapsed, fraction.current);
      models?.draw(elapsed, quiet);
    }

    // 延迟一帧，避免 StrictMode 试挂载申请第二个 WebGL 上下文。
    frame = requestAnimationFrame((now) => {
      illustration = artwork(background, foreground, theme);
      try {
        models = pieces(canvas, theme);
      } catch (error) {
        // 装饰层不可用时仍保留进度和重试入口。
        console.warn('无法绘制加载模型', error);
      }
      render(now);
    });
    return () => {
      cancelAnimationFrame(frame);
      models?.dispose();
    };
  }, [theme]);

  return (
    <div className={css.art} aria-hidden="true">
      <canvas ref={base} width={1160} height={720} />
      <canvas ref={objects} className={css.objects} width={1160} height={720} />
      <canvas ref={glints} width={1160} height={720} />
    </div>
  );
}

export default function TableLoading(props: Props) {
  const { theme, progress, failed, compact, queued, onExpand, onDismiss, onRetry } = props;
  const dialog = useRef<HTMLDialogElement>(null);
  const stage = progress < 15 ? '准备牌面' : progress < 90 ? '布置牌桌' : '即将入座';

  useLayoutEffect(() => {
    const node = dialog.current;
    if (!node) return;
    node.showModal();
    return () => node.close();
  }, [compact]);

  return createPortal(
    <div className="rz3d-preload">
      {compact ? (
        <button className={css.compact} onClick={failed ? onRetry : onExpand}>
          {failed ? '牌桌加载失败，重试' : stage + ' · ' + progress + '%'}
        </button>
      ) : (
        <dialog
          className={css.screen}
          data-loading-theme={theme}
          ref={dialog}
          aria-label="正在准备牌桌"
          onCancel={(event) => {
            event.preventDefault();
            onDismiss?.();
          }}
        >
          <div className={css.content}>
            {!failed && <LoadingArt theme={theme} progress={progress} />}
            <h1>
              黔中牌室
              <span aria-hidden="true" className={css.stamp}>
                黔
              </span>
            </h1>
            {failed ? (
              <p role="alert" className={css.error}>
                牌桌加载失败
              </p>
            ) : (
              <div
                className={css.meter}
                role="progressbar"
                aria-label="牌桌加载进度"
                aria-valuenow={progress}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <div className={css.line}>
                  <i style={{ width: progress + '%' }} />
                </div>
                <div className={css.label}>
                  <span>{stage}</span>
                  <span className={css.value}>
                    {progress}
                    <small>%</small>
                  </span>
                </div>
              </div>
            )}
          </div>
          <div className={css.actions}>
            {failed && <button onClick={onRetry}>重试</button>}
            {onDismiss && <button onClick={onDismiss}>{queued ? '取消' : '先进入大厅'}</button>}
          </div>
        </dialog>
      )}
    </div>,
    document.body,
  );
}
