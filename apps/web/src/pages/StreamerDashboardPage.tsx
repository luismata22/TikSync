import { useEffect, useState } from 'react';
import { Loader2, Radio, Sliders, UserCog } from 'lucide-react';
import { AppShell, type ShellNavItem } from '../components/AppShell';
import { LiveDashboard } from '../components/LiveDashboard';
import { MappingsView } from '../components/MappingsView';
import { ProfileView } from '../components/ProfileView';
import { useTikSyncStore } from '../store/useTikSyncStore';

const STREAMER_NAV: ShellNavItem[] = [
  {
    id: 'live',
    label: 'Control en Vivo',
    description: 'TikTok Live, cola y pruebas',
    icon: Radio,
  },
  {
    id: 'mappings',
    label: 'Regalos y Reglas',
    description: 'Catálogo visual y bandos',
    icon: Sliders,
  },
  {
    id: 'profile',
    label: 'Mi Perfil',
    description: 'Vincular TikTok ↔ Roblox',
    icon: UserCog,
  },
];

export function StreamerDashboardPage() {
  const [activeTab, setActiveTab] = useState<'live' | 'mappings' | 'profile'>('live');
  const isLoadingStreamerData = useTikSyncStore((s) => s.isLoadingStreamerData);
  const initializeStreamerData = useTikSyncStore((s) => s.initializeStreamerData);
  const initSocketListeners = useTikSyncStore((s) => s.initSocketListeners);

  useEffect(() => {
    void initializeStreamerData();
    const cleanup = initSocketListeners();
    return cleanup;
  }, [initializeStreamerData, initSocketListeners]);

  return (
    <AppShell
      sectionTitle="Panel de Streamer"
      navItems={STREAMER_NAV}
      activeNavId={activeTab}
      onSelectNav={(id) => setActiveTab(id as 'live' | 'mappings' | 'profile')}
      showLiveStatus
    >
      {isLoadingStreamerData ? (
        <div className="flex h-96 flex-col items-center justify-center gap-3 text-zinc-400">
          <Loader2 className="h-8 w-8 animate-spin text-fuchsia-400" />
          <p className="text-sm">Cargando tus juegos, regalos y sesión en vivo...</p>
        </div>
      ) : activeTab === 'live' ? (
        <LiveDashboard onOpenProfile={() => setActiveTab('profile')} />
      ) : activeTab === 'mappings' ? (
        <MappingsView />
      ) : (
        <ProfileView />
      )}
    </AppShell>
  );
}
