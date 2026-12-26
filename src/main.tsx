import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// 本番ビルド時のみサブパス対応 Service Worker を登録
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    const base = import.meta.env.BASE_URL ?? '/';
    const normalizedBase = base.endsWith('/') ? base : `${base}/`;
    void navigator.serviceWorker
      .register(`${normalizedBase}sw.js`, { scope: normalizedBase })
      .catch(() => {
        // 非HTTPS環境や制限ブラウザではサイレントにスキップ
      });
  });
}
