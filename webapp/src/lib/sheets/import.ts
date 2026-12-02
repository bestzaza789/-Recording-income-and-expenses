import { parseTagList } from '../tags';
import { db, newId, type AccountType, type CategoryType, type TransactionType } from '../../db/db';
import { addTransaction } from '../../db/transactionManager';
import { requestAccessToken, isGoogleSyncConfigured } from '../googleAuth';
import {
  UNCATEGORIZED, getDailyLimit, setDailyLimit, setDailyCategories, setDailyRollover,
  SETTING_DAILY_LIMIT, SETTING_DAILY_CATEGORIES, SETTING_DAILY_ROLLOVER_FROM,
} from '../dailyAllowance';
import { categoryFor, accountNameFor, nextAccountSortOrder, sortAccounts } from '../lookup';
import {
  ACCOUNTS_SHEET, CATEGORIES_SHEET, TRANSACTIONS_SHEET, BUDGETS_SHEET, BOOKMARKS_SHEET, RECURRING_SHEET, GOALS_SHEET, LOANS_SHEET, SETTINGS_SHEET,
  getStoredSpreadsheetId, readSheetValues,
} from './api';

// Names from the sheet are matched to existing rows ignoring case and stray spaces.
const norm = (s: string) => s.trim().toLowerCase();
const sameName = (a: string, b: string) => norm(a) === norm(b);

const ACCOUNT_TYPES: AccountType[] = ['cash', 'bank', 'credit'];
const TRANSACTION_TYPES: TransactionType[] = ['income', 'expense', 'transfer'];

const THAI_MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];

// Years past 2400 are Buddhist-era (th-TH), e.g. 2569 → 2026.
function toGregorianYear(year: number): number {
  return year > 2400 ? year - 543 : year;
}

// Parse a Date cell read with readSheetValues(raw = true). Dates Sheets
// recognised arrive as serial day numbers; anything typed that Sheets kept as
// text (Thai "8 พ.ย. 2569", "2026-11-08", "8/11/2569", "Nov 8, 2026") is
// parsed here. Returns local midnight-based dates, or null when unparseable.
function parseSheetDate(value: string): Date | null {
  const s = value.trim();
  if (!s) return null;

  if (/^\d+(\.\d+)?$/.test(s)) {
    // Sheets serial: days since 1899-12-30, fractional part = time of day.
    const serial = parseFloat(s);
    const days = Math.floor(serial);
    const ms = Math.round((serial - days) * 86_400_000);
    const d = new Date(1899, 11, 30 + days);
    d.setMilliseconds(ms);
    // Thai-locale sheets can store the Buddhist-era year itself (2569) in the
    // serial, so "8 พ.ย. 2569" is really 8 Nov 2569 CE. Convert back.
    if (d.getFullYear() > 2400) d.setFullYear(d.getFullYear() - 543);
    return d;
  }

  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return new Date(toGregorianYear(+m[1]), +m[2] - 1, +m[3]);

  m = s.match(/^(\d{1,2})\s*(\S+?\.\S*?\.?)\s*(\d{4})$/);
  if (m) {
    const month = THAI_MONTHS.indexOf(m[2].endsWith('.') ? m[2] : `${m[2]}.`);
    if (month >= 0) return new Date(toGregorianYear(+m[3]), month, +m[1]);
  }

  // Slash dates follow the Thai day/month/year convention.
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) return new Date(toGregorianYear(+m[3]), +m[2] - 1, +m[1]);

  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return null;
  if (d.getFullYear() > 2400) d.setFullYear(d.getFullYear() - 543);
  return d;
}

