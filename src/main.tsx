import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@rz-client/App.css';
import Mahjong3DTable from './ui/Mahjong3DTable';

const rootEl = document.getElementById('root');
if (!rootEl) throw new Error('Missing #root element');

createRoot(rootEl).render(
  <StrictMode>
    <Mahjong3DTable />
  </StrictMode>,
);
