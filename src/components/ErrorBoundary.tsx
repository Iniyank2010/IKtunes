import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Something went wrong while loading IKtunes.',
    };
  }

  componentDidCatch(error: Error) {
    console.error('App error boundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex h-full w-full flex-col items-center justify-center bg-[#040812] p-6 text-center text-white">
          <h1 className="font-display text-2xl font-bold text-white">
            IKtunes ran into a problem
          </h1>
          <p className="mt-2 max-w-md text-sm text-white/60">
            {this.state.message.startsWith('{')
              ? 'We hit a cloud sync permission error. Please sign out and sign back in, or reload the page.'
              : this.state.message}
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-6 rounded-full bg-violet-600 px-6 py-2.5 text-sm font-semibold text-white hover:bg-violet-500 transition-colors"
          >
            Reload IKtunes
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}
