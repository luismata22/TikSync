import { useState } from 'react';
import { Gamepad2, Globe2, Users } from 'lucide-react';
import { AdminGamesPanel } from '../components/AdminGamesPanel';
import { AdminPlatformPanel } from '../components/AdminPlatformPanel';
import { AdminUsersPanel } from '../components/AdminUsersPanel';
import { AppShell, type ShellNavItem } from '../components/AppShell';

const ADMIN_NAV: ShellNavItem[] = [
  {
    id: 'users',
    label: 'Usuarios y Permisos',
    description: 'Altas, roles y menús',
    icon: Users,
  },
  {
    id: 'games',
    label: 'Juegos y Acciones',
    description: 'Catálogo global y API Keys',
    icon: Gamepad2,
  },
  {
    id: 'platform',
    label: 'Configuración de Plataforma',
    description: 'Términos legales y redes',
    icon: Globe2,
  },
];

export function AdminPage() {
  const [activeTab, setActiveTab] = useState<'users' | 'games' | 'platform'>('users');

  return (
    <AppShell
      sectionTitle="Panel Administrador"
      navItems={ADMIN_NAV}
      activeNavId={activeTab}
      onSelectNav={(id) => setActiveTab(id as 'users' | 'games' | 'platform')}
    >
      {activeTab === 'users' ? (
        <AdminUsersPanel />
      ) : activeTab === 'games' ? (
        <AdminGamesPanel />
      ) : (
        <AdminPlatformPanel />
      )}
    </AppShell>
  );
}
