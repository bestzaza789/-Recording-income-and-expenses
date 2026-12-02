import { db } from '../db/db';
import { formatSheetDate } from './format';

// Local file backup: every table as JSON (restorable) and transactions as CSV (for spreadsheets).
// Works with no Google account and no network.

const BACKUP_FORMAT = 'finance-backup';
const BACKUP_VERSION = 1;

const TABLES = ['accounts', 'categories', 'transactions', 'budgets', 'recurring', 'bookmarks', 'goals', 'loans', 'badges'] as const;
type TableName = (typeof TABLES)[number];

// Fields that hold a Date; JSON turns them into ISO strings, so they are revived on import.
const DATE_FIELDS = new Set(['date', 'createdAt', 'settledAt', 'earnedAt']);

export interface BackupSummary {
  counts: Record<TableName, number>;
}

interface BackupFile {
  format: typeof BACKUP_FORMAT;
  version: number;
  exportedAt: string;
  tables: Record<TableName, Record<string, unknown>[]>;
}

function download(filename: string, content: string, mime: string) {
  const url = URL.createObjectURL(new Blob([content], { type: mime }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function stamp(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}`;
}

export async function exportBackupJson(): Promise<BackupSummary> {
  const tables = {} as BackupFile['tables'];
  const counts = {} as Record<TableName, number>;
  for (const name of TABLES) {
    const rows = (await db.table(name).toArray()) as Record<string, unknown>[];
    tables[name] = rows;
    counts[name] = rows.length;
  }
  const file: BackupFile = { format: BACKUP_FORMAT, version: BACKUP_VERSION, exportedAt: new Date().toISOString(), tables };
  download(`finance-backup-${stamp()}.json`, JSON.stringify(file), 'application/json');
  return { counts };
}

function csvCell(value: unknown): string {
  const s = value == null ? '' : String(value);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export async function exportTransactionsCsv(): Promise<number> {
  const [transactions, accounts, categories] = await Promise.all([
    db.transactions.orderBy('date').toArray(),
    db.accounts.toArray(),
    db.categories.toArray(),
  ]);
  const accountName = new Map(accounts.map((a) => [a.id, a.name]));
  const categoryName = new Map(categories.map((c) => [c.id, c.name]));

  const rows = [['date', 'type', 'amount', 'account', 'to_account', 'category', 'note', 'tags']];
  for (const t of transactions) {
    rows.push([
      formatSheetDate(t.date),
      t.transactionType,
      String(t.amount),
      accountName.get(t.accountId) ?? '',
      (t.toAccountId && accountName.get(t.toAccountId)) || '',
      (t.categoryId && categoryName.get(t.categoryId)) || '',
      t.note ?? '',
      (t.tags ?? []).join(', '),
    ]);
  }
  // BOM so Excel opens Thai text correctly
  download(`transactions-${stamp()}.csv`, '﻿' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n'), 'text/csv;charset=utf-8');
  return transactions.length;
}

function reviveDates(row: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(row)) {
    if (DATE_FIELDS.has(key) && typeof value === 'string') {
      const d = new Date(value);
      if (isNaN(d.getTime())) throw new Error(`วันที่ในไฟล์ไม่ถูกต้อง (${key})`);
      out[key] = d;
    } else {
      out[key] = value;
    }
  }
  return out;
}

/** Parses and validates a backup file's text. Throws a Thai message the UI can show as-is. */
export function parseBackup(text: string): BackupFile {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('ไฟล์นี้ไม่ใช่ไฟล์สำรองข้อมูล (อ่าน JSON ไม่ได้)');
  }
  const file = data as Partial<BackupFile>;
  if (file?.format !== BACKUP_FORMAT || !file.tables) throw new Error('ไฟล์นี้ไม่ใช่ไฟล์สำรองข้อมูลของแอพนี้');
  if (typeof file.version !== 'number' || file.version > BACKUP_VERSION) throw new Error('ไฟล์สำรองมาจากแอพเวอร์ชันใหม่กว่า กรุณาอัปเดตแอพก่อน');
  for (const name of TABLES) {
    if (!Array.isArray(file.tables[name])) throw new Error(`ไฟล์สำรองไม่ครบ ขาดข้อมูล ${name}`);
  }
  return file as BackupFile;
}

export function summarize(file: BackupFile): BackupSummary {
  const counts = {} as Record<TableName, number>;
  for (const name of TABLES) counts[name] = file.tables[name].length;
  return { counts };
}

/** Replaces ALL data on this device with the backup's. Atomic: a bad file changes nothing. */
export async function restoreBackup(file: BackupFile): Promise<void> {
  const revived = {} as Record<TableName, Record<string, unknown>[]>;
  for (const name of TABLES) revived[name] = file.tables[name].map(reviveDates);

  await db.transaction('rw', TABLES.map((name) => db.table(name)), async () => {
    for (const name of TABLES) {
      await db.table(name).clear();
      await db.table(name).bulkAdd(revived[name]);
    }
  });
}
