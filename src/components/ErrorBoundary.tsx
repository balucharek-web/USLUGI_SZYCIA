import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { isDynamicImportError } from '../lib/lazyWithRetry';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  fallbackMode?: 'page' | 'section' | 'modal';
  title?: string;
  resetLabel?: string;
  resetKey?: string | number;
  onReset?: () => void;
}

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, State> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    if (isDynamicImportError(error)) {
      return {
        hasError: true,
        errorMessage:
          'Nie udało się pobrać modułu aplikacji (np. po aktualizacji wersji lub chwilowej przerwie w połączeniu). Spróbuj ponownie lub odśwież stronę.',
      };
    }

    let friendly = error.message || 'Wystąpił nieoczekiwany błąd aplikacji.';
    try {
      const parsed = JSON.parse(error.message) as {
        error?: string;
        operationType?: string;
        path?: string;
      };
      if (parsed && parsed.error) {
        if (parsed.error.toLowerCase().includes('permission')) {
          friendly =
            'Brak uprawnień do wykonania tej operacji. Zaloguj się na właściwe konto sklepu lub skontaktuj z administratorem.';
        } else {
          friendly =
            'Wystąpił błąd połączenia z bazą danych. Sprawdź internet i spróbuj ponownie za chwilę.';
        }
      }
    } catch {
      // Plain error string — hide overly technical stack/path details
      if (/stores\/|firestore|firebase|permission-denied/i.test(friendly)) {
        friendly =
          'Wystąpił błąd podczas komunikacji z usługą danych. Odśwież stronę lub spróbuj ponownie.';
      }
    }
    return { hasError: true, errorMessage: friendly };
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps): void {
    if (
      this.state.hasError &&
      this.props.resetKey !== undefined &&
      this.props.resetKey !== prevProps.resetKey
    ) {
      this.setState({ hasError: false, errorMessage: '' });
    }
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    if (import.meta.env.DEV) {
      console.error('App ErrorBoundary:', error, info);
    }
  }

  private handleReset = (): void => {
    const mode = this.props.fallbackMode ?? 'page';
    this.setState({ hasError: false, errorMessage: '' });
    if (this.props.onReset) {
      this.props.onReset();
      return;
    }
    if (mode === 'page') {
      window.location.reload();
    }
  };

  render() {
    if (this.state.hasError) {
      const mode = this.props.fallbackMode ?? 'page';
      const title =
        this.props.title ??
        (mode === 'modal'
          ? 'Nie udało się wyświetlić okna'
          : mode === 'section'
            ? 'Nie udało się załadować tego widoku'
            : 'Coś poszło nie tak');
      const resetLabel =
        this.props.resetLabel ??
        (mode === 'modal'
          ? 'Zamknij okno'
          : mode === 'section'
            ? 'Spróbuj ponownie'
            : 'Odśwież aplikację');

      if (mode === 'modal') {
        return (
          <div
            className="no-print fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4"
            onClick={this.handleReset}
            role="dialog"
            aria-modal="true"
          >
            <div
              className="max-w-md w-full bg-white border border-slate-200 rounded-xl shadow-xl p-6 space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center gap-3 text-rose-600">
                <AlertTriangle className="w-5 h-5 shrink-0" />
                <h2 className="text-base font-semibold text-slate-900">{title}</h2>
              </div>
              <p className="text-sm text-slate-600 leading-relaxed">{this.state.errorMessage}</p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={this.handleReset}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors"
                >
                  <RotateCcw className="w-4 h-4" />
                  {resetLabel}
                </button>
              </div>
            </div>
          </div>
        );
      }

      if (mode === 'section') {
        return (
          <div className="p-6 flex items-center justify-center">
            <div className="max-w-lg w-full bg-white border border-slate-200 rounded-xl shadow-sm p-6 space-y-4">
              <div className="flex items-center gap-3 text-rose-600">
                <AlertTriangle className="w-5 h-5 shrink-0" />
                <h2 className="text-base font-semibold text-slate-900">{title}</h2>
              </div>
              <p className="text-sm text-slate-600 leading-relaxed">{this.state.errorMessage}</p>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={this.handleReset}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors"
                >
                  <RotateCcw className="w-4 h-4" />
                  {resetLabel}
                </button>
                <button
                  type="button"
                  onClick={() => window.location.reload()}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
                >
                  Odśwież stronę
                </button>
              </div>
            </div>
          </div>
        );
      }

      return (
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl shadow-sm p-6 space-y-4">
            <div className="flex items-center gap-3 text-rose-600">
              <AlertTriangle className="w-6 h-6 shrink-0" />
              <h2 className="text-lg font-semibold text-slate-900">{title}</h2>
            </div>
            <p className="text-sm text-slate-600 leading-relaxed">
              {this.state.errorMessage}
            </p>
            <button
              type="button"
              onClick={this.handleReset}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
              {resetLabel}
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
