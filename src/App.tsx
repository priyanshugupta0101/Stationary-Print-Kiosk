/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { Header, AppNavView } from './components/Header';
import { CustomerUploadView } from './components/CustomerUploadView';
import { CustomerCodeResult } from './components/CustomerCodeResult';
import { DirectSendView } from './components/DirectSendView';
import { OwnerNavHeader } from './components/OwnerNavHeader';
import { OwnerDeskView } from './components/OwnerDeskView';
import { OwnerHistoryView } from './components/OwnerHistoryView';
import { OwnerAnalyticsView } from './components/OwnerAnalyticsView';
import { OwnerSettingsView } from './components/OwnerSettingsView';
import { SuperAdminView } from './components/superAdmin/SuperAdminView';
import { ServiceSuspendedView } from './components/ServiceSuspendedView';
import { TrialExpiredView } from './components/TrialExpiredView';
import { ShopSettings, PrintJob, ShopTenant } from './types';
import { collection, onSnapshot, getDocs, query, where, limit } from 'firebase/firestore';
import { db } from './lib/firebase';
import { calculateTrialRemaining } from './utils/trialHelper';
import { saveRecentCustomerJob } from './utils/customerJobsStorage';
import { resolveShopPrinters, createStarterPrinters } from './utils/printerDefaults';
import { soundEffects } from './utils/soundEffects';
import { Lock, AlertCircle, X, ArrowRight, Store, ShieldCheck, AlertOctagon, Clock, Volume2, VolumeX, Sparkles, Zap } from 'lucide-react';

const INACTIVITY_TIMEOUT_MS = 10 * 60 * 1000; // 10 minutes
const LAST_ACTIVE_KEY = 'copy_last_active_at';
const LAST_SHOP_KEY = 'copy_last_shop_slug';

function resolveInitialShopState(): { slug: string; wasReset: boolean } {
  if (typeof window === 'undefined') return { slug: '', wasReset: false };
  const params = new URLSearchParams(window.location.search);
  const urlShop = (params.get('shop') || '').trim();
  const mode = params.get('mode');
  const isAuthPanel =
    mode === 'owner' ||
    mode === 'super-admin' ||
    sessionStorage.getItem('copy_owner_unlocked') === 'true' ||
    sessionStorage.getItem('copy_super_admin_authenticated') === 'true';

  if (isAuthPanel) {
    return {
      slug: urlShop || sessionStorage.getItem('copy_active_shop_slug') || '',
      wasReset: false,
    };
  }

  const now = Date.now();
  const lastActive = Number(localStorage.getItem(LAST_ACTIVE_KEY) || 0);
  const lastShop = (localStorage.getItem(LAST_SHOP_KEY) || '').trim();
  const savedSessionShop = (sessionStorage.getItem('copy_active_shop_slug') || '').trim();
  const isIdleExpired = lastActive > 0 && now - lastActive > INACTIVITY_TIMEOUT_MS;

  if (isIdleExpired) {
    // If customer scanned a DIFFERENT store's QR (?shop=test-two != lastShop), honor that fresh scan
    if (urlShop && urlShop !== lastShop) {
      localStorage.setItem(LAST_ACTIVE_KEY, String(now));
      localStorage.setItem(LAST_SHOP_KEY, urlShop);
      sessionStorage.setItem('copy_active_shop_slug', urlShop);
      return { slug: urlShop, wasReset: false };
    }
    // Otherwise >10 min idle elapsed: reset cleanly to the main COPY portal
    sessionStorage.removeItem('copy_active_shop_slug');
    localStorage.setItem(LAST_ACTIVE_KEY, String(now));
    localStorage.setItem(LAST_SHOP_KEY, '');
    if (urlShop && window.history?.replaceState) {
      const cleanUrl = new URL(window.location.href);
      cleanUrl.searchParams.delete('shop');
      window.history.replaceState({}, '', cleanUrl.pathname + (cleanUrl.search || ''));
    }
    return { slug: '', wasReset: true };
  }

  const chosen = urlShop || savedSessionShop || '';
  localStorage.setItem(LAST_ACTIVE_KEY, String(now));
  localStorage.setItem(LAST_SHOP_KEY, chosen);
  return { slug: chosen, wasReset: false };
}

