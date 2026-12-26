import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  Building2,
  Check,
  Copy,
  Database,
  Eye,
  EyeOff,
  FileUp,
  KeyRound,
  Loader2,
  MessageSquareWarning,
  Plus,
  Shield,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import type { CalculationFormula, StoreRecord, UserProfile, UserRole } from '../types/domain';
import {
  copyStoreDataAdmin,
  createStoreAdmin,
  deleteStoreAdmin,
  importParsedSqlDataAdmin,
  linkStoreLoginAccountAdmin,
  listAllUsersAdmin,
  listStoreAdminNotes,
  listStorePublicAdminNotes,
  listStoreFormulas,
  listStoreProducts,
  listStoreProjects,
  seedInitialDatabaseAdmin,
  updateStoreAdmin,
  updateUserRoleAndStoreAdmin,
  type SqlImportProgress,
} from '../services/firestoreService';
import { formatPln } from '../lib/quoteEngine';
import { getProjectServiceBucket } from '../lib/orderWorkflow';
import { evaluateStoreReadiness, type StoreReadinessReport } from '../lib/storeReadiness';
import {
  buildStoreLoginEmail,
  FIREBASE_PROJECT_ID,
  provisionStoreFirebaseAccount,
} from '../lib/firebase';
import { parseSewingSqlDump, type SqlMigrationData } from '../lib/sqlDumpParser';

interface StoresAndUsersPanelProps {
  stores: StoreRecord[];
  globalFormulas?: CalculationFormula[];
  adminUid: string;
  onRefreshAll: () => Promise<void>;
  onOpenAdminInbox?: () => void;
}

interface StoreKpiRow {
  store: StoreRecord;
  ordersCount: number;
  activeOrdersCount: number;
  totalValue: number;
  openNotesCount: number;
  readiness: StoreReadinessReport;
}

interface AdminKpiSnapshot {
  generatedAt: string;
  totalOrders: number;
  totalValue: number;
  totalOpenNotes: number;
  serviceCounts: Record<'szycie' | 'skracanie' | 'poszewka' | 'niestandardowa' | 'koszyk', number>;
  rows: StoreKpiRow[];
}

