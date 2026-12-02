import { formatTagList } from '../tags';
import { db } from '../../db/db';
import { formatSheetDate } from '../format';
import { categoryFor, accountNameFor, sortAccounts } from '../lookup';
import { isGoogleSyncConfigured, requestAccessToken } from '../googleAuth';
import {
  UNCATEGORIZED, getDailyCategories, getDailyLimit, getDailyRolloverFrom,
  SETTING_DAILY_LIMIT, SETTING_DAILY_CATEGORIES, SETTING_DAILY_ROLLOVER_FROM,
} from '../dailyAllowance';
import {
  TRANSACTIONS_SHEET, ACCOUNTS_SHEET, CATEGORIES_SHEET, BUDGETS_SHEET, BOOKMARKS_SHEET, RECURRING_SHEET, GOALS_SHEET, LOANS_SHEET, SETTINGS_SHEET,
  ensureSpreadsheet, ensureSheetTabs, writeSheet, readSheetValues,
} from './api';

export class SheetShrinkError extends Error {
  constructor(sheetCount: number, appCount: number) {
    super(`ใน Google Sheet มี ${sheetCount} รายการ แต่ในเครื่องนี้มีแค่ ${appCount} รายการ — ไม่ได้ซิงก์ทับ กด "นำเข้าจากชีต" ก่อน`);
  }
}

// Most transactions a sync may drop from the sheet in one go.
const AUTO_SYNC_SHRINK_LIMIT = 20;

async function buildTransactionRows(): Promise<string[][]> {
  const [accounts, categories, transactions] = await Promise.all([
    db.accounts.toArray(),
    db.categories.toArray(),
    db.transactions.orderBy('date').reverse().toArray(),
  ]);

  const header = ['Date', 'Type', 'Amount', 'Account', 'To Account', 'Category', 'Note', 'Tags'];
  const rows = transactions.map((t) => [
    formatSheetDate(t.date),
    t.transactionType,
    t.amount.toFixed(2),
    accountNameFor(accounts, t.accountId),
    accountNameFor(accounts, t.toAccountId),
    categoryFor(categories, t.categoryId)?.name ?? '',
    t.note ?? '',
    formatTagList(t.tags),
  ]);

  return [header, ...rows];
}

async function buildAccountRows(): Promise<string[][]> {
  const accounts = sortAccounts(await db.accounts.toArray());
  const header = ['Name', 'Type', 'Initial Balance', 'Current Balance', 'Order'];
  const rows = accounts.map((a, i) => [a.name, a.accountType, a.initialBalance.toFixed(2), a.currentBalance.toFixed(2), String(i + 1)]);
  return [header, ...rows];
}

async function buildCategoryRows(): Promise<string[][]> {
  const categories = await db.categories.toArray();
  const header = ['Name', 'Type', 'Icon', 'Color'];
  const rows = categories.map((c) => [c.name, c.type, c.iconName, c.hexColor]);
  return [header, ...rows];
}

async function buildBudgetRows(): Promise<string[][]> {
  const [budgets, categories] = await Promise.all([db.budgets.toArray(), db.categories.toArray()]);
  const header = ['Category', 'Monthly Limit'];
  const rows = budgets.map((b) => [categoryFor(categories, b.categoryId)?.name ?? '', b.monthlyLimit.toFixed(2)]);
  return [header, ...rows];
}

async function buildBookmarkRows(): Promise<string[][]> {
  const [bookmarks, accounts, categories] = await Promise.all([
    db.bookmarks.toArray(),
    db.accounts.toArray(),
    db.categories.toArray(),
  ]);
  const header = ['Label', 'Type', 'Amount', 'Account', 'Category', 'Note'];
  const rows = bookmarks.map((b) => [
    b.name, b.type, b.amount.toFixed(2),
    accountNameFor(accounts, b.accountId),
    categoryFor(categories, b.categoryId)?.name ?? '',
    b.note ?? '',
  ]);
  return [header, ...rows];
}

async function buildRecurringRows(): Promise<string[][]> {
  const [rules, accounts, categories] = await Promise.all([
    db.recurring.toArray(),
    db.accounts.toArray(),
    db.categories.toArray(),
  ]);
  const header = ['Note', 'Type', 'Amount', 'Day of Month', 'Account', 'Category'];
  const rows = rules.map((r) => [
    r.note ?? '', r.transactionType, r.amount.toFixed(2), String(r.dayOfMonth),
    accountNameFor(accounts, r.accountId),
    categoryFor(categories, r.categoryId)?.name ?? '',
  ]);
  return [header, ...rows];
}

