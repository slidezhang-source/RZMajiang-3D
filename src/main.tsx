import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@rz-client/App.css';
import tableVoiceUrl from '@rz-client/assets/table-voice.wav';
import { preloadTileImages } from './world/tileImages';
import Mahjong3DTable from './ui/Mahjong3DTable';

preloadTileImages();
// 复用 useTableVoice 的 fetch 地址，声音仍由用户交互解锁。
const voice = document.createElement('link');
voice.rel = 'preload';
voice.as = 'fetch';
voice.crossOrigin = 'anonymous';
voice.href = tableVoiceUrl;
document.head.append(voice);

const rootEl = document.getElementById('root');
if (!rootEl) throw new Error('Missing #root element');

createRoot(rootEl).render(
  <StrictMode>
    <Mahjong3DTable />
  </StrictMode>,
);
