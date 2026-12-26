import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  Loader2,
  MessageSquareWarning,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { AdminFormNoteRecord, StoreRecord } from '../types/domain';
import {
  deleteStoreAdminNote,
  deleteStorePublicAdminNote,
  listStoreAdminNotes,
  listStorePublicAdminNotes,
} from '../services/firestoreService';
import { formatShortPolishDateTime, getAdminNoteMeta } from '../lib/adminNotesMeta';
import type { TailoringServiceId } from '../data/serviceRegistry';

interface AdminNotesInboxModalProps {
  stores: StoreRecord[];
  activeStoreId: string | null;
  onJumpToStoreNote: (storeId: string, serviceId: TailoringServiceId) => void;
  onNotesCountChange?: (count: number) => void;
  onClose: () => void;
}

interface EnrichedAdminNote extends AdminFormNoteRecord {
  storeNumer: string;
  storeName: string;
}

function getNoteUniqueKey(note: Pick<AdminFormNoteRecord, 'storeId' | 'noteKey' | 'reportId' | 'isPublicReport'>): string {
  return note.isPublicReport && note.reportId
    ? `${note.storeId}:pub:${note.reportId}`
    : `${note.storeId}:${note.noteKey}`;
}

export function AdminNotesInboxModal({
  stores,
  activeStoreId,
  onJumpToStoreNote,
  onNotesCountChange,
  onClose,
}: AdminNotesInboxModalProps) {
  const [notes, setNotes] = useState<EnrichedAdminNote[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [storeFilter, setStoreFilter] = useState<string>('all');
  const [deletingKey, setDeletingKey] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [failedStores, setFailedStores] = useState<string[]>([]);

  const loadAllNotes = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    setFailedStores([]);
    try {
      const failed: string[] = [];
      const results = await Promise.all(
        stores.map(async (store) => {
          try {
            const [staffList, publicList] = await Promise.all([
              listStoreAdminNotes(store.id),
              listStorePublicAdminNotes(store.id).catch(() => [] as AdminFormNoteRecord[]),
            ]);
            return [...staffList, ...publicList].map((n) => ({
              ...n,
              storeNumer: store.numer,
              storeName: store.nazwa,
            }));
          } catch {
            failed.push(`${store.numer} ${store.nazwa}`);
            return [] as EnrichedAdminNote[];
          }
        })
      );
      const flat = results.flat().sort((a, b) => {
        const getMs = (ts: unknown) => {
          if (!ts) return 0;
          if (typeof (ts as { toMillis?: () => number }).toMillis === 'function') {
            return (ts as { toMillis: () => number }).toMillis();
          }
          if (typeof ts === 'object' && ts !== null && 'seconds' in ts) {
            return (ts as { seconds: number }).seconds * 1000;
          }
          return 0;
        };
        return getMs(b.updatedAt) - getMs(a.updatedAt);
      });
      setFailedStores(failed);
      setNotes(flat);
      onNotesCountChange?.(flat.length);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Nie udało się pobrać zgłoszeń ze sklepów.');
    } finally {
      setLoading(false);
    }
  }, [onNotesCountChange, stores]);

  useEffect(() => {
    void loadAllNotes();
  }, [loadAllNotes]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return notes.filter((n) => {
      if (storeFilter !== 'all' && n.storeId !== storeFilter) return false;
      if (!q) return true;
      const meta = getAdminNoteMeta(n.noteKey);
      return (
        n.text.toLowerCase().includes(q) ||
        n.storeName.toLowerCase().includes(q) ||
        n.storeNumer.toLowerCase().includes(q) ||
        meta.label.toLowerCase().includes(q)
      );
    });
  }, [notes, search, storeFilter]);

  const handleResolveNote = async (note: EnrichedAdminNote) => {
    const key = getNoteUniqueKey(note);
    setDeletingKey(key);
    setErrorMsg(null);
    try {
      if (note.isPublicReport && note.reportId) {
        await deleteStorePublicAdminNote(note.storeId, note.reportId);
      } else {
        await deleteStoreAdminNote(note.storeId, note.noteKey);
      }
      setNotes((prev) => {
        const next = prev.filter((x) => getNoteUniqueKey(x) !== key);
        onNotesCountChange?.(next.length);
        return next;
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Nie udało się oznaczyć uwagi jako rozwiązanej.');
    } finally {
      setDeletingKey(null);
    }
  };

  return (
    <div
      className="no-print fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-inbox-title"
    >
      <div
        className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-3xl max-h-[86vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3 bg-amber-50/60 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0">
              <MessageSquareWarning className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 id="admin-inbox-title" className="text-base font-bold text-slate-900 truncate">
                Skrzynka uwag od sklepów
              </h2>
              <p className="text-xs text-slate-600">
                Wszystkie aktywne zgłoszenia z formularzy wszystkich sklepów ({notes.length})
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              disabled={loading}
              onClick={() => void loadAllNotes()}
              className="min-w-[36px] min-h-[36px] flex items-center justify-center text-slate-600 hover:text-slate-900 hover:bg-white rounded-lg border border-slate-200 transition-colors"
              title="Odśwież listę zgłoszeń"
              aria-label="Odśwież listę zgłoszeń"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="min-w-[36px] min-h-[36px] flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-white rounded-lg transition-colors"
              aria-label="Zamknij skrzynkę uwag"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Filters */}
        <div className="px-5 py-3 border-b border-slate-100 flex flex-wrap items-center gap-2.5 bg-white shrink-0">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Szukaj po treści, sklepie lub usłudze..."
              className="w-full pl-9 pr-3 py-1.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-amber-500"
            />
          </div>
          <select
            value={storeFilter}
            onChange={(e) => setStoreFilter(e.target.value)}
            className="px-2.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-amber-500"
          >
            <option value="all">Wszystkie sklepy ({notes.length})</option>
            {stores.map((s) => {
              const cnt = notes.filter((n) => n.storeId === s.id).length;
              return (
                <option key={s.id} value={s.id}>
                  {s.numer} {s.nazwa} ({cnt})
                </option>
              );
            })}
          </select>
        </div>

        {errorMsg && (
          <div className="mx-5 mt-3 px-3 py-2 text-xs bg-rose-50 border border-rose-200 text-rose-800 rounded-lg">
            {errorMsg}
          </div>
        )}
        {failedStores.length > 0 && (
          <div className="mx-5 mt-3 px-3 py-2 text-xs bg-amber-50 border border-amber-300 text-amber-900 rounded-lg">
            Nie udało się wczytać uwag dla sklepów: {failedStores.join(', ')}. Kliknij ikonę odświeżania, aby spróbować ponownie.
          </div>
        )}

        {/* List */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3 bg-slate-50/50">
          {loading ? (
            <div className="py-12 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-amber-600" />
              <span>Sprawdzam uwagi ze wszystkich sklepów...</span>
            </div>
          ) : filtered.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <CheckCircle2 className="w-10 h-10 text-emerald-500 mx-auto" />
              <div className="text-sm font-semibold text-slate-800">
                {notes.length === 0 ? 'Brak otwartych uwag od sklepów' : 'Brak wyników dla wybranego filtra'}
              </div>
              <p className="text-xs text-slate-500">
                {notes.length === 0
                  ? 'Gdy pracownik zostawi notatkę w którymś z formularzy, pojawi się tutaj automatycznie.'
                  : 'Zmień wyszukiwaną frazę lub wybierz inny sklep.'}
              </p>
            </div>
          ) : (
            filtered.map((note) => {
              const meta = getAdminNoteMeta(note.noteKey);
              const uniqueKey = getNoteUniqueKey(note);
              const isDeleting = deletingKey === uniqueKey;
              const isActiveStore = note.storeId === activeStoreId;

              return (
                <div
                  key={uniqueKey}
                  className="bg-white border border-amber-200 rounded-xl p-4 shadow-xs space-y-2.5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 text-xs font-bold rounded-md border ${
                          isActiveStore
                            ? 'bg-emerald-50 text-emerald-900 border-emerald-200'
                            : 'bg-slate-100 text-slate-800 border-slate-200'
                        }`}
                      >
                        <Building2 className="w-3 h-3" />
                        <span>
                          {note.storeNumer} {note.storeName}
                        </span>
                      </span>
                      <span className="px-2 py-0.5 text-xs font-semibold text-amber-950 bg-amber-100 border border-amber-300 rounded-md">
                        {meta.label}
                      </span>
                      {note.isPublicReport && (
                        <span className="px-1.5 py-0.5 text-[10px] font-bold text-slate-700 bg-slate-100 border border-slate-300 rounded-md">
                          Bez logowania
                        </span>
                      )}
                    </div>
                    <span className="text-[11px] font-mono-num text-slate-500 shrink-0">
                      {formatShortPolishDateTime(note.updatedAt)} · {note.isPublicReport ? 'kiosk (tylko zapis)' : note.updatedBy === 'kiosk' ? 'kiosk' : 'zalogowany'}
                    </span>
                  </div>

                  <p className="text-sm text-slate-900 leading-relaxed whitespace-pre-wrap bg-amber-50/50 border border-amber-100 rounded-lg px-3 py-2">
                    {note.text}
                  </p>

                  <div className="flex flex-wrap items-center justify-end gap-2 pt-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        onJumpToStoreNote(note.storeId, meta.serviceTab);
                        onClose();
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
                    >
                      <span>Otwórz formularz</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={isDeleting}
                      onClick={() => void handleResolveNote(note)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-lg transition-colors"
                    >
                      {isDeleting ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Trash2 className="w-3.5 h-3.5" />
                      )}
                      <span>Rozwiązano / Wyczyść</span>
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
