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
  LayoutTemplate,
  Mail,
  Megaphone,
  MessageSquareWarning,
  Radio,
  Receipt,
  Settings,
  ShieldCheck,
  Users,
  Webhook,
} from 'lucide-react';
import { AdminDashboardPanel } from '../components/AdminDashboardPanel';
import { AdminGamesPanel } from '../components/AdminGamesPanel';
import { AdminGiftsPanel } from '../components/AdminGiftsPanel';
import { AdminLandingPanel } from '../components/AdminLandingPanel';
import {
  AdminPlatformPanel,
  type PlatformConfigSection,
} from '../components/AdminPlatformPanel';
import { AdminRolesPermissionsPanel } from '../components/AdminRolesPermissionsPanel';
import { AdminUsersPanel } from '../components/AdminUsersPanel';
import { AppShell, type ShellNavGroup, type ShellNavItem } from '../components/AppShell';
import { useTranslation } from '../i18n';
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
  | 'platform-landing'
  | 'platform-auth'
  | 'platform-email'
  | 'platform-tiktok'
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
  'platform-landing',
  'platform-auth',
  'platform-email',
  'platform-tiktok',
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
    case 'platform-tiktok':
      return 'tiktok';
    case 'platform-roblox':
      return 'roblox';
    case 'platform-payments':
      return 'payments';
    default:
      return null;
  }
}

export function AdminPage() {
  const { t } = useTranslation();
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
        label: t('nav.admin.dashboard'),
        description: t('nav.admin.dashboardDesc'),
        icon: LayoutDashboard,
      },
    ],
    [t],
  );

  const navGroups = useMemo<ShellNavGroup[]>(
    () => [
      {
        id: 'security-users',
        label: t('nav.admin.groupSecurity'),
        icon: ShieldCheck,
        items: [
          { id: 'users', label: t('nav.admin.users'), icon: Users },
          { id: 'roles-permissions', label: t('nav.admin.roles'), icon: KeyRound },
        ],
      },
      {
        id: 'games-gifts',
        label: t('nav.admin.groupGames'),
        icon: Gamepad2,
        items: [
          { id: 'games', label: t('nav.admin.games'), icon: Gamepad2 },
          { id: 'gifts', label: t('nav.admin.gifts'), icon: Gift },
        ],
      },
      {
        id: 'billing-plans',
        label: t('nav.admin.groupBilling'),
        icon: Crown,
        items: [
          { id: 'plans', label: t('nav.admin.plans'), icon: Crown },
          { id: 'payment-methods', label: t('nav.admin.paymentMethods'), icon: CreditCard },
          {
            id: 'subscriptions',
            label: t('nav.admin.subscriptions'),
            icon: Receipt,
            badgeCount: pendingPaymentsCount,
          },
        ],
      },
      {
        id: 'community-news',
        label: t('nav.admin.groupCommunity'),
        icon: Megaphone,
        items: [
          {
            id: 'feedback',
            label: t('nav.admin.feedback'),
            icon: MessageSquareWarning,
            badgeCount: openFeedbackCount,
          },
          { id: 'announcements', label: t('nav.admin.announcements'), icon: Megaphone },
        ],
      },
      {
        id: 'platform-settings',
        label: t('nav.admin.groupPlatform'),
        icon: Settings,
        items: [
          { id: 'platform-general', label: t('nav.admin.platformGeneral'), icon: Globe2 },
          { id: 'platform-landing', label: t('nav.admin.platformLanding'), icon: LayoutTemplate },
          { id: 'platform-auth', label: t('nav.admin.platformAuth'), icon: KeyRound },
          { id: 'platform-email', label: t('nav.admin.platformEmail'), icon: Mail },
          { id: 'platform-tiktok', label: t('nav.admin.platformTiktok'), icon: Radio },
          { id: 'platform-roblox', label: t('nav.admin.platformRoblox'), icon: CloudUpload },
          { id: 'platform-payments', label: t('nav.admin.platformGateways'), icon: Webhook },
        ],
      },
    ],
    [openFeedbackCount, pendingPaymentsCount, t],
  );

  const platformSection = getPlatformSection(activeTab);

  return (
    <AppShell
      sectionTitle={t('nav.adminSection')}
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
      ) : activeTab === 'platform-landing' ? (
        <AdminLandingPanel />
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
