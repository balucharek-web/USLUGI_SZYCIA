import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Building2,
  Database,
  FolderOpen,
  HelpCircle,
  LogIn,
  LogOut,
  Menu,
  MessageSquareWarning,
  RefreshCw,
  ShieldCheck,
  ShoppingCart,
  X,
} from 'lucide-react';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAInstallButton } from './components/PWAInstallButton';
import { PWAUpdatePrompt } from './components/PWAUpdatePrompt';
import { AppSidebar, type AppSectionTab } from './components/AppSidebar';
import { ServiceHubView } from './components/ServiceHubView';
import { StorePickerModal } from './components/StorePickerModal';
import { LoginModal } from './components/LoginModal';
import { PrintableCartSheet } from './components/PrintableCartSheet';
import { lazyWithRetry } from './lib/lazyWithRetry';
import type { TailoringServiceId } from './data/serviceRegistry';

const CalculatorWorkspace = lazyWithRetry(() =>
  import('./components/CalculatorWorkspace').then((m) => ({ default: m.CalculatorWorkspace }))
);
const CustomServiceWorkspace = lazyWithRetry(() =>
  import('./components/CustomServiceWorkspace').then((m) => ({ default: m.CustomServiceWorkspace }))
);
const PillowcaseWorkspace = lazyWithRetry(() =>
  import('./components/PillowcaseWorkspace').then((m) => ({ default: m.PillowcaseWorkspace }))
);

