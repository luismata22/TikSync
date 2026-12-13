import { useEffect, useState, type FormEvent } from 'react';
import {
  DEFAULT_SOCIAL_LINKS,
  type PayPalMode,
  type PlatformAdminConfig,
  type RobloxCreatorType,
  type SocialLinkItem,
} from '@tiksync/shared';
import {
  Bell,
  CalendarClock,
  Check,
  CheckCircle2,
  Clock,
  CloudUpload,
  Copy,
  CreditCard,
  ExternalLink,
  Eye,
  FileText,
  Globe,
  KeyRound,
  Link2,
  Loader2,
  Lock,
  Mail,
  Pencil,
  Radio,
  RotateCcw,
  Save,
  Send,
  Share2,
  ShieldCheck,
  Timer,
  Trash2,
  Webhook,
} from 'lucide-react';
import { API_BASE_URL, api } from '../lib/api';
import { useTranslation } from '../i18n';
import { useTikSyncStore } from '../store/useTikSyncStore';
import { AdminEmailTemplatesSection } from './AdminEmailTemplatesSection';

export type PlatformConfigSection = 'general' | 'auth' | 'email' | 'tiktok' | 'roblox' | 'payments';

interface AdminPlatformPanelProps {
  section?: PlatformConfigSection;
  onChangeSection?: (section: PlatformConfigSection) => void;
}

interface SecretFlags {
  hasSmtpPass: boolean;
  hasGoogleClientSecret: boolean;
  hasDiscordClientSecret: boolean;
  hasPaypalClientSecret: boolean;
  hasBinancePaySecretKey: boolean;
  hasRobloxOpenCloudKey: boolean;
  hasTiktokSignApiKey: boolean;
  hasTiktokSessionId: boolean;
}

const INITIAL_SECRET_FLAGS: SecretFlags = {
  hasSmtpPass: false,
  hasGoogleClientSecret: false,
  hasDiscordClientSecret: false,
  hasPaypalClientSecret: false,
  hasBinancePaySecretKey: false,
  hasRobloxOpenCloudKey: false,
  hasTiktokSignApiKey: false,
  hasTiktokSessionId: false,
};

function SecretStatusBadge({ configured }: { configured: boolean }) {
  const { tr } = useTranslation();
  return configured ? (
    <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
      <Lock className="h-2.5 w-2.5" />
      {tr('Guardada', 'Saved')}
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 rounded-full border border-zinc-700 bg-zinc-800/80 px-2 py-0.5 text-[10px] font-semibold text-zinc-400">
      {tr('Sin configurar', 'Not configured')}
    </span>
  );
}

/**
 * Panel modular "Configuración de Plataforma" dividido en 5 subsecciones independientes:
 * - general: Términos y Condiciones + Redes Sociales
 * - auth: Interruptores y credenciales Google/Discord OAuth + Tiempo de expiración de sesión
 * - email: SMTP, avisos de prueba, prueba de envío y Plantillas de Correo
 * - roblox: Roblox Open Cloud Assets API
 * - payments: PayPal, Binance Pay y Webhooks
 */
