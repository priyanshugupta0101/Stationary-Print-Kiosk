import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  Printer,
  Download,
  Copy,
  Check,
  ExternalLink,
  QrCode,
  Smartphone,
  Store,
  CreditCard,
  MessageCircle,
} from 'lucide-react';
import { ShopTenant } from '../../types';
import { generateQrCodeDataUrl } from '../../utils/qrCodeGenerator';
import { generatePosterDataUrl, downloadImage } from '../../utils/posterGenerator';

interface CounterStandeeModalProps {
  shop: ShopTenant;
  isOpen: boolean;
  onClose: () => void;
  baseUrl: string;
}

export const CounterStandeeModal: React.FC<CounterStandeeModalProps> = ({
  shop,
  isOpen,
  onClose,
  baseUrl,
}) => {
  const [customerQrDataUrl, setCustomerQrDataUrl] = useState<string>('');
  const [copiedUploadLink, setCopiedUploadLink] = useState(false);
  const [copiedOwnerLink, setCopiedOwnerLink] = useState(false);
  const [copiedKitMessage, setCopiedKitMessage] = useState(false);
  const [isDownloadingPoster, setIsDownloadingPoster] = useState(false);
  const standeeRef = useRef<HTMLDivElement>(null);

  const customerUploadUrl = `${baseUrl}/?shop=${shop.slug}`;
  const ownerDeskUrl = `${baseUrl}/?shop=${shop.slug}&mode=owner`;
  const upiId = (shop.settings.upiId || '').trim();

  useEffect(() => {
    if (!isOpen) return;

    generateQrCodeDataUrl(customerUploadUrl, { width: 480, margin: 2 }).then(
      (url) => setCustomerQrDataUrl(url)
    );
  }, [isOpen, customerUploadUrl]);

  if (!isOpen) return null;

  const copyToClipboard = async (text: string, type: 'upload' | 'owner' | 'kit') => {
    try {
      await navigator.clipboard.writeText(text);
      if (type === 'upload') {
        setCopiedUploadLink(true);
        setTimeout(() => setCopiedUploadLink(false), 2000);
      } else if (type === 'owner') {
        setCopiedOwnerLink(true);
        setTimeout(() => setCopiedOwnerLink(false), 2000);
      } else {
        setCopiedKitMessage(true);
        setTimeout(() => setCopiedKitMessage(false), 2000);
      }
    } catch (e) {
      console.warn('Clipboard error:', e);
    }
  };

  const welcomeMessage = `Hello ${shop.ownerName || 'Partner'},

Your store *${shop.name}* is active on COPY.

Customer Upload Portal:
${customerUploadUrl}

Counter Desk Console:
${ownerDeskUrl}
Owner PIN: ${shop.settings.ownerPin || 'Configured in Console'}

Print Rates: B&W ${shop.settings.currency}${shop.settings.bwPricePerPage}/pg • Color ${shop.settings.currency}${shop.settings.colorPricePerPage}/pg
${shop.settings.enableOnlinePayments && upiId ? `UPI ID: ${upiId}` : 'Payment: Counter Cash'}`;

  const handleShareWhatsApp = () => {
    const phone = (shop.whatsappNumber || shop.phone || '').replace(/\D/g, '');
    const cleanPhone = phone.startsWith('91') || phone.length > 10 ? phone : `91${phone}`;
    const url = `https://wa.me/${cleanPhone ? cleanPhone : ''}?text=${encodeURIComponent(welcomeMessage)}`;
    window.open(url, '_blank');
  };

  const handleDownloadHighResPoster = async () => {
    if (!customerQrDataUrl) return;
    setIsDownloadingPoster(true);
    try {
      const posterUrl = await generatePosterDataUrl({
        shopName: shop.name,
        tagline: shop.tagline,
        shopAddress: shop.address,
        contactPhone: shop.phone,
        upiId: shop.settings.enableOnlinePayments ? upiId : undefined,
        currency: shop.settings.currency || '₹',
        bwPricePerPage: shop.settings.bwPricePerPage,
        colorPricePerPage: shop.settings.colorPricePerPage,
        qrDataUrl: customerQrDataUrl,
        customerUrl: customerUploadUrl,
      });
      downloadImage(posterUrl, `${shop.slug}-standee-poster.png`);
    } catch (e) {
      console.warn('Poster export error:', e);
    } finally {
      setIsDownloadingPoster(false);
    }
  };

  const handlePrintStandee = () => {
    window.print();
  };

  const downloadQrCode = (dataUrl: string, filename: string) => {
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-950/80 backdrop-blur-sm overflow-y-auto">
      <div className="bg-white dark:bg-slate-900 rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 max-w-4xl w-full my-auto overflow-hidden flex flex-col max-h-[92vh] transition-colors">
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50 dark:bg-slate-900 shrink-0">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-slate-900 dark:bg-indigo-600 text-white flex items-center justify-center">
              <QrCode className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <h3 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-slate-100">
                  Counter Standee &amp; Store Kit
                </h3>
                <span className="px-2 py-0.5 rounded-md text-[11px] font-mono font-bold bg-indigo-50 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
                  {shop.slug}
                </span>
              </div>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-800 rounded-xl transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-4 sm:p-6 overflow-y-auto space-y-5">
          {/* Quick Delivery Action Bar */}
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
            <button
              type="button"
              disabled={isDownloadingPoster || !customerQrDataUrl}
              onClick={handleDownloadHighResPoster}
              className="flex items-center justify-center space-x-2 px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold rounded-xl transition-all cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>{isDownloadingPoster ? 'Exporting...' : 'Download Standee PNG'}</span>
            </button>

            <button
              type="button"
              onClick={handlePrintStandee}
              className="flex items-center justify-center space-x-2 px-4 py-2.5 bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white text-xs font-bold rounded-xl border border-transparent dark:border-slate-700 transition-all cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>Print A4 Standee</span>
            </button>

            <button
              type="button"
              onClick={handleShareWhatsApp}
              className="flex items-center justify-center space-x-2 px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl transition-all cursor-pointer"
            >
              <MessageCircle className="w-4 h-4" />
              <span>Send via WhatsApp</span>
            </button>

            <button
              type="button"
              onClick={() => copyToClipboard(welcomeMessage, 'kit')}
              className="flex items-center justify-center space-x-2 px-4 py-2.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-900 dark:text-slate-100 text-xs font-bold rounded-xl border border-slate-200 dark:border-slate-700 transition-all cursor-pointer"
            >
              {copiedKitMessage ? <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400" /> : <Copy className="w-4 h-4" />}
              <span>{copiedKitMessage ? 'Copied!' : 'Copy Details'}</span>
            </button>
          </div>

          {/* Links & Credentials Row */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {/* Customer Upload Link Card */}
            <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-xs font-bold text-slate-900 dark:text-slate-100 flex items-center space-x-1.5">
                    <Smartphone className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                    <span>Customer Upload Link</span>
                  </span>
                  <a
                    href={customerUploadUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="text-xs text-indigo-600 dark:text-indigo-400 hover:underline font-semibold flex items-center space-x-1"
                  >
                    <span>Open</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 font-mono bg-white dark:bg-slate-900 p-2 rounded-lg border border-slate-200 dark:border-slate-800 truncate">
                  {customerUploadUrl}
                </p>
              </div>
              <button
                type="button"
                onClick={() => copyToClipboard(customerUploadUrl, 'upload')}
                className="mt-2.5 w-full py-1.5 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-xs font-bold rounded-lg flex items-center justify-center space-x-1.5 transition-all cursor-pointer"
              >
                {copiedUploadLink ? <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedUploadLink ? 'Copied!' : 'Copy Customer Link'}</span>
              </button>
            </div>

            {/* Shop Owner Desk Link Card */}
            <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-xs font-bold text-slate-900 dark:text-slate-100 flex items-center space-x-1.5">
                    <Store className="w-4 h-4 text-slate-700 dark:text-slate-300" />
                    <span>Counter Desk Link</span>
                  </span>
                  <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-black bg-amber-100 dark:bg-amber-950/80 text-amber-900 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                    PIN: {shop.settings.ownerPin || '—'}
                  </span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 font-mono bg-white dark:bg-slate-900 p-2 rounded-lg border border-slate-200 dark:border-slate-800 truncate">
                  {ownerDeskUrl}
                </p>
              </div>
              <button
                type="button"
                onClick={() => copyToClipboard(ownerDeskUrl, 'owner')}
                className="mt-2.5 w-full py-1.5 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-xs font-bold rounded-lg flex items-center justify-center space-x-1.5 transition-all cursor-pointer"
              >
                {copiedOwnerLink ? <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedOwnerLink ? 'Copied!' : 'Copy Desk Link'}</span>
              </button>
            </div>
          </div>

          {/* PRINTABLE COUNTER STANDEE POSTER PREVIEW */}
          <div className="border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden bg-slate-100/70 dark:bg-slate-950/50 p-3 sm:p-5">
            <div className="flex items-center justify-between mb-3 px-1">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Counter Standee Preview
              </span>
              {customerQrDataUrl && (
                <button
                  type="button"
                  onClick={() => downloadQrCode(customerQrDataUrl, `${shop.slug}-customer-qr.png`)}
                  className="text-xs text-indigo-600 dark:text-indigo-400 hover:underline font-bold flex items-center space-x-1 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download QR Only</span>
                </button>
              )}
            </div>

            {/* Commercial Standee Poster Canvas */}
            <div
              ref={standeeRef}
              id="printable-standee-card"
              className="bg-white rounded-3xl border-2 border-slate-950 max-w-xl mx-auto shadow-lg text-slate-900 overflow-hidden"
            >
              {/* Dark Navy Header Band */}
              <div className="bg-slate-950 text-white px-6 py-6 text-center border-b-4 border-indigo-600">
                <span className="inline-block px-3 py-1 rounded-md bg-slate-900 border border-slate-700 text-indigo-300 text-[10px] font-extrabold uppercase tracking-widest mb-2">
                  Self-Service Print Counter
                </span>
                <h2 className="text-2xl sm:text-3xl font-black tracking-tight uppercase">
                  {shop.name}
                </h2>
                {(shop.address || shop.tagline) && (
                  <p className="text-xs text-slate-400 font-medium mt-1 truncate max-w-md mx-auto">
                    {shop.address || shop.tagline}
                  </p>
                )}
              </div>

              <div className="p-6 sm:p-7 space-y-5 text-center">
                {/* Main QR Code Stage */}
                <div className="bg-slate-50 border border-slate-200 rounded-2xl p-5">
                  <h3 className="text-lg font-black text-slate-950 tracking-tight">
                    SCAN TO PRINT
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5 mb-3.5">
                    Point phone camera to upload files
                  </p>

                  <div className="p-3.5 bg-white border-2 border-slate-950 rounded-2xl inline-block shadow-sm relative">
                    <div className="absolute top-1.5 left-1.5 w-4 h-4 border-t-4 border-l-4 border-indigo-600 rounded-tl-sm" />
                    <div className="absolute top-1.5 right-1.5 w-4 h-4 border-t-4 border-r-4 border-indigo-600 rounded-tr-sm" />
                    <div className="absolute bottom-1.5 left-1.5 w-4 h-4 border-b-4 border-l-4 border-indigo-600 rounded-bl-sm" />
                    <div className="absolute bottom-1.5 right-1.5 w-4 h-4 border-b-4 border-r-4 border-indigo-600 rounded-br-sm" />

                    {customerQrDataUrl ? (
                      <img
                        src={customerQrDataUrl}
                        alt="Customer Upload QR Code"
                        className="w-48 h-48 sm:w-52 sm:h-52 object-contain"
                      />
                    ) : (
                      <div className="w-48 h-48 sm:w-52 sm:h-52 flex items-center justify-center bg-slate-100 animate-pulse text-xs text-slate-400">
                        Generating QR...
                      </div>
                    )}
                  </div>

                  <div className="mt-3">
                    <span className="inline-block text-[11px] font-mono font-bold text-slate-700 bg-white px-3 py-1 rounded-lg border border-slate-200 max-w-full truncate">
                      {customerUploadUrl.replace(/^https?:\/\//, '')}
                    </span>
                  </div>
                </div>

                {/* 3 Simple Steps */}
                <div className="grid grid-cols-3 gap-2.5 text-center">
                  <div className="bg-white border border-slate-200 rounded-xl p-2.5">
                    <div className="w-6 h-6 rounded-full bg-slate-900 text-white text-xs font-black flex items-center justify-center mx-auto mb-1">
                      1
                    </div>
                    <p className="text-[11px] font-black text-slate-900">Scan QR</p>
                    <p className="text-[10px] text-slate-500">Open link</p>
                  </div>
                  <div className="bg-white border border-slate-200 rounded-xl p-2.5">
                    <div className="w-6 h-6 rounded-full bg-indigo-600 text-white text-xs font-black flex items-center justify-center mx-auto mb-1">
                      2
                    </div>
                    <p className="text-[11px] font-black text-slate-900">Upload File</p>
                    <p className="text-[10px] text-slate-500">Pick B/W or Color</p>
                  </div>
                  <div className="bg-white border border-slate-200 rounded-xl p-2.5">
                    <div className="w-6 h-6 rounded-full bg-emerald-600 text-white text-xs font-black flex items-center justify-center mx-auto mb-1">
                      3
                    </div>
                    <p className="text-[11px] font-black text-slate-900">Share OTP</p>
                    <p className="text-[10px] text-slate-500">Collect prints</p>
                  </div>
                </div>

                {/* Rates & Online Payment Footer */}
                <div className="bg-slate-950 rounded-2xl p-4 text-white">
                  <div className="grid grid-cols-2 gap-3">
                    <div className="bg-slate-900 border border-slate-800 rounded-xl p-2.5 text-center">
                      <p className="text-[10px] uppercase font-bold text-slate-400">Black &amp; White</p>
                      <p className="text-2xl font-black text-white tabular-nums mt-0.5">
                        {shop.settings.currency}{shop.settings.bwPricePerPage}
                      </p>
                      <p className="text-[9px] text-slate-400 uppercase">Per Page</p>
                    </div>
                    <div className="bg-indigo-950 border border-indigo-700 rounded-xl p-2.5 text-center">
                      <p className="text-[10px] uppercase font-bold text-indigo-300">Full Color</p>
                      <p className="text-2xl font-black text-white tabular-nums mt-0.5">
                        {shop.settings.currency}{shop.settings.colorPricePerPage}
                      </p>
                      <p className="text-[9px] text-indigo-300 uppercase">Per Page</p>
                    </div>
                  </div>
                </div>

                {shop.settings.enableOnlinePayments && upiId && (
                  <div className="inline-flex items-center space-x-2 bg-emerald-50 border border-emerald-200 px-3.5 py-1.5 rounded-xl text-xs">
                    <CreditCard className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                    <span className="font-bold text-emerald-800">UPI / GPay:</span>
                    <span className="font-mono font-bold text-emerald-950">{upiId}</span>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="px-6 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 flex items-center justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-bold rounded-xl transition-colors cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
