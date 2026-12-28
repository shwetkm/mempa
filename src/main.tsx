import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/app.css';
import './styles/simple.css';
import App from './App';
import { prepareUiLang } from './lib/uiText';
import { AppErrorBoundary } from './components/AppErrorBoundary';

void prepareUiLang().then(() =>
  createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppErrorBoundary>
      <App />
    </AppErrorBoundary>
  </StrictMode>,
  ),
);
