import { useState } from 'react';
import { Modal } from './Modal';
import { Mascot, type MascotMood } from './Mascot';
import { reconcileAccount } from '../db/transactionManager';
import type { Account } from '../db/db';
import { adjustmentSeverity, type AdjustmentSeverity } from '../lib/reconcile';
import { formatCurrency } from '../lib/format';
import { showSaved } from '../lib/saveFeedback';

const MOOD: Record<AdjustmentSeverity, MascotMood> = { exact: 'cheer', small: 'happy', big: 'angry' };

function reaction(severity: AdjustmentSeverity, difference: number, done: boolean): string {
  const size = formatCurrency(Math.abs(difference));
  if (severity === 'exact') return 'ยอดตรงเป๊ะ เก่งมากกก! 🎉';
  if (severity === 'small') {
    return difference < 0
      ? `ต่างกันนิดเดียว (ขาด ${size}) ไม่เป็นไรนะ ${done ? 'ปรับให้แล้ว' : ''}`.trim()
      : `ต่างกันนิดเดียว (เกิน ${size}) ไม่เป็นไรนะ ${done ? 'ปรับให้แล้ว' : ''}`.trim();
  }
  return difference < 0
    ? `ขาดไปตั้ง ${size}! จดไม่ละเอียดเลยนะ 😤 ${done ? 'ปรับให้แล้ว แต่ครั้งหน้าจดให้ครบด้วย' : ''}`.trim()
    : `เงินเกินมา ${size}! ลืมจดรายรับหรือเปล่า 😤 ${done ? 'ปรับให้แล้ว แต่ครั้งหน้าจดให้ครบด้วย' : ''}`.trim();
}

/** Sets an account's balance to what it really holds; the gap is recorded as an adjustment. */
export function ReconcileForm({ account, onClose }: { account: Account; onClose: () => void }) {
  const [input, setInput] = useState('');
  const [result, setResult] = useState<{ difference: number; severity: AdjustmentSeverity } | null>(null);

  const actual = Number(input);
  const valid = input.trim() !== '' && !Number.isNaN(actual);
  const difference = valid ? Math.round((actual - account.currentBalance) * 100) / 100 : 0;
  const severity = adjustmentSeverity(difference, valid ? Math.max(Math.abs(account.currentBalance), Math.abs(actual)) : account.currentBalance);

  async function save() {
    if (!valid) return;
    const diff = await reconcileAccount(account.id, actual);
    // Show the reaction on its own screen so the user sees it before the sheet closes.
    setResult({ difference: diff, severity: adjustmentSeverity(diff, Math.max(Math.abs(account.currentBalance), Math.abs(actual))) });
    if (diff === 0) await showSaved('ยอดตรงอยู่แล้ว ไม่ต้องปรับ');
  }

  if (result) {
    return (
      <Modal title="ปรับยอดแล้ว" onCancel={onClose} onSave={onClose} saveLabel="ตกลง">
        <div className="empty-state has-mascot">
          <Mascot mood={MOOD[result.severity]} size={96} />
          <div>{reaction(result.severity, result.difference, true)}</div>
          <div className="text-secondary-sm">ยอด {account.name} ตอนนี้ {formatCurrency(actual)}</div>
        </div>
      </Modal>
    );
  }

  return (
    <Modal title={`ปรับยอด ${account.name}`} onCancel={onClose} onSave={save} saveDisabled={!valid}>
      <div className="form-section">
        <div className="form-section-title">ยอดที่มีจริงตอนนี้</div>
        <div className="text-secondary-sm" style={{ marginBottom: 8 }}>
          ดูจากแอพธนาคารหรือนับเงินสด แอพจะบันทึกส่วนต่างเป็นรายการ "ปรับยอด" ให้
        </div>
        <div className="form-field">
          <div className="form-row">
            <label>ยอดจริง (฿)</label>
            <input type="number" inputMode="decimal" autoFocus value={input} onChange={(e) => setInput(e.target.value)} placeholder={String(account.currentBalance)} />
          </div>
          <div className="form-row">
            <label>ยอดในแอพ</label>
            <span>{formatCurrency(account.currentBalance)}</span>
          </div>
        </div>
      </div>

      <div className="empty-state has-mascot">
        <Mascot mood={valid ? MOOD[severity] : 'happy'} size={84} />
        <div>{valid ? reaction(severity, difference, false) : 'กรอกยอดจริง แล้วน้องจะบอกว่าต่างกันเท่าไหร่'}</div>
        {valid && severity !== 'exact' && (
          <div className="text-secondary-sm">
            จะบันทึก{difference > 0 ? 'รายรับ' : 'รายจ่าย'} {formatCurrency(Math.abs(difference))} เป็น "ปรับยอด"
          </div>
        )}
      </div>
    </Modal>
  );
}
