#!/usr/bin/env node
/**
 * COPY Counter Print Station Connector (Multi-Printer Hardware Bridge)
 * Runs on the print shop's Windows / macOS / Linux counter PC.
 *
 * Features:
 * 1. Auto-detects all locally connected physical printers (USB / Network / Wi-Fi).
 * 2. Syncs discovered printers + online heartbeat to your shop's COPY Owner Panel.
 * 3. Polls for Print Dispatch orders sent from your Owner Panel (Top Bar or OTP card).
 * 4. Downloads customer documents and sends them silently to the EXACT selected printer.
 */

import fs from 'fs';
import path from 'path';
import os from 'os';
import { execFile } from 'child_process';
import { promisify } from 'util';
import readline from 'readline';
import { fileURLToPath } from 'url';

const execFileAsync = promisify(execFile);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const AGENT_VERSION = '1.0.0';
const CONFIG_FILE = path.join(__dirname, 'print-station.config.json');
const TEMP_DIR = path.join(__dirname, 'temp-prints');

if (!fs.existsSync(TEMP_DIR)) {
  fs.mkdirSync(TEMP_DIR, { recursive: true });
}

function askQuestion(rl, queryText) {
  return new Promise((resolve) => rl.question(queryText, (ans) => resolve(ans.trim())));
}

async function loadOrPromptConfig() {
  let config = {};
  if (fs.existsSync(CONFIG_FILE)) {
    try {
      config = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf-8'));
    } catch {
      config = {};
    }
  }

  // CLI arg overrides: node print-station.mjs --server=... --shop=... --pin=...
  for (const arg of process.argv.slice(2)) {
    if (arg.startsWith('--server=')) config.serverUrl = arg.slice(9).replace(/\/+$/, '');
    if (arg.startsWith('--shop=')) config.shopSlug = arg.slice(7).trim();
    if (arg.startsWith('--pin=')) config.ownerPin = arg.slice(6).trim();
  }

  if (process.env.COPY_SERVER_URL) config.serverUrl = process.env.COPY_SERVER_URL.replace(/\/+$/, '');
  if (process.env.COPY_SHOP_SLUG) config.shopSlug = process.env.COPY_SHOP_SLUG.trim();
  if (process.env.COPY_OWNER_PIN) config.ownerPin = process.env.COPY_OWNER_PIN.trim();

  if (!config.serverUrl || !config.shopSlug || !config.ownerPin) {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    console.log('\n======================================================');
    console.log('  COPY Counter Print Station — Initial Store Setup');
    console.log('======================================================\n');

    if (!config.serverUrl) {
      config.serverUrl = (await askQuestion(rl, 'Enter COPY Platform URL (e.g. https://your-app-url): ')).replace(/\/+$/, '');
    }
    if (!config.shopSlug) {
      config.shopSlug = await askQuestion(rl, 'Enter your Shop Slug (from Shop URL ?shop=...): ');
    }
    if (!config.ownerPin) {
      config.ownerPin = await askQuestion(rl, 'Enter your Shop Owner PIN (4-6 digits): ');
    }
    rl.close();

    fs.writeFileSync(CONFIG_FILE, JSON.stringify(config, null, 2), 'utf-8');
    console.log(`\nSaved configuration to ${CONFIG_FILE}`);
  }

  return config;
}

/**
 * Safely discover all locally installed OS printers without shell interpolation.
 */
async function discoverLocalPrinters() {
  const platform = os.platform();
  const discovered = [];

  try {
    if (platform === 'win32') {
      const psScript = 'Get-Printer | Select-Object Name,DriverName,PrinterStatus,Default | ConvertTo-Json -Compress';
      const { stdout } = await execFileAsync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', psScript], {
        timeout: 10000,
      });
      const parsed = JSON.parse(stdout.trim() || '[]');
      const list = Array.isArray(parsed) ? parsed : [parsed];
      for (const p of list) {
        if (p && p.Name) {
          discovered.push({
            systemPrinterName: String(p.Name).trim(),
            driverName: String(p.DriverName || '').trim(),
            isDefault: Boolean(p.Default),
            isOnline: p.PrinterStatus === 0 || p.PrinterStatus === 'Normal' || p.PrinterStatus === 3,
          });
        }
      }
    } else {
      // macOS & Linux via CUPS lpstat
      const { stdout } = await execFileAsync('lpstat', ['-p'], { timeout: 8000 });
      let defaultName = '';
      try {
        const defRes = await execFileAsync('lpstat', ['-d'], { timeout: 5000 });
        const m = defRes.stdout.match(/system default destination:\s*(.+)/i);
        if (m) defaultName = m[1].trim();
      } catch {}

      for (const line of stdout.split('\n')) {
        const match = line.match(/^printer\s+(\S+)\s+(.*)$/i);
        if (match) {
          const name = match[1].trim();
          const rest = match[2].toLowerCase();
          discovered.push({
            systemPrinterName: name,
            driverName: '',
            isDefault: name === defaultName,
            isOnline: !rest.includes('disabled') && !rest.includes('offline'),
          });
        }
      }
    }
  } catch (err) {
    console.warn('[Printer Discovery] Could not enumerate OS printers:', err.message);
  }

  return discovered;
}

