import { useEffect, useMemo, useState } from 'react';
import type { MenuKey } from '@tiksync/shared';
import {
  Crown,
  Gamepad2,
  Loader2,
  Lock,
  Radio,
  Sliders,
  UserCog,
} from 'lucide-react';
import { AppShell, type ShellNavItem } from '../components/AppShell';
import { GamesCatalogView } from '../components/GamesCatalogView';
import { LiveDashboard } from '../components/LiveDashboard';
import { MappingsView } from '../components/MappingsView';
import { ProfileView } from '../components/ProfileView';
import { SubscriptionsView } from '../components/SubscriptionsView';
import { useTranslation } from '../i18n';
import { useTikSyncStore } from '../store/useTikSyncStore';

export function StreamerDashboardPage() {
  const { t, tr } = useTranslation();
  const user = useTikSyncStore((s) => s.user);
  const isLoadingStreamerData = useTikSyncStore((s) => s.isLoadingStreamerData);
  const initializeStreamerData = useTikSyncStore((s) => s.initializeStreamerData);
  const initSocketListeners = useTikSyncStore((s) => s.initSocketListeners);

  const allStreamerNav = useMemo<Array<ShellNavItem & { id: MenuKey }>>(
    () => [
      {
        id: 'dashboard',
        label: t('nav.streamer.dashboard'),
        description: t('nav.streamer.dashboardDesc'),
        icon: Radio,
      },
      {
        id: 'games',
        label: t('nav.streamer.games'),
        description: t('nav.streamer.gamesDesc'),
        icon: Gamepad2,
      },
      {
        id: 'configurator',
        label: t('nav.streamer.configurator'),
        description: t('nav.streamer.configuratorDesc'),
        icon: Sliders,
      },
      {
        id: 'profile',
        label: t('nav.streamer.profile'),
        description: t('nav.streamer.profileDesc'),
        icon: UserCog,
      },
      {
        id: 'subscriptions',
        label: t('nav.streamer.subscriptions'),
        description: t('nav.streamer.subscriptionsDesc'),
        icon: Crown,
      },
    ],
    [t],
  );

  // Filtrar dinámicamente el menú lateral según `user.allowedMenus` asignado por el Admin
  const allowedNavItems = useMemo(() => {
    const allowedSet = new Set<MenuKey>(user?.allowedMenus ?? []);
    return allStreamerNav.filter((item) => allowedSet.has(item.id));
  }, [user?.allowedMenus, allStreamerNav]);

  const [activeTab, setActiveTab] = useState<MenuKey>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const tabParam = params.get('tab');
      const paymentParam = params.get('payment');
      if (tabParam === 'subscriptions' || paymentParam) {
        return 'subscriptions';
      }
      if (
        tabParam === 'dashboard' ||
        tabParam === 'games' ||
        tabParam === 'configurator' ||
        tabParam === 'profile'
      ) {
        return tabParam;
      }
    } catch {
      // Ignorar si no hay window.location
    }
    return 'dashboard';
  });

  // Si la pestaña activa ya no está permitida para este usuario, cambiar automáticamente a la primera permitida
  useEffect(() => {
    if (allowedNavItems.length > 0 && !allowedNavItems.some((item) => item.id === activeTab)) {
      setActiveTab(allowedNavItems[0]!.id);
    }
  }, [allowedNavItems, activeTab]);

  useEffect(() => {
    void initializeStreamerData();
    const cleanup = initSocketListeners();
    return cleanup;
  }, [initializeStreamerData, initSocketListeners]);

  const canAccess = (key: MenuKey): boolean => allowedNavItems.some((item) => item.id === key);

  return (
    <AppShell
      sectionTitle={t('nav.streamerSection')}
      navItems={allowedNavItems}
      activeNavId={activeTab}
      onSelectNav={(id) => setActiveTab(id as MenuKey)}
      showLiveStatus={canAccess('dashboard')}
    >
      {isLoadingStreamerData ? (
        <div className="flex h-96 flex-col items-center justify-center gap-3 text-zinc-400">
          <Loader2 className="h-8 w-8 animate-spin text-fuchsia-400" />
          <p className="text-sm">
            {tr(
              'Cargando tus juegos, regalos y sesión en vivo...',
              'Loading your games, gifts, and live session...',
            )}
          </p>
        </div>
      ) : allowedNavItems.length === 0 ? (
        <div className="flex h-80 flex-col items-center justify-center rounded-2xl border border-dashed border-zinc-800 bg-zinc-900/40 p-8 text-center">
          <Lock className="h-10 w-10 text-zinc-600" />
          <h3 className="mt-3 text-base font-bold text-white">{t('streamer.noMenusTitle')}</h3>
          <p className="mt-1 max-w-md text-xs text-zinc-400">
            {t('streamer.noMenusDesc')}
          </p>
        </div>
      ) : activeTab === 'dashboard' && canAccess('dashboard') ? (
        <LiveDashboard
          onOpenProfile={() => {
            if (canAccess('profile')) setActiveTab('profile');
          }}
        />
      ) : activeTab === 'games' && canAccess('games') ? (
        <GamesCatalogView
          onOpenLive={canAccess('dashboard') ? () => setActiveTab('dashboard') : undefined}
          onOpenConfigurator={
            canAccess('configurator') ? () => setActiveTab('configurator') : undefined
          }
          onSubscribe={
            canAccess('subscriptions') ? () => setActiveTab('subscriptions') : undefined
          }
        />
      ) : activeTab === 'configurator' && canAccess('configurator') ? (
        <MappingsView />
      ) : activeTab === 'profile' && canAccess('profile') ? (
        <ProfileView />
      ) : activeTab === 'subscriptions' && canAccess('subscriptions') ? (
        <SubscriptionsView />
      ) : null}
    </AppShell>
  );
}
