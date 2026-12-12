import { useCallback, useEffect, useState } from 'react';
import {
  BookOpen,
  Building2,
  Calculator,
  Database,
  LogIn,
  LogOut,
  Menu,
  Package,
  ShieldCheck,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAInstallButton } from './components/PWAInstallButton';
import { CalculatorWorkspace } from './components/CalculatorWorkspace';
import { ProductCatalogPanel } from './components/ProductCatalogPanel';
import { FormulaConfiguratorPanel } from './components/FormulaConfiguratorPanel';
import { StoresAndUsersPanel } from './components/StoresAndUsersPanel';
import { SavedProjectsModal } from './components/SavedProjectsModal';
import { HelpView } from './components/HelpView';
import {
  getStoreMemberRecord,
  listGlobalFormulas,
  listStoreFormulas,
  listStoreProducts,
  listStores,
  seedInitialDatabaseAdmin,
} from './services/firestoreService';
import type {
  CalculationFormula,
  SavedProjectRecord,
  StoreProduct,
  StoreRecord,
} from './types/domain';

type AppTab = 'calculator' | 'products' | 'formulas' | 'admin' | 'help';

function AppShell() {
  const { firebaseUser, profile, isAdmin, loading, authError, signInWithGoogle, logout } = useAuth();

  const [activeTab, setActiveTab] = useState<AppTab>('calculator');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Store & workspace data
  const [stores, setStores] = useState<StoreRecord[]>([]);
  const [activeStoreId, setActiveStoreId] = useState<string>('');
  const [products, setProducts] = useState<StoreProduct[]>([]);
  const [globalFormulas, setGlobalFormulas] = useState<CalculationFormula[]>([]);
  const [storeFormulas, setStoreFormulas] = useState<CalculationFormula[]>([]);
  const [canEditActiveStore, setCanEditActiveStore] = useState(false);
  const [dataLoading, setDataLoading] = useState(false);
  const [quickSeeding, setQuickSeeding] = useState(false);

  // Saved projects modal & project loading
  const [projectsModalOpen, setProjectsModalOpen] = useState(false);
  const [loadedProject, setLoadedProject] = useState<SavedProjectRecord | null>(null);

  const activeStore = stores.find((s) => s.id === activeStoreId) || stores[0] || null;

  const loadStoresAndGlobals = useCallback(async () => {
    if (!firebaseUser) return;
    setDataLoading(true);
    try {
      const [fetchedStores, fetchedGlobals] = await Promise.all([
        listStores(firebaseUser.uid, isAdmin),
        listGlobalFormulas(isAdmin),
      ]);
      setStores(fetchedStores);
      setGlobalFormulas(fetchedGlobals);
      setActiveStoreId((prev) => {
        if (prev && fetchedStores.some((s) => s.id === prev)) return prev;
        if (profile?.assignedStoreId && fetchedStores.some((s) => s.id === profile.assignedStoreId)) {
          return profile.assignedStoreId;
        }
        return fetchedStores[0]?.id || '';
      });
    } finally {
      setDataLoading(false);
    }
  }, [firebaseUser, isAdmin, profile?.assignedStoreId]);

  const loadStoreScopedData = useCallback(async () => {
    if (!firebaseUser || !activeStore) {
      setProducts([]);
      setStoreFormulas([]);
      setCanEditActiveStore(isAdmin);
      return;
    }
    const [prods, sFormulas, memberRec] = await Promise.all([
      listStoreProducts(activeStore.id),
      listStoreFormulas(activeStore.id),
      isAdmin ? Promise.resolve(null) : getStoreMemberRecord(activeStore.id, firebaseUser.uid),
    ]);
    setProducts(prods);
    setStoreFormulas(sFormulas);
    setCanEditActiveStore(
      isAdmin ||
        activeStore.ownerId === firebaseUser.uid ||
        memberRec?.role === 'store'
    );
  }, [firebaseUser, activeStore, isAdmin]);

  useEffect(() => {
    if (firebaseUser) {
      void loadStoresAndGlobals();
    } else {
      setStores([]);
      setProducts([]);
      setGlobalFormulas([]);
      setStoreFormulas([]);
    }
  }, [firebaseUser, loadStoresAndGlobals]);

  useEffect(() => {
    void loadStoreScopedData();
  }, [loadStoreScopedData]);

  const handleQuickSeed = async () => {
    if (!firebaseUser || !isAdmin) return;
    setQuickSeeding(true);
    try {
      await seedInitialDatabaseAdmin(firebaseUser.uid);
      await loadStoresAndGlobals();
    } finally {
      setQuickSeeding(false);
    }
  };

  // 1. Auth loading splash
  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-center space-y-3">
          <img src="./ico-192.png" alt="Szycie+" className="w-12 h-12 mx-auto rounded-xl" />
          <div className="text-sm font-medium text-slate-600">Łączenie z bazą Firebase...</div>
        </div>
      </div>
    );
  }

  // 2. Unauthenticated Google Sign-In Gate
  if (!firebaseUser) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col">
        <OfflineIndicator />
        <div className="flex-1 flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white border border-slate-200 rounded-2xl shadow-sm p-8 space-y-6">
            <div className="flex items-center gap-3">
              <img src="./ico-192.png" alt="Szycie+" className="w-12 h-12 rounded-xl border border-slate-200" />
              <div>
                <h1 className="text-xl font-bold text-slate-900 tracking-tight">Szycie+</h1>
                <p className="text-xs text-slate-500">
                  Kalkulator Usług Szycia i Panel Sklepu
                </p>
              </div>
            </div>

            <div className="space-y-2 text-sm text-slate-600 leading-relaxed">
              <p>
                Zaloguj się kontem Google, aby uzyskać dostęp do kalkulatora firan i zasłon, katalogu tkanin, konfiguratora wzorów oraz archiwum zleceń sklepowych.
              </p>
            </div>

            {authError && (
              <div className="px-3.5 py-2.5 text-xs bg-rose-50 border border-rose-200 text-rose-800 rounded-lg">
                {authError}
              </div>
            )}

            <button
              type="button"
              onClick={() => void signInWithGoogle()}
              className="w-full inline-flex items-center justify-center gap-2.5 px-4 py-3 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-xl shadow-xs transition-colors"
            >
              <LogIn className="w-4 h-4" />
              <span>Zaloguj się przez Google</span>
            </button>

            <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
              <span>Bezpieczne uwierzytelnianie Firebase</span>
              <PWAInstallButton />
            </div>
          </div>
        </div>
      </div>
    );
  }

  const navItems: Array<{
    id: AppTab;
    label: string;
    icon: typeof Calculator;
    visible: boolean;
  }> = [
    { id: 'calculator', label: 'Kalkulator szycia', icon: Calculator, visible: true },
    { id: 'products', label: 'Katalog produktów', icon: Package, visible: Boolean(activeStore) },
    { id: 'formulas', label: 'Konfigurator wzorów', icon: SlidersHorizontal, visible: Boolean(activeStore) },
    { id: 'admin', label: 'Sklepy i dostępy', icon: Building2, visible: isAdmin },
    { id: 'help', label: 'Pomoc', icon: BookOpen, visible: true },
  ];

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <OfflineIndicator />

      {/* Top Bar (3-zone crisp SaaS header) */}
      <header className="no-print sticky top-0 z-30 h-14 bg-white border-b border-slate-200 px-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="lg:hidden p-1.5 text-slate-600 hover:bg-slate-100 rounded-lg"
            aria-label="Menu"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
          <div className="flex items-center gap-2.5 shrink-0">
            <img src="./ico-192.png" alt="Szycie+" className="w-7 h-7 rounded-lg" />
            <span className="font-display font-bold text-slate-900 tracking-tight whitespace-nowrap">
              Szycie+
            </span>
          </div>

          {/* Store Switcher */}
          {stores.length > 0 && (
            <div className="hidden sm:flex items-center gap-2 pl-3 ml-1 border-l border-slate-200">
              <Building2 className="w-4 h-4 text-slate-400 shrink-0" />
              <select
                value={activeStore?.id || ''}
                onChange={(e) => setActiveStoreId(e.target.value)}
                className="text-xs font-semibold text-slate-800 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 focus:outline-none focus:border-emerald-600"
              >
                {stores.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.numer} {s.nazwa}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* Right utility controls */}
        <div className="flex items-center gap-2.5 shrink-0">
          <PWAInstallButton />
          <div className="hidden md:flex items-center gap-1.5 text-xs text-slate-600">
            {isAdmin && <ShieldCheck className="w-4 h-4 text-emerald-700" />}
            <span className="font-medium max-w-[160px] truncate">
              {profile?.displayName || firebaseUser.email}
            </span>
          </div>
          <button
            type="button"
            onClick={() => void logout()}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 border border-slate-200 rounded-lg whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Wyloguj</span>
          </button>
        </div>
      </header>

      <div className="flex-1 flex min-h-0">
        {/* Sidebar Navigation (Desktop + Mobile Drawer) */}
        <aside
          className={`no-print ${
            mobileMenuOpen ? 'fixed inset-y-14 left-0 z-40 block w-64 shadow-xl' : 'hidden'
          } lg:static lg:block lg:w-60 bg-white border-r border-slate-200 shrink-0`}
        >
          <div className="p-3 space-y-1">
            {stores.length > 0 && (
              <div className="sm:hidden pb-2 mb-2 border-b border-slate-100">
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                  Aktywny sklep
                </label>
                <select
                  value={activeStore?.id || ''}
                  onChange={(e) => setActiveStoreId(e.target.value)}
                  className="w-full text-xs font-semibold text-slate-800 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5"
                >
                  {stores.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.numer} {s.nazwa}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {navItems
              .filter((item) => item.visible)
              .map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-emerald-50 text-emerald-900 font-semibold'
                        : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                    }`}
                  >
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        active ? 'text-emerald-700' : 'text-slate-400'
                      }`}
                    />
                    <span>{item.label}</span>
                  </button>
                );
              })}
          </div>
        </aside>

        {/* Main Content Canvas */}
        <main className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto w-full">
          {activeTab === 'help' ? (
            <HelpView />
          ) : activeTab === 'admin' && isAdmin ? (
            <StoresAndUsersPanel
              stores={stores}
              adminUid={firebaseUser.uid}
              onRefreshAll={async () => {
                await loadStoresAndGlobals();
                await loadStoreScopedData();
              }}
            />
          ) : !activeStore ? (
            <div className="max-w-lg mx-auto mt-10 bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-4">
              <Building2 className="w-10 h-10 text-emerald-700 mx-auto" />
              {dataLoading ? (
                <p className="text-sm text-slate-600">Wczytywanie przypisanych sklepów...</p>
              ) : isAdmin ? (
                <>
                  <h2 className="text-lg font-bold text-slate-900">
                    Baza Firebase jest gotowa — zainicjalizuj sklepy
                  </h2>
                  <p className="text-sm text-slate-600 leading-relaxed">
                    Jednym kliknięciem załadujesz wszystkie 14 sklepów, komplet 36 wzorów globalnych, indywidualne cenniki usług każdego sklepu oraz nadpisania wzorów (a w zakładce „Sklepy i dostępy” wgrasz pełny plik `127_0_0_1.sql`).
                  </p>
                  <button
                    type="button"
                    disabled={quickSeeding}
                    onClick={() => void handleQuickSeed()}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-xl"
                  >
                    <Database className="w-4 h-4" />
                    <span>{quickSeeding ? 'Ładowanie danych...' : 'Załaduj dane startowe teraz'}</span>
                  </button>
                </>
              ) : (
                <>
                  <h2 className="text-lg font-bold text-slate-900">
                    Konto oczekuje na przypisanie do sklepu
                  </h2>
                  <p className="text-sm text-slate-600 leading-relaxed">
                    Zostałeś poprawnie zalogowany jako <strong>{firebaseUser.email}</strong>. Poproś administratora o przypisanie Twojego konta do właściwego sklepu w zakładce „Sklepy i dostępy”.
                  </p>
                </>
              )}
            </div>
          ) : activeTab === 'calculator' ? (
            <CalculatorWorkspace
              store={activeStore}
              products={products}
              globalFormulas={globalFormulas}
              storeFormulas={storeFormulas}
              uid={firebaseUser.uid}
              onOpenProjects={() => setProjectsModalOpen(true)}
              loadedProject={loadedProject}
              onClearLoadedProject={() => setLoadedProject(null)}
            />
          ) : activeTab === 'products' ? (
            <ProductCatalogPanel
              store={activeStore}
              products={products}
              uid={firebaseUser.uid}
              isAdmin={isAdmin}
              canEdit={canEditActiveStore}
              onRefreshProducts={loadStoreScopedData}
            />
          ) : (
            <FormulaConfiguratorPanel
              store={activeStore}
              globalFormulas={globalFormulas}
              storeFormulas={storeFormulas}
              uid={firebaseUser.uid}
              isAdmin={isAdmin}
              canEdit={canEditActiveStore}
              onRefreshFormulas={async () => {
                await loadStoresAndGlobals();
                await loadStoreScopedData();
              }}
            />
          )}
        </main>
      </div>

      {/* Saved Projects Modal */}
      {projectsModalOpen && activeStore && (
        <SavedProjectsModal
          store={activeStore}
          uid={firebaseUser.uid}
          isAdmin={isAdmin}
          onClose={() => setProjectsModalOpen(false)}
          onLoadProject={(proj) => {
            setLoadedProject(proj);
            setActiveTab('calculator');
          }}
        />
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <AppShell />
      </AuthProvider>
    </ErrorBoundary>
  );
}
