import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, errorMessage: error?.message || 'An unexpected error occurred.' };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('Application ErrorBoundary caught:', error, info);
  }

  render() {
    if (this.state.hasError) {
      let displayMsg = this.state.errorMessage;
      try {
        const parsed = JSON.parse(this.state.errorMessage);
        if (parsed && parsed.error) {
          displayMsg = `${parsed.error} (${parsed.operationType || 'operation'} at ${parsed.path || 'database'})`;
        }
      } catch {
        // Non-JSON error message
      }

      return (
        <div className="flex min-h-screen items-center justify-center bg-[var(--brand-bg)] p-6 text-[var(--brand-text)]">
          <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[var(--brand-surface)] p-6">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-rose-500/10 text-rose-400">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-lg font-semibold">Workspace Interrupted</h2>
                <p className="text-xs text-[var(--brand-text-muted)]">A recoverable error occurred</p>
              </div>
            </div>
            <p className="mt-4 rounded-lg border border-white/5 bg-black/20 p-3 text-xs text-[var(--brand-text-muted)] break-words">
              {displayMsg}
            </p>
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, errorMessage: '' });
                window.location.reload();
              }}
              className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--brand-primary)] px-4 py-2.5 text-sm font-medium text-white hover:opacity-90 transition-opacity"
            >
              <RotateCcw className="h-4 w-4" />
              Reload Application
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
