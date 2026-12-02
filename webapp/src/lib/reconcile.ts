import type { CategoryType } from '../db/db';

// Reconciling an account to its real balance is recorded as an ordinary
// transaction in one of these dedicated categories, so balances stay correct.
export const ADJUST_CATEGORY: Record<'surplus' | 'deficit', { name: string; type: CategoryType }> = {
  surplus: { name: 'ปรับยอด (เงินเกิน)', type: 'income' },
  deficit: { name: 'ปรับยอด (เงินขาด)', type: 'expense' },
};

const ADJUST_NAMES = new Set(Object.values(ADJUST_CATEGORY).map((c) => c.name));

export function isAdjustmentCategoryName(name: string): boolean {
  return ADJUST_NAMES.has(name);
}

/** How far off the app was: 'exact' = nothing to fix, 'big' = the mascot gets angry. */
export type AdjustmentSeverity = 'exact' | 'small' | 'big';

const BIG_MIN = 100;      // ฿ — below this a difference is never "a lot"
const BIG_FRACTION = 0.05; // …and above it, 5% of the balance is

export function adjustmentSeverity(difference: number, balance: number): AdjustmentSeverity {
  const size = Math.abs(difference);
  if (size < 0.005) return 'exact';
  return size >= Math.max(BIG_MIN, Math.abs(balance) * BIG_FRACTION) ? 'big' : 'small';
}