export default function App() {
  const initialShop = React.useMemo(() => resolveInitialShopState(), []);
  const [activeShopSlug, setActiveShopSlug] = useState<string>(initialShop.slug);
  const [currentView, setCurrentView] = useState<AppNavView>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const mode = params.get('mode');
      const urlShop = (params.get('shop') || '').trim();
      if (mode === 'super-admin') return 'super-admin';
      if (mode === 'owner') return 'owner';
      if (mode === 'direct-send' || mode === 'whatsapp' || mode === 'email') return 'direct-send';
      // Opening a store URL without ?mode= (e.g. scanning customer QR) must open Customer Upload View
      if (urlShop || initialShop.wasReset) return 'upload';
      const saved = sessionStorage.getItem('copy_current_view');
      if (saved === 'owner' || saved === 'super-admin' || saved === 'direct-send' || saved === 'upload') {
        return saved as AppNavView;
      }
    }
    return 'upload';
  });
  const [customerStage, setCustomerStage] = useState<'upload' | 'code'>('upload');
  const [activeCustomerJob, setActiveCustomerJob] = useState<PrintJob | null>(null);

  // Owner state: dedicated pages for different tasks
  const [ownerSubTab, setOwnerSubTab] = useState<'desk' | 'history' | 'analytics' | 'settings'>(() => {
    if (typeof window !== 'undefined') {
      const saved = sessionStorage.getItem('copy_owner_sub_tab');
      if (saved === 'desk' || saved === 'history' || saved === 'analytics' || saved === 'settings') {
        return saved;
      }
    }
    return 'desk';
  });
  const [isOwnerUnlocked, setIsOwnerUnlocked] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      return sessionStorage.getItem('copy_owner_unlocked') === 'true';
    }
    return false;
  });
  const [showPinModal, setShowPinModal] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<{ text: string; type: 'info' | 'error' | 'success' } | null>(null);
  const [isSuperAdminAuthenticated, setIsSuperAdminAuthenticated] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      return sessionStorage.getItem('copy_super_admin_authenticated') === 'true';
    }
    return false;
  });

  // Default Clean Shop Settings for COPY platform
  const DEFAULT_INITIAL_SETTINGS: ShopSettings = {
    shopName: 'COPY',
    tagline: 'High-Speed Document Printing & Counter Desk',
    currency: '₹',
    bwPricePerPage: 2,
    colorPricePerPage: 10,
    a3Multiplier: 2,
    doubleSidedDiscountPercent: 10,
    stapleFee: 5,
    spiralFee: 30,
    ownerPin: '',
    contactPhone: '',
    contactEmail: '',
    whatsappNumber: '',
    shopAddress: '',
    enableOnlinePayments: false,
    upiId: '',
    upiPayeeName: 'COPY',
    hasPin: false,
    printers: createStarterPrinters(),
    defaultPrinterId: 'printer_1_laser',
  };

  // Shop Settings & Queue Count
  const [shopSettings, setShopSettings] = useState<ShopSettings>(DEFAULT_INITIAL_SETTINGS);
  const [pendingQueueCount, setPendingQueueCount] = useState<number>(0);
  const [selectedPrinterId, setSelectedPrinterId] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      return sessionStorage.getItem('copy_selected_printer_id') || '';
    }
    return '';
  });

  const shopPrinters = resolveShopPrinters(shopSettings?.printers);
  const activePrinterId =
    shopPrinters.some((p) => p.id === selectedPrinterId)
      ? selectedPrinterId
      : shopSettings?.defaultPrinterId && shopPrinters.some((p) => p.id === shopSettings.defaultPrinterId)
      ? shopSettings.defaultPrinterId
      : shopPrinters[0]?.id || '';

  const handleSelectPrinter = (printerId: string) => {
    setSelectedPrinterId(printerId);
    if (typeof window !== 'undefined') {
      sessionStorage.setItem('copy_selected_printer_id', printerId);
    }
  };

  // Dark / Light Theme Mode
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('copy_theme');
      if (saved === 'dark' || saved === 'light') return saved;
      return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
    return 'light';
  });

  // Sound FX State
  const [isSoundMuted, setIsSoundMuted] = useState(() => soundEffects.isMuted());

  const handleToggleSound = () => {
    const nextMuted = soundEffects.toggleMute();
    setIsSoundMuted(nextMuted);
    if (!nextMuted) {
      soundEffects.playOptionTick();
    }
  };

  useEffect(() => {
    if (typeof document !== 'undefined') {
      if (theme === 'dark') {
        document.documentElement.classList.add('dark');
        document.documentElement.style.colorScheme = 'dark';
      } else {
        document.documentElement.classList.remove('dark');
        document.documentElement.style.colorScheme = 'light';
      }
      try {
        localStorage.setItem('copy_theme', theme);
      } catch (e) {}
    }
  }, [theme]);

  const handleToggleTheme = () => {
    // Add temporary transition class for smooth color morphing across all DOM elements
    if (typeof document !== 'undefined') {
      document.documentElement.classList.add('theme-transition');
      setTimeout(() => {
        document.documentElement.classList.remove('theme-transition');
      }, 450);

      if ('startViewTransition' in document) {
        // Modern browser smooth root view transition
        (document as unknown as { startViewTransition: (cb: () => void) => void }).startViewTransition(() => {
          setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
        });
        return;
      }
    }
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  // Load shop settings from server for activeShopSlug with local cache fallback
  const fetchSettings = async (targetSlug = activeShopSlug) => {
    try {
      const url = targetSlug ? `/api/settings?shop=${encodeURIComponent(targetSlug)}` : '/api/settings';
      const res = await fetch(url);
      if (res.ok) {
        const data = await res.json();
        if (!targetSlug) {
          data.shopName = 'COPY';
          data.shopSlug = undefined;
          data.shopId = undefined;
        } else if (data.shopName && data.shopName.toLowerCase().includes('royal')) {
          data.shopName = 'COPY';
        }
        const savedPin = typeof window !== 'undefined' ? sessionStorage.getItem('copy_owner_pin') : '';
        if (!data.ownerPin && savedPin) {
          data.ownerPin = savedPin;
        }
        setShopSettings(data);
        try {
          localStorage.setItem(`copy_print_shop_settings_${targetSlug || 'default'}`, JSON.stringify(data));
        } catch (e) {}
        return;
      }
    } catch (e) {
      console.warn('Could not load settings from server:', e);
    }

    // LocalStorage fallback for offline / published environments
    try {
      const cached =
        localStorage.getItem(`copy_print_shop_settings_${targetSlug || 'default'}`) ||
        localStorage.getItem('copy_print_shop_settings');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (parsed.shopName && parsed.shopName.toLowerCase().includes('royal')) {
          parsed.shopName = 'COPY';
        }
        setShopSettings(parsed);
      }
    } catch (e) {}
  };

  const fetchPendingCount = async (targetSlug = activeShopSlug) => {
    try {
      const url = targetSlug
        ? `/api/jobs?status=pending&shop=${encodeURIComponent(targetSlug)}`
        : '/api/jobs?status=pending';
      const res = await fetch(url);
      if (res.ok) {
        const data = await res.json();
        if (data.success && Array.isArray(data.jobs)) {
          setPendingQueueCount(data.jobs.length);
        }
      }
    } catch (e) {
      // silent
    }
  };

  useEffect(() => {
    // Purge any stale legacy cached items from older sessions
    if (typeof window !== 'undefined') {
      try {
        const legacyKeys = [
          'royal_print_shop_settings',
          'royal_print_shop_settings_default',
          'royal_print_recent_jobs',
          'print_shop_theme',
        ];
        legacyKeys.forEach((k) => localStorage.removeItem(k));
        for (let i = 0; i < localStorage.length; i++) {
          const key = localStorage.key(i);
          if (key && (key.includes('royal') || key.includes('stationery_print'))) {
            localStorage.removeItem(key);
          }
        }
        const currentCached = localStorage.getItem('copy_print_shop_settings');
        if (currentCached && currentCached.includes('Royal')) {
          localStorage.removeItem('copy_print_shop_settings');
        }
      } catch (e) {}
    }

    fetchSettings(activeShopSlug);
    fetchPendingCount(activeShopSlug);
    const interval = setInterval(() => fetchPendingCount(activeShopSlug), 10000);

    // Real-time synchronization for shop settings & pending count via Cloud Firestore
    let unsubShop: (() => void) | undefined;
    let unsubJobs: (() => void) | undefined;
    try {
      unsubShop = onSnapshot(collection(db, 'shops'), (snapshot) => {
        snapshot.forEach((docSnap) => {
          const s = docSnap.data() as ShopTenant;
          const match = activeShopSlug
            ? (s.slug?.toLowerCase() === activeShopSlug.toLowerCase() || s.id === activeShopSlug)
            : false;
          if (match) {
            const resolvedPrinters = resolveShopPrinters(s.settings?.printers || s.printers);
            setShopSettings((prev) => ({
              ...DEFAULT_INITIAL_SETTINGS,
              ...(prev || {}),
              ...(s.settings || {}),
              printers: resolvedPrinters,
              defaultPrinterId: s.settings?.defaultPrinterId || s.defaultPrinterId || resolvedPrinters[0]?.id,
              printStationStatus: s.printStationStatus || s.settings?.printStationStatus || prev?.printStationStatus,
              shopName: s.name || s.settings?.shopName || 'COPY',
              shopSlug: s.slug || activeShopSlug,
              status: s.status,
              isSuspended: s.status === 'suspended',
              plan: s.plan,
              trialEndsAt: s.trialEndsAt,
              trialDays: s.trialDays,
            }));
          }
        });
      }, (err) => {
        console.warn('Real-time shop sync error:', err);
      });

      unsubJobs = onSnapshot(collection(db, 'print_jobs'), (snapshot) => {
        let count = 0;
        snapshot.forEach((docSnap) => {
          const item = docSnap.data() as PrintJob;
          if (item && item.status === 'pending') {
            if (!activeShopSlug || !item.shopSlug || item.shopSlug.toLowerCase() === activeShopSlug.toLowerCase()) {
              count++;
            }
          }
        });
        setPendingQueueCount(count);
      }, (err) => {
        console.warn('Real-time queue count sync error:', err);
      });
    } catch (e) {
      console.warn('Could not attach Firestore onSnapshot in App:', e);
    }

    // Initial deep-link mode handling on mount
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const mode = params.get('mode');
      if (mode === 'super-admin') {
        setCurrentView('super-admin');
      } else if (mode === 'owner') {
        const unlocked = sessionStorage.getItem('copy_owner_unlocked') === 'true' || isOwnerUnlocked;
        if (!unlocked) {
          setShowPinModal(true);
        } else {
          setCurrentView('owner');
        }
      } else if (mode === 'direct-send' || mode === 'whatsapp' || mode === 'email') {
        setCurrentView('direct-send');
      } else if (mode === 'upload' || mode === 'customer') {
        setCurrentView('upload');
      }
    }

    return () => {
      if (unsubShop) unsubShop();
      if (unsubJobs) unsubJobs();
      clearInterval(interval);
    };
  }, [activeShopSlug]);

  const resetToMainCopySite = (silent = false) => {
    setActiveShopSlug('');
    setShopSettings(DEFAULT_INITIAL_SETTINGS);
    setCurrentView('upload');
    setCustomerStage('upload');
    setActiveCustomerJob(null);
    if (typeof window !== 'undefined') {
      sessionStorage.removeItem('copy_active_shop_slug');
      sessionStorage.setItem('copy_current_view', 'upload');
      localStorage.setItem(LAST_SHOP_KEY, '');
      localStorage.setItem(LAST_ACTIVE_KEY, String(Date.now()));
      if (window.history?.replaceState) {
        const cleanUrl = new URL(window.location.href);
        cleanUrl.searchParams.delete('shop');
        cleanUrl.searchParams.delete('mode');
        window.history.replaceState({}, '', cleanUrl.pathname + (cleanUrl.search || ''));
      }
    }
    fetchSettings('');
    fetchPendingCount('');
    if (!silent) {
      setToastMessage({
        text: 'Returned to main COPY hub after inactivity.',
        type: 'info',
      });
      setTimeout(() => setToastMessage(null), 3500);
    }
  };

  // Monitor customer inactivity (>10 minutes) and automatically return to main COPY site
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const isProtectedPanel =
      (currentView === 'owner' && isOwnerUnlocked) ||
      (currentView === 'super-admin' && isSuperAdminAuthenticated);

    const recordActivity = () => {
      try {
        localStorage.setItem(LAST_ACTIVE_KEY, String(Date.now()));
      } catch {}
    };

    const checkInactivity = () => {
      if (isProtectedPanel) {
        recordActivity();
        return;
      }
      const last = Number(localStorage.getItem(LAST_ACTIVE_KEY) || 0);
      if (last > 0 && Date.now() - last > INACTIVITY_TIMEOUT_MS) {
        if (activeShopSlug || currentView !== 'upload' || customerStage !== 'upload') {
          resetToMainCopySite(true);
        } else {
          recordActivity();
        }
      }
    };

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        checkInactivity();
      }
    };

    const events = ['pointerdown', 'keydown', 'touchstart', 'scroll'] as const;
    events.forEach((ev) => window.addEventListener(ev, recordActivity, { passive: true }));
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    window.addEventListener('focus', handleVisibilityOrFocus);
    const timer = window.setInterval(checkInactivity, 30000);

    return () => {
      events.forEach((ev) => window.removeEventListener(ev, recordActivity));
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      window.clearInterval(timer);
    };
  }, [activeShopSlug, currentView, customerStage, isOwnerUnlocked, isSuperAdminAuthenticated]);

  // Keep authenticated sessions and active tabs persistent across page reloads
  useEffect(() => {
    if (typeof window !== 'undefined') {
      sessionStorage.setItem('copy_current_view', currentView);
      sessionStorage.setItem('copy_owner_sub_tab', ownerSubTab);
      sessionStorage.setItem('copy_owner_unlocked', isOwnerUnlocked ? 'true' : 'false');
      sessionStorage.setItem('copy_super_admin_authenticated', isSuperAdminAuthenticated ? 'true' : 'false');
      if (activeShopSlug) {
        sessionStorage.setItem('copy_active_shop_slug', activeShopSlug);
        localStorage.setItem(LAST_SHOP_KEY, activeShopSlug);
      } else {
        sessionStorage.removeItem('copy_active_shop_slug');
        localStorage.setItem(LAST_SHOP_KEY, '');
      }
    }
  }, [currentView, ownerSubTab, isOwnerUnlocked, isSuperAdminAuthenticated, activeShopSlug]);

  const handleSelectView = (view: AppNavView) => {
    if (view === 'upload') {
      setCustomerStage('upload');
    }
    if (view === 'owner') {
      if (shopSettings?.status === 'suspended' || shopSettings?.isSuspended) {
        setShowPinModal(false);
        setCurrentView('owner');
        return;
      }
      if (!isOwnerUnlocked && sessionStorage.getItem('copy_owner_unlocked') !== 'true') {
        setShowPinModal(true);
        setPinError(null);
        return;
      }
    }
    setCurrentView(view);
  };

  const handleOwnerLogout = () => {
    setIsOwnerUnlocked(false);
    setCurrentView('upload');
    if (typeof window !== 'undefined') {
      sessionStorage.removeItem('copy_owner_unlocked');
      sessionStorage.removeItem('copy_owner_pin');
      sessionStorage.setItem('copy_current_view', 'upload');
      const url = new URL(window.location.href);
      if (url.searchParams.has('mode')) {
        url.searchParams.delete('mode');
        window.history.replaceState({}, '', url.pathname + (url.search ? url.search : ''));
      }
    }
  };

  const handlePinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinError(null);

    const cleanPin = pinInput.trim();
    if (!cleanPin) return;

    try {
      const res = await fetch(`/api/settings/verify-pin${activeShopSlug ? `?shop=${encodeURIComponent(activeShopSlug)}` : ''}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-shop-slug': activeShopSlug,
        },
        body: JSON.stringify({ pin: cleanPin, shopSlug: activeShopSlug }),
      });

      const text = await res.text();
      let data: any = null;
      try {
        data = JSON.parse(text);
      } catch {}

      // Check if user entered Super Admin numeric master PIN 145214 or server returned Super Admin redirect
      if (data?.isSuperAdmin || data?.redirect === 'super-admin' || cleanPin === '145214' || cleanPin === 'PRINT145214') {
        setShowPinModal(false);
        setPinInput('');
        setPinError(null);
        setIsSuperAdminAuthenticated(true);
        setCurrentView('super-admin');
        if (typeof window !== 'undefined') {
          sessionStorage.setItem('copy_super_admin_authenticated', 'true');
          sessionStorage.setItem('copy_current_view', 'super-admin');
          sessionStorage.setItem('super_admin_pin', cleanPin);
        }
        return;
      }

      // Check if 4-day or 7-day free trial has auto-expired
      if (data?.isTrialExpired || data?.shopStatus === 'trial_expired') {
        setIsOwnerUnlocked(false);
        setShowPinModal(false);
        setCurrentView('owner');
        if (shopSettings) {
          setShopSettings({
            ...shopSettings,
            isTrial: true,
            isTrialExpired: true,
            trialDurationDays: data.trialDurationDays || shopSettings.trialDurationDays || 7,
            daysLeftInTrial: 0,
          });
        }
        return;
      }

      // Check if service was paused for this shop
      if (res.status === 403 || data?.isSuspended || data?.shopStatus === 'suspended') {
        setIsOwnerUnlocked(false);
        setShowPinModal(false);
        setCurrentView('owner');
        if (shopSettings) {
          setShopSettings({
            ...shopSettings,
            status: 'suspended',
            isSuspended: true,
            suspensionReason:
              data?.suspensionReason || data?.error || 'This store account is currently paused. Contact support to reactivate.',
          });
        }
        return;
      }

      if (res.ok && data?.success) {
        setIsOwnerUnlocked(true);
        setShowPinModal(false);
        setCurrentView('owner');
        setPinInput('');

        const effectiveSlug = data.shopSlug || data.settings?.shopSlug || activeShopSlug;
        if (typeof window !== 'undefined') {
          sessionStorage.setItem('copy_owner_unlocked', 'true');
          sessionStorage.setItem('copy_owner_pin', cleanPin);
          sessionStorage.setItem('copy_current_view', 'owner');
          if (effectiveSlug) {
            sessionStorage.setItem('copy_active_shop_slug', effectiveSlug);
          }
        }
        if (effectiveSlug) {
          setActiveShopSlug(effectiveSlug);
          if (typeof window !== 'undefined' && window.history?.pushState) {
            const newUrl = new URL(window.location.href);
            newUrl.searchParams.set('shop', effectiveSlug);
            window.history.pushState({}, '', newUrl.toString());
          }
          fetchPendingCount(effectiveSlug);
        }

        if (data.settings) {
          setShopSettings(data.settings);
          try {
            localStorage.setItem(`copy_print_shop_settings_${effectiveSlug || 'default'}`, JSON.stringify(data.settings));
          } catch (e) {}
        }
        return;
      }

      // Secondary Firestore Direct Fallback: verify PIN directly from Cloud Firestore database
      try {
        const snap = await getDocs(collection(db, 'shops'));
        let matchedShop: ShopTenant | null = null;
        snap.forEach((docSnap) => {
          const s = docSnap.data() as ShopTenant;
          const confPin = String(s.settings?.ownerPin || (s as any).ownerPin || '').trim();
          if (confPin && confPin === cleanPin) {
            if (!activeShopSlug || s.slug === activeShopSlug || s.id === activeShopSlug) {
              matchedShop = s;
            } else if (!matchedShop) {
              matchedShop = s;
            }
          }
        });

        if (matchedShop) {
          const s = matchedShop as ShopTenant;
          if (s.status === 'suspended') {
            setIsOwnerUnlocked(false);
            setShowPinModal(false);
            setCurrentView('owner');
            setShopSettings({
              ...DEFAULT_INITIAL_SETTINGS,
              ...(s.settings || {}),
              shopName: s.name || s.settings?.shopName || 'COPY',
              shopSlug: s.slug,
              shopId: s.id,
              status: 'suspended',
              isSuspended: true,
              suspensionReason: s.suspensionReason || 'This store account is currently paused. Contact support to reactivate.',
            });
            return;
          }

          const trialCalc = calculateTrialRemaining(s);
          if (trialCalc.isTrialExpired) {
            setIsOwnerUnlocked(false);
            setShowPinModal(false);
            setCurrentView('owner');
            setShopSettings({
              ...DEFAULT_INITIAL_SETTINGS,
              ...(s.settings || {}),
              shopName: s.name || s.settings?.shopName || 'COPY',
              shopSlug: s.slug,
              shopId: s.id,
              isTrial: true,
              isTrialExpired: true,
              trialDurationDays: trialCalc.totalDurationDays,
              daysLeftInTrial: 0,
            });
            return;
          }

          // Authorized owner desk access
          setIsOwnerUnlocked(true);
          setShowPinModal(false);
          setCurrentView('owner');
          setPinInput('');
          setPinError(null);
          setActiveShopSlug(s.slug);
          if (typeof window !== 'undefined') {
            sessionStorage.setItem('copy_owner_unlocked', 'true');
            sessionStorage.setItem('copy_owner_pin', cleanPin);
            sessionStorage.setItem('copy_current_view', 'owner');
            if (s.slug) {
              sessionStorage.setItem('copy_active_shop_slug', s.slug);
            }
          }
          const resolvedSettings: ShopSettings = {
            ...DEFAULT_INITIAL_SETTINGS,
            ...(s.settings || {}),
            shopName: s.name || s.settings?.shopName || 'COPY',
            shopSlug: s.slug,
            shopId: s.id,
            ownerPin: cleanPin,
            status: s.status,
            isSuspended: false,
            isTrial: s.isTrial,
            isTrialExpired: false,
            daysLeftInTrial: trialCalc.daysLeft,
          };
          setShopSettings(resolvedSettings);
          try {
            localStorage.setItem(`copy_print_shop_settings_${s.slug || 'default'}`, JSON.stringify(resolvedSettings));
          } catch (e) {}
          fetchPendingCount(s.slug);
          return;
        }
      } catch (fsErr) {
        console.warn('Firestore direct PIN check warning:', fsErr);
      }

      // Display error if neither server nor Firestore matched
      setPinError(
        data?.error ||
        `Incorrect Operator PIN. Please enter your authentic assigned shop PIN.`
      );
    } catch (err: any) {
      if (cleanPin === '145214' || cleanPin === 'PRINT145214') {
        setShowPinModal(false);
        setPinInput('');
        setPinError(null);
        setIsSuperAdminAuthenticated(true);
        setCurrentView('super-admin');
        return;
      }

      // Offline fallback: check cached settings or Firestore
      try {
        const snap = await getDocs(collection(db, 'shops'));
        let matchedShop: ShopTenant | null = null;
        snap.forEach((docSnap) => {
          const s = docSnap.data() as ShopTenant;
          const confPin = String(s.settings?.ownerPin || (s as any).ownerPin || '').trim();
          if (confPin && confPin === cleanPin) {
            matchedShop = s;
          }
        });

        if (matchedShop) {
          const s = matchedShop as ShopTenant;
          const trialCalc = calculateTrialRemaining(s);
          if (!trialCalc.isTrialExpired && s.status !== 'suspended') {
            setIsOwnerUnlocked(true);
            setShowPinModal(false);
            setCurrentView('owner');
            setPinInput('');
            setActiveShopSlug(s.slug);
            return;
          }
        }
      } catch (e) {}

      setPinError('Incorrect Operator PIN. Please enter your authentic assigned shop PIN.');
    }
  };

  const handleJobCreated = (job: PrintJob) => {
    saveRecentCustomerJob(job);
    setActiveCustomerJob(job);
    setCustomerStage('code');
    fetchPendingCount();
  };

  const handleLookupCode = async (otpCode: string) => {
    const cleanOtp = otpCode.replace(/\D/g, '').slice(0, 4);
    if (!cleanOtp) return;

    try {
      let foundJob: PrintJob | null = null;

      // 1. Direct Firestore query (scoped to active shop when present)
      try {
        const qOtp = query(
          collection(db, 'print_jobs'),
          where('otp', '==', cleanOtp),
          limit(15)
        );
        const snap = await getDocs(qOtp);
        if (!snap.empty) {
          const cleanSlug = (activeShopSlug || '').trim().toLowerCase();
          const cleanNorm = cleanSlug.replace(/[^a-z0-9]/g, '');
          const candidates = snap.docs
            .map((d) => ({ ...d.data(), id: d.data().id || d.id } as PrintJob))
            .filter((j) => {
              if (!cleanSlug) return true;
              const sSlug = (j.shopSlug || j.settings?.shopSlug || '').toLowerCase();
              const sId = (j.shopId || j.settings?.shopId || '').toLowerCase();
              return (
                sSlug === cleanSlug ||
                sId === cleanSlug ||
                (Boolean(cleanNorm) && (sSlug.replace(/[^a-z0-9]/g, '') === cleanNorm || sId.replace(/[^a-z0-9]/g, '') === cleanNorm))
              );
            });
          if (candidates.length > 0) {
            candidates.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
            foundJob = candidates[0];
          }
        }
      } catch (fsErr) {
        console.warn('Direct Firestore lookup in App notice:', fsErr);
      }

      // 2. Server API fallback with safe parsing
      if (!foundJob) {
        try {
          const lookupUrl = activeShopSlug
            ? `/api/jobs/lookup/${cleanOtp}?shop=${encodeURIComponent(activeShopSlug)}`
            : `/api/jobs/lookup/${cleanOtp}`;
          const res = await fetch(lookupUrl);
          const text = await res.text();
          let data: any = null;
          try {
            if (text && (text.startsWith('{') || text.startsWith('['))) {
              data = JSON.parse(text);
            }
          } catch {}

          if (res.ok && data?.success && data?.job) {
            foundJob = data.job;
          }
        } catch (serverErr) {
          console.warn('Server lookup error:', serverErr);
        }
      }

      if (foundJob) {
        saveRecentCustomerJob(foundJob);
        setActiveCustomerJob(foundJob);
        setCustomerStage('code');
      } else {
        setToastMessage({
          text: `No print job found with code ${cleanOtp}. Please verify your 4-digit code.`,
          type: 'error',
        });
        setTimeout(() => setToastMessage(null), 4500);
      }
    } catch (e) {
      setToastMessage({
        text: `No print job found with code ${cleanOtp}. Please check your pickup slip.`,
        type: 'error',
      });
      setTimeout(() => setToastMessage(null), 4500);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col font-sans selection:bg-indigo-500/20 selection:text-indigo-900 dark:selection:bg-yellow-400/30 dark:selection:text-yellow-200 transition-colors duration-200">
      {/* Top Header */}
      <Header
        currentView={currentView}
        onSelectView={handleSelectView}
        shopSettings={shopSettings}
        pendingCount={pendingQueueCount}
        onLogout={handleOwnerLogout}
        onQuickTrack={handleLookupCode}
        theme={theme}
        onToggleTheme={handleToggleTheme}
      />

      {/* Main Content Area */}
      <main className="flex-1">
        {currentView === 'super-admin' ? (
          <div className="w-full">
            <SuperAdminView
              initialAuthenticated={isSuperAdminAuthenticated}
              onNavigateToCustomer={(slug) => {
                setActiveShopSlug(slug);
                setCurrentView('upload');
                setCustomerStage('upload');
                if (typeof window !== 'undefined') {
                  const url = new URL(window.location.href);
                  url.searchParams.set('shop', slug);
                  url.searchParams.delete('mode');
                  window.history.replaceState({}, '', url.pathname + url.search);
                }
              }}
              onNavigateToOwner={async (slug) => {
                setActiveShopSlug(slug);
                setIsOwnerUnlocked(true);
                setCurrentView('owner');
                setOwnerSubTab('desk');
                if (typeof window !== 'undefined') {
                  sessionStorage.setItem('copy_owner_unlocked', 'true');
                  sessionStorage.setItem('copy_active_shop_slug', slug);
                  sessionStorage.setItem('copy_current_view', 'owner');
                  const url = new URL(window.location.href);
                  url.searchParams.set('shop', slug);
                  url.searchParams.set('mode', 'owner');
                  window.history.replaceState({}, '', url.pathname + url.search);
                }
                // Hydrate owner PIN & settings cleanly for Super Admin counter access
                try {
                  const res = await fetch(`/api/super-admin/shops/${encodeURIComponent(slug)}`);
                  if (res.ok) {
                    const json = await res.json();
                    const shop = json?.shop;
                    const resolvedPin = String(shop?.settings?.ownerPin || shop?.ownerPin || '').trim();
                    if (resolvedPin && typeof window !== 'undefined') {
                      sessionStorage.setItem('copy_owner_pin', resolvedPin);
                    }
                    if (shop?.settings) {
                      setShopSettings({
                        ...DEFAULT_INITIAL_SETTINGS,
                        ...shop.settings,
                        ownerPin: resolvedPin || shop.settings.ownerPin,
                        shopName: shop.name || shop.settings.shopName,
                        shopSlug: shop.slug || slug,
                        shopId: shop.id,
                        printers: resolveShopPrinters(shop.settings.printers || shop.printers),
                        defaultPrinterId: shop.settings.defaultPrinterId || shop.defaultPrinterId,
                        printStationStatus: shop.printStationStatus || shop.settings.printStationStatus,
                      });
                    }
                  }
                } catch {}
                fetchSettings(slug);
                fetchPendingCount(slug);
              }}
            />
          </div>
        ) : currentView === 'upload' ? (
          customerStage === 'upload' ? (
            <CustomerUploadView
              shopSettings={shopSettings}
              onJobCreated={handleJobCreated}
              onLookupCode={handleLookupCode}
              onNavigateToDirectSend={() => setCurrentView('direct-send')}
            />
          ) : (
            activeCustomerJob && (
              <CustomerCodeResult
                job={activeCustomerJob}
                shopSettings={shopSettings}
                onReset={() => {
                  setActiveCustomerJob(null);
                  setCustomerStage('upload');
                }}
              />
            )
          )
        ) : currentView === 'direct-send' ? (
          <DirectSendView
            shopSettings={shopSettings}
            onBackToUpload={() => {
              setCurrentView('upload');
              setCustomerStage('upload');
            }}
          />
        ) : currentView === 'owner' && shopSettings?.isTrialExpired ? (
          <TrialExpiredView
            shopSettings={shopSettings}
            shopSlug={activeShopSlug}
            onBackToCustomer={() => {
              setCurrentView('upload');
              setCustomerStage('upload');
            }}
          />
        ) : currentView === 'owner' && (shopSettings?.status === 'suspended' || shopSettings?.isSuspended) ? (
          <ServiceSuspendedView
            shopSettings={shopSettings}
            shopSlug={activeShopSlug}
            onRefresh={() => fetchSettings(activeShopSlug)}
            onBackToCustomer={() => {
              setCurrentView('upload');
              setCustomerStage('upload');
            }}
          />
        ) : currentView === 'owner' && !isOwnerUnlocked ? (
          <div className="min-h-[70vh] flex items-center justify-center p-4">
            <div className="max-w-sm w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-7 text-center shadow-sm space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-indigo-50 dark:bg-slate-800 text-indigo-600 dark:text-yellow-400 border border-indigo-100 dark:border-slate-700 flex items-center justify-center mx-auto">
                <Lock className="w-6 h-6" />
              </div>
              <div>
                <h2 className="text-lg font-extrabold text-slate-900 dark:text-slate-100">
                  {activeShopSlug && shopSettings?.shopName && shopSettings.shopName !== 'COPY'
                    ? `${shopSettings.shopName} Desk Locked`
                    : 'Counter Desk Locked'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Enter your store owner PIN to access orders, printers, and settings.
                </p>
              </div>
              <div className="flex flex-col gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setPinError(null);
                    setShowPinModal(true);
                  }}
                  className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-xl transition-colors cursor-pointer"
                >
                  Enter Store PIN
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowPinModal(false);
                    setCurrentView('upload');
                    setCustomerStage('upload');
                  }}
                  className="w-full py-2 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 cursor-pointer"
                >
                  Back to Customer Portal
                </button>
              </div>
            </div>
          </div>
        ) : (
          /* Owner Portal: Filled Left Sidebar Layout on Desktop */
          <OwnerNavHeader
            activeTab={ownerSubTab}
            onSelectTab={setOwnerSubTab}
            pendingCount={pendingQueueCount}
            onLogout={handleOwnerLogout}
            printers={shopPrinters}
            selectedPrinterId={activePrinterId}
            onSelectPrinter={handleSelectPrinter}
            printStationStatus={shopSettings?.printStationStatus}
            onManagePrinters={() => setOwnerSubTab('settings')}
            shopName={shopSettings?.shopName}
            shopSlug={activeShopSlug || shopSettings?.shopSlug}
          >
            {/* Task 1: Live Counter Desk */}
            {ownerSubTab === 'desk' && (
              <OwnerDeskView
                shopSettings={shopSettings}
                onRefreshSettings={fetchSettings}
                printers={shopPrinters}
                selectedPrinterId={activePrinterId}
                onSelectPrinter={handleSelectPrinter}
                onManagePrinters={() => setOwnerSubTab('settings')}
              />
            )}

            {/* Task 2: Order History & Archive */}
            {ownerSubTab === 'history' && (
              <OwnerHistoryView shopSettings={shopSettings} />
            )}

            {/* Task 3: Income & Financial Analytics */}
            {ownerSubTab === 'analytics' && (
              <OwnerAnalyticsView shopSettings={shopSettings} />
            )}

            {/* Shop Pricing & Rates Settings */}
            {ownerSubTab === 'settings' && (
              <OwnerSettingsView
                shopSettings={shopSettings}
                onSettingsUpdated={(updated) => setShopSettings(updated)}
              />
            )}
          </OwnerNavHeader>
        )}
      </main>

      {/* Modern Owner PIN Authentication Modal */}
      {showPinModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm animate-in fade-in duration-150">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 sm:p-8 max-w-sm w-full shadow-2xl relative text-center text-slate-900 dark:text-slate-100 transition-colors">
            <button
              type="button"
              onClick={() => setShowPinModal(false)}
              className="absolute top-4 right-4 p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="w-12 h-12 rounded-2xl bg-indigo-50 dark:bg-slate-800 text-indigo-600 dark:text-yellow-400 border border-indigo-100 dark:border-slate-700 flex items-center justify-center mx-auto mb-3 shadow-xs">
              <Lock className="w-6 h-6" />
            </div>

            <span className="text-[10px] font-extrabold uppercase tracking-widest text-indigo-600 dark:text-yellow-400 block mb-1">
              COPY Desk Terminal
            </span>
            <h3 className="text-xl font-extrabold text-slate-900 dark:text-slate-100 mb-1">
              {activeShopSlug && shopSettings?.shopName && shopSettings.shopName !== 'COPY'
                ? `${shopSettings.shopName} Login`
                : 'Store Owner Login'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-6 leading-relaxed">
              Enter your store PIN to open the counter desk.
            </p>

            {shopSettings?.isTrialExpired && (
              <div className="p-3 mb-4 rounded-2xl bg-amber-100 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 text-amber-950 dark:text-amber-200 text-xs text-left shadow-xs">
                <div className="flex items-center space-x-1.5 font-black uppercase text-amber-900 dark:text-amber-300 mb-1">
                  <Clock className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
                  <span>Free Trial Ended</span>
                </div>
                <p className="text-[11px] text-amber-800 dark:text-amber-300 leading-relaxed font-medium">
                  Your trial period has ended. Contact support to activate a plan.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setShowPinModal(false);
                    setCurrentView('owner');
                  }}
                  className="mt-2.5 w-full py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-bold transition-colors cursor-pointer"
                >
                  View Plan Options
                </button>
              </div>
            )}

            {(shopSettings?.status === 'suspended' || shopSettings?.isSuspended) && (
              <div className="p-3 mb-4 rounded-2xl bg-rose-100 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-800 text-rose-950 dark:text-rose-200 text-xs text-left shadow-xs">
                <div className="flex items-center space-x-1.5 font-black uppercase text-rose-900 dark:text-rose-300 mb-1">
                  <AlertOctagon className="w-4 h-4 text-rose-700 dark:text-rose-400 shrink-0" />
                  <span>Account Paused</span>
                </div>
                <p className="text-[11px] text-rose-800 dark:text-rose-300 leading-relaxed font-medium">
                  This store account is currently paused. Contact support to restore access.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setShowPinModal(false);
                    setCurrentView('owner');
                  }}
                  className="mt-2.5 w-full py-1.5 bg-rose-700 hover:bg-rose-800 text-white rounded-xl text-xs font-bold transition-colors cursor-pointer"
                >
                  View Account Status
                </button>
              </div>
            )}

            <form onSubmit={handlePinSubmit} className="space-y-4">
              <input
                id="owner-pin-modal-input"
                type="password"
                maxLength={6}
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value.replace(/\D/g, ''))}
                placeholder="••••••"
                autoFocus
                className="w-full text-center text-3xl font-black bg-slate-50 dark:bg-slate-800 border-2 border-slate-200 dark:border-slate-700 focus:border-indigo-600 dark:focus:border-yellow-400 focus:bg-white dark:focus:bg-slate-900 rounded-2xl py-3 text-slate-900 dark:text-slate-100 tracking-[0.3em] outline-none transition-all shadow-inner"
              />

              {pinError && (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-medium text-left">
                  <div className="flex items-start space-x-2">
                    <AlertCircle className="w-4 h-4 shrink-0 text-rose-600 dark:text-rose-400 mt-0.5" />
                    <span className="leading-snug">{pinError}</span>
                  </div>
                </div>
              )}

              <button
                id="unlock-owner-desk-btn"
                type="submit"
                disabled={pinInput.length < 4 || pinInput.length > 6}
                className="w-full py-3.5 rounded-2xl bg-slate-950 dark:bg-yellow-400 hover:bg-slate-900 dark:hover:bg-yellow-300 disabled:opacity-40 text-white dark:text-slate-950 font-bold text-xs shadow-md shadow-slate-950/20 transition-all flex items-center justify-center space-x-2 cursor-pointer active:scale-[0.99]"
              >
                <span>Unlock Counter Console</span>
                <ArrowRight className="w-4 h-4 text-indigo-400 dark:text-slate-950" />
              </button>

              <div className="pt-1 flex items-center justify-center space-x-1.5 text-[11px] text-slate-400 dark:text-slate-500">
                <ShieldCheck className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
                <span>Store operator terminal</span>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modern Minimalist Studio Footer with Store Owner Access */}
      <footer className="border-t border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-slate-900 py-6 text-center text-xs text-slate-500 dark:text-slate-400 mt-auto transition-colors">
        <div className="max-w-7xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex items-center space-x-2">
            <span className={`font-bold transition-all ${theme === 'dark' ? 'brand-neon-glow' : 'text-slate-800 dark:text-yellow-400'}`}>
              {shopSettings?.shopName || 'COPY'}
            </span>
            <span className="text-slate-300 dark:text-slate-700">•</span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              Document Printing Hub
            </span>
          </div>

          <div className="flex items-center space-x-4 text-[11px] text-slate-500 dark:text-slate-400 font-medium">
            <button
              id="footer-store-owner-btn"
              type="button"
              onClick={() => {
                setPinError(null);
                setPinInput('');
                setShowPinModal(true);
              }}
              className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition-colors cursor-pointer font-bold border border-slate-200 dark:border-slate-700"
              title="Store Owner Login"
            >
              <Store className="w-3.5 h-3.5 text-indigo-500 dark:text-yellow-400" />
              <span>Store Owner</span>
            </button>
            <div className="flex items-center space-x-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block" />
              <span>Live System Active</span>
            </div>
          </div>
        </div>
      </footer>

      {/* Modern Floating Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 max-w-sm w-full mx-auto px-4 animate-in slide-in-from-bottom-4 duration-300">
          <div
            className={`p-4 rounded-2xl shadow-xl border flex items-center space-x-3 text-xs font-bold ${
              toastMessage.type === 'error'
                ? 'bg-rose-50 dark:bg-rose-950/90 text-rose-900 dark:text-rose-200 border-rose-300 dark:border-rose-800'
                : 'bg-emerald-50 dark:bg-emerald-950/90 text-emerald-900 dark:text-emerald-200 border-emerald-300 dark:border-emerald-800'
            }`}
          >
            <AlertCircle className="w-5 h-5 shrink-0" />
            <span className="flex-1">{toastMessage.text}</span>
            <button
              type="button"
              onClick={() => setToastMessage(null)}
              className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
