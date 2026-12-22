/**
 * SPA entry point — mounts <App /> into #root.
 *
 * Import flows are intentionally explicit in production. Demo data and remote
 * URL imports are opt-in so a deployment cannot accidentally publish or replace
 * private family tree data.
 *
 * Rendering is never blocked on an import. The `?url=` deep-link flow lives in
 * components/RemoteDatasetLoader.jsx so the shell paints straight away and the
 * download has a progress bar and an error state instead of a blank page.
 */
import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import App from './App.jsx';
import { loadCatalog } from './lib/translate.js';
import { autoLoadDemoDataIfEmpty } from './lib/remoteDataset.js';
import { listenForOpenedFiles } from './lib/openedFiles.js';

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', async () => {
    try {
      const base = import.meta.env.BASE_URL || '/';
      await navigator.serviceWorker.register(`${base.replace(/\/?$/, '/')}sw.js`);
      const { active } = await navigator.serviceWorker.ready;
      // The rest of the app, for later without a network. Not on a data saver.
      if (!navigator.connection?.saveData) setTimeout(() => active.postMessage({ type: 'save-for-offline' }), 5000);
    } catch (error) {
      console.warn('[CloudTreeWeb] service worker registration failed', error);
    }
  });
}

listenForOpenedFiles();
autoLoadDemoDataIfEmpty().catch(() => {});

// index.html has already settled <html lang>; fetch that catalog before the
// first paint so nobody sees an English frame flash past.
loadCatalog(document.documentElement.lang).finally(() => {
  ReactDOM.createRoot(document.getElementById('root')).render(<App />);
});