export function StoresAndUsersPanel({
  stores,
  globalFormulas = [],
  adminUid,
  onRefreshAll,
  onOpenAdminInbox,
}: StoresAndUsersPanelProps) {
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(true);
  const [seeding, setSeeding] = useState(false);
  const [kpiLoading, setKpiLoading] = useState(false);
  const [kpiSnapshot, setKpiSnapshot] = useState<AdminKpiSnapshot | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  // Add Store form
  const [newNumer, setNewNumer] = useState('');
  const [newNazwa, setNewNazwa] = useState('');
  const [creatingStore, setCreatingStore] = useState(false);
  const [confirmDeleteStoreId, setConfirmDeleteStoreId] = useState<string | null>(null);

  // User edit tracking
  const [savingUserId, setSavingUserId] = useState<string | null>(null);

  // Store login provisioning modal state
  const [loginSetupStore, setLoginSetupStore] = useState<StoreRecord | null>(null);
  const [storePassword, setStorePassword] = useState('');
  const [showStorePassword, setShowStorePassword] = useState(false);
  const [provisioningLogin, setProvisioningLogin] = useState(false);

  // SQL Dump Migration state
  const sqlFileRef = useRef<HTMLInputElement | null>(null);
  const [sqlData, setSqlData] = useState<SqlMigrationData | null>(null);
  const [selectedSqlStoreIds, setSelectedSqlStoreIds] = useState<string[]>([]);
  const [sqlImportGlobals, setSqlImportGlobals] = useState(true);
  const [sqlImportStoreFormulas, setSqlImportStoreFormulas] = useState(true);
  const [sqlImportProducts, setSqlImportProducts] = useState(true);
  const [sqlOverwrite, setSqlOverwrite] = useState(false);
  const [sqlImporting, setSqlImporting] = useState(false);
  const [sqlProgress, setSqlProgress] = useState<SqlImportProgress | null>(null);

  // Cross-store copy state
  const [copySourceId, setCopySourceId] = useState('');
  const [copyTargetId, setCopyTargetId] = useState('');
  const [copyProducts, setCopyProducts] = useState(true);
  const [copyServicePrices, setCopyServicePrices] = useState(true);
  const [copyFormulas, setCopyFormulas] = useState(true);
  const [copyOverwrite, setCopyOverwrite] = useState(false);
  const [copyingStore, setCopyingStore] = useState(false);
  const [copyProgress, setCopyProgress] = useState<SqlImportProgress | null>(null);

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
        text: `Dane startowe załadowane: ${res.storesCreated} sklepów, ${res.formulasCreated} wzorów, ${res.productsCreated} pozycji cennika/katalogu.`,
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

  const handleSqlFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    setFeedback(null);
    if (file.size > 25 * 1024 * 1024) {
      setSqlData(null);
      setFeedback({
        kind: 'error',
        text: 'Plik SQL jest zbyt duży (maksymalnie 25 MB).',
      });
      return;
    }
    try {
      const text = await file.text();
      const parsed = parseSewingSqlDump(text);
      setSqlData(parsed);
      setSelectedSqlStoreIds(parsed.stores.filter((s) => !s.isTestStore).map((s) => s.storeId));
      setSqlProgress(null);
    } catch (err) {
      setSqlData(null);
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Nie udało się odczytać pliku SQL.',
      });
    }
  };

  const toggleSqlStore = (storeId: string) => {
    setSelectedSqlStoreIds((prev) =>
      prev.includes(storeId) ? prev.filter((id) => id !== storeId) : [...prev, storeId]
    );
  };

  const handleRunSqlImport = async () => {
    if (!sqlData || selectedSqlStoreIds.length === 0) return;
    setSqlImporting(true);
    setFeedback(null);
    try {
      const summary = await importParsedSqlDataAdmin({
        data: sqlData,
        selectedStoreIds: selectedSqlStoreIds,
        importGlobalFormulas: sqlImportGlobals,
        importStoreFormulas: sqlImportStoreFormulas,
        importProducts: sqlImportProducts,
        overwriteExisting: sqlOverwrite,
        adminUid,
        onProgress: setSqlProgress,
      });
      await onRefreshAll();
      setFeedback({
        kind: 'success',
        text: `Migracja SQL zakończona: sklepy=${summary.storesProcessed}, produkty/cenniki=${summary.productsWritten}, wzory globalne=${summary.globalFormulasWritten}, wzory sklepowe=${summary.storeFormulasWritten} (pominięto istniejące: ${summary.skippedExisting}).`,
      });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Błąd podczas migracji SQL do Firestore.',
      });
    } finally {
      setSqlImporting(false);
    }
  };

  const handleCopyStoreData = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!copySourceId || !copyTargetId || copySourceId === copyTargetId) return;
    setCopyingStore(true);
    setFeedback(null);
    try {
      const res = await copyStoreDataAdmin({
        sourceStoreId: copySourceId,
        targetStoreId: copyTargetId,
        copyProducts,
        copyServicePrices,
        copyFormulas,
        overwriteExisting: copyOverwrite,
        adminUid,
        onProgress: setCopyProgress,
      });
      await onRefreshAll();
      setFeedback({
        kind: 'success',
        text: `Skopiowano ${res.productsCopied} produktów/usług i ${res.formulasCopied} wzorów (pominięto: ${res.skipped}).`,
      });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Błąd kopiowania danych między sklepami.',
      });
    } finally {
      setCopyingStore(false);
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

  const handleProvisionStoreLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!loginSetupStore || !storePassword) return;
    setProvisioningLogin(true);
    setFeedback(null);
    try {
      const { uid, email } = await provisionStoreFirebaseAccount(
        loginSetupStore.numer,
        storePassword
      );
      await linkStoreLoginAccountAdmin({
        store: loginSetupStore,
        storeAuthUid: uid,
        storeEmail: email,
        adminUid,
      });
      await Promise.all([fetchUsers(), onRefreshAll()]);
      setFeedback({
        kind: 'success',
        text: `Utworzono konto logowania dla sklepu ${loginSetupStore.numer} ${loginSetupStore.nazwa}. Sklep może się teraz logować numerem ${loginSetupStore.numer} i ustawionym hasłem.`,
      });
      setLoginSetupStore(null);
      setStorePassword('');
    } catch (err) {
      setFeedback({
        kind: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Nie udało się utworzyć konta logowania sklepu.',
      });
    } finally {
      setProvisioningLogin(false);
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

  const handleLoadKpi = async () => {
    setKpiLoading(true);
    setFeedback(null);
    try {
      const serviceCounts: AdminKpiSnapshot['serviceCounts'] = {
        szycie: 0,
        skracanie: 0,
        poszewka: 0,
        niestandardowa: 0,
        koszyk: 0,
      };
      let totalOrders = 0;
      let totalValue = 0;
      let totalOpenNotes = 0;

      const rows: StoreKpiRow[] = await Promise.all(
        stores.map(async (store) => {
          const [projects, products, storeFormulas, notes, publicNotes] = await Promise.all([
            listStoreProjects(store.id).catch(() => []),
            listStoreProducts(store.id).catch(() => []),
            listStoreFormulas(store.id).catch(() => []),
            listStoreAdminNotes(store.id).catch(() => []),
            listStorePublicAdminNotes(store.id).catch(() => []),
          ]);
          const combinedNotesCount = notes.length + publicNotes.length;
          let storeTotal = 0;
          let activeCount = 0;
          for (const p of projects) {
            storeTotal += Number(p.totalAmount) || 0;
            if (p.status !== 'archived') activeCount++;
            serviceCounts[getProjectServiceBucket(p)] += 1;
          }
          totalOrders += projects.length;
          totalValue += storeTotal;
          totalOpenNotes += combinedNotesCount;

          return {
            store,
            ordersCount: projects.length,
            activeOrdersCount: activeCount,
            totalValue: storeTotal,
            openNotesCount: combinedNotesCount,
            readiness: evaluateStoreReadiness(products, globalFormulas, storeFormulas),
          };
        })
      );

      rows.sort((a, b) => b.totalValue - a.totalValue || b.ordersCount - a.ordersCount);

      setKpiSnapshot({
        generatedAt: new Date().toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' }),
        totalOrders,
        totalValue,
        totalOpenNotes,
        serviceCounts,
        rows,
      });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Nie udało się wygenerować raportu KPI.',
      });
    } finally {
      setKpiLoading(false);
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
            Zarządzaj wszystkimi sklepami, importuj pełną bazę SQL (`127_0_0_1.sql`), kopiuj katalogi i przypisuj pracowników
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onOpenAdminInbox && (
            <button
              type="button"
              onClick={onOpenAdminInbox}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-amber-950 bg-amber-100 hover:bg-amber-200 border border-amber-300 rounded-lg transition-colors whitespace-nowrap"
            >
              <MessageSquareWarning className="w-4 h-4 text-amber-700" />
              <span>Skrzynka uwag{kpiSnapshot ? ` (${kpiSnapshot.totalOpenNotes})` : ''}</span>
            </button>
          )}
          <button
            type="button"
            disabled={seeding}
            onClick={() => void handleSeedInitial()}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
          >
            <Database className="w-4 h-4" />
            <span>{seeding ? 'Ładowanie bazy...' : 'Załaduj 14 sklepów + 36 wzorów + cenniki'}</span>
          </button>
        </div>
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

      {/* Admin KPI & Store Readiness Dashboard (loaded on demand to protect Firestore quota) */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2">
              <BarChart3 className="w-5 h-5 text-emerald-700" />
              <h2 className="text-sm font-bold text-slate-900">
                Podsumowanie KPI i gotowość sklepów
              </h2>
            </div>
            <p className="text-xs text-slate-500">
              Pobierane na żądanie (oszczędność limitów Firestore) — pokazuje wartość zleceń, braki cen i otwarte uwagi.
            </p>
          </div>
          <button
            type="button"
            disabled={kpiLoading || stores.length === 0}
            onClick={() => void handleLoadKpi()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
          >
            {kpiLoading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <BarChart3 className="w-3.5 h-3.5" />
            )}
            <span>{kpiLoading ? 'Liczenie statystyk...' : kpiSnapshot ? 'Odśwież raport KPI' : 'Wczytaj raport KPI'}</span>
          </button>
        </div>

        {kpiSnapshot && (
          <div className="space-y-4 pt-2 border-t border-slate-100">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
                <div className="text-[11px] font-semibold text-slate-500">Łącznie zleceń</div>
                <div className="text-xl font-mono-num font-bold text-slate-900 mt-0.5">
                  {kpiSnapshot.totalOrders}
                </div>
              </div>
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3">
                <div className="text-[11px] font-semibold text-emerald-800">Wartość wycen</div>
                <div className="text-xl font-mono-num font-bold text-emerald-900 mt-0.5">
                  {formatPln(kpiSnapshot.totalValue)}
                </div>
              </div>
              <div className="rounded-xl bg-amber-50 border border-amber-200 p-3">
                <div className="text-[11px] font-semibold text-amber-800">Otwarte uwagi</div>
                <div className="text-xl font-mono-num font-bold text-amber-900 mt-0.5">
                  {kpiSnapshot.totalOpenNotes}
                </div>
              </div>
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
                <div className="text-[11px] font-semibold text-slate-500">Zaktualizowano</div>
                <div className="text-xl font-mono-num font-bold text-slate-900 mt-0.5">
                  {kpiSnapshot.generatedAt}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-700">
              <span className="font-semibold text-slate-500">Rozkład usług:</span>
              <span className="px-2 py-0.5 rounded-md bg-slate-100">Szycie: <strong className="font-mono-num">{kpiSnapshot.serviceCounts.szycie}</strong></span>
              <span className="px-2 py-0.5 rounded-md bg-slate-100">Skracanie: <strong className="font-mono-num">{kpiSnapshot.serviceCounts.skracanie}</strong></span>
              <span className="px-2 py-0.5 rounded-md bg-slate-100">Poszewka: <strong className="font-mono-num">{kpiSnapshot.serviceCounts.poszewka}</strong></span>
              <span className="px-2 py-0.5 rounded-md bg-slate-100">Niestandardowa: <strong className="font-mono-num">{kpiSnapshot.serviceCounts.niestandardowa}</strong></span>
              <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-900">Koszyk: <strong className="font-mono-num">{kpiSnapshot.serviceCounts.koszyk}</strong></span>
            </div>

            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="py-2 px-3 text-left font-semibold">Sklep</th>
                    <th className="py-2 px-3 text-right font-semibold">Zlecenia</th>
                    <th className="py-2 px-3 text-right font-semibold">Wartość</th>
                    <th className="py-2 px-3 text-right font-semibold">Uwagi</th>
                    <th className="py-2 px-3 text-left font-semibold">Gotowość katalogu</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {kpiSnapshot.rows.map((row) => (
                    <tr key={row.store.id} className="hover:bg-slate-50">
                      <td className="py-2 px-3 font-medium text-slate-900 whitespace-nowrap">
                        <span className="font-mono-num font-bold mr-1.5">{row.store.numer}</span>
                        {row.store.nazwa}
                      </td>
                      <td className="py-2 px-3 text-right font-mono-num text-slate-700">
                        {row.ordersCount} <span className="text-slate-400">({row.activeOrdersCount} akt.)</span>
                      </td>
                      <td className="py-2 px-3 text-right font-mono-num font-semibold text-emerald-700 whitespace-nowrap">
                        {formatPln(row.totalValue)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono-num">
                        {row.openNotesCount > 0 ? (
                          <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 font-bold">
                            {row.openNotesCount}
                          </span>
                        ) : (
                          <span className="text-slate-400">0</span>
                        )}
                      </td>
                      <td className="py-2 px-3">
                        {row.readiness.status === 'ready' ? (
                          <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200 font-semibold">
                            Gotowy ({row.readiness.totalProducts} poz.)
                          </span>
                        ) : row.readiness.status === 'warning' ? (
                          <span className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-900 border border-amber-200 font-semibold">
                            Uwagi: {row.readiness.issues.length} ({row.readiness.totalProducts} poz.)
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-md bg-rose-50 text-rose-800 border border-rose-200 font-semibold">
                            Braki ({row.readiness.issues.map((i) => i.label).join(', ')})
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      {/* SQL Full Database Importer (127_0_0_1.sql) */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2">
              <FileUp className="w-5 h-5 text-emerald-700" />
              <h2 className="text-sm font-bold text-slate-900">
                Migracja pełnej bazy SQL (`127_0_0_1.sql`) do Firestore
              </h2>
            </div>
            <p className="text-xs text-slate-500">
              Wskaż plik `127_0_0_1.sql` z serwera MySQL — parser automatycznie odfiltruje tabele aplikacji szycia (`sklepy`, wszystkie 7 kategorii produktów, cenniki `opcjeceny` i `wzory_obliczen`) per sklep.
            </p>
          </div>
          <div>
            <input
              ref={sqlFileRef}
              type="file"
              accept=".sql,text/plain"
              onChange={(e) => void handleSqlFileSelected(e)}
              className="hidden"
            />
            <button
              type="button"
              disabled={sqlImporting}
              onClick={() => sqlFileRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg whitespace-nowrap"
            >
              <FileUp className="w-4 h-4" />
              <span>Wybierz plik SQL</span>
            </button>
          </div>
        </div>

        {sqlData && (
          <div className="space-y-4 pt-2 border-t border-slate-100">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
              <span>
                Wykryto: <strong>{sqlData.stores.length} sklepów</strong>,{' '}
                <strong>{sqlData.totalProducts} produktów/cenników</strong>,{' '}
                <strong>{sqlData.globalFormulas.length} wzorów globalnych</strong> i{' '}
                <strong>{sqlData.totalStoreFormulas} wzorów sklepowych</strong>.
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setSelectedSqlStoreIds(sqlData.stores.filter((s) => !s.isTestStore).map((s) => s.storeId))
                  }
                  className="text-emerald-700 hover:underline font-medium"
                >
                  Zaznacz produkcyjne (14)
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedSqlStoreIds([])}
                  className="text-slate-500 hover:underline"
                >
                  Odznacz wszystko
                </button>
              </div>
            </div>

            <div className="max-h-56 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100">
              {sqlData.stores.map((s) => {
                const checked = selectedSqlStoreIds.includes(s.storeId);
                return (
                  <label
                    key={s.storeId}
                    className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs hover:bg-slate-50 cursor-pointer"
                  >
                    <span className="flex items-center gap-2 font-medium text-slate-900">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleSqlStore(s.storeId)}
                        className="rounded border-slate-300 text-emerald-700"
                      />
                      <span className="font-mono-num font-bold">{s.numer}</span>
                      <span>{s.nazwa}</span>
                      {s.isTestStore && (
                        <span className="text-[10px] text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">
                          testowy
                        </span>
                      )}
                    </span>
                    <span className="font-mono-num text-[11px] text-slate-500">
                      Zasł:{s.counts.zaslony} · Fir:{s.counts.firany} · Taśm:{s.counts.tasmymarszczace} · Kół:{s.counts.kolkadozaslon} · Nici:{s.counts.nici} · Ceny:{s.counts.opcjeceny} · Wzory:{s.counts.formulas}
                    </span>
                  </label>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-4 text-xs text-slate-700">
              <label className="inline-flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={sqlImportProducts}
                  onChange={(e) => setSqlImportProducts(e.target.checked)}
                />
                Produkty i cenniki usług
              </label>
              <label className="inline-flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={sqlImportStoreFormulas}
                  onChange={(e) => setSqlImportStoreFormulas(e.target.checked)}
                />
                Wzory sklepowe
              </label>
              <label className="inline-flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={sqlImportGlobals}
                  onChange={(e) => setSqlImportGlobals(e.target.checked)}
                />
                Wzory globalne
              </label>
              <label className="inline-flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={sqlOverwrite}
                  onChange={(e) => setSqlOverwrite(e.target.checked)}
                />
                Nadpisz istniejące rekordy
              </label>
            </div>

            {sqlProgress && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs text-slate-600">
                  <span>{sqlProgress.stage}</span>
                  <span className="font-mono-num">
                    {Math.round((sqlProgress.completedOps / sqlProgress.totalOps) * 100)}%
                  </span>
                </div>
                <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-emerald-600 transition-all"
                    style={{
                      width: `${Math.min(
                        100,
                        Math.round((sqlProgress.completedOps / sqlProgress.totalOps) * 100)
                      )}%`,
                    }}
                  />
                </div>
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="button"
                disabled={sqlImporting || selectedSqlStoreIds.length === 0}
                onClick={() => void handleRunSqlImport()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-lg"
              >
                <Database className="w-4 h-4" />
                <span>
                  {sqlImporting
                    ? 'Importowanie do Firestore...'
                    : `Wgraj wybrane sklepy (${selectedSqlStoreIds.length}) do Firebase`}
                </span>
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Cross-Store Copy Tool */}
      {stores.length >= 2 && (
        <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Copy className="w-5 h-5 text-emerald-700" />
            <h2 className="text-sm font-bold text-slate-900">
              Skopiuj katalog, cennik lub wzory między sklepami
            </h2>
          </div>
          <form onSubmit={(e) => void handleCopyStoreData(e)} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Sklep źródłowy</label>
                <select
                  required
                  value={copySourceId}
                  onChange={(e) => setCopySourceId(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">— Wybierz źródło —</option>
                  {stores.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.numer} {s.nazwa}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Sklep docelowy</label>
                <select
                  required
                  value={copyTargetId}
                  onChange={(e) => setCopyTargetId(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">— Wybierz sklep docelowy —</option>
                  {stores.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.numer} {s.nazwa}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-4 text-xs text-slate-700">
                <label className="inline-flex items-center gap-1.5">
                  <input type="checkbox" checked={copyProducts} onChange={(e) => setCopyProducts(e.target.checked)} />
                  Katalog produktów
                </label>
                <label className="inline-flex items-center gap-1.5">
                  <input type="checkbox" checked={copyServicePrices} onChange={(e) => setCopyServicePrices(e.target.checked)} />
                  Cennik usług
                </label>
                <label className="inline-flex items-center gap-1.5">
                  <input type="checkbox" checked={copyFormulas} onChange={(e) => setCopyFormulas(e.target.checked)} />
                  Wzory obliczeń
                </label>
                <label className="inline-flex items-center gap-1.5">
                  <input type="checkbox" checked={copyOverwrite} onChange={(e) => setCopyOverwrite(e.target.checked)} />
                  Nadpisz istniejące
                </label>
              </div>
              <button
                type="submit"
                disabled={copyingStore || !copySourceId || !copyTargetId || copySourceId === copyTargetId}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg whitespace-nowrap"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>{copyingStore ? copyProgress?.stage || 'Kopiowanie...' : 'Kopiuj dane'}</span>
              </button>
            </div>
          </form>
        </section>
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

        <div className="px-5 py-2.5 bg-slate-50 border-b border-slate-200 text-xs text-slate-600 flex flex-wrap items-center justify-between gap-2">
          <span>
            Sklepy logują się własnym <strong>numerem sklepu + hasłem</strong>. Hasła ze starego pliku SQL były jednokierunkowo zahaszowane (bcrypt), więc ustaw je tutaj w Firebase Auth (jednorazowo dla każdego sklepu).
          </span>
          <a
            href={`https://console.firebase.google.com/project/${FIREBASE_PROJECT_ID}/authentication/users`}
            target="_blank"
            rel="noreferrer"
            className="text-emerald-800 hover:underline font-semibold whitespace-nowrap"
          >
            Zarządzaj kontami w Firebase →
          </a>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                <th className="py-2.5 px-4">Numer</th>
                <th className="py-2.5 px-4">Nazwa sklepu</th>
                <th className="py-2.5 px-4">Konto logowania</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-4 text-right">Akcje</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {stores.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-xs text-slate-500">
                    Brak sklepów. Kliknij „Załaduj 14 sklepów” lub zaimportuj plik `127_0_0_1.sql` powyżej.
                  </td>
                </tr>
              ) : (
                stores.map((s) => {
                  const storeAccount = users.find(
                    (u) => u.role === 'store' && u.assignedStoreId === s.id
                  );
                  return (
                    <tr key={s.id} className="hover:bg-slate-50/60">
                      <td className="py-2.5 px-4 font-mono-num font-bold text-slate-900">
                        {s.numer}
                      </td>
                      <td className="py-2.5 px-4 font-medium text-slate-800">{s.nazwa}</td>
                      <td className="py-2.5 px-4">
                        {storeAccount ? (
                          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 px-2.5 py-1 rounded-md">
                            <Check className="w-3.5 h-3.5" />
                            <span>Hasło aktywne (nr {s.numer})</span>
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setLoginSetupStore(s);
                              setStorePassword('');
                              setShowStorePassword(false);
                            }}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-emerald-50 hover:text-emerald-900 border border-slate-200 rounded-md transition-colors"
                          >
                            <KeyRound className="w-3.5 h-3.5" />
                            <span>Ustaw hasło sklepu</span>
                          </button>
                        )}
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
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Store Password Provisioning Modal */}
      {loginSetupStore && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <form
            onSubmit={(e) => void handleProvisionStoreLogin(e)}
            className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-md p-6 space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Ustaw hasło dla sklepu {loginSetupStore.numer} {loginSetupStore.nazwa}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Identyfikator w Firebase Auth:{' '}
                  <span className="font-mono-num">{buildStoreLoginEmail(loginSetupStore.numer)}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLoginSetupStore(null)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Hasło sklepu (minimum 8 znaków)
              </label>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type={showStorePassword ? 'text' : 'password'}
                  required
                  minLength={8}
                  value={storePassword}
                  onChange={(e) => setStorePassword(e.target.value)}
                  placeholder="Wpisz silne hasło dla tego sklepu"
                  autoComplete="new-password"
                  className="w-full pl-9 pr-10 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                  autoFocus
                />
                <button
                  type="button"
                  onClick={() => setShowStorePassword((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600"
                >
                  {showStorePassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              <p className="text-[11px] text-slate-500 mt-1.5 leading-relaxed">
                Konto sklepu otrzyma uprawnienia edycji wyłącznie do katalogu, cennika, wzorów i zleceń sklepu <strong>{loginSetupStore.numer} {loginSetupStore.nazwa}</strong>. Twoje konto administratora pozostanie zalogowane.
              </p>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setLoginSetupStore(null)}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg"
              >
                Anuluj
              </button>
              <button
                type="submit"
                disabled={provisioningLogin || storePassword.length < 8}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-lg"
              >
                <Check className="w-4 h-4" />
                <span>{provisioningLogin ? 'Tworzenie konta...' : 'Utwórz konto sklepu'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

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
