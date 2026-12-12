import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { getCountryByCode, type RobloxUserLookup } from '@tiksync/shared';
import {
  AlertTriangle,
  AtSign,
  CheckCircle2,
  Gamepad2,
  Loader2,
  Lock,
  RefreshCw,
  Save,
  SearchCheck,
  Trash2,
  User as UserIcon,
} from 'lucide-react';
import { getLocalizedCountryName, useTranslation } from '../i18n';
import { api } from '../lib/api';
import { useTikSyncStore } from '../store/useTikSyncStore';
import { ConfirmModal } from './ConfirmModal';
import { CountrySelector } from './CountrySelector';
import { TutorialButton } from './TutorialButton';

/**
 * Vista "Mi Perfil de Conexión" del Streamer:
 * Permite guardar alias único, @usuario_tiktok (con sincronización directa de regalos al lado),
 * robloxUsername (con verificación pública de Roblox y avatar) y el código de país.
 */
export function ProfileView() {
  const navigate = useNavigate();
  const { t, tr, language } = useTranslation();
  const user = useTikSyncStore((s) => s.user);
  const setUser = useTikSyncStore((s) => s.setUser);
  const logout = useTikSyncStore((s) => s.logout);
  const refreshGifts = useTikSyncStore((s) => s.refreshGifts);
  const pushToast = useTikSyncStore((s) => s.pushToast);

  const [username, setUsername] = useState(user?.username ?? '');
  const [name, setName] = useState(user?.name ?? '');
  const [tiktokUsername, setTiktokUsername] = useState(user?.tiktokUsername ?? '');
  const [robloxUsername, setRobloxUsername] = useState(user?.robloxUsername ?? '');
  const [countryCode, setCountryCode] = useState(user?.countryCode ?? 'VE');

  const [isSaving, setIsSaving] = useState(false);
  const [isSyncingGifts, setIsSyncingGifts] = useState(false);
  const [syncResultMessage, setSyncResultMessage] = useState<string | null>(null);
  const [isVerifyingRoblox, setIsVerifyingRoblox] = useState(false);
  const [verifiedRoblox, setVerifiedRoblox] = useState<RobloxUserLookup | null>(null);
  const [verifyError, setVerifyError] = useState<string | null>(null);

  // Estado del modal de eliminación permanente de cuenta
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [isDeletingAccount, setIsDeletingAccount] = useState(false);

  const isOAuthAccount = Boolean(user?.oauthProvider);
  const oauthProviderLabel =
    user?.oauthProvider === 'google'
      ? 'Google'
      : user?.oauthProvider === 'discord'
        ? 'Discord'
        : 'OAuth';

  useEffect(() => {
    if (user) {
      setUsername(user.username);
      setName(user.name);
      setTiktokUsername(user.tiktokUsername ?? '');
      setRobloxUsername(user.robloxUsername ?? '');
      setCountryCode(user.countryCode ?? 'VE');
    }
  }, [user]);

  const handleSyncTikTokGifts = async (): Promise<void> => {
    setIsSyncingGifts(true);
    setSyncResultMessage(null);
    try {
      const cleanTikTok = tiktokUsername.trim().replace(/^@+/, '');
      const res = await api.syncTikTokGifts({
        username: cleanTikTok || undefined,
        countryCode,
        force: true,
      });
      await refreshGifts(res.countryCode);
      setSyncResultMessage(res.message);
      pushToast('success', res.message);
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : tr(
              'No se pudo sincronizar el catálogo regional de regalos.',
              'Could not sync the regional gift catalog.',
            );
      pushToast('error', msg);
    } finally {
      setIsSyncingGifts(false);
    }
  };

  const handleVerifyRoblox = async (): Promise<void> => {
    const clean = robloxUsername.trim();
    if (!clean) {
      setVerifyError(
        tr('Escribe primero tu nombre de usuario de Roblox.', 'Enter your Roblox username first.'),
      );
      return;
    }

    setIsVerifyingRoblox(true);
    setVerifyError(null);
    setVerifiedRoblox(null);

    try {
      const result = await api.lookupRobloxUser(clean);
      setVerifiedRoblox(result);
      setRobloxUsername(result.name);
      pushToast(
        'success',
        tr(`Usuario de Roblox verificado: ${result.name}`, `Roblox user verified: ${result.name}`),
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : t('profile.robloxNotFound');
      setVerifyError(msg);
      pushToast('warning', msg);
    } finally {
      setIsVerifyingRoblox(false);
    }
  };

  const handleSave = async (e: FormEvent): Promise<void> => {
    e.preventDefault();
    setIsSaving(true);
    try {
      const updated = await api.updateProfile({
        username: username.trim(),
        name: name.trim(),
        tiktokUsername: tiktokUsername.trim().replace(/^@+/, '') || null,
        robloxUsername: robloxUsername.trim() || null,
        countryCode,
      });
      setUser(updated);
      await refreshGifts(updated.countryCode ?? 'VE');
      pushToast('success', t('profile.savedSuccess'));
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : t('profile.saveError');
      pushToast('error', msg);
    } finally {
      setIsSaving(false);
    }
  };

  const handleOpenDeleteModal = (): void => {
    setDeletePassword('');
    setDeleteConfirmText('');
    setDeleteError(null);
    setShowDeleteModal(true);
  };

  const handleCloseDeleteModal = (): void => {
    if (isDeletingAccount) return;
    setShowDeleteModal(false);
    setDeletePassword('');
    setDeleteConfirmText('');
    setDeleteError(null);
  };

  const handleConfirmDeleteAccount = async (): Promise<void> => {
    setDeleteError(null);
    setIsDeletingAccount(true);
    try {
      const res = await api.deleteMyAccount(
        isOAuthAccount
          ? { confirmationText: deleteConfirmText.trim() }
          : { password: deletePassword },
      );
      setShowDeleteModal(false);
      logout(true);
      pushToast('success', res.message || t('profile.accountDeleted'));
      navigate('/login', { replace: true });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : t('profile.deleteError');
      setDeleteError(msg);
    } finally {
      setIsDeletingAccount(false);
    }
  };

  const isDeleteConfirmDisabled = isOAuthAccount
    ? deleteConfirmText.trim() !== 'ELIMINAR'
    : deletePassword.length === 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-white">{t('profile.title')}</h2>
          <p className="mt-1 text-sm text-zinc-400">
            {t('profile.subtitle')}
          </p>
        </div>

        <TutorialButton section="profile" />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <form
          onSubmit={(e) => void handleSave(e)}
          className="space-y-5 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-6 lg:col-span-2"
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-zinc-300">{t('profile.usernameLabel')}</label>
              <div className="relative">
                <AtSign className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                <input
                  type="text"
                  required
                  minLength={3}
                  maxLength={30}
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-950 py-2.5 pr-3 pl-9 font-mono text-sm text-zinc-100 focus:border-cyan-400 focus:outline-none"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-zinc-300">{t('profile.nameLabel')}</label>
              <div className="relative">
                <UserIcon className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                <input
                  type="text"
                  required
                  minLength={2}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-950 py-2.5 pr-3 pl-9 text-sm text-zinc-100 focus:border-fuchsia-500 focus:outline-none"
                />
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-zinc-300">{t('profile.tiktokLabel')}</label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <div className="relative flex-1">
                <AtSign className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                <input
                  type="text"
                  value={tiktokUsername}
                  onChange={(e) => {
                    setTiktokUsername(e.target.value);
                    setSyncResultMessage(null);
                  }}
                  placeholder={t('profile.tiktokPlaceholder')}
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-950 py-2.5 pr-3 pl-9 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-fuchsia-500 focus:outline-none"
                />
              </div>
              <button
                type="button"
                disabled={isSyncingGifts}
                onClick={() => void handleSyncTikTokGifts()}
                className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl border border-fuchsia-500/40 bg-fuchsia-500/15 px-4 py-2.5 text-xs font-semibold text-fuchsia-200 transition hover:bg-fuchsia-500/25 disabled:opacity-50"
              >
                {isSyncingGifts ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <RefreshCw className="h-4 w-4" />
                )}
                {isSyncingGifts ? t('profile.syncingGifts') : t('profile.syncGiftsBtn')}
              </button>
            </div>
            {syncResultMessage && (
              <p className="text-xs font-medium text-emerald-400">{syncResultMessage}</p>
            )}
            <p className="text-xs text-zinc-500">
              {tr(
                `Se usará automáticamente para conectar tu live y sincronizar el catálogo regional de regalos de tu país (${countryCode}).`,
                `Automatically used to connect your live stream and sync your country’s regional gift catalog (${countryCode}).`,
              )}
            </p>
          </div>

          <div className="space-y-1.5">
            <label className="flex flex-wrap items-center gap-1.5 text-xs font-medium text-zinc-300">
              <span>{t('profile.robloxLabel')}</span>
              <span className="rounded-md border border-zinc-700/80 bg-zinc-800/80 px-1.5 py-0.5 text-[10px] font-medium text-zinc-300">
                {t('profile.robloxOptionalNote')}
              </span>
            </label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <div className="relative flex-1">
                <Gamepad2 className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                <input
                  type="text"
                  value={robloxUsername}
                  onChange={(e) => {
                    setRobloxUsername(e.target.value);
                    setVerifyError(null);
                  }}
                  placeholder={t('profile.robloxPlaceholder')}
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-950 py-2.5 pr-3 pl-9 font-mono text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-cyan-500 focus:outline-none"
                />
              </div>
              <button
                type="button"
                disabled={isVerifyingRoblox}
                onClick={() => void handleVerifyRoblox()}
                className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl border border-cyan-500/40 bg-cyan-500/15 px-4 py-2.5 text-xs font-semibold text-cyan-200 transition hover:bg-cyan-500/25 disabled:opacity-50"
              >
                {isVerifyingRoblox ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <SearchCheck className="h-4 w-4" />
                )}
                {isVerifyingRoblox ? t('profile.verifyingRoblox') : t('profile.verifyRoblox')}
              </button>
            </div>
            {verifyError && <p className="text-xs text-rose-400">{verifyError}</p>}
            <p className="text-xs text-zinc-500">
              {tr(
                'Opcional: solo es necesario si vas a jugar experiencias de Roblox. Si únicamente utilizas Juegos Web, puedes dejar este campo vacío.',
                'Optional: only required if you play Roblox experiences. If you only use Web Games, you can leave this field empty.',
              )}
            </p>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-zinc-300">
              {t('profile.countryLabel')}
            </label>
            <CountrySelector value={countryCode} onChange={setCountryCode} />
          </div>

          <div className="pt-2">
            <button
              type="submit"
              disabled={isSaving}
              className="inline-flex items-center gap-2 rounded-xl bg-fuchsia-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-fuchsia-500 disabled:opacity-50"
            >
              {isSaving ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Save className="h-4 w-4" />
              )}
              {isSaving ? t('common.saving') : t('profile.saveBtn')}
            </button>
          </div>
        </form>

        {/* Tarjeta de estado y vista previa de Roblox */}
        <div className="space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-6">
          <h3 className="text-sm font-semibold text-white">
            {tr('Vista Previa de Vinculación', 'Connection Preview')}
          </h3>

          {verifiedRoblox ? (
            <div className="flex flex-col items-center rounded-2xl border border-emerald-500/30 bg-emerald-950/20 p-5 text-center">
              {verifiedRoblox.avatarUrl ? (
                <img
                  src={verifiedRoblox.avatarUrl}
                  alt={verifiedRoblox.name}
                  className="h-24 w-24 rounded-full border-2 border-emerald-400/60 bg-zinc-900 object-cover shadow-lg"
                />
              ) : (
                <div className="flex h-24 w-24 items-center justify-center rounded-full border-2 border-emerald-400/40 bg-zinc-900 text-emerald-300">
                  <Gamepad2 className="h-10 w-10" />
                </div>
              )}
              <div className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5" />
                {t('profile.robloxVerified')}
              </div>
              <p className="mt-2 text-base font-bold text-white">{verifiedRoblox.displayName}</p>
              <p className="font-mono text-xs text-zinc-400">@{verifiedRoblox.name}</p>
              <p className="mt-1 text-[11px] text-zinc-500">ID: {verifiedRoblox.id}</p>
            </div>
          ) : (
            <div className="flex flex-col items-center rounded-2xl border border-dashed border-zinc-800 bg-zinc-950/60 p-6 text-center">
              <Gamepad2 className="h-10 w-10 text-zinc-600" />
              <p className="mt-3 text-xs text-zinc-400">
                {tr(
                  '¿Juegas experiencias de Roblox? Ingresa tu usuario y haz clic en',
                  'Playing Roblox experiences? Enter your username and click',
                )}{' '}
                <strong className="text-cyan-300">{t('profile.verifyRoblox')}</strong>{' '}
                {tr(
                  'para previsualizar tu avatar oficial. Para Juegos Web no necesitas cuenta de Roblox.',
                  'to preview your official avatar. No Roblox account is needed for Web Games.',
                )}
              </p>
            </div>
          )}

          <div className="space-y-2 rounded-xl border border-zinc-800 bg-zinc-950/70 p-4 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-zinc-500">TikTok</span>
              <span className="font-mono text-zinc-200">
                {tiktokUsername.trim()
                  ? `@${tiktokUsername.trim().replace(/^@+/, '')}`
                  : tr('Sin configurar', 'Not set')}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-zinc-500">
                Roblox <span className="text-[10px] text-zinc-600">{t('common.optional')}</span>
              </span>
              <span className="font-mono text-cyan-300">
                {robloxUsername.trim() || tr('No requerido (Web)', 'Not required (Web)')}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-zinc-500">{tr('País catálogo', 'Catalog country')}</span>
              <span className="font-mono text-fuchsia-300">
                {(() => {
                  const country = getCountryByCode(countryCode);
                  if (!country) return countryCode;
                  const localized = getLocalizedCountryName(country.code, country.name, language);
                  return `${country.flag} ${localized} (${country.code})`;
                })()}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Zona de Peligro: Eliminación permanente de la cuenta */}
      <div className="rounded-2xl border border-rose-500/25 bg-rose-950/15 p-5 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-rose-500/35 bg-rose-500/15 text-rose-400">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-rose-200">{t('profile.dangerZone')}</h3>
              <p className="mt-1 max-w-2xl text-xs leading-relaxed text-zinc-400">
                {t('profile.dangerDesc')}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleOpenDeleteModal}
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl border border-rose-500/40 bg-rose-500/15 px-4 py-2.5 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/25 hover:text-white"
          >
            <Trash2 className="h-4 w-4" />
            {t('profile.deleteAccountBtn')}
          </button>
        </div>
      </div>

      {/* Modal de Confirmación propio para eliminar cuenta */}
      <ConfirmModal
        open={showDeleteModal}
        variant="danger"
        title={t('profile.deleteConfirmTitle')}
        description={t('profile.deleteConfirmDesc')}
        confirmLabel={t('profile.deleteAccountConfirm')}
        cancelLabel={t('common.cancel')}
        isLoading={isDeletingAccount}
        confirmDisabled={isDeleteConfirmDisabled}
        onConfirm={() => void handleConfirmDeleteAccount()}
        onCancel={handleCloseDeleteModal}
      >
        <div className="space-y-4">
          <div className="space-y-1.5 rounded-xl border border-rose-500/30 bg-rose-950/35 p-3.5 text-xs text-rose-200">
            <p className="font-semibold text-rose-100">
              {tr('Al confirmar se eliminará de inmediato:', 'Upon confirmation, the following will be permanently deleted:')}
            </p>
            <ul className="list-disc space-y-1 pl-4 text-[11px] leading-relaxed text-rose-200/90">
              <li>
                {tr(
                  'Todas tus reglas de regalos, comandos y configuraciones por juego.',
                  'All your gift rules, commands, and per-game settings.',
                )}
              </li>
              <li>
                {tr(
                  'Cualquier suscripción activa, días promocionales o período de prueba vigente.',
                  'Any active subscription, bonus days, or free trial period.',
                )}
              </li>
              <li>
                {tr(
                  'Tus reportes de feedback y sesiones activas de TikTok Live.',
                  'Your feedback reports and active TikTok Live sessions.',
                )}
              </li>
            </ul>
          </div>

          {isOAuthAccount ? (
            <div className="space-y-1.5">
              <label htmlFor="delete-account-confirm-text" className="text-xs font-medium text-zinc-300">
                {tr('Tu cuenta está vinculada con', 'Your account is linked with')}{' '}
                <strong className="text-cyan-300">{oauthProviderLabel}</strong>.{' '}
                {tr('Escribe', 'Type')}{' '}
                <code className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-rose-300">ELIMINAR</code>{' '}
                {tr('para confirmar:', 'to confirm:')}
              </label>
              <input
                id="delete-account-confirm-text"
                type="text"
                autoComplete="off"
                value={deleteConfirmText}
                onChange={(e) => {
                  setDeleteConfirmText(e.target.value);
                  setDeleteError(null);
                }}
                placeholder="ELIMINAR"
                className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2.5 font-mono text-sm tracking-wider text-zinc-100 placeholder:text-zinc-600 focus:border-rose-500 focus:outline-none"
              />
            </div>
          ) : (
            <div className="space-y-1.5">
              <label htmlFor="delete-account-password" className="text-xs font-medium text-zinc-300">
                {t('profile.deletePasswordLabel')}:
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                <input
                  id="delete-account-password"
                  type="password"
                  autoComplete="current-password"
                  value={deletePassword}
                  onChange={(e) => {
                    setDeletePassword(e.target.value);
                    setDeleteError(null);
                  }}
                  placeholder="••••••••"
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-950 py-2.5 pr-3 pl-10 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-rose-500 focus:outline-none"
                />
              </div>
            </div>
          )}

          {deleteError && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-950/60 px-3.5 py-2.5 text-xs text-rose-200">
              {deleteError}
            </div>
          )}
        </div>
      </ConfirmModal>
    </div>
  );
}
