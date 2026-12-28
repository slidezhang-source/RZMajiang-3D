export type LoadingTheme = 'tiles' | 'dice';

// 仅在首次预热及失败重试时抽取，与牌局种子无关。
export function randomLoadingTheme(): LoadingTheme {
  return Math.random() < 0.5 ? 'tiles' : 'dice';
}
