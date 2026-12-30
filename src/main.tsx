import { StrictMode, useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/app.css';
import './styles/simple.css';
import App from './App';
import { PricingPage } from './components/PricingPage';
import { prepareUiLang } from './lib/uiText';
import { AppErrorBoundary } from './components/AppErrorBoundary';

const onHash = (tell: () => void) => {
  window.addEventListener('hashchange', tell);
  return () => window.removeEventListener('hashchange', tell);
};
const isPricing = () => /^#\/?pricing$/.test(window.location.hash);

/** Prices can be read signed in or out, so they sit outside the app. */
function Root() {
  return useSyncExternalStore(onHash, isPricing) ? <PricingPage /> : <App />;
}

void prepareUiLang().then(() =>
  createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppErrorBoundary>
      <Root />
    </AppErrorBoundary>
  </StrictMode>,
  ),
);
