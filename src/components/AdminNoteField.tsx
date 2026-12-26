import { useCallback, useEffect, useRef, useState, type FocusEvent } from 'react';
import { Check, Loader2, MessageSquareWarning, RefreshCw, Save, Trash2 } from 'lucide-react';
import {
  deleteStoreAdminNote,
  getStoreAdminNote,
  saveStoreAdminNote,
} from '../services/firestoreService';
import {
  BLUEPRINT_LIMITS,
  type AdminFormNoteKey,
  type AdminFormNoteRecord,
} from '../types/domain';
import { detectPossiblePii, formatPiiWarning } from '../lib/piiGuard';

interface AdminNoteFieldProps {
  id: string;
  storeId: string;
  noteKey: AdminFormNoteKey;
  scopeLabel?: string;
  uid: string | null;
  canClear: boolean;
  defaultCollapsedWhenEmpty?: boolean;
  className?: string;
  textareaClassName?: string;
}

function formatNoteTimestamp(ts: unknown): string | null {
  if (!ts) return null;
  try {
    const date =
      typeof (ts as { toDate?: () => Date }).toDate === 'function'
        ? (ts as { toDate: () => Date }).toDate()
        : ts instanceof Date
          ? ts
          : null;
    if (!date || Number.isNaN(date.getTime())) return null;
    const dd = String(date.getDate()).padStart(2, '0');
    const mm = String(date.getMonth() + 1).padStart(2, '0');
    const hh = String(date.getHours()).padStart(2, '0');
    const min = String(date.getMinutes()).padStart(2, '0');
    return `${dd}.${mm} ${hh}:${min}`;
  } catch {
    return null;
  }
}

function isPermissionDeniedError(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : String(err);
  return raw.toLowerCase().includes('insufficient permissions') || raw.includes('permission-denied');
}

