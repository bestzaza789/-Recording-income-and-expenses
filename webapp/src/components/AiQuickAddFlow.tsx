import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import { EMPTY } from '../lib/empty';
import { parseQuickAddText, type QuickAddResult } from '../lib/aiQuickAdd';
import { sortAccounts } from '../lib/lookup';
import { Modal } from './Modal';
import { AiQuickAddForm } from './AiQuickAddForm';

/** Speed-dial flow: type a sentence, AI drafts a transaction, then the usual confirm form. */
export function AiQuickAddFlow({ onClose }: { onClose: () => void }) {
  const accounts = useLiveQuery(() => db.accounts.toArray().then(sortAccounts), []) ?? EMPTY;
  const categories = useLiveQuery(() => db.categories.toArray(), []) ?? EMPTY;
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<{ parsed: QuickAddResult; sourceText: string } | null>(null);

  async function submit() {
    const value = text.trim();
    if (!value || busy) return;
    setBusy(true);
    setError(null);
    try {
      const parsed = await parseQuickAddText(value, categories, accounts);
      setDraft({ parsed, sourceText: value });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'แปลงข้อความไม่สำเร็จ');
    } finally {
      setBusy(false);
    }
  }

  if (draft) {
    return <AiQuickAddForm parsed={draft.parsed} sourceText={draft.sourceText} onClose={onClose} />;
  }

  return (
    <Modal
      title="พิมพ์บอก AI"
      onCancel={onClose}
      onSave={submit}
      saveLabel={busy ? 'กำลังอ่าน…' : 'ถัดไป'}
      saveDisabled={busy || !text.trim()}
    >
      <div className="form-section">
        <div className="form-field">
          <div className="form-row">
            <input
              autoFocus
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && submit()}
              placeholder="เช่น กินข้าว 150 ที่เซเว่น"
              style={{ textAlign: 'left' }}
              disabled={busy}
            />
          </div>
        </div>
      </div>
      {error && <div className="text-secondary-sm" style={{ color: 'var(--red)', margin: '0 16px' }}>{error}</div>}
    </Modal>
  );
}
