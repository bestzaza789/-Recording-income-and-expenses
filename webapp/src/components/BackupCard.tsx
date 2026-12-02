import { useRef, useState } from 'react';
import { Download, FileSpreadsheet, Upload } from 'lucide-react';
import { exportBackupJson, exportTransactionsCsv, parseBackup, restoreBackup, summarize } from '../lib/backup';
import { confirmDialog } from '../lib/confirm';
import { scheduleAutoSync } from '../lib/autoSync';

const btnStyle = { width: '100%', justifyContent: 'center', marginTop: 10, marginRight: 0, padding: '10px 0' } as const;

/** Management card: save everything to a file on the device and restore it later. */
export function BackupCard() {
  const fileInput = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');

  async function run(task: () => Promise<string>) {
    setBusy(true);
    setStatus('');
    try {
      setStatus(await task());
    } catch (e) {
      setStatus(e instanceof Error ? e.message : 'เกิดข้อผิดพลาด');
    } finally {
      setBusy(false);
    }
  }

  const exportJson = () => run(async () => {
    const { counts } = await exportBackupJson();
    return `บันทึกไฟล์แล้ว (${counts.transactions} รายการ, ${counts.accounts} บัญชี)`;
  });

  const exportCsv = () => run(async () => `บันทึก CSV แล้ว (${await exportTransactionsCsv()} รายการ)`);

  const importFile = (file: File) => run(async () => {
    const backup = parseBackup(await file.text());
    const { counts } = summarize(backup);
    const ok = await confirmDialog({
      title: 'กู้คืนข้อมูลจากไฟล์?',
      message: `ข้อมูลทั้งหมดในเครื่องนี้จะถูกแทนที่ด้วยข้อมูลในไฟล์ (${counts.transactions} รายการ, ${counts.accounts} บัญชี, ${counts.categories} หมวดหมู่) ย้อนกลับไม่ได้`,
      confirmLabel: 'กู้คืน',
      tone: 'danger',
    });
    if (!ok) return 'ยกเลิกแล้ว ข้อมูลไม่เปลี่ยน';
    await restoreBackup(backup);
    scheduleAutoSync();
    return 'กู้คืนข้อมูลเรียบร้อย';
  });

  return (
    <div className="card" style={{ marginTop: 16 }}>
      <div className="section-title" style={{ marginTop: 0 }}>สำรองข้อมูลเป็นไฟล์</div>
      <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
        เก็บสำเนาข้อมูลทั้งหมดไว้นอกแอพ ใช้ได้โดยไม่ต้องมีบัญชี Google เผื่อเครื่องล้างข้อมูลหรือเปลี่ยนมือถือ
      </div>

      <button className="upload-btn" style={{ width: '100%', justifyContent: 'center', marginTop: 12 }} onClick={exportJson} disabled={busy}>
        <Download size={16} /> สำรองข้อมูล (JSON)
      </button>
      <button className="icon-btn" style={btnStyle} onClick={exportCsv} disabled={busy}>
        <FileSpreadsheet size={16} style={{ marginRight: 6 }} /> ส่งออกรายการเป็น CSV
      </button>
      <button className="icon-btn" style={btnStyle} onClick={() => fileInput.current?.click()} disabled={busy}>
        <Upload size={16} style={{ marginRight: 6 }} /> กู้คืนจากไฟล์สำรอง
      </button>
      <input
        ref={fileInput}
        type="file"
        accept="application/json,.json"
        style={{ display: 'none' }}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) void importFile(file);
        }}
      />

      {status && <div className="text-secondary-sm" style={{ marginTop: 8 }}>{status}</div>}
    </div>
  );
}
