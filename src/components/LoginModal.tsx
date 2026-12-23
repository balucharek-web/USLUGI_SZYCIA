import React, { useEffect, useRef, useState } from 'react';
import { Building2, Eye, EyeOff, KeyRound, LogIn, ShieldCheck, X } from 'lucide-react';
import type { StoreRecord } from '../types/domain';
import { useModalFocusTrap } from '../hooks/useModalFocusTrap';

interface LoginModalProps {
  stores: StoreRecord[];
  defaultStoreNumer?: string;
  authError: string | null;
  onClearError: () => void;
  onStoreLogin: (storeNumer: string, password: string) => Promise<boolean>;
  onGoogleAdminLogin: () => Promise<boolean>;
  onClose: () => void;
}

type LoginTab = 'store' | 'admin';

export function LoginModal({
  stores,
  defaultStoreNumer,
  authError,
  onClearError,
  onStoreLogin,
  onGoogleAdminLogin,
  onClose,
}: LoginModalProps) {
  const [tab, setTab] = useState<LoginTab>('store');
  const [storeNumer, setStoreNumer] = useState(defaultStoreNumer || stores[0]?.numer || '');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  useModalFocusTrap(dialogRef, true);

  useEffect(() => {
    if (!storeNumer && (defaultStoreNumer || stores[0]?.numer)) {
      setStoreNumer(defaultStoreNumer || stores[0]?.numer || '');
    }
  }, [defaultStoreNumer, stores, storeNumer]);

  const handleStoreSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!storeNumer.trim() || !password) return;
    setSubmitting(true);
    try {
      const ok = await onStoreLogin(storeNumer.trim(), password);
      if (ok) {
        onClose();
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleAdminGoogle = async () => {
    setSubmitting(true);
    try {
      const ok = await onGoogleAdminLogin();
      if (ok) {
        onClose();
      }
    } finally {
      setSubmitting(false);
    }
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        onClearError();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClearError, onClose, submitting]);

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={() => {
        if (!submitting) {
          onClearError();
          onClose();
        }
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="login-modal-title"
    >
      <div
        ref={dialogRef}
        className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-md overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <img src="./ico-192.png" alt="Szycie+" className="w-8 h-8 rounded-lg border border-slate-200" />
            <div>
              <h2 id="login-modal-title" className="text-base font-bold text-slate-900">
                Logowanie do panelu
              </h2>
              <p className="text-xs text-slate-500">Edycja katalogu, cennika i wzorów sklepu</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              onClearError();
              onClose();
            }}
            className="min-w-[40px] min-h-[40px] flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors"
            aria-label="Zamknij"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="px-6 pt-4">
          <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-xl">
            <button
              type="button"
              onClick={() => {
                setTab('store');
                onClearError();
              }}
              className={`inline-flex items-center justify-center gap-1.5 py-2 text-xs font-semibold rounded-lg transition-colors ${
                tab === 'store'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Building2 className="w-3.5 h-3.5" />
              <span>Panel Sklepu</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('admin');
                onClearError();
              }}
              className={`inline-flex items-center justify-center gap-1.5 py-2 text-xs font-semibold rounded-lg transition-colors ${
                tab === 'admin'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Administrator</span>
            </button>
          </div>
        </div>

        <div className="p-6 space-y-4">
          {authError && (
            <div role="alert" className="px-3.5 py-2.5 text-xs bg-rose-50 border border-rose-200 text-rose-800 rounded-lg leading-relaxed">
              {authError}
            </div>
          )}

          {tab === 'store' ? (
            <form onSubmit={(e) => void handleStoreSubmit(e)} className="space-y-4">
              <div>
                <label
                  htmlFor="login-store-numer"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Sklep (numer sklepu)
                </label>
                {stores.length > 0 ? (
                  <select
                    id="login-store-numer"
                    required
                    value={storeNumer}
                    onChange={(e) => setStoreNumer(e.target.value)}
                    className="w-full px-3 py-2.5 text-sm font-medium bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                  >
                    {stores.map((s) => (
                      <option key={s.id} value={s.numer}>
                        {s.numer} — {s.nazwa}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    id="login-store-numer"
                    type="text"
                    required
                    value={storeNumer}
                    onChange={(e) => setStoreNumer(e.target.value)}
                    placeholder="np. 038"
                    className="w-full px-3 py-2.5 text-sm font-mono-num border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                  />
                )}
              </div>

              <div>
                <label
                  htmlFor="login-store-password"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Hasło sklepu
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="login-store-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Wpisz hasło sklepu"
                    autoComplete="current-password"
                    className="w-full pl-9 pr-11 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-1 top-1/2 -translate-y-1/2 w-9 h-9 flex items-center justify-center text-slate-400 hover:text-slate-600"
                    aria-label={showPassword ? 'Ukryj hasło' : 'Pokaż hasło'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting || !storeNumer.trim() || !password}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-xl transition-colors"
              >
                <LogIn className="w-4 h-4" />
                <span>{submitting ? 'Logowanie...' : 'Zaloguj do panelu sklepu'}</span>
              </button>

              <p className="text-[11px] text-slate-500 leading-relaxed">
                Po zalogowaniu otworzy się panel edycji wyłącznie Twojego sklepu (produkty, cennik usług, wzory i zapisane zlecenia).
              </p>
            </form>
          ) : (
            <div className="space-y-4">
              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-600 leading-relaxed">
                Logowanie kontem Google jest przeznaczone <strong>wyłącznie dla administratora</strong> i daje dostęp do zarządzania wszystkimi sklepami, wzorami globalnymi, importem SQL oraz hasłami sklepów.
              </div>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleAdminGoogle()}
                className="w-full inline-flex items-center justify-center gap-2.5 px-4 py-3 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-xl transition-colors"
              >
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                <span>{submitting ? 'Weryfikacja konta Google...' : 'Zaloguj przez Google (Admin)'}</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
