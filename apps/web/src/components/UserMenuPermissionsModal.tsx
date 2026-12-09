import { useState, type FormEvent } from 'react';
import {
  DEFAULT_ALLOWED_MENUS,
  MENU_PERMISSION_DEFINITIONS,
  type MenuKey,
} from '@tiksync/shared';
import { CheckSquare, KeyRound, Loader2, Square, X } from 'lucide-react';
import { useTranslation } from '../i18n';
import { api, type AdminUserRow } from '../lib/api';
import { useTikSyncStore } from '../store/useTikSyncStore';

interface UserMenuPermissionsModalProps {
  user: AdminUserRow | null;
  onClose: () => void;
  onSaved: () => Promise<void>;
}

/**
 * Modal de "Permisos de Acceso al Menú" del Administrador.
 * Permite marcar exactamente qué secciones del Sidebar puede ver un usuario específico.
 */
export function UserMenuPermissionsModal({
  user,
  onClose,
  onSaved,
}: UserMenuPermissionsModalProps) {
  const { t, tr } = useTranslation();
  const pushToast = useTikSyncStore((s) => s.pushToast);
  const currentUser = useTikSyncStore((s) => s.user);
  const setCurrentUser = useTikSyncStore((s) => s.setUser);

  const [selectedMenus, setSelectedMenus] = useState<MenuKey[]>(
    user?.allowedMenus ?? [...DEFAULT_ALLOWED_MENUS],
  );
  const [isSaving, setIsSaving] = useState(false);

  if (!user) return null;

  const toggleMenu = (key: MenuKey): void => {
    setSelectedMenus((prev) =>
      prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key],
    );
  };

  const handleSave = async (e: FormEvent): Promise<void> => {
    e.preventDefault();
    setIsSaving(true);
    try {
      const updated = await api.adminUpdateUser(user.id, {
        allowedMenus: selectedMenus,
      });
      if (currentUser && currentUser.id === updated.id) {
        setCurrentUser(updated);
      }
      pushToast(
        'success',
        tr(
          `Permisos de menú actualizados para @${user.username} (${selectedMenus.length}/${MENU_PERMISSION_DEFINITIONS.length} secciones).`,
          `Menu permissions updated for @${user.username} (${selectedMenus.length}/${MENU_PERMISSION_DEFINITIONS.length} sections).`,
        ),
      );
      await onSaved();
      onClose();
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : tr('No se pudieron guardar los permisos.', 'Could not save permissions.');
      pushToast('error', msg);
    } finally {
      setIsSaving(false);
    }
  };

  const localizedMenu = (key: MenuKey, fallbackLabel: string, fallbackDesc: string) => {
    switch (key) {
      case 'dashboard':
        return { label: t('nav.streamer.dashboard'), desc: t('nav.streamer.dashboardDesc') };
      case 'games':
        return { label: t('nav.streamer.games'), desc: t('nav.streamer.gamesDesc') };
      case 'configurator':
        return { label: t('nav.streamer.configurator'), desc: t('nav.streamer.configuratorDesc') };
      case 'profile':
        return { label: t('nav.streamer.profile'), desc: t('nav.streamer.profileDesc') };
      case 'subscriptions':
        return { label: t('nav.streamer.subscriptions'), desc: t('nav.streamer.subscriptionsDesc') };
      default:
        return { label: fallbackLabel, desc: fallbackDesc };
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="w-full max-w-lg rounded-2xl border border-zinc-800 bg-zinc-900 p-6 shadow-2xl">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-cyan-500/15 text-cyan-300">
              <KeyRound className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-white">
                {tr('Permisos de Acceso al Menú', 'Menu Access Permissions')}
              </h3>
              <p className="text-xs text-zinc-400">
                {tr('Usuario:', 'User:')}{' '}
                <span className="font-mono text-cyan-300">@{user.username}</span> ({user.name})
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
          <div className="flex items-center justify-between text-xs">
            <span className="text-zinc-400">
              {tr('Secciones visibles en el menú lateral del usuario:', 'Sections visible in the user’s sidebar:')}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setSelectedMenus([...DEFAULT_ALLOWED_MENUS])}
                className="inline-flex items-center gap-1 text-cyan-300 hover:text-cyan-200"
              >
                <CheckSquare className="h-3.5 w-3.5" /> {t('common.all')}
              </button>
              <button
                type="button"
                onClick={() => setSelectedMenus([])}
                className="inline-flex items-center gap-1 text-zinc-400 hover:text-zinc-200"
              >
                <Square className="h-3.5 w-3.5" /> {t('common.none')}
              </button>
            </div>
          </div>

          <div className="space-y-2">
            {MENU_PERMISSION_DEFINITIONS.map((item) => {
              const checked = selectedMenus.includes(item.key);
              const meta = localizedMenu(item.key, item.label, item.description);
              return (
                <label
                  key={item.key}
                  className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 transition ${
                    checked
                      ? 'border-fuchsia-500/40 bg-fuchsia-500/10'
                      : 'border-zinc-800 bg-zinc-950/60 hover:border-zinc-700'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleMenu(item.key)}
                    className="mt-0.5 h-4 w-4 shrink-0 rounded accent-fuchsia-500"
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-white">{meta.label}</span>
                      <span className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-[10px] text-zinc-400">
                        {item.key}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-zinc-400">{meta.desc}</p>
                  </div>
                </label>
              );
            })}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-zinc-700 px-4 py-2 text-xs text-zinc-300 hover:bg-zinc-800"
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="inline-flex items-center gap-2 rounded-xl bg-fuchsia-600 px-4 py-2 text-xs font-semibold text-white hover:bg-fuchsia-500 disabled:opacity-50"
            >
              {isSaving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {tr('Guardar Permisos', 'Save Permissions')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
