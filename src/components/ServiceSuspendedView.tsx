import React, { useState } from 'react';
import {
  AlertOctagon,
  PhoneCall,
  Mail,
  RefreshCw,
  ArrowLeft,
  Store,
  ExternalLink,
  CheckCircle2,
} from 'lucide-react';
import { ShopSettings } from '../types';

interface ServiceSuspendedViewProps {
  shopSettings: ShopSettings | null;
  shopSlug: string;
  onRefresh: () => Promise<void> | void;
  onBackToCustomer: () => void;
}

export const ServiceSuspendedView: React.FC<ServiceSuspendedViewProps> = ({
  shopSettings,
  shopSlug,
  onRefresh,
  onBackToCustomer,
}) => {
  const [refreshing, setRefreshing] = useState(false);
  const [checkedMessage, setCheckedMessage] = useState<string | null>(null);

  const handleCheckStatus = async () => {
    setRefreshing(true);
    setCheckedMessage(null);
    try {
      await onRefresh();
      const res = await fetch(`/api/settings?shop=${encodeURIComponent(shopSlug)}`);
      if (res.ok) {
        const data = await res.json();
        if (!data.isSuspended && data.status !== 'suspended') {
          setCheckedMessage('Account reactivated. Reloading...');
          setTimeout(() => {
            window.location.reload();
          }, 800);
          return;
        }
      }
      setCheckedMessage('Account is still paused.');
      setTimeout(() => setCheckedMessage(null), 3000);
    } catch {
      setCheckedMessage('Unable to reach server.');
    } finally {
      setRefreshing(false);
    }
  };

  const shopName = shopSettings?.shopName || 'This Store';
  const contact = shopSettings?.contactAdmin;

  return (
    <div className="min-h-[80vh] flex items-center justify-center p-4 sm:p-6 bg-slate-900/5 dark:bg-black/40">
      <div className="max-w-2xl w-full bg-white dark:bg-slate-900 rounded-3xl border border-rose-200 dark:border-rose-900/50 shadow-xl overflow-hidden">
        <div className="bg-slate-900 px-6 py-7 sm:py-8 text-white text-center border-b border-slate-800">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-rose-500/20 border border-rose-400/30 mb-4">
            <AlertOctagon className="w-7 h-7 text-rose-400" />
          </div>

          <div className="mb-2">
            <span className="inline-block px-3 py-1 rounded-full text-[11px] font-bold uppercase tracking-widest bg-rose-500/20 text-rose-200 border border-rose-400/30">
              Account Paused
            </span>
          </div>

          <h1 className="text-xl sm:text-2xl font-black tracking-tight text-white">
            Store Access Paused
          </h1>

          <p className="mt-2 text-xs sm:text-sm text-slate-300 max-w-md mx-auto">
            Counter operations for <strong className="text-white">{shopName}</strong> are currently paused. Contact support to restore access.
          </p>
        </div>

        <div className="p-6 sm:p-8 space-y-6">
          <div className="p-4 sm:p-5 rounded-2xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/50 space-y-3">
            <p className="text-xs text-rose-900 dark:text-rose-200 leading-relaxed">
              Your counter desk and online upload intake are temporarily paused until your plan or account status is updated.
            </p>

            <div className="grid grid-cols-2 gap-2 pt-2 border-t border-rose-200/60 dark:border-rose-900/50 text-[11px]">
              <div>
                <span className="text-slate-500 dark:text-slate-400 block">Store:</span>
                <span className="font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1">
                  <Store className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                  <span>{shopName}</span>
                </span>
              </div>
              <div>
                <span className="text-slate-500 dark:text-slate-400 block">Slug:</span>
                <span className="font-mono font-bold text-slate-800 dark:text-slate-200">/{shopSlug}</span>
              </div>
            </div>
          </div>

          <div className="space-y-3">
            <h4 className="text-xs font-bold text-slate-900 dark:text-slate-100 uppercase tracking-wider">
              Contact Support
            </h4>

            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 space-y-3">
              <div className="flex items-center space-x-3">
                <div className="w-10 h-10 rounded-xl bg-indigo-600 dark:bg-yellow-400 text-white dark:text-slate-950 font-black text-sm flex items-center justify-center shrink-0">
                  {(contact?.name || 'C')[0]}
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-700 dark:text-yellow-400 block">
                    {contact?.serviceProviderTitle || 'Support Team'}
                  </span>
                  <span className="text-sm font-black text-slate-900 dark:text-slate-100 block">
                    {contact?.name || 'COPY Support'}
                  </span>
                </div>
              </div>

              {contact?.customNote && (
                <p className="text-xs text-slate-600 dark:text-slate-300 border-l-2 border-indigo-500 pl-2.5 py-0.5">
                  {contact.customNote}
                </p>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-slate-200 dark:border-slate-700 text-xs">
                <a
                  href={`tel:${(contact?.phone || '+919876500111').replace(/\s+/g, '')}`}
                  className="flex items-center space-x-2 p-2.5 rounded-xl bg-white dark:bg-slate-900 hover:bg-indigo-50 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 transition-colors text-slate-900 dark:text-slate-100"
                >
                  <PhoneCall className="w-4 h-4 text-indigo-600 dark:text-yellow-400 shrink-0" />
                  <div className="min-w-0">
                    <span className="text-[9px] text-slate-500 dark:text-slate-400 block font-bold uppercase">Call</span>
                    <span className="font-bold font-mono text-[11px] truncate block">{contact?.phone || '+91 98765 00111'}</span>
                  </div>
                </a>

                <a
                  href={`https://wa.me/${(contact?.whatsappNumber || '919876500111').replace(/\D/g, '')}?text=${encodeURIComponent(`Hello! My store "${shopName}" (${shopSlug}) is currently paused. Please help reactivate.`)}`}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center space-x-2 p-2.5 rounded-xl bg-white dark:bg-slate-900 hover:bg-emerald-50 dark:hover:bg-slate-800 border border-emerald-200/80 dark:border-slate-700 transition-colors text-slate-900 dark:text-slate-100"
                >
                  <ExternalLink className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <div className="min-w-0">
                    <span className="text-[9px] text-emerald-700 dark:text-emerald-400 block font-bold uppercase">WhatsApp</span>
                    <span className="font-bold text-[11px] text-emerald-700 dark:text-emerald-400 truncate block">Chat Support</span>
                  </div>
                </a>

                <a
                  href={`mailto:${contact?.email || 'guptapriyanshu0101@gmail.com'}?subject=${encodeURIComponent(`Reactivation Request: ${shopName} (${shopSlug})`)}`}
                  className="flex items-center space-x-2 p-2.5 rounded-xl bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 transition-colors text-slate-900 dark:text-slate-100"
                >
                  <Mail className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                  <div className="min-w-0">
                    <span className="text-[9px] text-slate-500 dark:text-slate-400 block font-bold uppercase">Email</span>
                    <span className="font-bold text-[11px] truncate block">{contact?.email || 'guptapriyanshu0101@gmail.com'}</span>
                  </div>
                </a>
              </div>
            </div>
          </div>

          {checkedMessage && (
            <div className="p-3 rounded-xl bg-slate-900 dark:bg-slate-800 text-white text-xs font-bold text-center flex items-center justify-center space-x-2">
              <CheckCircle2 className="w-4 h-4 text-amber-400" />
              <span>{checkedMessage}</span>
            </div>
          )}

          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-3">
            <button
              type="button"
              onClick={handleCheckStatus}
              disabled={refreshing}
              className="w-full sm:w-auto flex items-center justify-center space-x-2 px-4 py-2.5 bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white text-xs font-bold rounded-xl transition-all cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span>{refreshing ? 'Checking...' : 'Check Status'}</span>
            </button>

            <button
              type="button"
              onClick={onBackToCustomer}
              className="w-full sm:w-auto flex items-center justify-center space-x-1.5 px-3.5 py-2.5 text-xs font-bold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Upload Page</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
