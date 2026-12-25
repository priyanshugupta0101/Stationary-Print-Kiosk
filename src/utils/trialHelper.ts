export interface TrialCalculationResult {
  isTrial: boolean;
  isTrialExpired: boolean;
  daysLeft: number;
  hoursLeft: number;
  totalDurationDays: number;
  progressPercent: number;
}

export function calculateTrialRemaining(shop: {
  isTrial?: boolean;
  plan?: string;
  trialStartDate?: string;
  trialEndsAt?: string;
  trialDurationDays?: number;
  createdAt?: string;
}): TrialCalculationResult {
  const isTrial = Boolean(
    shop.isTrial || shop.plan === 'four_day_trial' || shop.plan === 'free_trial'
  );

  if (!isTrial) {
    return {
      isTrial: false,
      isTrialExpired: false,
      daysLeft: 0,
      hoursLeft: 0,
      totalDurationDays: 0,
      progressPercent: 100,
    };
  }

  const durationDays =
    shop.trialDurationDays ||
    (shop.plan === 'four_day_trial' ? 4 : 7);
  const now = Date.now();

  const startMs = shop.trialStartDate
    ? new Date(shop.trialStartDate).getTime()
    : (shop.createdAt ? new Date(shop.createdAt).getTime() : now);

  const endMs = shop.trialEndsAt
    ? new Date(shop.trialEndsAt).getTime()
    : startMs + durationDays * 24 * 60 * 60 * 1000;

  const msLeft = endMs - now;
  const isExpired = msLeft <= 0;

  const elapsedMs = Math.max(0, now - startMs);
  const daysLeft = isExpired ? 0 : Math.max(0, Math.ceil(msLeft / (24 * 60 * 60 * 1000)));
  const hoursLeft = isExpired ? 0 : Math.max(0, Math.ceil(msLeft / (60 * 60 * 1000)));

  const totalSpanDays = Math.max(durationDays, Math.ceil((endMs - startMs) / (24 * 60 * 60 * 1000)));
  const totalMs = Math.max(1, endMs - startMs);
  const progressPercent = isExpired ? 100 : Math.min(100, Math.max(0, Math.round((elapsedMs / totalMs) * 100)));

  return {
    isTrial: true,
    isTrialExpired: isExpired,
    daysLeft,
    hoursLeft,
    totalDurationDays: totalSpanDays,
    progressPercent,
  };
}
