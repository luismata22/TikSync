import { useState } from 'react';
import { Gamepad2, Users } from 'lucide-react';
import { AdminGamesPanel } from '../components/AdminGamesPanel';
import { AdminUsersPanel } from '../components/AdminUsersPanel';
import { AppShell, type ShellNavItem } from '../components/AppShell';

const ADMIN_NAV: ShellNavItem[] = [
  {
    id: 'users',
    label: 'Usuarios y Roles',
    description: 'Altas, roles y bloqueos',
    icon: Users,
  },
  {
    id: 'games',
    label: 'Juegos y Acciones',
    description: 'Catálogo global y API Keys',
    icon: Gamepad2,
  },
];

export function AdminPage() {
  const [activeTab, setActiveTab] = useState<'users' | 'games'>('users');

  return (
    <AppShell
      sectionTitle="Panel Administrador"
      navItems={ADMIN_NAV}
      activeNavId={activeTab}
      onSelectNav={(id) => setActiveTab(id as 'users' | 'games')}
    >
      {activeTab === 'users' ? <AdminUsersPanel /> : <AdminGamesPanel />}
    </AppShell>
  );
}
