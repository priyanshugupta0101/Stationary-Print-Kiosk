import React, { useState, useEffect, useRef } from 'react';
import {
  Printer,
  Download,
  Eye,
  CheckCircle2,
  Clock,
  Search,
  FileText,
  AlertCircle,
  Layers,
  ArrowRight,
  Sparkles,
  RefreshCw,
  Crown,
  QrCode,
  Copy,
  Check,
  ExternalLink,
  Smartphone,
  Wifi,
  Sliders,
  RotateCw,
  Settings2,
  Zap,
  SlidersHorizontal,
  Edit3,
  Info,
  Image as ImageIcon,
  MessageCircle,
} from 'lucide-react';
import {
  PrintJob,
  ShopSettings,
  UploadedFileMeta,
  PrintExecutionMode,
  ShopPrinterDevice,
  PrintDispatchStatus,
} from '../types';
import { collection, doc, onSnapshot, query, where, getDocs, getDoc, updateDoc, limit } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { FileViewerModal } from './FileViewerModal';
import { CustomerQrModal } from './CustomerQrModal';
import { triggerSystemPrint, triggerAutoPrint, PrinterMachineProfile } from '../utils/printHelper';
import { resolveShopPrinters, PRINTER_TYPE_LABELS } from '../utils/printerDefaults';
import { soundEffects } from '../utils/soundEffects';

interface OwnerDeskViewProps {
  shopSettings: ShopSettings | null;
  onRefreshSettings: () => void;
  printers?: ShopPrinterDevice[];
  selectedPrinterId?: string;
  onSelectPrinter?: (printerId: string) => void;
  onManagePrinters?: () => void;
}

