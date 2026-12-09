import { useEffect, useState, type FormEvent } from 'react';
import type { UserSubscriptionDto, UserSubscriptionStatus } from '@tiksync/shared';
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Clock,
  Crown,
  Gift,
  Loader2,
  Plus,
  Receipt,
  RefreshCw,
  X,
  XCircle,
} from 'lucide-react';
import { ConfirmModal } from '../components/ConfirmModal';
import { useTranslation } from '../i18n';
import {
  api,
  type AdminSubscriptionPlanRow,
  type AdminUserRow,
} from '../lib/api';
import { useTikSyncStore } from '../store/useTikSyncStore';

const STATUS_BADGE_CLASSES: Record<UserSubscriptionStatus, string> = {
  PENDING: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
  ACTIVE: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300',
  EXPIRED: 'border-zinc-700 bg-zinc-800 text-zinc-400',
  REJECTED: 'border-rose-500/40 bg-rose-500/15 text-rose-300',
};

export function AdminSubscriptionsPage() {
  const { t, tr, locale } = useTranslation();
  const pushToast = useTikSyncStore((s) => s.pushToast);

  const statusLabels: Record<UserSubscriptionStatus, string> = {
    PENDING: tr('PENDIENTE', 'PENDING'),
    ACTIVE: tr('ACTIVA', 'ACTIVE'),
    EXPIRED: tr('EXPIRADA', 'EXPIRED'),
    REJECTED: tr('RECHAZADA', 'REJECTED'),
  };

  const [subscriptions, setSubscriptions] = useState<UserSubscriptionDto[]>([]);
  const [pendingCount, setPendingCount] = useState(0);
  const [statusFilter, setStatusFilter] = useState<'ALL' | UserSubscriptionStatus>('ALL');
  const [isLoading, setIsLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Modal de confirmación de rechazo con Motivo del Rechazo
  const [rejectTarget, setRejectTarget] = useState<UserSubscriptionDto | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [isRejecting, setIsRejecting] = useState(false);

  // Modal de asignación manual y cancelación de plan activo
  const [assignModalOpen, setAssignModalOpen] = useState(false);
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [plans, setPlans] = useState<AdminSubscriptionPlanRow[]>([]);
  const [selectedUserId, setSelectedUserId] = useState('');
  const [selectedPlanId, setSelectedPlanId] = useState('');
  const [grantBonusDays, setGrantBonusDays] = useState(true);
  const [assignReference, setAssignReference] = useState('');
  const [isAssigning, setIsAssigning] = useState(false);
  const [cancelTarget, setCancelTarget] = useState<{
    subscriptionId: string;
    username: string;
    planName: string;
    isTrial?: boolean;
  } | null>(null);
  const [isCancelling, setIsCancelling] = useState(false);

  const loadSubscriptions = async (
    nextFilter: 'ALL' | UserSubscriptionStatus = statusFilter,
  ): Promise<void> => {
    setIsLoading(true);
    try {
      const res = await api.adminGetSubscriptions(nextFilter === 'ALL' ? undefined : nextFilter);
      setSubscriptions(res.subscriptions);
      setPendingCount(res.pendingCount);
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : tr('No se pudieron cargar las suscripciones.', 'Could not load subscriptions.');
      pushToast('error', msg);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void loadSubscriptions(statusFilter);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusFilter]);

  const openAssignModal = async (): Promise<void> => {
    setAssignModalOpen(true);
    try {
      const [userList, planList] = await Promise.all([
        api.adminGetUsers(),
        api.adminGetPlans(),
      ]);
      setUsers(userList);
      setPlans(planList);
      setSelectedUserId(userList.find((u) => u.role === 'STREAMER')?.id ?? userList[0]?.id ?? '');
      setSelectedPlanId(planList.find((p) => p.isActive)?.id ?? planList[0]?.id ?? '');
      setGrantBonusDays(true);
      setAssignReference('');
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : tr('No se pudieron cargar usuarios/planes.', 'Could not load users/plans.');
      pushToast('error', msg);
    }
  };

  const handleApprove = async (sub: UserSubscriptionDto): Promise<void> => {
    setBusyId(sub.id);
    try {
      const res = await api.adminApproveSubscription(sub.id);
      const activated = res.subscription;
      const uname = sub.user?.username ?? tr('usuario', 'user');
      const totalDays = activated.plan.durationDays + activated.bonusDaysGranted;
      pushToast(
        'success',
        res.emailDelivery?.deliveredVia === 'smtp'
          ? tr(
              `Suscripción aprobada para @${uname} (${totalDays} días) y factura enviada por correo.`,
              `Subscription approved for @${uname} (${totalDays} days) and invoice sent by email.`,
            )
          : tr(
              `Suscripción aprobada para @${uname} (${totalDays} días totales).`,
              `Subscription approved for @${uname} (${totalDays} total days).`,
            ),
      );
      await loadSubscriptions();
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : tr('No se pudo aprobar la suscripción.', 'Could not approve subscription.');
      pushToast('error', msg);
    } finally {
      setBusyId(null);
    }
  };

  const confirmCancelActive = async (): Promise<void> => {
    if (!cancelTarget) return;
    setIsCancelling(true);
    setBusyId(cancelTarget.subscriptionId);
    try {
      await api.adminCancelSubscription(cancelTarget.subscriptionId);
      pushToast(
        'warning',
        tr(
          `Plan "${cancelTarget.planName}" cancelado para @${cancelTarget.username}.`,
          `Plan "${cancelTarget.planName}" cancelled for @${cancelTarget.username}.`,
        ),
      );
      setCancelTarget(null);
      await loadSubscriptions();
      if (assignModalOpen) {
        const refreshedUsers = await api.adminGetUsers();
        setUsers(refreshedUsers);
      }
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : tr('No se pudo cancelar el plan actual.', 'Could not cancel current plan.');
      pushToast('error', msg);
    } finally {
      setIsCancelling(false);
      setBusyId(null);
    }
  };

  const openRejectModal = (sub: UserSubscriptionDto): void => {
    setRejectTarget(sub);
    setRejectionReason('');
  };

  const confirmReject = async (): Promise<void> => {
    if (!rejectTarget) return;
    const trimmedReason = rejectionReason.trim();
    if (trimmedReason.length < 3) {
      pushToast(
        'warning',
        tr(
          'Escribe el motivo del rechazo (mínimo 3 caracteres).',
          'Enter the rejection reason (minimum 3 characters).',
        ),
      );
      return;
    }

    setIsRejecting(true);
    setBusyId(rejectTarget.id);
    try {
      const res = await api.adminRejectSubscription(rejectTarget.id, trimmedReason);
      pushToast(
        'warning',
        res.emailDelivery.deliveredVia === 'smtp'
          ? tr(
              `Solicitud rechazada y notificación enviada por correo a ${rejectTarget.user?.email ?? 'el usuario'}.`,
              `Request rejected and email notification sent to ${rejectTarget.user?.email ?? 'the user'}.`,
            )
          : tr(
              'Solicitud rechazada y motivo guardado (SMTP no configurado: aviso registrado en consola del servidor).',
              'Request rejected and reason saved (SMTP not configured: notice logged in server console).',
            ),
      );
      setRejectTarget(null);
      setRejectionReason('');
      await loadSubscriptions();
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : tr('No se pudo rechazar la solicitud.', 'Could not reject request.');
      pushToast('error', msg);
    } finally {
      setIsRejecting(false);
      setBusyId(null);
    }
  };

  const selectedAssignUser = users.find((u) => u.id === selectedUserId) ?? null;

  const handleAssignSubmit = async (e: FormEvent): Promise<void> => {
    e.preventDefault();
    if (!selectedUserId || !selectedPlanId || selectedAssignUser?.activeSubscription) return;
    setIsAssigning(true);
    try {
      const res = await api.adminAssignSubscription({
        userId: selectedUserId,
        planId: selectedPlanId,
        grantBonusDays,
        paymentReference: assignReference.trim() || null,
      });
      pushToast(
        'success',
        res.emailDelivery?.deliveredVia === 'smtp'
          ? tr(
              'Plan asignado manualmente y notificación enviada por correo al usuario.',
              'Plan manually assigned and email notification sent to the user.',
            )
          : tr('Plan asignado y activado manualmente.', 'Plan manually assigned and activated.'),
      );
      setAssignModalOpen(false);
      await loadSubscriptions();
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : tr('No se pudo asignar el plan.', 'Could not assign plan.');
      pushToast('error', msg);
    } finally {
      setIsAssigning(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2.5">
            <h2 className="text-2xl font-bold tracking-tight text-white">
              {tr('Suscripciones y Pagos Pendientes', 'Subscriptions & Pending Payments')}
            </h2>
            {pendingCount > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/15 px-2.5 py-0.5 text-xs font-bold text-amber-300">
                <Clock className="h-3.5 w-3.5" />
                {tr(
                  `${pendingCount} pendiente${pendingCount === 1 ? '' : 's'}`,
                  `${pendingCount} pending`,
                )}
              </span>
            )}
          </div>
          <p className="mt-0.5 text-sm text-zinc-400">
            {tr(
              'Revisa comprobantes de pago, aprueba o rechaza solicitudes verificando días gratis promocionales o asigna planes manualmente.',
              'Review payment receipts, approve or reject requests while verifying promotional free days, or assign plans manually.',
            )}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadSubscriptions()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs font-medium text-zinc-300 transition hover:bg-zinc-800"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            {t('common.refresh')}
          </button>
          <button
            type="button"
            onClick={() => void openAssignModal()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2 text-xs font-semibold text-white tiksync-on-solid transition hover:bg-amber-400"
          >
            <Plus className="h-4 w-4" />
            {tr('Asignar Plan Manual', 'Assign Manual Plan')}
          </button>
        </div>
      </div>

      {/* Filtros de Estado */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            { key: 'ALL', label: tr('Todas', 'All') },
            {
              key: 'PENDING',
              label: tr(`Pendientes (${pendingCount})`, `Pending (${pendingCount})`),
            },
            { key: 'ACTIVE', label: tr('Activas', 'Active') },
            { key: 'EXPIRED', label: tr('Expiradas', 'Expired') },
            { key: 'REJECTED', label: tr('Rechazadas', 'Rejected') },
          ] as const
        ).map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setStatusFilter(tab.key)}
            className={`rounded-xl border px-3.5 py-1.5 text-xs font-semibold transition ${
              statusFilter === tab.key
                ? 'border-fuchsia-500/60 bg-fuchsia-500/20 text-white'
                : 'border-zinc-800 bg-zinc-900/60 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Lista de Suscripciones */}
      {isLoading ? (
        <div className="flex h-48 items-center justify-center">
          <Loader2 className="h-6 w-6 animate-spin text-fuchsia-400" />
        </div>
      ) : subscriptions.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-zinc-800 bg-zinc-900/40 p-12 text-center">
          <Receipt className="mx-auto h-9 w-9 text-zinc-600" />
          <p className="mt-3 text-sm text-zinc-400">
            {tr(
              'No hay registros de suscripciones para el filtro seleccionado.',
              'No subscription records found for the selected filter.',
            )}
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-zinc-800 bg-zinc-900/60">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-zinc-800 bg-zinc-950/70 text-[11px] font-semibold tracking-wide text-zinc-400 uppercase">
              <tr>
                <th className="px-4 py-3">{tr('Usuario', 'User')}</th>
                <th className="px-4 py-3">{tr('Plan y Duración', 'Plan & Duration')}</th>
                <th className="px-4 py-3">{tr('Pago y Referencia', 'Payment & Reference')}</th>
                <th className="px-4 py-3">{tr('Estado / Vigencia', 'Status / Validity')}</th>
                <th className="px-4 py-3 text-right">{t('common.actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/70">
              {subscriptions.map((sub) => {
                const badgeClassName = STATUS_BADGE_CLASSES[sub.status];
                const badgeLabel = statusLabels[sub.status];
                const isBusy = busyId === sub.id;
                const totalDays = sub.plan.durationDays + sub.bonusDaysGranted;
                return (
                  <tr key={sub.id} className="transition hover:bg-zinc-900/80">
                    <td className="px-4 py-3">
                      <p className="font-semibold text-white">
                        <span className="font-mono text-cyan-300">
                          @{sub.user?.username ?? tr('usuario', 'user')}
                        </span>
                      </p>
                      <p className="text-[11px] text-zinc-400">{sub.user?.email ?? sub.userId}</p>
                      <p className="mt-0.5 text-[10px] text-zinc-500">
                        {tr('Solicitado:', 'Requested:')}{' '}
                        {new Date(sub.createdAt).toLocaleString(locale)}
                      </p>
                    </td>

                    <td className="px-4 py-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="font-bold text-white">{sub.plan.name}</p>
                        {sub.isTrial && (
                          <span className="rounded-full border border-cyan-500/40 bg-cyan-500/15 px-2 py-0.5 text-[9px] font-bold text-cyan-300 uppercase">
                            {tr('PRUEBA GRATUITA', 'FREE TRIAL')}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-zinc-300">
                        {sub.isTrial ? (
                          <span>
                            {tr('Período de prueba ($0 USD)', 'Trial period ($0 USD)')}
                          </span>
                        ) : (
                          <>
                            Base: {sub.plan.durationDays} {tr('días', 'days')} · Total:{' '}
                            <span className="font-semibold text-cyan-300">
                              {totalDays} {tr('días', 'days')}
                            </span>
                          </>
                        )}
                      </p>
                      {sub.bonusDaysGranted > 0 && (
                        <span className="mt-1 inline-flex items-center gap-1 rounded-full border border-fuchsia-500/40 bg-fuchsia-500/15 px-2 py-0.5 text-[10px] font-bold text-fuchsia-200">
                          <Gift className="h-3 w-3" />+{sub.bonusDaysGranted}{' '}
                          {tr('días gratis', 'free days')}
                        </span>
                      )}
                    </td>

                    <td className="px-4 py-3">
                      <p className="font-bold text-emerald-300">${sub.amountPaid.toFixed(2)} USD</p>
                      <p className="text-[11px] text-zinc-300">
                        {sub.paymentMethod?.name ?? tr('Asignación directa', 'Direct assignment')}
                      </p>
                      {sub.paymentReference && (
                        <p className="mt-0.5 max-w-xs truncate font-mono text-[11px] text-amber-200">
                          Ref: {sub.paymentReference}
                        </p>
                      )}
                      {sub.externalTransactionId && (
                        <p className="font-mono text-[10px] text-zinc-500">
                          TxID: {sub.externalTransactionId}
                        </p>
                      )}
                    </td>

                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-bold ${badgeClassName}`}
                      >
                        {badgeLabel}
                      </span>
                      {sub.startsAt && sub.expiresAt && (
                        <div className="mt-1 text-[10px] text-zinc-400">
                          <div>
                            {tr('Inicio:', 'Start:')}{' '}
                            {new Date(sub.startsAt).toLocaleDateString(locale)}
                          </div>
                          <div className="text-zinc-200">
                            {tr('Vence:', 'Expires:')}{' '}
                            {new Date(sub.expiresAt).toLocaleDateString(locale)}
                          </div>
                        </div>
                      )}
                      {sub.status === 'REJECTED' && sub.rejectionReason && (
                        <p
                          className="mt-1.5 max-w-xs rounded-lg border border-rose-500/30 bg-rose-500/10 px-2 py-1 text-[10px] leading-snug text-rose-200"
                          title={sub.rejectionReason}
                        >
                          {tr('Motivo:', 'Reason:')} {sub.rejectionReason}
                        </p>
                      )}
                    </td>

                    <td className="px-4 py-3 text-right">
                      {sub.status === 'PENDING' ? (
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleApprove(sub)}
                            className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-1.5 text-[11px] font-semibold text-white tiksync-on-solid transition hover:bg-emerald-500 disabled:opacity-50"
                          >
                            {isBusy ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <CheckCircle2 className="h-3.5 w-3.5" />
                            )}
                            {tr('Aprobar y Activar', 'Approve & Activate')}
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => openRejectModal(sub)}
                            className="inline-flex items-center gap-1 rounded-xl border border-rose-500/40 bg-rose-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-rose-300 transition hover:bg-rose-500/20 disabled:opacity-50"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            {tr('Rechazar', 'Reject')}
                          </button>
                        </div>
                      ) : sub.status === 'ACTIVE' ? (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            setCancelTarget({
                              subscriptionId: sub.id,
                              username: sub.user?.username ?? tr('usuario', 'user'),
                              planName: sub.plan.name,
                              isTrial: sub.isTrial,
                            })
                          }
                          className="inline-flex items-center gap-1 rounded-xl border border-rose-500/40 bg-rose-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-rose-300 transition hover:bg-rose-500/20 disabled:opacity-50"
                        >
                          <Ban className="h-3.5 w-3.5" />
                          {tr('Quitar / Cancelar Plan', 'Remove / Cancel Plan')}
                        </button>
                      ) : (
                        <span className="text-[11px] text-zinc-500">
                          {tr('Procesada', 'Processed')}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Modal Asignación Manual */}
      {assignModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-900 p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-base font-bold text-white">
                <Crown className="h-4 w-4 text-amber-400" />
                {tr('Asignar Plan Manualmente', 'Manually Assign Plan')}
              </h3>
              <button
                type="button"
                aria-label={t('common.closeModal')}
                onClick={() => setAssignModalOpen(false)}
                className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={(e) => void handleAssignSubmit(e)} className="space-y-4">
              <div className="space-y-1">
                <label className="text-xs font-medium text-zinc-300">
                  {tr('Usuario', 'User')}
                </label>
                <select
                  required
                  value={selectedUserId}
                  onChange={(e) => setSelectedUserId(e.target.value)}
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100"
                >
                  {users.map((u) => (
                    <option key={u.id} value={u.id}>
                      @{u.username} — {u.email} (
                      {u.activeSubscription
                        ? `${tr('ACTIVO', 'ACTIVE')}: ${u.activeSubscription.planName}`
                        : u.role}
                      )
                    </option>
                  ))}
                </select>
              </div>

              {selectedAssignUser?.activeSubscription ? (
                <div className="space-y-3 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3.5 text-xs text-rose-200">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                    <div>
                      <p className="font-bold text-white">
                        {tr(
                          'Este usuario ya tiene un plan activo vigente',
                          'This user already has an active plan',
                        )}
                      </p>
                      <p className="mt-0.5 text-rose-200/90">
                        {tr('Plan actual:', 'Current plan:')}{' '}
                        <strong>{selectedAssignUser.activeSubscription.planName}</strong>
                        {selectedAssignUser.activeSubscription.isTrial
                          ? tr(' (Prueba Gratuita)', ' (Free Trial)')
                          : ''}
                        .{' '}
                        {tr(
                          'No se permiten planes simultáneos. Quita o cancela el plan actual primero.',
                          'Simultaneous plans are not allowed. Remove or cancel the current plan first.',
                        )}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setCancelTarget({
                        subscriptionId: selectedAssignUser.activeSubscription!.id,
                        username: selectedAssignUser.username,
                        planName: selectedAssignUser.activeSubscription!.planName,
                        isTrial: selectedAssignUser.activeSubscription!.isTrial,
                      })
                    }
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-rose-600 px-3 py-2 text-xs font-bold text-white tiksync-on-solid transition hover:bg-rose-500"
                  >
                    <Ban className="h-3.5 w-3.5" />
                    {tr('Quitar / Cancelar Plan Actual', 'Remove / Cancel Current Plan')}
                  </button>
                </div>
              ) : (
                <>
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-zinc-300">
                      {tr('Plan de Suscripción', 'Subscription Plan')}
                    </label>
                    <select
                      required
                      value={selectedPlanId}
                      onChange={(e) => setSelectedPlanId(e.target.value)}
                      className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100"
                    >
                      {plans.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} — ${p.finalPrice.toFixed(2)} ({p.durationDays}{' '}
                          {tr('días', 'days')})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="text-xs font-medium text-zinc-300">
                      {tr('Nota / Referencia (opcional)', 'Note / Reference (optional)')}
                    </label>
                    <input
                      type="text"
                      value={assignReference}
                      onChange={(e) => setAssignReference(e.target.value)}
                      placeholder={tr(
                        'Ej: Activación manual por soporte',
                        'e.g. Manual activation by support',
                      )}
                      className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100"
                    />
                  </div>

                  <label className="flex items-center gap-2 text-xs text-zinc-300">
                    <input
                      type="checkbox"
                      checked={grantBonusDays}
                      onChange={(e) => setGrantBonusDays(e.target.checked)}
                      className="h-4 w-4 rounded accent-amber-400"
                    />
                    {tr(
                      'Otorgar días gratuitos promocionales si el usuario califica',
                      'Grant promotional free days if the user qualifies',
                    )}
                  </label>
                </>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAssignModalOpen(false)}
                  className="rounded-xl border border-zinc-700 px-4 py-2 text-xs text-zinc-300"
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="submit"
                  disabled={
                    isAssigning ||
                    !selectedUserId ||
                    !selectedPlanId ||
                    Boolean(selectedAssignUser?.activeSubscription)
                  }
                  className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-4 py-2 text-xs font-semibold text-white tiksync-on-solid hover:bg-amber-400 disabled:opacity-50"
                >
                  {isAssigning && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {tr('Activar Plan', 'Activate Plan')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal de Confirmación para Quitar / Cancelar Plan Actual */}
      <ConfirmModal
        open={cancelTarget !== null}
        variant="warning"
        title={tr('Quitar / Cancelar Plan Actual', 'Remove / Cancel Current Plan')}
        description={
          cancelTarget
            ? tr(
                `¿Seguro que deseas cancelar el plan "${cancelTarget.planName}"${cancelTarget.isTrial ? ' (Prueba Gratuita)' : ''} de @${cancelTarget.username}? Sus juegos se bloquearán inmediatamente hasta que adquiera o se le asigne un nuevo plan.`,
                `Are you sure you want to cancel the plan "${cancelTarget.planName}"${cancelTarget.isTrial ? ' (Free Trial)' : ''} for @${cancelTarget.username}? Their games will be locked immediately until they purchase or are assigned a new plan.`,
              )
            : ''
        }
        confirmLabel={tr('Quitar / Cancelar Plan', 'Remove / Cancel Plan')}
        isLoading={isCancelling}
        onConfirm={confirmCancelActive}
        onCancel={() => setCancelTarget(null)}
      />

      {/* Modal de Confirmación para Rechazar Suscripción + Motivo del Rechazo */}
      <ConfirmModal
        open={rejectTarget !== null}
        variant="danger"
        title={tr('Rechazar Comprobante de Pago', 'Reject Payment Receipt')}
        description={
          rejectTarget
            ? tr(
                `Indica el motivo del rechazo para @${rejectTarget.user?.username ?? 'usuario'} (${rejectTarget.plan.name} — $${rejectTarget.amountPaid.toFixed(2)} USD). Se guardará y se enviará automáticamente por correo electrónico al usuario.`,
                `Provide the rejection reason for @${rejectTarget.user?.username ?? 'user'} (${rejectTarget.plan.name} — $${rejectTarget.amountPaid.toFixed(2)} USD). It will be saved and automatically emailed to the user.`,
              )
            : ''
        }
        confirmLabel={tr('Rechazar y Notificar', 'Reject & Notify')}
        isLoading={isRejecting}
        confirmDisabled={rejectionReason.trim().length < 3}
        onConfirm={confirmReject}
        onCancel={() => {
          setRejectTarget(null);
          setRejectionReason('');
        }}
      >
        <div className="space-y-1.5">
          <label
            htmlFor="rejection-reason-input"
            className="block text-xs font-semibold text-zinc-200"
          >
            {tr('Motivo del Rechazo', 'Rejection Reason')} <span className="text-rose-400">*</span>
          </label>
          <textarea
            id="rejection-reason-input"
            rows={4}
            required
            minLength={3}
            maxLength={1000}
            value={rejectionReason}
            onChange={(e) => setRejectionReason(e.target.value)}
            placeholder={tr(
              'Ej: El número de referencia no coincide con ninguna transacción recibida o el monto transferido es incompleto.',
              'e.g. The reference number does not match any received transaction or the transferred amount is incomplete.',
            )}
            className="w-full rounded-xl border border-zinc-800 bg-zinc-950 p-3 text-xs leading-relaxed text-zinc-100 placeholder:text-zinc-600 focus:border-rose-500 focus:outline-none"
          />
          <p className="text-[11px] text-zinc-500">
            {tr('El usuario recibirá este mensaje en', 'The user will receive this message at')}{' '}
            <span className="font-mono text-zinc-300">
              {rejectTarget?.user?.email ?? tr('su correo', 'their email')}
            </span>
            .
          </p>
        </div>
      </ConfirmModal>
    </div>
  );
}
