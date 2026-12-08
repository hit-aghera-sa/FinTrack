// src/main.tsx: FIXED. Mounts the approved application once who is signed in has loaded (preloadSession in
// src/app-composition.tsx), so the gate before each approved screen decides on the first render. What the application
// adds around the approved screens goes in the seeded files src/app-composition.tsx names.
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { preloadSession } from './app-composition';

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('#root mount node missing from index.html');
}
const mountNode: HTMLElement = rootElement;

void preloadSession().then(() => {
  createRoot(mountNode).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
});
