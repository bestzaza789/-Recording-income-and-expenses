import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Sparkles } from 'lucide-react';
import { db } from '../db/db';
import { EMPTY } from '../lib/empty';
import { isAiQuickAddConfigured, parseQuickAddText, type QuickAddResult } from '../lib/aiQuickAdd';
import { sortAccounts } from '../lib/lookup';
import { AiQuickAddForm } from './AiQuickAddForm';

/** Dashboard bar: type a sentence, AI drafts a transaction to confirm. Hidden until set up in Settings. */
export function AiQuickAddBar() {
  const accounts = useLiveQuery(() => db.accounts.toArray().then(sortAccounts), []) ?? EMPTY;
  const categories = useLiveQuery(() => db.categories.toArray(), []) ?? EMPTY;
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<{ parsed: QuickAddResult; sourceText: string } | null>(null);

  if (!isAiQuickAddConfigured()) return null;

  async function submit() {
    const value = text.trim();
    if (!value || busy) return;
    setBusy(true);
    setError(null);
    try {
      const parsed = await parseQuickAddText(value, categories, accounts);
      setDraft({ parsed, sourceText: value });
      setText('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'แปลงข้อความไม่สำเร็จ');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="section-title">พิมพ์บอก AI</div>
      <div className="card" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && submit()}
          placeholder="เช่น กินข้าว 150 ที่เซเว่น"
          style={{ flex: 1 }}
          disabled={busy}
        />
        <button className="upload-btn" onClick={submit} disabled={busy || !text.trim()}>
          <Sparkles size={16} /> {busy ? 'กำลังอ่าน…' : 'เพิ่ม'}
        </button>
      </div>
      {error && <div className="text-secondary-sm" style={{ color: 'var(--red)', margin: '4px 16px 0' }}>{error}</div>}

      {draft && (
        <AiQuickAddForm parsed={draft.parsed} sourceText={draft.sourceText} onClose={() => setDraft(null)} />
      )}
    </>
  );
}
