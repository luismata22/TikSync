import { useEffect, useMemo, useState } from 'react';
import {
  CreditCard,
  Crown,
  Gamepad2,
  Gift,
  Globe2,
  Megaphone,
  MessageSquareWarning,
  Receipt,
  Users,
} from 'lucide-react';
import { AdminGamesPanel } from '../components/AdminGamesPanel';
import { AdminGiftsPanel } from '../components/AdminGiftsPanel';
import { AdminPlatformPanel } from '../components/AdminPlatformPanel';
import { AdminUsersPanel } from '../components/AdminUsersPanel';
import { AppShell, type ShellNavItem } from '../components/AppShell';
import { api } from '../lib/api';
import { AdminAnnouncementsPage } from './AdminAnnouncementsPage';
import { AdminFeedbackPage } from './AdminFeedbackPage';
import { AdminPaymentMethodsPage } from './AdminPaymentMethodsPage';
import { AdminPlansPage } from './AdminPlansPage';
import { AdminSubscriptionsPage } from './AdminSubscriptionsPage';

type AdminTab =
  | 'users'
  | 'games'
  | 'gifts'
  | 'plans'
  | 'payment-methods'
  | 'subscriptions'
  | 'feedback'
  | 'announcements'
  | 'platform';

const VALID_ADMIN_TABS: readonly AdminTab[] = [
  'users',
  'games',
  'gifts',
  'plans',
  'payment-methods',
  'subscriptions',
  'feedback',
  'announcements',
  'platform',
];

function resolveInitialAdminTab(): AdminTab {
  try {
    const params = new URLSearchParams(window.location.search);
    const tab = params.get('tab');
    if (tab && (VALID_ADMIN_TABS as readonly string[]).includes(tab)) {
      return tab as AdminTab;
    }
  } catch {
    // Ignorar si no hay window.location
  }
  return 'users';
}

export function AdminPage() {
  const [activeTab, setActiveTab] = useState<AdminTab>(resolveInitialAdminTab);
  const [openFeedbackCount, setOpenFeedbackCount] = useState<number>(0);

  useEffect(() => {
    let mounted = true;
    void api
      .adminGetOpenFeedbackCount()
      .then((count) => {
        if (mounted) {
          setOpenFeedbackCount(count);
        }
      })
      .catch(() => {
        // Silencioso para no interrumpir la carga del panel
      });
    return () => {
      mounted = false;
    };
  }, []);

  const navItems = useMemo<ShellNavItem[]>(
    () => [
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
        id: 'gifts',
        label: 'Catálogo de Regalos',
        description: 'Iconos Roblox automáticos',
        icon: Gift,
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
        id: 'feedback',
        label: 'Mejoras y Errores',
        description: 'Reportes de juegos',
        icon: MessageSquareWarning,
        badgeCount: openFeedbackCount,
      },
      {
        id: 'announcements',
        label: 'Novedades',
        description: 'Changelog y anuncios',
        icon: Megaphone,
      },
      {
        id: 'platform',
        label: 'Configuración de Plataforma',
        description: 'SMTP, OAuth, pagos y legal',
        icon: Globe2,
      },
    ],
    [openFeedbackCount],
  );

  return (
    <AppShell
      sectionTitle="Panel Administrador"
      navItems={navItems}
      activeNavId={activeTab}
      onSelectNav={(id) => setActiveTab(id as AdminTab)}
    >
      {activeTab === 'users' ? (
        <AdminUsersPanel />
      ) : activeTab === 'games' ? (
        <AdminGamesPanel />
      ) : activeTab === 'gifts' ? (
        <AdminGiftsPanel />
      ) : activeTab === 'plans' ? (
        <AdminPlansPage />
      ) : activeTab === 'payment-methods' ? (
        <AdminPaymentMethodsPage />
      ) : activeTab === 'subscriptions' ? (
        <AdminSubscriptionsPage />
      ) : activeTab === 'feedback' ? (
        <AdminFeedbackPage onOpenCountChange={setOpenFeedbackCount} />
      ) : activeTab === 'announcements' ? (
        <AdminAnnouncementsPage />
      ) : (
        <AdminPlatformPanel />
      )}
    </AppShell>
  );
}
