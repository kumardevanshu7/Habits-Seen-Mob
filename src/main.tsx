import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';
import { Capacitor } from '@capacitor/core';
import { CapacitorUpdater } from '@capgo/capacitor-updater';
import { ErrorBoundary } from './components/ui/ErrorBoundary';
import { DirectOta, isDirectOtaAvailable } from './services/directOta';

// On native platforms:
// 1. Immediately arm notifyAppReady() (before heavy React/Firebase init) so older Capgo APKs never time out & roll back.
// 2. Purge any legacy PWA Service Workers and non-reel caches so OTA restarts never serve stale HTML/JS.
if (Capacitor.isNativePlatform()) {
  (async () => {
    try {
      const win = window as any;
      // If Capgo injected __CAPGO_READY_GEN, wait briefly (max 150ms) for its nativePromise wrapper to attach loadGeneration
      if (typeof win.__CAPGO_READY_GEN !== 'undefined' && !win.__capgoReadyBridge) {
        const started = Date.now();
        while (!win.__capgoReadyBridge && Date.now() - started < 150) {
          await new Promise((r) => setTimeout(r, 15));
        }
      }
      await CapacitorUpdater.notifyAppReady();
    } catch {
      // Ignore if running under DirectOta or web fallback
    }
  })();

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker
      .getRegistrations()
      .then((registrations) => {
        registrations.forEach((registration) => {
          registration.unregister().catch(() => {});
        });
      })
      .catch(() => {});
  }

  if ('caches' in window) {
    caches
      .keys()
      .then((cacheNames) => {
        cacheNames
          .filter((name) => !name.startsWith('habitseen-reels-'))
          .forEach((name) => {
            caches.delete(name).catch(() => {});
          });
      })
      .catch(() => {});
  }
} else {
  // Register PWA service worker only on web browsers
  import('virtual:pwa-register')
    .then(({ registerSW }) => {
      const updateSW = registerSW({
        immediate: true,
        onNeedRefresh() {
          updateSW(true);
        },
        onRegistered(registration) {
          if (registration) {
            registration.update();
            setInterval(() => {
              registration.update();
            }, 60 * 1000);
          }
        },
      });
    })
    .catch(() => {});

  // Globally capture beforeinstallprompt event so it is never missed before components mount
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    (window as any).__pwaInstallPrompt = e;
    window.dispatchEvent(new CustomEvent('pwa-prompt-available', { detail: e }));
  });
}

function renderFatalBootFallback(message: string) {
  const rootEl = document.getElementById('root');
  if (!rootEl) return;
  rootEl.innerHTML = `
    <div style="min-height:100dvh;display:flex;align-items:center;justify-content:center;padding:24px;background:#fafaf9;color:#1c1917;font-family:system-ui,-apple-system,sans-serif;">
      <div style="max-width:400px;width:100%;background:#ffffff;border:1px solid #e7e5e4;border-radius:20px;padding:24px;text-align:center;box-shadow:0 4px 20px rgba(0,0,0,0.06);">
        <h2 style="margin:0 0 8px;font-size:18px;font-weight:700;">HabitSeen Startup Recovery</h2>
        <p style="margin:0 0 16px;font-size:13px;color:#57534e;line-height:1.5;">${message.replace(/</g, '&lt;').replace(/>/g, '&gt;')}</p>
        <button id="hs-reload-btn" style="background:#ea2804;color:#fff;border:none;border-radius:12px;padding:10px 18px;font-size:13px;font-weight:600;cursor:pointer;">Reload App</button>
      </div>
    </div>
  `;
  const btn = document.getElementById('hs-reload-btn');
  btn?.addEventListener('click', async () => {
    try {
      if (isDirectOtaAvailable()) {
        await DirectOta.resetToBuiltin({ restart: true });
        return;
      }
    } catch {}
    window.location.reload();
  });
}

try {
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <ErrorBoundary fallbackTitle="HabitSeen failed to load">
        <App />
      </ErrorBoundary>
    </React.StrictMode>
  );
  if (isDirectOtaAvailable()) {
    DirectOta.markBootHealthy().catch(() => {});
  }
} catch (err: any) {
  renderFatalBootFallback(err?.message || 'Unable to start application.');
}
