import type { Card } from '@engine/types/card';

export const tileFaces: Card[] = (['wan', 'tiao', 'tong'] as const).flatMap((suit) =>
  Array.from({ length: 9 }, (_, i) => ({ suit, rank: i + 1 })),
);

const images = new Map<string, Promise<HTMLImageElement | null>>();

function decode(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    const finish = (value: HTMLImageElement | null) => {
      clearTimeout(timeout);
      img.onload = img.onerror = null;
      resolve(value);
    };
    const timeout = window.setTimeout(() => finish(null), 4000);
    img.onerror = () => finish(null);
    img.onload = () => {
      if (img.decode) void img.decode().then(() => finish(img), () => finish(null));
      else finish(img);
    };
    img.src = url;
  });
}

// 首页和材质工厂共享同一次请求。独立特效预览页仍可按需取图。
export function tileImage(key: string) {
  let pending = images.get(key);
  if (!pending) {
    const base = `${import.meta.env.BASE_URL}tiles/mahjong_tiles/${key}`;
    pending = decode(base + '.png').then((image) => image ?? decode(base + '.svg'));
    images.set(key, pending);
    // 临时超时只影响当前请求，下一次初始化仍可重新加载。
    void pending.then(image => {
      if (!image && images.get(key) === pending) images.delete(key);
    });
  }
  return pending;
}

export function preloadTileImages() {
  void tileImage('back');
  for (const { rank, suit } of tileFaces) void tileImage(`${rank}${suit}`);
}