async function buildGoalRows(): Promise<string[][]> {
  const goals = (await db.goals.toArray()).sort((a, b) => +a.createdAt - +b.createdAt);
  const header = ['Name', 'Emoji', 'Target', 'Saved', 'Created'];
  const rows = goals.map((g) => [g.name, g.emoji, g.targetAmount.toFixed(2), g.savedAmount.toFixed(2), formatSheetDate(g.createdAt)]);
  return [header, ...rows];
}

async function buildLoanRows(): Promise<string[][]> {
  const loans = (await db.loans.toArray()).sort((a, b) => +a.createdAt - +b.createdAt);
  const header = ['Person', 'Direction', 'Amount', 'Note', 'Created', 'Status', 'Settled At'];
  const rows = loans.map((l) => [
    l.person, l.direction, l.amount.toFixed(2), l.note ?? '',
    formatSheetDate(l.createdAt),
    l.settled ? 'settled' : 'open',
    l.settledAt ? formatSheetDate(l.settledAt) : '',
  ]);
  return [header, ...rows];
}

// Device settings worth restoring on a new device, as key/value rows. Categories are
// stored by name because ids differ between devices.
async function buildSettingsRows(): Promise<string[][]> {
  const categories = await db.categories.toArray();
  const limit = getDailyLimit();
  const rolloverFrom = getDailyRolloverFrom();
  const categoryNames = getDailyCategories()
    .map((id) => (id === UNCATEGORIZED ? UNCATEGORIZED : categoryFor(categories, id)?.name))
    .filter((name): name is string => !!name);
  return [
    ['Key', 'Value'],
    [SETTING_DAILY_LIMIT, limit ? String(limit) : ''],
    [SETTING_DAILY_CATEGORIES, categoryNames.length ? JSON.stringify(categoryNames) : ''],
    [SETTING_DAILY_ROLLOVER_FROM, rolloverFrom ? formatSheetDate(new Date(rolloverFrom)) : ''],
  ];
}

export async function syncToGoogleSheets(interactive: boolean, force = false): Promise<{ url: string; rowCount: number }> {
  if (!isGoogleSyncConfigured()) throw new Error('ยังไม่ได้ตั้งค่าการซิงก์ Google');

  const token = await requestAccessToken(interactive);
  const spreadsheetId = await ensureSpreadsheet(token);
  await ensureSheetTabs(token, spreadsheetId);

  const [transactionRows, accountRows, categoryRows, budgetRows, bookmarkRows, recurringRows, goalRows, loanRows, settingsRows] = await Promise.all([
    buildTransactionRows(),
    buildAccountRows(),
    buildCategoryRows(),
    buildBudgetRows(),
    buildBookmarkRows(),
    buildRecurringRows(),
    buildGoalRows(),
    buildLoanRows(),
    buildSettingsRows(),
  ]);

  // Every sync replaces the whole sheet with what's on this device. If the
  // device holds far fewer transactions than the sheet (fresh install, cleared
  // Safari data, an import that didn't run), a background sync would wipe the
  // only backup. Refuse unless the user explicitly confirmed (`force`).
  if (!force) {
    const sheetRows = await readSheetValues(token, spreadsheetId, TRANSACTIONS_SHEET);
    const sheetCount = Math.max(0, sheetRows.length - 1);
    const appCount = transactionRows.length - 1;
    if (sheetCount - appCount > AUTO_SYNC_SHRINK_LIMIT) {
      throw new SheetShrinkError(sheetCount, appCount);
    }
  }

  await writeSheet(token, spreadsheetId, TRANSACTIONS_SHEET, transactionRows);
  await writeSheet(token, spreadsheetId, ACCOUNTS_SHEET, accountRows);
  await writeSheet(token, spreadsheetId, CATEGORIES_SHEET, categoryRows);
  await writeSheet(token, spreadsheetId, BUDGETS_SHEET, budgetRows);
  await writeSheet(token, spreadsheetId, BOOKMARKS_SHEET, bookmarkRows);
  await writeSheet(token, spreadsheetId, RECURRING_SHEET, recurringRows);
  await writeSheet(token, spreadsheetId, GOALS_SHEET, goalRows);
  await writeSheet(token, spreadsheetId, LOANS_SHEET, loanRows);
  await writeSheet(token, spreadsheetId, SETTINGS_SHEET, settingsRows);

  return {
    url: `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`,
    rowCount: transactionRows.length - 1,
  };
}
