// Learns which of the user's accounts a masked account number on a slip belongs
// to, from what the user confirms in ScannedTransactionForm. Two stages:
//   1. every confirmed save counts a "sighting" (suffix → account);
//   2. once a suffix has been seen with the same account SUGGEST_AFTER times the
//      form offers to lock it — only a locked suffix is used to preselect the
//      account / recognise "transfer to my own account".
// Per-device (localStorage), best-effort.
const KEY = 'slipAccountMemory';           // locked: account-number digits → Account.id
const SIGHTINGS_KEY = 'slipSuffixSightings'; // suffix → { Account.id → times confirmed }
const DECLINED_KEY = 'slipSuffixDeclined';   // suffixes the user said not to lock

/** Times a number must be confirmed with the same account before we offer to lock it. */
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

export function accountForSuffix(suffix: string | undefined): string | undefined {
  return suffix ? read<Locks>(KEY, {})[suffix] : undefined;
}

/** Locks a number to an account (also used to correct an existing lock). */
export function rememberSuffix(suffix: string | undefined, accountId: string) {
  if (!suffix) return;
  const locks = read<Locks>(KEY, {});
  locks[suffix] = accountId;
  write(KEY, locks);
}

export function forgetSuffix(suffix: string | undefined) {
  if (!suffix) return;
  const locks = read<Locks>(KEY, {});
  if (suffix in locks) {
    delete locks[suffix];
    write(KEY, locks);
  }
  const sightings = read<Sightings>(SIGHTINGS_KEY, {});
  if (suffix in sightings) {
    delete sightings[suffix];
    write(SIGHTINGS_KEY, sightings);
  }
}

/** Counts one confirmed use of this number with this account. */
export function recordSighting(suffix: string | undefined, accountId: string) {
  if (!suffix) return;
  const sightings = read<Sightings>(SIGHTINGS_KEY, {});
  const forSuffix = sightings[suffix] ?? {};
  forSuffix[accountId] = (forSuffix[accountId] ?? 0) + 1;
  sightings[suffix] = forSuffix;
  write(SIGHTINGS_KEY, sightings);
}

export function declineSuffix(suffix: string) {
  const declined = read<string[]>(DECLINED_KEY, []);
  if (!declined.includes(suffix)) write(DECLINED_KEY, [...declined, suffix]);
}

export interface LockSuggestion {
  suffix: string;
  accountId: string;
  count: number;
}

/**
 * The account this number keeps being confirmed with, when it is worth offering
 * to lock: not locked yet, not declined, seen often enough, and one account
 * clearly dominates (so a number used with two wallets is never suggested).
 */
export function lockSuggestion(suffix: string | undefined): LockSuggestion | undefined {
  if (!suffix || accountForSuffix(suffix) || read<string[]>(DECLINED_KEY, []).includes(suffix)) return undefined;
  const entries = Object.entries(read<Sightings>(SIGHTINGS_KEY, {})[suffix] ?? {}).sort((a, b) => b[1] - a[1]);
  const [top, runnerUp] = entries;
  if (!top || top[1] < SUGGEST_AFTER || (runnerUp && runnerUp[1] * 2 > top[1])) return undefined;
  return { suffix, accountId: top[0], count: top[1] };
}
