import { useState } from 'react';
import { CreditCard, Crown, Gamepad2, Globe2, Receipt, Users } from 'lucide-react';
import { AdminGamesPanel } from '../components/AdminGamesPanel';
import { AdminPlatformPanel } from '../components/AdminPlatformPanel';
import { AdminUsersPanel } from '../components/AdminUsersPanel';
import { AppShell, type ShellNavItem } from '../components/AppShell';
import { AdminPaymentMethodsPage } from './AdminPaymentMethodsPage';
import { AdminPlansPage } from './AdminPlansPage';
import { AdminSubscriptionsPage } from './AdminSubscriptionsPage';

type AdminTab = 'users' | 'games' | 'plans' | 'payment-methods' | 'subscriptions' | 'platform';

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
    description: 'Catálogo global, Beta y Keys',
    icon: Gamepad2,
  },
  {
    id: 'plans',
    label: 'Planes de Suscripción',
    description: 'Precios, promos y juegos',
    icon: Crown,
  },
  {
    id: 'payment-methods',
    label: 'Formas de Pago',
    description: 'Binance, PayPal y manuales',
    icon: CreditCard,
  },
  {
    id: 'subscriptions',
    label: 'Suscripciones y Pagos',
    description: 'Aprobar comprobantes',
    icon: Receipt,
  },
  {
    id: 'platform',
    label: 'Configuración de Plataforma',
    description: 'SMTP, OAuth, pagos y legal',
    icon: Globe2,
  },
];

export function AdminPage() {
  const [activeTab, setActiveTab] = useState<AdminTab>('users');

  return (
    <AppShell
      sectionTitle="Panel Administrador"
      navItems={ADMIN_NAV}
      activeNavId={activeTab}
      onSelectNav={(id) => setActiveTab(id as AdminTab)}
    >
      {activeTab === 'users' ? (
        <AdminUsersPanel />
      ) : activeTab === 'games' ? (
        <AdminGamesPanel />
      ) : activeTab === 'plans' ? (
        <AdminPlansPage />
      ) : activeTab === 'payment-methods' ? (
        <AdminPaymentMethodsPage />
      ) : activeTab === 'subscriptions' ? (
        <AdminSubscriptionsPage />
      ) : (
        <AdminPlatformPanel />
      )}
    </AppShell>
  );
}
