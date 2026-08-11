import { useMemo, useState } from 'react';
import { Box, Tab, Tabs, Typography } from '@mui/material';
import {
  Dashboard as OverviewIcon,
  People as UsersIcon,
  Storage as StorageIcon,
  DashboardCustomize as CoverIcon,
  QrCode2 as ConnectIcon,
} from '@mui/icons-material';
import { AdminStatsSection } from './AdminStatsSection';
import { AdminUsersSection } from './AdminUsersSection';
import { AdminStorageSection } from './AdminStorageSection';
import { AdminCoverTemplatesSection } from './AdminCoverTemplatesSection';
import { AdminConnectSection } from './AdminConnectSection';

type AdminTab = 'overview' | 'users' | 'storage' | 'covers' | 'connect';

const TABS: { id: AdminTab; label: string; icon: React.ReactElement }[] = [
  { id: 'overview', label: '概览', icon: <OverviewIcon fontSize="small" /> },
  { id: 'users', label: '用户管理', icon: <UsersIcon fontSize="small" /> },
  { id: 'storage', label: '存储与索引', icon: <StorageIcon fontSize="small" /> },
  { id: 'covers', label: '封面模版', icon: <CoverIcon fontSize="small" /> },
  { id: 'connect', label: '连接', icon: <ConnectIcon fontSize="small" /> },
];

export function Admin(): React.JSX.Element {
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');

  const tabIndex = useMemo(
    () => Math.max(0, TABS.findIndex((tab) => tab.id === activeTab)),
    [activeTab]
  );

  return (
    <Box>
      <Typography variant="h4" component="h1" sx={{ mb: 3, fontWeight: 700 }}>
        系统管理
      </Typography>

      <Tabs
        value={tabIndex}
        onChange={(_, index: number) => setActiveTab(TABS[index]?.id ?? 'overview')}
        sx={{ mb: 3, borderBottom: 1, borderColor: 'divider' }}
        variant="scrollable"
        scrollButtons="auto"
      >
        {TABS.map((tab) => (
          <Tab
            key={tab.id}
            icon={tab.icon}
            iconPosition="start"
            label={tab.label}
            sx={{ minHeight: 48, textTransform: 'none', fontWeight: 600 }}
          />
        ))}
      </Tabs>

      {activeTab === 'overview' && <AdminStatsSection />}
      {activeTab === 'users' && <AdminUsersSection />}
      {activeTab === 'storage' && <AdminStorageSection />}
      {activeTab === 'covers' && <AdminCoverTemplatesSection />}
      {activeTab === 'connect' && <AdminConnectSection />}
    </Box>
  );
}
