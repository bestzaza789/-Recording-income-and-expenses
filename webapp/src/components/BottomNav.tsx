import type { CSSProperties } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { PieChart, List, Folder, BarChart3, Wallet } from 'lucide-react';

const items = [
  { to: '/', label: 'หน้าหลัก', Icon: PieChart },
  { to: '/transactions', label: 'รายการ', Icon: List },
  { to: '/budget', label: 'งบประมาณ', Icon: Wallet },
  { to: '/management', label: 'จัดการ', Icon: Folder, also: '/settings' },
  { to: '/analytics', label: 'สถิติ', Icon: BarChart3 },
];

export function BottomNav() {
  const { pathname } = useLocation();
  const activeIndex = items.findIndex((item) =>
    item.to === '/' ? pathname === '/' : pathname.startsWith(item.to) || (!!item.also && pathname.startsWith(item.also)),
  );

  return (
    <nav className="bottom-nav" style={{ '--active': activeIndex, '--count': items.length } as CSSProperties}>
      {activeIndex >= 0 && <span className="nav-indicator" aria-hidden="true" />}
      {items.map(({ to, label, Icon }, i) => (
        <NavLink key={to} to={to} end={to === '/'} className={`nav-item${i === activeIndex ? ' active' : ''}`}>
          <Icon size={22} />
          <span>{label}</span>
        </NavLink>
      ))}
    </nav>
  );
}