export const OwnerDeskView: React.FC<OwnerDeskViewProps> = ({
  shopSettings,
  printers,
  selectedPrinterId,
  onManagePrinters,
}) => {
  const [otpInput, setOtpInput] = useState('');
  const [activeJob, setActiveJob] = useState<PrintJob | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isFulfilling, setIsFulfilling] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  // Print execution mode: Automatic vs Manual
  const [printMode, setPrintMode] = useState<PrintExecutionMode>('automatic');

  const shopPrinters = resolveShopPrinters(printers || shopSettings?.printers);

  // Selected printing device for the currently open OTP job (defaults to top-bar selected printer)
  const [jobPrinterId, setJobPrinterId] = useState<string>(() => {
    return selectedPrinterId || shopSettings?.defaultPrinterId || shopPrinters[0]?.id || '';
  });

  // Track active hardware Print Dispatch progress
  const [activeDispatch, setActiveDispatch] = useState<{
    id: string;
    printerName: string;
    status: PrintDispatchStatus;
    error?: string;
  } | null>(null);

  // Keep jobPrinterId synced when top-bar dropdown selection changes or printer list updates
  useEffect(() => {
    if (selectedPrinterId && shopPrinters.some((p) => p.id === selectedPrinterId)) {
      setJobPrinterId(selectedPrinterId);
    } else if (!shopPrinters.some((p) => p.id === jobPrinterId) && shopPrinters[0]?.id) {
      setJobPrinterId(shopPrinters[0].id);
    }
  }, [selectedPrinterId, printers, shopSettings?.printers]);

  // Reset per-job selected printer back to active top-bar printer whenever a new OTP job loads
  useEffect(() => {
    const preferred =
      (selectedPrinterId && shopPrinters.some((p) => p.id === selectedPrinterId) && selectedPrinterId) ||
      shopSettings?.defaultPrinterId ||
      shopPrinters[0]?.id ||
      '';
    if (preferred) {
      setJobPrinterId(preferred);
    }
    setActiveDispatch(null);
  }, [activeJob?.id]);

  // Listen to real-time hardware Print Dispatch status in Firestore
  useEffect(() => {
    if (!activeDispatch?.id) return;
    let unsub: (() => void) | undefined;
    try {
      unsub = onSnapshot(doc(db, 'print_dispatch', activeDispatch.id), (snap) => {
        if (!snap.exists()) return;
        const data = snap.data() as { status?: PrintDispatchStatus; printerName?: string; error?: string };
        if (data?.status) {
          setActiveDispatch((prev) =>
            prev
              ? {
                  ...prev,
                  status: data.status!,
                  printerName: data.printerName || prev.printerName,
                  error: data.error,
                }
              : null
          );
          if (data.status === 'completed') {
            soundEffects.playPaymentSuccess();
            setActionSuccess(`✓ Printed on ${data.printerName || 'selected machine'}!`);
            if (activeJob) {
              setActiveJob((prev) => (prev ? { ...prev, status: 'printed' } : null));
            }
            setTimeout(() => setActionSuccess(null), 4000);
          } else if (data.status === 'failed') {
            setErrorMsg(`Printer error on ${data.printerName || 'machine'}: ${data.error || 'Check printer connection'}`);
          }
        }
      });
    } catch {
      // ignore listener error
    }
    return () => {
      if (unsub) unsub();
    };
  }, [activeDispatch?.id]);

  // Pre-configured Machine Print Settings (For Automatic Direct Print)
  const [autoSettings, setAutoSettings] = useState<{
    orientation: 'portrait' | 'landscape';
    scale: 'fit' | 'original';
    colorMode: 'bw' | 'color';
    paperSize: 'A4' | 'A3' | 'Letter' | 'Legal';
    rotation: number;
    copies: number;
  }>({
    orientation: 'portrait',
    scale: 'fit',
    colorMode: 'bw',
    paperSize: 'A4',
    rotation: 0,
    copies: 1,
  });

  const handleSelectJobPrinter = (printerId: string) => {
    setJobPrinterId(printerId);
    soundEffects.playOptionTick();
    const target = shopPrinters.find((p) => p.id === printerId);
    if (target) {
      if (target.type === 'glossy_photo') {
        setAutoSettings((prev) => ({ ...prev, colorMode: 'color', scale: 'original' }));
      } else if (target.type === 'laser_bw') {
        setAutoSettings((prev) => ({ ...prev, colorMode: 'bw', scale: 'fit' }));
      } else if (target.type === 'inkjet_color' || target.type === 'heavy_stock') {
        setAutoSettings((prev) => ({ ...prev, colorMode: 'color' }));
      }
      setActionSuccess(`Selected printer for OTP: ${target.name}`);
      setTimeout(() => setActionSuccess(null), 2500);
    }
  };

  // QR Code Modal for two-device / customer mobile upload
  const [isQrModalOpen, setIsQrModalOpen] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  // Queue of waiting customer jobs
  const [pendingQueue, setPendingQueue] = useState<PrintJob[]>([]);
  const [isQueueLoading, setIsQueueLoading] = useState(false);

  // Document preview modal
  const [previewFile, setPreviewFile] = useState<UploadedFileMeta | null>(null);

  const otpInputRef = useRef<HTMLInputElement>(null);

  // Keyboard shortcut: press '/' to focus OTP input quickly from anywhere on the desk
  useEffect(() => {
    const handleSlashShortcut = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable) return;
      e.preventDefault();
      otpInputRef.current?.focus();
    };
    window.addEventListener('keydown', handleSlashShortcut);
    return () => window.removeEventListener('keydown', handleSlashShortcut);
  }, []);

  const rawOrigin = typeof window !== 'undefined' ? window.location.origin : '';
  const activeShopSlug = shopSettings?.shopSlug || (typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('shop') : '') || '';
  const currentCounterUrl = activeShopSlug ? `${rawOrigin}/?shop=${encodeURIComponent(activeShopSlug)}` : rawOrigin;

  // Fetch pending / active counter queue
  const fetchQueue = async () => {
    setIsQueueLoading(true);
    try {
      const shopSlugParam = shopSettings?.shopSlug || (typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('shop') : '') || '';
      const fetchUrl = shopSlugParam ? `/api/jobs?status=active&shop=${encodeURIComponent(shopSlugParam)}` : '/api/jobs?status=active';
      const res = await fetch(fetchUrl);
      const data = await res.json();
      if (res.ok && data.success && Array.isArray(data.jobs)) {
        setPendingQueue(data.jobs);
      }
    } catch (err) {
      console.warn('Queue fetch error:', err);
    } finally {
      setIsQueueLoading(false);
    }
  };

  useEffect(() => {
    fetchQueue();

    const shopSlugParam = shopSettings?.shopSlug || (typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('shop') : '') || '';

    let unsubscribe: (() => void) | undefined;
    try {
      unsubscribe = onSnapshot(collection(db, 'print_jobs'), (snapshot) => {
        const liveJobs: PrintJob[] = [];
        snapshot.forEach((docSnap) => {
          const item = docSnap.data() as PrintJob;
          if (item && (item.id || item.otp)) {
            // Filter by shop if this counter desk belongs to a specific tenant
            if (shopSlugParam && item.shopSlug && item.shopSlug.toLowerCase() !== shopSlugParam.toLowerCase()) {
              return;
            }
            // Keep active queue items (not collected/finished)
            if (item.status !== 'collected') {
              liveJobs.push({ ...item, id: item.id || docSnap.id });
            }
          }
        });
        liveJobs.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
        setPendingQueue(liveJobs);
      }, (err) => {
        console.warn('Real-time Firestore queue sync error:', err);
      });
    } catch (e) {
      console.warn('Could not attach Firestore queue listener:', e);
    }

    const interval = setInterval(fetchQueue, 5000);
    return () => {
      if (unsubscribe) unsubscribe();
      clearInterval(interval);
    };
  }, [shopSettings?.shopSlug]);

  // Sync active open job with Firestore in real-time
  useEffect(() => {
    if (!activeJob?.id) return;
    let unsub: (() => void) | undefined;
    try {
      unsub = onSnapshot(doc(db, 'print_jobs', activeJob.id), (snap) => {
        if (snap.exists()) {
          const data = snap.data() as PrintJob;
          setActiveJob(prev => (prev ? { ...prev, ...data, id: snap.id } : null));
        }
      });
    } catch (e) {
      // ignore
    }
    return () => {
      if (unsub) unsub();
    };
  }, [activeJob?.id]);

  // Fetch job by OTP (Multi-tier resilient lookup: Memory Queue -> Firestore DB -> Server API -> Peer)
  const handleLookupOtp = async (codeToLookup?: string) => {
    const raw = codeToLookup !== undefined ? codeToLookup : otpInput;
    const code = raw.replace(/\D/g, '').slice(0, 4);

    if (!code || code.length !== 4) {
      setErrorMsg('Please enter a valid 4-digit numeric code.');
      return;
    }

    if (isLoading) return;

    setIsLoading(true);
    setErrorMsg(null);
    setActionSuccess(null);

    try {
      let foundJob: PrintJob | null = null;

      // Tier 1: Check in-memory pending queue (0ms instantaneous match!)
      const memMatch = pendingQueue.find(
        (j) => String(j.otp).trim() === code || String(j.id).trim() === code
      );
      if (memMatch) {
        foundJob = memMatch;
      }

      // Tier 2: Direct Real-Time Firestore Query (scoped to active shop when present)
      if (!foundJob) {
        try {
          const qOtp = query(
            collection(db, 'print_jobs'),
            where('otp', '==', code),
            limit(15)
          );
          const snapOtp = await getDocs(qOtp);
          if (!snapOtp.empty) {
            const cleanSlug = (activeShopSlug || '').trim().toLowerCase();
            const cleanNorm = cleanSlug.replace(/[^a-z0-9]/g, '');
            const list = snapOtp.docs
              .map((d) => ({ ...d.data(), id: d.data().id || d.id } as PrintJob))
              .filter((j) => {
                if (!cleanSlug) return true;
                const sSlug = (j.shopSlug || j.settings?.shopSlug || '').toLowerCase();
                const sId = (j.shopId || j.settings?.shopId || '').toLowerCase();
                const sSlugNorm = sSlug.replace(/[^a-z0-9]/g, '');
                const sIdNorm = sId.replace(/[^a-z0-9]/g, '');
                return (
                  sSlug === cleanSlug ||
                  sId === cleanSlug ||
                  (Boolean(cleanNorm) && (sSlugNorm === cleanNorm || sIdNorm === cleanNorm))
                );
              });
            if (list.length > 0) {
              list.sort((a, b) => {
                const isAActive = a.status === 'pending' || a.status === 'received';
                const isBActive = b.status === 'pending' || b.status === 'received';
                if (isAActive && !isBActive) return -1;
                if (!isAActive && isBActive) return 1;
                return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
              });
              foundJob = list[0];
            }
          } else {
            // Try direct doc ID
            const directSnap = await getDoc(doc(db, 'print_jobs', code));
            if (directSnap.exists()) {
              const candidate = { ...directSnap.data(), id: directSnap.id } as PrintJob;
              const cleanSlug = (activeShopSlug || '').trim().toLowerCase();
              const sSlug = (candidate.shopSlug || candidate.settings?.shopSlug || '').toLowerCase();
              if (!cleanSlug || sSlug === cleanSlug) {
                foundJob = candidate;
              }
            }
          }
        } catch (fsErr) {
          console.warn('Direct Firestore lookup notice:', fsErr);
        }
      }

      // Tier 3: Local Server Endpoint with Safe Text Parsing (scoped to active shop)
      if (!foundJob) {
        try {
          const lookupUrl = activeShopSlug
            ? `/api/jobs/lookup/${code}?shop=${encodeURIComponent(activeShopSlug)}`
            : `/api/jobs/lookup/${code}`;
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
        } catch (fetchErr) {
          console.warn('Server lookup notice:', fetchErr);
        }
      }

      // Tier 4: Peer domain fallback for preview environments
      if (!foundJob && typeof window !== 'undefined') {
        let peerHost = '';
        if (window.location.hostname.includes('ais-dev')) {
          peerHost = window.location.hostname.replace('ais-dev', 'ais-pre');
        } else if (window.location.hostname.includes('ais-pre')) {
          peerHost = window.location.hostname.replace('ais-pre', 'ais-dev');
        }

        if (peerHost) {
          try {
            const peerRes = await fetch(`https://${peerHost}/api/jobs/lookup/${code}`, {
              credentials: 'omit',
            });
            const peerText = await peerRes.text();
            let peerData: any = null;
            try {
              if (peerText && (peerText.startsWith('{') || peerText.startsWith('['))) {
                peerData = JSON.parse(peerText);
              }
            } catch {}

            if (peerRes.ok && peerData?.success && peerData?.job) {
              foundJob = peerData.job;
              // Sync to local server and Firestore so current instance has it
              try {
                await fetch('/api/jobs/sync', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify(peerData.job),
                });
              } catch (e) {}
              setActionSuccess(`Job synced for OTP ${code}!`);
            }
          } catch (peerErr) {
            // Ignore peer network error
          }
        }
      }

      if (!foundJob) {
        setErrorMsg(`No active print job found for OTP ${code}. Verify the customer uploaded documents using: ${currentCounterUrl}`);
        setActiveJob(null);
        return;
      }

      setActiveJob(foundJob);
      setOtpInput(code);

      // Auto mark as 'received' (operator actively inspecting)
      if (foundJob.status === 'pending') {
        updateJobStatus(foundJob.id, 'received', false);
      }
    } catch (err: any) {
      console.warn('Lookup caught error:', err);
      setErrorMsg(`No active print job found for OTP ${code}.`);
      setActiveJob(null);
    } finally {
      setIsLoading(false);
    }
  };

  // Copy counter direct URL
  const handleCopyCounterLink = () => {
    if (!currentCounterUrl) return;
    navigator.clipboard.writeText(currentCounterUrl);
    soundEffects.playCopyPing();
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2500);
  };

  // Update status (e.g. printed, paid, collected)
  const updateJobStatus = async (
    jobId: string,
    status: PrintJob['status'],
    showNotification = true
  ) => {
    // 1. Optimistic state updates
    setActiveJob((prev) => (prev && prev.id === jobId ? { ...prev, status } : prev));
    setPendingQueue((prev) => prev.map((j) => (j.id === jobId ? { ...j, status } : j)));
    soundEffects.playStatusChange(status);
    if (showNotification) {
      setActionSuccess(`Job marked as "${status.toUpperCase()}".`);
      setTimeout(() => setActionSuccess(null), 3000);
    }

    const activeSlug = activeShopSlug || shopSettings?.shopSlug;
    const activeId = shopSettings?.shopId;
    const shopMeta = {
      ...(activeSlug ? { shopSlug: activeSlug } : {}),
      ...(activeId ? { shopId: activeId } : {}),
    };

    // 2. Direct Firestore update
    try {
      await updateDoc(doc(db, 'print_jobs', jobId), { status, ...shopMeta });
    } catch (fsErr) {
      console.warn('Firestore direct status update notice:', fsErr);
    }

    // 3. Server API update with safe parsing
    try {
      const res = await fetch(`/api/jobs/${jobId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status, ...shopMeta }),
      });
      const text = await res.text();
      let data: any = null;
      try {
        if (text && (text.startsWith('{') || text.startsWith('['))) {
          data = JSON.parse(text);
        }
      } catch {}
      if (data?.job) {
        setActiveJob(data.job);
      }
    } catch (err: any) {
      console.warn('Server status update notice:', err);
    }
  };

  // Update payment status (paid / unpaid)
  const togglePayment = async (jobId: string, current: 'paid' | 'unpaid') => {
    const nextStatus = current === 'paid' ? 'unpaid' : 'paid';
    setActiveJob((prev) => (prev && prev.id === jobId ? { ...prev, paymentStatus: nextStatus } : prev));
    setPendingQueue((prev) => prev.map((j) => (j.id === jobId ? { ...j, paymentStatus: nextStatus } : j)));

    if (nextStatus === 'paid') {
      soundEffects.playPaymentSuccess();
    } else {
      soundEffects.playOptionTick();
    }
    setActionSuccess(`Payment updated to ${nextStatus.toUpperCase()}`);
    setTimeout(() => setActionSuccess(null), 3000);

    const activeSlug = activeShopSlug || shopSettings?.shopSlug;
    const activeId = shopSettings?.shopId;
    const shopMeta = {
      ...(activeSlug ? { shopSlug: activeSlug } : {}),
      ...(activeId ? { shopId: activeId } : {}),
    };

    // Direct Firestore update
    try {
      await updateDoc(doc(db, 'print_jobs', jobId), { paymentStatus: nextStatus, ...shopMeta });
    } catch (fsErr) {
      console.warn('Firestore payment update notice:', fsErr);
    }

    // Server API update with safe parsing
    try {
      const res = await fetch(`/api/jobs/${jobId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ paymentStatus: nextStatus, ...shopMeta }),
      });
      const text = await res.text();
      let data: any = null;
      try {
        if (text && (text.startsWith('{') || text.startsWith('['))) {
          data = JSON.parse(text);
        }
      } catch {}
      if (data?.job) {
        setActiveJob(data.job);
      }
    } catch (err) {
      console.warn('Server payment update notice:', err);
    }
  };

  // Dedicated atomic handler for Mark as Printed
  const handleMarkAsPrinted = async () => {
    if (!activeJob) return;
    setIsFulfilling(true);
    setErrorMsg(null);
    const targetId = activeJob.id;
    const targetOtp = activeJob.otp;

    soundEffects.playStatusChange('printed');
    setActiveJob((prev) => (prev ? { ...prev, status: 'printed' } : null));
    setPendingQueue((prev) => prev.map((j) => (j.id === targetId ? { ...j, status: 'printed' } : j)));
    setActionSuccess(`✓ Order OTP ${targetOtp} marked as PRINTED!`);
    setTimeout(() => setActionSuccess(null), 3500);

    const activeSlug = activeShopSlug || shopSettings?.shopSlug;
    const activeId = shopSettings?.shopId;
    const shopMeta = {
      ...(activeSlug ? { shopSlug: activeSlug } : {}),
      ...(activeId ? { shopId: activeId } : {}),
    };

    // Direct Firestore update
    try {
      await updateDoc(doc(db, 'print_jobs', targetId), { status: 'printed', ...shopMeta });
    } catch (fsErr) {
      console.warn('Firestore mark printed notice:', fsErr);
    }

    // Server API update with safe parsing
    try {
      const res = await fetch(`/api/jobs/${targetId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'printed', ...shopMeta }),
      });
      const text = await res.text();
      let data: any = null;
      try {
        if (text && (text.startsWith('{') || text.startsWith('['))) {
          data = JSON.parse(text);
        }
      } catch {}
      if (data?.job) {
        setActiveJob(data.job);
      }
    } catch (err: any) {
      console.warn('Server mark printed notice:', err);
    } finally {
      setIsFulfilling(false);
    }
  };

  // Dedicated atomic handler for Complete & Deliver
  const handleCompleteAndDeliver = async () => {
    if (!activeJob) return;
    setIsFulfilling(true);
    setErrorMsg(null);
    const targetId = activeJob.id;
    const targetOtp = activeJob.otp;
    const isAlreadyPaid = activeJob.paymentStatus === 'paid';
    const paymentMethod = isAlreadyPaid ? (activeJob.paymentMethod || 'online_gpay') : 'counter';
    const notes = activeJob.notes || 'Completed, paid and delivered to customer at counter desk';

    const activeSlug = activeShopSlug || shopSettings?.shopSlug;
    const activeId = shopSettings?.shopId;
    const shopMeta = {
      ...(activeSlug ? { shopSlug: activeSlug } : {}),
      ...(activeId ? { shopId: activeId } : {}),
    };

    soundEffects.playPaymentSuccess();
    setActiveJob((prev) => (prev ? { ...prev, status: 'collected', paymentStatus: 'paid', paymentMethod, notes, ...shopMeta } : null));
    setPendingQueue((prev) => prev.filter((j) => j.id !== targetId));
    setActionSuccess(`🎉 Order OTP ${targetOtp} COMPLETED & DELIVERED!`);
    setTimeout(() => setActionSuccess(null), 4000);

    // Direct Firestore update
    try {
      await updateDoc(doc(db, 'print_jobs', targetId), {
        status: 'collected',
        paymentStatus: 'paid',
        paymentMethod,
        notes,
        ...shopMeta,
      });
    } catch (fsErr) {
      console.warn('Firestore complete deliver notice:', fsErr);
    }

    // Server API update with safe parsing
    try {
      const res = await fetch(`/api/jobs/${targetId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: 'collected',
          paymentStatus: 'paid',
          paymentMethod,
          notes,
          ...shopMeta,
        }),
      });
      const text = await res.text();
      let data: any = null;
      try {
        if (text && (text.startsWith('{') || text.startsWith('['))) {
          data = JSON.parse(text);
        }
      } catch {}
      if (data?.job) {
        setActiveJob(data.job);
      }
    } catch (err: any) {
      console.warn('Server complete deliver notice:', err);
    } finally {
      setIsFulfilling(false);
    }
  };

  // Sync autoSettings with active customer job
  useEffect(() => {
    if (activeJob) {
      setAutoSettings({
        orientation: activeJob.settings?.orientation || 'portrait',
        scale: activeJob.settings?.scale || 'fit',
        colorMode: activeJob.settings?.colorMode || 'bw',
        paperSize: (activeJob.settings?.paperSize as any) || 'A4',
        rotation: 0,
        copies: activeJob.settings?.copies || 1,
      });
    }
  }, [activeJob?.id]);

  const getMachineProfileForDevice = (printer?: ShopPrinterDevice): PrinterMachineProfile => {
    if (!printer) return 'machine_1_normal';
    if (printer.type === 'glossy_photo') return 'machine_2_glossy';
    if (printer.type === 'heavy_stock') return 'machine_3_heavy';
    return 'machine_1_normal';
  };

  const executePrintToSelectedDevice = async (filesToPrint: UploadedFileMeta[]) => {
    if (!activeJob || filesToPrint.length === 0) return;
    const selectedPrinter =
      shopPrinters.find((p) => p.id === jobPrinterId) ||
      shopPrinters.find((p) => p.isDefault) ||
      shopPrinters[0];

    const machineLabel = selectedPrinter ? selectedPrinter.name : 'Default Printer';
    const machineProfile = getMachineProfileForDevice(selectedPrinter);
    const ownerPin =
      shopSettings?.ownerPin ||
      (typeof window !== 'undefined' ? sessionStorage.getItem('copy_owner_pin') : '') ||
      '';

    setErrorMsg(null);
    let dispatchedToLiveStation = false;

    // Attempt direct Print Dispatch via Counter PC Print Station when shopSlug & PIN are available
    if (activeShopSlug && ownerPin && selectedPrinter) {
      try {
        const res = await fetch('/api/print-dispatch', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-owner-pin': ownerPin,
          },
          body: JSON.stringify({
            jobId: activeJob.id,
            otp: activeJob.otp,
            shopSlug: activeShopSlug,
            pin: ownerPin,
            printerId: selectedPrinter.id,
            files: filesToPrint,
            requireConnected: true,
            settings: {
              ...autoSettings,
              duplex: activeJob.settings?.duplex || 'single',
            },
          }),
        });
        const data = await res.json().catch(() => null);
        if (res.ok && data?.success && data?.dispatch) {
          if (data.agentConnected) {
            dispatchedToLiveStation = true;
            setActiveDispatch({
              id: data.dispatch.id,
              printerName: selectedPrinter.name,
              status: 'queued',
            });
            setActionSuccess(`Sent ${filesToPrint.length} file(s) directly to "${selectedPrinter.name}"!`);
            soundEffects.playPaymentSuccess();
            setTimeout(() => setActionSuccess(null), 4000);
          }
        }
      } catch {
        // Fallback smoothly to browser direct print
      }
    }

    if (!dispatchedToLiveStation) {
      setActionSuccess(`Printing ${filesToPrint.length} file(s) to ${machineLabel}...`);
      for (const file of filesToPrint) {
        await triggerAutoPrint(file.url, file.originalName, file.mimeType, {
          ...autoSettings,
          printerMachineProfile: machineProfile,
          machineLabel,
        });
      }
      soundEffects.playPaymentSuccess();
      updateJobStatus(activeJob.id, 'printed');
      setTimeout(() => setActionSuccess(null), 4000);
    }
  };

  // Print single file: Automatic (Direct machine output) vs Manual (OS settings)
  const handlePrintFile = async (file: UploadedFileMeta) => {
    if (printMode === 'automatic') {
      await executePrintToSelectedDevice([file]);
    } else {
      triggerSystemPrint(file.url, file.originalName, file.mimeType);
      setActionSuccess(`Opening manual system print settings for ${file.originalName}`);
      setTimeout(() => setActionSuccess(null), 3000);
    }
  };

  // Print all documents in the job
  const handlePrintAll = async () => {
    if (!activeJob || activeJob.files.length === 0) return;
    if (printMode === 'automatic') {
      await executePrintToSelectedDevice(activeJob.files);
    } else {
      activeJob.files.forEach((file, index) => {
        setTimeout(() => {
          triggerSystemPrint(file.url, file.originalName, file.mimeType);
        }, index * 800);
      });
      setActionSuccess(`Opening system print dialogs for all ${activeJob.files.length} documents...`);
      setTimeout(() => setActionSuccess(null), 4000);
    }
  };

  const currency = shopSettings?.currency || '₹';

  const queueStats = pendingQueue.reduce(
    (acc, j) => {
      acc.totalValue += j.pricing?.totalPrice || 0;
      if (j.paymentStatus !== 'paid') {
        acc.unpaidValue += j.pricing?.totalPrice || 0;
        acc.unpaidCount += 1;
      }
      if (j.settings?.colorMode === 'color') acc.colorCount += 1;
      else acc.bwCount += 1;
      return acc;
    },
    { totalValue: 0, unpaidValue: 0, unpaidCount: 0, colorCount: 0, bwCount: 0 }
  );

  const getWhatsAppPickupUrl = (job: PrintJob) => {
    const digits = (job.customerPhone || '').replace(/\D/g, '');
    if (digits.length < 8) return null;
    const phone = digits.length === 10 ? `91${digits}` : digits;
    const shop = shopSettings?.shopName || 'our print shop';
    const paymentLine =
      job.paymentStatus === 'paid'
        ? `Payment: Paid (${currency}${job.pricing.totalPrice.toFixed(2)})`
        : `Amount Due: ${currency}${job.pricing.totalPrice.toFixed(2)}`;
    const text = `Hello ${job.customerName || 'Customer'}, your print order (OTP: ${job.otp}) at ${shop} is ready for pickup. ${paymentLine}. Thank you!`;
    return `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
  };

  return (
    <div className="pb-12">
      {/* Top OTP Terminal & Counter Portal Header */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-5 sm:p-6 shadow-xs mb-6 transition-colors">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-800">
          <div>
            <div className="flex items-center space-x-2">
              <span className="text-[10px] font-extrabold uppercase tracking-widest text-indigo-600 dark:text-yellow-400 bg-indigo-50 dark:bg-yellow-950/60 px-2.5 py-0.5 rounded-full border border-indigo-200 dark:border-yellow-800/80">
                Live Counter Terminal
              </span>
              <span className="inline-flex items-center text-[10px] font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 px-2 py-0.5 rounded-full border border-emerald-200 dark:border-emerald-800">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse mr-1" />
                Ready for Pickup
              </span>
            </div>
            <h2 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-slate-100 tracking-tight mt-1">
              Enter Customer 4-Digit OTP
            </h2>
          </div>

          {/* Quick Counter Link & QR Poster Trigger */}
          <div className="flex items-center space-x-2 shrink-0">
            <button
              type="button"
              onClick={handleCopyCounterLink}
              className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold transition-all flex items-center space-x-1 cursor-pointer"
              title="Copy customer upload URL"
            >
              {copiedLink ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span>Copied!</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5 text-indigo-600 dark:text-yellow-400" />
                  <span>Copy Link</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => window.open(currentCounterUrl, '_blank')}
              className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold transition-all flex items-center space-x-1 cursor-pointer"
              title="Open customer upload portal in a new tab"
            >
              <ExternalLink className="w-3.5 h-3.5 text-slate-600 dark:text-slate-400" />
              <span>Open Kiosk</span>
            </button>

            <button
              id="show-qr-poster-btn"
              type="button"
              onClick={() => setIsQrModalOpen(true)}
              className="inline-flex items-center space-x-1.5 px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white text-xs font-extrabold shadow-sm transition-all cursor-pointer"
              title="Show QR code and printable poster"
            >
              <QrCode className="w-3.5 h-3.5 text-indigo-300 dark:text-yellow-400" />
              <span>Show QR</span>
            </button>
          </div>
        </div>

        {/* 4-Digit OTP Input Form */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleLookupOtp();
          }}
          className="mt-4"
        >
          <div className="flex flex-col sm:flex-row items-center gap-3">
            <div className="relative flex-1 w-full">
              <input
                ref={otpInputRef}
                id="owner-otp-input"
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={4}
                value={otpInput}
                onChange={(e) => {
                  const cleaned = e.target.value.replace(/\D/g, '').slice(0, 4);
                  setOtpInput(cleaned);
                  if (cleaned.length === 4) {
                    handleLookupOtp(cleaned);
                  }
                }}
                placeholder="Enter 4-digit OTP (e.g. 1234)"
                className="w-full bg-slate-50 dark:bg-slate-800 border-2 border-slate-200 dark:border-slate-700 focus:border-indigo-600 dark:focus:border-yellow-400 focus:bg-white dark:focus:bg-slate-900 rounded-2xl py-3.5 px-4 text-center sm:text-left text-2xl sm:text-3xl font-black text-slate-900 dark:text-slate-100 tracking-[0.2em] outline-none transition-all shadow-inner"
                autoFocus
              />
            </div>

            <div className="flex items-center space-x-2 w-full sm:w-auto">
              <button
                id="fetch-job-btn"
                type="submit"
                disabled={isLoading || otpInput.replace(/\D/g, '').length !== 4}
                className="flex-1 sm:flex-initial py-3.5 px-6 rounded-2xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white font-extrabold text-sm shadow-md shadow-indigo-600/20 transition-all flex items-center justify-center space-x-2 cursor-pointer active:scale-[0.99]"
              >
                {isLoading ? (
                  <div className="w-4 h-4 border-2 border-white/50 border-t-white rounded-full animate-spin" />
                ) : (
                  <>
                    <Search className="w-4 h-4" />
                    <span>Fetch Customer Job</span>
                  </>
                )}
              </button>

              {otpInput && (
                <button
                  type="button"
                  onClick={() => {
                    setOtpInput('');
                    setErrorMsg(null);
                    otpInputRef.current?.focus();
                  }}
                  className="px-4 py-3.5 rounded-2xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-bold text-slate-600 dark:text-slate-300 cursor-pointer"
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          {errorMsg && (
            <div className="mt-3 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-semibold flex items-center space-x-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {actionSuccess && (
            <div className="mt-3 p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-xs font-bold flex items-center space-x-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{actionSuccess}</span>
            </div>
          )}
        </form>
      </div>

      {/* 1. DIRECTLY SHOW CUSTOMER PRINTING JOB AT FIRST */}
      {activeJob && (
        <div className="bg-white dark:bg-slate-900 border-2 border-indigo-600 dark:border-yellow-400 rounded-3xl p-5 sm:p-7 shadow-lg space-y-5 mb-8 relative overflow-hidden transition-colors">
          {/* Top highlight bar */}
          <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-indigo-600 via-indigo-500 to-emerald-500" />

          {/* Job Banner */}
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 sm:gap-4 pb-4 border-b border-slate-100 dark:border-slate-800">
            <div className="min-w-0">
              <div className="flex items-center space-x-2 flex-wrap gap-y-1">
                <span className="px-3 py-1 rounded-xl text-sm font-black bg-indigo-600 dark:bg-yellow-400 text-white dark:text-slate-950 tracking-widest shadow-xs">
                  OTP: {activeJob.otp}
                </span>
                <span className="text-xs font-extrabold uppercase tracking-wide text-indigo-700 dark:text-yellow-400 bg-indigo-50 dark:bg-yellow-950/60 px-2.5 py-0.5 rounded-full border border-indigo-200 dark:border-yellow-800/80">
                  Active Customer Print Job
                </span>
              </div>
              <h2 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-slate-100 mt-1 tracking-tight">
                {activeJob.customerName || 'Counter Customer'}
              </h2>
              <div className="flex items-center space-x-3 text-xs text-slate-500 dark:text-slate-400 mt-1 flex-wrap">
                {activeJob.customerPhone && <span>Phone: {activeJob.customerPhone}</span>}
                <span>
                  Received:{' '}
                  {new Date(activeJob.createdAt).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              </div>
            </div>

            <div className="flex items-center space-x-2 flex-wrap gap-y-1.5 self-start sm:self-auto shrink-0">
              {/* Status Badge */}
              <span
                className={`px-3 py-1 rounded-full text-xs font-extrabold uppercase tracking-wide ${
                  activeJob.status === 'printed'
                    ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800'
                    : activeJob.status === 'collected'
                    ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                    : 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300 border border-amber-200 dark:border-amber-800'
                }`}
              >
                {activeJob.status}
              </span>

              {/* Payment Badge */}
              <button
                type="button"
                onClick={() => togglePayment(activeJob.id, activeJob.paymentStatus)}
                className={`px-3 py-1 rounded-full text-xs font-bold border transition-colors cursor-pointer ${
                  activeJob.paymentStatus === 'paid'
                    ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700 hover:bg-emerald-100 dark:hover:bg-emerald-900/60'
                    : 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800 hover:bg-rose-100 dark:hover:bg-rose-900/60'
                }`}
              >
                {activeJob.paymentStatus === 'paid'
                  ? (activeJob.paymentMethod?.includes('online') || activeJob.notes?.toLowerCase().includes('gpay') || activeJob.notes?.toLowerCase().includes('online')
                    ? 'PAID ONLINE (GPay / UPI) ✓'
                    : 'PAID ✓')
                  : 'UNPAID • Pay at Counter'}
              </button>
            </div>
          </div>

          {/* Print Specifications Summary Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 bg-slate-50 dark:bg-slate-800/60 p-4 rounded-2xl border border-slate-200 dark:border-slate-700">
            <div>
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 dark:text-slate-500 block mb-0.5">
                Color Mode
              </span>
              <span
                className={`text-xs sm:text-sm font-extrabold ${
                  activeJob.settings.colorMode === 'color' ? 'text-indigo-600 dark:text-yellow-400' : 'text-slate-900 dark:text-slate-100'
                }`}
              >
                {activeJob.settings.colorMode === 'color' ? 'Full Color' : 'Black & White'}
              </span>
            </div>

            <div>
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 dark:text-slate-500 block mb-0.5">
                Copies / Sets
              </span>
              <span className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100">
                {activeJob.settings.copies} Copy{activeJob.settings.copies > 1 ? 's' : ''}
              </span>
            </div>

            <div>
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 dark:text-slate-500 block mb-0.5">
                Size &amp; Duplex
              </span>
              <span className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100">
                {activeJob.settings.paperSize} •{' '}
                {activeJob.settings.duplex === 'double' ? 'Double' : 'Single'}
              </span>
            </div>

            <div>
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 dark:text-slate-500 block mb-0.5">
                Orientation &amp; Scale
              </span>
              <span className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 block">
                {activeJob.settings.orientation === 'landscape' ? 'Horizontal' : 'Vertical'} •{' '}
                {activeJob.settings.scale === 'original' ? 'Original' : 'Fit'}
              </span>
            </div>

            <div>
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 dark:text-slate-500 block mb-0.5">
                Total Price
              </span>
              <span className="text-base sm:text-lg font-black text-slate-900 dark:text-slate-100">
                {currency}{activeJob.pricing.totalPrice.toFixed(2)}
              </span>
            </div>
          </div>

          {activeJob.notes && (
            <div className="p-3 bg-indigo-50/40 dark:bg-slate-800 border border-indigo-100 dark:border-slate-700 rounded-xl text-xs">
              <span className="font-extrabold text-indigo-700 dark:text-yellow-400">Customer Instructions: </span>
              <span className="text-slate-700 dark:text-slate-300">{activeJob.notes}</span>
            </div>
          )}

          {/* Print Mode Selector & Pre-Print Controls */}
          <div className="p-4 sm:p-5 rounded-2xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-700">
              <div className="flex items-center space-x-2">
                <Sliders className="w-4 h-4 text-indigo-600 dark:text-yellow-400" />
                <h4 className="text-xs sm:text-sm font-black text-slate-900 dark:text-slate-100 uppercase tracking-wide">
                  Print Execution &amp; Printer Routing
                </h4>
              </div>

              <div className="flex items-center space-x-2">
                {/* Toggle: Automatic vs Manual */}
                <div className="inline-flex items-center p-1 rounded-xl bg-slate-200/80 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs font-black">
                  <button
                    type="button"
                    onClick={() => setPrintMode('automatic')}
                    className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                      printMode === 'automatic'
                        ? 'bg-indigo-600 dark:bg-yellow-400 text-white dark:text-slate-950 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    <Zap className="w-3.5 h-3.5 text-yellow-300 dark:text-slate-950" />
                    <span>Automatic (Auto Print)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setPrintMode('manual')}
                    className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                      printMode === 'manual'
                        ? 'bg-indigo-600 dark:bg-yellow-400 text-white dark:text-slate-950 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    <Settings2 className="w-3.5 h-3.5" />
                    <span>Manual (OS Dialog)</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Per-OTP Target Printing Device Dropdown Selector */}
            <div className="p-3.5 sm:p-4 rounded-2xl bg-white dark:bg-slate-900 border border-indigo-200 dark:border-slate-700 space-y-2.5 shadow-2xs">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <label
                  htmlFor="otp-printer-select-dropdown"
                  className="text-xs font-black text-slate-900 dark:text-slate-100 flex items-center space-x-2"
                >
                  <Printer className="w-4 h-4 text-indigo-600 dark:text-yellow-400 shrink-0" />
                  <span>Select Printing Device for OTP {activeJob.otp}</span>
                </label>

                <div className="flex items-center space-x-2">
                  <span
                    className={`inline-flex items-center text-[10px] font-bold px-2.5 py-0.5 rounded-full border ${
                      shopSettings?.printStationStatus?.connected
                        ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full mr-1.5 ${
                        shopSettings?.printStationStatus?.connected ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'
                      }`}
                    />
                    {shopSettings?.printStationStatus?.connected
                      ? `Counter Station Online (${shopSettings.printStationStatus.pcName || 'PC'})`
                      : 'Browser Print Mode'}
                  </span>

                  {onManagePrinters && (
                    <button
                      type="button"
                      onClick={onManagePrinters}
                      className="text-[11px] font-bold text-indigo-600 dark:text-yellow-400 hover:underline cursor-pointer"
                    >
                      Manage Printers
                    </button>
                  )}
                </div>
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                <select
                  id="otp-printer-select-dropdown"
                  value={jobPrinterId}
                  onChange={(e) => handleSelectJobPrinter(e.target.value)}
                  className="flex-1 bg-slate-50 dark:bg-slate-800 border-2 border-indigo-200 dark:border-slate-700 focus:border-indigo-600 dark:focus:border-yellow-400 rounded-xl px-3.5 py-2.5 text-xs sm:text-sm font-extrabold text-slate-900 dark:text-slate-100 outline-none cursor-pointer transition-colors"
                >
                  {shopPrinters.map((printer) => (
                    <option key={printer.id} value={printer.id}>
                      {printer.name} — {PRINTER_TYPE_LABELS[printer.type] || 'Printer'} ({printer.systemPrinterName})
                      {printer.isDefault ? ' ★ Default' : ''}
                    </option>
                  ))}
                </select>
              </div>

              {activeDispatch && (
                <div
                  className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center justify-between border ${
                    activeDispatch.status === 'completed'
                      ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                      : activeDispatch.status === 'failed'
                      ? 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800'
                      : 'bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800'
                  }`}
                >
                  <span>
                    Target Machine: <strong>{activeDispatch.printerName}</strong>
                  </span>
                  <span className="uppercase tracking-wider text-[10px]">
                    {activeDispatch.status === 'queued'
                      ? 'Sending to Counter PC...'
                      : activeDispatch.status === 'printing'
                      ? 'Printing Now...'
                      : activeDispatch.status === 'completed'
                      ? 'Printed on Hardware ✓'
                      : `Error: ${activeDispatch.error || 'Failed'}`}
                  </span>
                </div>
              )}
            </div>

            {/* When Automatic Mode is Selected */}
            {printMode === 'automatic' ? (
              <div className="space-y-2.5 pt-2 border-t border-slate-200/80 dark:border-slate-700/80">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-extrabold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                    Machine Pre-Set Layout
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
                  {/* Orientation */}
                  <div className="p-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                    <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 block mb-1">Orientation</span>
                    <select
                      value={autoSettings.orientation}
                      onChange={(e) => setAutoSettings({ ...autoSettings, orientation: e.target.value as any })}
                      className="w-full bg-transparent font-bold text-slate-800 dark:text-slate-100 outline-none text-xs"
                    >
                      <option value="portrait">Vertical (Portrait)</option>
                      <option value="landscape">Horizontal (Landscape)</option>
                    </select>
                  </div>

                  {/* Fit to Size / Scale */}
                  <div className="p-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                    <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 block mb-1">Scale / Sizing</span>
                    <select
                      value={autoSettings.scale}
                      onChange={(e) => setAutoSettings({ ...autoSettings, scale: e.target.value as any })}
                      className="w-full bg-transparent font-bold text-slate-800 dark:text-slate-100 outline-none text-xs"
                    >
                      <option value="fit">Fit to Paper Size</option>
                      <option value="original">Original (100%)</option>
                    </select>
                  </div>

                  {/* Color Mode */}
                  <div className="p-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                    <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 block mb-1">Color Mode</span>
                    <select
                      value={autoSettings.colorMode}
                      onChange={(e) => setAutoSettings({ ...autoSettings, colorMode: e.target.value as any })}
                      className="w-full bg-transparent font-bold text-slate-800 dark:text-slate-100 outline-none text-xs"
                    >
                      <option value="bw">Black &amp; White (Grayscale)</option>
                      <option value="color">Full Color</option>
                    </select>
                  </div>

                  {/* Paper Size */}
                  <div className="p-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                    <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 block mb-1">Paper Size</span>
                    <select
                      value={autoSettings.paperSize}
                      onChange={(e) => setAutoSettings({ ...autoSettings, paperSize: e.target.value as any })}
                      className="w-full bg-transparent font-bold text-slate-800 dark:text-slate-100 outline-none text-xs"
                    >
                      <option value="A4">A4 Standard</option>
                      <option value="A3">A3 Large</option>
                      <option value="Legal">Legal</option>
                      <option value="Letter">Letter</option>
                    </select>
                  </div>

                  {/* Rotation */}
                  <div className="p-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                    <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 block mb-1">Rotation</span>
                    <select
                      value={autoSettings.rotation}
                      onChange={(e) => setAutoSettings({ ...autoSettings, rotation: Number(e.target.value) })}
                      className="w-full bg-transparent font-bold text-slate-800 dark:text-slate-100 outline-none text-xs"
                    >
                      <option value={0}>0° (Normal)</option>
                      <option value={90}>90° (Clockwise)</option>
                      <option value={180}>180° (Invert)</option>
                      <option value={270}>270° (Counter)</option>
                    </select>
                  </div>
                </div>
              </div>
            ) : (
              /* When Manual Mode is Selected */
              <div className="p-3 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/80 rounded-xl text-xs">
                <span className="font-bold text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
                  <Settings2 className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                  <span>Manual OS Print Dialog Active</span>
                </span>
              </div>
            )}
          </div>

          {/* Uploaded Files Section */}
          <div>
            <div className="flex flex-col xs:flex-row xs:items-center justify-between gap-2 mb-3">
              <h3 className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-slate-100 flex items-center">
                <FileText className="w-4 h-4 mr-1.5 text-indigo-600 dark:text-yellow-400" />
                Customer Documents ({activeJob.files.length})
              </h3>

              {activeJob.files.length > 1 && (
                <button
                  id="owner-print-all-btn"
                  type="button"
                  onClick={handlePrintAll}
                  className={`inline-flex items-center space-x-1.5 px-3.5 py-1.5 rounded-xl text-white text-xs font-bold shadow-xs transition-all cursor-pointer self-start xs:self-auto ${
                    printMode === 'automatic'
                      ? 'bg-emerald-600 hover:bg-emerald-700'
                      : 'bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700'
                  }`}
                >
                  {printMode === 'automatic' ? (
                    <>
                      <Zap className="w-3.5 h-3.5 text-yellow-300" />
                      <span>⚡ Auto Print All ({activeJob.files.length})</span>
                    </>
                  ) : (
                    <>
                      <Printer className="w-3.5 h-3.5 text-indigo-300 dark:text-yellow-400" />
                      <span>🖨️ System Print All ({activeJob.files.length})</span>
                    </>
                  )}
                </button>
              )}
            </div>

            <div className="space-y-2">
              {activeJob.files.map((file, idx) => (
                <div
                  key={file.id || idx}
                  className="p-3 sm:p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3"
                >
                  <div className="flex items-center space-x-3 truncate min-w-0 w-full sm:w-auto">
                    <div className="w-10 h-10 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-indigo-600 dark:text-yellow-400 flex items-center justify-center shrink-0">
                      <FileText className="w-5 h-5" />
                    </div>
                    <div className="truncate min-w-0">
                      <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 truncate">{file.originalName}</p>
                      <p className="text-[11px] text-slate-400 dark:text-slate-500">
                        {(file.size / (1024 * 1024)).toFixed(2)} MB • {file.mimeType || 'Document'}
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2 w-full sm:w-auto sm:flex sm:items-center sm:space-x-2 shrink-0 justify-end">
                    <button
                      type="button"
                      onClick={() => setPreviewFile(file)}
                      className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold border border-slate-200 dark:border-slate-700 transition-colors flex items-center justify-center space-x-1 cursor-pointer"
                      title="Preview Document"
                    >
                      <Eye className="w-3.5 h-3.5 text-indigo-600 dark:text-yellow-400" />
                      <span>Preview</span>
                    </button>

                    <a
                      id={`owner-download-file-${idx}`}
                      href={file.downloadUrl}
                      download={file.originalName}
                      className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-bold border border-slate-200 dark:border-slate-700 transition-colors flex items-center justify-center space-x-1 shadow-2xs"
                      title="Download document to desktop for editing"
                    >
                      <Download className="w-3.5 h-3.5 text-slate-600 dark:text-slate-400" />
                      <span>Download</span>
                    </a>

                    <button
                      id={`owner-print-file-${idx}`}
                      type="button"
                      onClick={() => handlePrintFile(file)}
                      className={`px-3.5 py-1.5 rounded-xl text-white text-xs font-bold shadow-xs transition-all flex items-center justify-center space-x-1.5 cursor-pointer ${
                        printMode === 'automatic'
                          ? 'bg-emerald-600 hover:bg-emerald-700 active:scale-98'
                          : 'bg-indigo-600 hover:bg-indigo-700'
                      }`}
                      title={printMode === 'automatic' ? 'Auto Print directly to machine' : 'Open system print dialog'}
                    >
                      {printMode === 'automatic' ? (
                        <>
                          <Zap className="w-3.5 h-3.5 text-yellow-300" />
                          <span>AUTO PRINT</span>
                        </>
                      ) : (
                        <>
                          <Printer className="w-3.5 h-3.5" />
                          <span>PRINT</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Order Fulfillment Actions */}
          <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
            <div className="flex flex-col xs:flex-row items-stretch xs:items-center gap-2">
              <button
                type="button"
                onClick={handleMarkAsPrinted}
                disabled={isFulfilling || activeJob.status === 'printed' || activeJob.status === 'collected'}
                className="px-4 py-2.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 disabled:opacity-50 text-indigo-700 dark:bg-yellow-950/40 dark:text-yellow-300 dark:border-yellow-800/80 border border-indigo-200 text-xs font-bold transition-all flex items-center justify-center space-x-1.5 cursor-pointer shadow-xs"
              >
                <CheckCircle2 className={`w-4 h-4 ${isFulfilling ? 'animate-spin' : ''}`} />
                <span>
                  {isFulfilling
                    ? 'Updating...'
                    : activeJob.status === 'printed'
                    ? 'Printed ✓'
                    : 'Mark as Printed'}
                </span>
              </button>

              <button
                type="button"
                onClick={handleCompleteAndDeliver}
                disabled={isFulfilling || activeJob.status === 'collected'}
                className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold shadow-md shadow-emerald-950/20 transition-all flex items-center justify-center space-x-1.5 cursor-pointer"
              >
                <Sparkles className={`w-4 h-4 text-emerald-200 ${isFulfilling ? 'animate-pulse' : ''}`} />
                <span>
                  {isFulfilling
                    ? 'Delivering...'
                    : activeJob.status === 'collected'
                    ? 'Delivered & Complete ✓'
                    : 'Complete & Deliver'}
                </span>
              </button>

              {(() => {
                const waUrl = getWhatsAppPickupUrl(activeJob);
                if (!waUrl) return null;
                return (
                  <a
                    href={waUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="px-4 py-2.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/50 dark:hover:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-xs font-bold transition-all flex items-center justify-center space-x-1.5"
                    title="Notify customer on WhatsApp that their print is ready"
                  >
                    <MessageCircle className="w-4 h-4" />
                    <span>WhatsApp Ready</span>
                  </a>
                );
              })()}
            </div>

            <button
              type="button"
              onClick={() => {
                setActiveJob(null);
                setOtpInput('');
                otpInputRef.current?.focus();
              }}
              className="px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-center cursor-pointer transition-colors"
            >
              Close / Clear Job
            </button>
          </div>
        </div>
      )}

      {/* 2. THEN AFTER THAT SHOW THE WAITING QUEUE */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-5 sm:p-7 shadow-xs">
        <div className="flex items-center justify-between mb-4 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center space-x-2">
            <Clock className="w-4 h-4 text-indigo-600 dark:text-yellow-400" />
            <h3 className="text-base font-extrabold text-slate-900 dark:text-slate-100">
              Waiting Counter Queue ({pendingQueue.length})
            </h3>
          </div>
          <button
            type="button"
            onClick={fetchQueue}
            className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 transition-colors cursor-pointer rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
            title="Refresh queue"
          >
            <RefreshCw className={`w-4 h-4 ${isQueueLoading ? 'animate-spin' : ''}`} />
          </button>
        </div>

        {/* Waiting Queue Quick Stats Strip */}
        {pendingQueue.length > 0 && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 mb-5">
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/80">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 block">
                Queue Value
              </span>
              <span className="text-base font-black font-mono tabular-nums text-slate-900 dark:text-white">
                {currency}{queueStats.totalValue.toFixed(0)}
              </span>
            </div>
            <div className="p-3 rounded-xl bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200/70 dark:border-rose-800/60">
              <span className="text-[10px] font-bold uppercase tracking-wider text-rose-700 dark:text-rose-300 block">
                To Collect ({queueStats.unpaidCount})
              </span>
              <span className="text-base font-black font-mono tabular-nums text-rose-800 dark:text-rose-200">
                {currency}{queueStats.unpaidValue.toFixed(0)}
              </span>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/80">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 block">
                Black &amp; White
              </span>
              <span className="text-base font-black font-mono tabular-nums text-slate-900 dark:text-white">
                {queueStats.bwCount}
              </span>
            </div>
            <div className="p-3 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-800/60">
              <span className="text-[10px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300 block">
                Color Orders
              </span>
              <span className="text-base font-black font-mono tabular-nums text-amber-800 dark:text-amber-200">
                {queueStats.colorCount}
              </span>
            </div>
          </div>
        )}

        {pendingQueue.length === 0 ? (
          <div className="text-center py-8 sm:py-10 text-slate-400 dark:text-slate-500">
            <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500 flex items-center justify-center mx-auto mb-3">
              <Printer className="w-6 h-6" />
            </div>
            <p className="text-xs sm:text-sm font-bold text-slate-600 dark:text-slate-300">No waiting jobs in queue</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {pendingQueue.map((qJob) => {
              const isCurrentActive = activeJob?.id === qJob.id;
              return (
                <div
                  key={qJob.id}
                  onClick={() => {
                    setActiveJob(qJob);
                    setOtpInput(qJob.otp);
                    updateJobStatus(qJob.id, 'received', false);
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className={`p-3.5 sm:p-4 rounded-2xl border transition-all cursor-pointer flex flex-col justify-between gap-3 ${
                    isCurrentActive
                      ? 'bg-indigo-50/70 dark:bg-indigo-950/40 border-indigo-600 dark:border-yellow-400 ring-2 ring-indigo-500/30 shadow-xs'
                      : 'bg-slate-50/80 dark:bg-slate-800/60 border-slate-200/80 dark:border-slate-700/80 hover:bg-white dark:hover:bg-slate-800 hover:border-indigo-300 dark:hover:border-slate-600 hover:shadow-xs'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center space-x-2.5 min-w-0">
                      <div className="w-11 h-11 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 font-black text-base flex items-center justify-center shadow-xs shrink-0 tracking-wider">
                        {qJob.otp}
                      </div>
                      <div className="min-w-0">
                        <span className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 block truncate">
                          {qJob.customerName || 'Counter Customer'}
                        </span>
                        <p className="text-[11px] text-slate-400 dark:text-slate-500">
                          {new Date(qJob.createdAt).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </p>
                      </div>
                    </div>

                    <span
                      className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold shrink-0 ${
                        qJob.settings.colorMode === 'color'
                          ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800'
                          : 'bg-slate-200/60 dark:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-600'
                      }`}
                    >
                      {qJob.settings.colorMode === 'color' ? 'Color' : 'B/W'}
                    </span>
                  </div>

                  <div className="pt-2 border-t border-slate-200/80 dark:border-slate-700/80 flex items-center justify-between text-xs">
                    <span className="text-slate-500 dark:text-slate-400">
                      {qJob.files.length} doc{qJob.files.length > 1 ? 's' : ''} • {qJob.settings.copies} copy
                    </span>
                    <span className="font-black text-slate-900 dark:text-slate-100 text-sm">
                      {currency}{qJob.pricing.totalPrice.toFixed(2)}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* In-browser Document Viewer Modal */}
      {previewFile && (
        <FileViewerModal file={previewFile} onClose={() => setPreviewFile(null)} />
      )}

      {/* Customer Upload QR Modal */}
      <CustomerQrModal
        isOpen={isQrModalOpen}
        onClose={() => setIsQrModalOpen(false)}
        shopName={shopSettings?.shopName}
        shopSettings={shopSettings}
      />
    </div>
  );
};
