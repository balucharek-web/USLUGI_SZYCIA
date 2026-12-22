import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { isDynamicImportError } from '../lib/lazyWithRetry';

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  State
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    if (isDynamicImportError(error)) {
      return {
        hasError: true,
        errorMessage:
          'Nie udało się pobrać modułu aplikacji (np. po aktualizacji wersji lub chwilowej przerwie w połączeniu). Kliknij „Odśwież aplikację”, aby załadować najnowszą wersję.',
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
          friendly = `Brak uprawnień do operacji (${parsed.operationType || 'zapis'}) na zasobie ${parsed.path || ''}. Skontaktuj się z administratorem sklepu.`;
        } else {
          friendly = `Błąd bazy danych (${parsed.operationType || 'operacja'}): ${parsed.error}`;
        }
      }
    } catch {
      // Plain error string
    }
    return { hasError: true, errorMessage: friendly };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('App ErrorBoundary:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl shadow-sm p-6 space-y-4">
            <div className="flex items-center gap-3 text-rose-600">
              <AlertTriangle className="w-6 h-6 shrink-0" />
              <h2 className="text-lg font-semibold text-slate-900">
                Coś poszło nie tak
              </h2>
            </div>
            <p className="text-sm text-slate-600 leading-relaxed">
              {this.state.errorMessage}
            </p>
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, errorMessage: '' });
                window.location.reload();
              }}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
              Odśwież aplikację
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
