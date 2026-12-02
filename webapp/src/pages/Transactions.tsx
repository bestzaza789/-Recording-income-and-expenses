import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { PageSkeleton } from '../components/Skeleton';
import { db, type Transaction } from '../db/db';
import { EMPTY } from '../lib/empty';
import { TransactionRow } from '../components/TransactionRow';
import { EmptyState } from '../components/EmptyState';
import { EditTransactionForm } from '../components/EditTransactionForm';
import { deleteTransaction } from '../db/transactionManager';
import { confirmDelete } from '../lib/confirm';
import { TRANSACTION_TYPE_LABEL } from '../lib/labels';
import { formatCurrency, formatDateTime, formatDate, formatMonth, startOfDay, startOfMonth } from '../lib/format';
import { categoryFor, accountNameFor, sortAccounts } from '../lib/lookup';
import { collectTags, hasTag } from '../lib/tags';

export function Transactions() {
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<Transaction | null>(null);
  const [tag, setTag] = useState<string | null>(null);

  const transactionsQuery = useLiveQuery(() => db.transactions.orderBy('date').reverse().toArray(), []);
  const transactions = transactionsQuery ?? EMPTY;
  const accounts = useLiveQuery(() => db.accounts.toArray().then(sortAccounts), []) ?? EMPTY;
  const categories = useLiveQuery(() => db.categories.toArray(), []) ?? EMPTY;

  const allTags = useMemo(() => collectTags(transactions), [transactions]);
  // A tag picked earlier may disappear when its last transaction is edited or deleted.
  const activeTag = tag && allTags.some((t) => t.toLowerCase() === tag.toLowerCase()) ? tag : null;

  const filtered = useMemo(() => {
    const byTag = activeTag ? transactions.filter((t) => hasTag(t, activeTag)) : transactions;
    if (!search) return byTag;
    const q = search.toLowerCase().replace(/^#/, '');
    return byTag.filter((t) =>
      t.note?.toLowerCase().includes(q) ||
      t.tags?.some((x) => x.toLowerCase().includes(q)) ||
      categoryFor(categories, t.categoryId)?.name.toLowerCase().includes(q) ||
      accountNameFor(accounts, t.accountId).toLowerCase().includes(q) ||
      accountNameFor(accounts, t.toAccountId).toLowerCase().includes(q)
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search, activeTag, transactions, accounts, categories]);

  const grouped = useMemo(() => {
    const monthMap = new Map<number, Map<number, typeof filtered>>();
    for (const t of filtered) {
      const monthKey = startOfMonth(t.date);
      const dayKey = startOfDay(t.date);
      if (!monthMap.has(monthKey)) monthMap.set(monthKey, new Map());
      const dayMap = monthMap.get(monthKey)!;
      if (!dayMap.has(dayKey)) dayMap.set(dayKey, []);
      dayMap.get(dayKey)!.push(t);
    }
    return Array.from(monthMap.entries())
      .sort((a, b) => b[0] - a[0])
      .map(([monthKey, dayMap]) => ({
        monthKey,
        days: Array.from(dayMap.entries()).sort((a, b) => b[0] - a[0]),
      }));
  }, [filtered]);

  async function handleDelete(id: string) {
    const t = transactions.find((x) => x.id === id);
    if (!t) return;
    const name = categoryFor(categories, t.categoryId)?.name || t.note || TRANSACTION_TYPE_LABEL[t.transactionType];
    if (!(await confirmDelete(`รายการ "${name}"`, `${formatCurrency(t.amount)} · ${formatDateTime(t.date)}
ยอดเงินในบัญชีจะถูกปรับกลับ และกู้คืนไม่ได้`))) return;
    await deleteTransaction(id);
  }

  if (!transactionsQuery) {
    return <div className="page"><PageSkeleton variant="list" /></div>;
  }

  return (
    <div className="page">
      <h1 className="page-title">รายการ</h1>
      <input className="search-bar" placeholder="ค้นหาโน้ต แท็ก หมวดหมู่ หรือบัญชี" value={search} onChange={(e) => setSearch(e.target.value)} />

      {allTags.length > 0 && (
        <div className="tag-filter" role="toolbar" aria-label="กรองตามแท็ก">
          {allTags.map((t) => {
            const on = activeTag?.toLowerCase() === t.toLowerCase();
            return (
              <button key={t} type="button" className={`tag-chip${on ? ' is-selected' : ''}`} aria-pressed={on} onClick={() => setTag(on ? null : t)}>
                #{t}
              </button>
            );
          })}
        </div>
      )}

      {activeTag && <TagSummary tag={activeTag} transactions={filtered} />}

      {transactions.length === 0 && <EmptyState mood="sleepy">ยังไม่มีรายการเลย มาเพิ่มรายการแรกกัน~ 🐥</EmptyState>}
      {transactions.length > 0 && filtered.length === 0 && <EmptyState mood="shocked">ไม่พบ '{search || `#${activeTag}`}'</EmptyState>}

      {grouped.map(({ monthKey, days }) => (
        <div key={monthKey}>
          <div className="month-group-header">{formatMonth(new Date(monthKey))}</div>
          {days.map(([dateKey, items]) => (
            <div key={dateKey}>
              <div className="date-group-header">{formatDate(new Date(dateKey))}</div>
              <div className="card">
                {items.map((t) => (
                  <TransactionRow
                    key={t.id}
                    transaction={t}
                    category={categoryFor(categories, t.categoryId)}
                    onDelete={() => handleDelete(t.id)}
                    onEdit={() => setEditing(t)}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      ))}

      {editing && <EditTransactionForm existing={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

/** Totals for one tag, e.g. how much a trip cost overall. */
function TagSummary({ tag, transactions }: { tag: string; transactions: Transaction[] }) {
  const spent = transactions.filter((t) => t.transactionType === 'expense').reduce((sum, t) => sum + t.amount, 0);
  const earned = transactions.filter((t) => t.transactionType === 'income').reduce((sum, t) => sum + t.amount, 0);
  const days = new Set(transactions.map((t) => startOfDay(t.date))).size;
  return (
    <div className="card tag-summary">
      <div className="tag-summary-title">#{tag}</div>
      <div className="tag-summary-stats">
        <div><span>ใช้ไป</span><strong className="expense">{formatCurrency(spent)}</strong></div>
        {earned > 0 && <div><span>ได้รับ</span><strong className="income">{formatCurrency(earned)}</strong></div>}
        <div><span>รายการ</span><strong>{transactions.length}</strong></div>
        <div><span>วัน</span><strong>{days}</strong></div>
      </div>
    </div>
  );
}
