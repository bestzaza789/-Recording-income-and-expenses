import type { Account, Category, TransactionType } from '../db/db';

const KEY_API_KEY = 'ai-quickadd-key';
const KEY_BASE_URL = 'ai-quickadd-base-url';
const KEY_MODEL = 'ai-quickadd-model';

// Settings live only in localStorage, never synced or committed — the user pastes their own
// key here (DeepSeek, an OpenAI-compatible proxy like tokenme, etc.) so it never ends up in
// the deployed bundle or the repo.
function get(key: string): string {
  try {
    return localStorage.getItem(key) ?? '';
  } catch {
    return '';
  }
}

function set(key: string, value: string) {
  try {
    if (value) localStorage.setItem(key, value);
    else localStorage.removeItem(key);
  } catch {
    /* storage unavailable */
  }
}

export const getApiKey = () => get(KEY_API_KEY);
export const setApiKey = (v: string) => set(KEY_API_KEY, v);
export const getBaseUrl = () => get(KEY_BASE_URL);
export const setBaseUrl = (v: string) => set(KEY_BASE_URL, v);
export const getModel = () => get(KEY_MODEL);
export const setModel = (v: string) => set(KEY_MODEL, v);

export function isAiQuickAddConfigured(): boolean {
  return getApiKey() !== '' && getBaseUrl() !== '' && getModel() !== '';
}

export interface QuickAddResult {
  amount: number;
  type: TransactionType;
  categoryId?: string;
  accountId?: string;
  toAccountId?: string;
  note?: string;
  tags: string[];
}

/**
 * Sends free-text to the user's configured OpenAI-compatible chat endpoint and asks it to
 * extract a transaction. The model is only offered the category/account names that already
 * exist, so a name it invents is simply dropped (the confirm form lets the user pick instead).
 */
export async function parseQuickAddText(
  text: string,
  categories: Category[],
  accounts: Account[],
): Promise<QuickAddResult> {
  const apiKey = getApiKey();
  const baseUrl = getBaseUrl();
  const model = getModel();
  if (!apiKey || !baseUrl || !model) {
    throw new Error('ยังไม่ได้ตั้งค่า AI — ไปที่ตั้งค่า > พิมพ์บอก AI');
  }

  const categoryList = categories.map((c) => `${c.name}|${c.type}`).join(', ') || '(ไม่มี)';
  const accountList = accounts.map((a) => a.name).join(', ') || '(ไม่มี)';
  const system = [
    'แยกข้อความบันทึกรายรับ-รายจ่าย (ไทย/อังกฤษ) เป็น JSON เท่านั้น ไม่มีคำอธิบายอื่น ไม่มี markdown',
    `หมวดหมู่ที่มี (ชื่อ|ประเภท): ${categoryList}`,
    `บัญชีที่มี: ${accountList}`,
    'ตอบเป็น JSON: {"amount": number, "type": "income"|"expense"|"transfer", "category": string, "account": string, "toAccount": string, "note": string, "tags": string[]}',
    'เลือก category/account/toAccount จากรายชื่อที่ให้มาเท่านั้น (ตรงตัวพิมพ์) ถ้าไม่แน่ใจให้เป็น ""',
    'toAccount ใช้เฉพาะ type เป็น transfer, note เป็นคำสั้นๆ, tags ไม่มี #',
  ].join('\n');

  const res = await fetch(`${baseUrl.replace(/\/+$/, '')}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      model,
      temperature: 0,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: text },
      ],
    }),
  });
  if (!res.ok) throw new Error(`AI ตอบผิดพลาด (${res.status})`);

  const data: unknown = await res.json();
  const content = (data as { choices?: { message?: { content?: string } }[] })?.choices?.[0]?.message?.content ?? '';
  const match = content.match(/\{[\s\S]*\}/);
  if (!match) throw new Error('อ่านคำตอบของ AI ไม่ได้');

  const parsed: {
    amount?: unknown;
    type?: unknown;
    category?: unknown;
    account?: unknown;
    toAccount?: unknown;
    note?: unknown;
    tags?: unknown;
  } = JSON.parse(match[0]);

  const amount = Number(parsed.amount);
  if (!amount || amount <= 0) throw new Error('อ่านจำนวนเงินไม่ได้');

  const type: TransactionType = parsed.type === 'income' || parsed.type === 'transfer' ? parsed.type : 'expense';
  const relevantCategories = type === 'transfer' ? [] : categories.filter((c) => c.type === type);
  const category = relevantCategories.find((c) => c.name === parsed.category);
  const account = accounts.find((a) => a.name === parsed.account);
  const toAccount = type === 'transfer' ? accounts.find((a) => a.name === parsed.toAccount) : undefined;
  const tags = Array.isArray(parsed.tags) ? parsed.tags.filter((t): t is string => typeof t === 'string') : [];

  return {
    amount,
    type,
    categoryId: category?.id,
    accountId: account?.id,
    toAccountId: toAccount?.id,
    note: typeof parsed.note === 'string' && parsed.note ? parsed.note : undefined,
    tags,
  };
}
