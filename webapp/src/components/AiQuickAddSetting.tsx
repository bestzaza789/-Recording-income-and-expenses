import { useState } from 'react';
import {
  getApiKey, getBaseUrl, getModel, setApiKey, setBaseUrl, setModel,
} from '../lib/aiQuickAdd';
import { showSaved } from '../lib/saveFeedback';

/** Settings card: the user's own OpenAI-compatible API key for the Dashboard "พิมพ์บอก AI" bar. */
export function AiQuickAddSetting() {
  const [apiKey, setApiKeyInput] = useState(getApiKey);
  const [baseUrl, setBaseUrlInput] = useState(() => getBaseUrl() || 'https://api.deepseek.com');
  const [model, setModelInput] = useState(() => getModel() || 'deepseek-chat');

  const dirty = apiKey !== getApiKey() || baseUrl !== getBaseUrl() || model !== getModel();

  function save() {
    setApiKey(apiKey.trim());
    setBaseUrl(baseUrl.trim());
    setModel(model.trim());
    void showSaved();
  }

  function clear() {
    setApiKey('');
    setApiKeyInput('');
    void showSaved('ปิดใช้งานแล้ว');
  }

  return (
    <div className="card">
      <div className="theme-picker-title">พิมพ์บอก AI</div>
      <div className="text-secondary-sm" style={{ marginBottom: 12 }}>
        กรอก API key ของบริการที่รองรับรูปแบบ OpenAI (DeepSeek, tokenme ฯลฯ) เอง — เก็บไว้ในเครื่องนี้เท่านั้น
        ไม่ส่งขึ้น Google Sheets หรือโค้ดของแอป
      </div>

      <div className="form-section">
        <div className="form-field">
          <div className="form-row">
            <label>API Key</label>
            <input
              type="password"
              value={apiKey}
              onChange={(e) => setApiKeyInput(e.target.value)}
              placeholder="sk-..."
              autoComplete="off"
            />
          </div>
          <div className="form-row">
            <label>Base URL</label>
            <input
              value={baseUrl}
              onChange={(e) => setBaseUrlInput(e.target.value)}
              placeholder="https://api.deepseek.com"
            />
          </div>
          <div className="form-row">
            <label>Model</label>
            <input
              value={model}
              onChange={(e) => setModelInput(e.target.value)}
              placeholder="deepseek-chat"
            />
          </div>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
        <button className="confirm-btn ok" onClick={save} disabled={!dirty || !apiKey || !baseUrl || !model}>บันทึก</button>
        {getApiKey() && <button className="confirm-btn cancel" onClick={clear}>ปิดใช้งาน</button>}
      </div>
    </div>
  );
}
