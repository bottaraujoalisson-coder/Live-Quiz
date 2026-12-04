import { Component, lazy, type ComponentType, type ErrorInfo, type ReactNode } from 'react';

const DEFAULT_RETRIES = 2;
const RETRY_DELAY_MS = 350;

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => {
    globalThis.setTimeout(resolve, ms);
  });
}

/**
 * Wraps React.lazy dynamic imports with automatic retry on transient fetch failures
 * (e.g. momentary network drop or dev server restart).
 */
export function lazyWithRetry<T extends ComponentType<any>>(
  importer: () => Promise<{ default: T }>,
  retries = DEFAULT_RETRIES,
) {
  return lazy(async () => {
    let lastError: unknown;
    for (let attempt = 0; attempt <= retries; attempt += 1) {
      try {
        return await importer();
      } catch (err) {
        lastError = err;
        if (attempt < retries) {
          await wait(RETRY_DELAY_MS * (attempt + 1));
        }
      }
    }
    throw lastError;
  });
}

interface SectionFallbackBoundaryProps {
  children: ReactNode;
  fallback?: ReactNode;
}

interface SectionFallbackBoundaryState {
  hasError: boolean;
}

export class SectionErrorBoundary extends Component<
  SectionFallbackBoundaryProps,
  SectionFallbackBoundaryState
> {
  state: SectionFallbackBoundaryState = { hasError: false };

  static getDerivedStateFromError(): SectionFallbackBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, _info: ErrorInfo) {
    console.warn('[SectionErrorBoundary] Failed to load lazy section:', error);
  }

  private handleRetry = () => {
    this.setState({ hasError: false });
  };

  render() {
    if (this.state.hasError) {
      if (this.props.fallback) {
        return this.props.fallback;
      }
      return (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12 text-center space-y-3">
          <p className="text-sm text-slate-300">
            Não foi possível carregar esta seção no momento.
          </p>
          <button
            type="button"
            onClick={this.handleRetry}
            className="inline-flex items-center justify-center px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold cursor-pointer"
          >
            Tentar novamente
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
