import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CloudUpload,
  CreditCard,
  Crown,
  Gamepad2,
  Gift,
  Globe2,
  KeyRound,
  LayoutDashboard,
  Mail,
  Megaphone,
  MessageSquareWarning,
  Receipt,
  Settings,
  ShieldCheck,
  Users,
  Webhook,
} from 'lucide-react';
import { AdminDashboardPanel } from '../components/AdminDashboardPanel';
import { AdminGamesPanel } from '../components/AdminGamesPanel';
import { AdminGiftsPanel } from '../components/AdminGiftsPanel';
import {
  AdminPlatformPanel,
  type PlatformConfigSection,
} from '../components/AdminPlatformPanel';
import { AdminRolesPermissionsPanel } from '../components/AdminRolesPermissionsPanel';
import { AdminUsersPanel } from '../components/AdminUsersPanel';
import { AppShell, type ShellNavGroup, type ShellNavItem } from '../components/AppShell';
import { api } from '../lib/api';
import { AdminAnnouncementsPage } from './AdminAnnouncementsPage';
import { AdminFeedbackPage } from './AdminFeedbackPage';
import { AdminPaymentMethodsPage } from './AdminPaymentMethodsPage';
import { AdminPlansPage } from './AdminPlansPage';
import { AdminSubscriptionsPage } from './AdminSubscriptionsPage';

export type AdminTab =
  | 'dashboard'
  | 'users'
  | 'roles-permissions'
  | 'games'
  | 'gifts'
  | 'plans'
  | 'payment-methods'
  | 'subscriptions'
  | 'feedback'
  | 'announcements'
  | 'platform-general'
  | 'platform-auth'
  | 'platform-email'
  | 'platform-roblox'
  | 'platform-payments';

const VALID_ADMIN_TABS: readonly AdminTab[] = [
  'dashboard',
  'users',
  'roles-permissions',
  'games',
  'gifts',
  'plans',
  'payment-methods',
  'subscriptions',
  'feedback',
  'announcements',
  'platform-general',
  'platform-auth',
  'platform-email',
  'platform-roblox',
  'platform-payments',
];

function resolveInitialAdminTab(): AdminTab {
  try {
    const params = new URLSearchParams(window.location.search);
    const tab = params.get('tab');
    if (tab === 'platform') {
      return 'platform-general';
    }
    if (tab && (VALID_ADMIN_TABS as readonly string[]).includes(tab)) {
      return tab as AdminTab;
    }
  } catch {
    // Ignorar si no hay window.location
  }
  return 'dashboard';
}

function getPlatformSection(tab: AdminTab): PlatformConfigSection | null {
  switch (tab) {
    case 'platform-general':
      return 'general';
    case 'platform-auth':
      return 'auth';
    case 'platform-email':
      return 'email';
    case 'platform-roblox':
      return 'roblox';
    case 'platform-payments':
      return 'payments';
    default:
      return null;
  }
}

export function AdminPage() {
  const [activeTab, setActiveTab] = useState<AdminTab>(resolveInitialAdminTab);
  const [openFeedbackCount, setOpenFeedbackCount] = useState<number>(0);
  const [pendingPaymentsCount, setPendingPaymentsCount] = useState<number>(0);

  useEffect(() => {
    let mounted = true;
    void Promise.all([
      api.adminGetOpenFeedbackCount().catch(() => 0),
      api
        .adminGetSubscriptions('PENDING')
        .then((r) => r.pendingCount)
        .catch(() => 0),
    ]).then(([feedbackCount, pendingCount]) => {
      if (mounted) {
        setOpenFeedbackCount(feedbackCount);
        setPendingPaymentsCount(pendingCount);
      }
    });
    return () => {
      mounted = false;
    };
  }, []);

  const handleSyncBadges = useCallback(
    (badges: { openFeedback: number; pendingPayments: number }) => {
      setOpenFeedbackCount(badges.openFeedback);
      setPendingPaymentsCount(badges.pendingPayments);
    },
    [],
  );

  const topNavItems = useMemo<ShellNavItem[]>(
    () => [
      {
        id: 'dashboard',
        label: 'Dashboard',
        description: 'Métricas ejecutivas en vivo',
        icon: LayoutDashboard,
      },
    ],
    [],
  );

  const navGroups = useMemo<ShellNavGroup[]>(
    () => [
      {
        id: 'security-users',
        label: 'Seguridad y Usuarios',
        icon: ShieldCheck,
        items: [
          { id: 'users', label: 'Usuarios', icon: Users },
          { id: 'roles-permissions', label: 'Roles y Permisos', icon: KeyRound },
        ],
      },
      {
        id: 'games-gifts',
        label: 'Juegos y Regalos',
        icon: Gamepad2,
        items: [
          { id: 'games', label: 'Juegos y Acciones', icon: Gamepad2 },
          { id: 'gifts', label: 'Catálogo de Regalos TikTok', icon: Gift },
        ],
      },
      {
        id: 'billing-plans',
        label: 'Facturación y Planes',
        icon: Crown,
        items: [
          { id: 'plans', label: 'Planes de Suscripción', icon: Crown },
          { id: 'payment-methods', label: 'Formas de Pago', icon: CreditCard },
          {
            id: 'subscriptions',
            label: 'Suscripciones y Pagos',
            icon: Receipt,
            badgeCount: pendingPaymentsCount,
          },
        ],
      },
      {
        id: 'community-news',
        label: 'Comunidad y Novedades',
        icon: Megaphone,
        items: [
          {
            id: 'feedback',
            label: 'Mejoras y Errores',
            icon: MessageSquareWarning,
            badgeCount: openFeedbackCount,
          },
          { id: 'announcements', label: 'Novedades / Anuncios', icon: Megaphone },
        ],
      },
      {
        id: 'platform-settings',
        label: 'Configuración de Plataforma',
        icon: Settings,
        items: [
          { id: 'platform-general', label: 'General y Marca', icon: Globe2 },
          { id: 'platform-auth', label: 'Autenticación y Sesiones', icon: KeyRound },
          { id: 'platform-email', label: 'Correo (SMTP y Plantillas)', icon: Mail },
          { id: 'platform-roblox', label: 'Integración Roblox (Open Cloud)', icon: CloudUpload },
          { id: 'platform-payments', label: 'Pasarelas y Webhooks', icon: Webhook },
        ],
      },
    ],
    [openFeedbackCount, pendingPaymentsCount],
  );

  const platformSection = getPlatformSection(activeTab);

  return (
    <AppShell
      sectionTitle="Panel Administrador"
      navItems={topNavItems}
      navGroups={navGroups}
      activeNavId={activeTab}
      onSelectNav={(id) => setActiveTab(id as AdminTab)}
    >
      {activeTab === 'dashboard' ? (
        <AdminDashboardPanel
          onNavigateTab={(id) => setActiveTab(id as AdminTab)}
          onSyncBadges={handleSyncBadges}
        />
      ) : activeTab === 'users' ? (
        <AdminUsersPanel />
      ) : activeTab === 'roles-permissions' ? (
        <AdminRolesPermissionsPanel />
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
      ) : platformSection ? (
        <AdminPlatformPanel
          section={platformSection}
          onChangeSection={(nextSection) => setActiveTab(`platform-${nextSection}` as AdminTab)}
        />
      ) : (
        <AdminDashboardPanel
          onNavigateTab={(id) => setActiveTab(id as AdminTab)}
          onSyncBadges={handleSyncBadges}
        />
      )}
    </AppShell>
  );
}
