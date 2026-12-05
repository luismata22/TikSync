import { useEffect, useState, type FormEvent } from 'react';
import { SUPPORTED_COUNTRIES, type RobloxUserLookup } from '@tiksync/shared';
import {
  AtSign,
  CheckCircle2,
  Gamepad2,
  Globe2,
  Loader2,
  RefreshCw,
  Save,
  SearchCheck,
  User as UserIcon,
} from 'lucide-react';
import { api } from '../lib/api';
import { useTikSyncStore } from '../store/useTikSyncStore';

/**
 * Vista "Mi Perfil de Conexión" del Streamer:
 * Permite guardar alias único, @usuario_tiktok (con sincronización directa de regalos al lado),
 * robloxUsername (con verificación pública de Roblox y avatar) y el código de país.
 */
export function ProfileView() {
  const user = useTikSyncStore((s) => s.user);
  const setUser = useTikSyncStore((s) => s.setUser);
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
          : 'No se pudo sincronizar el catálogo regional de regalos.';
      pushToast('error', msg);
    } finally {
      setIsSyncingGifts(false);
    }
  };

  const handleVerifyRoblox = async (): Promise<void> => {
    const clean = robloxUsername.trim();
    if (!clean) {
      setVerifyError('Escribe primero tu nombre de usuario de Roblox.');
      return;
    }

    setIsVerifyingRoblox(true);
    setVerifyError(null);
    setVerifiedRoblox(null);

    try {
      const result = await api.lookupRobloxUser(clean);
      setVerifiedRoblox(result);
      setRobloxUsername(result.name);
      pushToast('success', `Usuario de Roblox verificado: ${result.name}`);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'No se pudo verificar el usuario de Roblox.';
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
      pushToast('success', 'Perfil de conexión guardado correctamente.');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'No se pudo actualizar tu perfil.';
      pushToast('error', msg);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold tracking-tight text-white">Mi Perfil de Conexión</h2>
        <p className="mt-1 text-sm text-zinc-400">
          Vincula tu cuenta de TikTok Live con tu usuario exacto de Roblox para que el servidor del
          juego dirija los regalos y acciones únicamente a tu personaje.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <form
          onSubmit={(e) => void handleSave(e)}
          className="space-y-5 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-6 lg:col-span-2"
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-zinc-300">Alias único (`@username`)</label>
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
              <label className="text-xs font-medium text-zinc-300">Nombre visible</label>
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
            <label className="text-xs font-medium text-zinc-300">Usuario de TikTok Live</label>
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
                  placeholder="ej: tu_canal_tiktok (sin @)"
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
                Sincronizar regalos de mi cuenta TikTok
              </button>
            </div>
            {syncResultMessage && (
              <p className="text-xs font-medium text-emerald-400">{syncResultMessage}</p>
            )}
            <p className="text-xs text-zinc-500">
              Se usará automáticamente para conectar tu live y sincronizar el catálogo regional de
              regalos de tu país ({countryCode}).
            </p>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-zinc-300">
              Usuario exacto de Roblox (`robloxUsername`)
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
                  placeholder="Ej: Builderman"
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
                Verificar en Roblox
              </button>
            </div>
            {verifyError && <p className="text-xs text-rose-400">{verifyError}</p>}
            <p className="text-xs text-zinc-500">
              Cada regalo o prueba que dispares se etiquetará con{' '}
              <code className="text-cyan-300">targetRobloxUsername</code> para impactar a tu jugador
              dentro del servidor multi-streamer.
            </p>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-zinc-300">
              País del catálogo de regalos TikTok
            </label>
            <div className="relative">
              <Globe2 className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-zinc-500" />
              <select
                value={countryCode}
                onChange={(e) => setCountryCode(e.target.value)}
                className="w-full rounded-xl border border-zinc-800 bg-zinc-950 py-2.5 pr-3 pl-9 text-sm text-zinc-100 focus:border-fuchsia-500 focus:outline-none"
              >
                {SUPPORTED_COUNTRIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.name} ({c.code})
                  </option>
                ))}
              </select>
            </div>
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
              Guardar Perfil
            </button>
          </div>
        </form>

        {/* Tarjeta de estado y vista previa de Roblox */}
        <div className="space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-6">
          <h3 className="text-sm font-semibold text-white">Vista Previa de Vinculación</h3>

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
                Cuenta Roblox Verificada
              </div>
              <p className="mt-2 text-base font-bold text-white">{verifiedRoblox.displayName}</p>
              <p className="font-mono text-xs text-zinc-400">@{verifiedRoblox.name}</p>
              <p className="mt-1 text-[11px] text-zinc-500">ID: {verifiedRoblox.id}</p>
            </div>
          ) : (
            <div className="flex flex-col items-center rounded-2xl border border-dashed border-zinc-800 bg-zinc-950/60 p-6 text-center">
              <Gamepad2 className="h-10 w-10 text-zinc-600" />
              <p className="mt-3 text-xs text-zinc-400">
                Haz clic en <strong className="text-cyan-300">Verificar en Roblox</strong> para
                confirmar que tu usuario existe y previsualizar tu avatar oficial.
              </p>
            </div>
          )}

          <div className="space-y-2 rounded-xl border border-zinc-800 bg-zinc-950/70 p-4 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-zinc-500">TikTok</span>
              <span className="font-mono text-zinc-200">
                {tiktokUsername.trim() ? `@${tiktokUsername.trim().replace(/^@+/, '')}` : 'Sin configurar'}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-zinc-500">Roblox</span>
              <span className="font-mono text-cyan-300">
                {robloxUsername.trim() || 'Sin configurar'}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-zinc-500">País catálogo</span>
              <span className="font-mono text-fuchsia-300">{countryCode}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
