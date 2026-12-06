import { useEffect, useState, type FormEvent } from 'react';
import type {
  MySubscriptionSummary,
  PaymentMethodDto,
  StreamerPlanOffer,
} from '@tiksync/shared';
import {
  AlertTriangle,
  CalendarClock,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Crown,
  FlaskConical,
  Gamepad2,
  Gift,
  Loader2,
  RefreshCw,
  Sparkles,
  Wallet,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import { renderPaymentIcon } from '../pages/AdminPaymentMethodsPage';
import { useTikSyncStore } from '../store/useTikSyncStore';

interface SubscriptionsViewProps {
  preselectedPlanId?: string | null;
  onClearPreselectedPlan?: () => void;
}

/**
 * Vista "Suscripción y Plan" (sección `subscriptions` del menú granular).
 * Muestra suscripción activa, aviso de pago en revisión, catálogo real de planes
 * con descuentos y días gratis promocionales, y modal de checkout con formas de pago.
 */
export function SubscriptionsView({
  preselectedPlanId,
  onClearPreselectedPlan,
}: SubscriptionsViewProps) {
  const user = useTikSyncStore((s) => s.user);
  const setUser = useTikSyncStore((s) => s.setUser);
  const refreshGames = useTikSyncStore((s) => s.refreshGames);
  const pushToast = useTikSyncStore((s) => s.pushToast);

  const [summary, setSummary] = useState<MySubscriptionSummary | null>(null);
  const [plans, setPlans] = useState<StreamerPlanOffer[]>([]);
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethodDto[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // Estado del modal de checkout
  const [checkoutPlan, setCheckoutPlan] = useState<StreamerPlanOffer | null>(null);
  const [selectedMethodId, setSelectedMethodId] = useState<string>('');
  const [paymentReference, setPaymentReference] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [copiedDetails, setCopiedDetails] = useState(false);

  const loadAll = async (): Promise<void> => {
    setIsLoading(true);
    try {
      const [mySummary, planList, methodList] = await Promise.all([
        api.getMySubscriptions(),
        api.getSubscriptionPlans(),
        api.getPaymentMethods(),
      ]);
      setSummary(mySummary);
      setPlans(planList);
      setPaymentMethods(methodList);
      if (methodList.length > 0 && !selectedMethodId) {
        setSelectedMethodId(methodList[0]!.id);
      }
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'No se pudo cargar la información de suscripción.';
      pushToast('error', msg);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Si llega un plan preseleccionado desde "Juegos Disponibles" (botón Suscribirme), abrir checkout
  useEffect(() => {
    if (!preselectedPlanId || isLoading || plans.length === 0) return;

    const target = plans.find((p) => p.id === preselectedPlanId);
    if (target) {
      if (summary?.hasPendingRequest) {
        pushToast(
          'warning',
          'Tienes un pago en revisión. Espera la confirmación antes de solicitar otro plan.',
        );
      } else {
        setCheckoutPlan(target);
        setPaymentReference('');
        if (paymentMethods.length > 0 && !selectedMethodId) {
          setSelectedMethodId(paymentMethods[0]!.id);
        }
      }
    }
    onClearPreselectedPlan?.();
  }, [
    preselectedPlanId,
    isLoading,
    plans,
    summary?.hasPendingRequest,
    paymentMethods,
    selectedMethodId,
    onClearPreselectedPlan,
    pushToast,
  ]);

  const openCheckout = (plan: StreamerPlanOffer): void => {
    if (summary?.hasPendingRequest) {
      pushToast(
        'warning',
        'Tienes un pago en revisión. Espera a que un administrador lo apruebe o rechace.',
      );
      return;
    }
    setCheckoutPlan(plan);
    setPaymentReference('');
    setCopiedDetails(false);
    if (paymentMethods.length > 0) {
      setSelectedMethodId((prev) =>
        paymentMethods.some((m) => m.id === prev) ? prev : paymentMethods[0]!.id,
      );
    }
  };

  const selectedMethod = paymentMethods.find((m) => m.id === selectedMethodId) ?? null;

  const handleCopyDetails = async (): Promise<void> => {
    if (!selectedMethod) return;
    try {
      await navigator.clipboard.writeText(selectedMethod.details);
      setCopiedDetails(true);
      pushToast('success', 'Datos de pago copiados al portapapeles.');
      window.setTimeout(() => setCopiedDetails(false), 2000);
    } catch {
      pushToast('error', 'No se pudo copiar al portapapeles.');
    }
  };

  const handleSubmitCheckout = async (e: FormEvent): Promise<void> => {
    e.preventDefault();
    if (!checkoutPlan) return;

    const isFree = checkoutPlan.finalPrice <= 0;
    if (!isFree && !selectedMethod) {
      pushToast('warning', 'Selecciona una forma de pago para continuar.');
      return;
    }
    if (!isFree && selectedMethod?.providerType === 'MANUAL' && !paymentReference.trim()) {
      pushToast('warning', 'Ingresa el número de referencia o comprobante del pago.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await api.requestSubscription({
        planId: checkoutPlan.id,
        paymentMethodId: isFree ? null : (selectedMethod?.id ?? null),
        paymentReference: paymentReference.trim() || null,
      });

      if (res.checkout.autoActivate) {
        pushToast(
          'success',
          `¡Plan "${checkoutPlan.name}" activado inmediatamente! Tus juegos ya están desbloqueados.`,
        );
      } else {
        pushToast(
          'success',
          'Solicitud enviada correctamente. Un administrador verificará tu comprobante pronto.',
        );
      }

      setCheckoutPlan(null);
      setPaymentReference('');
      await Promise.all([
        loadAll(),
        refreshGames(),
        api.getMe().then((freshUser) => setUser(freshUser)).catch(() => undefined),
      ]);
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'No se pudo procesar tu solicitud de suscripción.';
      pushToast('error', msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const activeSub = summary?.activeSubscriptions[0] ?? null;
  const pendingSub = summary?.pendingSubscription ?? null;
  const hasPending = summary?.hasPendingRequest ?? false;

  // Juegos desbloqueados actualmente desde todas las suscripciones activas
  const unlockedGamesMap = new Map<
    string,
    { id: string; name: string; isBeta: boolean }
  >();
  for (const sub of summary?.activeSubscriptions ?? []) {
    for (const g of sub.plan.planGames) {
      unlockedGamesMap.set(g.id, { id: g.id, name: g.name, isBeta: g.isBeta });
    }
  }
  const unlockedGames = Array.from(unlockedGamesMap.values());

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-white">Suscripción y Planes</h2>
          <p className="mt-1 text-sm text-zinc-400">
            Administra tu suscripción activa, aprovecha días gratuitos promocionales y desbloquea
            juegos interactivos de TikSync.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadAll()}
          className="inline-flex w-fit items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs font-medium text-zinc-300 transition hover:bg-zinc-800"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Actualizar
        </button>
      </div>

      {isLoading ? (
        <div className="flex h-56 items-center justify-center">
          <Loader2 className="h-7 w-7 animate-spin text-fuchsia-400" />
        </div>
      ) : (
        <>
          {/* Aviso bloqueante si el usuario ya tiene un pago en revisión (PENDING) */}
          {pendingSub && (
            <div className="flex flex-col gap-3 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-5 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/20 text-amber-300">
                  <Clock className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-amber-200">Tienes un pago en revisión</h3>
                  <p className="mt-0.5 text-xs text-amber-100/80">
                    Tu solicitud para <span className="font-bold">{pendingSub.plan.name}</span>{' '}
                    (${pendingSub.amountPaid.toFixed(2)} USD vía{' '}
                    {pendingSub.paymentMethod?.name ?? 'Pago Manual'}) está siendo verificada por un
                    administrador. No podrás enviar nuevas solicitudes hasta que sea procesada.
                  </p>
                  {pendingSub.paymentReference && (
                    <p className="mt-1 font-mono text-[11px] text-amber-200/90">
                      Referencia enviada: {pendingSub.paymentReference}
                    </p>
                  )}
                </div>
              </div>
              {pendingSub.bonusDaysGranted > 0 && (
                <span className="inline-flex w-fit shrink-0 items-center gap-1 rounded-full border border-fuchsia-400/40 bg-fuchsia-500/20 px-3 py-1 text-[11px] font-bold text-fuchsia-200">
                  <Gift className="h-3.5 w-3.5" />+{pendingSub.bonusDaysGranted} días gratis
                  reservados
                </span>
              )}
            </div>
          )}

          {/* Tarjeta de Estado Actual de la Suscripción */}
          <div className="rounded-2xl border border-zinc-800 bg-gradient-to-br from-zinc-900 via-zinc-900/90 to-cyan-950/20 p-5">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Crown className="h-5 w-5 text-amber-400" />
                  <h3 className="text-base font-bold text-white">
                    {activeSub
                      ? `Plan Activo: ${activeSub.plan.name}`
                      : user?.role === 'ADMIN'
                        ? 'Acceso Administrativo Total'
                        : 'Sin suscripción activa'}
                  </h3>
                  {activeSub && (
                    <span className="rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-bold text-emerald-300 uppercase">
                      ACTIVA
                    </span>
                  )}
                </div>

                {activeSub ? (
                  <div className="flex flex-wrap items-center gap-3 text-xs text-zinc-300">
                    {activeSub.expiresAt && (
                      <span className="inline-flex items-center gap-1.5">
                        <CalendarClock className="h-3.5 w-3.5 text-cyan-400" />
                        Vence el{' '}
                        <strong className="text-white">
                          {new Date(activeSub.expiresAt).toLocaleDateString('es-ES', {
                            day: '2-digit',
                            month: 'long',
                            year: 'numeric',
                          })}
                        </strong>
                      </span>
                    )}
                    {activeSub.bonusDaysGranted > 0 && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-fuchsia-500/40 bg-fuchsia-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-fuchsia-200">
                        <Gift className="h-3 w-3" />
                        Recibiste +{activeSub.bonusDaysGranted} días gratis extra
                      </span>
                    )}
                  </div>
                ) : user?.role === 'ADMIN' ? (
                  <p className="text-xs text-zinc-400">
                    Como administrador tienes acceso ilimitado a todos los juegos sin requerir
                    suscripción.
                  </p>
                ) : (
                  <p className="text-xs text-zinc-400">
                    Elige uno de los planes activos abajo para desbloquear los juegos interactivos
                    en tu panel de Control en Vivo y Reglas.
                  </p>
                )}
              </div>

              {/* Juegos desbloqueados */}
              {unlockedGames.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-[11px] font-semibold tracking-wide text-zinc-400 uppercase">
                    Juegos desbloqueados ({unlockedGames.length})
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {unlockedGames.map((g) => (
                      <span
                        key={g.id}
                        className="inline-flex items-center gap-1 rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-2.5 py-1 text-[11px] font-medium text-cyan-200"
                      >
                        <Gamepad2 className="h-3 w-3" />
                        {g.name}
                        {g.isBeta && (
                          <span className="rounded bg-amber-500/20 px-1 text-[9px] font-bold text-amber-300">
                            BETA
                          </span>
                        )}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Catálogo de Planes Activos */}
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-fuchsia-400" />
              <h3 className="text-sm font-bold tracking-wide text-zinc-200 uppercase">
                Planes Disponibles
              </h3>
            </div>

            {plans.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-zinc-800 bg-zinc-900/40 p-10 text-center text-sm text-zinc-400">
                No hay planes de suscripción activos en este momento. Consulta con el administrador.
              </div>
            ) : (
              <div className="grid gap-4 lg:grid-cols-3">
                {plans.map((plan) => {
                  const isCurrentActive = summary?.activeSubscriptions.some(
                    (s) => s.planId === plan.id,
                  );
                  const hasBonus = plan.eligibleBonusDays > 0 && plan.bonusLabel;
                  return (
                    <div
                      key={plan.id}
                      className={`relative flex flex-col justify-between rounded-2xl border p-6 transition ${
                        isCurrentActive
                          ? 'border-cyan-400/50 bg-gradient-to-b from-cyan-500/10 via-zinc-900/85 to-zinc-900 shadow-lg shadow-cyan-950/25'
                          : hasBonus
                            ? 'border-fuchsia-500/50 bg-gradient-to-b from-fuchsia-500/12 via-zinc-900/85 to-zinc-900 shadow-lg shadow-fuchsia-950/25'
                            : 'border-zinc-800 bg-zinc-900/60 hover:border-zinc-700'
                      }`}
                    >
                      <div className="space-y-4">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <Crown className="h-4 w-4 text-amber-400" />
                            <h4 className="text-base font-bold text-white">{plan.name}</h4>
                          </div>
                          {isCurrentActive && (
                            <span className="rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[10px] font-bold text-emerald-300 uppercase">
                              Plan Actual
                            </span>
                          )}
                        </div>

                        {/* Badge promocional de días gratis si aplica al usuario */}
                        {hasBonus && (
                          <div className="rounded-xl border border-fuchsia-400/40 bg-gradient-to-r from-fuchsia-600/25 to-amber-500/20 px-3 py-2 text-xs font-extrabold text-fuchsia-100 shadow-sm">
                            🎁 {plan.bonusLabel}
                          </div>
                        )}

                        {/* Precio y Descuento */}
                        <div>
                          <div className="flex items-baseline gap-2">
                            <span className="text-3xl font-extrabold text-white">
                              ${plan.finalPrice.toFixed(2)}
                            </span>
                            <span className="text-xs text-zinc-400">
                              USD / {plan.durationDays} días
                            </span>
                          </div>
                          {plan.discountPercent > 0 && (
                            <div className="mt-1 flex items-center gap-2">
                              <span className="text-xs text-zinc-500 line-through">
                                ${plan.price.toFixed(2)} USD
                              </span>
                              <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                                AHORRA {plan.discountPercent}%
                              </span>
                            </div>
                          )}
                        </div>

                        {plan.description && (
                          <p className="text-xs leading-relaxed text-zinc-400">
                            {plan.description}
                          </p>
                        )}

                        {/* Juegos incluidos */}
                        <div className="space-y-2 border-t border-zinc-800/80 pt-3">
                          <p className="text-[11px] font-semibold tracking-wide text-zinc-400 uppercase">
                            Juegos incluidos ({plan.planGames.length})
                          </p>
                          {plan.planGames.length === 0 ? (
                            <p className="text-xs text-zinc-500">Sin juegos asignados.</p>
                          ) : (
                            <ul className="space-y-1.5 text-xs text-zinc-200">
                              {plan.planGames.map((g) => (
                                <li key={g.id} className="flex items-center gap-2">
                                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-cyan-400" />
                                  <span className="truncate">{g.name}</span>
                                  {g.isBeta && (
                                    <span className="inline-flex items-center gap-0.5 rounded bg-amber-500/20 px-1.5 py-0.5 text-[9px] font-bold text-amber-300">
                                      <FlaskConical className="h-2.5 w-2.5" />
                                      BETA
                                    </span>
                                  )}
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      </div>

                      <div className="mt-6 border-t border-zinc-800 pt-4">
                        <button
                          type="button"
                          disabled={hasPending}
                          onClick={() => openCheckout(plan)}
                          className={`w-full rounded-xl px-4 py-2.5 text-xs font-bold transition ${
                            hasPending
                              ? 'cursor-not-allowed border border-amber-500/30 bg-amber-500/10 text-amber-300/80'
                              : 'bg-gradient-to-r from-fuchsia-600 to-cyan-500 text-white hover:brightness-110'
                          }`}
                        >
                          {hasPending
                            ? 'Pago en revisión'
                            : isCurrentActive
                              ? 'Renovar / Elegir Plan'
                              : 'Elegir Plan'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}

      {/* Modal de Checkout */}
      {checkoutPlan && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-zinc-800 bg-zinc-900 p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h3 className="flex items-center gap-2 text-lg font-bold text-white">
                  <Crown className="h-5 w-5 text-amber-400" />
                  Activar {checkoutPlan.name}
                </h3>
                <p className="text-xs text-zinc-400">
                  Revisa los días incluidos, elige tu forma de pago y envía tu comprobante.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCheckoutPlan(null)}
                className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSubmitCheckout(e)} className="space-y-4">
              {/* Resumen de días y precio */}
              <div className="space-y-2 rounded-2xl border border-cyan-500/30 bg-cyan-950/20 p-4 text-xs">
                <div className="flex items-center justify-between text-zinc-300">
                  <span>Duración base del plan:</span>
                  <span className="font-semibold text-white">{checkoutPlan.durationDays} días</span>
                </div>
                {checkoutPlan.eligibleBonusDays > 0 && (
                  <div className="flex items-center justify-between text-fuchsia-300">
                    <span className="inline-flex items-center gap-1 font-medium">
                      <Gift className="h-3.5 w-3.5" />
                      Días gratuitos promocionales:
                    </span>
                    <span className="font-bold">+{checkoutPlan.eligibleBonusDays} días gratis</span>
                  </div>
                )}
                <div className="flex items-center justify-between border-t border-zinc-800 pt-2 text-sm font-bold text-cyan-200">
                  <span>Total de días que recibirás:</span>
                  <span>{checkoutPlan.totalDaysWithBonus} días</span>
                </div>
                <div className="flex items-center justify-between pt-1 text-sm font-extrabold text-white">
                  <span>Monto total a pagar:</span>
                  <div className="flex items-baseline gap-2">
                    {checkoutPlan.discountPercent > 0 && (
                      <span className="text-xs font-normal text-zinc-500 line-through">
                        ${checkoutPlan.price.toFixed(2)}
                      </span>
                    )}
                    <span className="text-emerald-300">
                      ${checkoutPlan.finalPrice.toFixed(2)} USD
                    </span>
                  </div>
                </div>
              </div>

              {/* Formas de Pago */}
              {checkoutPlan.finalPrice > 0 ? (
                <>
                  <div className="space-y-2">
                    <label className="text-xs font-semibold text-zinc-300">
                      Selecciona una forma de pago
                    </label>
                    {paymentMethods.length === 0 ? (
                      <div className="flex items-center gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-200">
                        <AlertTriangle className="h-4 w-4 shrink-0" />
                        No hay formas de pago activas configuradas por el administrador.
                      </div>
                    ) : (
                      <div className="grid gap-2 sm:grid-cols-3">
                        {paymentMethods.map((method) => {
                          const isSelected = method.id === selectedMethodId;
                          return (
                            <button
                              key={method.id}
                              type="button"
                              onClick={() => {
                                setSelectedMethodId(method.id);
                                setCopiedDetails(false);
                              }}
                              className={`flex flex-col items-center gap-1.5 rounded-xl border p-3 text-center transition ${
                                isSelected
                                  ? 'border-fuchsia-500 bg-fuchsia-500/15 text-white'
                                  : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200'
                              }`}
                            >
                              {renderPaymentIcon(method.iconType)}
                              <span className="text-xs font-bold">{method.name}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Instrucciones de la forma de pago seleccionada */}
                  {selectedMethod && (
                    <div className="space-y-2 rounded-xl border border-zinc-800 bg-zinc-950 p-4">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-white">
                          <Wallet className="h-3.5 w-3.5 text-cyan-400" />
                          Datos para pagar con {selectedMethod.name}
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleCopyDetails()}
                          className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2 py-1 text-[11px] text-zinc-200 hover:bg-zinc-800"
                        >
                          {copiedDetails ? (
                            <Check className="h-3 w-3 text-emerald-400" />
                          ) : (
                            <Copy className="h-3 w-3" />
                          )}
                          Copiar
                        </button>
                      </div>
                      <p className="whitespace-pre-wrap text-xs leading-relaxed text-zinc-300">
                        {selectedMethod.details}
                      </p>
                    </div>
                  )}

                  {/* Referencia / Comprobante */}
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-zinc-300">
                      Número de referencia / comprobante
                    </label>
                    <input
                      type="text"
                      required={selectedMethod?.providerType === 'MANUAL'}
                      value={paymentReference}
                      onChange={(e) => setPaymentReference(e.target.value)}
                      placeholder="Ej: Order ID, ID de transacción PayPal o últimos 8 dígitos"
                      className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-fuchsia-500 focus:outline-none"
                    />
                  </div>
                </>
              ) : (
                <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3.5 text-xs text-emerald-200">
                  Este plan tiene un monto final de <strong>$0.00 USD</strong>. Se activará de forma
                  inmediata al confirmar.
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCheckoutPlan(null)}
                  className="rounded-xl border border-zinc-700 px-4 py-2 text-xs text-zinc-300"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={
                    isSubmitting || (checkoutPlan.finalPrice > 0 && paymentMethods.length === 0)
                  }
                  className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-fuchsia-600 to-cyan-500 px-5 py-2 text-xs font-bold text-white transition hover:brightness-110 disabled:opacity-50"
                >
                  {isSubmitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {checkoutPlan.finalPrice <= 0 ? 'Activar Gratis Ahora' : 'Enviar Comprobante'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