export function AdminNoteField({
  id,
  storeId,
  noteKey,
  scopeLabel,
  uid,
  canClear,
  defaultCollapsedWhenEmpty = false,
  className = '',
  textareaClassName = 'h-[58px]',
}: AdminNoteFieldProps) {
  const [savedNote, setSavedNote] = useState<AdminFormNoteRecord | null>(null);
  const [draft, setDraft] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [expanded, setExpanded] = useState(!defaultCollapsedWhenEmpty);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [feedback, setFeedback] = useState<'saved' | 'cleared' | 'error' | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const isDirtyRef = useRef(false);
  const feedbackTimerRef = useRef<number | null>(null);
  const actionBtnContainerRef = useRef<HTMLDivElement | null>(null);
  const saveLockRef = useRef(false);
  const activeKeyRef = useRef(`${storeId}:${noteKey}`);

  useEffect(() => {
    activeKeyRef.current = `${storeId}:${noteKey}`;
  }, [storeId, noteKey]);

  const scheduleClearFeedback = () => {
    if (feedbackTimerRef.current) window.clearTimeout(feedbackTimerRef.current);
    feedbackTimerRef.current = window.setTimeout(() => {
      setFeedback(null);
      setErrorMsg(null);
    }, 2800);
  };

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current) window.clearTimeout(feedbackTimerRef.current);
    };
  }, []);

  const loadNote = useCallback(
    async (isManualRefresh = false) => {
      if (!uid) return;
      const requestKey = `${storeId}:${noteKey}`;
      if (isManualRefresh) {
        setRefreshing(true);
        setErrorMsg(null);
      }
      try {
        const note = await getStoreAdminNote(storeId, noteKey);
        if (activeKeyRef.current !== requestKey) return;
        setSavedNote(note);
        setLoaded(true);
        if (note?.text?.trim()) {
          setExpanded(true);
        } else if (defaultCollapsedWhenEmpty && !isDirtyRef.current) {
          setExpanded(false);
        }
        if (!isDirtyRef.current) {
          setDraft(note?.text ?? '');
        }
      } catch (err) {
        if (activeKeyRef.current !== requestKey) return;
        setLoaded(true);
        setErrorMsg(
          isPermissionDeniedError(err)
            ? 'Brak uprawnień do odczytu uwag. Sprawdź, czy jesteś zalogowany na konto tego sklepu.'
            : 'Nie udało się pobrać uwag dla admina.'
        );
      } finally {
        if (isManualRefresh && activeKeyRef.current === requestKey) {
          setRefreshing(false);
        }
      }
    },
    [defaultCollapsedWhenEmpty, storeId, noteKey, uid]
  );

  // Immediately clear stale note when switching store/style, then load fresh note
  useEffect(() => {
    let cancelled = false;
    activeKeyRef.current = `${storeId}:${noteKey}`;
    setSavedNote(null);
    setDraft('');
    setLoaded(false);
    setExpanded(!defaultCollapsedWhenEmpty);
    setFeedback(null);
    setErrorMsg(null);
    isDirtyRef.current = false;

    if (!uid) return;

    const timer = window.setTimeout(() => {
      if (!cancelled) {
        void loadNote(false);
      }
    }, 0);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [defaultCollapsedWhenEmpty, loadNote, storeId, noteKey, uid]);

  const savedText = savedNote?.text ?? '';
  const trimmedDraft = draft.trim();
  const hasSavedNote = savedText.trim().length > 0;
  const isDirty = trimmedDraft !== savedText.trim();
  const formattedTime = formatNoteTimestamp(savedNote?.updatedAt);
  const draftPiiWarning = formatPiiWarning(detectPossiblePii(draft));

  const handleSave = async () => {
    const targetKey = `${storeId}:${noteKey}`;
    if (saveLockRef.current || saving || clearing) return;
    if (!trimmedDraft) {
      if (hasSavedNote && canClear) {
        await handleClear();
      }
      return;
    }
    if (!uid || !isDirty) return;

    saveLockRef.current = true;
    setSaving(true);
    setErrorMsg(null);
    try {
      const updatedRecord = await saveStoreAdminNote({
        storeId,
        noteKey,
        text: trimmedDraft,
        updatedBy: uid,
      });
      if (activeKeyRef.current === targetKey) {
        setSavedNote(updatedRecord);
        setDraft(updatedRecord.text);
        isDirtyRef.current = false;
        setFeedback('saved');
        scheduleClearFeedback();
      }
    } catch (err) {
      if (activeKeyRef.current === targetKey) {
        setFeedback('error');
        setErrorMsg(
          isPermissionDeniedError(err)
            ? 'Brak uprawnień do zapisu uwag. Zaloguj się ponownie lub skontaktuj z administratorem.'
            : 'Nie udało się zapisać uwagi.'
        );
      }
    } finally {
      setSaving(false);
      saveLockRef.current = false;
    }
  };

  const handleClear = async () => {
    const targetKey = `${storeId}:${noteKey}`;
    if (!canClear || saving || clearing) return;
    if (!hasSavedNote) {
      setDraft('');
      isDirtyRef.current = false;
      return;
    }

    setClearing(true);
    setErrorMsg(null);
    try {
      await deleteStoreAdminNote(storeId, noteKey);
      if (activeKeyRef.current === targetKey) {
        setSavedNote(null);
        setDraft('');
        isDirtyRef.current = false;
        setFeedback('cleared');
        scheduleClearFeedback();
      }
    } catch {
      if (activeKeyRef.current === targetKey) {
        setFeedback('error');
        setErrorMsg('Nie udało się wyczyścić uwagi.');
      }
    } finally {
      setClearing(false);
    }
  };

  const handleBlur = (e: FocusEvent<HTMLTextAreaElement>) => {
    const related = e.relatedTarget as Node | null;
    if (related && actionBtnContainerRef.current?.contains(related)) return;
    if (isDirty && trimmedDraft.length > 0) {
      void handleSave();
    }
  };

  if (!uid) {
    return null;
  }

  if (defaultCollapsedWhenEmpty && !expanded && !hasSavedNote && !draft.trim() && !errorMsg) {
    return (
      <div className="flex items-center justify-between gap-2 pt-0.5">
        <button
          type="button"
          onClick={() => setExpanded(true)}
          className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-amber-800 hover:text-amber-950 bg-amber-50 hover:bg-amber-100 border border-amber-200/90 rounded-lg px-2.5 py-1 transition-colors"
        >
          <MessageSquareWarning className="w-3.5 h-3.5 text-amber-600 shrink-0" />
          <span>Zgłoś uwagę dla admina{scopeLabel ? ` · ${scopeLabel}` : ''}</span>
        </button>
      </div>
    );
  }

  return (
    <div
      className={`rounded-xl border-2 px-2.5 py-2 flex flex-col gap-1.5 transition-colors ${
        hasSavedNote
          ? 'border-amber-500 bg-amber-100/90 shadow-sm'
          : 'border-amber-400 bg-amber-50/85 shadow-xs'
      } ${className}`}
    >
      <div className="flex items-center justify-between gap-2 shrink-0 flex-wrap">
        <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
          <MessageSquareWarning className="w-4 h-4 text-amber-700 shrink-0" />
          <label
            htmlFor={id}
            className="text-xs font-extrabold text-amber-950 tracking-tight truncate"
          >
            Uwagi dla admina
          </label>
          {scopeLabel && (
            <span className="text-[10px] font-semibold text-amber-900/90 truncate">
              · {scopeLabel}
            </span>
          )}
          {hasSavedNote && !isDirty && (
            <span className="text-[10px] font-bold text-amber-900 bg-amber-200/90 border border-amber-400/80 px-1.5 py-0.5 rounded shrink-0">
              {formattedTime ? `Zapisano ${formattedTime}` : 'Zapisano na stałe'}
            </span>
          )}
        </div>

        <div ref={actionBtnContainerRef} className="flex items-center gap-1.5 shrink-0">
          {feedback === 'saved' && !isDirty && (
            <span role="status" aria-live="polite" className="inline-flex items-center gap-0.5 text-[11px] font-bold text-emerald-800">
              <Check className="w-3 h-3" />
              OK
            </span>
          )}
          {feedback === 'cleared' && (
            <span className="text-[11px] font-semibold text-amber-900">Wyczyszczono</span>
          )}
          {draft.length > 750 && (
            <span className="text-[10px] font-mono-num text-amber-900/80">
              {draft.length}/{BLUEPRINT_LIMITS.ADMIN_NOTE_MAX}
            </span>
          )}
          <button
            type="button"
            onClick={() => void loadNote(true)}
            disabled={refreshing || saving || clearing}
            title="Odśwież zapisaną uwagę z bazy"
            aria-label="Odśwież zapisaną uwagę z bazy"
            className="inline-flex items-center justify-center p-1 text-amber-800 hover:text-amber-950 hover:bg-amber-200/70 disabled:opacity-50 rounded-md transition-colors"
          >
            <RefreshCw className={`w-3 h-3 ${refreshing ? 'animate-spin' : ''}`} />
          </button>
          {isDirty && trimmedDraft.length > 0 && (
            <button
              type="button"
              onClick={() => void handleSave()}
              disabled={saving || clearing}
              className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-bold text-white bg-amber-600 hover:bg-amber-700 disabled:opacity-60 rounded-md shadow-xs transition-colors"
            >
              {saving ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                <Save className="w-3 h-3" />
              )}
              <span>Zapisz</span>
            </button>
          )}
          {canClear && hasSavedNote && (
            <button
              type="button"
              onClick={() => void handleClear()}
              disabled={saving || clearing}
              title="Usuń zapisaną uwagę po rozwiązaniu problemu"
              className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[11px] font-semibold text-amber-950 bg-white/80 hover:bg-amber-200 border border-amber-400 disabled:opacity-50 rounded-md transition-colors"
            >
              {clearing ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                <Trash2 className="w-3 h-3" />
              )}
              <span>Wyczyść</span>
            </button>
          )}
        </div>
      </div>

      <textarea
        id={id}
        rows={2}
        maxLength={BLUEPRINT_LIMITS.ADMIN_NOTE_MAX}
        value={draft}
        onChange={(e) => {
          isDirtyRef.current = true;
          setDraft(e.target.value.slice(0, BLUEPRINT_LIMITS.ADMIN_NOTE_MAX));
          if (feedback === 'saved' || feedback === 'cleared') setFeedback(null);
        }}
        onBlur={handleBlur}
        placeholder={
          loaded
            ? 'Coś nie działa w tej opcji? Wpisz wiadomość — zapisze się na stałe dla admina.'
            : 'Ładowanie uwag dla tej opcji...'
        }
        className={`w-full px-2.5 py-1.5 text-xs sm:text-sm font-medium text-slate-900 placeholder:text-amber-800/60 placeholder:font-normal border border-amber-400 rounded-lg bg-white/95 resize-none overflow-y-auto focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-600 ${textareaClassName}`}
      />

      {draftPiiWarning && (
        <p role="alert" className="text-[11px] font-semibold text-amber-900 bg-amber-100 border border-amber-300 rounded px-2 py-1 leading-tight">
          {draftPiiWarning}
        </p>
      )}
      {errorMsg && (
        <p role="alert" className="text-[11px] font-semibold text-rose-700 leading-tight">{errorMsg}</p>
      )}
      {!canClear && hasSavedNote && (
        <p className="text-[11px] font-medium text-amber-900 leading-tight">
          Wiadomość jest zapisana na stałe w tej opcji dla admina (tylko admin może ją wyczyścić).
        </p>
      )}
    </div>
  );
}
