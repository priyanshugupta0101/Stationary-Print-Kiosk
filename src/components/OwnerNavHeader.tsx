import React, { useState, useRef, useEffect } from 'react';
import {
  Printer,
  History,
  TrendingUp,
  Settings,
  LogOut,
  ChevronDown,
  Check,
  SlidersHorizontal,
  ExternalLink,
  Copy,
  Store,
  Keyboard,
} from 'lucide-react';
import type { ShopPrinterDevice, PrintStationStatus } from '../types';
import { PRINTER_TYPE_LABELS } from '../utils/printerDefaults';
import { soundEffects } from '../utils/soundEffects';

export type OwnerPanelTab = 'desk' | 'history' | 'analytics' | 'settings';

interface OwnerNavHeaderProps {
  activeTab: OwnerPanelTab;
  onSelectTab: (tab: OwnerPanelTab) => void;
  pendingCount: number;
  onLogout?: () => void;
  printers?: ShopPrinterDevice[];
  selectedPrinterId?: string;
  onSelectPrinter?: (printerId: string) => void;
  printStationStatus?: PrintStationStatus;
  onManagePrinters?: () => void;
  shopName?: string;
  shopSlug?: string;
  children?: React.ReactNode;
}

export const OwnerNavHeader: React.FC<OwnerNavHeaderProps> = ({
  activeTab,
  onSelectTab,
  pendingCount,
  onLogout,
  printers = [],
  selectedPrinterId,
  onSelectPrinter,
  printStationStatus,
  onManagePrinters,
  shopName,
  shopSlug,
  children,
}) => {
  const [isPrinterMenuOpen, setIsPrinterMenuOpen] = useState(false);
  const [copiedKioskLink, setCopiedKioskLink] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsPrinterMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsPrinterMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const activePrinter =
    printers.find((p) => p.id === selectedPrinterId) ||
    printers.find((p) => p.isDefault) ||
    printers[0];

  const isStationLive = Boolean(
    printStationStatus?.connected &&
      printStationStatus?.lastHeartbeatAt &&
      Date.now() - new Date(printStationStatus.lastHeartbeatAt).getTime() < 30000
  );

  const kioskUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}${shopSlug ? `?shop=${encodeURIComponent(shopSlug)}` : ''}`
      : '';

  const handleCopyKioskUrl = () => {
    if (!kioskUrl) return;
    navigator.clipboard.writeText(kioskUrl);
    soundEffects.playCopyPing();
    setCopiedKioskLink(true);
    setTimeout(() => setCopiedKioskLink(false), 2000);
  };

  const tabs: {
    id: OwnerPanelTab;
    label: string;
    icon: React.FC<{ className?: string }>;
    badge?: number | null;
    desc: string;
  }[] = [
    {
      id: 'desk',
      label: 'Counter Queue',
      icon: Printer,
      badge: pendingCount > 0 ? pendingCount : null,
      desc: 'OTP lookup & instant printing',
    },
    {
      id: 'history',
      label: 'Order Archives',
      icon: History,
      desc: 'Past jobs, receipts & CSV export',
    },
    {
      id: 'analytics',
      label: 'Financial Insights',
      icon: TrendingUp,
      desc: 'Revenue, trends & payment mix',
    },
    {
      id: 'settings',
      label: 'Shop & Rates',
      icon: Settings,
      desc: 'Pricing, printers & UPI setup',
    },
  ];

  const currentTabMeta = tabs.find((t) => t.id === activeTab) || tabs[0];

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-5">
      <div className="flex flex-col lg:flex-row gap-6 items-start">
        {/* Always-Open Filled Left Sidebar Navigation (Desktop) + 2x2 Grid (Mobile/Tablet) */}
        <aside className="w-full lg:w-64 shrink-0 bg-slate-900 dark:bg-slate-950 border border-slate-800 rounded-2xl p-3.5 lg:sticky lg:top-20 shadow-lg text-slate-200">
          {/* Sidebar Brand Header */}
          <div className="hidden lg:flex items-center space-x-3 px-2.5 py-2.5 mb-3 border-b border-slate-800">
            <div className="w-9 h-9 rounded-xl bg-indigo-600 dark:bg-yellow-400 text-white dark:text-slate-950 flex items-center justify-center shrink-0 shadow-xs">
              <Store className="w-4.5 h-4.5" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-extrabold text-white leading-tight truncate">
                {shopName || 'Store Owner'}
              </p>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 mt-0.5 truncate">
                {shopSlug ? `/${shopSlug}` : 'Owner Console'}
              </p>
            </div>
          </div>

          {/* All Tabs Visible Immediately — No Horizontal Scrolling */}
          <nav
            aria-label="Owner Panel Navigation"
            className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-1 gap-1.5"
          >
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  id={`owner-nav-${tab.id}`}
                  type="button"
                  onClick={() => {
                    soundEffects.playOptionTick();
                    onSelectTab(tab.id);
                  }}
                  className={`group flex items-center justify-between px-3 py-2.5 rounded-xl text-left text-xs font-bold transition-all cursor-pointer border ${
                    isActive
                      ? 'bg-indigo-600 dark:bg-yellow-400 text-white dark:text-slate-950 border-indigo-500 dark:border-yellow-300 shadow-sm'
                      : 'text-slate-300 hover:bg-slate-800 hover:text-white border-transparent'
                  }`}
                >
                  <span className="flex items-center space-x-2.5 min-w-0">
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        isActive
                          ? 'text-white dark:text-slate-950'
                          : 'text-slate-400 group-hover:text-indigo-300 dark:group-hover:text-yellow-400'
                      }`}
                    />
                    <span className="truncate">{tab.label}</span>
                  </span>
                  {tab.badge !== null && tab.badge !== undefined && (
                    <span
                      className={`ml-1.5 inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 text-[10px] font-extrabold font-mono tabular-nums rounded-md shrink-0 ${
                        isActive
                          ? 'bg-white/20 dark:bg-slate-950/20 text-white dark:text-slate-950'
                          : 'bg-indigo-500/25 dark:bg-yellow-400/20 text-indigo-200 dark:text-yellow-300 border border-indigo-400/30 dark:border-yellow-400/30'
                      }`}
                    >
                      {tab.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Desktop Sidebar Quick Status & Utilities */}
          <div className="hidden lg:block mt-4 pt-3.5 border-t border-slate-800 space-y-2.5">
            {activePrinter && (
              <div className="px-3 py-2.5 rounded-xl bg-slate-800/80 border border-slate-700/80">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Active Printer
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 text-[10px] font-bold ${
                      isStationLive ? 'text-emerald-400' : 'text-slate-400'
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        isStationLive ? 'bg-emerald-400 animate-pulse' : 'bg-indigo-400 dark:bg-yellow-400'
                      }`}
                    />
                    {isStationLive ? 'Online' : 'Ready'}
                  </span>
                </div>
                <p className="text-xs font-bold text-white truncate mt-1">
                  {activePrinter.name}
                </p>
              </div>
            )}

            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={handleCopyKioskUrl}
                className="flex items-center justify-center space-x-1.5 px-2.5 py-2 rounded-xl bg-slate-800/80 hover:bg-slate-800 border border-slate-700/80 text-[11px] font-semibold text-slate-200 transition-colors cursor-pointer"
                title="Copy customer upload link"
              >
                {copiedKioskLink ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    <span className="text-emerald-300">Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5 text-indigo-300 dark:text-yellow-400" />
                    <span>Copy URL</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => kioskUrl && window.open(kioskUrl, '_blank')}
                className="flex items-center justify-center space-x-1.5 px-2.5 py-2 rounded-xl bg-slate-800/80 hover:bg-slate-800 border border-slate-700/80 text-[11px] font-semibold text-slate-200 transition-colors cursor-pointer"
                title="Open customer storefront in a new tab"
              >
                <ExternalLink className="w-3.5 h-3.5 text-slate-400" />
                <span>Kiosk</span>
              </button>
            </div>

            {activeTab === 'desk' && (
              <div className="flex items-center space-x-2 px-3 py-1.5 rounded-lg bg-slate-800/50 text-[11px] text-slate-400">
                <Keyboard className="w-3.5 h-3.5 shrink-0 text-slate-500" />
                <span>
                  Press <kbd className="px-1.5 py-0.5 rounded bg-slate-700 text-slate-200 font-mono text-[10px]">/</kbd> to enter OTP
                </span>
              </div>
            )}

            {onLogout && (
              <button
                id="owner-nav-sidebar-logout-btn"
                type="button"
                onClick={onLogout}
                className="w-full flex items-center space-x-2 px-3 py-2 rounded-xl text-xs font-bold text-rose-300 hover:bg-rose-500/15 border border-transparent hover:border-rose-500/30 transition-colors cursor-pointer"
                title="Lock counter desk"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Lock Desk</span>
              </button>
            )}
          </div>
        </aside>

        {/* Main Workspace Area */}
        <div className="flex-1 min-w-0 w-full space-y-5">
          {/* Top Action Bar Inside Owner Workspace */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl px-5 py-4 shadow-2xs transition-colors">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
              <div className="min-w-0">
                <span className="text-[10px] font-extrabold uppercase tracking-widest text-indigo-600 dark:text-yellow-400 block">
                  Counter Administration
                </span>
                <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-slate-100 tracking-tight truncate">
                  {currentTabMeta.label}
                </h1>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {currentTabMeta.desc}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0 w-full sm:w-auto justify-end">
                {/* Shop Printing Device Dropdown */}
                {printers.length > 0 && onSelectPrinter && (
                  <div className="relative" ref={dropdownRef}>
                    <button
                      id="owner-top-printer-dropdown-btn"
                      type="button"
                      onClick={() => setIsPrinterMenuOpen((prev) => !prev)}
                      aria-expanded={isPrinterMenuOpen}
                      aria-haspopup="listbox"
                      className="inline-flex items-center space-x-2 px-3 py-2 rounded-xl bg-indigo-50/90 dark:bg-slate-800 hover:bg-indigo-100 dark:hover:bg-slate-700 border border-indigo-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-slate-100 transition-all shadow-2xs cursor-pointer max-w-[260px] sm:max-w-[300px]"
                      title="Select active printing machine for this counter"
                    >
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${
                          isStationLive ? 'bg-emerald-500 animate-pulse' : 'bg-indigo-500 dark:bg-yellow-400'
                        }`}
                      />
                      <Printer className="w-3.5 h-3.5 text-indigo-600 dark:text-yellow-400 shrink-0" />
                      <span className="truncate">
                        {activePrinter ? activePrinter.name : 'Select Printer'}
                      </span>
                      <ChevronDown
                        className={`w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0 transition-transform duration-150 ${
                          isPrinterMenuOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </button>

                    {isPrinterMenuOpen && (
                      <div
                        role="listbox"
                        className="absolute right-0 mt-2 w-72 sm:w-80 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-xl z-40 overflow-hidden animate-in fade-in slide-in-from-top-1 duration-150"
                      >
                        <div className="px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800/80 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                          <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                            Shop Printing Devices ({printers.length})
                          </span>
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                              isStationLive
                                ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                                : 'bg-slate-200/70 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            {isStationLive ? 'Station Online' : 'Browser Print'}
                          </span>
                        </div>

                        <div className="max-h-64 overflow-y-auto py-1.5">
                          {printers.map((printer) => {
                            const isSelected = activePrinter?.id === printer.id;
                            return (
                              <button
                                key={printer.id}
                                type="button"
                                role="option"
                                aria-selected={isSelected}
                                onClick={() => {
                                  onSelectPrinter(printer.id);
                                  soundEffects.playOptionTick();
                                  setIsPrinterMenuOpen(false);
                                }}
                                className={`w-full px-3.5 py-2.5 text-left flex items-start justify-between gap-2.5 transition-colors cursor-pointer ${
                                  isSelected
                                    ? 'bg-indigo-50/80 dark:bg-indigo-950/50 text-indigo-900 dark:text-yellow-300'
                                    : 'hover:bg-slate-50 dark:hover:bg-slate-800/70 text-slate-800 dark:text-slate-200'
                                }`}
                              >
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center space-x-1.5">
                                    <span className="text-xs font-extrabold truncate">
                                      {printer.name}
                                    </span>
                                    {printer.isDefault && (
                                      <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-slate-700 text-slate-600 dark:text-slate-300 shrink-0">
                                        Default
                                      </span>
                                    )}
                                  </div>
                                  <div className="flex items-center space-x-1.5 mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">
                                    <span className="font-semibold">
                                      {PRINTER_TYPE_LABELS[printer.type] || 'Printer'}
                                    </span>
                                    <span>•</span>
                                    <span className="truncate font-mono">
                                      {printer.systemPrinterName}
                                    </span>
                                  </div>
                                </div>
                                {isSelected && (
                                  <Check className="w-4 h-4 text-indigo-600 dark:text-yellow-400 shrink-0 mt-0.5" />
                                )}
                              </button>
                            );
                          })}
                        </div>

                        {onManagePrinters && (
                          <div className="p-2 border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50">
                            <button
                              type="button"
                              onClick={() => {
                                setIsPrinterMenuOpen(false);
                                onManagePrinters();
                              }}
                              className="w-full py-1.5 px-3 rounded-xl text-xs font-bold text-indigo-700 dark:text-yellow-400 hover:bg-indigo-100/70 dark:hover:bg-slate-700 flex items-center justify-center space-x-1.5 transition-colors cursor-pointer"
                            >
                              <SlidersHorizontal className="w-3.5 h-3.5" />
                              <span>Manage Printers &amp; Station</span>
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {onLogout && (
                  <button
                    id="owner-nav-logout-btn"
                    type="button"
                    onClick={onLogout}
                    className="lg:hidden inline-flex items-center space-x-1.5 px-3 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/60 text-xs font-bold text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 transition-colors cursor-pointer"
                    title="Lock counter desk"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Lock Desk</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Active Tab Content */}
          <div className="min-w-0">{children}</div>
        </div>
      </div>
    </div>
  );
};