function dayKey(date: Date): string {
  const d = new Date(date);
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

function parseAmount(value: string | undefined): number {
  return parseFloat((value ?? '').replace(/[,\s฿]/g, ''));
}

export interface ImportResult {
  accountsAdded: number;
  categoriesAdded: number;
  budgetsAdded: number;
  bookmarksAdded: number;
  recurringAdded: number;
  goalsAdded: number;
  loansAdded: number;
  settingsRestored: boolean;
  transactionsImported: number;
  transactionsSkipped: number;
}

export async function importFromGoogleSheets(interactive: boolean): Promise<ImportResult> {
  if (!isGoogleSyncConfigured()) throw new Error('ยังไม่ได้ตั้งค่าการซิงก์ Google');
  const spreadsheetId = getStoredSpreadsheetId();
  if (!spreadsheetId) throw new Error('ยังไม่ได้เชื่อมสเปรดชีต — กดซิงก์อย่างน้อยหนึ่งครั้งก่อน');

  const token = await requestAccessToken(interactive);

  const [accountRows, categoryRows, transactionRows, budgetRows, bookmarkRows, recurringRows, goalRows, loanRows, settingsRows] = await Promise.all([
    readSheetValues(token, spreadsheetId, ACCOUNTS_SHEET, true),
    readSheetValues(token, spreadsheetId, CATEGORIES_SHEET, true),
    readSheetValues(token, spreadsheetId, TRANSACTIONS_SHEET, true),
    readSheetValues(token, spreadsheetId, BUDGETS_SHEET, true),
    readSheetValues(token, spreadsheetId, BOOKMARKS_SHEET, true),
    readSheetValues(token, spreadsheetId, RECURRING_SHEET, true),
    readSheetValues(token, spreadsheetId, GOALS_SHEET, true),
    readSheetValues(token, spreadsheetId, LOANS_SHEET, true),
    readSheetValues(token, spreadsheetId, SETTINGS_SHEET, true),
  ]);

  const accounts = await db.accounts.toArray();
  const categories = await db.categories.toArray();

  let accountsAdded = 0;
  // 'Order' column (5th) holds the display order set by drag-and-drop; older sheets lack it.
  const sheetOrder = new Map<string, number>();
  for (const [name, , , , orderStr] of accountRows.slice(1)) {
    const order = Number(orderStr);
    if (name && orderStr && Number.isFinite(order)) sheetOrder.set(norm(name), order);
  }
  for (const [name, type, initialBalanceStr] of accountRows.slice(1)) {
    if (!name) continue;
    if (accounts.some((a) => sameName(a.name, name))) continue;
    const accountType = (ACCOUNT_TYPES as string[]).includes(type) ? (type as AccountType) : 'bank';
    const initialBalance = parseAmount(initialBalanceStr) || 0;
    const account = { id: newId(), name, accountType, initialBalance, currentBalance: initialBalance, sortOrder: nextAccountSortOrder(accounts) };
    await db.accounts.add(account);
    accounts.push(account);
    accountsAdded++;
  }

  if (sheetOrder.size > 0) {
    // Accounts listed in the sheet follow its order; any local-only accounts keep their relative order after them.
    const rank = (a: (typeof accounts)[number]) => sheetOrder.get(norm(a.name)) ?? Number.MAX_SAFE_INTEGER;
    const ordered = [...sortAccounts(accounts)].sort((a, b) => rank(a) - rank(b));
    await db.transaction('rw', db.accounts, async () => {
      await Promise.all(ordered.map((a, i) => db.accounts.update(a.id, { sortOrder: i })));
    });
  }

  let categoriesAdded = 0;
  for (const [name, type, icon, color] of categoryRows.slice(1)) {
    if (!name) continue;
    const categoryType: CategoryType = type === 'income' ? 'income' : 'expense';
    if (categories.some((c) => sameName(c.name, name) && c.type === categoryType)) continue;
    const category = { id: newId(), name, type: categoryType, iconName: icon || 'banknote', hexColor: color || '808080' };
    await db.categories.add(category);
    categories.push(category);
    categoriesAdded++;
  }

  const existingBudgets = await db.budgets.toArray();
  let budgetsAdded = 0;
  for (const [catName, limitStr] of budgetRows.slice(1)) {
    if (!catName) continue;
    const limit = parseAmount(limitStr);
    if (!limit || limit <= 0) continue;
    const category = categories.find((c) => sameName(c.name, catName) && c.type === 'expense');
    if (!category) continue;
    if (existingBudgets.some((b) => b.categoryId === category.id)) continue;
    const budget = { id: newId(), categoryId: category.id, monthlyLimit: limit };
    await db.budgets.add(budget);
    existingBudgets.push(budget);
    budgetsAdded++;
  }

  // Goals match by name; an existing local goal is never overwritten.
  const existingGoals = await db.goals.toArray();
  let goalsAdded = 0;
  for (const [name, emoji, targetStr, savedStr, createdStr] of goalRows.slice(1)) {
    if (!name?.trim()) continue;
    if (existingGoals.some((g) => sameName(g.name, name))) continue;
    const target = parseAmount(targetStr);
    if (!target || target <= 0) continue;
    const saved = parseAmount(savedStr);
    const createdSerial = Number(createdStr);
    // Sheet dates are serial numbers (UNFORMATTED_VALUE); fall back to "now" when unreadable.
    const createdAt = Number.isFinite(createdSerial) && createdSerial > 0
      ? new Date(Math.round((createdSerial - 25569) * 86400 * 1000))
      : new Date();
    const goal = {
      id: newId(),
      name: name.trim(),
      emoji: emoji?.trim() || '🐷',
      targetAmount: target,
      savedAmount: Number.isFinite(saved) && saved > 0 ? saved : 0,
      createdAt,
    };
    await db.goals.add(goal);
    existingGoals.push(goal);
    goalsAdded++;
  }

  // Daily-limit settings are restored only when this device hasn't set a limit yet,
  // so importing never overwrites what the user chose here.
  let settingsRestored = false;
  const settings = new Map(settingsRows.slice(1).map(([key, value]) => [key?.trim(), value?.trim() ?? '']));
  const sheetLimit = parseAmount(settings.get(SETTING_DAILY_LIMIT));
  if (getDailyLimit() === null && sheetLimit > 0) {
    setDailyLimit(sheetLimit);
    let names: unknown = [];
    try { names = JSON.parse(settings.get(SETTING_DAILY_CATEGORIES) || '[]'); } catch { /* malformed cell */ }
    const expenseCategories = (await db.categories.toArray()).filter((c) => c.type === 'expense');
    const ids = (Array.isArray(names) ? names : [])
      .filter((n): n is string => typeof n === 'string')
      .map((n) => (n === UNCATEGORIZED ? UNCATEGORIZED : expenseCategories.find((c) => sameName(c.name, n))?.id))
      .filter((id): id is string => !!id);
    setDailyCategories(ids);
    const rolloverFrom = parseSheetDate(settings.get(SETTING_DAILY_ROLLOVER_FROM) ?? '');
    setDailyRollover(rolloverFrom !== null, rolloverFrom ?? undefined);
    settingsRestored = true;
  }

  // Loans match by person + direction + amount + created day; existing local loans are never overwritten.
  const loanKey = (person: string, direction: string, amount: number, created: Date) =>
    [person.trim().toLowerCase(), direction, amount.toFixed(2), dayKey(created)].join('|');
  const existingLoanKeys = new Set(
    (await db.loans.toArray()).map((l) => loanKey(l.person, l.direction, l.amount, l.createdAt))
  );
  let loansAdded = 0;
  for (const [person, directionStr, amountStr, note, createdStr, status, settledStr] of loanRows.slice(1)) {
    if (!person?.trim()) continue;
    const amount = parseAmount(amountStr);
    if (!amount || amount <= 0) continue;
    const direction = directionStr?.trim().toLowerCase() === 'borrowed' ? 'borrowed' : 'lent';
    const createdAt = parseSheetDate(createdStr ?? '') ?? new Date();
    const key = loanKey(person, direction, amount, createdAt);
    if (existingLoanKeys.has(key)) continue;
    const settled = status?.trim().toLowerCase() === 'settled';
    await db.loans.add({
      id: newId(),
      person: person.trim(),
      amount,
      direction,
      note: note?.trim() || undefined,
      createdAt,
      settled,
      settledAt: settled ? (parseSheetDate(settledStr ?? '') ?? createdAt) : undefined,
    });
    existingLoanKeys.add(key);
    loansAdded++;
  }

  const existingBookmarks = await db.bookmarks.toArray();
  let bookmarksAdded = 0;
  for (const [label, type, amountStr, accName, catName, note] of bookmarkRows.slice(1)) {
    if (!label) continue;
    if (existingBookmarks.some((b) => sameName(b.name, label))) continue;
    const amount = parseAmount(amountStr);
    if (!amount || amount <= 0) continue;
    const account = accounts.find((a) => sameName(a.name, accName ?? ''));
    const category = categories.find((c) => sameName(c.name, catName ?? ''));
    if (!account || !category) continue;
    const bookmarkType: CategoryType = type === 'income' ? 'income' : 'expense';
    const bookmark = { id: newId(), name: label, type: bookmarkType, amount, accountId: account.id, categoryId: category.id, note: note || undefined };
    await db.bookmarks.add(bookmark);
    existingBookmarks.push(bookmark);
    bookmarksAdded++;
  }

  const existingRecurring = await db.recurring.toArray();
  let recurringAdded = 0;
  for (const [note, type, amountStr, dayStr, accName, catName] of recurringRows.slice(1)) {
    const amount = parseAmount(amountStr);
    const dayOfMonth = parseInt(dayStr, 10);
    if (!amount || amount <= 0 || !dayOfMonth) continue;
    const account = accounts.find((a) => sameName(a.name, accName ?? ''));
    if (!account) continue;
    const category = catName ? categories.find((c) => sameName(c.name, catName)) : undefined;
    const recurringType = type === 'income' ? 'income' : 'expense';
    const isDuplicate = existingRecurring.some(
      (r) => r.amount === amount && r.dayOfMonth === dayOfMonth && r.accountId === account.id && (r.note ?? '') === (note ?? '')
    );
    if (isDuplicate) continue;
    const rule = {
      id: newId(),
      amount,
      transactionType: recurringType as 'income' | 'expense',
      dayOfMonth,
      accountId: account.id,
      categoryId: category?.id,
      note: note || undefined,
      lastGenerated: '',
    };
    await db.recurring.add(rule);
    existingRecurring.push(rule);
    recurringAdded++;
  }

  // Multiset of existing transactions, keyed by local day + fields, so a row
  // that is already in the app is skipped but a genuinely repeated purchase
  // (two identical rows on the same day) still imports the extra copy.
  const txKey = (date: Date, type: string, amount: number, acc: string, toAcc: string, cat: string, note: string) =>
    [dayKey(date), type, amount.toFixed(2), acc.trim().toLowerCase(), toAcc.trim().toLowerCase(), cat.trim().toLowerCase(), note.trim()].join('|');
  const existingCounts = new Map<string, number>();
  for (const t of await db.transactions.toArray()) {
    const key = txKey(
      t.date, t.transactionType, t.amount,
      accountNameFor(accounts, t.accountId), accountNameFor(accounts, t.toAccountId),
      categoryFor(categories, t.categoryId)?.name ?? '', t.note ?? ''
    );
    existingCounts.set(key, (existingCounts.get(key) ?? 0) + 1);
  }

  let transactionsImported = 0;
  let transactionsSkipped = 0;
  for (const [dateStr, typeStr, amountStr, accName = '', toAccName = '', catName = '', note = '', tagsStr = ''] of transactionRows.slice(1)) {
    if (!dateStr || !typeStr || !amountStr) continue;
    const type = typeStr.trim().toLowerCase() as TransactionType;
    const amount = parseAmount(amountStr);
    const date = parseSheetDate(dateStr);
    if (!TRANSACTION_TYPES.includes(type) || !amount || amount <= 0 || !date) { transactionsSkipped++; continue; }

    const key = txKey(date, type, amount, accName, toAccName, catName, note);
    const remaining = existingCounts.get(key) ?? 0;
    if (remaining > 0) { existingCounts.set(key, remaining - 1); transactionsSkipped++; continue; }

    const findAccount = (name: string) => accounts.find((a) => sameName(a.name, name));
    const account = findAccount(accName);
    if (!account) { transactionsSkipped++; continue; }
    const toAccount = toAccName.trim() ? findAccount(toAccName) : undefined;
    if (type === 'transfer' && !toAccount) { transactionsSkipped++; continue; }
    const category = catName.trim()
      ? categories.find((c) => sameName(c.name, catName))
      : undefined;

    await addTransaction({
      amount,
      type,
      date,
      note: note.trim() || undefined,
      accountId: account.id,
      toAccountId: toAccount?.id,
      categoryId: category?.id,
      tags: parseTagList(tagsStr),
    });
    transactionsImported++;
  }

  return { accountsAdded, categoriesAdded, budgetsAdded, bookmarksAdded, recurringAdded, goalsAdded, loansAdded, settingsRestored, transactionsImported, transactionsSkipped };
}
