import { useEffect, useRef } from 'react';
import {
  Building2,
  FolderOpen,
  HelpCircle,
  LayoutGrid,
  LogOut,
  MessageSquareWarning,
  Package,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import {
  SERVICE_GROUPS,
  TAILORING_SERVICES,
  type TailoringServiceId,
} from '../data/serviceRegistry';
import type { StoreRecord } from '../types/domain';
import { ServiceIcon } from './ServiceIcons';
import { useModalFocusTrap } from '../hooks/useModalFocusTrap';

export type AppSectionTab = 'home' | 'calculator' | 'products' | 'formulas' | 'admin';

interface AppSidebarProps {
  activeTab: AppSectionTab;
  activeService: TailoringServiceId;
  activeStore: StoreRecord | null;
  canManageActiveStore: boolean;
  isStoreAccount: boolean;
  isAdmin: boolean;
  open: boolean;
  onClose: () => void;
  onSelectService: (serviceId: TailoringServiceId) => void;
  onSelectTab: (tab: AppSectionTab) => void;
  onOpenProjects: () => void;
  onOpenAdminInbox?: () => void;
  onRefreshStoreData?: () => void;
  refreshingStoreData?: boolean;
  onOpenHelp?: () => void;
  isAuthenticated?: boolean;
  userLabel?: string | null;
  onLogout?: () => void;
}

/**
 * On-demand slide-over navigation drawer (hidden by default so calculators get 100% screen width).
 * Accessible anytime from the top-left Menu button on both desktop and mobile.
 */
export function AppSidebar({
  activeTab,
  activeService,
  activeStore,
  canManageActiveStore,
  isStoreAccount,
  isAdmin,
  open,
  onClose,
  onSelectService,
  onSelectTab,
  onOpenProjects,
  onOpenAdminInbox,
  onRefreshStoreData,
  refreshingStoreData = false,
  onOpenHelp,
  isAuthenticated = false,
  userLabel,
  onLogout,
}: AppSidebarProps) {
  const drawerRef = useRef<HTMLElement | null>(null);
  useModalFocusTrap(drawerRef, open);
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const managementItems: Array<{
    id: AppSectionTab;
    label: string;
    icon: typeof Package;
    visible: boolean;
  }> = [
    {
      id: 'products',
      label: isStoreAccount ? 'Panel sklepu' : 'Katalog produktów',
      icon: Package,
      visible: Boolean(activeStore && canManageActiveStore),
    },
    {
      id: 'formulas',
      label: 'Konfigurator wzorów',
      icon: SlidersHorizontal,
      visible: Boolean(activeStore && canManageActiveStore),
    },
    {
      id: 'admin',
      label: 'Sklepy i dostępy',
      icon: Building2,
      visible: isAdmin,
    },
  ];

  const visibleManagementItems = managementItems.filter((item) => item.visible);
  const showOrdersSection = Boolean(activeStore && canManageActiveStore);

  return (
    <div
      className="no-print fixed inset-0 z-50 flex"
      role="dialog"
      aria-modal="true"
      aria-label="Menu nawigacji"
    >
      <div
        className="fixed inset-0 bg-slate-900/40 backdrop-blur-[1px]"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        ref={drawerRef}
        className="relative z-10 w-72 max-w-[85vw] bg-white h-full shadow-2xl border-r border-slate-200 flex flex-col"
      >
        <div className="h-12 px-3.5 border-b border-slate-200 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <img src="./ico-192.png" alt="Szycie+" className="w-6 h-6 rounded-md" />
            <span className="font-display font-bold text-sm text-slate-900">Menu usług</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[40px] min-h-[40px] flex items-center justify-center text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-lg transition-colors"
            aria-label="Zamknij menu"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-2.5 py-3 space-y-4" aria-label="Menu główne">
          {/* Start Screen / All Services Hub shortcut */}
          <div className="pb-2 border-b border-slate-100">
            <button
              type="button"
              onClick={() => {
                onSelectTab('home');
                onClose();
              }}
              className={`w-full min-h-[40px] flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[13px] transition-colors whitespace-nowrap ${
                activeTab === 'home'
                  ? 'bg-emerald-50 text-emerald-950 font-semibold'
                  : 'text-slate-700 hover:bg-slate-50 hover:text-slate-900 font-medium'
              }`}
            >
              <LayoutGrid
                className={`w-4 h-4 shrink-0 ${
                  activeTab === 'home' ? 'text-emerald-700' : 'text-slate-400'
                }`}
              />
              <span className="truncate">Menu usług</span>
            </button>
          </div>

          {/* Tailoring Services grouped by category */}
          {SERVICE_GROUPS.map((group) => {
            const groupServices = TAILORING_SERVICES.filter((s) => s.group === group.id);
            if (groupServices.length === 0) return null;

            return (
              <div key={group.id} className="space-y-1">
                <div className="px-2.5 pb-1 text-[11px] font-semibold text-slate-400 tracking-tight">
                  {SERVICE_GROUPS.length === 1 ? 'Usługi krawieckie' : group.label}
                </div>

                {groupServices.map((svc) => {
                  const active = activeTab === 'calculator' && activeService === svc.id;
                  return (
                    <button
                      key={svc.id}
                      type="button"
                      onClick={() => {
                        onSelectService(svc.id);
                        onClose();
                      }}
                      className={`w-full min-h-[42px] flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-left transition-colors ${
                        active
                          ? 'bg-emerald-50 text-emerald-900'
                          : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                      }`}
                    >
                      <ServiceIcon
                        name={svc.icon}
                        className={`w-4 h-4 shrink-0 ${
                          active ? 'text-emerald-700' : 'text-slate-400'
                        }`}
                      />
                      <span className="min-w-0 flex-1">
                        <span
                          className={`block text-[13px] leading-tight truncate ${
                            active ? 'font-semibold text-emerald-950' : 'font-medium text-slate-800'
                          }`}
                        >
                          {svc.label}
                        </span>
                        <span className="block text-[11px] text-slate-500 leading-tight truncate mt-0.5">
                          {svc.subtitle}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            );
          })}

          {/* Orders / Saved projects section */}
          {showOrdersSection && (
            <div className="pt-3 border-t border-slate-100 space-y-1">
              <div className="px-2.5 pb-1 text-[11px] font-semibold text-slate-400 tracking-tight">
                Zlecenia
              </div>
              <button
                type="button"
                onClick={() => {
                  onOpenProjects();
                  onClose();
                }}
                className="w-full min-h-[40px] flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[13px] font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition-colors whitespace-nowrap"
              >
                <FolderOpen className="w-4 h-4 shrink-0 text-slate-400" />
                <span className="truncate">Zapisane projekty</span>
              </button>
            </div>
          )}

          {/* Store Management & Admin section */}
          {visibleManagementItems.length > 0 && (
            <div className="pt-3 border-t border-slate-100 space-y-1">
              <div className="px-2.5 pb-1 text-[11px] font-semibold text-slate-400 tracking-tight">
                Zarządzanie
              </div>
              {visibleManagementItems.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onSelectTab(item.id);
                      onClose();
                    }}
                    className={`w-full min-h-[40px] flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[13px] transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-emerald-50 text-emerald-950 font-semibold'
                        : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900 font-medium'
                    }`}
                  >
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        active ? 'text-emerald-700' : 'text-slate-400'
                      }`}
                    />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
              {isAdmin && onOpenAdminInbox && (
                <button
                  type="button"
                  onClick={() => {
                    onOpenAdminInbox();
                    onClose();
                  }}
                  className="w-full min-h-[40px] flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[13px] font-medium text-amber-900 hover:bg-amber-50 transition-colors whitespace-nowrap"
                >
                  <MessageSquareWarning className="w-4 h-4 shrink-0 text-amber-600" />
                  <span className="truncate">Skrzynka uwag</span>
                </button>
              )}
            </div>
          )}

          {/* Utility shortcuts (especially helpful on compact mobile screens) */}
          {(onRefreshStoreData || onOpenHelp) && (
            <div className="pt-3 border-t border-slate-100 space-y-1">
              <div className="px-2.5 pb-1 text-[11px] font-semibold text-slate-500 tracking-tight">
                Narzędzia
              </div>
              {activeStore && onRefreshStoreData && (
                <button
                  type="button"
                  disabled={refreshingStoreData}
                  onClick={() => {
                    onRefreshStoreData();
                    onClose();
                  }}
                  className="w-full min-h-[42px] flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[13px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap"
                >
                  <RefreshCw
                    className={`w-4 h-4 shrink-0 text-slate-500 ${
                      refreshingStoreData ? 'animate-spin text-emerald-700' : ''
                    }`}
                  />
                  <span className="truncate">Odśwież cennik z bazy</span>
                </button>
              )}
              {onOpenHelp && (
                <button
                  type="button"
                  onClick={() => {
                    onOpenHelp();
                    onClose();
                  }}
                  className="w-full min-h-[42px] flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[13px] font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap"
                >
                  <HelpCircle className="w-4 h-4 shrink-0 text-slate-500" />
                  <span className="truncate">Pomoc i instrukcja</span>
                </button>
              )}
            </div>
          )}
        </nav>

        {(activeStore || isAuthenticated) && (
          <div className="px-3.5 py-3 border-t border-slate-100 bg-slate-50/80 text-xs text-slate-600 shrink-0 space-y-2">
            {activeStore && (
              <div className="truncate">
                Aktywny sklep:{' '}
                <span className="font-semibold text-slate-900">
                  {activeStore.numer} {activeStore.nazwa}
                </span>
              </div>
            )}
            {isAuthenticated && (
              <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-200/70">
                <div className="flex items-center gap-1.5 min-w-0">
                  <ShieldCheck
                    className={`w-4 h-4 shrink-0 ${isAdmin ? 'text-emerald-700' : 'text-slate-500'}`}
                  />
                  <span className="font-semibold text-slate-800 truncate">
                    {isAdmin
                      ? `Admin${userLabel ? ` · ${userLabel}` : ''}`
                      : userLabel || 'Zalogowano'}
                  </span>
                </div>
                {onLogout && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onLogout();
                    }}
                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:text-rose-700 hover:bg-rose-50 border border-slate-200 rounded-md transition-colors shrink-0"
                  >
                    <LogOut className="w-3 h-3" />
                    <span>Wyloguj</span>
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </aside>
    </div>
  );
}

interface MobileServiceBarProps {
  activeService: TailoringServiceId;
  onSelectService: (serviceId: TailoringServiceId) => void;
}

/**
 * Compact, horizontally scrollable single-line service selector for mobile & tablet (< lg).
 */
export function MobileServiceBar({ activeService, onSelectService }: MobileServiceBarProps) {
  return (
    <div className="no-print lg:hidden bg-white border-b border-slate-200 px-3 py-2">
      <div
        className="flex items-center gap-1.5 overflow-x-auto no-scrollbar"
        role="tablist"
        aria-label="Usługi krawieckie"
      >
        {TAILORING_SERVICES.map((svc) => {
          const active = activeService === svc.id;
          return (
            <button
              key={svc.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onSelectService(svc.id)}
              className={`min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-emerald-700 text-white border-emerald-700'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              <ServiceIcon
                name={svc.icon}
                className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-white' : 'text-slate-500'}`}
              />
              <span>{svc.shortLabel}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
