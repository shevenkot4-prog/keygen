
import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error("Could not find root element to mount to");
}

const root = ReactDOM.createRoot(rootElement);
root.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

// Service Worker Registration with Update Handling
const registerServiceWorker = () => {
  if ('serviceWorker' in navigator) {
    try {
      let swUrl = './service-worker.js';
      if (window.location.origin && window.location.origin !== 'null' && !window.location.origin.startsWith('file://')) {
          swUrl = `${window.location.origin}/service-worker.js`;
      }
      
      navigator.serviceWorker.register(swUrl)
        .then(registration => {
          console.log('SW registered:', registration.scope);
          
          registration.onupdatefound = () => {
            const installingWorker = registration.installing;
            if (installingWorker == null) return;
            
            installingWorker.onstatechange = () => {
              if (installingWorker.state === 'installed') {
                if (navigator.serviceWorker.controller) {
                  // NEW CONTENT AVAILABLE
                  window.dispatchEvent(new CustomEvent('app-update-available', { detail: registration }));
                }
              }
            };
          };
        })
        .catch(error => {
          console.warn('SW registration warning:', error);
        });
        
        // Automatic update check every hour
        setInterval(() => {
            navigator.serviceWorker.getRegistration().then(reg => {
                if (reg) reg.update();
            });
        }, 3600000);

    } catch (e) {
      console.warn('SW initialization warning:', e);
    }
  }
};

if (document.readyState === 'complete') {
  registerServiceWorker();
} else {
  window.addEventListener('load', registerServiceWorker);
}
