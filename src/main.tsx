import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import {
  DesktopGoogleHandoff,
  isDesktopGoogleHandoffHash,
} from './components/DesktopGoogleHandoff.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import './index.css';

const isDesktopGoogleHandoff = isDesktopGoogleHandoffHash(window.location.hash);

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    {isDesktopGoogleHandoff ? <DesktopGoogleHandoff /> : <App />}
  </ErrorBoundary>
);

if (!isDesktopGoogleHandoff && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // Service worker registration is optional
    });
  });
}
