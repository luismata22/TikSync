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
import {
  api,
  type AdminSubscriptionPlanRow,
  type AdminUserRow,
} from '../lib/api';
import { useTikSyncStore } from '../store/useTikSyncStore';

const STATUS_BADGE: Record<UserSubscriptionStatus, { label: string; className: string }> = {
  PENDING: {
    label: 'PENDIENTE',
    className: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
  },
  ACTIVE: {
    label: 'ACTIVA',
    className: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300',
  },
  EXPIRED: {
    label: 'EXPIRADA',
    className: 'border-zinc-700 bg-zinc-800 text-zinc-400',
  },
  REJECTED: {
    label: 'RECHAZADA',
    className: 'border-rose-500/40 bg-rose-500/15 text-rose-300',
  },
};

export function AdminSubscriptionsPage() {
  const pushToast = useTikSyncStore((s) => s.pushToast);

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
        err instanceof Error ? err.message : 'No se pudieron cargar las suscripciones.';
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
      const msg = err instanceof Error ? err.message : 'No se pudieron cargar usuarios/planes.';
      pushToast('error', msg);
    }
  };

  const handleApprove = async (sub: UserSubscriptionDto): Promise<void> => {
    setBusyId(sub.id);
    try {
      const res = await api.adminApproveSubscription(sub.id);
      const activated = res.subscription;
      pushToast(
        'success',
        res.emailDelivery?.deliveredVia === 'smtp'
          ? `Suscripción aprobada para @${sub.user?.username ?? 'usuario'} (${activated.plan.durationDays + activated.bonusDaysGranted} días) y factura enviada por correo.`
          : `Suscripción aprobada para @${sub.user?.username ?? 'usuario'} (${activated.plan.durationDays + activated.bonusDaysGranted} días totales).`,
      );
      await loadSubscriptions();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'No se pudo aprobar la suscripción.';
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
        `Plan "${cancelTarget.planName}" cancelado para @${cancelTarget.username}.`,
      );
      setCancelTarget(null);
      await loadSubscriptions();
      if (assignModalOpen) {
        const refreshedUsers = await api.adminGetUsers();
        setUsers(refreshedUsers);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'No se pudo cancelar el plan actual.';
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
      pushToast('warning', 'Escribe el motivo del rechazo (mínimo 3 caracteres).');
      return;
    }

    setIsRejecting(true);
    setBusyId(rejectTarget.id);
    try {
      const res = await api.adminRejectSubscription(rejectTarget.id, trimmedReason);
      pushToast(
        'warning',
        res.emailDelivery.deliveredVia === 'smtp'
          ? `Solicitud rechazada y notificación enviada por correo a ${rejectTarget.user?.email ?? 'el usuario'}.`
          : 'Solicitud rechazada y motivo guardado (SMTP no configurado: aviso registrado en consola del servidor).',
      );
      setRejectTarget(null);
      setRejectionReason('');
      await loadSubscriptions();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'No se pudo rechazar la solicitud.';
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
          ? 'Plan asignado manualmente y notificación enviada por correo al usuario.'
          : 'Plan asignado y activado manualmente.',
      );
      setAssignModalOpen(false);
      await loadSubscriptions();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'No se pudo asignar el plan.';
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
              Suscripciones y Pagos Pendientes
            </h2>
            {pendingCount > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/15 px-2.5 py-0.5 text-xs font-bold text-amber-300">
                <Clock className="h-3.5 w-3.5" />
                {pendingCount} pendiente{pendingCount === 1 ? '' : 's'}
              </span>
            )}
          </div>
          <p className="mt-0.5 text-sm text-zinc-400">
            Revisa comprobantes de pago, aprueba o rechaza solicitudes verificando días gratis
            promocionales o asigna planes manualmente.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadSubscriptions()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs font-medium text-zinc-300 transition hover:bg-zinc-800"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Actualizar
          </button>
          <button
            type="button"
            onClick={() => void openAssignModal()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-amber-400"
          >
            <Plus className="h-4 w-4" />
            Asignar Plan Manual
          </button>
        </div>
      </div>

      {/* Filtros de Estado */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            { key: 'ALL', label: 'Todas' },
            { key: 'PENDING', label: `Pendientes (${pendingCount})` },
            { key: 'ACTIVE', label: 'Activas' },
            { key: 'EXPIRED', label: 'Expiradas' },
            { key: 'REJECTED', label: 'Rechazadas' },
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
            No hay registros de suscripciones para el filtro seleccionado.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-zinc-800 bg-zinc-900/60">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-zinc-800 bg-zinc-950/70 text-[11px] font-semibold tracking-wide text-zinc-400 uppercase">
              <tr>
                <th className="px-4 py-3">Usuario</th>
                <th className="px-4 py-3">Plan y Duración</th>
                <th className="px-4 py-3">Pago y Referencia</th>
                <th className="px-4 py-3">Estado / Vigencia</th>
                <th className="px-4 py-3 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/70">
              {subscriptions.map((sub) => {
                const badge = STATUS_BADGE[sub.status];
                const isBusy = busyId === sub.id;
                const totalDays = sub.plan.durationDays + sub.bonusDaysGranted;
                return (
                  <tr key={sub.id} className="transition hover:bg-zinc-900/80">
                    <td className="px-4 py-3">
                      <p className="font-semibold text-white">
                        <span className="font-mono text-cyan-300">
                          @{sub.user?.username ?? 'usuario'}
                        </span>
                      </p>
                      <p className="text-[11px] text-zinc-400">{sub.user?.email ?? sub.userId}</p>
                      <p className="mt-0.5 text-[10px] text-zinc-500">
                        Solicitado: {new Date(sub.createdAt).toLocaleString('es-ES')}
                      </p>
                    </td>

                    <td className="px-4 py-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="font-bold text-white">{sub.plan.name}</p>
                        {sub.isTrial && (
                          <span className="rounded-full border border-cyan-500/40 bg-cyan-500/15 px-2 py-0.5 text-[9px] font-bold text-cyan-300 uppercase">
                            PRUEBA GRATUITA
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-zinc-300">
                        {sub.isTrial ? (
                          <span>Período de prueba ($0 USD)</span>
                        ) : (
                          <>
                            Base: {sub.plan.durationDays} días · Total:{' '}
                            <span className="font-semibold text-cyan-300">{totalDays} días</span>
                          </>
                        )}
                      </p>
                      {sub.bonusDaysGranted > 0 && (
                        <span className="mt-1 inline-flex items-center gap-1 rounded-full border border-fuchsia-500/40 bg-fuchsia-500/15 px-2 py-0.5 text-[10px] font-bold text-fuchsia-200">
                          <Gift className="h-3 w-3" />+{sub.bonusDaysGranted} días gratis
                        </span>
                      )}
                    </td>

                    <td className="px-4 py-3">
                      <p className="font-bold text-emerald-300">${sub.amountPaid.toFixed(2)} USD</p>
                      <p className="text-[11px] text-zinc-300">
                        {sub.paymentMethod?.name ?? 'Asignación directa'}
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
                        className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-bold ${badge.className}`}
                      >
                        {badge.label}
                      </span>
                      {sub.startsAt && sub.expiresAt && (
                        <div className="mt-1 text-[10px] text-zinc-400">
                          <div>Inicio: {new Date(sub.startsAt).toLocaleDateString('es-ES')}</div>
                          <div className="text-zinc-200">
                            Vence: {new Date(sub.expiresAt).toLocaleDateString('es-ES')}
                          </div>
                        </div>
                      )}
                      {sub.status === 'REJECTED' && sub.rejectionReason && (
                        <p
                          className="mt-1.5 max-w-xs rounded-lg border border-rose-500/30 bg-rose-500/10 px-2 py-1 text-[10px] leading-snug text-rose-200"
                          title={sub.rejectionReason}
                        >
                          Motivo: {sub.rejectionReason}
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
                            className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-1.5 text-[11px] font-semibold text-white transition hover:bg-emerald-500 disabled:opacity-50"
                          >
                            {isBusy ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <CheckCircle2 className="h-3.5 w-3.5" />
                            )}
                            Aprobar y Activar
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => openRejectModal(sub)}
                            className="inline-flex items-center gap-1 rounded-xl border border-rose-500/40 bg-rose-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-rose-300 transition hover:bg-rose-500/20 disabled:opacity-50"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            Rechazar
                          </button>
                        </div>
                      ) : sub.status === 'ACTIVE' ? (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            setCancelTarget({
                              subscriptionId: sub.id,
                              username: sub.user?.username ?? 'usuario',
                              planName: sub.plan.name,
                              isTrial: sub.isTrial,
                            })
                          }
                          className="inline-flex items-center gap-1 rounded-xl border border-rose-500/40 bg-rose-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-rose-300 transition hover:bg-rose-500/20 disabled:opacity-50"
                        >
                          <Ban className="h-3.5 w-3.5" />
                          Quitar / Cancelar Plan
                        </button>
                      ) : (
                        <span className="text-[11px] text-zinc-500">Procesada</span>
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
                Asignar Plan Manualmente
              </h3>
              <button
                type="button"
                onClick={() => setAssignModalOpen(false)}
                className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={(e) => void handleAssignSubmit(e)} className="space-y-4">
              <div className="space-y-1">
                <label className="text-xs font-medium text-zinc-300">Usuario</label>
                <select
                  required
                  value={selectedUserId}
                  onChange={(e) => setSelectedUserId(e.target.value)}
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100"
                >
                  {users.map((u) => (
                    <option key={u.id} value={u.id}>
                      @{u.username} — {u.email} ({u.activeSubscription ? `ACTIVO: ${u.activeSubscription.planName}` : u.role})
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
                        Este usuario ya tiene un plan activo vigente
                      </p>
                      <p className="mt-0.5 text-rose-200/90">
                        Plan actual: <strong>{selectedAssignUser.activeSubscription.planName}</strong>
                        {selectedAssignUser.activeSubscription.isTrial ? ' (Prueba Gratuita)' : ''}.
                        No se permiten planes simultáneos. Quita o cancela el plan actual primero.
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
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-rose-600 px-3 py-2 text-xs font-bold text-white transition hover:bg-rose-500"
                  >
                    <Ban className="h-3.5 w-3.5" />
                    Quitar / Cancelar Plan Actual
                  </button>
                </div>
              ) : (
                <>
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-zinc-300">Plan de Suscripción</label>
                    <select
                      required
                      value={selectedPlanId}
                      onChange={(e) => setSelectedPlanId(e.target.value)}
                      className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100"
                    >
                      {plans.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} — ${p.finalPrice.toFixed(2)} ({p.durationDays} días)
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="text-xs font-medium text-zinc-300">
                      Nota / Referencia (opcional)
                    </label>
                    <input
                      type="text"
                      value={assignReference}
                      onChange={(e) => setAssignReference(e.target.value)}
                      placeholder="Ej: Activación manual por soporte"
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
                    Otorgar días gratuitos promocionales si el usuario califica
                  </label>
                </>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAssignModalOpen(false)}
                  className="rounded-xl border border-zinc-700 px-4 py-2 text-xs text-zinc-300"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={
                    isAssigning ||
                    !selectedUserId ||
                    !selectedPlanId ||
                    Boolean(selectedAssignUser?.activeSubscription)
                  }
                  className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-4 py-2 text-xs font-semibold text-zinc-950 hover:bg-amber-400 disabled:opacity-50"
                >
                  {isAssigning && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Activar Plan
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
        title="Quitar / Cancelar Plan Actual"
        description={
          cancelTarget
            ? `¿Seguro que deseas cancelar el plan "${cancelTarget.planName}"${cancelTarget.isTrial ? ' (Prueba Gratuita)' : ''} de @${cancelTarget.username}? Sus juegos se bloquearán inmediatamente hasta que adquiera o se le asigne un nuevo plan.`
            : ''
        }
        confirmLabel="Quitar / Cancelar Plan"
        isLoading={isCancelling}
        onConfirm={confirmCancelActive}
        onCancel={() => setCancelTarget(null)}
      />

      {/* Modal de Confirmación para Rechazar Suscripción + Motivo del Rechazo */}
      <ConfirmModal
        open={rejectTarget !== null}
        variant="danger"
        title="Rechazar Comprobante de Pago"
        description={
          rejectTarget
            ? `Indica el motivo del rechazo para @${rejectTarget.user?.username ?? 'usuario'} (${rejectTarget.plan.name} — $${rejectTarget.amountPaid.toFixed(2)} USD). Se guardará y se enviará automáticamente por correo electrónico al usuario.`
            : ''
        }
        confirmLabel="Rechazar y Notificar"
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
            Motivo del Rechazo <span className="text-rose-400">*</span>
          </label>
          <textarea
            id="rejection-reason-input"
            rows={4}
            required
            minLength={3}
            maxLength={1000}
            value={rejectionReason}
            onChange={(e) => setRejectionReason(e.target.value)}
            placeholder="Ej: El número de referencia no coincide con ninguna transacción recibida o el monto transferido es incompleto."
            className="w-full rounded-xl border border-zinc-800 bg-zinc-950 p-3 text-xs leading-relaxed text-zinc-100 placeholder:text-zinc-600 focus:border-rose-500 focus:outline-none"
          />
          <p className="text-[11px] text-zinc-500">
            El usuario recibirá este mensaje en{' '}
            <span className="font-mono text-zinc-300">{rejectTarget?.user?.email ?? 'su correo'}</span>.
          </p>
        </div>
      </ConfirmModal>
    </div>
  );
}
