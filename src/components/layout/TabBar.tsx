import { Home, Library, Radio, Search } from 'lucide-react';
import type { TabId } from '../../types/music';

interface TabBarProps {
  activeTab: TabId;
  onSelect: (tab: TabId) => void;
}

const TABS: Array<{ id: TabId; label: string; icon: typeof Home }> = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'stream', label: 'Stream', icon: Radio },
  { id: 'library', label: 'Library', icon: Library },
  { id: 'search', label: 'Search', icon: Search },
];

export function TabBar({ activeTab, onSelect }: TabBarProps) {
  return (
    <nav
      aria-label="Main navigation"
      className="fixed bottom-0 inset-x-0 z-30 am-glass border-t border-x-0 border-b-0"
      style={{ paddingBottom: 'var(--safe-bottom)' }}
    >
      <div className="max-w-lg mx-auto h-[54px] grid grid-cols-4 items-center px-2">
        {TABS.map(({ id, label, icon: Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelect(id)}
              aria-current={active ? 'page' : undefined}
              className={`flex flex-col items-center justify-center gap-0.5 h-full transition-colors cursor-pointer ${
                active ? 'text-[#fa243c]' : 'text-[var(--text-secondary)]'
              }`}
            >
              <Icon size={22} strokeWidth={active ? 2.3 : 1.8} />
              <span className={`text-[10px] tracking-tight ${active ? 'font-semibold' : 'font-medium'}`}>
                {label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
