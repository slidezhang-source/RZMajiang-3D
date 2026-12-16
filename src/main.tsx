import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@rz-client/App.css';
import { preloadTileImages } from './world/tileImages';
import { VOICE_PACK_URLS } from './core/useTableVoice';
import { loadSelfVoicePack } from './core/voicePacks';
import Mahjong3DTable from './ui/Mahjong3DTable';

preloadTileImages();
// 预加载当前用户默认语音包，声音仍由用户交互解锁。
const voice = document.createElement('link');
voice.rel = 'preload';
voice.as = 'fetch';
voice.crossOrigin = 'anonymous';
voice.href = VOICE_PACK_URLS[loadSelfVoicePack()];
document.head.append(voice);

const rootEl = document.getElementById('root');
if (!rootEl) throw new Error('Missing #root element');

createRoot(rootEl).render(
  <StrictMode>
    <Mahjong3DTable />
  </StrictMode>,
);
