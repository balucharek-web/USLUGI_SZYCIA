import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeftRight,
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
import { StorePickerModal } from './components/StorePickerModal';
import { LoginModal } from './components/LoginModal';
import { HelpView } from './components/HelpView';
import {
  getStoreMemberRecord,
  listGlobalFormulas,
  listPublicActiveStores,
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

const SELECTED_STORE_STORAGE_KEY = 'szycie_selected_store_id';

function readSavedStoreId(): string {
  try {
    return window.localStorage.getItem(SELECTED_STORE_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

function persistSelectedStoreId(storeId: string): void {
  try {
    if (storeId) {
      window.localStorage.setItem(SELECTED_STORE_STORAGE_KEY, storeId);
    }
  } catch {
    // Ignore storage quota / private mode errors
  }
}

function AppShell() {
  const {
    firebaseUser,
    profile,
    isAdmin,
    isStoreAccount,
    assignedStoreId,
    loading: authLoading,
    authError,
    clearAuthError,
    signInWithGoogle,
    signInAsStore,
    logout,
  } = useAuth();

  const [activeTab, setActiveTab] = useState<AppTab>('calculator');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Store & workspace data
  const [stores, setStores] = useState<StoreRecord[]>([]);
  const [activeStoreId, setActiveStoreId] = useState<string>(() => readSavedStoreId());
  const [products, setProducts] = useState<StoreProduct[]>([]);
  const [globalFormulas, setGlobalFormulas] = useState<CalculationFormula[]>([]);
  const [storeFormulas, setStoreFormulas] = useState<CalculationFormula[]>([]);
  const [canEditActiveStore, setCanEditActiveStore] = useState(false);
  const [dataLoading, setDataLoading] = useState(true);
  const [dataError, setDataError] = useState<string | null>(null);
  const [quickSeeding, setQuickSeeding] = useState(false);

  // Modals
  const [storePickerOpen, setStorePickerOpen] = useState(false);
  const [loginModalOpen, setLoginModalOpen] = useState(false);
  const [projectsModalOpen, setProjectsModalOpen] = useState(false);
  const [loadedProject, setLoadedProject] = useState<SavedProjectRecord | null>(null);

  // Track previous auth role so logging in as a store opens the Store Panel cleanly once
  const prevRoleRef = useRef<'guest' | 'store' | 'admin'>('guest');

  const activeStore = stores.find((s) => s.id === activeStoreId) || null;

  const loadStoresAndGlobals = useCallback(async () => {
    if (authLoading) return;
    setDataLoading(true);
    setDataError(null);
    try {
      const [fetchedStores, fetchedGlobals] = await Promise.all([
        isAdmin && firebaseUser
          ? listStores(firebaseUser.uid, true)
          : isStoreAccount && firebaseUser
            ? listStores(firebaseUser.uid, false)
            : listPublicActiveStores(),
        listGlobalFormulas(isAdmin),
      ]);
      setStores(fetchedStores);
      setGlobalFormulas(fetchedGlobals);

      if (isStoreAccount && assignedStoreId) {
        // Store login is strictly locked to its own assigned store
        setActiveStoreId(assignedStoreId);
        persistSelectedStoreId(assignedStoreId);
        setStorePickerOpen(false);
      } else if (isAdmin) {
        setActiveStoreId((prev) => {
          if (prev && fetchedStores.some((s) => s.id === prev)) return prev;
          const saved = readSavedStoreId();
          if (saved && fetchedStores.some((s) => s.id === saved)) return saved;
          return fetchedStores[0]?.id || '';
        });
        setStorePickerOpen(false);
      } else {
        // Guest kiosk mode: check permanently remembered store choice
        const saved = readSavedStoreId();
        if (saved && fetchedStores.some((s) => s.id === saved)) {
          setActiveStoreId(saved);
          setStorePickerOpen(false);
        } else {
          setActiveStoreId('');
          setStorePickerOpen(true);
        }
      }
    } catch {
      setDataError(
        'Nie udało się pobrać listy sklepów z bazy Firebase. Jeśli dopiero zaktualizowano aplikację, opublikuj nowe reguły w Firebase Console (Firestore → Security → Publish).'
      );
      setStores([]);
    } finally {
      setDataLoading(false);
    }
  }, [authLoading, firebaseUser, isAdmin, isStoreAccount, assignedStoreId]);

  const loadStoreScopedData = useCallback(async () => {
    if (!activeStore) {
      setProducts([]);
      setStoreFormulas([]);
      setCanEditActiveStore(false);
      return;
    }

    try {
      const [prods, sFormulas, memberRec] = await Promise.all([
        listStoreProducts(activeStore.id),
        listStoreFormulas(activeStore.id),
        firebaseUser && !isAdmin
          ? getStoreMemberRecord(activeStore.id, firebaseUser.uid)
          : Promise.resolve(null),
      ]);
      setProducts(prods);
      setStoreFormulas(sFormulas);
      setCanEditActiveStore(
        Boolean(
          firebaseUser &&
            (isAdmin ||
              (isStoreAccount &&
                assignedStoreId === activeStore.id &&
                (activeStore.ownerId === firebaseUser.uid || memberRec?.role === 'store')))
        )
      );
    } catch {
      setProducts([]);
      setStoreFormulas([]);
      setCanEditActiveStore(false);
    }
  }, [firebaseUser, activeStore, isAdmin, isStoreAccount, assignedStoreId]);

  useEffect(() => {
    void loadStoresAndGlobals();
  }, [loadStoresAndGlobals]);

  useEffect(() => {
    void loadStoreScopedData();
  }, [loadStoreScopedData]);

  // Handle role transitions cleanly (e.g., store login opens store panel, logout returns to calculator)
  useEffect(() => {
    const currentRole: 'guest' | 'store' | 'admin' = isAdmin
      ? 'admin'
      : isStoreAccount
        ? 'store'
        : 'guest';
    const prevRole = prevRoleRef.current;

    if (prevRole !== currentRole) {
      if (currentRole === 'store') {
        setActiveTab('products');
        setStorePickerOpen(false);
      } else if (currentRole === 'guest') {
        setActiveTab('calculator');
        setProjectsModalOpen(false);
      }
      prevRoleRef.current = currentRole;
    }
  }, [isAdmin, isStoreAccount]);

  const handleSelectStoreFromModal = (store: StoreRecord) => {
    persistSelectedStoreId(store.id);
    setActiveStoreId(store.id);
    setStorePickerOpen(false);
    setActiveTab('calculator');
    setLoadedProject(null);
  };

  const handleAdminSwitchStore = (storeId: string) => {
    persistSelectedStoreId(storeId);
    setActiveStoreId(storeId);
    setLoadedProject(null);
  };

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

  const handleLogout = async () => {
    await logout();
    setActiveTab('calculator');
    setMobileMenuOpen(false);
  };

  // Initial auth splash
  if (authLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-center space-y-3">
          <img src="./ico-192.png" alt="Szycie+" className="w-12 h-12 mx-auto rounded-xl" />
          <div className="text-sm font-medium text-slate-600">Łączenie z bazą Firebase...</div>
        </div>
      </div>
    );
  }

  const canManageActiveStore = Boolean(firebaseUser && (isAdmin || canEditActiveStore));

  const navItems: Array<{
    id: AppTab;
    label: string;
    icon: typeof Calculator;
    visible: boolean;
  }> = [
    { id: 'calculator', label: 'Kalkulator szycia', icon: Calculator, visible: true },
    {
      id: 'products',
      label: isStoreAccount ? 'Panel sklepu (Produkty)' : 'Katalog produktów',
      icon: Package,
      visible: Boolean(activeStore && canManageActiveStore),
    },
    {
      id: 'formulas',
      label: 'Konfigurator wzorów',
      icon: SlidersHorizontal,
      visible: Boolean(activeStore && canManageActiveStore),
    },
    { id: 'admin', label: 'Sklepy i dostępy', icon: Building2, visible: isAdmin },
    { id: 'help', label: 'Pomoc', icon: BookOpen, visible: true },
  ];

  const isCalculatorDesktopFit = activeTab === 'calculator' && Boolean(activeStore);

  return (
    <div
      className={`min-h-screen bg-slate-50 flex flex-col ${
        isCalculatorDesktopFit ? 'lg:h-screen lg:overflow-hidden print:h-auto print:overflow-visible' : ''
      }`}
    >
      <OfflineIndicator />

      {/* Top Bar */}
      <header className="no-print sticky top-0 z-30 h-12 bg-white border-b border-slate-200 px-3 sm:px-4 flex items-center justify-between gap-3 shrink-0">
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

          {/* Store indicator / switcher depending on role */}
          {isAdmin && stores.length > 0 ? (
            <div className="hidden sm:flex items-center gap-2 pl-3 ml-1 border-l border-slate-200">
              <Building2 className="w-4 h-4 text-slate-400 shrink-0" />
              <select
                value={activeStore?.id || ''}
                onChange={(e) => handleAdminSwitchStore(e.target.value)}
                className="text-xs font-semibold text-slate-800 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 focus:outline-none focus:border-emerald-600"
              >
                {stores.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.numer} {s.nazwa}
                  </option>
                ))}
              </select>
            </div>
          ) : isStoreAccount && activeStore ? (
            <div className="hidden sm:flex items-center gap-2 pl-3 ml-1 border-l border-slate-200">
              <Building2 className="w-4 h-4 text-emerald-700 shrink-0" />
              <span className="text-xs font-semibold text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1">
                Panel sklepu: {activeStore.numer} {activeStore.nazwa}
              </span>
            </div>
          ) : activeStore ? (
            <div className="hidden sm:flex items-center gap-2 pl-3 ml-1 border-l border-slate-200">
              <Building2 className="w-4 h-4 text-slate-400 shrink-0" />
              <span className="text-xs font-semibold text-slate-800 truncate max-w-[180px]">
                {activeStore.numer} {activeStore.nazwa}
              </span>
              <button
                type="button"
                onClick={() => setStorePickerOpen(true)}
                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-600 hover:text-emerald-800 hover:bg-emerald-50 border border-slate-200 rounded-md transition-colors whitespace-nowrap"
              >
                <ArrowLeftRight className="w-3 h-3" />
                <span>Zmień sklep</span>
              </button>
            </div>
          ) : null}
        </div>

        {/* Right utility controls */}
        <div className="flex items-center gap-2.5 shrink-0">
          <PWAInstallButton />
          {firebaseUser ? (
            <>
              <div className="hidden md:flex items-center gap-1.5 text-xs text-slate-600">
                {isAdmin && <ShieldCheck className="w-4 h-4 text-emerald-700" />}
                <span className="font-medium max-w-[160px] truncate">
                  {profile?.displayName || firebaseUser.email}
                </span>
              </div>
              <button
                type="button"
                onClick={() => void handleLogout()}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 border border-slate-200 rounded-lg whitespace-nowrap"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Wyloguj</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => {
                clearAuthError();
                setLoginModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>Zaloguj</span>
            </button>
          )}
        </div>
      </header>

      <div
        className={`flex-1 flex min-h-0 ${
          isCalculatorDesktopFit ? 'lg:overflow-hidden print:overflow-visible' : ''
        }`}
      >
        {/* Sidebar Navigation (Desktop + Mobile Drawer) */}
        <aside
          className={`no-print ${
            mobileMenuOpen ? 'fixed inset-y-12 left-0 z-40 block w-60 shadow-xl' : 'hidden'
          } lg:static lg:block lg:w-52 bg-white border-r border-slate-200 shrink-0 lg:overflow-y-auto`}
        >
          <div className="p-3 space-y-1">
            {/* Mobile store selector / indicator */}
            {isAdmin && stores.length > 0 ? (
              <div className="sm:hidden pb-2 mb-2 border-b border-slate-100">
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                  Aktywny sklep
                </label>
                <select
                  value={activeStore?.id || ''}
                  onChange={(e) => handleAdminSwitchStore(e.target.value)}
                  className="w-full text-xs font-semibold text-slate-800 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5"
                >
                  {stores.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.numer} {s.nazwa}
                    </option>
                  ))}
                </select>
              </div>
            ) : !isStoreAccount && activeStore ? (
              <div className="sm:hidden pb-2.5 mb-2 border-b border-slate-100 space-y-1.5">
                <div className="text-[11px] font-semibold text-slate-500">Wybrany sklep</div>
                <div className="text-xs font-bold text-slate-900">
                  {activeStore.numer} {activeStore.nazwa}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setStorePickerOpen(true);
                  }}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                >
                  <ArrowLeftRight className="w-3.5 h-3.5" />
                  <span>Zmień sklep</span>
                </button>
              </div>
            ) : null}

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

            {!firebaseUser && (
              <div className="pt-3 mt-3 border-t border-slate-100 px-2">
                <p className="text-[11px] text-slate-500 leading-relaxed mb-2">
                  Jesteś w trybie kalkulatora. Zaloguj się, aby edytować produkty, cennik lub wzory swojego sklepu.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    clearAuthError();
                    setLoginModalOpen(true);
                  }}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 rounded-lg transition-colors"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>Logowanie sklepu / Admin</span>
                </button>
              </div>
            )}
          </div>
        </aside>

        {/* Main Content Canvas */}
        <main
          className={`flex-1 min-w-0 w-full ${
            isCalculatorDesktopFit
              ? 'p-3 lg:p-3.5 lg:h-full lg:overflow-hidden print:h-auto print:overflow-visible print:p-0'
              : 'p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto'
          }`}
        >
          {dataError && (
            <div className="mb-6 bg-amber-50 border border-amber-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 text-sm text-amber-950">
              <span>{dataError}</span>
              {!firebaseUser && (
                <button
                  type="button"
                  onClick={() => {
                    clearAuthError();
                    setLoginModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg whitespace-nowrap"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>Zaloguj się</span>
                </button>
              )}
            </div>
          )}

          {activeTab === 'help' ? (
            <HelpView />
          ) : activeTab === 'admin' && isAdmin && firebaseUser ? (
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
                <p className="text-sm text-slate-600">Wczytywanie sklepów z bazy Firebase...</p>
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
                  <h2 className="text-lg font-bold text-slate-900">Wybierz sklep, aby rozpocząć</h2>
                  <p className="text-sm text-slate-600 leading-relaxed">
                    Wybierz swój sklep z listy, aby załadować jego produkty, cennik usług i uruchomić kalkulator szycia.
                  </p>
                  <button
                    type="button"
                    onClick={() => setStorePickerOpen(true)}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-xl"
                  >
                    <Building2 className="w-4 h-4" />
                    <span>Wybierz sklep</span>
                  </button>
                </>
              )}
            </div>
          ) : activeTab === 'calculator' ? (
            <CalculatorWorkspace
              store={activeStore}
              products={products}
              globalFormulas={globalFormulas}
              storeFormulas={storeFormulas}
              uid={firebaseUser?.uid || null}
              canSaveProjects={canManageActiveStore}
              onRequestLogin={() => {
                clearAuthError();
                setLoginModalOpen(true);
              }}
              onOpenProjects={() => setProjectsModalOpen(true)}
              loadedProject={loadedProject}
              onClearLoadedProject={() => setLoadedProject(null)}
            />
          ) : activeTab === 'products' && canManageActiveStore && firebaseUser ? (
            <ProductCatalogPanel
              store={activeStore}
              products={products}
              uid={firebaseUser.uid}
              isAdmin={isAdmin}
              canEdit={canEditActiveStore}
              onRefreshProducts={loadStoreScopedData}
            />
          ) : activeTab === 'formulas' && canManageActiveStore && firebaseUser ? (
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
          ) : (
            <CalculatorWorkspace
              store={activeStore}
              products={products}
              globalFormulas={globalFormulas}
              storeFormulas={storeFormulas}
              uid={firebaseUser?.uid || null}
              canSaveProjects={canManageActiveStore}
              onRequestLogin={() => {
                clearAuthError();
                setLoginModalOpen(true);
              }}
              onOpenProjects={() => setProjectsModalOpen(true)}
              loadedProject={loadedProject}
              onClearLoadedProject={() => setLoadedProject(null)}
            />
          )}
        </main>
      </div>

      {/* Store Picker Modal (shown automatically on first launch for non-logged-in users) */}
      {storePickerOpen && !isStoreAccount && !loginModalOpen && (
        <StorePickerModal
          stores={stores}
          selectedStoreId={activeStoreId}
          loading={dataLoading}
          canClose={Boolean(activeStore)}
          onSelectStore={handleSelectStoreFromModal}
          onClose={() => setStorePickerOpen(false)}
          onOpenLogin={() => {
            clearAuthError();
            setLoginModalOpen(true);
          }}
        />
      )}

      {/* Dual-Mode Login Modal (Store Number + Password, or Admin Google) */}
      {loginModalOpen && (
        <LoginModal
          stores={stores}
          defaultStoreNumer={activeStore?.numer}
          authError={authError}
          onClearError={clearAuthError}
          onStoreLogin={signInAsStore}
          onGoogleAdminLogin={signInWithGoogle}
          onClose={() => setLoginModalOpen(false)}
        />
      )}

      {/* Saved Projects Modal (authenticated store staff or admin only) */}
      {projectsModalOpen && activeStore && firebaseUser && canManageActiveStore && (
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
