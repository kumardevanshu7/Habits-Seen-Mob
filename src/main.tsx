import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';
import { Capacitor } from '@capacitor/core';
import { CapacitorUpdater } from '@capgo/capacitor-updater';
import { ErrorBoundary } from './components/ui/ErrorBoundary';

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

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ErrorBoundary fallbackTitle="HabitSeen failed to load">
      <App />
    </ErrorBoundary>
  </React.StrictMode>
);
