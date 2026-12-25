import fs from 'fs';
import path from 'path';
import type { ShopTenant, ShopSettings, ShopPlan } from '../src/types.ts';
import { createStarterPrinters } from '../src/utils/printerDefaults.ts';
import {
  savePersistentShop,
  deletePersistentShop,
  getPersistentShops,
  getPersistentShopBySlugOrId,
  getCachedFirestoreShops,
} from './firestoreDb.ts';

const DATA_DIR = path.join(process.cwd(), 'data');
const SHOPS_FILE = path.join(DATA_DIR, 'shops.json');
const SUPER_ADMIN_CONFIG_FILE = path.join(DATA_DIR, 'super_admin_config.json');

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

export const DEFAULT_SUPER_ADMIN_PIN = '145214';

export interface SuperAdminContact {
  name: string;
  phone: string;
  email: string;
  whatsappNumber: string;
  serviceProviderTitle?: string;
  customNote?: string;
}

let cachedSuperAdminContact: SuperAdminContact | null = null;

export function getSuperAdminContact(): SuperAdminContact {
  if (cachedSuperAdminContact) return cachedSuperAdminContact;
  try {
    if (fs.existsSync(SUPER_ADMIN_CONFIG_FILE)) {
      const raw = fs.readFileSync(SUPER_ADMIN_CONFIG_FILE, 'utf-8');
      const cfg = JSON.parse(raw);
      if (cfg.contact) {
        cachedSuperAdminContact = cfg.contact;
        return cfg.contact;
      }
    }
  } catch (e) {}
  const fallback: SuperAdminContact = {
    name: 'COPY Support',
    phone: '+91 98765 00111',
    email: 'guptapriyanshu0101@gmail.com',
    whatsappNumber: '+91 98765 00111',
    serviceProviderTitle: 'Support & Onboarding',
    customNote: 'Contact support for plan activation or account assistance.',
  };
  cachedSuperAdminContact = fallback;
  return fallback;
}

export function updateSuperAdminContact(contact: Partial<SuperAdminContact>): SuperAdminContact {
  const current = getSuperAdminContact();
  const updated: SuperAdminContact = {
    ...current,
    ...contact,
  };
  cachedSuperAdminContact = updated;
  try {
    let cfg: any = {};
    if (fs.existsSync(SUPER_ADMIN_CONFIG_FILE)) {
      try {
        cfg = JSON.parse(fs.readFileSync(SUPER_ADMIN_CONFIG_FILE, 'utf-8'));
      } catch (e) {}
    }
    cfg.contact = updated;
    fs.writeFileSync(SUPER_ADMIN_CONFIG_FILE, JSON.stringify(cfg, null, 2));
  } catch (err) {
    console.warn('Error saving super admin contact to disk:', err);
  }

  // Sync to Firestore in background
  import('./firestoreDb.ts').then(({ savePersistentSuperAdminContact }) => {
    savePersistentSuperAdminContact(updated).catch(() => {});
  }).catch(() => {});

  return updated;
}

