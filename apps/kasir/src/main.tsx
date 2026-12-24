import React from 'react';
import ReactDOM from 'react-dom/client';
import { Capacitor } from '@capacitor/core';
import { registerSW } from 'virtual:pwa-register';
import { App } from './App';
import './styles/index.css';

// Aktifkan PWA Service Worker hanya di versi Web/Vercel (di APK Android file sudah tertanam lokal)
if (!Capacitor.isNativePlatform()) {
  registerSW({ immediate: true });
}

const rootElement = document.getElementById('root');
if (!rootElement) throw new Error('Root element tidak ditemukan');

ReactDOM.createRoot(rootElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
