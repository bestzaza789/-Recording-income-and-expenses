// Learns which of the user's accounts, or which expense category, a masked
// account number on a slip belongs to, from what the user confirms in
// ScannedTransactionForm. Two stages, tracked separately for accounts
// (transfer detection) and categories (expense suggestion):
//   1. every confirmed save counts a "sighting" (suffix → target);
//   2. once a suffix has been seen with the same target SUGGEST_AFTER times the
//      form offers to lock it — only a locked suffix is used to preselect the
//      account/category or recognise "transfer to my own account".
// Per-device (localStorage), best-effort.

/** Times a number must be confirmed with the same target before we offer to lock it. */
export const SUGGEST_AFTER = 2;

type Locks = Record<string, string>;
type Sightings = Record<string, Record<string, number>>;

function read<T>(key: string, fallback: T): T {
  try {
    return (JSON.parse(localStorage.getItem(key) ?? 'null') as T) ?? fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // storage full or blocked — learning is optional
  }
}

export interface LockSuggestion {
  suffix: string;
  targetId: string;
  count: number;
}

function createSuffixMemory(lockKey: string, sightingsKey: string, declinedKey: string) {
  function forSuffix(suffix: string | undefined): string | undefined {
    return suffix ? read<Locks>(lockKey, {})[suffix] : undefined;
  }

  /** Locks a number to a target (also used to correct an existing lock). */
  function remember(suffix: string | undefined, targetId: string) {
    if (!suffix) return;
    const locks = read<Locks>(lockKey, {});
    locks[suffix] = targetId;
    write(lockKey, locks);
  }

  function forget(suffix: string | undefined) {
    if (!suffix) return;
    const locks = read<Locks>(lockKey, {});
    if (suffix in locks) {
      delete locks[suffix];
      write(lockKey, locks);
    }
    const sightings = read<Sightings>(sightingsKey, {});
    if (suffix in sightings) {
      delete sightings[suffix];
      write(sightingsKey, sightings);
    }
  }

  /** Counts one confirmed use of this number with this target. */
  function recordSighting(suffix: string | undefined, targetId: string) {
    if (!suffix) return;
    const sightings = read<Sightings>(sightingsKey, {});
    const forThisSuffix = sightings[suffix] ?? {};
    forThisSuffix[targetId] = (forThisSuffix[targetId] ?? 0) + 1;
    sightings[suffix] = forThisSuffix;
    write(sightingsKey, sightings);
  }

  function decline(suffix: string) {
    const declined = read<string[]>(declinedKey, []);
    if (!declined.includes(suffix)) write(declinedKey, [...declined, suffix]);
  }

  /**
   * The target this number keeps being confirmed with, when it is worth offering
   * to lock: not locked yet, not declined, seen often enough, and one target
   * clearly dominates (so a number used for two targets is never suggested).
   */
  function lockSuggestion(suffix: string | undefined): LockSuggestion | undefined {
    if (!suffix || forSuffix(suffix) || read<string[]>(declinedKey, []).includes(suffix)) return undefined;
    const entries = Object.entries(read<Sightings>(sightingsKey, {})[suffix] ?? {}).sort((a, b) => b[1] - a[1]);
    const [top, runnerUp] = entries;
    if (!top || top[1] < SUGGEST_AFTER || (runnerUp && runnerUp[1] * 2 > top[1])) return undefined;
    return { suffix, targetId: top[0], count: top[1] };
  }

  return { forSuffix, remember, forget, recordSighting, decline, lockSuggestion };
}

const accountMemory = createSuffixMemory('slipAccountMemory', 'slipSuffixSightings', 'slipSuffixDeclined');
const categoryMemory = createSuffixMemory('slipCategoryMemory', 'slipCategorySuffixSightings', 'slipCategorySuffixDeclined');

export function accountForSuffix(suffix: string | undefined): string | undefined {
  return accountMemory.forSuffix(suffix);
}
export function rememberSuffix(suffix: string | undefined, accountId: string) {
  accountMemory.remember(suffix, accountId);
}
export function forgetSuffix(suffix: string | undefined) {
  accountMemory.forget(suffix);
}
export function recordSighting(suffix: string | undefined, accountId: string) {
  accountMemory.recordSighting(suffix, accountId);
}
export function declineSuffix(suffix: string) {
  accountMemory.decline(suffix);
}
export function lockSuggestion(suffix: string | undefined): LockSuggestion | undefined {
  return accountMemory.lockSuggestion(suffix);
}

export function categoryForSuffix(suffix: string | undefined): string | undefined {
  return categoryMemory.forSuffix(suffix);
}
export function rememberCategorySuffix(suffix: string | undefined, categoryId: string) {
  categoryMemory.remember(suffix, categoryId);
}
export function forgetCategorySuffix(suffix: string | undefined) {
  categoryMemory.forget(suffix);
}
export function recordCategorySighting(suffix: string | undefined, categoryId: string) {
  categoryMemory.recordSighting(suffix, categoryId);
}
export function declineCategorySuffix(suffix: string) {
  categoryMemory.decline(suffix);
}
export function categoryLockSuggestion(suffix: string | undefined): LockSuggestion | undefined {
  return categoryMemory.lockSuggestion(suffix);
}