export function AdminPlatformPanel({
  section = 'general',
  onChangeSection,
}: AdminPlatformPanelProps) {
  const { t, tr, locale } = useTranslation();
  const currentUser = useTikSyncStore((s) => s.user);
  const pushToast = useTikSyncStore((s) => s.pushToast);
  const loadPlatformConfig = useTikSyncStore((s) => s.loadPlatformConfig);

  const sectionMeta: Record<
    PlatformConfigSection,
    { title: string; subtitle: string; tabLabel: string }
  > = {
    general: {
      title: t('nav.admin.platformGeneral'),
      subtitle: tr(
        'Términos y Condiciones legales vigentes y enlaces oficiales de redes sociales.',
        'Active legal Terms & Conditions and official social media links.',
      ),
      tabLabel: t('nav.admin.platformGeneral'),
    },
    auth: {
      title: t('nav.admin.platformAuth'),
      subtitle: tr(
        'Habilita o deshabilita el acceso con Google y Discord OAuth y configura la duración estándar de las sesiones.',
        'Enable or disable Google and Discord OAuth sign-in and configure the standard session duration.',
      ),
      tabLabel: t('nav.admin.platformAuth'),
    },
    email: {
      title: t('nav.admin.platformEmail'),
      subtitle: tr(
        'Servidor SMTP, alertas de vencimiento de prueba, correo del administrador y editor de plantillas automáticas.',
        'SMTP server, free trial expiry alerts, admin notification email, and automated email template editor.',
      ),
      tabLabel: t('nav.admin.platformEmail'),
    },
    tiktok: {
      title: tr('Conexión TikTok Live (Euler Stream)', 'TikTok Live Connection (Euler Stream)'),
      subtitle: tr(
        'Configura tu API Key de Euler Stream para firmar peticiones de TikTok Live y una cookie sessionId opcional para directos +18.',
        'Configure your Euler Stream API Key to sign TikTok Live requests and an optional sessionId cookie for 18+ livestreams.',
      ),
      tabLabel: t('nav.admin.platformTiktok'),
    },
    roblox: {
      title: t('nav.admin.platformRoblox'),
      subtitle: tr(
        'Credenciales de Roblox Open Cloud Assets API para subir automáticamente íconos de regalos como rbxassetid://.',
        'Roblox Open Cloud Assets API credentials to automatically upload gift icons as rbxassetid://.',
      ),
      tabLabel: tr('Roblox Open Cloud', 'Roblox Open Cloud'),
    },
    payments: {
      title: t('nav.admin.platformGateways'),
      subtitle: tr(
        'Credenciales blindadas de PayPal REST API y Binance Pay Merchant API junto con sus rutas de Webhook.',
        'Secured PayPal REST API and Binance Pay Merchant API credentials along with their Webhook endpoints.',
      ),
      tabLabel: t('nav.admin.platformGateways'),
    },
  };

  // 1. General y Marca
  const [terms, setTerms] = useState('');
  const [termsUpdatedAt, setTermsUpdatedAt] = useState<string | null>(null);
  const [editorTab, setEditorTab] = useState<'edit' | 'preview'>('edit');
  const [socialLinks, setSocialLinks] = useState<SocialLinkItem[]>(DEFAULT_SOCIAL_LINKS);

  // 2. Autenticación y Sesiones
  const [enableGoogleAuth, setEnableGoogleAuth] = useState(true);
  const [enableDiscordAuth, setEnableDiscordAuth] = useState(true);
  const [sessionExpirationMinutes, setSessionExpirationMinutes] = useState(120);
  const [sessionUnit, setSessionUnit] = useState<'minutes' | 'hours'>('hours');
  const [sessionValueInput, setSessionValueInput] = useState('2');
  const [googleClientId, setGoogleClientId] = useState('');
  const [googleClientSecret, setGoogleClientSecret] = useState('');
  const [discordClientId, setDiscordClientId] = useState('');
  const [discordClientSecret, setDiscordClientSecret] = useState('');

  // 3. SMTP y Notificaciones
  const [smtpHost, setSmtpHost] = useState('');
  const [smtpPort, setSmtpPort] = useState('587');
  const [smtpSecure, setSmtpSecure] = useState(false);
  const [smtpUser, setSmtpUser] = useState('');
  const [smtpPass, setSmtpPass] = useState('');
  const [smtpFrom, setSmtpFrom] = useState('');
  const [adminNotificationEmail, setAdminNotificationEmail] = useState('');
  const [trialWarningDaysBefore, setTrialWarningDaysBefore] = useState('2');
  const [testEmailRecipient, setTestEmailRecipient] = useState('');
  const [isTestingEmail, setIsTestingEmail] = useState(false);

  // 4. Conexión TikTok Live (Euler Stream & Sesión +18)
  const [tiktokSignApiKey, setTiktokSignApiKey] = useState('');
  const [clearTiktokSignApiKey, setClearTiktokSignApiKey] = useState(false);
  const [tiktokSessionId, setTiktokSessionId] = useState('');
  const [clearTiktokSessionId, setClearTiktokSessionId] = useState(false);

  // 5. Integración Roblox Open Cloud
  const [robloxOpenCloudKey, setRobloxOpenCloudKey] = useState('');
  const [robloxCreatorType, setRobloxCreatorType] = useState<RobloxCreatorType>('USER');
  const [robloxCreatorId, setRobloxCreatorId] = useState('');

  // 5. Pasarelas de Pago
  const [paypalClientId, setPaypalClientId] = useState('');
  const [paypalClientSecret, setPaypalClientSecret] = useState('');
  const [paypalMode, setPaypalMode] = useState<PayPalMode>('SANDBOX');
  const [binancePayApiKey, setBinancePayApiKey] = useState('');
  const [binancePaySecretKey, setBinancePaySecretKey] = useState('');
  const [copiedWebhook, setCopiedWebhook] = useState<string | null>(null);

  const [secretFlags, setSecretFlags] = useState<SecretFlags>(INITIAL_SECRET_FLAGS);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  const syncSessionDurationInputs = (minutes: number): void => {
    setSessionExpirationMinutes(minutes);
    if (minutes >= 60 && minutes % 60 === 0) {
      setSessionUnit('hours');
      setSessionValueInput(String(minutes / 60));
    } else {
      setSessionUnit('minutes');
      setSessionValueInput(String(minutes));
    }
  };

  const applyConfigToForm = (cfg: PlatformAdminConfig): void => {
    setTerms(cfg.termsAndConditions);
    setTermsUpdatedAt(cfg.termsUpdatedAt);
    setSocialLinks(cfg.socialLinks);

    setEnableGoogleAuth(cfg.enableGoogleAuth ?? true);
    setEnableDiscordAuth(cfg.enableDiscordAuth ?? true);
    syncSessionDurationInputs(cfg.sessionExpirationMinutes ?? 120);
    setGoogleClientId(cfg.googleClientId ?? '');
    setDiscordClientId(cfg.discordClientId ?? '');

    setSmtpHost(cfg.smtpHost ?? '');
    setSmtpPort(cfg.smtpPort ? String(cfg.smtpPort) : '587');
    setSmtpSecure(cfg.smtpSecure);
    setSmtpUser(cfg.smtpUser ?? '');
    setSmtpFrom(cfg.smtpFrom ?? '');
    setAdminNotificationEmail(cfg.adminNotificationEmail ?? '');
    setTrialWarningDaysBefore(String(cfg.trialWarningDaysBefore ?? 2));

    setPaypalClientId(cfg.paypalClientId ?? '');
    setPaypalMode(cfg.paypalMode);
    setBinancePayApiKey(cfg.binancePayApiKey ?? '');

    setRobloxCreatorType(cfg.robloxCreatorType ?? 'USER');
    setRobloxCreatorId(cfg.robloxCreatorId ?? '');

    setSecretFlags({
      hasSmtpPass: cfg.hasSmtpPass,
      hasGoogleClientSecret: cfg.hasGoogleClientSecret,
      hasDiscordClientSecret: cfg.hasDiscordClientSecret,
      hasPaypalClientSecret: cfg.hasPaypalClientSecret,
      hasBinancePaySecretKey: cfg.hasBinancePaySecretKey,
      hasRobloxOpenCloudKey: cfg.hasRobloxOpenCloudKey,
      hasTiktokSignApiKey: cfg.hasTiktokSignApiKey,
      hasTiktokSessionId: cfg.hasTiktokSessionId,
    });

    setSmtpPass('');
    setGoogleClientSecret('');
    setDiscordClientSecret('');
    setPaypalClientSecret('');
    setBinancePaySecretKey('');
    setRobloxOpenCloudKey('');
    setTiktokSignApiKey('');
    setClearTiktokSignApiKey(false);
    setTiktokSessionId('');
    setClearTiktokSessionId(false);
  };

  const fetchConfig = async (): Promise<void> => {
    setIsLoading(true);
    try {
      const cfg = await api.adminGetPlatformConfig();
      applyConfigToForm(cfg);
      setTestEmailRecipient(cfg.adminNotificationEmail ?? currentUser?.email ?? '');
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : tr(
            'No se pudo cargar la configuración global de la plataforma.',
            'Could not load global platform settings.',
          );
      pushToast('error', msg);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void fetchConfig();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const updateSocialField = <K extends keyof SocialLinkItem>(
    index: number,
    field: K,
    value: SocialLinkItem[K],
  ): void => {
    setSocialLinks((prev) =>
      prev.map((item, idx) => (idx === index ? { ...item, [field]: value } : item)),
    );
  };

  const handleSessionValueChange = (rawVal: string, unit: 'minutes' | 'hours'): void => {
    setSessionValueInput(rawVal);
    const num = Number.parseFloat(rawVal);
    if (Number.isFinite(num) && num > 0) {
      const minutes = unit === 'hours' ? Math.round(num * 60) : Math.round(num);
      setSessionExpirationMinutes(Math.min(43200, Math.max(5, minutes)));
    }
  };

  const handleUnitChange = (nextUnit: 'minutes' | 'hours'): void => {
    setSessionUnit(nextUnit);
    if (nextUnit === 'hours') {
      const hrs = Math.max(0.5, Math.round((sessionExpirationMinutes / 60) * 10) / 10);
      setSessionValueInput(String(hrs));
    } else {
      setSessionValueInput(String(sessionExpirationMinutes));
    }
  };

  const handleSave = async (e: FormEvent): Promise<void> => {
    e.preventDefault();
    setIsSaving(true);
    try {
      let updated: PlatformAdminConfig;

      if (section === 'general') {
        updated = await api.adminUpdatePlatformConfig({
          termsAndConditions: terms,
          socialLinks,
        });
      } else if (section === 'auth') {
        const clampedMinutes = Math.min(43200, Math.max(5, Math.round(sessionExpirationMinutes)));
        updated = await api.adminUpdatePlatformConfig({
          enableGoogleAuth,
          enableDiscordAuth,
          sessionExpirationMinutes: clampedMinutes,
          googleClientId: googleClientId.trim() || null,
          ...(googleClientSecret.trim() ? { googleClientSecret: googleClientSecret.trim() } : {}),
          discordClientId: discordClientId.trim() || null,
          ...(discordClientSecret.trim()
            ? { discordClientSecret: discordClientSecret.trim() }
            : {}),
        });
      } else if (section === 'email') {
        const parsedPort = smtpPort.trim() ? Number.parseInt(smtpPort.trim(), 10) : null;
        const parsedTrialWarningDays = Math.min(
          30,
          Math.max(1, Number.parseInt(trialWarningDaysBefore.trim(), 10) || 2),
        );
        updated = await api.adminUpdatePlatformConfig({
          smtpHost: smtpHost.trim() || null,
          smtpPort: parsedPort,
          smtpSecure,
          smtpUser: smtpUser.trim() || null,
          ...(smtpPass.trim() ? { smtpPass: smtpPass.trim() } : {}),
          smtpFrom: smtpFrom.trim() || null,
          adminNotificationEmail: adminNotificationEmail.trim() || null,
          trialWarningDaysBefore: parsedTrialWarningDays,
        });
      } else if (section === 'tiktok') {
        updated = await api.adminUpdatePlatformConfig({
          ...(tiktokSignApiKey.trim()
            ? { tiktokSignApiKey: tiktokSignApiKey.trim() }
            : clearTiktokSignApiKey
              ? { clearTiktokSignApiKey: true }
              : {}),
          ...(tiktokSessionId.trim()
            ? { tiktokSessionId: tiktokSessionId.trim() }
            : clearTiktokSessionId
              ? { clearTiktokSessionId: true }
              : {}),
        });
      } else if (section === 'roblox') {
        updated = await api.adminUpdatePlatformConfig({
          ...(robloxOpenCloudKey.trim() ? { robloxOpenCloudKey: robloxOpenCloudKey.trim() } : {}),
          robloxCreatorType,
          robloxCreatorId: robloxCreatorId.trim() || null,
        });
      } else {
        updated = await api.adminUpdatePlatformConfig({
          paypalClientId: paypalClientId.trim() || null,
          ...(paypalClientSecret.trim() ? { paypalClientSecret: paypalClientSecret.trim() } : {}),
          paypalMode,
          binancePayApiKey: binancePayApiKey.trim() || null,
          ...(binancePaySecretKey.trim()
            ? { binancePaySecretKey: binancePaySecretKey.trim() }
            : {}),
        });
      }

      applyConfigToForm(updated);
      await loadPlatformConfig();
      pushToast(
        'success',
        tr(
          `Sección "${sectionMeta[section].title}" guardada correctamente.`,
          `Section "${sectionMeta[section].title}" saved successfully.`,
        ),
      );
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : tr(
            'No se pudo guardar la configuración de plataforma.',
            'Could not save platform settings.',
          );
      pushToast('error', msg);
    } finally {
      setIsSaving(false);
    }
  };

  const handleTestEmail = async (): Promise<void> => {
    setIsTestingEmail(true);
    try {
      const target = testEmailRecipient.trim() || adminNotificationEmail.trim() || undefined;
      const res = await api.adminSendTestEmail(target ? { to: target } : undefined);
      pushToast('success', res.message);
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : tr(
            'No se pudo enviar el correo de prueba. Verifica tus credenciales SMTP.',
            'Could not send the test email. Check your SMTP credentials.',
          );
      pushToast('error', msg);
    } finally {
      setIsTestingEmail(false);
    }
  };

  const handleCopyWebhook = async (key: string, url: string): Promise<void> => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedWebhook(key);
      pushToast(
        'success',
        tr('URL de webhook copiada al portapapeles.', 'Webhook URL copied to clipboard.'),
      );
      window.setTimeout(() => setCopiedWebhook(null), 2000);
    } catch {
      pushToast('error', tr('No se pudo copiar la URL.', 'Could not copy the URL.'));
    }
  };

  if (isLoading) {
    return (
      <div className="flex h-64 items-center justify-center text-zinc-400">
        <Loader2 className="h-7 w-7 animate-spin text-fuchsia-400" />
      </div>
    );
  }

  const meta = sectionMeta[section];
  const backendOriginUrl =
    API_BASE_URL ||
    (typeof window !== 'undefined'
      ? window.location.origin
      : tr('https://tu-dominio.com', 'https://your-domain.com'));

  return (
    <form onSubmit={(e) => void handleSave(e)} className="space-y-6">
      {/* Cabecera de la Subsección */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-[11px] font-bold tracking-wider text-fuchsia-400 uppercase">
            {t('nav.admin.groupPlatform')}
          </p>
          <h2 className="text-2xl font-bold tracking-tight text-white">{meta.title}</h2>
          <p className="mt-0.5 text-sm text-zinc-400">{meta.subtitle}</p>
        </div>

        <button
          type="submit"
          disabled={isSaving}
          className="tiksync-on-solid inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 via-violet-600 to-fuchsia-600 px-5 py-2.5 text-xs font-bold text-white shadow-lg shadow-fuchsia-600/20 transition hover:brightness-110 disabled:opacity-50"
        >
          {isSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          {tr('Guardar Cambios', 'Save Changes')}
        </button>
      </div>

      {/* Pestañas rápidas entre las 6 subsecciones */}
      {onChangeSection && (
        <div className="flex flex-wrap gap-1.5 rounded-2xl border border-zinc-800/90 bg-zinc-900/60 p-1.5">
          {(['general', 'auth', 'email', 'tiktok', 'roblox', 'payments'] as const).map((key) => {
            const active = section === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => onChangeSection(key)}
                className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition ${active
                    ? 'bg-fuchsia-500/20 text-white ring-1 ring-fuchsia-500/40'
                    : 'text-zinc-400 hover:bg-zinc-800/70 hover:text-zinc-200'
                  }`}
              >
                {sectionMeta[key].tabLabel}
              </button>
            );
          })}
        </div>
      )}

      {/* =================================================================== */}
      {/* SUBSECCIÓN 1: General y Marca (Términos + Redes Sociales)           */}
      {/* =================================================================== */}
      {section === 'general' && (
        <div className="space-y-6">
          <section className="space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-6">
            <div className="flex flex-col gap-3 border-b border-zinc-800/80 pb-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-fuchsia-500/30 bg-fuchsia-500/15 text-fuchsia-300">
                  <FileText className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-white">
                    {tr('Términos y Condiciones', 'Terms & Conditions')}
                  </h3>
                  <p className="flex items-center gap-1.5 text-xs text-zinc-400">
                    <Clock className="h-3.5 w-3.5 text-zinc-500" />
                    {termsUpdatedAt
                      ? tr(
                        `Última actualización: ${new Date(termsUpdatedAt).toLocaleString(locale)}`,
                        `Last updated: ${new Date(termsUpdatedAt).toLocaleString(locale)}`,
                      )
                      : tr('Sin fecha registrada', 'No date recorded')}
                  </p>
                </div>
              </div>

              <div className="inline-flex rounded-xl border border-zinc-800 bg-zinc-950 p-1 text-xs">
                <button
                  type="button"
                  onClick={() => setEditorTab('edit')}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold transition ${editorTab === 'edit'
                      ? 'bg-fuchsia-500/20 text-fuchsia-200'
                      : 'text-zinc-400 hover:text-white'
                    }`}
                >
                  <Pencil className="h-3.5 w-3.5" />
                  {tr('Editor (Markdown)', 'Editor (Markdown)')}
                </button>
                <button
                  type="button"
                  onClick={() => setEditorTab('preview')}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold transition ${editorTab === 'preview'
                      ? 'bg-cyan-500/20 text-cyan-200'
                      : 'text-zinc-400 hover:text-white'
                    }`}
                >
                  <Eye className="h-3.5 w-3.5" />
                  {tr('Vista Previa', 'Preview')}
                </button>
              </div>
            </div>

            {editorTab === 'edit' ? (
              <div className="space-y-1.5">
                <textarea
                  required
                  minLength={10}
                  rows={12}
                  value={terms}
                  onChange={(e) => setTerms(e.target.value)}
                  placeholder={tr(
                    '# Términos y Condiciones de Uso de TikSync...',
                    '# TikSync Terms & Conditions of Use...',
                  )}
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-950 p-4 font-mono text-xs leading-relaxed text-zinc-100 placeholder:text-zinc-600 focus:border-fuchsia-500 focus:outline-none"
                />
                <p className="text-[11px] text-zinc-500">
                  {tr('Admite encabezados Markdown', 'Supports Markdown headings')} (<code>#</code>,{' '}
                  <code>##</code>, <code>###</code>),{' '}
                  {tr('listas con guiones', 'bulleted lists with hyphens')} (<code>-</code>){' '}
                  {tr('y negritas.', 'and bold text.')}
                </p>
              </div>
            ) : (
              <div className="max-h-96 space-y-2.5 overflow-y-auto rounded-xl border border-zinc-800 bg-zinc-950/80 p-5 text-sm leading-relaxed text-zinc-300">
                {terms.split('\n').map((line, idx) => {
                  const trimmed = line.trim();
                  if (!trimmed) return <div key={idx} className="h-1.5" />;
                  if (trimmed.startsWith('### ')) {
                    return (
                      <h5 key={idx} className="pt-2 text-sm font-bold text-cyan-300">
                        {trimmed.slice(4)}
                      </h5>
                    );
                  }
                  if (trimmed.startsWith('## ')) {
                    return (
                      <h4 key={idx} className="pt-3 text-base font-bold text-white">
                        {trimmed.slice(3)}
                      </h4>
                    );
                  }
                  if (trimmed.startsWith('# ')) {
                    return (
                      <h3 key={idx} className="text-lg font-extrabold text-white">
                        {trimmed.slice(2)}
                      </h3>
                    );
                  }
                  if (trimmed.startsWith('- ')) {
                    return (
                      <p
                        key={idx}
                        className="pl-4 before:mr-2 before:text-fuchsia-400 before:content-['•']"
                      >
                        {trimmed.slice(2).replace(/\*\*(.*?)\*\*/g, '$1')}
                      </p>
                    );
                  }
                  return <p key={idx}>{trimmed.replace(/\*\*(.*?)\*\*/g, '$1')}</p>;
                })}
              </div>
            )}
          </section>

          <section className="space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-6">
            <div className="flex items-center gap-3 border-b border-zinc-800/80 pb-4">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/15 text-emerald-300">
                <Share2 className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-white">
                  {tr('Redes Sociales Oficiales de TikSync', 'Official TikSync Social Media')}
                </h3>
                <p className="text-xs text-zinc-400">
                  {tr(
                    'Configura las URLs oficiales mostradas al pie del menú lateral.',
                    'Configure the official URLs displayed at the bottom of the sidebar.',
                  )}
                </p>
              </div>
            </div>

            <div className="space-y-3">
              {socialLinks.map((item, idx) => (
                <div
                  key={item.key}
                  className={`grid gap-3 rounded-xl border p-4 transition sm:grid-cols-12 sm:items-center ${item.isActive
                      ? 'border-zinc-800 bg-zinc-950/80'
                      : 'border-zinc-800/50 bg-zinc-950/35 opacity-65'
                    }`}
                >
                  <div className="flex items-center gap-2.5 sm:col-span-3">
                    <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-zinc-900 text-cyan-300">
                      <Globe className="h-4 w-4" />
                    </div>
                    <div>
                      <p className="text-sm font-bold text-white">{item.label}</p>
                      <p className="font-mono text-[10px] text-zinc-500">{item.key}</p>
                    </div>
                  </div>

                  <div className="relative sm:col-span-5">
                    <Link2 className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
                    <input
                      type="url"
                      value={item.url}
                      onChange={(e) => updateSocialField(idx, 'url', e.target.value)}
                      placeholder={`https://${item.key === 'x' ? 'x.com' : `${item.key}.com`}/tiksync`}
                      className="w-full rounded-xl border border-zinc-800 bg-zinc-900 py-2 pr-3 pl-8 text-xs text-zinc-100 placeholder:text-zinc-600 focus:border-cyan-400 focus:outline-none"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-4 sm:col-span-4">
                    <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-zinc-300">
                      <input
                        type="checkbox"
                        checked={item.showComingSoon}
                        onChange={(e) => updateSocialField(idx, 'showComingSoon', e.target.checked)}
                        className="h-3.5 w-3.5 rounded accent-cyan-400"
                      />
                      {tr('Próximamente', 'Coming soon')}
                    </label>

                    <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-semibold text-zinc-200">
                      <input
                        type="checkbox"
                        checked={item.isActive}
                        onChange={(e) => updateSocialField(idx, 'isActive', e.target.checked)}
                        className="h-4 w-4 rounded accent-fuchsia-500"
                      />
                      {tr('Activa', 'Active')}
                    </label>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* =================================================================== */}
      {/* SUBSECCIÓN 2: Autenticación y Sesiones (OAuth Toggles + Expiración) */}
      {/* =================================================================== */}
      {section === 'auth' && (
        <div className="space-y-6">
          {/* Control de Duración de Sesiones */}
          <section className="space-y-5 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-6">
            <div className="flex items-center gap-3 border-b border-zinc-800/80 pb-4">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-cyan-500/30 bg-cyan-500/15 text-cyan-300">
                <Timer className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-white">
                  {tr(
                    'Tiempo de Expiración de Sesión Estándar',
                    'Standard Session Expiration Time',
                  )}
                </h3>
                <p className="text-xs text-zinc-400">
                  {tr(
                    'Define cuánto dura el token JWT cuando el usuario',
                    'Defines how long the JWT token lasts when the user',
                  )}{' '}
                  <strong className="text-zinc-200">{tr('NO', 'DOES NOT')}</strong>{' '}
                  {tr(
                    'marca la casilla "Recordar mi sesión" al iniciar sesión. Si la marca, la sesión dura 30 días.',
                    'check "Remember my session" when signing in. If checked, the session lasts 30 days.',
                  )}
                </p>
              </div>
            </div>

            <div className="grid gap-4 lg:grid-cols-12 lg:items-center">
              <div className="space-y-2 lg:col-span-6">
                <label className="text-xs font-semibold text-zinc-300">
                  {tr('Duración de sesión estándar', 'Standard session duration')}
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={sessionUnit === 'hours' ? 0.5 : 5}
                    max={sessionUnit === 'hours' ? 720 : 43200}
                    step={sessionUnit === 'hours' ? 0.5 : 5}
                    value={sessionValueInput}
                    onChange={(e) => handleSessionValueChange(e.target.value, sessionUnit)}
                    className="w-32 rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 py-2.5 font-mono text-sm font-bold text-cyan-200 focus:border-cyan-400 focus:outline-none"
                  />

                  <div className="inline-flex rounded-xl border border-zinc-800 bg-zinc-950 p-1 text-xs">
                    <button
                      type="button"
                      onClick={() => handleUnitChange('minutes')}
                      className={`rounded-lg px-3 py-1.5 font-semibold transition ${sessionUnit === 'minutes'
                          ? 'bg-cyan-500/20 text-cyan-200'
                          : 'text-zinc-400 hover:text-white'
                        }`}
                    >
                      {tr('Minutos', 'Minutes')}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleUnitChange('hours')}
                      className={`rounded-lg px-3 py-1.5 font-semibold transition ${sessionUnit === 'hours'
                          ? 'bg-cyan-500/20 text-cyan-200'
                          : 'text-zinc-400 hover:text-white'
                        }`}
                    >
                      {tr('Horas', 'Hours')}
                    </button>
                  </div>
                </div>
                <p className="text-[11px] text-zinc-400">
                  {tr('Valor efectivo guardado:', 'Effective saved value:')}{' '}
                  <strong className="font-mono text-cyan-300">
                    {sessionExpirationMinutes} {tr('minutos', 'minutes')}
                  </strong>{' '}
                  ({(sessionExpirationMinutes / 60).toFixed(1)} {tr('horas', 'hours')}).
                </p>
              </div>

              <div className="space-y-2 lg:col-span-6">
                <p className="text-xs font-semibold text-zinc-400">
                  {tr('Accesos rápidos recomendados', 'Recommended quick presets')}
                </p>
                <div className="flex flex-wrap gap-2">
                  {[
                    { label: tr('30 min', '30 min'), minutes: 30 },
                    { label: tr('2 horas (Defecto)', '2 hours (Default)'), minutes: 120 },
                    { label: tr('8 horas', '8 hours'), minutes: 480 },
                    { label: tr('24 horas', '24 hours'), minutes: 1440 },
                    { label: tr('7 días', '7 days'), minutes: 10080 },
                  ].map((preset) => (
                    <button
                      key={preset.minutes}
                      type="button"
                      onClick={() => syncSessionDurationInputs(preset.minutes)}
                      className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${sessionExpirationMinutes === preset.minutes
                          ? 'border-cyan-400/60 bg-cyan-500/20 text-cyan-200'
                          : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200'
                        }`}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </section>

          {/* OAuth 2.0 Google y Discord con Interruptores */}
          <section className="space-y-5 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-6">
            <div className="flex items-center gap-3 border-b border-zinc-800/80 pb-4">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-violet-500/30 bg-violet-500/15 text-violet-300">
                <KeyRound className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-white">
                  {tr(
                    'Autenticación Social (Google y Discord OAuth 2.0)',
                    'Social Authentication (Google & Discord OAuth 2.0)',
                  )}
                </h3>
                <p className="text-xs text-zinc-400">
                  {tr(
                    'Activa o desactiva cada proveedor para mostrarlo u ocultarlo automáticamente en Login y Registro. Si se desactiva, el servidor también bloqueará sus rutas OAuth.',
                    'Enable or disable each provider to automatically show or hide it on Login and Register. When disabled, the server will also block its OAuth routes.',
                  )}
                </p>
              </div>
            </div>

            <div className="grid gap-4 lg:grid-cols-2">
              {/* Google OAuth */}
              <div
                className={`space-y-4 rounded-xl border p-4 transition ${enableGoogleAuth
                    ? 'border-zinc-800 bg-zinc-950/75'
                    : 'border-zinc-800/60 bg-zinc-950/40 opacity-75'
                  }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <span className="text-sm font-bold text-white">Google OAuth 2.0</span>
                    <div className="mt-1">
                      <SecretStatusBadge
                        configured={
                          Boolean(googleClientId.trim()) && secretFlags.hasGoogleClientSecret
                        }
                      />
                    </div>
                  </div>

                  <button
                    type="button"
                    role="switch"
                    aria-checked={enableGoogleAuth}
                    onClick={() => setEnableGoogleAuth((prev) => !prev)}
                    className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-bold transition ${enableGoogleAuth
                        ? 'border-emerald-500/50 bg-emerald-500/20 text-emerald-200'
                        : 'border-zinc-700 bg-zinc-900 text-zinc-400'
                      }`}
                  >
                    <span
                      className={`h-2.5 w-2.5 rounded-full ${enableGoogleAuth
                          ? 'bg-emerald-500 dark:bg-emerald-400'
                          : 'bg-zinc-500 dark:bg-zinc-600'
                        }`}
                    />
                    {enableGoogleAuth ? t('common.enabled') : t('common.disabled')}
                  </button>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-medium text-zinc-300">`GOOGLE_CLIENT_ID`</label>
                  <input
                    type="text"
                    autoComplete="off"
                    value={googleClientId}
                    onChange={(e) => setGoogleClientId(e.target.value)}
                    placeholder="1234567890-xxxx.apps.googleusercontent.com"
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 font-mono text-xs text-zinc-100 placeholder:text-zinc-600 focus:border-violet-400 focus:outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-medium text-zinc-300">
                      `GOOGLE_CLIENT_SECRET`
                    </label>
                    <SecretStatusBadge configured={secretFlags.hasGoogleClientSecret} />
                  </div>
                  <input
                    type="password"
                    autoComplete="new-password"
                    value={googleClientSecret}
                    onChange={(e) => setGoogleClientSecret(e.target.value)}
                    placeholder={
                      secretFlags.hasGoogleClientSecret
                        ? tr(
                          '•••••••••••• (vacío para conservar el actual)',
                          '•••••••••••• (leave blank to keep current)',
                        )
                        : 'GOCSPX-...'
                    }
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 font-mono text-xs text-zinc-100 placeholder:text-zinc-600 focus:border-violet-400 focus:outline-none"
                  />
                </div>

                <p className="text-[11px] text-zinc-500">
                  Callback URI:{' '}
                  <code className="break-all text-zinc-400">
                    {backendOriginUrl}/api/auth/oauth/google/callback
                  </code>
                </p>
              </div>

              {/* Discord OAuth */}
              <div
                className={`space-y-4 rounded-xl border p-4 transition ${enableDiscordAuth
                    ? 'border-zinc-800 bg-zinc-950/75'
                    : 'border-zinc-800/60 bg-zinc-950/40 opacity-75'
                  }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <span className="text-sm font-bold text-white">Discord OAuth 2.0</span>
                    <div className="mt-1">
                      <SecretStatusBadge
                        configured={
                          Boolean(discordClientId.trim()) && secretFlags.hasDiscordClientSecret
                        }
                      />
                    </div>
                  </div>

                  <button
                    type="button"
                    role="switch"
                    aria-checked={enableDiscordAuth}
                    onClick={() => setEnableDiscordAuth((prev) => !prev)}
                    className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-bold transition ${enableDiscordAuth
                        ? 'border-emerald-500/50 bg-emerald-500/20 text-emerald-200'
                        : 'border-zinc-700 bg-zinc-900 text-zinc-400'
                      }`}
                  >
                    <span
                      className={`h-2.5 w-2.5 rounded-full ${enableDiscordAuth
                          ? 'bg-emerald-500 dark:bg-emerald-400'
                          : 'bg-zinc-500 dark:bg-zinc-600'
                        }`}
                    />
                    {enableDiscordAuth ? t('common.enabled') : t('common.disabled')}
                  </button>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-medium text-zinc-300">`DISCORD_CLIENT_ID`</label>
                  <input
                    type="text"
                    autoComplete="off"
                    value={discordClientId}
                    onChange={(e) => setDiscordClientId(e.target.value)}
                    placeholder="123456789012345678"
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 font-mono text-xs text-zinc-100 placeholder:text-zinc-600 focus:border-indigo-400 focus:outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-medium text-zinc-300">
                      `DISCORD_CLIENT_SECRET`
                    </label>
                    <SecretStatusBadge configured={secretFlags.hasDiscordClientSecret} />
                  </div>
                  <input
                    type="password"
                    autoComplete="new-password"
                    value={discordClientSecret}
                    onChange={(e) => setDiscordClientSecret(e.target.value)}
                    placeholder={
                      secretFlags.hasDiscordClientSecret
                        ? tr(
                          '•••••••••••• (vacío para conservar el actual)',
                          '•••••••••••• (leave blank to keep current)',
                        )
                        : tr('Secret de aplicación Discord', 'Discord application secret')
                    }
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 font-mono text-xs text-zinc-100 placeholder:text-zinc-600 focus:border-indigo-400 focus:outline-none"
                  />
                </div>

                <p className="text-[11px] text-zinc-500">
                  Callback URI:{' '}
                  <code className="break-all text-zinc-400">
                    {backendOriginUrl}/api/auth/oauth/discord/callback
                  </code>
                </p>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* =================================================================== */}
      {/* SUBSECCIÓN 3: Correo Electrónico (SMTP y Plantillas)                */}
      {/* =================================================================== */}
      {section === 'email' && (
        <section className="space-y-5 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-6">
          <div className="flex flex-col gap-3 border-b border-zinc-800/80 pb-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-cyan-500/30 bg-cyan-500/15 text-cyan-300">
                <Mail className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-white">
                  {tr(
                    'Correo Electrónico (SMTP y Notificaciones)',
                    'Email (SMTP & Notifications)',
                  )}
                </h3>
                <p className="text-xs text-zinc-400">
                  {tr(
                    'Usado para códigos de verificación, recuperación de contraseña, facturas y alertas de pagos en revisión.',
                    'Used for verification codes, password recovery, invoices, and pending payment review alerts.',
                  )}
                </p>
              </div>
            </div>

            <span
              className={`inline-flex w-fit items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-bold ${smtpHost.trim() && smtpUser.trim() && secretFlags.hasSmtpPass
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                  : 'border-amber-500/40 bg-amber-500/10 text-amber-200'
                }`}
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              {smtpHost.trim() && smtpUser.trim() && secretFlags.hasSmtpPass
                ? tr('SMTP Configurado', 'SMTP Configured')
                : tr('Pendiente / Respaldo .env', 'Pending / .env Fallback')}
            </span>
          </div>

          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-zinc-300">
                {tr('Servidor SMTP (`SMTP_HOST`)', 'SMTP Server (`SMTP_HOST`)')}
              </label>
              <input
                type="text"
                value={smtpHost}
                onChange={(e) => setSmtpHost(e.target.value)}
                placeholder="smtp.gmail.com / smtp.resend.com"
                className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-cyan-400 focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-zinc-300">
                {tr('Puerto (`SMTP_PORT`)', 'Port (`SMTP_PORT`)')}
              </label>
              <input
                type="number"
                min={1}
                max={65535}
                value={smtpPort}
                onChange={(e) => setSmtpPort(e.target.value)}
                placeholder="587"
                className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 font-mono text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-cyan-400 focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-zinc-300">
                {tr('Usuario (`SMTP_USER`)', 'Username (`SMTP_USER`)')}
              </label>
              <input
                type="text"
                autoComplete="off"
                value={smtpUser}
                onChange={(e) => setSmtpUser(e.target.value)}
                placeholder={tr('usuario@tudominio.com', 'user@yourdomain.com')}
                className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-cyan-400 focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-semibold text-zinc-300">
                  {tr('Contraseña (`SMTP_PASS`)', 'Password (`SMTP_PASS`)')}
                </label>
                <SecretStatusBadge configured={secretFlags.hasSmtpPass} />
              </div>
              <input
                type="password"
                autoComplete="new-password"
                value={smtpPass}
                onChange={(e) => setSmtpPass(e.target.value)}
                placeholder={
                  secretFlags.hasSmtpPass
                    ? tr(
                      '•••••••••••• (vacío para conservar la actual)',
                      '•••••••••••• (leave blank to keep current)',
                    )
                    : tr('Ingresa la contraseña o App Password', 'Enter password or App Password')
                }
                className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-cyan-400 focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-zinc-300">
                {tr('Remitente (`SMTP_FROM`)', 'Sender (`SMTP_FROM`)')}
              </label>
              <input
                type="text"
                value={smtpFrom}
                onChange={(e) => setSmtpFrom(e.target.value)}
                placeholder={tr(
                  'TikSync <no-reply@tudominio.com>',
                  'TikSync <no-reply@yourdomain.com>',
                )}
                className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-cyan-400 focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label className="flex items-center gap-1.5 text-xs font-semibold text-zinc-300">
                <Bell className="h-3.5 w-3.5 text-amber-400" />
                {tr('Correo Admin para avisos de pagos', 'Admin email for payment alerts')}
              </label>
              <input
                type="email"
                value={adminNotificationEmail}
                onChange={(e) => setAdminNotificationEmail(e.target.value)}
                placeholder={tr('pagos-admin@tudominio.com', 'billing-admin@yourdomain.com')}
                className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-amber-400 focus:outline-none"
              />
            </div>
          </div>

          <div className="flex flex-col gap-3 rounded-xl border border-amber-500/25 bg-amber-500/5 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-amber-500/35 bg-amber-500/15 text-amber-300">
                <CalendarClock className="h-4 w-4" />
              </div>
              <div>
                <label htmlFor="trial-warning-days" className="text-xs font-bold text-white">
                  {tr(
                    'Anticipación del Aviso de Vencimiento de Prueba Gratuita',
                    'Free Trial Expiration Warning Lead Time',
                  )}
                </label>
                <p className="mt-0.5 text-xs text-zinc-400">
                  {tr(
                    'Enviar aviso de vencimiento de prueba con',
                    'Send trial expiration warning',
                  )}{' '}
                  <strong className="text-amber-300">
                    {trialWarningDaysBefore || '2'} {tr('día(s)', 'day(s)')}
                  </strong>{' '}
                  {tr(
                    'de anticipación antes de que expire la prueba gratuita.',
                    'in advance before the free trial expires.',
                  )}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <input
                id="trial-warning-days"
                type="number"
                min={1}
                max={30}
                value={trialWarningDaysBefore}
                onChange={(e) => setTrialWarningDaysBefore(e.target.value)}
                className="w-20 rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-center font-mono text-sm font-bold text-amber-200 focus:border-amber-400 focus:outline-none"
              />
              <span className="text-xs font-semibold text-zinc-400">
                {tr('días antes', 'days before')}
              </span>
            </div>
          </div>

          <label className="flex w-fit cursor-pointer items-center gap-2 text-xs text-zinc-300">
            <input
              type="checkbox"
              checked={smtpSecure}
              onChange={(e) => setSmtpSecure(e.target.checked)}
              className="h-4 w-4 rounded accent-cyan-400"
            />
            {tr(
              'Usar conexión segura directa SSL/TLS (activar para puerto 465; desactivar para STARTTLS 587)',
              'Use direct SSL/TLS secure connection (enable for port 465; disable for STARTTLS 587)',
            )}
          </label>

          <div className="flex flex-col gap-3 rounded-xl border border-zinc-800 bg-zinc-950/80 p-4 sm:flex-row sm:items-end">
            <div className="flex-1 space-y-1">
              <label className="text-xs font-semibold text-zinc-300">
                {tr(
                  'Destinatario de prueba (guarda primero si cambiaste credenciales)',
                  'Test recipient (save first if you changed credentials)',
                )}
              </label>
              <input
                type="email"
                value={testEmailRecipient}
                onChange={(e) => setTestEmailRecipient(e.target.value)}
                placeholder={
                  adminNotificationEmail ||
                  currentUser?.email ||
                  tr('tu-correo@dominio.com', 'your-email@domain.com')
                }
                className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-600 focus:border-cyan-400 focus:outline-none"
              />
            </div>
            <button
              type="button"
              disabled={isTestingEmail}
              onClick={() => void handleTestEmail()}
              className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl border border-cyan-500/40 bg-cyan-500/15 px-4 py-2 text-xs font-bold text-cyan-200 transition hover:bg-cyan-500/25 disabled:opacity-50"
            >
              {isTestingEmail ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
              {tr('Probar envío de correo', 'Send test email')}
            </button>
          </div>

          <AdminEmailTemplatesSection />
        </section>
      )}

      {/* =================================================================== */}
      {/* SUBSECCIÓN 4: Conexión TikTok Live (Euler Stream)                   */}
      {/* =================================================================== */}
      {section === 'tiktok' && (
        <section className="space-y-5 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-6">
          <div className="flex flex-col gap-3 border-b border-zinc-800/80 pb-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-fuchsia-500/30 bg-fuchsia-500/15 text-fuchsia-300">
                <Radio className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-white">
                  {tr(
                    'Conexión TikTok Live (Euler Stream)',
                    'TikTok Live Connection (Euler Stream)',
                  )}
                </h3>
                <p className="text-xs text-zinc-400">
                  {tr(
                    'Las credenciales guardadas aquí se aplican en tiempo real al conectar transmisiones en vivo y sincronizar regalos, con respaldo en variables de entorno.',
                    'Credentials saved here apply dynamically when connecting livestreams and syncing gifts, with environment variables as fallback.',
                  )}
                </p>
              </div>
            </div>

            <span
              className={`inline-flex w-fit items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-bold ${
                secretFlags.hasTiktokSignApiKey && !clearTiktokSignApiKey
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                  : 'border-zinc-700 bg-zinc-950 text-zinc-400'
              }`}
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              {secretFlags.hasTiktokSignApiKey && !clearTiktokSignApiKey
                ? tr('Configurada', 'Configured')
                : tr('Sin configurar', 'Not configured')}
            </span>
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            {/* Euler Stream Sign API Key */}
            <div className="space-y-2.5 rounded-xl border border-zinc-800 bg-zinc-950/75 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-semibold text-zinc-200">
                  {tr('Euler Stream Sign API Key', 'Euler Stream Sign API Key')} (
                  <code className="text-fuchsia-300">SIGN_API_KEY</code>)
                </label>

                <div className="flex items-center gap-2">
                  {clearTiktokSignApiKey ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/40 bg-rose-500/15 px-2 py-0.5 text-[10px] font-bold text-rose-300">
                      {tr('Se eliminará al guardar', 'Will clear on save')}
                    </span>
                  ) : secretFlags.hasTiktokSignApiKey ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                      <Lock className="h-2.5 w-2.5" />
                      {tr('Configurada', 'Configured')}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-full border border-zinc-700 bg-zinc-800/80 px-2 py-0.5 text-[10px] font-semibold text-zinc-400">
                      {tr('Sin configurar', 'Not configured')}
                    </span>
                  )}

                  {secretFlags.hasTiktokSignApiKey && (
                    <button
                      type="button"
                      onClick={() => {
                        setClearTiktokSignApiKey((prev) => !prev);
                        setTiktokSignApiKey('');
                      }}
                      className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[10px] font-semibold transition ${
                        clearTiktokSignApiKey
                          ? 'border-zinc-700 bg-zinc-900 text-zinc-300 hover:text-white'
                          : 'border-rose-500/30 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20'
                      }`}
                    >
                      {clearTiktokSignApiKey ? (
                        <>
                          <RotateCcw className="h-2.5 w-2.5" />
                          {tr('Deshacer', 'Undo')}
                        </>
                      ) : (
                        <>
                          <Trash2 className="h-2.5 w-2.5" />
                          {tr('Limpiar', 'Clear')}
                        </>
                      )}
                    </button>
                  )}
                </div>
              </div>

              <input
                type="password"
                autoComplete="new-password"
                value={tiktokSignApiKey}
                onChange={(e) => {
                  setTiktokSignApiKey(e.target.value);
                  if (e.target.value.trim().length > 0 && clearTiktokSignApiKey) {
                    setClearTiktokSignApiKey(false);
                  }
                }}
                placeholder={
                  secretFlags.hasTiktokSignApiKey && !clearTiktokSignApiKey
                    ? tr(
                        '•••••••••••• (vacío para conservar la actual)',
                        '•••••••••••• (leave blank to keep current)',
                      )
                    : tr(
                        'Pega aquí tu API Key de Euler Stream',
                        'Paste your Euler Stream API Key here',
                      )
                }
                className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 font-mono text-xs text-zinc-100 placeholder:text-zinc-600 focus:border-fuchsia-400 focus:outline-none"
              />

              <p className="text-[11px] leading-relaxed text-zinc-400">
                {tr(
                  'Firma las peticiones a TikTok Live sin restricciones de plan compartido. Puedes obtener tu clave gratuita en ',
                  'Signs TikTok Live requests without shared plan limits. You can get a free key at ',
                )}
                <a
                  href="https://www.eulerstream.com"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-0.5 font-semibold text-cyan-300 underline decoration-cyan-400/50 underline-offset-2 hover:text-cyan-200"
                >
                  eulerstream.com
                  <ExternalLink className="h-3 w-3" />
                </a>
                .
              </p>
            </div>

            {/* TikTok Session ID (+18) */}
            <div className="space-y-2.5 rounded-xl border border-zinc-800 bg-zinc-950/75 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-semibold text-zinc-200">
                  {tr(
                    'TikTok Session ID',
                    'TikTok Session ID',
                  )}{' '}
                  (
                  <code className="text-cyan-300">sessionId</code> —{' '}
                  {tr('Opcional para directos +18', 'Optional for 18+ lives')})
                </label>

                <div className="flex items-center gap-2">
                  {clearTiktokSessionId ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/40 bg-rose-500/15 px-2 py-0.5 text-[10px] font-bold text-rose-300">
                      {tr('Se eliminará al guardar', 'Will clear on save')}
                    </span>
                  ) : secretFlags.hasTiktokSessionId ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                      <Lock className="h-2.5 w-2.5" />
                      {tr('Configurada', 'Configured')}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-full border border-zinc-700 bg-zinc-800/80 px-2 py-0.5 text-[10px] font-semibold text-zinc-400">
                      {tr('Sin configurar', 'Not configured')}
                    </span>
                  )}

                  {secretFlags.hasTiktokSessionId && (
                    <button
                      type="button"
                      onClick={() => {
                        setClearTiktokSessionId((prev) => !prev);
                        setTiktokSessionId('');
                      }}
                      className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[10px] font-semibold transition ${
                        clearTiktokSessionId
                          ? 'border-zinc-700 bg-zinc-900 text-zinc-300 hover:text-white'
                          : 'border-rose-500/30 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20'
                      }`}
                    >
                      {clearTiktokSessionId ? (
                        <>
                          <RotateCcw className="h-2.5 w-2.5" />
                          {tr('Deshacer', 'Undo')}
                        </>
                      ) : (
                        <>
                          <Trash2 className="h-2.5 w-2.5" />
                          {tr('Limpiar', 'Clear')}
                        </>
                      )}
                    </button>
                  )}
                </div>
              </div>

              <input
                type="password"
                autoComplete="new-password"
                value={tiktokSessionId}
                onChange={(e) => {
                  setTiktokSessionId(e.target.value);
                  if (e.target.value.trim().length > 0 && clearTiktokSessionId) {
                    setClearTiktokSessionId(false);
                  }
                }}
                placeholder={
                  secretFlags.hasTiktokSessionId && !clearTiktokSessionId
                    ? tr(
                        '•••••••••••• (vacío para conservar el actual)',
                        '•••••••••••• (leave blank to keep current)',
                      )
                    : tr(
                        'Opcional: pega el valor de la cookie sessionid de TikTok',
                        'Optional: paste the TikTok sessionid cookie value',
                      )
                }
                className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 font-mono text-xs text-zinc-100 placeholder:text-zinc-600 focus:border-cyan-400 focus:outline-none"
              />

              <p className="text-[11px] leading-relaxed text-zinc-400">
                {tr(
                  'Cookie de respaldo opcional para permitir conectar transmisiones de TikTok Live marcadas con restricción de edad (+18). Nunca se expone en el frontend.',
                  'Optional fallback cookie to allow connecting to age-restricted (+18) TikTok livestreams. Never exposed to the frontend.',
                )}
              </p>
            </div>
          </div>
        </section>
      )}

      {/* =================================================================== */}
      {/* SUBSECCIÓN 5: Integración Roblox (Open Cloud)                       */}
      {/* =================================================================== */}
      {section === 'roblox' && (
        <section className="space-y-5 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-6">
          <div className="flex flex-col gap-3 border-b border-zinc-800/80 pb-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/15 text-emerald-300">
                <CloudUpload className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-white">
                  {tr(
                    'Integración Roblox Open Cloud (Imágenes Automáticas)',
                    'Roblox Open Cloud Integration (Automatic Images)',
                  )}
                </h3>
                <p className="text-xs text-zinc-400">
                  {tr(
                    'Al pulsar "Sincronizar" en el Catálogo de Regalos, TikSync convierte las imágenes de TikTok a PNG y las sube automáticamente a tu cuenta o grupo de Roblox como',
                    'When you click "Sync" in the Gift Catalog, TikSync converts TikTok images to PNG and automatically uploads them to your Roblox account or group as',
                  )}{' '}
                  <code className="text-emerald-300">rbxassetid://...</code>.
                </p>
              </div>
            </div>

            <span
              className={`inline-flex w-fit items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-bold ${secretFlags.hasRobloxOpenCloudKey && robloxCreatorId.trim()
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                  : 'border-zinc-700 bg-zinc-950 text-zinc-400'
                }`}
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              {secretFlags.hasRobloxOpenCloudKey && robloxCreatorId.trim()
                ? tr('Open Cloud Configurado', 'Open Cloud Configured')
                : tr('Sin configurar', 'Not configured')}
            </span>
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            <div className="space-y-1.5 md:col-span-3 lg:col-span-1">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-semibold text-zinc-300">
                  {tr('Clave API Open Cloud', 'Open Cloud API Key')} (
                  <code className="text-emerald-300">robloxOpenCloudKey</code>)
                </label>
                <SecretStatusBadge configured={secretFlags.hasRobloxOpenCloudKey} />
              </div>
              <input
                type="password"
                autoComplete="new-password"
                value={robloxOpenCloudKey}
                onChange={(e) => setRobloxOpenCloudKey(e.target.value)}
                placeholder={
                  secretFlags.hasRobloxOpenCloudKey
                    ? tr(
                      '•••••••••••• (vacío para conservar la actual)',
                      '•••••••••••• (leave blank to keep current)',
                    )
                    : tr(
                      'Pega aquí tu API Key de Roblox Open Cloud',
                      'Paste your Roblox Open Cloud API Key here',
                    )
                }
                className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 font-mono text-xs text-zinc-100 placeholder:text-zinc-600 focus:border-emerald-400 focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-zinc-300">
                {tr('Tipo de Creador en Roblox', 'Roblox Creator Type')}
              </label>
              <select
                value={robloxCreatorType}
                onChange={(e) => setRobloxCreatorType(e.target.value as RobloxCreatorType)}
                className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 focus:border-emerald-400 focus:outline-none"
              >
                <option value="USER">{tr('Usuario (USER)', 'User (USER)')}</option>
                <option value="GROUP">{tr('Grupo (GROUP)', 'Group (GROUP)')}</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-zinc-300">
                {robloxCreatorType === 'GROUP'
                  ? tr('ID Numérico del Grupo', 'Numeric Group ID')
                  : tr('ID Numérico del Usuario', 'Numeric User ID')}
              </label>
              <input
                type="text"
                inputMode="numeric"
                autoComplete="off"
                value={robloxCreatorId}
                onChange={(e) => setRobloxCreatorId(e.target.value.replace(/[^\d]/g, ''))}
                placeholder={
                  robloxCreatorType === 'GROUP'
                    ? tr('Ej: 34567890', 'e.g. 34567890')
                    : tr('Ej: 123456789', 'e.g. 123456789')
                }
                className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 font-mono text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-emerald-400 focus:outline-none"
              />
            </div>
          </div>

          <p className="text-[11px] text-zinc-500">
            {tr(
              'Crea tu clave en Roblox Creator Hub → Open Cloud → API Keys habilitando el sistema',
              'Create your key in Roblox Creator Hub → Open Cloud → API Keys by enabling the',
            )}{' '}
            <strong className="text-zinc-300">Assets API</strong>{' '}
            {tr('con permisos de lectura y escritura', 'system with read and write permissions')} (
            <code className="text-zinc-400">asset:read</code>,{' '}
            <code className="text-zinc-400">asset:write</code>).
          </p>
        </section>
      )}

      {/* =================================================================== */}
      {/* SUBSECCIÓN 5: Pasarelas y Webhooks                                  */}
      {/* =================================================================== */}
      {section === 'payments' && (
        <div className="space-y-6">
          <section className="space-y-5 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-6">
            <div className="flex flex-col gap-3 border-b border-zinc-800/80 pb-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-amber-500/30 bg-amber-500/15 text-amber-300">
                  <CreditCard className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-white">
                    {tr(
                      'Pasarelas de Pago (PayPal y Binance Pay)',
                      'Payment Gateways (PayPal & Binance Pay)',
                    )}
                  </h3>
                  <p className="text-xs text-zinc-400">
                    {tr(
                      'Credenciales blindadas para cobros directos y activación automática de planes.',
                      'Secured credentials for direct payments and automatic plan activation.',
                    )}
                  </p>
                </div>
              </div>

              <span className="inline-flex w-fit items-center gap-1.5 rounded-full border border-zinc-700 bg-zinc-950 px-3 py-1 text-[11px] font-semibold text-zinc-300">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                {tr('Secretos protegidos en servidor', 'Secrets protected on server')}
              </span>
            </div>

            <div className="grid gap-4 lg:grid-cols-2">
              <div className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-950/75 p-4">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold text-sky-300">PayPal REST API</span>
                  <select
                    value={paypalMode}
                    onChange={(e) => setPaypalMode(e.target.value as PayPalMode)}
                    className="rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-[11px] font-bold text-zinc-100 focus:border-sky-400 focus:outline-none"
                  >
                    <option value="SANDBOX">
                      {tr('Modo: SANDBOX (Pruebas)', 'Mode: SANDBOX (Testing)')}
                    </option>
                    <option value="LIVE">
                      {tr('Modo: LIVE (Producción)', 'Mode: LIVE (Production)')}
                    </option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-medium text-zinc-300">`PAYPAL_CLIENT_ID`</label>
                  <input
                    type="text"
                    autoComplete="off"
                    value={paypalClientId}
                    onChange={(e) => setPaypalClientId(e.target.value)}
                    placeholder="AeA1QIZXiflr..."
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 font-mono text-xs text-zinc-100 placeholder:text-zinc-600 focus:border-sky-400 focus:outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-medium text-zinc-300">
                      `PAYPAL_CLIENT_SECRET`
                    </label>
                    <SecretStatusBadge configured={secretFlags.hasPaypalClientSecret} />
                  </div>
                  <input
                    type="password"
                    autoComplete="new-password"
                    value={paypalClientSecret}
                    onChange={(e) => setPaypalClientSecret(e.target.value)}
                    placeholder={
                      secretFlags.hasPaypalClientSecret
                        ? tr(
                          '•••••••••••• (vacío para conservar el actual)',
                          '•••••••••••• (leave blank to keep current)',
                        )
                        : tr('Secret de aplicación PayPal', 'PayPal application secret')
                    }
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 font-mono text-xs text-zinc-100 placeholder:text-zinc-600 focus:border-sky-400 focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-950/75 p-4">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold text-amber-300">Binance Pay Merchant API</span>
                  <SecretStatusBadge
                    configured={
                      Boolean(binancePayApiKey.trim()) && secretFlags.hasBinancePaySecretKey
                    }
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-medium text-zinc-300">`BINANCE_PAY_API_KEY`</label>
                  <input
                    type="text"
                    autoComplete="off"
                    value={binancePayApiKey}
                    onChange={(e) => setBinancePayApiKey(e.target.value)}
                    placeholder={tr('API Key de Binance Merchant', 'Binance Merchant API Key')}
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 font-mono text-xs text-zinc-100 placeholder:text-zinc-600 focus:border-amber-400 focus:outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-medium text-zinc-300">
                      `BINANCE_PAY_SECRET_KEY`
                    </label>
                    <SecretStatusBadge configured={secretFlags.hasBinancePaySecretKey} />
                  </div>
                  <input
                    type="password"
                    autoComplete="new-password"
                    value={binancePaySecretKey}
                    onChange={(e) => setBinancePaySecretKey(e.target.value)}
                    placeholder={
                      secretFlags.hasBinancePaySecretKey
                        ? tr(
                          '•••••••••••• (vacío para conservar el actual)',
                          '•••••••••••• (leave blank to keep current)',
                        )
                        : tr('Secret Key de Binance Pay', 'Binance Pay Secret Key')
                    }
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 font-mono text-xs text-zinc-100 placeholder:text-zinc-600 focus:border-amber-400 focus:outline-none"
                  />
                </div>
              </div>
            </div>
          </section>

          {/* Endpoints de Webhooks para configurar en PayPal / Binance Merchant */}
          <section className="space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-6">
            <div className="flex items-center gap-3 border-b border-zinc-800/80 pb-4">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-cyan-500/30 bg-cyan-500/15 text-cyan-300">
                <Webhook className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-white">
                  {tr('Rutas de Webhooks Automáticos', 'Automatic Webhook Endpoints')}
                </h3>
                <p className="text-xs text-zinc-400">
                  {tr(
                    'Registra estas URLs en los paneles de desarrollador de PayPal y Binance Pay para conciliación automática en tiempo real.',
                    'Register these URLs in the PayPal and Binance Pay developer portals for real-time automatic reconciliation.',
                  )}
                </p>
              </div>
            </div>

            <div className="grid gap-3 md:grid-cols-2">
              {[
                {
                  key: 'paypal',
                  label: tr('Webhook PayPal', 'PayPal Webhook'),
                  path: '/api/webhooks/paypal',
                },
                {
                  key: 'binance',
                  label: tr('Webhook Binance Pay', 'Binance Pay Webhook'),
                  path: '/api/webhooks/binance-pay',
                },
              ].map((wh) => {
                const fullUrl = `${backendOriginUrl}${wh.path}`;
                return (
                  <div
                    key={wh.key}
                    className="flex items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-950/80 px-3.5 py-3"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-white">{wh.label}</p>
                      <p className="truncate font-mono text-[11px] text-cyan-300">{fullUrl}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleCopyWebhook(wh.key, fullUrl)}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-[11px] font-semibold text-zinc-200 hover:border-cyan-400/50 hover:text-white"
                    >
                      {copiedWebhook === wh.key ? (
                        <Check className="h-3.5 w-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      {copiedWebhook === wh.key ? t('common.copied') : t('common.copy')}
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      )}
    </form>
  );
}
