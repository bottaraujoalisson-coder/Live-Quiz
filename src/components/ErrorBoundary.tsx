import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
  onBackToGames?: () => void;
  moduleName?: string;
  resetKey?: string | number;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps) {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false });
    }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(
      `[ErrorBoundary${this.props.moduleName ? `:${this.props.moduleName}` : ''}] Recoverable UI error:`,
      error,
      info.componentStack,
    );
  }

  private handleRecover = () => {
    this.setState({ hasError: false });
  };

  private handleBackToGames = () => {
    this.setState({ hasError: false }, () => {
      this.props.onBackToGames?.();
    });
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-[380px] h-full w-full bg-slate-950 text-slate-100 flex items-center justify-center p-6 rounded-2xl">
          <div className="max-w-sm w-full rounded-2xl border border-slate-800 bg-slate-900 p-6 text-center space-y-4 shadow-xl">
            <h1 className="text-base font-bold">
              {this.props.moduleName
                ? `Falha ao exibir ${this.props.moduleName}`
                : 'Recuperando tela ao vivo'}
            </h1>
            <p className="text-xs text-slate-400 leading-relaxed">
              Ocorreu uma instabilidade gráfica ou de renderização 3D neste módulo. Os dados da live continuam preservados.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2">
              {this.props.onBackToGames && (
                <button
                  type="button"
                  onClick={this.handleBackToGames}
                  className="px-4 py-2 rounded-lg bg-amber-400 text-xs font-extrabold text-slate-950 hover:bg-amber-300 cursor-pointer"
                >
                  Voltar aos Jogos
                </button>
              )}
              <button
                type="button"
                onClick={this.handleRecover}
                className="px-4 py-2 rounded-lg bg-rose-600 text-xs font-semibold text-white hover:bg-rose-700 cursor-pointer"
              >
                Restaurar agora
              </button>
              {!this.props.onBackToGames && (
                <button
                  type="button"
                  onClick={() => window.location.reload()}
                  className="px-4 py-2 rounded-lg border border-slate-700 text-xs font-semibold text-slate-200 hover:bg-slate-800 cursor-pointer"
                >
                  Recarregar página
                </button>
              )}
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
