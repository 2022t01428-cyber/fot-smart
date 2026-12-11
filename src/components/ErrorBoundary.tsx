import React from 'react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'An unexpected error occurred.',
    };
  }

  render() {
    if (this.state.hasError) {
      let displayMsg = this.state.message;
      try {
        const parsed = JSON.parse(this.state.message);
        if (parsed && parsed.error) {
          displayMsg = `${parsed.error} (${parsed.operationType} on ${parsed.path || 'database'})`;
        }
      } catch {
        // non-JSON message
      }
      return (
        <div className="min-h-screen flex items-center justify-center p-6 bg-[#FFFDF7] dark:bg-[#0B1117] text-[#17212B] dark:text-[#F1F5F9]">
          <div className="max-w-md w-full border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131B24] rounded-2xl p-6 space-y-4">
            <h1 className="text-xl font-bold">Something went wrong</h1>
            <p className="text-sm text-slate-600 dark:text-slate-300 break-words">{displayMsg}</p>
            <button
              onClick={() => window.location.reload()}
              className="px-4 py-2.5 rounded-xl bg-[#166534] text-white text-sm font-medium hover:bg-green-800 transition-colors"
            >
              Reload Page
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
