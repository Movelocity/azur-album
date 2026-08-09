import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { ColorModeProvider } from './contexts/ColorModeContext';

const root = document.getElementById('root');
if (!root) {
  throw new Error('Root element not found');
}

createRoot(root).render(
  <StrictMode>
    <ColorModeProvider>
      <App />
    </ColorModeProvider>
  </StrictMode>,
);