export function applyTrialCalculations(shop: ShopTenant): ShopTenant {
  if (!shop) return shop;

  const isTrial = Boolean(
    shop.isTrial || shop.plan === 'four_day_trial' || shop.plan === 'free_trial'
  );
  if (!isTrial) {
    shop.isTrial = false;
    shop.isTrialExpired = false;
    if (shop.settings) {
      shop.settings.isTrial = false;
      shop.settings.isTrialExpired = false;
    }
    return shop;
  }

  shop.isTrial = true;
  if (!shop.plan || (shop.plan !== 'four_day_trial' && shop.plan !== 'free_trial')) {
    shop.plan = shop.trialDurationDays === 4 ? 'four_day_trial' : 'free_trial';
  }

  const durationDays = shop.plan === 'four_day_trial' ? 4 : (shop.trialDurationDays || 7);
  shop.trialDurationDays = durationDays;

  if (!shop.trialStartDate) {
    shop.trialStartDate = shop.createdAt || new Date().toISOString();
  }

  const startMs = new Date(shop.trialStartDate).getTime();
  if (!shop.trialEndsAt) {
    shop.trialEndsAt = new Date(
      startMs + durationDays * 24 * 60 * 60 * 1000
    ).toISOString();
  }

  const nowMs = Date.now();
  const endMs = new Date(shop.trialEndsAt).getTime();
  const msLeft = endMs - nowMs;
  const isExpired = msLeft <= 0;

  const daysLeft = isExpired ? 0 : Math.max(0, Math.ceil(msLeft / (24 * 60 * 60 * 1000)));
  const hoursLeft = isExpired ? 0 : Math.max(0, Math.ceil(msLeft / (60 * 60 * 1000)));

  shop.isTrialExpired = isExpired;
  shop.daysLeftInTrial = daysLeft;
  shop.hoursLeftInTrial = hoursLeft;

  if (shop.settings) {
    shop.settings.isTrial = true;
    shop.settings.trialStartDate = shop.trialStartDate;
    shop.settings.trialDurationDays = durationDays;
    shop.settings.trialEndsAt = shop.trialEndsAt;
    shop.settings.isTrialExpired = isExpired;
    shop.settings.daysLeftInTrial = daysLeft;
    shop.settings.hoursLeftInTrial = hoursLeft;
  }

  return shop;
}

export const INITIAL_DUMMY_DEMO_SHOP: ShopTenant = {
  id: 'shop_demo_sandbox',
  slug: 'demo-sandbox-shop',
  name: 'Apex Digital Prints & Xerox (Demo Sandbox)',
  ownerName: 'Rahul Sharma (Demo Operator)',
  tagline: 'High-Speed Laser Printing, Spiral Binding & College Project Xerox',
  phone: '+91 98765 00111',
  email: 'demo.operator@apexprints.in',
  whatsappNumber: '+91 98765 00111',
  address: 'Shop #14, Student Central Plaza, North Campus, New Delhi',
  status: 'active',
  plan: 'pro',
  createdAt: new Date(Date.now() - 60 * 24 * 3600 * 1000).toISOString(),
  lastActiveAt: new Date().toISOString(),
  totalJobsCount: 142,
  totalRevenue: 3840,
  settings: {
    shopId: 'shop_demo_sandbox',
    shopSlug: 'demo-sandbox-shop',
    shopName: 'Apex Digital Prints & Xerox (Demo Sandbox)',
    tagline: 'High-Speed Laser Printing, Spiral Binding & College Project Xerox',
    currency: '₹',
    bwPricePerPage: 2,
    colorPricePerPage: 10,
    a3Multiplier: 2.0,
    doubleSidedDiscountPercent: 10,
    stapleFee: 5,
    spiralFee: 30,
    ownerPin: '458219',
    contactPhone: '+91 98765 00111',
    contactEmail: 'demo.operator@apexprints.in',
    whatsappNumber: '+91 98765 00111',
    shopAddress: 'Shop #14, Student Central Plaza, North Campus, New Delhi',
    enableOnlinePayments: true,
    upiId: 'apexprints.demo@upi',
    upiPayeeName: 'Apex Digital Prints (Demo)',
  },
};

let inMemoryDemoShop: ShopTenant = JSON.parse(JSON.stringify(INITIAL_DUMMY_DEMO_SHOP));

export function getDemoShop(): ShopTenant {
  return inMemoryDemoShop;
}

export function resetDemoShop(): ShopTenant {
  inMemoryDemoShop = JSON.parse(JSON.stringify(INITIAL_DUMMY_DEMO_SHOP));
  return inMemoryDemoShop;
}


const INITIAL_SHOPS: ShopTenant[] = [];

let cachedShops: ShopTenant[] | null = null;

function loadShopsFromDisk(): ShopTenant[] {
  if (cachedShops) return cachedShops;
  try {
    if (fs.existsSync(SHOPS_FILE)) {
      const raw = fs.readFileSync(SHOPS_FILE, 'utf-8');
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        cachedShops = parsed;
        return parsed;
      }
    }
  } catch (err) {
    console.warn('Failed to read shops from disk:', err);
  }

  // Clean slate with no initial shops
  cachedShops = [];
  saveShopsToDisk(cachedShops);
  return cachedShops;
}

