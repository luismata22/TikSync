import { useEffect, useMemo, useState } from 'react';
import { MENU_PERMISSION_DEFINITIONS, type MenuKey, type UserRole } from '@tiksync/shared';
import {
  Check,
  KeyRound,
  Loader2,
  RefreshCw,
  Search,
  Shield,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { useTranslation } from '../i18n';
import { api, type AdminUserRow } from '../lib/api';
import { useTikSyncStore } from '../store/useTikSyncStore';
import { UserMenuPermissionsModal } from './UserMenuPermissionsModal';

/**
 * Vista dedicada "Roles y Permisos" bajo Seguridad y Usuarios:
 * Permite auditar y editar rápidamente el rol (`ADMIN` / `STREAMER`) y la matriz de
 * permisos granulares de menú (`allowedMenus`) de cada cuenta.
 */
export function AdminRolesPermissionsPanel() {
  const { t, tr } = useTranslation();
  const currentUser = useTikSyncStore((s) => s.user);
  const pushToast = useTikSyncStore((s) => s.pushToast);

  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'ALL' | UserRole>('ALL');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [permissionsUser, setPermissionsUser] = useState<AdminUserRow | null>(null);

  const loadUsers = async (): Promise<void> => {
    setIsLoading(true);
    try {
      const list = await api.adminGetUsers();
      setUsers(list);
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : tr('No se pudieron cargar los usuarios y permisos.', 'Could not load users and permissions.');
      pushToast('error', msg);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void loadUsers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter !== 'ALL' && u.role !== roleFilter) return false;
      if (!q) return true;
      return (
        u.username.toLowerCase().includes(q) ||
        u.name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q)
      );
    });
  }, [users, search, roleFilter]);

  const handleToggleRole = async (u: AdminUserRow): Promise<void> => {
    if (u.id === currentUser?.id) {
      pushToast(
        'warning',
        tr('No puedes cambiar tu propio rol de Administrador.', 'You cannot change your own Administrator role.'),
      );
      return;
    }
    const nextRole: UserRole = u.role === 'ADMIN' ? 'STREAMER' : 'ADMIN';
    setBusyId(u.id);
    try {
      await api.adminUpdateUser(u.id, { role: nextRole });
      pushToast(
        'success',
        tr(`Rol de @${u.username} actualizado a ${nextRole}.`, `Role for @${u.username} updated to ${nextRole}.`),
      );
      await loadUsers();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : tr('No se pudo cambiar el rol.', 'Could not update role.');
      pushToast('error', msg);
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleSingleMenu = async (u: AdminUserRow, menuKey: MenuKey): Promise<void> => {
    const currentSet = new Set<MenuKey>(u.allowedMenus);
    if (currentSet.has(menuKey)) {
      currentSet.delete(menuKey);
    } else {
      currentSet.add(menuKey);
    }
    const nextMenus = Array.from(currentSet);
    setBusyId(u.id);
    try {
      await api.adminUpdateUser(u.id, { allowedMenus: nextMenus });
      setUsers((prev) =>
        prev.map((row) => (row.id === u.id ? { ...row, allowedMenus: nextMenus } : row)),
      );
      pushToast(
        'success',
        tr(
          `Permisos de menú actualizados para @${u.username}.`,
          `Menu permissions updated for @${u.username}.`,
        ),
      );
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : tr('No se pudieron actualizar los permisos.', 'Could not update permissions.');
      pushToast('error', msg);
    } finally {
      setBusyId(null);
    }
  };

  const menuLabel = (key: MenuKey, fallback: string): string => {
    switch (key) {
      case 'dashboard':
        return t('nav.streamer.dashboard');
      case 'games':
        return t('nav.streamer.games');
      case 'configurator':
        return t('nav.streamer.configurator');
      case 'profile':
        return t('nav.streamer.profile');
      case 'subscriptions':
        return t('nav.streamer.subscriptions');
      default:
        return fallback;
    }
  };

  const adminCount = users.filter((u) => u.role === 'ADMIN').length;
  const streamerCount = users.filter((u) => u.role === 'STREAMER').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-white">{t('admin.roles.title')}</h2>
          <p className="mt-0.5 text-sm text-zinc-400">
            {t('admin.roles.subtitle')}
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadUsers()}
          className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900 px-3.5 py-2 text-xs font-semibold text-zinc-200 transition hover:bg-zinc-800"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          {t('common.refresh')}
        </button>
      </div>

      {/* Resumen de Roles */}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="h-5 w-5 text-amber-300" />
            <div>
              <p className="text-xs font-bold text-amber-200 uppercase">
                {tr('Administradores (ADMIN)', 'Administrators (ADMIN)')}
              </p>
              <p className="text-xs text-zinc-400">
                {tr(
                  'Acceso total a configuración, usuarios, juegos, pagos y catálogo.',
                  'Full access to settings, users, games, payments, and catalog.',
                )}
              </p>
            </div>
            <span className="ml-auto text-2xl font-extrabold text-white">{adminCount}</span>
          </div>
        </div>

        <div className="rounded-2xl border border-fuchsia-500/30 bg-fuchsia-500/10 p-4">
          <div className="flex items-center gap-2.5">
            <Users className="h-5 w-5 text-fuchsia-300" />
            <div>
              <p className="text-xs font-bold text-fuchsia-200 uppercase">Streamers (STREAMER)</p>
              <p className="text-xs text-zinc-400">
                {tr(
                  'Acceso controlado por suscripción y permisos granulares de menú.',
                  'Access governed by active subscription and granular menu permissions.',
                )}
              </p>
            </div>
            <span className="ml-auto text-2xl font-extrabold text-white">{streamerCount}</span>
          </div>
        </div>
      </div>

      {/* Filtros */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 max-w-sm">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-zinc-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={tr('Buscar usuario, alias o correo...', 'Search user, handle, or email...')}
            className="w-full rounded-xl border border-zinc-800 bg-zinc-900 py-2 pr-3 pl-9 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-fuchsia-500 focus:outline-none"
          />
        </div>

        <div className="inline-flex rounded-xl border border-zinc-800 bg-zinc-900 p-1 text-xs">
          {(['ALL', 'ADMIN', 'STREAMER'] as const).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setRoleFilter(r)}
              className={`rounded-lg px-3 py-1.5 font-semibold transition ${
                roleFilter === r
                  ? 'bg-fuchsia-500/20 text-fuchsia-200'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              {r === 'ALL' ? t('common.all') : r}
            </button>
          ))}
        </div>
      </div>

      {/* Matriz de Roles y Permisos de Menú */}
      {isLoading ? (
        <div className="flex h-48 items-center justify-center">
          <Loader2 className="h-6 w-6 animate-spin text-fuchsia-400" />
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-zinc-800 bg-zinc-900/60">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-zinc-800 bg-zinc-950/70 text-[11px] text-zinc-400 uppercase">
                <th className="px-4 py-3 font-semibold">{tr('Usuario', 'User')}</th>
                <th className="px-4 py-3 font-semibold">{tr('Rol', 'Role')}</th>
                {MENU_PERMISSION_DEFINITIONS.map((def) => (
                  <th key={def.key} className="px-2.5 py-3 text-center font-semibold">
                    {menuLabel(def.key, def.label)}
                  </th>
                ))}
                <th className="px-4 py-3 text-right font-semibold">{t('common.actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/70">
              {filtered.map((u) => {
                const isSelf = u.id === currentUser?.id;
                const isBusy = busyId === u.id;
                return (
                  <tr key={u.id} className="hover:bg-zinc-950/50">
                    <td className="px-4 py-3">
                      <p className="font-semibold text-white">{u.name}</p>
                      <p className="font-mono text-[11px] text-cyan-300">@{u.username}</p>
                    </td>

                    <td className="px-4 py-3">
                      <button
                        type="button"
                        disabled={isSelf || isBusy}
                        onClick={() => void handleToggleRole(u)}
                        title={
                          isSelf
                            ? tr('Tu cuenta actual', 'Your current account')
                            : tr(
                                `Cambiar rol a ${u.role === 'ADMIN' ? 'STREAMER' : 'ADMIN'}`,
                                `Switch role to ${u.role === 'ADMIN' ? 'STREAMER' : 'ADMIN'}`,
                              )
                        }
                        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[10px] font-bold uppercase transition disabled:opacity-60 ${
                          u.role === 'ADMIN'
                            ? 'border-amber-500/40 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25'
                            : 'border-fuchsia-500/40 bg-fuchsia-500/15 text-fuchsia-300 hover:bg-fuchsia-500/25'
                        }`}
                      >
                        <Shield className="h-3 w-3" />
                        {u.role}
                      </button>
                    </td>

                    {MENU_PERMISSION_DEFINITIONS.map((def) => {
                      const hasMenu = u.allowedMenus.includes(def.key);
                      const label = menuLabel(def.key, def.label);
                      return (
                        <td key={def.key} className="px-2.5 py-3 text-center">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleToggleSingleMenu(u, def.key)}
                            title={
                              hasMenu
                                ? tr(`Quitar acceso a ${label}`, `Remove access to ${label}`)
                                : tr(`Habilitar acceso a ${label}`, `Grant access to ${label}`)
                            }
                            className={`inline-flex h-6 w-6 items-center justify-center rounded-lg border transition disabled:opacity-50 ${
                              hasMenu
                                ? 'border-emerald-500/50 bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30'
                                : 'border-zinc-800 bg-zinc-950 text-zinc-600 hover:border-zinc-700 hover:text-zinc-300'
                            }`}
                          >
                            {hasMenu && <Check className="h-3.5 w-3.5" />}
                          </button>
                        </td>
                      );
                    })}

                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => setPermissionsUser(u)}
                        className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-[11px] font-semibold text-zinc-200 transition hover:border-cyan-400/50 hover:text-white"
                      >
                        <KeyRound className="h-3 w-3 text-cyan-300" />
                        {t('common.details')}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {permissionsUser && (
        <UserMenuPermissionsModal
          user={permissionsUser}
          onClose={() => setPermissionsUser(null)}
          onSaved={async () => {
            setPermissionsUser(null);
            await loadUsers();
          }}
        />
      )}
    </div>
  );
}
