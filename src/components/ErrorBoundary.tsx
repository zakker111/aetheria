import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    const msg = error instanceof Error ? error.message : String(error || 'Unexpected error');
    return { hasError: true, errorMessage: msg };
  }

  override componentDidCatch(error: unknown, info: React.ErrorInfo): void {
    console.error('Aetheria render error:', error, info);
  }

  override render(): React.ReactNode {
    if (this.state.hasError) {
      return (
        <div className="fixed inset-0 flex items-center justify-center bg-slate-950 text-slate-100 p-6">
          <div className="max-w-md w-full rounded-2xl border border-rose-500/40 bg-slate-900/95 p-6 shadow-2xl">
            <h1 className="font-display text-xl font-bold text-rose-300 mb-2">
              Aetheria encountered a display error
            </h1>
            <p className="text-sm text-slate-300 mb-4 leading-relaxed">
              {this.state.errorMessage || 'An unexpected error interrupted rendering.'}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-sm font-semibold cursor-pointer"
            >
              Reload World
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
