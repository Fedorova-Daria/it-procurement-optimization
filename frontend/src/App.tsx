import { useCallback, useEffect, useState } from 'react';

import Burger from '@/components/Burger';
import Header from '@/components/Header';
import Sidebar from '@/components/Sidebar';
import AnalyticsSection from '@/sections/AnalyticsSection';
import DocCheckSection from '@/sections/DocCheckSection';
import FilesSection from '@/sections/FilesSection';
import TablesSection from '@/sections/TablesSection';
import AccountsSection from '@/sections/AccountsSection';

import '@/styles/app.css';
import '@/styles/table.css';

export type SectionKey = 'files' | 'tables' | 'analytics' | 'doccheck' | 'accounts';

const SECTION_LABELS: Record<SectionKey, string> = {
  files: 'Загрузка файлов',
  tables: 'Таблицы',
  analytics: 'Аналитика',
  doccheck: 'Проверка документов',
  accounts: 'Управление аккаунтами',
};

export default function App() {
  const [section, setSection] = useState<SectionKey>('files');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [focusImport, setFocusImport] = useState<string | null>(null);
  const [role, setRole] = useState('Сотрудник');

  useEffect(() => {
    fetch('/api/auth/me/', { credentials: 'same-origin' })
      .then(async (response) => response.ok ? response.json() : null)
      .then((data) => {
        if (!data) return;
        const roles: string[] = data.roles || [];
        setRole(roles.includes('Администратор') ? 'Администратор' : roles.includes('Координатор') ? 'Координатор' : 'Сотрудник');
      })
      .catch(() => undefined);
  }, []);

  const handleSelectSection = useCallback((next: SectionKey) => {
    setSection(next);
    setSidebarOpen(false);
  }, []);

  const handleOpenInTables = useCallback((importId: string) => {
    setFocusImport(importId);
    setSection('tables');
  }, []);

  const handleDataChanged = useCallback(() => {
    setRefreshKey((key) => key + 1);
  }, []);

  return (
    <div className='app'>
      <Header sectionLabel={SECTION_LABELS[section]} onLogin={(nextRole) => setRole(nextRole)} />

      <Burger
        open={sidebarOpen}
        onToggle={() => setSidebarOpen((open) => !open)}
        onOpen={() => setSidebarOpen(true)}
      />

      <Sidebar
        open={sidebarOpen}
        section={section}
        onSelect={handleSelectSection}
        onClose={() => setSidebarOpen(false)}
        accountRole={role}
      />

      <main className='main'>
        {section === 'files' && (
          <FilesSection
            refreshKey={refreshKey}
            onDataChanged={handleDataChanged}
            onOpenInTables={handleOpenInTables}
          />
        )}
        {section === 'tables' && (
          <TablesSection
            refreshKey={refreshKey}
            focusImport={focusImport}
            onFocusHandled={() => setFocusImport(null)}
          />
        )}
        {section === 'analytics' && <AnalyticsSection />}
        {section === 'doccheck' && <DocCheckSection />}
        {section === 'accounts' && <AccountsSection role={role} />}
      </main>
    </div>
  );
}
