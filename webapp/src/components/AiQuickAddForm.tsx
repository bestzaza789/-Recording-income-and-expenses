import { showSaved } from '../lib/saveFeedback';
import { budgetWarningAfterExpense } from '../lib/budgetAlert';
import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Modal } from './Modal';
import { db, type TransactionType } from '../db/db';
import { EMPTY } from '../lib/empty';
import { addTransaction } from '../db/transactionManager';
import { toDatetimeLocalValue } from '../lib/format';
import { sortAccounts } from '../lib/lookup';
import { TagInput } from './TagInput';
import type { QuickAddResult } from '../lib/aiQuickAdd';

/** Confirms the AI's guess before saving — never auto-submitted, same convention as scanned slips. */
export function AiQuickAddForm({
  parsed, sourceText, onClose,
}: { parsed: QuickAddResult; sourceText: string; onClose: () => void }) {
  const accounts = useLiveQuery(() => db.accounts.toArray().then(sortAccounts), []) ?? EMPTY;
  const categories = useLiveQuery(() => db.categories.toArray(), []) ?? EMPTY;

  const [type, setType] = useState<TransactionType>(parsed.type);
  const [amount, setAmount] = useState(String(parsed.amount));
  const [date, setDate] = useState(() => toDatetimeLocalValue(new Date()));
  const [accountId, setAccountId] = useState(parsed.accountId ?? '');
  const [toAccountId, setToAccountId] = useState(parsed.toAccountId ?? '');
  const [categoryId, setCategoryId] = useState(parsed.categoryId ?? '');
  const [note, setNote] = useState(parsed.note ?? '');
  const [tags, setTags] = useState<string[]>(parsed.tags);

  useEffect(() => {
    if (!accountId && accounts.length) setAccountId(accounts[0].id);
  }, [accounts, accountId]);

  const typeCategories = type === 'transfer' ? [] : categories.filter((c) => c.type === type);
  useEffect(() => {
    if (type !== 'transfer' && !typeCategories.some((c) => c.id === categoryId)) {
      setCategoryId(typeCategories[0]?.id ?? '');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [type, categories.length]);

  const amountNum = parseFloat(amount);
  const validAmount = !!amountNum && amountNum > 0;
  const disabled = type === 'transfer'
    ? !validAmount || !accountId || !toAccountId || accountId === toAccountId
    : !validAmount || !accountId || !categoryId;

  async function save() {
    if (disabled) return;
    await addTransaction({
      amount: amountNum,
      type,
      date: new Date(date),
      note: note || undefined,
      accountId,
      toAccountId: type === 'transfer' ? toAccountId : undefined,
      categoryId: type === 'transfer' ? undefined : categoryId,
      tags,
    });
    const warning = type === 'expense' ? await budgetWarningAfterExpense(categoryId, amountNum, new Date(date)) : null;
    if (warning) await showSaved(warning, { tone: 'warn' });
    else await showSaved(type === 'income' ? 'ได้เงินเข้าแล้ว เย้! 🎉' : undefined, { celebrate: type === 'income' });
    onClose();
  }

  return (
    <Modal title="ยืนยันรายการจาก AI" onCancel={onClose} onSave={save} saveDisabled={disabled}>
      <div className="text-secondary-sm" style={{ margin: '0 16px 12px' }}>"{sourceText}"</div>

      <div className="segmented" style={{ margin: '0 16px 12px' }}>
        <button className={type === 'expense' ? 'active' : ''} onClick={() => setType('expense')}>รายจ่าย</button>
        <button className={type === 'income' ? 'active' : ''} onClick={() => setType('income')}>รายรับ</button>
        <button className={type === 'transfer' ? 'active' : ''} onClick={() => setType('transfer')}>โอน</button>
      </div>

      <div className="form-section">
        <div className="form-field">
          <div className="form-row">
            <label>จำนวนเงิน (฿)</label>
            <input type="number" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
          </div>
          <div className="form-row">
            <label>วันและเวลา</label>
            <input type="datetime-local" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
          <div className="form-row">
            <label>{type === 'transfer' ? 'จากบัญชี' : 'บัญชี'}</label>
            <select value={accountId} onChange={(e) => setAccountId(e.target.value)}>
              {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </div>
          {type === 'transfer' ? (
            <div className="form-row">
              <label>ไปยังบัญชี</label>
              <select value={toAccountId} onChange={(e) => setToAccountId(e.target.value)}>
                <option value="">เลือกบัญชีปลายทาง</option>
                {accounts.filter((a) => a.id !== accountId).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </div>
          ) : (
            <div className="form-row">
              <label>หมวดหมู่</label>
              <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                {typeCategories.length === 0 && <option value="">ยังไม่มีหมวดหมู่</option>}
                {typeCategories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
          )}
        </div>
      </div>

      <div className="form-section">
        <div className="form-section-title">โน้ต</div>
        <div className="form-field">
          <div className="form-row">
            <input value={note} onChange={(e) => setNote(e.target.value)} style={{ textAlign: 'left' }} />
          </div>
        </div>
      </div>

      <div className="form-section">
        <div className="form-section-title">แท็ก (ไม่บังคับ)</div>
        <TagInput value={tags} onChange={setTags} />
      </div>
    </Modal>
  );
}
