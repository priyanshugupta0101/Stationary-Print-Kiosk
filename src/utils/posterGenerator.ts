/**
 * Canvas-based High-Resolution Commercial Standee & Wall Poster Generator
 * Swiss-editorial counter standee layout:
 * 1. Dark Navy Header Band: Shop Name + Address / Tagline
 * 2. Center Stage: High-contrast QR Code with viewfinder brackets & direct URL
 * 3. Concise 3-Step Strip: Scan -> Upload -> Collect
 * 4. Bottom Pricing & UPI Bar: B/W & Color rates + optional UPI / Phone footer
 */

export interface PosterOptions {
  shopName: string;
  tagline?: string;
  shopAddress?: string;
  contactPhone?: string;
  contactEmail?: string;
  whatsappNumber?: string;
  upiId?: string;
  currency?: string;
  bwPricePerPage?: number;
  colorPricePerPage?: number;
  qrDataUrl: string;
  customerUrl: string;
}

export async function generatePosterDataUrl(options: PosterOptions): Promise<string> {
  const width = 1200;
  const height = 1700;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  if (!ctx) {
    throw new Error('Canvas 2D context not available');
  }

  const fontSans = '-apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", Roboto, sans-serif';
  const fontMono = 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';

  // 1. Crisp Light Canvas Background + Outer Commercial Trim Border
  ctx.fillStyle = '#F8FAFC';
  ctx.fillRect(0, 0, width, height);

  // Main Poster Card Container
  ctx.fillStyle = '#FFFFFF';
  roundRect(ctx, 40, 40, width - 80, height - 80, 32);
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#0F172A';
  roundRect(ctx, 40, 40, width - 80, height - 80, 32);
  ctx.stroke();

  // 2. DARK NAVY COMMERCIAL HEADER BAND
  const headerH = 260;
  ctx.save();
  roundRect(ctx, 40, 40, width - 80, headerH, 32);
  ctx.clip();
  ctx.fillStyle = '#0F172A';
  ctx.fillRect(40, 40, width - 80, headerH);
  // Square off bottom corners of header band cleanly
  ctx.fillRect(40, 40 + headerH - 40, width - 80, 40);

  // Subtle Indigo Accent Stripe at bottom of header
  ctx.fillStyle = '#4F46E5';
  ctx.fillRect(40, 40 + headerH - 8, width - 80, 8);
  ctx.restore();

  // Eyebrow badge inside header
  const eyebrowText = 'SELF-SERVICE PRINT COUNTER';
  ctx.font = `800 17px ${fontSans}`;
  ctx.textAlign = 'center';
  const eyebrowW = ctx.measureText(eyebrowText).width + 44;
  ctx.fillStyle = '#1E293B';
  roundRect(ctx, width / 2 - eyebrowW / 2, 76, eyebrowW, 34, 8);
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = '#334155';
  roundRect(ctx, width / 2 - eyebrowW / 2, 76, eyebrowW, 34, 8);
  ctx.stroke();
  ctx.fillStyle = '#A5B4FC';
  ctx.fillText(eyebrowText, width / 2, 99);

  // Shop Name (Bold, Uppercase, Auto-scaled)
  const displayShopName = (options.shopName || 'COPY').trim().toUpperCase();
  let titleFontSize = 58;
  ctx.font = `900 ${titleFontSize}px ${fontSans}`;
  while (ctx.measureText(displayShopName).width > width - 180 && titleFontSize > 34) {
    titleFontSize -= 4;
    ctx.font = `900 ${titleFontSize}px ${fontSans}`;
  }
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(displayShopName, width / 2, 182);

  // Optional clean single-line location or tagline
  const subMeta = (options.shopAddress || options.tagline || 'Instant Document Upload & Counter Pickup').trim();
  ctx.fillStyle = '#94A3B8';
  ctx.font = `600 21px ${fontSans}`;
  const trimmedSub = subMeta.length > 62 ? subMeta.slice(0, 59) + '...' : subMeta;
  ctx.fillText(trimmedSub, width / 2, 232);

  // 3. CENTER QR STAGE
  const stageY = 340;
  const stageW = width - 160;
  const stageX = 80;
  const stageH = 710;

  ctx.fillStyle = '#F8FAFC';
  roundRect(ctx, stageX, stageY, stageW, stageH, 28);
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#E2E8F0';
  roundRect(ctx, stageX, stageY, stageW, stageH, 28);
  ctx.stroke();

  // Headline
  ctx.fillStyle = '#0F172A';
  ctx.font = `900 44px ${fontSans}`;
  ctx.textAlign = 'center';
  ctx.fillText('SCAN TO PRINT', width / 2, stageY + 72);

  ctx.fillStyle = '#64748B';
  ctx.font = `600 21px ${fontSans}`;
  ctx.fillText('Scan with your phone camera to upload files', width / 2, stageY + 110);

  // Crisp QR Container with Viewfinder Accents
  if (options.qrDataUrl) {
    const qrSize = 420;
    const qrX = width / 2 - qrSize / 2;
    const qrY = stageY + 146;

    // White QR Backing Card
    ctx.fillStyle = '#FFFFFF';
    roundRect(ctx, qrX - 24, qrY - 24, qrSize + 48, qrSize + 48, 24);
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#0F172A';
    roundRect(ctx, qrX - 24, qrY - 24, qrSize + 48, qrSize + 48, 24);
    ctx.stroke();

    // Indigo Corner Viewfinder Brackets
    ctx.lineWidth = 7;
    ctx.strokeStyle = '#4F46E5';
    const bLen = 40;
    const bOff = 12;

    // Top-Left
    ctx.beginPath();
    ctx.moveTo(qrX - bOff, qrY - bOff + bLen);
    ctx.lineTo(qrX - bOff, qrY - bOff);
    ctx.lineTo(qrX - bOff + bLen, qrY - bOff);
    ctx.stroke();
    // Top-Right
    ctx.beginPath();
    ctx.moveTo(qrX + qrSize + bOff - bLen, qrY - bOff);
    ctx.lineTo(qrX + qrSize + bOff, qrY - bOff);
    ctx.lineTo(qrX + qrSize + bOff, qrY - bOff + bLen);
    ctx.stroke();
    // Bottom-Left
    ctx.beginPath();
    ctx.moveTo(qrX - bOff, qrY + qrSize + bOff - bLen);
    ctx.lineTo(qrX - bOff, qrY + qrSize + bOff);
    ctx.lineTo(qrX - bOff + bLen, qrY + qrSize + bOff);
    ctx.stroke();
    // Bottom-Right
    ctx.beginPath();
    ctx.moveTo(qrX + qrSize + bOff - bLen, qrY + qrSize + bOff);
    ctx.lineTo(qrX + qrSize + bOff, qrY + qrSize + bOff);
    ctx.lineTo(qrX + qrSize + bOff, qrY + qrSize + bOff - bLen);
    ctx.stroke();

    const qrImg = await loadImage(options.qrDataUrl);
    ctx.drawImage(qrImg, qrX, qrY, qrSize, qrSize);
  }

  // Clean URL strip
  const urlDisplay = options.customerUrl ? options.customerUrl.replace(/^https?:\/\//, '') : '';
  if (urlDisplay) {
    ctx.font = `700 18px ${fontMono}`;
    const trimmedUrl = urlDisplay.length > 52 ? urlDisplay.slice(0, 49) + '...' : urlDisplay;
    const urlW = Math.min(stageW - 60, ctx.measureText(trimmedUrl).width + 44);
    ctx.fillStyle = '#FFFFFF';
    roundRect(ctx, width / 2 - urlW / 2, stageY + 634, urlW, 42, 10);
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = '#CBD5E1';
    roundRect(ctx, width / 2 - urlW / 2, stageY + 634, urlW, 42, 10);
    ctx.stroke();
    ctx.fillStyle = '#334155';
    ctx.fillText(trimmedUrl, width / 2, stageY + 661);
  }

  // 4. CONCISE 3-STEP HORIZONTAL STRIP
  const stepsY = 1090;
  const steps = [
    { num: '1', title: 'Scan QR', sub: 'Open link on phone', color: '#0F172A' },
    { num: '2', title: 'Upload File', sub: 'Pick B/W or Color', color: '#4F46E5' },
    { num: '3', title: 'Share OTP', sub: 'Collect prints', color: '#059669' },
  ];

  const gap = 24;
  const tileW = (stageW - gap * 2) / 3;
  const tileH = 152;

  steps.forEach((step, idx) => {
    const x = stageX + idx * (tileW + gap);
    ctx.fillStyle = '#FFFFFF';
    roundRect(ctx, x, stepsY, tileW, tileH, 20);
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#E2E8F0';
    roundRect(ctx, x, stepsY, tileW, tileH, 20);
    ctx.stroke();

    // Number pill
    ctx.fillStyle = step.color;
    ctx.beginPath();
    ctx.arc(x + tileW / 2, stepsY + 42, 22, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#FFFFFF';
    ctx.font = `900 20px ${fontSans}`;
    ctx.textAlign = 'center';
    ctx.fillText(step.num, x + tileW / 2, stepsY + 49);

    ctx.fillStyle = '#0F172A';
    ctx.font = `900 22px ${fontSans}`;
    ctx.fillText(step.title, x + tileW / 2, stepsY + 98);

    ctx.fillStyle = '#64748B';
    ctx.font = `600 17px ${fontSans}`;
    ctx.fillText(step.sub, x + tileW / 2, stepsY + 128);
  });

  // 5. BOTTOM RATE BOARD & FOOTER BAR
  const rateY = 1280;
  const rateH = 270;
  const currency = options.currency || '₹';
  const bwRate = options.bwPricePerPage ?? 2;
  const colorRate = options.colorPricePerPage ?? 10;

  ctx.fillStyle = '#0F172A';
  roundRect(ctx, stageX, rateY, stageW, rateH, 24);
  ctx.fill();

  ctx.fillStyle = '#94A3B8';
  ctx.font = `800 16px ${fontSans}`;
  ctx.textAlign = 'center';
  ctx.fillText('PRINTING RATES • PER PAGE', width / 2, rateY + 42);

  const rateCardW = (stageW - 60) / 2;
  const rateCardH = 174;
  const rateCardY = rateY + 64;

  // Black & White Rate Block
  const bwX = stageX + 20;
  ctx.fillStyle = '#1E293B';
  roundRect(ctx, bwX, rateCardY, rateCardW, rateCardH, 16);
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = '#334155';
  roundRect(ctx, bwX, rateCardY, rateCardW, rateCardH, 16);
  ctx.stroke();

  ctx.fillStyle = '#CBD5E1';
  ctx.font = `800 16px ${fontSans}`;
  ctx.fillText('BLACK & WHITE', bwX + rateCardW / 2, rateCardY + 40);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `900 62px ${fontSans}`;
  ctx.fillText(`${currency}${bwRate}`, bwX + rateCardW / 2, rateCardY + 114);
  ctx.fillStyle = '#64748B';
  ctx.font = `700 14px ${fontSans}`;
  ctx.fillText('STANDARD A4', bwX + rateCardW / 2, rateCardY + 148);

  // Color Rate Block
  const colX = bwX + rateCardW + 20;
  ctx.fillStyle = '#312E81';
  roundRect(ctx, colX, rateCardY, rateCardW, rateCardH, 16);
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#6366F1';
  roundRect(ctx, colX, rateCardY, rateCardW, rateCardH, 16);
  ctx.stroke();

  ctx.fillStyle = '#C7D2FE';
  ctx.font = `800 16px ${fontSans}`;
  ctx.fillText('FULL COLOR', colX + rateCardW / 2, rateCardY + 40);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `900 62px ${fontSans}`;
  ctx.fillText(`${currency}${colorRate}`, colX + rateCardW / 2, rateCardY + 114);
  ctx.fillStyle = '#A5B4FC';
  ctx.font = `700 14px ${fontSans}`;
  ctx.fillText('HIGH-QUALITY COLOR', colX + rateCardW / 2, rateCardY + 148);

  // 6. BOTTOM INFO LINE (UPI / Phone if available)
  const footerParts: string[] = [];
  if (options.upiId) footerParts.push(`UPI: ${options.upiId}`);
  if (options.contactPhone) footerParts.push(`Desk: ${options.contactPhone}`);
  if (footerParts.length === 0) {
    footerParts.push('Powered by COPY');
  }

  ctx.fillStyle = '#475569';
  ctx.font = `700 18px ${fontSans}`;
  ctx.textAlign = 'center';
  ctx.fillText(footerParts.join('   •   '), width / 2, 1608);

  return canvas.toDataURL('image/png');
}

/**
 * Downloads a data URL as an image file
 */
export function downloadImage(dataUrl: string, filename: string) {
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

/**
 * Opens a dedicated same-origin print window containing the full A4 poster
 */
export function printPosterWindow(posterDataUrl: string, shopName: string) {
  const printWin = window.open('', '_blank', 'width=900,height=1100');
  if (!printWin || !printWin.document) {
    downloadImage(posterDataUrl, `${shopName.replace(/\s+/g, '-').toLowerCase()}-standee-poster.png`);
    return;
  }

  printWin.document.write(`<!DOCTYPE html>
<html>
  <head>
    <meta charset="utf-8">
    <title>Print Counter Poster - ${escapeHtml(shopName)}</title>
    <style>
      @page {
        size: A4 portrait;
        margin: 6mm;
      }
      * {
        box-sizing: border-box;
      }
      body {
        margin: 0;
        padding: 12px;
        background: #52525B;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        min-height: 100vh;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      }
      .poster-img {
        max-width: 100%;
        max-height: 96vh;
        object-fit: contain;
        background: #FFFFFF;
        box-shadow: 0 20px 25px -5px rgba(0, 0, 0, 0.5);
        border-radius: 8px;
      }
      @media print {
        body {
          background: #FFFFFF !important;
          padding: 0 !important;
          margin: 0 !important;
          min-height: auto !important;
        }
        .poster-img {
          width: 100% !important;
          height: 100% !important;
          max-height: 100vh !important;
          box-shadow: none !important;
          border-radius: 0 !important;
          page-break-inside: avoid;
        }
      }
    </style>
  </head>
  <body>
    <img
      class="poster-img"
      src="${posterDataUrl}"
      alt="Counter Print Poster"
      onload="setTimeout(function(){ window.focus(); window.print(); }, 400);"
    />
  </body>
</html>`);
  printWin.document.close();
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}
