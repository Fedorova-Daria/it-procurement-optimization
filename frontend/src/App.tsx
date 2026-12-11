import { useCallback, useEffect, useState } from 'react';

import Burger from '@/components/Burger';
import Header from '@/components/Header';
import LoginScreen from '@/components/LoginScreen';
import Sidebar from '@/components/Sidebar';
import { AuthProvider, useAuth } from '@/context/AuthContext';
import AccountsSection from '@/sections/AccountsSection';
import AnalyticsSection from '@/sections/AnalyticsSection';
import DocCheckSection from '@/sections/DocCheckSection';
import FilesSection from '@/sections/FilesSection';
import TablesSection from '@/sections/TablesSection';

import '@/styles/app.css';
import '@/styles/table.css';

export type SectionKey =
  | 'files'
  | 'tables'
  | 'analytics'
  | 'doccheck'
  | 'accounts';

const SECTION_LABELS: Record<SectionKey, string> = {
  files: 'Загрузка файлов',
  tables: 'Таблицы',
  analytics: 'Аналитика',
  doccheck: 'Проверка документов',
  accounts: 'Управление аккаунтами',
};

function AppShell() {
  const { isAuthenticated, isLoading, role } = useAuth();
  const effectiveRole = role ?? 'Сотрудник';

  const [section, setSection] = useState<SectionKey>('files');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [focusImport, setFocusImport] = useState<string | null>(null);

  useEffect(() => {
    if (section === 'accounts' && effectiveRole === 'Сотрудник') {
      setSection('files');
    }
  }, [section, effectiveRole]);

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

  if (isLoading) {
    return (
      <div className='auth-page'>
        <div className='auth-card'>
          <p style={{ color: 'var(--ink-muted)', fontSize: 13 }}>
            Проверяем сессию…
          </p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <LoginScreen />;
  }

  return (
    <div className='app'>
      <Header sectionLabel={SECTION_LABELS[section]} />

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
        accountRole={effectiveRole}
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
        {section === 'accounts' && <AccountsSection role={effectiveRole} />}
      </main>
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <AppShell />
    </AuthProvider>
  );
}
