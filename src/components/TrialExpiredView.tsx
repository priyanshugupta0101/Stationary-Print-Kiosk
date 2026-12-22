import React from 'react';
import {
  Clock,
  MessageSquare,
  PhoneCall,
  Mail,
  ArrowLeft,
  CheckCircle2,
  Zap,
} from 'lucide-react';
import { ShopSettings } from '../types';

interface TrialExpiredViewProps {
  shopSettings: ShopSettings | null;
  shopSlug: string;
  onBackToCustomer: () => void;
}

export const TrialExpiredView: React.FC<TrialExpiredViewProps> = ({
  shopSettings,
  shopSlug,
  onBackToCustomer,
}) => {
  const shopName = shopSettings?.shopName || 'Your Store';
  const contact = shopSettings?.contactAdmin;
  const adminName = contact?.name || 'COPY Support';
  const adminPhone = contact?.phone || '+91 98765 00111';
  const cleanWhatsApp = (contact?.whatsappNumber || '919876500111').replace(/\D/g, '');
  const adminEmail = contact?.email || 'guptapriyanshu0101@gmail.com';

  const trialDays =
    shopSettings?.trialDurationDays === 4 || (shopSettings as any)?.plan === 'four_day_trial'
      ? 4
      : 7;
  const is4Day = trialDays === 4;

  const whatsappMessage = encodeURIComponent(
    `Hello ${adminName}! My store "${shopName}" (${shopSlug}) has completed its ${is4Day ? '4-day' : '7-day'} trial. Please share plan activation details.`
  );
  const whatsappUrl = `https://wa.me/${cleanWhatsApp}?text=${whatsappMessage}`;

  const emailSubject = encodeURIComponent(`Plan Activation: ${shopName}`);
  const emailBody = encodeURIComponent(
    `Hello ${adminName},\n\nOur ${is4Day ? '4-day' : '7-day'} trial for "${shopName}" (${shopSlug}) has ended. Please help us activate a subscription plan.\n\nThank you.`
  );
  const emailUrl = `mailto:${adminEmail}?subject=${emailSubject}&body=${emailBody}`;

  return (
    <div id="trial-expired-view" className="min-h-[85vh] flex items-center justify-center p-4 sm:p-6 bg-slate-900/5">
      <div className="max-w-2xl w-full bg-white dark:bg-slate-900 rounded-3xl border border-amber-300 dark:border-amber-500/40 shadow-xl overflow-hidden">
        <div className="bg-slate-900 px-6 py-7 sm:py-9 text-white text-center border-b border-slate-800">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-amber-500/20 border border-amber-400/30 mb-4">
            <Clock className="w-7 h-7 text-amber-300" />
          </div>

          <div className="mb-2">
            <span className="text-[11px] font-bold uppercase tracking-widest bg-amber-500/20 text-amber-200 px-3 py-1 rounded-full border border-amber-400/30">
              {is4Day ? '4-Day Trial Ended' : '7-Day Trial Ended'}
            </span>
          </div>

          <h1 className="text-xl sm:text-2xl font-black tracking-tight text-white">
            Free Trial Ended
          </h1>

          <p className="mt-2 text-sm text-slate-300 max-w-md mx-auto">
            Your trial period for <strong className="text-white">{shopName}</strong> has ended. Contact support to activate a plan and continue.
          </p>
        </div>

        <div className="p-6 sm:p-8 space-y-6">
          <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 flex items-start space-x-3">
            <Zap className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <p className="text-xs sm:text-sm text-amber-900 dark:text-amber-200">
              Your existing store settings, pricing, and QR codes are preserved. Activate a monthly or lifetime plan to resume counter operations.
            </p>
          </div>

          <div className="space-y-3">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Contact Support
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <a
                id="contact-whatsapp-btn"
                href={whatsappUrl}
                target="_blank"
                rel="noreferrer"
                className="flex flex-col items-center justify-center p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 transition-all text-emerald-900 dark:text-emerald-200"
              >
                <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center mb-2">
                  <MessageSquare className="w-5 h-5" />
                </div>
                <span className="text-xs font-bold">WhatsApp</span>
                <span className="text-[11px] text-emerald-700 dark:text-emerald-300 font-medium">Quick Reply</span>
              </a>

              <a
                id="contact-phone-btn"
                href={`tel:${adminPhone}`}
                className="flex flex-col items-center justify-center p-4 rounded-2xl bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800/60 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 transition-all text-indigo-900 dark:text-indigo-200"
              >
                <div className="w-10 h-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center mb-2">
                  <PhoneCall className="w-5 h-5" />
                </div>
                <span className="text-xs font-bold">Call Support</span>
                <span className="text-[11px] text-indigo-700 dark:text-indigo-300 font-medium">{adminPhone}</span>
              </a>

              <a
                id="contact-email-btn"
                href={emailUrl}
                className="flex flex-col items-center justify-center p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 transition-all text-slate-800 dark:text-slate-200"
              >
                <div className="w-10 h-10 rounded-xl bg-slate-700 text-white flex items-center justify-center mb-2">
                  <Mail className="w-5 h-5" />
                </div>
                <span className="text-xs font-bold">Email Support</span>
                <span className="text-[11px] text-slate-600 dark:text-slate-400 font-medium truncate max-w-[140px]">
                  {adminEmail}
                </span>
              </a>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 bg-slate-50/50 dark:bg-slate-800/20">
            <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider block mb-2">
              Included with active plans
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-slate-600 dark:text-slate-300">
              <div className="flex items-center space-x-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>Unlimited customer print orders</span>
              </div>
              <div className="flex items-center space-x-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>Continuous Counter Desk access</span>
              </div>
              <div className="flex items-center space-x-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>Custom pricing &amp; UPI QR checkout</span>
              </div>
              <div className="flex items-center space-x-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>Dedicated onboarding &amp; support</span>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-center pt-2">
            <button
              id="back-to-kiosk-btn"
              type="button"
              onClick={onBackToCustomer}
              className="w-full sm:w-auto px-6 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold flex items-center justify-center space-x-2 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back to Upload Page</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
