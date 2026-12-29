import { useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import tiles from './art/tiles.webp';
import wan from './art/wan.webp';
import tong from './art/tong.webp';
import tiao from './art/tiao.webp';
import dice from './art/dice.webp';
import one from './art/one.webp';
import four from './art/four.webp';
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
  return (
    <div className={css.art} aria-hidden="true">
      {theme === 'tiles' ? (
        <>
          <img className={css.plate} src={tiles} alt="" />
          <span className={css.orbit} />
          <span className={css.wan}>
            <img src={wan} alt="" />
          </span>
          <span className={css.tong}>
            <img src={tong} alt="" />
          </span>
          <span className={css.tiao}>
            <img src={tiao} alt="" />
          </span>
        </>
      ) : (
        <>
          <img className={css.plate} src={dice} alt="" />
          <svg className={css.plate} viewBox="0 0 580 360">
            <circle
              cx="290"
              cy="177"
              r="146"
              fill="none"
              stroke="#ffe09a"
              strokeWidth="2"
              transform="rotate(-90 290 177)"
              pathLength="100"
              strokeDasharray={progress + ' 100'}
            />
          </svg>
          <span className={css.indicator} style={{ transform: 'rotate(' + progress / 100 + 'turn)' }} />
          <img className={css.one} src={one} alt="" />
          <img className={css.four} src={four} alt="" />
        </>
      )}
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
                  <i style={{ transform: 'scaleX(' + progress / 100 + ')' }} />
                  <span style={{ transform: 'translateX(' + (progress - 100) + '%)' }} />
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
