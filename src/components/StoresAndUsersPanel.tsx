import React, { useCallback, useEffect, useState } from 'react';
import {
  Building2,
  Check,
  Database,
  Plus,
  Shield,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import type { StoreRecord, UserProfile, UserRole } from '../types/domain';
import {
  createStoreAdmin,
  deleteStoreAdmin,
  listAllUsersAdmin,
  seedInitialDatabaseAdmin,
  updateStoreAdmin,
  updateUserRoleAndStoreAdmin,
} from '../services/firestoreService';

interface StoresAndUsersPanelProps {
  stores: StoreRecord[];
  adminUid: string;
  onRefreshAll: () => Promise<void>;
}

export function StoresAndUsersPanel({
  stores,
  adminUid,
  onRefreshAll,
}: StoresAndUsersPanelProps) {
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(true);
  const [seeding, setSeeding] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  // Add Store form
  const [newNumer, setNewNumer] = useState('');
  const [newNazwa, setNewNazwa] = useState('');
  const [creatingStore, setCreatingStore] = useState(false);
  const [confirmDeleteStoreId, setConfirmDeleteStoreId] = useState<string | null>(null);

  // User edit tracking
  const [savingUserId, setSavingUserId] = useState<string | null>(null);

  const fetchUsers = useCallback(async () => {
    setLoadingUsers(true);
    try {
      const list = await listAllUsersAdmin();
      setUsers(list);
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Nie udało się pobrać listy użytkowników.',
      });
    } finally {
      setLoadingUsers(false);
    }
  }, []);

  useEffect(() => {
    void fetchUsers();
  }, [fetchUsers]);

  const handleSeedInitial = async () => {
    setSeeding(true);
    setFeedback(null);
    try {
      const res = await seedInitialDatabaseAdmin(adminUid);
      await onRefreshAll();
      setFeedback({
        kind: 'success',
        text: `Dane startowe załadowane: ${res.storesCreated} sklepów, ${res.formulasCreated} wzorów globalnych, ${res.productsCreated} produktów katalogowych.`,
      });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Błąd ładowania danych startowych.',
      });
    } finally {
      setSeeding(false);
    }
  };

  const handleCreateStore = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingStore(true);
    setFeedback(null);
    try {
      await createStoreAdmin({
        numer: newNumer.trim(),
        nazwa: newNazwa.trim(),
        adminUid,
      });
      setNewNumer('');
      setNewNazwa('');
      await onRefreshAll();
      setFeedback({ kind: 'success', text: 'Dodano nowy sklep.' });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Nie udało się dodać sklepu.',
      });
    } finally {
      setCreatingStore(false);
    }
  };

  const handleToggleStoreActive = async (store: StoreRecord) => {
    try {
      await updateStoreAdmin(store.id, { active: !store.active });
      await onRefreshAll();
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Nie udało się zmienić statusu sklepu.',
      });
    }
  };

  const handleDeleteStore = async (storeId: string) => {
    try {
      await deleteStoreAdmin(storeId);
      setConfirmDeleteStoreId(null);
      await onRefreshAll();
      setFeedback({ kind: 'success', text: 'Sklep został usunięty.' });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Nie udało się usunąć sklepu.',
      });
    }
  };

  const handleUpdateUser = async (
    target: UserProfile,
    nextRole: UserRole,
    nextStoreId: string | null
  ) => {
    setSavingUserId(target.uid);
    setFeedback(null);
    try {
      await updateUserRoleAndStoreAdmin({
        targetUser: target,
        newRole: nextRole,
        newAssignedStoreId: nextStoreId,
        adminUid,
      });
      await fetchUsers();
      await onRefreshAll();
      setFeedback({
        kind: 'success',
        text: `Zaktualizowano uprawnienia dla ${target.displayName}.`,
      });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Nie udało się zapisać zmian użytkownika.',
      });
    } finally {
      setSavingUserId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">
            Administracja sklepami i dostępami
          </h1>
          <p className="text-sm text-slate-500">
            Zarządzaj sklepami, przypisuj pracowników (Google Auth) i inicjalizuj bazę startową
          </p>
        </div>

        <button
          type="button"
          disabled={seeding}
          onClick={() => void handleSeedInitial()}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
        >
          <Database className="w-4 h-4" />
          <span>{seeding ? 'Ładowanie bazy...' : 'Załaduj dane startowe z bazy (5 sklepów + 36 wzorów)'}</span>
        </button>
      </div>

      {feedback && (
        <div
          className={`px-4 py-3 rounded-lg border text-sm flex items-center justify-between ${
            feedback.kind === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <span>{feedback.text}</span>
          <button type="button" onClick={() => setFeedback(null)} className="p-1">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Stores Management */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Building2 className="w-5 h-5 text-emerald-700" />
            <h2 className="text-sm font-bold text-slate-900">
              Sklepy ({stores.length})
            </h2>
          </div>

          <form onSubmit={(e) => void handleCreateStore(e)} className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              required
              maxLength={10}
              value={newNumer}
              onChange={(e) => setNewNumer(e.target.value)}
              placeholder="Nr (np. 042)"
              className="w-28 px-2.5 py-1.5 text-xs font-mono-num border border-slate-300 rounded-lg"
            />
            <input
              type="text"
              required
              maxLength={120}
              value={newNazwa}
              onChange={(e) => setNewNazwa(e.target.value)}
              placeholder="Nazwa miasta / sklepu"
              className="w-48 px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
            />
            <button
              type="submit"
              disabled={creatingStore}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Dodaj sklep</span>
            </button>
          </form>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                <th className="py-2.5 px-4">Numer</th>
                <th className="py-2.5 px-4">Nazwa sklepu</th>
                <th className="py-2.5 px-4">Członkowie</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-4 text-right">Akcje</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {stores.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-xs text-slate-500">
                    Brak sklepów. Kliknij „Załaduj dane startowe z bazy” lub dodaj pierwszy sklep powyżej.
                  </td>
                </tr>
              ) : (
                stores.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/60">
                    <td className="py-2.5 px-4 font-mono-num font-bold text-slate-900">
                      {s.numer}
                    </td>
                    <td className="py-2.5 px-4 font-medium text-slate-800">{s.nazwa}</td>
                    <td className="py-2.5 px-4 font-mono-num text-xs text-slate-600">
                      {s.memberUids?.length ?? 0} os.
                    </td>
                    <td className="py-2.5 px-4">
                      <button
                        type="button"
                        onClick={() => void handleToggleStoreActive(s)}
                        className={`text-xs font-semibold px-2 py-0.5 rounded ${
                          s.active
                            ? 'bg-emerald-50 text-emerald-800'
                            : 'bg-slate-100 text-slate-500'
                        }`}
                      >
                        {s.active ? 'Aktywny' : 'Nieaktywny'}
                      </button>
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      {confirmDeleteStoreId === s.id ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => void handleDeleteStore(s.id)}
                            className="px-2 py-1 text-xs font-semibold text-white bg-rose-600 rounded"
                          >
                            Usuń
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteStoreId(null)}
                            className="px-2 py-1 text-xs text-slate-600 bg-slate-100 rounded"
                          >
                            Anuluj
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteStoreId(s.id)}
                          className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-rose-50"
                          title="Usuń sklep"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Users & RBAC Management */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Users className="w-5 h-5 text-emerald-700" />
            <h2 className="text-sm font-bold text-slate-900">
              Użytkownicy i przypisanie do sklepów ({users.length})
            </h2>
          </div>
          <span className="text-xs text-slate-500">
            Nowi użytkownicy po zalogowaniu Google pojawiają się tu automatycznie z rolą „viewer”
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                <th className="py-2.5 px-4">Użytkownik</th>
                <th className="py-2.5 px-4">Rola</th>
                <th className="py-2.5 px-4">Przypisany sklep</th>
                <th className="py-2.5 px-4 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loadingUsers ? (
                <tr>
                  <td colSpan={4} className="py-8 text-center text-xs text-slate-500">
                    Ładowanie użytkowników...
                  </td>
                </tr>
              ) : (
                users.map((u) => {
                  const isSelf = u.uid === adminUid;
                  const busy = savingUserId === u.uid;
                  return (
                    <tr key={u.uid} className={`hover:bg-slate-50/60 ${busy ? 'opacity-60' : ''}`}>
                      <td className="py-2.5 px-4">
                        <div className="font-medium text-slate-900 flex items-center gap-1.5">
                          <span>{u.displayName}</span>
                          {u.role === 'admin' && (
                            <Shield className="w-3.5 h-3.5 text-emerald-700" />
                          )}
                        </div>
                        <div className="text-xs text-slate-500">{u.email || u.uid}</div>
                      </td>
                      <td className="py-2.5 px-4">
                        <select
                          disabled={isSelf || busy}
                          value={u.role}
                          onChange={(e) =>
                            void handleUpdateUser(
                              u,
                              e.target.value as UserRole,
                              u.assignedStoreId || null
                            )
                          }
                          className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
                        >
                          <option value="viewer">Viewer (kalkulator + projekty)</option>
                          <option value="store">Store (edycja katalogu i wzorów)</option>
                          <option value="admin">Admin (pełne uprawnienia)</option>
                        </select>
                      </td>
                      <td className="py-2.5 px-4">
                        <select
                          disabled={busy}
                          value={u.assignedStoreId || ''}
                          onChange={(e) =>
                            void handleUpdateUser(
                              u,
                              u.role,
                              e.target.value || null
                            )
                          }
                          className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                        >
                          <option value="">— Brak przypisanego sklepu —</option>
                          {stores.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.numer} {s.nazwa}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-2.5 px-4 text-right text-xs text-slate-500">
                        {busy ? (
                          'Zapisywanie...'
                        ) : (
                          <span className="inline-flex items-center gap-1 text-emerald-700">
                            <Check className="w-3.5 h-3.5" />
                            Aktywny
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
