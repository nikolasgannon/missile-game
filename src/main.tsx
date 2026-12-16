import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

const win = window as unknown as { __missileGameReady?: boolean };
win.__missileGameReady = true;
const help = document.getElementById('webview-help');
if (help) help.style.display = 'none';
const rootEl = document.getElementById('root');
if (rootEl) rootEl.style.display = '';

createRoot(document.getElementById('root')!).render(<App />);
