import { useState, type ComponentType, type CSSProperties, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  BookOpen, ChevronLeft, ChevronRight, CloudSun, FileSpreadsheet, HardDriveDownload, Lock, Palette, Receipt, Sparkles, Wallet,
} from 'lucide-react';
import { Modal } from '../components/Modal';
import { ThemePicker } from '../components/ThemePicker';
import { DailyLimitSetting } from '../components/DailyLimitSetting';
import { WeatherSetting } from '../components/WeatherSetting';
import { PinLockSetting } from '../components/PinLockSetting';
import { GoogleSyncCard } from '../components/GoogleSyncCard';
import { SlipInboxSetup } from '../components/SlipInboxSetup';
import { BackupCard } from '../components/BackupCard';
import { AiQuickAddSetting } from '../components/AiQuickAddSetting';
import { THEMES, getTheme } from '../lib/theme';
import { getDailyLimit } from '../lib/dailyAllowance';
import { formatCurrency } from '../lib/format';
import { getWeatherSettings } from '../lib/weather';
import { isLockEnabled } from '../lib/appLock';
import { isBiometricEnrolled } from '../lib/biometric';
import { isAutoSyncEnabled } from '../lib/autoSync';
import { isGoogleSyncConfigured } from '../lib/googleAuth';
import { getSpreadsheetUrl } from '../lib/sheets/api';
import { isSlipInboxEnabled } from '../lib/sheets/inbox';
import { isAiQuickAddConfigured } from '../lib/aiQuickAdd';

interface Section {
  id: string;
  title: string;
  Icon: ComponentType<{ size?: number }>;
  /** Icon tile colour. */
  tint: string;
  /** Short state shown on the right of the row, read fresh on every render. */
  summary: () => string;
  render: () => ReactNode;
}

interface Group {
  title: string;
  sections: Section[];
}

const GROUPS: Group[] = [
  {
    title: 'ทั่วไป',
    sections: [
      {
        id: 'theme', title: 'ธีมสี', Icon: Palette, tint: '#ec6fa0',
        summary: () => THEMES.find((t) => t.id === getTheme())?.label ?? '',
        render: () => <ThemePicker />,
      },
      {
        id: 'daily-limit', title: 'งบใช้ต่อวัน', Icon: Wallet, tint: '#f59e0b',
        summary: () => {
          const limit = getDailyLimit();
          return limit ? `${formatCurrency(limit)}/วัน` : 'ยังไม่ตั้ง';
        },
        render: () => <DailyLimitSetting />,
      },
      {
        id: 'weather', title: 'สภาพอากาศ', Icon: CloudSun, tint: '#38bdf8',
        summary: () => {
          const w = getWeatherSettings();
          return !w.enabled ? 'ปิด' : w.source === 'bangkok' ? 'กรุงเทพฯ' : 'ตำแหน่งปัจจุบัน';
        },
        render: () => <WeatherSetting />,
      },
      {
        id: 'ai-quickadd', title: 'พิมพ์บอก AI', Icon: Sparkles, tint: '#a855f7',
        summary: () => (isAiQuickAddConfigured() ? 'เปิดอยู่' : 'ยังไม่ตั้ง'),
        render: () => <AiQuickAddSetting />,
      },
    ],
  },
  {
    title: 'ความปลอดภัย',
    sections: [
      {
        id: 'lock', title: 'ล็อกแอพ', Icon: Lock, tint: '#6366f1',
        summary: () => (!isLockEnabled() ? 'ปิด' : isBiometricEnrolled() ? 'PIN + Face ID' : 'PIN'),
        render: () => <PinLockSetting />,
      },
    ],
  },
  {
    title: 'ข้อมูล',
    sections: [
      {
        id: 'sheets', title: 'Google Sheets', Icon: FileSpreadsheet, tint: '#22a06b',
        summary: () => (!isGoogleSyncConfigured() ? 'ไม่พร้อมใช้' : isAutoSyncEnabled() ? 'ซิงก์อยู่' : 'ยังไม่เชื่อม'),
        render: () => <GoogleSyncCard />,
      },
      {
        id: 'slip-inbox', title: 'สลิปอัตโนมัติ (iPhone)', Icon: Receipt, tint: '#0ea5e9',
        summary: () => (!getSpreadsheetUrl() ? 'ต้องเชื่อมชีตก่อน' : isSlipInboxEnabled() ? 'เปิด' : 'ปิด'),
        render: () => <SlipInboxSection />,
      },
      {
        id: 'backup', title: 'สำรองเป็นไฟล์', Icon: HardDriveDownload, tint: '#64748b',
        summary: () => 'JSON · CSV',
        render: () => <BackupCard />,
      },
    ],
  },
];