const ProductCatalogPanel = lazyWithRetry(() =>
  import('./components/ProductCatalogPanel').then((m) => ({ default: m.ProductCatalogPanel }))
);
const FormulaConfiguratorPanel = lazyWithRetry(() =>
  import('./components/FormulaConfiguratorPanel').then((m) => ({ default: m.FormulaConfiguratorPanel }))
);
const StoresAndUsersPanel = lazyWithRetry(() =>
  import('./components/StoresAndUsersPanel').then((m) => ({ default: m.StoresAndUsersPanel }))
);
const SavedProjectsModal = lazyWithRetry(() =>
  import('./components/SavedProjectsModal').then((m) => ({ default: m.SavedProjectsModal }))
);
const HelpView = lazyWithRetry(() =>
  import('./components/HelpView').then((m) => ({ default: m.HelpView }))
);
const ClientCartModal = lazyWithRetry(() =>
  import('./components/ClientCartModal').then((m) => ({ default: m.ClientCartModal }))
);
const AdminNotesInboxModal = lazyWithRetry(() =>
  import('./components/AdminNotesInboxModal').then((m) => ({ default: m.AdminNotesInboxModal }))
);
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
  CartProjectItem,
  SavedProjectRecord,
  StoreProduct,
  StoreRecord,
} from './types/domain';
import {
  clearAllStoreCartsFromStorage,
  duplicateCartProjectItem,
  isSavedCartProject,
  loadStoreCartFromStorage,
  restoreCartFromSavedProject,
  saveStoreCartToStorage,
} from './lib/cartHelpers';
import { clearAllRecentSelectionsFromStorage } from './lib/recentSelections';
import { invalidateAllStoreCaches } from './lib/storeDataCache';
import { clearFirestoreOfflineCacheOnLogout, waitForDocumentVisible } from './lib/firebase';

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

  const [activeTab, setActiveTab] = useState<AppSectionTab>('home');
  const [activeService, setActiveService] = useState<TailoringServiceId>('szycie_zaslon');
  const [drawerOpen, setDrawerOpen] = useState(false);

  // Store & workspace data
  const [stores, setStores] = useState<StoreRecord[]>([]);
  const [activeStoreId, setActiveStoreId] = useState<string>(() => readSavedStoreId());
  const [products, setProducts] = useState<StoreProduct[]>([]);
  const [globalFormulas, setGlobalFormulas] = useState<CalculationFormula[]>([]);
  const [storeFormulas, setStoreFormulas] = useState<CalculationFormula[]>([]);
  const [canEditActiveStore, setCanEditActiveStore] = useState(false);
  const [dataLoading, setDataLoading] = useState(true);
  const [storeDataLoading, setStoreDataLoading] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);
  const [quickSeeding, setQuickSeeding] = useState(false);

  // Modals
  const [storePickerOpen, setStorePickerOpen] = useState(false);
  const [loginModalOpen, setLoginModalOpen] = useState(false);
  const [helpModalOpen, setHelpModalOpen] = useState(false);
  const [projectsModalOpen, setProjectsModalOpen] = useState(false);
  const [loadedProject, setLoadedProject] = useState<SavedProjectRecord | null>(null);

  // Per-store multi-project client cart
  const [cartItems, setCartItems] = useState<CartProjectItem[]>([]);
  const [cartModalOpen, setCartModalOpen] = useState(false);
  const [cartOrderNumber, setCartOrderNumber] = useState<string | undefined>(undefined);
  const [editingCartItemId, setEditingCartItemId] = useState<string | null>(null);
  const [adminInboxOpen, setAdminInboxOpen] = useState(false);
  const [openAdminNotesCount, setOpenAdminNotesCount] = useState<number | null>(null);

  // Track previous auth role so logging in as a store opens the Store Panel cleanly once
  const prevRoleRef = useRef<'guest' | 'store' | 'admin'>('guest');
  // Sequence counter & loaded store tracker to prevent stale cross-store race conditions
  const storeLoadSeqRef = useRef(0);
  const loadedStoreIdRef = useRef<string>('');

  const activeStore = stores.find((s) => s.id === activeStoreId) || null;

  const loadStoresAndGlobals = useCallback(async () => {
    if (authLoading) return;
    await waitForDocumentVisible();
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
        'Nie udało się pobrać listy sklepów z bazy danych. Jeśli dopiero zaktualizowano aplikację, administrator musi opublikować nowe reguły dostępu.'
      );
      setStores([]);
    } finally {
      setDataLoading(false);
    }
  }, [authLoading, firebaseUser, isAdmin, isStoreAccount, assignedStoreId]);

  const loadStoreScopedData = useCallback(
    async (forceRefresh = false) => {
      const reqSeq = ++storeLoadSeqRef.current;

      if (!activeStore) {
        loadedStoreIdRef.current = '';
        setProducts([]);
        setStoreFormulas([]);
        setCanEditActiveStore(false);
        setStoreDataLoading(false);
        return;
      }

      const targetStoreId = activeStore.id;
      // Clear previous store's data immediately when switching stores so items can never mix
      if (loadedStoreIdRef.current !== targetStoreId) {
        setProducts([]);
        setStoreFormulas([]);
        setCanEditActiveStore(false);
      }

      setStoreDataLoading(true);
      try {
        const [prods, sFormulas, memberRec] = await Promise.all([
          listStoreProducts(targetStoreId, forceRefresh),
          listStoreFormulas(targetStoreId, forceRefresh),
          firebaseUser && !isAdmin
            ? getStoreMemberRecord(targetStoreId, firebaseUser.uid)
            : Promise.resolve(null),
        ]);
        // Discard stale response if user already switched to another store
        if (reqSeq !== storeLoadSeqRef.current) return;

        loadedStoreIdRef.current = targetStoreId;
        setProducts(prods);
        setStoreFormulas(sFormulas);
        setCanEditActiveStore(
          Boolean(
            firebaseUser &&
              (isAdmin ||
                (isStoreAccount &&
                  assignedStoreId === targetStoreId &&
                  (activeStore.ownerId === firebaseUser.uid || memberRec?.role === 'store')))
          )
        );
      } catch {
        if (reqSeq !== storeLoadSeqRef.current) return;
        setProducts([]);
        setStoreFormulas([]);
        setCanEditActiveStore(false);
      } finally {
        if (reqSeq === storeLoadSeqRef.current) {
          setStoreDataLoading(false);
        }
      }
    },
    [firebaseUser, activeStore, isAdmin, isStoreAccount, assignedStoreId]
  );

  useEffect(() => {
    void loadStoresAndGlobals();
  }, [loadStoresAndGlobals]);

  useEffect(() => {
    void loadStoreScopedData(false);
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
        setActiveTab('home');
        setProjectsModalOpen(false);
      }
      prevRoleRef.current = currentRole;
    }
  }, [isAdmin, isStoreAccount]);

  useEffect(() => {
    if (!helpModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setHelpModalOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [helpModalOpen]);

  const handleSelectStoreFromModal = (store: StoreRecord) => {
    persistSelectedStoreId(store.id);
    setActiveStoreId(store.id);
    setStorePickerOpen(false);
    setProjectsModalOpen(false);
    setActiveTab('home');
    setLoadedProject(null);
    setEditingCartItemId(null);
  };

  const handleAdminSwitchStore = (storeId: string) => {
    persistSelectedStoreId(storeId);
    setActiveStoreId(storeId);
    setProjectsModalOpen(false);
    setLoadedProject(null);
    setEditingCartItemId(null);
  };

  const handleForceRefreshStoreData = async () => {
    await Promise.all([loadStoresAndGlobals(), loadStoreScopedData(true)]);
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
    clearAllStoreCartsFromStorage();
    clearAllRecentSelectionsFromStorage();
    invalidateAllStoreCaches();
    setCartItems([]);
    setCartOrderNumber(undefined);
    setEditingCartItemId(null);
    setLoadedProject(null);
    setProjectsModalOpen(false);
    setAdminInboxOpen(false);
    setOpenAdminNotesCount(null);
    setProducts([]);
    setStoreFormulas([]);
    setCanEditActiveStore(false);
    setActiveTab('home');
    setDrawerOpen(false);
    const clearedDb = await clearFirestoreOfflineCacheOnLogout();
    if (clearedDb && typeof window !== 'undefined') {
      window.location.reload();
    }
  };

  // Sync client cart per active store so switching stores keeps orders strictly isolated
  useEffect(() => {
    if (!activeStoreId) {
      setCartItems([]);
      setCartOrderNumber(undefined);
      setEditingCartItemId(null);
      return;
    }
    setCartItems(loadStoreCartFromStorage(activeStoreId));
    setCartOrderNumber(undefined);
    setEditingCartItemId(null);
  }, [activeStoreId]);

  const handleAddProjectToCart = useCallback(
    (item: CartProjectItem) => {
      const replaceId = editingCartItemId;
      setCartItems((prev) => {
        const next =
          replaceId && prev.some((it) => it.id === replaceId)
            ? prev.map((it) => (it.id === replaceId ? item : it))
            : [...prev, item];
        if (activeStoreId) saveStoreCartToStorage(activeStoreId, next);
        return next;
      });
      if (replaceId) {
        setEditingCartItemId(null);
      }
    },
    [activeStoreId, editingCartItemId]
  );

  const handleUpdateCartLabel = useCallback(
    (itemId: string, label: string) => {
      setCartItems((prev) => {
        const next = prev.map((it) => (it.id === itemId ? { ...it, label } : it));
        if (activeStoreId) saveStoreCartToStorage(activeStoreId, next);
        return next;
      });
    },
    [activeStoreId]
  );

  const handleRemoveCartItem = useCallback(
    (itemId: string) => {
      setCartItems((prev) => {
        const next = prev.filter((it) => it.id !== itemId);
        if (activeStoreId) saveStoreCartToStorage(activeStoreId, next);
        return next;
      });
      setEditingCartItemId((prev) => (prev === itemId ? null : prev));
    },
    [activeStoreId]
  );

  const handleDuplicateCartItem = useCallback(
    (itemId: string) => {
      setCartItems((prev) => {
        const source = prev.find((it) => it.id === itemId);
        if (!source) return prev;
        const next = [...prev, duplicateCartProjectItem(source)];
        if (activeStoreId) saveStoreCartToStorage(activeStoreId, next);
        return next;
      });
    },
    [activeStoreId]
  );

  const handleEditCartItem = useCallback(
    (item: CartProjectItem) => {
      if (!activeStore) return;
      const targetService: TailoringServiceId =
        item.kind === 'niestandardowa'
          ? 'usluga_niestandardowa'
          : item.kind === 'poszewka'
            ? 'poszewka_na_suwak'
            : item.kind === 'skracanie'
              ? 'skracanie_gotowca'
              : 'szycie_zaslon';

      const fd = item.editDraft ? { ...item.editDraft } : {
        tryb: item.kind,
        kierunekSkracania: item.shorteningSide || 'dol',
        uwagiKrawcowej: item.seamstressNotes || '',
        iloscZamowienia: item.quantity || 1,
      };

      const syntheticProject: SavedProjectRecord = {
        id: `cart_edit_${item.id}`,
        storeId: activeStore.id,
        orderNumber: cartOrderNumber || '000000',
        type: item.type,
        style: item.style,
        storeName: `${activeStore.numer} ${activeStore.nazwa}`,
        status: 'active',
        formData: fd,
        lineItems: item.lineItems.map((li) => ({
          referencja: li.referencja || '—',
          opis: li.opis,
          cena: li.cenaJednostkowa,
          ilosc: `${li.ilosc} ${li.jednostka}`,
          suma: li.suma,
        })),
        totalAmount: item.totalAmount,
        createdBy: firebaseUser?.uid || 'kiosk',
      };

      // Keep original item intact in cart until the updated version is actually re-added
      setEditingCartItemId(item.id);
      setCartModalOpen(false);
      setActiveService(targetService);
      setLoadedProject(syntheticProject);
      setActiveTab('calculator');
    },
    [activeStore, cartOrderNumber, firebaseUser?.uid]
  );

  const handleClearCart = useCallback(() => {
    setCartItems([]);
    setCartOrderNumber(undefined);
    setEditingCartItemId(null);
    if (activeStoreId) saveStoreCartToStorage(activeStoreId, []);
  }, [activeStoreId]);

  // Initial auth splash
  if (authLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-center space-y-3">
          <img src="./ico-192.png" alt="Szycie+" className="w-12 h-12 mx-auto rounded-xl" />
          <div className="text-sm font-medium text-slate-600">Łączenie z bazą danych...</div>
        </div>
      </div>
    );
  }

  const isAuthenticated = Boolean(firebaseUser || isAdmin || isStoreAccount);
  const loggedInLabel = isAdmin
    ? profile?.displayName || firebaseUser?.email || 'Administrator'
    : profile?.displayName || (activeStore ? `Sklep ${activeStore.numer}` : firebaseUser?.email || 'Zalogowano');
  const canManageActiveStore = Boolean(firebaseUser && (isAdmin || canEditActiveStore));
  const isCalculatorWideLayout = activeTab === 'calculator' && Boolean(activeStore);

  const handleSelectService = (serviceId: TailoringServiceId) => {
    setEditingCartItemId(null);
    setActiveService(serviceId);
    setActiveTab('calculator');
  };

  return (
    <div
      className={`min-h-screen bg-slate-50 flex flex-col print:h-auto print:overflow-visible ${
        isCalculatorWideLayout ? 'lg:h-screen lg:overflow-hidden' : ''
      }`}
    >
      <OfflineIndicator />
      <PWAUpdatePrompt />

      {/* Top Bar */}
      <header className="no-print sticky top-0 z-30 h-12 bg-white border-b border-slate-200 px-2.5 sm:px-4 flex items-center justify-between gap-1.5 sm:gap-3 shrink-0">
        <div className="flex items-center gap-1.5 sm:gap-3 min-w-0 flex-1">
          <button
            type="button"
            onClick={() => setDrawerOpen((v) => !v)}
            className="min-w-[34px] min-h-[34px] sm:min-w-[36px] sm:min-h-[36px] flex items-center justify-center text-slate-600 hover:bg-slate-100 rounded-lg shrink-0 transition-colors"
            title="Otwórz menu nawigacji"
            aria-label="Otwórz menu usług"
          >
            {drawerOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('home')}
            className="flex items-center gap-1.5 sm:gap-2 shrink-0 rounded-lg py-0.5 pr-0.5 sm:pr-1 hover:opacity-85 transition-opacity"
            title="Przejdź do menu usług"
          >
            <img src="./ico-192.png" alt="Szycie+" className="w-7 h-7 rounded-lg shrink-0" />
            <span className="hidden min-[400px]:inline font-display font-bold text-sm sm:text-base text-slate-900 tracking-tight whitespace-nowrap">
              Szycie+
            </span>
          </button>

          {/* Mobile Active Store right next to the app icon & name */}
          {isAdmin && stores.length > 0 ? (
            <div className="flex sm:hidden items-center min-w-0 flex-1">
              <select
                value={activeStore?.id || ''}
                onChange={(e) => handleAdminSwitchStore(e.target.value)}
                aria-label="Wybierz sklep"
                className="max-w-full min-w-0 text-[11px] font-semibold text-slate-800 bg-slate-50 border border-slate-200 rounded-lg px-1.5 py-1 truncate focus:outline-none focus:border-emerald-600"
              >
                {stores.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.numer} {s.nazwa}
                  </option>
                ))}
              </select>
            </div>
          ) : isStoreAccount && activeStore ? (
            <div className="flex sm:hidden items-center min-w-0 flex-1">
              <span className="text-[11px] font-semibold text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg px-2 py-1 truncate">
                {activeStore.numer} {activeStore.nazwa}
              </span>
            </div>
          ) : activeStore ? (
            <button
              type="button"
              onClick={() => setStorePickerOpen(true)}
              className="flex sm:hidden items-center gap-1 min-w-0 max-w-full px-2 py-1 text-[11px] font-semibold text-slate-800 bg-slate-50 hover:bg-emerald-50 hover:text-emerald-900 border border-slate-200 rounded-lg transition-colors"
              title="Kliknij, aby zmienić sklep"
            >
              <span className="truncate">
                {activeStore.numer} {activeStore.nazwa}
              </span>
              <ArrowLeftRight className="w-3 h-3 text-emerald-700 shrink-0" />
            </button>
          ) : null}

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
            <div className="hidden sm:flex items-center gap-2 pl-3 ml-1 border-l border-slate-200 min-w-0">
              <Building2 className="w-4 h-4 text-slate-400 shrink-0" />
              <span className="text-xs font-semibold text-slate-800 truncate max-w-[220px]">
                {activeStore.numer} {activeStore.nazwa}
              </span>
              <button
                type="button"
                onClick={() => setStorePickerOpen(true)}
                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-600 hover:text-emerald-800 hover:bg-emerald-50 border border-slate-200 rounded-md transition-colors whitespace-nowrap shrink-0"
              >
                <ArrowLeftRight className="w-3 h-3" />
                <span>Zmień sklep</span>
              </button>
            </div>
          ) : null}
        </div>

        {/* Right utility controls */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <PWAInstallButton />
          {activeStore && (
            <>
              <button
                type="button"
                onClick={() => setCartModalOpen(true)}
                className={`relative inline-flex items-center justify-center w-9 h-9 sm:w-8 sm:h-8 border rounded-lg transition-colors ${
                  cartItems.length > 0
                    ? 'text-white bg-emerald-700 hover:bg-emerald-800 border-emerald-700'
                    : 'text-slate-600 hover:text-emerald-800 hover:bg-emerald-50 border-slate-200'
                }`}
                title={
                  cartItems.length > 0
                    ? `Koszyk klienta (${cartItems.length} poz.)`
                    : 'Koszyk klienta — łącz kilka projektów w jedno zlecenie'
                }
                aria-label="Koszyk zlecenia klienta"
              >
                <ShoppingCart className="w-4 h-4" />
                {cartItems.length > 0 && (
                  <span className="absolute -top-1.5 -right-1.5 min-w-[17px] h-[17px] px-1 rounded-full bg-slate-900 text-white text-[10px] font-mono-num font-bold flex items-center justify-center leading-none border border-white">
                    {cartItems.length}
                  </span>
                )}
              </button>
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => setAdminInboxOpen(true)}
                  className="relative inline-flex items-center justify-center w-9 h-9 sm:w-8 sm:h-8 text-amber-700 hover:text-amber-950 hover:bg-amber-50 border border-amber-200 hover:border-amber-300 rounded-lg transition-colors"
                  title="Skrzynka uwag od wszystkich sklepów"
                  aria-label="Skrzynka uwag od sklepów"
                >
                  <MessageSquareWarning className="w-4 h-4" />
                  {openAdminNotesCount !== null && openAdminNotesCount > 0 && (
                    <span className="absolute -top-1.5 -right-1.5 min-w-[17px] h-[17px] px-1 rounded-full bg-amber-600 text-white text-[10px] font-mono-num font-bold flex items-center justify-center leading-none border border-white">
                      {openAdminNotesCount}
                    </span>
                  )}
                </button>
              )}
              {canManageActiveStore && (
                <button
                  type="button"
                  onClick={() => setProjectsModalOpen(true)}
                  className="inline-flex items-center justify-center w-9 h-9 sm:w-8 sm:h-8 text-emerald-700 hover:text-emerald-900 hover:bg-emerald-50 border border-slate-200 hover:border-emerald-300 rounded-lg transition-colors"
                  title={`Zapisane projekty — Sklep ${activeStore.numer} ${activeStore.nazwa}`}
                  aria-label="Zapisane projekty sklepu"
                >
                  <FolderOpen className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                disabled={storeDataLoading}
                onClick={() => void handleForceRefreshStoreData()}
                className="hidden sm:inline-flex items-center justify-center w-8 h-8 text-slate-600 hover:text-emerald-800 hover:bg-emerald-50 disabled:opacity-50 border border-slate-200 rounded-lg transition-colors"
                title="Odśwież cennik, katalog i wzory bezpośrednio z bazy danych"
                aria-label="Odśwież dane sklepu z bazy"
              >
                <RefreshCw className={`w-4 h-4 ${storeDataLoading ? 'animate-spin text-emerald-700' : ''}`} />
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => setHelpModalOpen(true)}
            className="hidden sm:inline-flex items-center justify-center w-8 h-8 text-slate-600 hover:text-emerald-800 hover:bg-emerald-50 border border-slate-200 rounded-lg transition-colors"
            title="Pomoc i instrukcja obsługi"
            aria-label="Pomoc"
          >
            <HelpCircle className="w-4 h-4" />
          </button>
          {isAuthenticated ? (
            <>
              <div
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] sm:text-xs font-semibold shrink-0 ${
                  isAdmin
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-slate-50 border-slate-200 text-slate-700'
                }`}
                title={`Zalogowano jako: ${loggedInLabel}`}
              >
                <ShieldCheck
                  className={`w-3.5 h-3.5 shrink-0 ${isAdmin ? 'text-emerald-700' : 'text-slate-500'}`}
                />
                <span className="md:hidden">{isAdmin ? 'Admin' : activeStore?.numer || 'Konto'}</span>
                <span className="hidden md:inline max-w-[160px] truncate">{loggedInLabel}</span>
              </div>
              <button
                type="button"
                onClick={() => void handleLogout()}
                className="inline-flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:text-rose-700 hover:bg-rose-50 border border-slate-200 hover:border-rose-200 rounded-lg whitespace-nowrap transition-colors"
                title="Wyloguj się"
                aria-label="Wyloguj się"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Wyloguj</span>
              </button>
            </>
          ) : authLoading ? null : (
            <button
              type="button"
              onClick={() => {
                clearAuthError();
                setLoginModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>Zaloguj</span>
            </button>
          )}
        </div>
      </header>

      <div className="app-workspace-shell flex-1 flex min-h-0">
        {/* On-demand slide-over navigation drawer (never takes permanent screen width) */}
        <AppSidebar
          activeTab={activeTab}
          activeService={activeService}
          activeStore={activeStore}
          canManageActiveStore={canManageActiveStore}
          isStoreAccount={isStoreAccount}
          isAdmin={isAdmin}
          open={drawerOpen}
          onClose={() => setDrawerOpen(false)}
          onSelectService={handleSelectService}
          onSelectTab={setActiveTab}
          onOpenProjects={() => setProjectsModalOpen(true)}
          onOpenAdminInbox={isAdmin ? () => setAdminInboxOpen(true) : undefined}
          onRefreshStoreData={() => void handleForceRefreshStoreData()}
          refreshingStoreData={storeDataLoading}
          onOpenHelp={() => setHelpModalOpen(true)}
          isAuthenticated={isAuthenticated}
          userLabel={loggedInLabel}
          onLogout={() => void handleLogout()}
        />

        {/* Main Content Canvas */}
        <main
          className={`flex-1 min-w-0 w-full ${
            isCalculatorWideLayout
              ? 'p-3 lg:px-4 lg:py-2.5 lg:h-[calc(100vh-3rem)] lg:overflow-hidden flex flex-col print:p-0 print:h-auto print:overflow-visible'
              : 'px-3.5 py-3 sm:px-6 sm:py-5 lg:px-8 lg:py-5 max-w-7xl mx-auto'
          }`}
        >
          {dataError && (
            <div className="mb-6 bg-amber-50 border border-amber-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 text-sm text-amber-950">
              <span>{dataError}</span>
              {!isAuthenticated && (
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

          <ErrorBoundary
            fallbackMode="section"
            resetKey={`${activeTab}_${activeService}_${activeStoreId || ''}`}
            title="Nie udało się wyświetlić tego widoku"
          >
          {activeTab === 'admin' && isAdmin && firebaseUser ? (
            <Suspense
              fallback={
                <div className="p-8 text-center text-sm text-slate-500">
                  Ładowanie panelu administratora...
                </div>
              }
            >
              <StoresAndUsersPanel
                stores={stores}
                globalFormulas={globalFormulas}
                adminUid={firebaseUser.uid}
                onOpenAdminInbox={() => setAdminInboxOpen(true)}
                onRefreshAll={async () => {
                  await loadStoresAndGlobals();
                  await loadStoreScopedData(true);
                }}
              />
            </Suspense>
          ) : !activeStore ? (
            <div className="max-w-lg mx-auto mt-10 bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-4">
              <Building2 className="w-10 h-10 text-emerald-700 mx-auto" />
              {dataLoading ? (
                <p className="text-sm text-slate-600">Wczytywanie sklepów z bazy danych...</p>
              ) : isAdmin ? (
                <>
                  <h2 className="text-lg font-bold text-slate-900">
                    Baza danych jest gotowa — zainicjalizuj sklepy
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
          ) : activeTab === 'home' ? (
            <ServiceHubView
              store={activeStore}
              canManageActiveStore={canManageActiveStore}
              isStoreAccount={isStoreAccount}
              isAdmin={isAdmin}
              onSelectService={handleSelectService}
              onSelectTab={setActiveTab}
              onOpenProjects={() => setProjectsModalOpen(true)}
            />
          ) : activeTab === 'calculator' && activeService === 'poszewka_na_suwak' ? (
            <Suspense
              fallback={
                <div className="p-8 text-center text-sm text-slate-500">
                  Ładowanie kalkulatora poszewki...
                </div>
              }
            >
              <PillowcaseWorkspace
                key={`pillow_${activeStore.id}`}
                store={activeStore}
                products={products}
                catalogLoading={storeDataLoading}
                uid={firebaseUser?.uid || null}
                isAdmin={isAdmin}
                canSaveProjects={canManageActiveStore}
                canManageProjects={canManageActiveStore}
                onBackToMenu={() => setActiveTab('home')}
                onRequestLogin={() => {
                  clearAuthError();
                  setLoginModalOpen(true);
                }}
                loadedProject={loadedProject}
                onClearLoadedProject={() => setLoadedProject(null)}
                onAddToCart={handleAddProjectToCart}
                onOpenCart={() => setCartModalOpen(true)}
              />
            </Suspense>
          ) : activeTab === 'calculator' && activeService === 'usluga_niestandardowa' ? (
            <Suspense
              fallback={
                <div className="p-8 text-center text-sm text-slate-500">
                  Ładowanie usługi niestandardowej...
                </div>
              }
            >
              <CustomServiceWorkspace
                key={`custom_${activeStore.id}`}
                store={activeStore}
                products={products}
                catalogLoading={storeDataLoading}
                uid={firebaseUser?.uid || null}
                isAdmin={isAdmin}
                canSaveProjects={canManageActiveStore}
                canManageProjects={canManageActiveStore}
                onBackToMenu={() => setActiveTab('home')}
                onRequestLogin={() => {
                  clearAuthError();
                  setLoginModalOpen(true);
                }}
                loadedProject={loadedProject}
                onClearLoadedProject={() => setLoadedProject(null)}
                onAddToCart={handleAddProjectToCart}
                onOpenCart={() => setCartModalOpen(true)}
              />
            </Suspense>
          ) : activeTab === 'calculator' ? (
            <Suspense
              fallback={
                <div className="p-8 text-center text-sm text-slate-500">
                  Ładowanie kalkulatora szycia...
                </div>
              }
            >
              <CalculatorWorkspace
                key={activeStore.id}
                store={activeStore}
                products={products}
                globalFormulas={globalFormulas}
                storeFormulas={storeFormulas}
                catalogLoading={storeDataLoading}
                uid={firebaseUser?.uid || null}
                isAdmin={isAdmin}
                canSaveProjects={canManageActiveStore}
                canManageProjects={canManageActiveStore}
                activeService={activeService}
                onSelectService={handleSelectService}
                onBackToMenu={() => setActiveTab('home')}
                onRequestLogin={() => {
                  clearAuthError();
                  setLoginModalOpen(true);
                }}
                loadedProject={loadedProject}
                onClearLoadedProject={() => setLoadedProject(null)}
                onAddToCart={handleAddProjectToCart}
                onOpenCart={() => setCartModalOpen(true)}
              />
            </Suspense>
          ) : activeTab === 'products' && canManageActiveStore && firebaseUser ? (
            <Suspense
              fallback={
                <div className="p-8 text-center text-sm text-slate-500">
                  Ładowanie katalogu produktów...
                </div>
              }
            >
              <ProductCatalogPanel
                key={activeStore.id}
                store={activeStore}
                products={products}
                globalFormulas={globalFormulas}
                storeFormulas={storeFormulas}
                uid={firebaseUser.uid}
                isAdmin={isAdmin}
                canEdit={canEditActiveStore}
                onRefreshProducts={() => loadStoreScopedData(true)}
              />
            </Suspense>
          ) : activeTab === 'formulas' && canManageActiveStore && firebaseUser ? (
            <Suspense
              fallback={
                <div className="p-8 text-center text-sm text-slate-500">
                  Ładowanie konfiguratora wzorów...
                </div>
              }
            >
              <FormulaConfiguratorPanel
                key={activeStore.id}
                store={activeStore}
                globalFormulas={globalFormulas}
                storeFormulas={storeFormulas}
                uid={firebaseUser.uid}
                isAdmin={isAdmin}
                canEdit={canEditActiveStore}
                onRefreshFormulas={async () => {
                  await loadStoresAndGlobals();
                  await loadStoreScopedData(true);
                }}
              />
            </Suspense>
          ) : (
            <ServiceHubView
              store={activeStore}
              canManageActiveStore={canManageActiveStore}
              isStoreAccount={isStoreAccount}
              isAdmin={isAdmin}
              onSelectService={handleSelectService}
              onSelectTab={setActiveTab}
              onOpenProjects={() => setProjectsModalOpen(true)}
            />
          )}
          </ErrorBoundary>
        </main>
      </div>

      {/* Store Picker Modal (shown automatically on first launch for non-logged-in users) */}
      {storePickerOpen && !isStoreAccount && !loginModalOpen && (
        <StorePickerModal
          stores={stores}
          selectedStoreId={activeStoreId}
          loading={dataLoading}
          canClose={Boolean(activeStore)}
          isAuthenticated={isAuthenticated}
          userLabel={loggedInLabel}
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

      {/* Saved Projects Modal (authenticated store staff & admin only) */}
      {projectsModalOpen && activeStore && canManageActiveStore && (
        <ErrorBoundary
          fallbackMode="modal"
          title="Nie udało się otworzyć zapisanych projektów"
          onReset={() => setProjectsModalOpen(false)}
        >
        <Suspense fallback={null}>
          <SavedProjectsModal
            key={activeStore.id}
            store={activeStore}
            products={products}
            uid={firebaseUser?.uid || null}
            isAdmin={isAdmin}
            canManage={canManageActiveStore}
            onClose={() => setProjectsModalOpen(false)}
            onLoadProject={(proj) => {
              if (isSavedCartProject(proj)) {
                const restored = restoreCartFromSavedProject(proj);
                setCartItems(restored);
                if (activeStoreId) saveStoreCartToStorage(activeStoreId, restored);
                setCartOrderNumber(proj.orderNumber);
                setCartModalOpen(true);
                return;
              }
              const targetService: TailoringServiceId =
                proj.formData?.tryb === 'niestandardowa'
                  ? 'usluga_niestandardowa'
                  : proj.formData?.tryb === 'poszewka'
                    ? 'poszewka_na_suwak'
                    : proj.formData?.tryb === 'skracanie'
                      ? 'skracanie_gotowca'
                      : 'szycie_zaslon';
              setActiveService(targetService);
              setLoadedProject(proj);
              setActiveTab('calculator');
            }}
          />
        </Suspense>
        </ErrorBoundary>
      )}

      {/* Client Multi-Project Cart Modal */}
      {cartModalOpen && activeStore && (
        <ErrorBoundary
          fallbackMode="modal"
          title="Nie udało się otworzyć koszyka klienta"
          onReset={() => setCartModalOpen(false)}
        >
        <Suspense fallback={null}>
          <ClientCartModal
            store={activeStore}
            items={cartItems}
            initialOrderNumber={cartOrderNumber}
            uid={firebaseUser?.uid || null}
            isAdmin={isAdmin}
            canManageProjects={canManageActiveStore}
            onUpdateLabel={handleUpdateCartLabel}
            onDuplicateItem={handleDuplicateCartItem}
            onEditItem={handleEditCartItem}
            onRemoveItem={handleRemoveCartItem}
            onClearCart={handleClearCart}
            onOrderNumberChange={setCartOrderNumber}
            onAddAnotherProject={() => {
              setCartModalOpen(false);
              if (activeTab !== 'calculator') {
                setActiveTab('home');
              }
            }}
            onRequestLogin={() => {
              setCartModalOpen(false);
              clearAuthError();
              setLoginModalOpen(true);
            }}
            onClose={() => setCartModalOpen(false)}
          />
        </Suspense>
        </ErrorBoundary>
      )}

      {/* Admin Notes Inbox Modal (all stores aggregated) */}
      {adminInboxOpen && isAdmin && (
        <ErrorBoundary
          fallbackMode="modal"
          title="Nie udało się otworzyć skrzynki uwag"
          onReset={() => setAdminInboxOpen(false)}
        >
        <Suspense fallback={null}>
          <AdminNotesInboxModal
            stores={stores}
            activeStoreId={activeStoreId}
            onNotesCountChange={setOpenAdminNotesCount}
            onJumpToStoreNote={(targetStoreId, targetService) => {
              if (targetStoreId !== activeStoreId) {
                handleAdminSwitchStore(targetStoreId);
              }
              setActiveService(targetService);
              setActiveTab('calculator');
            }}
            onClose={() => setAdminInboxOpen(false)}
          />
        </Suspense>
        </ErrorBoundary>
      )}

      {/* Print-Only Collective Cart Sheet (isolated via body.printing-cart) */}
      {activeStore && cartItems.length > 0 && (
        <PrintableCartSheet
          store={activeStore}
          orderNumber={cartOrderNumber}
          projects={cartItems}
        />
      )}

      {/* Help Modal (opened via top-right ? icon without losing calculator state) */}
      {helpModalOpen && (
        <div
          className="no-print fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4"
          onClick={() => setHelpModalOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="help-modal-title"
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-4xl max-h-[85vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between bg-slate-50/70 shrink-0">
              <div className="flex items-center gap-2">
                <HelpCircle className="w-4 h-4 text-emerald-700" />
                <span id="help-modal-title" className="text-sm font-semibold text-slate-900">
                  Pomoc i instrukcja obsługi
                </span>
              </div>
              <button
                type="button"
                onClick={() => setHelpModalOpen(false)}
                className="min-w-[40px] min-h-[40px] flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 rounded-lg transition-colors"
                aria-label="Zamknij pomoc"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 sm:p-6 overflow-y-auto flex-1">
              <Suspense
                fallback={
                  <div className="py-10 text-center text-sm text-slate-500">
                    Ładowanie instrukcji...
                  </div>
                }
              >
                <HelpView />
              </Suspense>
            </div>
          </div>
        </div>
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