function sanitizeFilename(name) {
  return path.basename(String(name || 'document.pdf')).replace(/[^a-zA-Z0-9._-]/g, '_');
}

function findSumatraPdfWindows() {
  const candidates = [
    path.join(__dirname, 'SumatraPDF.exe'),
    path.join(process.env.LOCALAPPDATA || '', 'SumatraPDF', 'SumatraPDF.exe'),
    'C:\\Program Files\\SumatraPDF\\SumatraPDF.exe',
    'C:\\Program Files (x86)\\SumatraPDF\\SumatraPDF.exe',
  ];
  return candidates.find((p) => p && fs.existsSync(p)) || null;
}

/**
 * Print a downloaded file silently to a specific physical OS printer.
 */
async function printLocalFileToDevice(filePath, mimeType, systemPrinterName, settings = {}) {
  const platform = os.platform();
  const copies = Math.max(1, Number(settings.copies) || 1);
  const duplex = settings.duplex === 'double';
  const colorMode = settings.colorMode === 'color' ? 'color' : 'monochrome';
  const isImage =
    String(mimeType || '').startsWith('image/') ||
    /\.(png|jpe?g|webp|bmp|gif)$/i.test(filePath);

  if (platform === 'win32') {
    const sumatraPath = findSumatraPdfWindows();
    if (sumatraPath && !isImage) {
      const printSettingsParts = [`${copies}x`, colorMode === 'monochrome' ? 'monochrome' : 'color'];
      if (duplex) printSettingsParts.push('duplexlong');
      if (settings.orientation === 'landscape') printSettingsParts.push('landscape');
      else printSettingsParts.push('portrait');

      await execFileAsync(sumatraPath, [
        '-print-to',
        systemPrinterName,
        '-print-settings',
        printSettingsParts.join(','),
        '-silent',
        filePath,
      ], { timeout: 60000 });
      return;
    }

    if (isImage) {
      // Windows mspaint silent print to exact printer name
      for (let c = 0; c < copies; c++) {
        await execFileAsync('mspaint.exe', ['/pt', filePath, systemPrinterName], { timeout: 45000 });
      }
      return;
    }

    // Fallback Windows PowerShell PrintTo verb (uses default PDF handler silently)
    const escapedPath = filePath.replace(/'/g, "''");
    const escapedPrinter = systemPrinterName.replace(/'/g, "''");
    const psCmd = `Start-Process -FilePath '${escapedPath}' -Verb PrintTo -ArgumentList '"${escapedPrinter}"' -WindowStyle Hidden -Wait`;
    for (let c = 0; c < copies; c++) {
      await execFileAsync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', psCmd], {
        timeout: 60000,
      });
    }
    return;
  }

  // macOS & Linux (CUPS `lp` command)
  const lpArgs = ['-d', systemPrinterName, '-n', String(copies)];
  if (duplex) {
    lpArgs.push('-o', 'sides=two-sided-long-edge');
  } else {
    lpArgs.push('-o', 'sides=one-sided');
  }
  if (settings.paperSize) {
    lpArgs.push('-o', `media=${String(settings.paperSize)}`);
  }
  if (settings.orientation === 'landscape') {
    lpArgs.push('-o', 'landscape');
  }
  if (settings.scale === 'fit') {
    lpArgs.push('-o', 'fit-to-page');
  }
  lpArgs.push(filePath);

  await execFileAsync('lp', lpArgs, { timeout: 45000 });
}

async function syncPrintersWithServer(config, discoveredPrinters) {
  try {
    const res = await fetch(`${config.serverUrl}/api/printers/sync`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-owner-pin': config.ownerPin,
      },
      body: JSON.stringify({
        shopSlug: config.shopSlug,
        pin: config.ownerPin,
        pcName: os.hostname(),
        platform: os.platform(),
        agentVersion: AGENT_VERSION,
        discoveredPrinters,
      }),
    });
    if (res.ok) {
      const data = await res.json();
      return data;
    } else {
      const text = await res.text();
      console.warn(`[Sync Warning] HTTP ${res.status}: ${text}`);
    }
  } catch (err) {
    console.warn('[Sync Error]', err.message);
  }
  return null;
}