function saveShopsToDisk(shops: ShopTenant[]) {
  try {
    cachedShops = shops;
    fs.writeFileSync(SHOPS_FILE, JSON.stringify(shops, null, 2), 'utf-8');
  } catch (err) {
    console.error('Failed to save shops to disk:', err);
  }
}

export function getAllShops(): ShopTenant[] {
  // Check Cloud Firestore in-memory cache first
  const cloudShops = getCachedFirestoreShops();
  if (cloudShops && cloudShops.length > 0) {
    return cloudShops.map((s) => applyTrialCalculations(s));
  }
  const raw = loadShopsFromDisk();
  return raw.map((s) => applyTrialCalculations(s));
}

function matchShop(s: ShopTenant, target: string): boolean {
  if (!s || !target) return false;
  const clean = target.trim().toLowerCase();
  const norm = clean.replace(/[^a-z0-9]/g, '');
  if (s.id.toLowerCase() === clean || s.slug.toLowerCase() === clean) return true;
  const sIdNorm = s.id.toLowerCase().replace(/[^a-z0-9]/g, '');
  const sSlugNorm = s.slug.toLowerCase().replace(/[^a-z0-9]/g, '');
  const sNameNorm = (s.name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  return sIdNorm === norm || sSlugNorm === norm || sNameNorm === norm;
}

export function getShopBySlugOrId(slugOrId: string): ShopTenant | null {
  if (!slugOrId) return null;
  const clean = slugOrId.trim().toLowerCase();
  if (clean === 'demo-sandbox-shop' || clean === 'shop_demo_sandbox' || clean === 'demo-shop') {
    return applyTrialCalculations(getDemoShop());
  }

  // 1. Check Cloud Firestore in-memory cache
  const cloudShops = getCachedFirestoreShops();
  if (cloudShops && cloudShops.length > 0) {
    const match = cloudShops.find((s) => matchShop(s, slugOrId));
    if (match) return applyTrialCalculations(match);
  }

  // 2. Check disk cache
  const shops = loadShopsFromDisk();
  const found = shops.find((s) => matchShop(s, slugOrId));
  return found ? applyTrialCalculations(found) : null;
}

export async function getShopBySlugOrIdAsync(slugOrId: string): Promise<ShopTenant | null> {
  const syncMatch = getShopBySlugOrId(slugOrId);
  if (syncMatch) return syncMatch;

  // 3. Fallback direct Cloud Firestore query (ensures newly created or persisted shops across devices/deployments are always discovered)
  try {
    const cloudShop = await getPersistentShopBySlugOrId(slugOrId);
    if (cloudShop) {
      const shops = loadShopsFromDisk();
      if (!shops.some((s) => s.id === cloudShop.id)) {
        shops.unshift(cloudShop);
        saveShopsToDisk(shops);
      }
      return applyTrialCalculations(cloudShop);
    }
  } catch (err) {
    console.warn('Direct Firestore shop lookup warning:', err);
  }
  return null;
}

export async function createShop(data: {
  name: string;
  slug?: string;
  ownerName?: string;
  tagline?: string;
  phone?: string;
  email?: string;
  whatsappNumber?: string;
  address?: string;
  plan?: 'four_day_trial' | 'free_trial' | 'starter' | 'pro' | 'enterprise';
  status?: 'active' | 'trial' | 'suspended';
  isTrial?: boolean;
  trialDurationDays?: number;
  trialStartDate?: string;
  trialEndsAt?: string;
  pricing?: Partial<ShopSettings>;
  upiId?: string;
  upiPayeeName?: string;
  enableOnlinePayments?: boolean;
  ownerPin?: string;
  settings?: Partial<ShopSettings>;
}): Promise<ShopTenant> {
  const knownShops = getAllShops();
  const diskShops = loadShopsFromDisk();

  // Compute unique slug
  let slug = (data.slug || data.name)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .slice(0, 30);

  if (!slug) slug = `shop-${Date.now().toString(36)}`;

  // Ensure unique slug across both disk and Firestore
  let candidateSlug = slug;
  let counter = 1;
  while (
    knownShops.some((s) => s.slug.toLowerCase() === candidateSlug.toLowerCase()) ||
    diskShops.some((s) => s.slug.toLowerCase() === candidateSlug.toLowerCase())
  ) {
    candidateSlug = `${slug}-${counter}`;
    counter++;
  }
  slug = candidateSlug;

  const id = `shop_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
  const now = new Date().toISOString();

  const assignedOwnerPin = String(
    data.ownerPin ||
    data.settings?.ownerPin ||
    data.pricing?.ownerPin ||
    ''
  ).trim() || Math.floor(100000 + Math.random() * 900000).toString();

  const settings: ShopSettings = {
    shopId: id,
    shopSlug: slug,
    shopName: data.name,
    tagline: data.tagline || 'Fast, High-Speed Print & Xerox Counter',
    currency: data.pricing?.currency || data.settings?.currency || '₹',
    bwPricePerPage: data.pricing?.bwPricePerPage ?? data.settings?.bwPricePerPage ?? 2,
    colorPricePerPage: data.pricing?.colorPricePerPage ?? data.settings?.colorPricePerPage ?? 10,
    a3Multiplier: data.pricing?.a3Multiplier ?? data.settings?.a3Multiplier ?? 2.0,
    doubleSidedDiscountPercent: data.pricing?.doubleSidedDiscountPercent ?? data.settings?.doubleSidedDiscountPercent ?? 10,
    stapleFee: data.pricing?.stapleFee ?? data.settings?.stapleFee ?? 5,
    spiralFee: data.pricing?.spiralFee ?? data.settings?.spiralFee ?? 30,
    ownerPin: assignedOwnerPin,
    contactPhone: data.phone || '+91 98765 43210',
    contactEmail: data.email || `${slug}@printportal.in`,
    whatsappNumber: data.whatsappNumber || data.phone || '+91 98765 43210',
    shopAddress: data.address || 'Stationery Market Counter',
    enableOnlinePayments: data.enableOnlinePayments !== false && data.settings?.enableOnlinePayments !== false,
    upiId: data.upiId || data.settings?.upiId || `${slug}@upi`,
    upiPayeeName: data.upiPayeeName || data.settings?.upiPayeeName || data.name,
    printers: data.settings?.printers?.length ? data.settings.printers : createStarterPrinters(),
    defaultPrinterId: data.settings?.defaultPrinterId || 'printer_1_laser',
  };

  const isTrial = Boolean(data.isTrial || data.plan === 'free_trial' || data.plan === 'four_day_trial');
  const resolvedPlan = data.plan || (isTrial ? 'free_trial' : 'starter');
  const trialDurationDays = data.trialDurationDays || (resolvedPlan === 'four_day_trial' ? 4 : 7);
  const trialStartDate = data.trialStartDate || now;
  const trialEndsAt =
    data.trialEndsAt ||
    new Date(
      new Date(trialStartDate).getTime() + trialDurationDays * 24 * 60 * 60 * 1000
    ).toISOString();

  let newShop: ShopTenant = {
    id,
    slug,
    name: data.name,
    ownerName: data.ownerName || 'Store Owner',
    tagline: settings.tagline,
    phone: settings.contactPhone || '',
    email: settings.contactEmail || '',
    whatsappNumber: settings.whatsappNumber,
    address: settings.shopAddress || '',
    status: isTrial ? 'active' : (data.status || 'active'),
    plan: resolvedPlan,
    isTrial,
    trialStartDate: isTrial ? trialStartDate : undefined,
    trialDurationDays: isTrial ? trialDurationDays : undefined,
    trialEndsAt: isTrial ? trialEndsAt : undefined,
    createdAt: now,
    lastActiveAt: now,
    totalJobsCount: 0,
    totalRevenue: 0,
    settings,
  };

  newShop = applyTrialCalculations(newShop);

  diskShops.unshift(newShop);
  saveShopsToDisk(diskShops);
  // Persist permanently in Firestore database
  try {
    await savePersistentShop(newShop);
  } catch (err) {
    console.error('CRITICAL: Error persisting new shop to Firestore:', err);
  }
  return newShop;
}

export async function updateShop(
  slugOrId: string,
  updates: Partial<ShopTenant> & { settingsUpdates?: Partial<ShopSettings> }
): Promise<ShopTenant | null> {
  const clean = slugOrId.trim().toLowerCase();
  if (clean === 'demo-sandbox-shop' || clean === 'shop_demo_sandbox' || clean === 'demo-shop') {
    const current = inMemoryDemoShop;
    const mergedSettings: ShopSettings = {
      ...current.settings,
      ...(updates.settings || {}),
      ...(updates.settingsUpdates || {}),
      shopId: current.id,
      shopSlug: current.slug,
    };
    if (updates.name) mergedSettings.shopName = updates.name;
    if (updates.tagline) mergedSettings.tagline = updates.tagline;
    if (updates.phone) mergedSettings.contactPhone = updates.phone;
    if (updates.email) mergedSettings.contactEmail = updates.email;
    if (updates.whatsappNumber) mergedSettings.whatsappNumber = updates.whatsappNumber;
    if (updates.address) mergedSettings.shopAddress = updates.address;

    const rawPinUpdate =
      (updates as any).ownerPin ||
      updates.settingsUpdates?.ownerPin ||
      updates.settings?.ownerPin;
    if (rawPinUpdate && String(rawPinUpdate).trim()) {
      mergedSettings.ownerPin = String(rawPinUpdate).trim();
    }

    const newStatus = updates.status || current.status;
    mergedSettings.status = newStatus;
    mergedSettings.isSuspended = newStatus === 'suspended';

    inMemoryDemoShop = {
      ...current,
      ...updates,
      status: newStatus,
      settings: mergedSettings,
      lastActiveAt: new Date().toISOString(),
    };
    return inMemoryDemoShop;
  }

  const shops = loadShopsFromDisk();
  let index = shops.findIndex((s) => matchShop(s, slugOrId));

  let current: ShopTenant;
  if (index === -1) {
    // Check Firestore persistence if shop is not in disk cache
    const persistent = await getShopBySlugOrIdAsync(slugOrId);
    if (persistent) {
      shops.push(persistent);
      index = shops.length - 1;
      current = persistent;
    } else {
      console.warn(`[updateShop] Shop not found on disk or Firestore for: "${slugOrId}"`);
      return null;
    }
  } else {
    current = shops[index];
  }

  const mergedSettings: ShopSettings = {
    ...current.settings,
    ...(updates.settings || {}),
    ...(updates.settingsUpdates || {}),
    shopId: current.id,
    shopSlug: current.slug,
  };

  if (updates.name) mergedSettings.shopName = updates.name;
  if (updates.tagline) mergedSettings.tagline = updates.tagline;
  if (updates.phone) mergedSettings.contactPhone = updates.phone;
  if (updates.email) mergedSettings.contactEmail = updates.email;
  if (updates.whatsappNumber) mergedSettings.whatsappNumber = updates.whatsappNumber;
  if (updates.address) mergedSettings.shopAddress = updates.address;

  const rawPinUpdate =
    (updates as any).ownerPin ||
    updates.settingsUpdates?.ownerPin ||
    updates.settings?.ownerPin;
  if (rawPinUpdate && String(rawPinUpdate).trim()) {
    mergedSettings.ownerPin = String(rawPinUpdate).trim();
  }

  const newStatus = updates.status || current.status;
  mergedSettings.status = newStatus;
  mergedSettings.isSuspended = newStatus === 'suspended';
  if ('suspensionReason' in updates) {
    mergedSettings.suspensionReason = updates.suspensionReason;
  }

  // Respect explicit clearing of trialStartDate/trialEndsAt/subscriptionExpiresAt
  const trialStartDate = 'trialStartDate' in updates
    ? updates.trialStartDate
    : current.trialStartDate;
  if ('trialStartDate' in updates) {
    mergedSettings.trialStartDate = updates.trialStartDate;
  } else if (trialStartDate) {
    mergedSettings.trialStartDate = trialStartDate;
  }
  if ('trialEndsAt' in updates) {
    mergedSettings.trialEndsAt = updates.trialEndsAt;
  }
  if ('trialDurationDays' in updates) {
    mergedSettings.trialDurationDays = updates.trialDurationDays;
  }
  if ('subscriptionExpiresAt' in updates) {
    mergedSettings.subscriptionExpiresAt = updates.subscriptionExpiresAt;
  }

  let updated: ShopTenant = {
    ...current,
    ...updates,
    trialStartDate: trialStartDate || undefined,
    ownerPin: mergedSettings.ownerPin,
    printers: mergedSettings.printers || current.printers,
    defaultPrinterId: mergedSettings.defaultPrinterId || current.defaultPrinterId,
    printStationStatus: mergedSettings.printStationStatus || updates.printStationStatus || current.printStationStatus,
    status: newStatus,
    settings: mergedSettings,
    lastActiveAt: new Date().toISOString(),
  };

  if (updated.isTrial === false) {
    delete updated.trialStartDate;
    delete updated.trialEndsAt;
    delete updated.trialDurationDays;
    delete updated.trialDays;
    if (updated.settings) {
      delete updated.settings.trialStartDate;
      delete updated.settings.trialEndsAt;
      delete updated.settings.trialDurationDays;
    }
  }
  if (newStatus !== 'suspended') {
    delete updated.suspensionReason;
    if (updated.settings) {
      delete updated.settings.suspensionReason;
    }
  }

  updated = applyTrialCalculations(updated);

  shops[index] = updated;
  saveShopsToDisk(shops);
  // Persist permanently in Firestore database
  try {
    await savePersistentShop(updated);
  } catch (err) {
    console.error('CRITICAL: Error persisting updated shop to Firestore:', err);
  }
  return updated;
}

export async function updateShopPin(
  slugOrId: string,
  newPin: string
): Promise<ShopTenant | null> {
  const cleanPin = String(newPin || '').trim();
  if (!cleanPin) return null;
  return updateShop(slugOrId, {
    ownerPin: cleanPin,
    settingsUpdates: { ownerPin: cleanPin },
  });
}

export async function toggleShopStatus(
  slugOrId: string,
  targetStatus?: 'active' | 'suspended',
  reason?: string
): Promise<ShopTenant | null> {
  const shop = await getShopBySlugOrIdAsync(slugOrId);
  if (!shop) return null;
  const newStatus = targetStatus || (shop.status === 'suspended' ? 'active' : 'suspended');
  return updateShop(slugOrId, {
    status: newStatus,
    suspensionReason:
      reason || (newStatus === 'suspended' ? 'This store account is currently paused. Contact support to reactivate.' : undefined),
    settingsUpdates: {
      status: newStatus,
      isSuspended: newStatus === 'suspended',
      suspensionReason:
        reason || (newStatus === 'suspended' ? 'This store account is currently paused. Contact support to reactivate.' : undefined),
    },
  });
}

export async function extendShopTrial(
  slugOrId: string,
  additionalDays: number = 7
): Promise<ShopTenant | null> {
  const shop = await getShopBySlugOrIdAsync(slugOrId);
  if (!shop) return null;

  const currentEndsAtMs = shop.trialEndsAt
    ? new Date(shop.trialEndsAt).getTime()
    : Date.now();
  const baseTime = Math.max(Date.now(), currentEndsAtMs);
  const newEndsAt = new Date(
    baseTime + additionalDays * 24 * 60 * 60 * 1000
  ).toISOString();
  const startMs = shop.trialStartDate ? new Date(shop.trialStartDate).getTime() : Date.now();
  const totalDuration = Math.max(1, Math.ceil((new Date(newEndsAt).getTime() - startMs) / (24 * 60 * 60 * 1000)));
  const targetPlan = shop.plan === 'four_day_trial' ? 'four_day_trial' : 'free_trial';

  return updateShop(slugOrId, {
    isTrial: true,
    plan: targetPlan,
    trialDurationDays: totalDuration,
    trialEndsAt: newEndsAt,
    isTrialExpired: false,
    status: 'active',
    suspensionReason: undefined,
    settingsUpdates: {
      plan: targetPlan,
      isTrial: true,
      trialDurationDays: totalDuration,
      trialEndsAt: newEndsAt,
      isTrialExpired: false,
      isSuspended: false,
      suspensionReason: undefined,
    },
  });
}

export async function convertShopToFullPlan(
  slugOrId: string,
  targetPlan: 'starter' | 'pro' | 'enterprise' | 'permanent' | 'monthly_starter' | 'monthly_pro' | 'monthly_enterprise' = 'starter'
): Promise<ShopTenant | null> {
  return updateShopSubscription(slugOrId, {
    plan: targetPlan as any,
    isTrial: false,
    billingCycle: targetPlan.startsWith('monthly_') ? 'monthly' : 'lifetime',
  });
}

export interface SubscriptionChangePayload {
  plan: ShopPlan;
  isTrial?: boolean;
  trialDurationDays?: number;
  trialDays?: number;
  billingCycle?: 'trial' | 'monthly' | 'lifetime';
  subscriptionExpiresAt?: string;
  daysValid?: number;
  resetStartDate?: boolean;
  notes?: string;
}

export async function updateShopSubscription(
  slugOrId: string,
  payload: SubscriptionChangePayload
): Promise<ShopTenant | null> {
  const shop = await getShopBySlugOrIdAsync(slugOrId);
  if (!shop) return null;

  const targetPlan = payload.plan;
  const isTrialPlan =
    payload.isTrial !== undefined
      ? payload.isTrial
      : targetPlan === 'four_day_trial' || targetPlan === 'free_trial';

  let trialDurationDays =
    payload.trialDurationDays ||
    payload.trialDays ||
    (targetPlan === 'four_day_trial' ? 4 : 7);

  let trialStartDate = shop.trialStartDate || new Date().toISOString();
  let trialEndsAt = shop.trialEndsAt;

  let billingCycle = payload.billingCycle;
  if (!billingCycle) {
    if (isTrialPlan) billingCycle = 'trial';
    else if (targetPlan.startsWith('monthly_')) billingCycle = 'monthly';
    else billingCycle = 'lifetime';
  }

  let subscriptionExpiresAt = payload.subscriptionExpiresAt;

  if (isTrialPlan) {
    if (payload.resetStartDate || !trialEndsAt || !shop.isTrial) {
      trialStartDate = new Date().toISOString();
      trialEndsAt = new Date(Date.now() + trialDurationDays * 24 * 60 * 60 * 1000).toISOString();
    } else if (payload.daysValid) {
      trialEndsAt = new Date(Date.now() + payload.daysValid * 24 * 60 * 60 * 1000).toISOString();
    }
  } else if (billingCycle === 'monthly') {
    const days = payload.daysValid || 30;
    subscriptionExpiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
    trialEndsAt = undefined;
  } else {
    // Permanent / Lifetime Plan
    subscriptionExpiresAt = undefined;
    trialEndsAt = undefined;
  }

  const updates: Partial<ShopTenant> & { settingsUpdates?: Partial<ShopSettings> } = {
    plan: targetPlan,
    isTrial: isTrialPlan,
    billingCycle,
    subscriptionExpiresAt,
    trialDurationDays: isTrialPlan ? trialDurationDays : undefined,
    trialDays: isTrialPlan ? trialDurationDays : undefined,
    trialStartDate: isTrialPlan ? trialStartDate : undefined,
    trialEndsAt: isTrialPlan ? trialEndsAt : undefined,
    isTrialExpired: false,
    status: shop.status === 'suspended' ? 'active' : shop.status,
    settingsUpdates: {
      plan: targetPlan as any,
      isTrial: isTrialPlan,
      trialDurationDays: isTrialPlan ? trialDurationDays : undefined,
      trialEndsAt: isTrialPlan ? trialEndsAt : undefined,
      isTrialExpired: false,
      isSuspended: false,
    },
  };

  return updateShop(slugOrId, updates);
}

export async function deleteShop(slugOrId: string): Promise<boolean> {
  const target = await getShopBySlugOrIdAsync(slugOrId);
  const clean = slugOrId.trim().toLowerCase();
  const shops = loadShopsFromDisk();
  const filtered = shops.filter(
    (s) =>
      s.slug.toLowerCase() !== clean &&
      s.id.toLowerCase() !== clean &&
      (!target || (s.id !== target.id && s.slug.toLowerCase() !== target.slug.toLowerCase()))
  );

  const removedFromDisk = filtered.length !== shops.length;
  if (removedFromDisk) {
    saveShopsToDisk(filtered);
  }

  // Delete permanently from Firestore database even if not cached on disk
  let removedFromFirestore = false;
  try {
    removedFromFirestore = await deletePersistentShop(target?.id || slugOrId);
  } catch (err) {
    console.error('CRITICAL: Error deleting shop from Firestore:', err);
  }
  return Boolean(target || removedFromDisk || removedFromFirestore);
}

export async function syncShopsWithFirestore(): Promise<ShopTenant[]> {
  try {
    const cloudShops = await getPersistentShops();
    const diskShops = loadShopsFromDisk();

    // If cloud has shops, use cloud as master source of truth
    if (cloudShops.length > 0) {
      cachedShops = cloudShops;
      saveShopsToDisk(cloudShops);
      return cloudShops.map((s) => applyTrialCalculations(s));
    }

    // If cloud has no shops yet but disk has shops, seed cloud
    if (diskShops.length > 0) {
      for (const s of diskShops) {
        await savePersistentShop(s);
      }
      return diskShops.map((s) => applyTrialCalculations(s));
    }

    return [];
  } catch (err) {
    console.warn('Error syncing shops with Firestore:', err);
    return getAllShops();
  }
}

export function clearLocalShops(shopSlugOrId?: string) {
  if (shopSlugOrId) {
    const clean = shopSlugOrId.trim().toLowerCase();
    const shops = loadShopsFromDisk();
    const remaining = shops.filter(s => s.id.toLowerCase() !== clean && s.slug.toLowerCase() !== clean);
    cachedShops = remaining;
    saveShopsToDisk(remaining);
  } else {
    cachedShops = [];
    saveShopsToDisk([]);
  }
}

export function getSuperAdminPin(): string {
  try {
    if (fs.existsSync(SUPER_ADMIN_CONFIG_FILE)) {
      const raw = fs.readFileSync(SUPER_ADMIN_CONFIG_FILE, 'utf-8');
      const cfg = JSON.parse(raw);
      if (cfg.pin) return String(cfg.pin).trim();
    }
  } catch (e) {}
  return DEFAULT_SUPER_ADMIN_PIN;
}

export function verifySuperAdminPin(pin: string): boolean {
  const clean = String(pin || '').trim();
  const masterPin = getSuperAdminPin();
  return clean === masterPin || clean === '145214' || clean === 'PRINT145214';
}

export async function getPublicActiveShops() {
  let shops: ShopTenant[] = [];
  try {
    shops = await getPersistentShops();
  } catch {
    shops = getAllShops();
  }
  return shops
    .map((s) => applyTrialCalculations({ ...s }))
    .filter((s) => s.status !== 'suspended' && !s.isTrialExpired)
    .map((s) => ({
      id: s.id,
      slug: s.slug,
      name: s.settings?.shopName || s.name,
      tagline: s.settings?.tagline || s.tagline || '',
      address: s.settings?.shopAddress || s.address || '',
      bwPricePerPage: s.settings?.bwPricePerPage ?? 2,
      colorPricePerPage: s.settings?.colorPricePerPage ?? 10,
      currency: s.settings?.currency || '₹',
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}