const SECTIONS = GROUPS.flatMap((g) => g.sections);

function SlipInboxSection() {
  const sheetUrl = getSpreadsheetUrl();
  if (!sheetUrl) {
    return (
      <div className="settings-empty">
        เชื่อม Google Sheets และซิงก์อย่างน้อยหนึ่งครั้งก่อน แล้วค่อยกลับมาเปิดสลิปอัตโนมัติ
        <Link to="/settings/sheets" replace className="upload-btn" style={{ justifyContent: 'center', marginTop: 12 }}>
          ไปที่ Google Sheets
        </Link>
      </div>
    );
  }
  return <SlipInboxSetup sheetUrl={sheetUrl} embedded />;
}

function Row({ section, onOpen }: { section: Section; onOpen: () => void }) {
  const { Icon } = section;
  return (
    <button type="button" className="settings-row" onClick={onOpen}>
      <span className="settings-icon" style={{ '--tint': section.tint } as CSSProperties}><Icon size={18} /></span>
      <span className="settings-row-title">{section.title}</span>
      <span className="settings-row-value">{section.summary()}</span>
      <ChevronRight size={18} className="settings-chevron" />
    </button>
  );
}

/** Set-once preferences, grouped like the iOS Settings app; each row opens its card in a sheet. */
export function Settings() {
  const navigate = useNavigate();
  const { section: openId } = useParams<{ section?: string }>();
  const open = SECTIONS.find((s) => s.id === openId);
  // Re-read the row summaries after a sheet closes (settings live in localStorage).
  const [, setVersion] = useState(0);

  function close() {
    navigate('/settings', { replace: true });
    setVersion((v) => v + 1);
  }

  return (
    <div className="page settings-page">
      <button className="icon-btn" style={{ marginBottom: 12 }} onClick={() => navigate('/management')}>
        <ChevronLeft size={16} /> จัดการ
      </button>
      <h1 className="page-title">ตั้งค่า</h1>

      {GROUPS.map((group) => (
        <section key={group.title} className="settings-group">
          <div className="settings-group-title">{group.title}</div>
          <div className="card settings-list">
            {group.sections.map((s) => (
              <Row key={s.id} section={s} onOpen={() => navigate(`/settings/${s.id}`)} />
            ))}
          </div>
        </section>
      ))}

      <section className="settings-group">
        <div className="settings-group-title">ช่วยเหลือ</div>
        <div className="card settings-list">
          <Link to="/guide" className="settings-row">
            <span className="settings-icon" style={{ '--tint': '#f97316' } as CSSProperties}><BookOpen size={18} /></span>
            <span className="settings-row-title">คู่มือการใช้งาน</span>
            <span className="settings-row-value">ให้แอปพากดทีละขั้น</span>
            <ChevronRight size={18} className="settings-chevron" />
          </Link>
        </div>
      </section>

      <div className="settings-version">{__APP_VERSION__}</div>

      {open && (
        <Modal key={open.id} title={open.title} onCancel={close}>
          <div className="settings-sheet">{open.render()}</div>
        </Modal>
      )}
    </div>
  );
}
