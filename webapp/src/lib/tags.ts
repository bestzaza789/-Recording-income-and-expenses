import type { Transaction } from '../db/db';

// Free-form labels on a transaction ("ทริปเชียงใหม่", "งานแต่งเพื่อน") that cut
// across categories. Stored without the leading '#', not indexed.

const MAX_LENGTH = 30;

export function normalizeTag(raw: string): string {
  return raw.trim().replace(/^#+/, '').replace(/\s+/g, ' ').slice(0, MAX_LENGTH).trim();
}

/** "a, #b,  c" → ['a', 'b', 'c'] (deduplicated, case-insensitive). */
export function parseTagList(text: string): string[] {
  return dedupe(text.split(/[,\n]/).map(normalizeTag));
}

export function formatTagList(tags: string[] | undefined): string {
  return (tags ?? []).join(', ');
}

export function dedupe(tags: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const tag of tags) {
    const key = tag.toLowerCase();
    if (!tag || seen.has(key)) continue;
    seen.add(key);
    out.push(tag);
  }
  return out;
}

export function hasTag(t: Transaction, tag: string): boolean {
  const key = tag.toLowerCase();
  return !!t.tags?.some((x) => x.toLowerCase() === key);
}

/** Every tag in use, most used first, then most recently used. */
export function collectTags(transactions: Transaction[]): string[] {
  const stats = new Map<string, { tag: string; count: number; last: number }>();
  for (const t of transactions) {
    for (const tag of t.tags ?? []) {
      const key = tag.toLowerCase();
      const time = new Date(t.date).getTime();
      const s = stats.get(key);
      if (s) {
        s.count++;
        s.last = Math.max(s.last, time);
      } else {
        stats.set(key, { tag, count: 1, last: time });
      }
    }
  }
  return [...stats.values()].sort((a, b) => b.count - a.count || b.last - a.last).map((s) => s.tag);
}
