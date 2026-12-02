import { useState } from 'react';
import { CloudSun, MapPin } from 'lucide-react';
import { BANGKOK, getWeatherSettings, locateDevice, setWeatherSettings } from '../lib/weather';

/** Management card: opt in to real weather on the Dashboard hero. */
export function WeatherSetting() {
  const [settings, setSettings] = useState(getWeatherSettings);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  function apply(next: typeof settings) {
    setWeatherSettings(next);
    setSettings(next);
  }

  async function useDevice() {
    setBusy(true);
    setError('');
    try {
      const { lat, lon } = await locateDevice();
      apply({ enabled: true, lat, lon, source: 'device' });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'หาตำแหน่งไม่ได้');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card" style={{ marginTop: 16 }}>
      <div className="section-title" style={{ marginTop: 0, display: 'flex', alignItems: 'center', gap: 6 }}>
        <CloudSun size={18} /> สภาพอากาศบนหน้าหลัก
      </div>
      <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginBottom: 12 }}>
        {settings.enabled
          ? `เปิดอยู่ · ${settings.source === 'bangkok' ? 'กรุงเทพฯ' : `ตำแหน่งโดยประมาณ (${settings.lat}, ${settings.lon})`}`
          : 'ท้องฟ้าบนหน้าหลักจะเปลี่ยนตามอากาศจริง แดด เมฆ ฝน หรือพายุ'}
      </div>

      <button className="upload-btn" style={{ width: '100%', justifyContent: 'center' }} onClick={useDevice} disabled={busy}>
        <MapPin size={16} /> {busy ? 'กำลังหาตำแหน่ง...' : settings.source === 'device' ? 'อัปเดตตำแหน่ง' : 'ใช้ตำแหน่งปัจจุบัน'}
      </button>
      {settings.source !== 'bangkok' && (
        <button
          className="icon-btn"
          style={{ width: '100%', justifyContent: 'center', marginTop: 10, marginRight: 0, padding: '10px 0' }}
          onClick={() => apply({ enabled: true, ...BANGKOK, source: 'bangkok' })}
          disabled={busy}
        >
          ใช้กรุงเทพฯ แทน
        </button>
      )}
      {settings.enabled && (
        <button className="delete-btn" style={{ marginTop: 10 }} onClick={() => apply({ enabled: false })}>ปิดสภาพอากาศ</button>
      )}

      {error && <div className="text-secondary-sm" style={{ marginTop: 8, color: 'var(--red)' }}>{error} ลองใช้กรุงเทพฯ แทนได้</div>}
      <div className="text-secondary-sm" style={{ marginTop: 8 }}>
        ส่งเฉพาะพิกัดแบบปัดเศษ (~10 กม.) ไปที่ Open-Meteo เพื่อดึงอากาศ ไม่เก็บที่อื่น
      </div>
    </div>
  );
}
