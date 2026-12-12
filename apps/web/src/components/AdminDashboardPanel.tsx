import { useCallback, useEffect, useState } from 'react';
import type { AdminDashboardStats } from '@tiksync/shared';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Bug,
  CalendarClock,
  CheckCircle2,
  Clock,
  Crown,
  DollarSign,
  Eye,
  Flame,
  Gamepad2,
  Gift,
  Lightbulb,
  Loader2,
  MessageSquareWarning,
  Radio,
  Receipt,
  RefreshCw,
  Shield,
  Sparkles,
  TrendingUp,
  UserPlus,
  Users,
  Wifi,
  Zap,
} from 'lucide-react';
import { useTranslation } from '../i18n';
import { api } from '../lib/api';
import { useTikSyncStore } from '../store/useTikSyncStore';

export interface AdminDashboardPanelProps {
  onNavigateTab: (tabId: string) => void;
  onSyncBadges?: (badges: { openFeedback: number; pendingPayments: number }) => void;
}

function formatCurrency(amount: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

function formatDateShort(iso: string, locale: string): string {
  try {
    return new Date(iso).toLocaleDateString(locale, {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return iso;
  }
}

function formatTimeAgo(iso: string, isEn: boolean): string {
  try {
    const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
    if (diffSec < 60) return isEn ? `${diffSec}s ago` : `hace ${diffSec}s`;
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return isEn ? `${diffMin}m ago` : `hace ${diffMin}m`;
    const diffHrs = Math.floor(diffMin / 60);
    if (diffHrs < 24) return isEn ? `${diffHrs}h ago` : `hace ${diffHrs}h`;
    const diffDays = Math.floor(diffHrs / 24);
    return isEn ? `${diffDays}d ago` : `hace ${diffDays}d`;
  } catch {
    return '';
  }
}

export function AdminDashboardPanel({
  onNavigateTab,
  onSyncBadges,
}: AdminDashboardPanelProps) {
  const { t, tr, locale, language } = useTranslation();
  const isEn = language === 'en';
  const pushToast = useTikSyncStore((s) => s.pushToast);

  const [stats, setStats] = useState<AdminDashboardStats | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const loadStats = useCallback(
    async (silent = false) => {
      if (silent) {
        setIsRefreshing(true);
      } else {
        setIsLoading(true);
      }
      try {
        const data = await api.adminGetDashboardStats();
        setStats(data);
        onSyncBadges?.({
          openFeedback: data.supportAndRecent.openFeedbackCount,
          pendingPayments: data.finance.pendingPaymentsCount,
        });
      } catch (err: unknown) {
        if (!silent) {
          const msg = err instanceof Error ? err.message : t('adminDash.loadError');
          pushToast('error', msg);
        }
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [onSyncBadges, pushToast, t],
  );

  useEffect(() => {
    void loadStats(false);
    const interval = window.setInterval(() => {
      void loadStats(true);
    }, 30_000);
    return () => window.clearInterval(interval);
  }, [loadStats]);

  if (isLoading && !stats) {
    return (
      <div className="flex h-80 flex-col items-center justify-center gap-3 text-zinc-400">
        <Loader2 className="h-8 w-8 animate-spin text-fuchsia-400" />
        <p className="text-sm">
          {tr('Consolidando métricas ejecutivas de TikSync...', 'Consolidating TikSync executive metrics...')}
        </p>
      </div>
    );
  }

  if (!stats) {
    return (
      <div className="rounded-2xl border border-dashed border-zinc-800 bg-zinc-900/40 p-10 text-center">
        <p className="text-sm text-zinc-400">{t('adminDash.loadError')}</p>
        <button
          type="button"
          onClick={() => void loadStats(false)}
          className="mt-3 inline-flex items-center gap-2 rounded-xl bg-fuchsia-600 px-4 py-2 text-xs font-semibold text-white hover:bg-fuchsia-500"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          {t('common.retry')}
        </button>
      </div>
    );
  }

  const maxGameEvents = Math.max(1, ...stats.activity.topGames.map((g) => g.eventsCount));
  const maxActionCount = Math.max(1, ...stats.activity.topActions.map((a) => a.count));

  return (
    <div className="space-y-6">
      {/* Cabecera Ejecutiva */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-2xl font-bold tracking-tight text-white">{t('adminDash.title')}</h2>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-bold text-emerald-300">
              <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
              {tr('En Tiempo Real', 'Real-Time')}
            </span>
          </div>
          <p className="mt-0.5 text-sm text-zinc-400">
            {t('adminDash.subtitle')}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-[11px] text-zinc-500">
            {tr('Actualizado', 'Updated')} {new Date(stats.generatedAt).toLocaleTimeString(locale)}
          </span>
          <button
            type="button"
            disabled={isRefreshing}
            onClick={() => void loadStats(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900 px-3.5 py-2 text-xs font-semibold text-zinc-200 transition hover:border-cyan-500/40 hover:bg-zinc-800 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin text-cyan-300' : ''}`} />
            {t('common.refresh')}
          </button>
        </div>
      </div>

      {/* KPI CARDS SUPERIORES */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-cyan-500/30 bg-gradient-to-br from-cyan-500/10 via-zinc-900/90 to-zinc-950 p-5 shadow-lg shadow-cyan-950/10">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold tracking-wide text-cyan-300 uppercase">
              {t('adminDash.livePulse')}
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-cyan-500/30 bg-cyan-500/15 text-cyan-300">
              <Radio className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-3xl font-extrabold text-white">
              {stats.realtime.liveStreamersCount}
            </span>
            <span className="text-xs font-medium text-zinc-400">
              {tr('streamers en TikTok Live', 'streamers on TikTok Live')}
            </span>
          </div>
          <div className="mt-3 flex items-center justify-between border-t border-zinc-800/80 pt-2.5 text-xs">
            <span className="inline-flex items-center gap-1.5 text-zinc-400">
              <Wifi className="h-3.5 w-3.5 text-emerald-400" />
              {tr('Conectados web', 'Web connected')}
            </span>
            <span className="font-bold text-emerald-300">
              {stats.realtime.uniqueConnectedUsersCount} {tr('usuarios', 'users')} (
              {stats.realtime.connectedSocketsCount} sockets)
            </span>
          </div>
        </div>

        <div className="rounded-2xl border border-fuchsia-500/30 bg-gradient-to-br from-fuchsia-500/10 via-zinc-900/90 to-zinc-950 p-5 shadow-lg shadow-fuchsia-950/10">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold tracking-wide text-fuchsia-300 uppercase">
              {t('adminDash.usersTotal')}
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-fuchsia-500/30 bg-fuchsia-500/15 text-fuchsia-300">
              <Users className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-3xl font-extrabold text-white">{stats.users.total}</span>
            <span className="text-xs font-medium text-zinc-400">
              ({stats.users.activeCount} {tr('activos', 'active')})
            </span>
          </div>
          <div className="mt-3 flex items-center justify-between border-t border-zinc-800/80 pt-2.5 text-xs">
            <span className="inline-flex items-center gap-1 text-emerald-300 font-semibold">
              <UserPlus className="h-3.5 w-3.5" />+{stats.users.newToday} {tr('hoy', 'today')}
            </span>
            <span className="text-zinc-400">
              +{stats.users.newLast7Days} {tr('últimos 7 días', 'last 7 days')}
            </span>
          </div>
        </div>

        <div className="rounded-2xl border border-emerald-500/30 bg-gradient-to-br from-emerald-500/10 via-zinc-900/90 to-zinc-950 p-5 shadow-lg shadow-emerald-950/10">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold tracking-wide text-emerald-300 uppercase">
              {t('adminDash.monthlyRevenue')}
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/15 text-emerald-300">
              <DollarSign className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-3xl font-extrabold text-white">
              {formatCurrency(stats.finance.revenueThisMonth)}
            </span>
            <span className="text-xs text-zinc-400">
              ({stats.finance.approvedPaymentsThisMonth} {tr('pagos', 'payments')})
            </span>
          </div>
          <div className="mt-3 flex items-center justify-between border-t border-zinc-800/80 pt-2.5 text-xs">
            <span className="text-zinc-400">{tr('Histórico total', 'All-time total')}</span>
            <span className="font-bold text-emerald-300">
              {formatCurrency(stats.finance.revenueTotal)}
            </span>
          </div>
        </div>

        <div className="rounded-2xl border border-violet-500/30 bg-gradient-to-br from-violet-500/10 via-zinc-900/90 to-zinc-950 p-5 shadow-lg shadow-violet-950/10">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold tracking-wide text-violet-300 uppercase">
              {tr('Eventos Procesados', 'Processed Events')}
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-violet-500/30 bg-violet-500/15 text-violet-300">
              <Zap className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-3xl font-extrabold text-white">
              {stats.activity.eventsLast24h.toLocaleString()}
            </span>
            <span className="text-xs font-medium text-zinc-400">{tr('últimas 24h', 'last 24h')}</span>
          </div>
          <div className="mt-3 flex items-center justify-between border-t border-zinc-800/80 pt-2.5 text-xs">
            <span className="text-zinc-400">{tr('Total histórico', 'All-time total')}</span>
            <span className="font-bold text-violet-300">
              {stats.activity.eventsTotal.toLocaleString()} {tr('acciones', 'actions')}
            </span>
          </div>
        </div>
      </div>

      {/* ACCESO RÁPIDO A PAGOS PENDIENTES */}
      <div
        className={`rounded-2xl border p-5 transition ${
          stats.finance.pendingPaymentsCount > 0
            ? 'border-amber-500/50 bg-gradient-to-r from-amber-500/15 via-zinc-900/90 to-zinc-900/70'
            : 'border-zinc-800 bg-zinc-900/50'
        }`}
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border ${
                stats.finance.pendingPaymentsCount > 0
                  ? 'border-amber-500/40 bg-amber-500/20 text-amber-300'
                  : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
              }`}
            >
              <Receipt className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-bold text-white">
                  {tr('Pagos Pendientes de Aprobación', 'Payments Pending Approval')}
                </h3>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-extrabold ${
                    stats.finance.pendingPaymentsCount > 0
                      ? 'bg-amber-500/25 text-amber-200'
                      : 'bg-emerald-500/20 text-emerald-300'
                  }`}
                >
                  {stats.finance.pendingPaymentsCount}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-zinc-400">
                {stats.finance.pendingPaymentsCount > 0
                  ? tr(
                      'Comprobantes manuales (Binance Pay, Zelle, Pago Móvil) esperando validación del Administrador.',
                      'Manual receipts waiting for Administrator approval.',
                    )
                  : tr(
                      'Todo al día. No hay pagos manuales pendientes de revisión.',
                      'All caught up. No manual payments pending review.',
                    )}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigateTab('subscriptions')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition ${
              stats.finance.pendingPaymentsCount > 0
                ? 'bg-amber-500 text-white hover:bg-amber-600 tiksync-on-solid'
                : 'border border-zinc-700 bg-zinc-900 text-zinc-200 hover:bg-zinc-800'
            }`}
          >
            {tr('Revisar Comprobantes', 'Review Receipts')}
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        {stats.finance.pendingPayments.length > 0 && (
          <div className="mt-4 overflow-x-auto rounded-xl border border-zinc-800/80 bg-zinc-950/70">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-zinc-800 text-[11px] text-zinc-500 uppercase">
                  <th className="px-3.5 py-2.5 font-semibold">{tr('Usuario', 'User')}</th>
                  <th className="px-3.5 py-2.5 font-semibold">Plan</th>
                  <th className="px-3.5 py-2.5 font-semibold">{tr('Método', 'Method')}</th>
                  <th className="px-3.5 py-2.5 font-semibold">{tr('Referencia', 'Reference')}</th>
                  <th className="px-3.5 py-2.5 font-semibold text-right">{tr('Monto', 'Amount')}</th>
                  <th className="px-3.5 py-2.5 font-semibold text-right">{t('common.date')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70">
                {stats.finance.pendingPayments.slice(0, 5).map((p) => (
                  <tr key={p.id} className="hover:bg-zinc-900/60">
                    <td className="px-3.5 py-2.5">
                      <p className="font-semibold text-white">@{p.username}</p>
                      <p className="text-[11px] text-zinc-500">{p.email}</p>
                    </td>
                    <td className="px-3.5 py-2.5 font-medium text-fuchsia-300">{p.planName}</td>
                    <td className="px-3.5 py-2.5 text-zinc-300">
                      {p.paymentMethodName ?? p.providerType ?? 'Manual'}
                    </td>
                    <td className="px-3.5 py-2.5 font-mono text-[11px] text-cyan-300">
                      {p.paymentReference || tr('Sin ref.', 'No ref.')}
                    </td>
                    <td className="px-3.5 py-2.5 text-right font-bold text-amber-300">
                      {formatCurrency(p.amountPaid)}
                    </td>
                    <td className="px-3.5 py-2.5 text-right text-zinc-400">
                      {formatTimeAgo(p.createdAt, isEn)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* FILA 2: Streamers en Vivo + Planes Activos */}
      <div className="grid gap-5 lg:grid-cols-12">
        <section className="flex flex-col space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5 lg:col-span-7">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-cyan-500/30 bg-cyan-500/15 text-cyan-300">
                <Activity className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-white">
                  {t('adminDash.liveStreamersList')} ({stats.realtime.liveStreamersCount})
                </h3>
                <p className="text-[11px] text-zinc-400">
                  {tr(
                    'Sesiones activas de TikTok Live conectadas a juegos interactivos en este instante.',
                    'Active TikTok Live sessions connected to interactive games right now.',
                  )}
                </p>
              </div>
            </div>
          </div>

          {stats.realtime.liveStreamers.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-zinc-800 bg-zinc-950/40 py-10 text-center">
              <Radio className="h-8 w-8 text-zinc-600" />
              <p className="mt-2 text-xs font-medium text-zinc-400">
                {t('adminDash.noLiveStreamers')}
              </p>
              <p className="mt-0.5 text-[11px] text-zinc-500">
                {tr(
                  'Cuando un streamer conecte su canal, aparecerá aquí con su juego y eventos en vivo.',
                  'When a streamer connects their channel, they will appear here with their game and live events.',
                )}
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {stats.realtime.liveStreamers.map((streamer) => (
                <div
                  key={streamer.userId}
                  className="flex flex-col gap-3 rounded-xl border border-zinc-800 bg-zinc-950/75 p-3.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
                      <span className="font-mono text-sm font-bold text-cyan-300">
                        @{streamer.tiktokUsername}
                      </span>
                      <span className="text-xs text-zinc-400">({streamer.name})</span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-3 text-[11px] text-zinc-400">
                      <span className="inline-flex items-center gap-1 text-fuchsia-300">
                        <Gamepad2 className="h-3 w-3" />
                        {streamer.gameName ?? tr('Sin juego activo', 'No active game')}
                      </span>
                      {streamer.robloxUsername && (
                        <span>Roblox: {streamer.robloxUsername}</span>
                      )}
                      {streamer.connectedSince && (
                        <span className="inline-flex items-center gap-1 text-zinc-500">
                          <Clock className="h-3 w-3" />
                          {formatTimeAgo(streamer.connectedSince, isEn)}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-3">
                    <div className="rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-center">
                      <p className="inline-flex items-center gap-1 text-[10px] text-zinc-400">
                        <Eye className="h-3 w-3 text-cyan-400" /> {t('live.viewers')}
                      </p>
                      <p className="text-xs font-bold text-white">
                        {streamer.viewerCount.toLocaleString()}
                      </p>
                    </div>
                    <div className="rounded-lg border border-fuchsia-500/30 bg-fuchsia-500/10 px-2.5 py-1.5 text-center">
                      <p className="inline-flex items-center gap-1 text-[10px] text-fuchsia-300">
                        <Zap className="h-3 w-3" /> {tr('Eventos', 'Events')}
                      </p>
                      <p className="text-xs font-extrabold text-white">
                        {streamer.sessionEventsCount.toLocaleString()}
                      </p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Planes Activos y Alertas de Vencimiento */}
        <section className="space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5 lg:col-span-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-amber-500/30 bg-amber-500/15 text-amber-300">
                <Crown className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-white">
                  {tr('Planes Activos', 'Active Plans')} ({stats.subscriptions.totalActive})
                </h3>
                <p className="text-[11px] text-zinc-400">
                  {stats.subscriptions.totalPaidActive} {tr('pagos', 'paid')} ·{' '}
                  {stats.subscriptions.totalTrialActive} trial · {stats.subscriptions.totalFreeUsers}{' '}
                  {tr('gratis', 'free')}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('plans')}
              className="text-[11px] font-semibold text-cyan-300 hover:underline"
            >
              {tr('Ver planes', 'View plans')}
            </button>
          </div>

          <div className="space-y-2">
            {stats.subscriptions.byPlan.map((plan) => (
              <div
                key={plan.planKey}
                className="flex items-center justify-between rounded-xl border border-zinc-800/90 bg-zinc-950/70 px-3.5 py-2.5 text-xs"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                      plan.isFree
                        ? 'bg-zinc-500'
                        : plan.isTrial
                          ? 'bg-cyan-400'
                          : 'bg-fuchsia-400'
                    }`}
                  />
                  <span className="truncate font-semibold text-zinc-200">{plan.planName}</span>
                </div>
                <span className="shrink-0 rounded-full bg-zinc-900 px-2.5 py-0.5 font-mono text-xs font-bold text-white">
                  {plan.count}
                </span>
              </div>
            ))}
          </div>

          {/* Alertas de suscripciones próximas a vencer (7 días) */}
          <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-3.5">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-300">
                <CalendarClock className="h-3.5 w-3.5" />
                {t('adminDash.expiringSoon')}
              </span>
              <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-200">
                {stats.subscriptions.expiringSoonCount}
              </span>
            </div>

            {stats.subscriptions.expiringSoon.length === 0 ? (
              <p className="mt-2 text-[11px] text-zinc-500">
                {tr(
                  'Ninguna suscripción activa vence en los próximos 7 días.',
                  'No active subscriptions expire in the next 7 days.',
                )}
              </p>
            ) : (
              <div className="mt-2.5 space-y-2">
                {stats.subscriptions.expiringSoon.slice(0, 4).map((sub) => (
                  <div
                    key={sub.id}
                    className="flex items-center justify-between gap-2 text-[11px]"
                  >
                    <div className="min-w-0">
                      <span className="font-semibold text-white">@{sub.username}</span>{' '}
                      <span className="text-zinc-400">
                        · {sub.planName}
                        {sub.isTrial ? ' (Trial)' : ''}
                      </span>
                    </div>
                    <span
                      className={`shrink-0 rounded-md px-1.5 py-0.5 font-bold ${
                        sub.daysLeft <= 2
                          ? 'bg-rose-500/20 text-rose-300'
                          : 'bg-amber-500/20 text-amber-200'
                      }`}
                    >
                      {sub.daysLeft === 0 ? tr('Hoy', 'Today') : `${sub.daysLeft}d`}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* FILA 3: Top Juegos, Top Acciones y Salud del Catálogo */}
      <div className="grid gap-5 lg:grid-cols-3">
        <section className="space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Gamepad2 className="h-4 w-4 text-fuchsia-400" />
              <h3 className="text-sm font-bold text-white">{t('adminDash.topGames')}</h3>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('games')}
              className="text-[11px] font-semibold text-cyan-300 hover:underline"
            >
              {tr('Gestionar', 'Manage')}
            </button>
          </div>

          {stats.activity.topGames.length === 0 ? (
            <p className="rounded-xl border border-dashed border-zinc-800 py-8 text-center text-xs text-zinc-500">
              {tr('Aún no hay eventos registrados en juegos.', 'No game events recorded yet.')}
            </p>
          ) : (
            <div className="space-y-3">
              {stats.activity.topGames.map((game, idx) => {
                const widthPct = Math.max(8, Math.round((game.eventsCount / maxGameEvents) * 100));
                return (
                  <div key={game.gameId} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="truncate font-semibold text-zinc-100">
                        <span className="mr-1.5 font-mono text-zinc-500">#{idx + 1}</span>
                        {game.name}
                      </span>
                      <span className="shrink-0 font-mono text-[11px] font-bold text-fuchsia-300">
                        {game.eventsCount.toLocaleString()}
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-950">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-fuchsia-500 to-cyan-400"
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Top Acciones */}
        <section className="space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5">
          <div className="flex items-center gap-2">
            <TrendingUp className="h-4 w-4 text-cyan-400" />
            <h3 className="text-sm font-bold text-white">{t('adminDash.topActions')}</h3>
          </div>

          {stats.activity.topActions.length === 0 ? (
            <p className="rounded-xl border border-dashed border-zinc-800 py-8 text-center text-xs text-zinc-500">
              {tr('Aún no se han ejecutado acciones en los juegos.', 'No in-game actions executed yet.')}
            </p>
          ) : (
            <div className="space-y-3">
              {stats.activity.topActions.map((act) => {
                const isSabotage = act.category.toLowerCase().includes('sabot');
                const widthPct = Math.max(8, Math.round((act.count / maxActionCount) * 100));
                return (
                  <div key={`${act.gameName}-${act.actionKey}`} className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <div className="flex min-w-0 items-center gap-1.5">
                        {isSabotage ? (
                          <Flame className="h-3.5 w-3.5 shrink-0 text-rose-400" />
                        ) : (
                          <Shield className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                        )}
                        <span className="truncate font-semibold text-zinc-100">
                          {act.displayName}
                        </span>
                      </div>
                      <span className="shrink-0 font-mono text-[11px] font-bold text-zinc-300">
                        {act.count.toLocaleString()}
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-950">
                      <div
                        className={`h-full rounded-full ${
                          isSabotage ? 'bg-rose-500' : 'bg-emerald-500'
                        }`}
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Salud del Catálogo de Regalos */}
        <section className="flex flex-col justify-between space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5">
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Gift className="h-4 w-4 text-emerald-400" />
                <h3 className="text-sm font-bold text-white">{t('adminDash.catalogHealth')}</h3>
              </div>
              <span className="rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-0.5 font-mono text-xs font-extrabold text-emerald-300">
                {stats.activity.catalogHealth.readinessPercent}%
              </span>
            </div>

            <div className="space-y-2">
              <div className="h-3 w-full overflow-hidden rounded-full bg-zinc-950 p-0.5">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-cyan-400 transition-all"
                  style={{ width: `${stats.activity.catalogHealth.readinessPercent}%` }}
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5 pt-1">
                <div className="rounded-xl border border-zinc-800 bg-zinc-950/75 p-3">
                  <p className="text-[11px] text-zinc-400">
                    {tr('Regalos sincronizados', 'Synced gifts')}
                  </p>
                  <p className="mt-0.5 text-lg font-extrabold text-white">
                    {stats.activity.catalogHealth.totalGifts.toLocaleString()}
                  </p>
                </div>
                <div className="rounded-xl border border-emerald-500/25 bg-emerald-950/20 p-3">
                  <p className="text-[11px] text-emerald-300">
                    {tr('Listos en Roblox', 'Ready in Roblox')}
                  </p>
                  <p className="mt-0.5 text-lg font-extrabold text-emerald-200">
                    {stats.activity.catalogHealth.readyForRoblox.toLocaleString()}
                  </p>
                </div>
              </div>
              {stats.activity.catalogHealth.missingRobloxAsset > 0 && (
                <p className="flex items-center gap-1.5 text-[11px] text-amber-300">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  {stats.activity.catalogHealth.missingRobloxAsset.toLocaleString()}{' '}
                  {tr('regalos sin', 'gifts missing')} <code>robloxAssetId</code>{' '}
                  {tr('todavía.', 'yet.')}
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigateTab('gifts')}
            className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs font-semibold text-zinc-200 transition hover:border-emerald-500/50 hover:text-white"
          >
            {tr('Ir al Catálogo de Regalos', 'Go to Gift Catalog')}
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </section>
      </div>

      {/* FILA 4: Soporte + Últimos 5 Usuarios */}
      <div className="grid gap-5 lg:grid-cols-12">
        <section className="flex flex-col justify-between space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5 lg:col-span-4">
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-rose-500/30 bg-rose-500/15 text-rose-300">
                  <MessageSquareWarning className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">{t('nav.admin.feedback')}</h3>
                  <p className="text-[11px] text-zinc-400">
                    {tr('Tickets reportados por streamers', 'Tickets submitted by streamers')}
                  </p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-xl border border-rose-500/25 bg-rose-950/20 p-3">
                <p className="text-[11px] font-medium text-rose-300">{tr('Abiertos', 'Open')}</p>
                <p className="mt-1 text-2xl font-extrabold text-white">
                  {stats.supportAndRecent.openFeedbackCount}
                </p>
              </div>
              <div className="rounded-xl border border-amber-500/25 bg-amber-950/20 p-3">
                <p className="text-[11px] font-medium text-amber-300">
                  {t('feedback.status.IN_REVIEW')}
                </p>
                <p className="mt-1 text-2xl font-extrabold text-white">
                  {stats.supportAndRecent.inReviewFeedbackCount}
                </p>
              </div>
            </div>

            <div className="space-y-2 rounded-xl border border-zinc-800 bg-zinc-950/70 p-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-zinc-300">
                  <Bug className="h-3.5 w-3.5 text-rose-400" />
                  {tr('Errores (Bugs) activos', 'Open Bugs')}
                </span>
                <span className="font-bold text-rose-300">
                  {stats.supportAndRecent.bugsOpenCount}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-zinc-300">
                  <Lightbulb className="h-3.5 w-3.5 text-cyan-400" />
                  {tr('Sugerencias de mejora', 'Improvement Suggestions')}
                </span>
                <span className="font-bold text-cyan-300">
                  {stats.supportAndRecent.improvementsOpenCount}
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigateTab('feedback')}
            className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-fuchsia-500/40 bg-fuchsia-500/15 px-3 py-2 text-xs font-bold text-fuchsia-200 transition hover:bg-fuchsia-500/25"
          >
            {tr('Atender Tickets', 'Review Tickets')}
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </section>

        {/* Últimos 5 Usuarios Registrados */}
        <section className="space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5 lg:col-span-8">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-cyan-500/30 bg-cyan-500/15 text-cyan-300">
                <Sparkles className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-white">{t('adminDash.recentUsers')}</h3>
                <p className="text-[11px] text-zinc-400">
                  {tr(
                    'Altas más recientes en la plataforma y su plan actual.',
                    'Most recent sign-ups on the platform and their active plan.',
                  )}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('users')}
              className="text-xs font-semibold text-cyan-300 hover:underline"
            >
              {tr('Ver todos', 'View all')}
            </button>
          </div>

          <div className="overflow-x-auto rounded-xl border border-zinc-800/80 bg-zinc-950/60">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-zinc-800 text-[11px] text-zinc-500 uppercase">
                  <th className="px-4 py-2.5 font-semibold">{tr('Nombre / Alias', 'Name / Handle')}</th>
                  <th className="px-4 py-2.5 font-semibold">{tr('Correo', 'Email')}</th>
                  <th className="px-4 py-2.5 font-semibold">Plan</th>
                  <th className="px-4 py-2.5 font-semibold text-right">{tr('Registro', 'Joined')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70">
                {stats.supportAndRecent.recentUsers.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-8 text-center text-zinc-500">
                      {tr('No hay usuarios registrados todavía.', 'No registered users yet.')}
                    </td>
                  </tr>
                ) : (
                  stats.supportAndRecent.recentUsers.map((u) => (
                    <tr key={u.id} className="hover:bg-zinc-900/50">
                      <td className="px-4 py-2.5">
                        <p className="font-semibold text-white">{u.name}</p>
                        <p className="font-mono text-[11px] text-cyan-300">@{u.username}</p>
                      </td>
                      <td className="px-4 py-2.5 text-zinc-300">{u.email}</td>
                      <td className="px-4 py-2.5">
                        {u.activePlanName ? (
                          <span
                            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                              u.isTrial
                                ? 'border-cyan-500/40 bg-cyan-500/15 text-cyan-200'
                                : 'border-fuchsia-500/40 bg-fuchsia-500/15 text-fuchsia-200'
                            }`}
                          >
                            <CheckCircle2 className="h-3 w-3" />
                            {u.activePlanName}
                            {u.isTrial ? ' (Trial)' : ''}
                          </span>
                        ) : (
                          <span className="rounded-full border border-zinc-700 bg-zinc-800/80 px-2 py-0.5 text-[10px] font-semibold text-zinc-400">
                            {u.subscriptionStatus || 'FREE'}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-right text-zinc-400">
                        {formatDateShort(u.createdAt, locale)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