async function reportDispatchStatus(config, dispatchId, status, errorMsg) {
  try {
    await fetch(`${config.serverUrl}/api/print-dispatch/${encodeURIComponent(dispatchId)}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'x-owner-pin': config.ownerPin,
      },
      body: JSON.stringify({
        shopSlug: config.shopSlug,
        pin: config.ownerPin,
        status,
        error: errorMsg || undefined,
      }),
    });
  } catch (err) {
    console.warn(`[Status Update Error] Dispatch ${dispatchId}:`, err.message);
  }
}

async function processDispatch(config, dispatch) {
  console.log(`\n🖨️  [OTP ${dispatch.otp}] Dispatch received -> Printer: "${dispatch.printerName}" (${dispatch.systemPrinterName})`);
  await reportDispatchStatus(config, dispatch.id, 'printing');

  const downloadedFiles = [];
  try {
    for (const file of dispatch.files || []) {
      const downloadPath = file.downloadUrl?.startsWith('http')
        ? file.downloadUrl
        : `${config.serverUrl}${file.downloadUrl || `/api/files/${file.id}/download`}`;

      console.log(`   Downloading ${file.originalName}...`);
      const fileRes = await fetch(downloadPath);
      if (!fileRes.ok) {
        throw new Error(`Failed to download ${file.originalName} (HTTP ${fileRes.status})`);
      }
      const arrayBuf = await fileRes.arrayBuffer();
      const localPath = path.join(TEMP_DIR, `${dispatch.id}_${sanitizeFilename(file.originalName)}`);
      fs.writeFileSync(localPath, Buffer.from(arrayBuf));
      downloadedFiles.push(localPath);

      console.log(`   Sending to "${dispatch.systemPrinterName}" (${dispatch.settings?.copies || 1} copies)...`);
      await printLocalFileToDevice(localPath, file.mimeType, dispatch.systemPrinterName, dispatch.settings || {});
      console.log(`   ✓ Sent ${file.originalName} to printer queue.`);
    }

    await reportDispatchStatus(config, dispatch.id, 'completed');
    console.log(`✅ [OTP ${dispatch.otp}] Printed successfully on "${dispatch.printerName}"!`);
  } catch (err) {
    console.error(`❌ [OTP ${dispatch.otp}] Print error:`, err.message);
    await reportDispatchStatus(config, dispatch.id, 'failed', err.message);
  } finally {
    // Cleanup temporary downloaded print files
    for (const p of downloadedFiles) {
      try {
        if (fs.existsSync(p)) fs.unlinkSync(p);
      } catch {}
    }
  }
}

async function main() {
  const config = await loadOrPromptConfig();
  console.log(`\n🚀 COPY Print Station v${AGENT_VERSION} starting on ${os.hostname()} (${os.platform()})`);
  console.log(`   Shop: ${config.shopSlug}`);
  console.log(`   Server: ${config.serverUrl}`);

  const discovered = await discoverLocalPrinters();
  console.log(`   Detected ${discovered.length} local printer(s):`);
  discovered.forEach((p, idx) => {
    console.log(`     ${idx + 1}. ${p.systemPrinterName}${p.isDefault ? ' [Default]' : ''}`);
  });

  await syncPrintersWithServer(config, discovered);
  console.log('\n🟢 Connected! Listening for direct print commands from your COPY Owner Panel...\n');

  let lastPrinterSyncMs = Date.now();
  const activeProcessingIds = new Set();

  setInterval(async () => {
    try {
      // Re-sync local printer list every 30s
      if (Date.now() - lastPrinterSyncMs > 30000) {
        lastPrinterSyncMs = Date.now();
        const latestPrinters = await discoverLocalPrinters();
        await syncPrintersWithServer(config, latestPrinters);
      }

      const pollUrl = `${config.serverUrl}/api/print-dispatch/poll?shop=${encodeURIComponent(config.shopSlug)}&pcName=${encodeURIComponent(os.hostname())}`;
      const res = await fetch(pollUrl, {
        headers: {
          'x-owner-pin': config.ownerPin,
        },
      });
      if (!res.ok) return;

      const data = await res.json();
      const dispatches = Array.isArray(data?.dispatches) ? data.dispatches : [];
      for (const dispatch of dispatches) {
        if (!dispatch?.id || activeProcessingIds.has(dispatch.id)) continue;
        activeProcessingIds.add(dispatch.id);
        await processDispatch(config, dispatch);
        activeProcessingIds.delete(dispatch.id);
      }
    } catch {
      // Silent retry on temporary network hiccup
    }
  }, 1500);
}

main().catch((err) => {
  console.error('Fatal Print Station error:', err);
  process.exit(1);
});
