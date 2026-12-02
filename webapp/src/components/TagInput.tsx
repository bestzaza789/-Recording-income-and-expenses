import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Plus, X } from 'lucide-react';
import { db } from '../db/db';
import { collectTags, dedupe, normalizeTag } from '../lib/tags';

const SUGGESTIONS = 8;

/** Chips for the selected tags, a box to type a new one, and the user's existing tags to tap. */
export function TagInput({ value, onChange }: { value: string[]; onChange: (tags: string[]) => void }) {
  const [text, setText] = useState('');
  const allTags = useLiveQuery(() => db.transactions.toArray().then(collectTags), []) ?? [];

  const typed = normalizeTag(text).toLowerCase();
  const chosen = new Set(value.map((t) => t.toLowerCase()));
  const suggestions = allTags
    .filter((t) => !chosen.has(t.toLowerCase()) && (!typed || t.toLowerCase().includes(typed)))
    .slice(0, SUGGESTIONS);

  function add(raw: string) {
    const tag = normalizeTag(raw);
    if (tag) onChange(dedupe([...value, tag]));
    setText('');
  }

  return (
    <div className="tag-input">
      {value.length > 0 && (
        <div className="tag-list">
          {value.map((tag) => (
            <span key={tag} className="tag-chip is-selected">
              #{tag}
              <button type="button" aria-label={`เอาแท็ก ${tag} ออก`} onClick={() => onChange(value.filter((t) => t !== tag))}>
                <X size={12} />
              </button>
            </span>
          ))}
        </div>
      )}
      <div className="tag-entry">
        <span className="tag-hash">#</span>
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if ((e.key === 'Enter' || e.key === ',') && !e.nativeEvent.isComposing) {
              e.preventDefault();
              add(text);
            }
          }}
          placeholder="เพิ่มแท็ก เช่น ทริปเชียงใหม่"
          enterKeyHint="done"
        />
        <button type="button" className="tag-add" aria-label="เพิ่มแท็ก" disabled={!typed} onClick={() => add(text)}>
          <Plus size={16} />
        </button>
      </div>
      {suggestions.length > 0 && (
        <div className="tag-list">
          {suggestions.map((tag) => (
            <button key={tag} type="button" className="tag-chip" onClick={() => add(tag)}>#{tag}</button>
          ))}
        </div>
      )}
    </div>
  );
}
