import { Component, type ErrorInfo, type ReactNode } from 'react';
import { RefreshCw } from 'lucide-react';

type Props = {
  children: ReactNode;
};

type State = {
  hasError: boolean;
  errorMessage: string;
};

export class AppErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, errorMessage: '' };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      errorMessage: error?.message || 'An unexpected interface error occurred.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[Mempa ErrorBoundary]', error, info.componentStack);
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div
        role="alert"
        style={{
          minBlockSize: '100dvh',
          display: 'grid',
          placeItems: 'center',
          padding: '1.5rem',
          background: '#fcf9f4',
          color: '#1b1c19',
        }}
      >
        <div
          style={{
            maxInlineSize: '520px',
            inlineSize: '100%',
            background: '#032517',
            color: '#fcf9f4',
            borderRadius: '14px',
            padding: '1.75rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.9rem',
          }}
        >
          <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.72rem', color: '#fd6f49', letterSpacing: '0.07em', textTransform: 'uppercase' }}>
            MEMPA · SAFE RECOVERY
          </span>
          <h1 style={{ margin: 0, fontFamily: 'var(--font-serif)', fontSize: '1.5rem', fontWeight: 600 }}>
            Something unexpected happened — your reading data is safe.
          </h1>
          <p style={{ margin: 0, fontSize: '0.88rem', color: '#d5fae2', lineHeight: 1.55 }}>
            {this.state.errorMessage}
          </p>
          <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', paddingBlockStart: '0.25rem' }}>
            <button
              type="button"
              className="mempa-voice-primary-btn"
              onClick={() => {
                window.location.hash = '#/today';
                window.location.reload();
              }}
            >
              <RefreshCw size={15} /> Reload Mempa
            </button>
            <button
              type="button"
              className="mempa-voice-interrupt-btn"
              onClick={() => this.setState({ hasError: false, errorMessage: '' })}
            >
              Try resuming
            </button>
          </div>
        </div>
      </div>
    );
  }
}
