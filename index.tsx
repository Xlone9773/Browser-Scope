import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './utils/loggerStore';
import './index.css';
import { ErrorBoundary } from './components/ui/ErrorBoundary';
import { ToastProvider } from './components/ui/Toast';
import { networkLogger } from './utils/networkLogger';
import { isIgnoredGlobalError } from './utils/errorBoundary';

// Initialize network request logger
networkLogger.init();

// Suppress specific noise errors before they leak into third-party consoles
window.addEventListener('error', (e) => {
    const msg = e.message || (e.error instanceof Error ? e.error.message : '');
    if (isIgnoredGlobalError(msg)) {
        e.preventDefault();
        e.stopImmediatePropagation();
    }
});
window.addEventListener('unhandledrejection', (e) => {
    const msg = e.reason instanceof Error ? e.reason.message : String(e.reason);
    if (isIgnoredGlobalError(msg)) {
        e.preventDefault();
        e.stopImmediatePropagation();
    }
});

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error("Could not find root element to mount to");
}

const root = ReactDOM.createRoot(rootElement);
root.render(
  <React.StrictMode>
    <ErrorBoundary name="RootApp">
      <ToastProvider>
        <App />
      </ToastProvider>
    </ErrorBoundary>
  </React.StrictMode>
);
