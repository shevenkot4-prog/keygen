import React, { ErrorInfo, ReactNode } from 'react';

interface ErrorBoundaryProps {
  children?: ReactNode;
  viewName?: string;
  onReset?: () => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

/**
 * ErrorBoundary component to catch rendering errors in children modules.
 */
class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  // Initialize state using class field for better TypeScript inference
  public state: ErrorBoundaryState = {
    hasError: false,
    error: null
  };

  constructor(props: ErrorBoundaryProps) {
    super(props);
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    // Update state so the next render will show the fallback UI.
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    // Log the error caught by the boundary
    console.error("Critical error captured by boundary:", error, errorInfo);
  }

  handleReset = () => {
    // Reset state and call optional onReset callback
    this.setState({ hasError: false, error: null });
    if (this.props.onReset) {
        this.props.onReset();
    }
  }

  render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="h-full flex flex-col items-center justify-center p-6 text-center bg-gray-50 dark:bg-slate-900">
          <div className="w-24 h-24 bg-red-100 dark:bg-red-900/30 rounded-full flex items-center justify-center mb-6">
            <span className="material-icons text-5xl text-red-500">error_outline</span>
          </div>
          <h2 className="text-2xl font-black text-slate-800 dark:text-white mb-2">Algo salió mal</h2>
          <p className="text-sm text-gray-500 dark:text-gray-400 mb-6 max-w-xs mx-auto">
            El módulo <b>{this.props.viewName || 'actual'}</b> ha presentado un error inesperado.
          </p>
          <div className="bg-red-50 dark:bg-slate-800 p-4 rounded-xl border border-red-100 dark:border-slate-700 mb-6 w-full max-md overflow-hidden text-left">
            <p className="text-[10px] font-mono text-red-600 dark:text-red-400 break-words">
              {this.state.error?.message || 'Error de inicialización de componente'}
            </p>
          </div>
          <button
            onClick={this.handleReset}
            className="bg-indigo-600 hover:bg-indigo-700 text-white px-8 py-3 rounded-xl font-bold uppercase text-xs shadow-lg transition-all active:scale-95 flex items-center gap-2"
          >
            <span className="material-icons text-sm">refresh</span>
            Reintentar
          </button>
        </div>
      );
    }

    return this.props.children || null;
  }
}

export default ErrorBoundary;