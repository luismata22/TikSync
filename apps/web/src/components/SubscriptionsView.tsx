import { useEffect, useRef, useState, type FormEvent } from 'react';
import type {
  MySubscriptionSummary,
  PaymentMethodDto,
  StreamerPlanOffer,
} from '@tiksync/shared';
import {
  AlertTriangle,
  ArrowUpRight,
  CalendarClock,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Crown,
  ExternalLink,
  FlaskConical,
  Gamepad2,
  Gift,
  Loader2,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Wallet,
  X,
} from 'lucide-react';
import { useTranslation } from '../i18n';
import { api } from '../lib/api';
import { renderPaymentIcon } from '../pages/AdminPaymentMethodsPage';
import { useTikSyncStore } from '../store/useTikSyncStore';
import { ConfirmModal } from './ConfirmModal';
import { TutorialButton } from './TutorialButton';

interface BinanceCheckoutModalState {
  subscriptionId: string;
  planName: string;
  amountUsd: number;
  checkoutUrl: string;
  qrCodeUrl: string | null;
  universalUrl: string | null;
  merchantTradeNo: string | null;
}

/**
 * Vista "Suscripción y Plan" (sección `subscriptions` del menú granular).
 * Soporta:
 * - Días de Prueba Gratuita ($0) sin pago.
 * - Regla de Plan Único y Upgrade con desglose transparente de Prorrateo.
 * - Pagos directos idempotentes con PayPal (redirección + captura) y Binance Pay (QR + verificación).
 * - Pagos manuales (Pago Móvil, Zelle, Transferencia) con referencia y revisión administrativa.
 */
export function SubscriptionsView() {
  const { t, tr, locale } = useTranslation();
  const user = useTikSyncStore((s) => s.user);
  const setUser = useTikSyncStore((s) => s.setUser);
  const refreshGames = useTikSyncStore((s) => s.refreshGames);
  const pushToast = useTikSyncStore((s) => s.pushToast);

  const [summary, setSummary] = useState<MySubscriptionSummary | null>(null);
  const [plans, setPlans] = useState<StreamerPlanOffer[]>([]);
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethodDto[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [gatewayProcessingMessage, setGatewayProcessingMessage] = useState<string | null>(null);

  // Modal de confirmación para iniciar Prueba Gratuita
  const [trialPlanTarget, setTrialPlanTarget] = useState<StreamerPlanOffer | null>(null);
  const [isStartingTrial, setIsStartingTrial] = useState(false);

  // Estado del modal de checkout
  const [checkoutPlan, setCheckoutPlan] = useState<StreamerPlanOffer | null>(null);
  const [selectedMethodId, setSelectedMethodId] = useState<string>('');
  const [paymentReference, setPaymentReference] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [copiedDetails, setCopiedDetails] = useState(false);

  // Modal de pago directo Binance Pay (QR + enlace + verificación)
  const [binanceModal, setBinanceModal] = useState<BinanceCheckoutModalState | null>(null);
  const [isVerifyingGateway, setIsVerifyingGateway] = useState(false);
  const [isCancellingPending, setIsCancellingPending] = useState(false);

  const handledReturnRef = useRef(false);

  const refreshGlobalState = async (): Promise<void> => {
    await Promise.all([
      loadAll(),
      refreshGames(),
      api
        .getMe()
        .then((freshUser) => setUser(freshUser))
        .catch(() => undefined),
    ]);
  };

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
        err instanceof Error
          ? err.message
          : tr(
              'No se pudo cargar la información de suscripción.',
              'Could not load subscription information.',
            );
      pushToast('error', msg);
    } finally {
      setIsLoading(false);
    }
  };

  const cleanPaymentQueryParams = (): void => {
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete('payment');
      url.searchParams.delete('provider');
      url.searchParams.delete('token');
      url.searchParams.delete('PayerID');
      url.searchParams.delete('subscriptionId');
      url.searchParams.delete('tab');
      const nextUrl = `${url.pathname}${url.search ? url.search : ''}${url.hash}`;
      window.history.replaceState({}, '', nextUrl);
    } catch {
      // Ignorar si no está disponible history API
    }
  };

  // Procesar retorno automático de PayPal o Binance Pay al volver al dashboard
  useEffect(() => {
    if (handledReturnRef.current) return;
    handledReturnRef.current = true;

    const params = new URLSearchParams(window.location.search);
    const paymentEvent = params.get('payment');
    const token = params.get('token');
    const subscriptionId = params.get('subscriptionId');

    const processReturnAndLoad = async (): Promise<void> => {
      if (paymentEvent === 'paypal' && token) {
        setGatewayProcessingMessage(
          tr(
            'Confirmando y capturando tu pago con PayPal...',
            'Confirming and capturing your PayPal payment...',
          ),
        );
        try {
          const result = await api.capturePayPalOrder({
            orderId: token,
            ...(subscriptionId ? { subscriptionId } : {}),
          });
          pushToast(
            'success',
            tr(
              `¡Pago confirmado con PayPal! Tu plan "${result.subscription.plan.name}" ya está activo y enviamos tu factura por correo.`,
              `PayPal payment confirmed! Your "${result.subscription.plan.name}" plan is now active and we sent your invoice by email.`,
            ),
          );
        } catch (err: unknown) {
          const msg =
            err instanceof Error
              ? err.message
              : tr('No se pudo confirmar el pago con PayPal.', 'Could not confirm PayPal payment.');
          pushToast('error', msg);
        } finally {
          cleanPaymentQueryParams();
          setGatewayProcessingMessage(null);
          await refreshGlobalState();
        }
        return;
      }

      if (paymentEvent === 'binance' && subscriptionId) {
        setGatewayProcessingMessage(
          tr(
            'Verificando confirmación de pago con Binance Pay...',
            'Verifying Binance Pay payment confirmation...',
          ),
        );
        try {
          const result = await api.verifyBinanceOrder(subscriptionId);
          if (result.paid) {
            pushToast(
              'success',
              tr(
                `¡Pago confirmado con Binance Pay! Tu plan "${result.subscription.plan.name}" ya está activo y enviamos tu factura por correo.`,
                `Binance Pay payment confirmed! Your "${result.subscription.plan.name}" plan is now active and we sent your invoice by email.`,
              ),
            );
          } else {
            pushToast(
              'info',
              tr(
                `Tu orden de Binance Pay aún está en estado ${result.gatewayStatus}. Se activará automáticamente en cuanto se acredite.`,
                `Your Binance Pay order is still ${result.gatewayStatus}. It will activate automatically once credited.`,
              ),
            );
          }
        } catch (err: unknown) {
          const msg =
            err instanceof Error
              ? err.message
              : tr(
                  'No se pudo verificar el pago de Binance Pay.',
                  'Could not verify Binance Pay payment.',
                );
          pushToast('error', msg);
        } finally {
          cleanPaymentQueryParams();
          setGatewayProcessingMessage(null);
          await refreshGlobalState();
        }
        return;
      }

      if (paymentEvent === 'cancelled') {
        if (subscriptionId) {
          await api.cancelPendingGatewayCheckout(subscriptionId).catch(() => undefined);
        }
        cleanPaymentQueryParams();
        pushToast(
          'info',
          tr(
            'Proceso de pago cancelado. Puedes intentarlo nuevamente cuando quieras.',
            'Payment process cancelled. You can try again anytime.',
          ),
        );
        await loadAll();
        return;
      }

      await loadAll();
    };

    void processReturnAndLoad();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const openCheckout = (plan: StreamerPlanOffer): void => {
    if (summary?.hasPendingRequest) {
      pushToast(
        'warning',
        tr(
          'Tienes un pago pendiente o en revisión. Completa o espera su resolución antes de enviar otro.',
          'You have a pending payment under review. Complete or wait for it before starting another.',
        ),
      );
      return;
    }
    if (plan.upgradeAction === 'CURRENT' || plan.upgradeAction === 'LOWER_OR_EQUAL_BLOCKED') {
      pushToast(
        'warning',
        plan.blockedReason ?? tr('Ya cuentas con un plan activo vigente.', 'You already have an active plan.'),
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

  const confirmStartTrial = async (): Promise<void> => {
    if (!trialPlanTarget) return;
    setIsStartingTrial(true);
    try {
      const sub = await api.startFreeTrial(trialPlanTarget.id);
      pushToast(
        'success',
        tr(
          `¡Prueba gratuita de ${trialPlanTarget.eligibleTrialDays} días activada para "${sub.plan.name}"! Tus juegos ya están desbloqueados.`,
          `${trialPlanTarget.eligibleTrialDays}-day free trial activated for "${sub.plan.name}"! Your games are now unlocked.`,
        ),
      );
      setTrialPlanTarget(null);
      await refreshGlobalState();
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : tr('No se pudo iniciar la prueba gratuita.', 'Could not start free trial.');
      pushToast('error', msg);
    } finally {
      setIsStartingTrial(false);
    }
  };

  const selectedMethod = paymentMethods.find((m) => m.id === selectedMethodId) ?? null;

  const handleCopyDetails = async (): Promise<void> => {
    if (!selectedMethod) return;
    try {
      await navigator.clipboard.writeText(selectedMethod.details);
      setCopiedDetails(true);
      pushToast('success', tr('Datos de pago copiados al portapapeles.', 'Payment details copied to clipboard.'));
      window.setTimeout(() => setCopiedDetails(false), 2000);
    } catch {
      pushToast('error', tr('No se pudo copiar al portapapeles.', 'Could not copy to clipboard.'));
    }
  };

  const handleSubmitCheckout = async (e: FormEvent): Promise<void> => {
    e.preventDefault();
    if (!checkoutPlan) return;

    const effectivePrice = checkoutPlan.effectivePriceToPay;
    const isFree = effectivePrice <= 0;
    if (!isFree && !selectedMethod) {
      pushToast('warning', tr('Selecciona una forma de pago para continuar.', 'Select a payment method to continue.'));
      return;
    }
    if (!isFree && selectedMethod?.providerType === 'MANUAL' && !paymentReference.trim()) {
      pushToast(
        'warning',
        tr(
          'Ingresa el número de referencia o comprobante del pago.',
          'Enter your payment reference or receipt number.',
        ),
      );
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await api.requestSubscription({
        planId: checkoutPlan.id,
        paymentMethodId: isFree ? null : (selectedMethod?.id ?? null),
        paymentReference:
          selectedMethod?.providerType === 'MANUAL' ? paymentReference.trim() || null : null,
      });

      if (res.checkout.autoActivate) {
        pushToast(
          'success',
          tr(
            `¡Plan "${checkoutPlan.name}" activado inmediatamente! Tus juegos ya están desbloqueados.`,
            `Plan "${checkoutPlan.name}" activated immediately! Your games are now unlocked.`,
          ),
        );
        setCheckoutPlan(null);
        setPaymentReference('');
        await refreshGlobalState();
        return;
      }

      // Flujo directo PayPal -> Redirigir a approveUrl oficial de PayPal
      if (res.checkout.providerType === 'PAYPAL' && res.checkout.checkoutUrl) {
        pushToast('info', tr('Redirigiendo a PayPal para completar tu pago...', 'Redirecting to PayPal to complete payment...'));
        window.location.href = res.checkout.checkoutUrl;
        return;
      }

      // Flujo directo Binance Pay -> Mostrar modal con QR oficial y enlace directo
      if (res.checkout.providerType === 'BINANCE_PAY' && res.checkout.checkoutUrl) {
        setCheckoutPlan(null);
        setBinanceModal({
          subscriptionId: res.subscription.id,
          planName: checkoutPlan.name,
          amountUsd: effectivePrice,
          checkoutUrl: res.checkout.checkoutUrl,
          qrCodeUrl: res.checkout.qrCodeUrl ?? null,
          universalUrl: res.checkout.universalUrl ?? null,
          merchantTradeNo: res.checkout.externalTransactionId,
        });
        await loadAll();
        return;
      }

      // Flujo MANUAL -> Comprobante enviado para revisión del administrador
      pushToast(
        'success',
        tr(
          'Comprobante enviado correctamente. Un administrador lo verificará pronto y recibirás tu factura al aprobarse.',
          'Receipt submitted successfully. An administrator will review it soon and send your invoice upon approval.',
        ),
      );
      setCheckoutPlan(null);
      setPaymentReference('');
      await refreshGlobalState();
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : tr('No se pudo procesar tu solicitud de suscripción.', 'Could not process your subscription request.');
      pushToast('error', msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleVerifyPendingGateway = async (subscriptionId: string, providerType: string) => {
    setIsVerifyingGateway(true);
    try {
      if (providerType === 'BINANCE_PAY') {
        const res = await api.verifyBinanceOrder(subscriptionId);
        if (res.paid) {
          pushToast(
            'success',
            tr(
              `¡Pago verificado en Binance Pay! Tu plan "${res.subscription.plan.name}" ya está activo.`,
              `Binance Pay payment verified! Your "${res.subscription.plan.name}" plan is now active.`,
            ),
          );
          setBinanceModal(null);
          await refreshGlobalState();
        } else {
          pushToast(
            'info',
            tr(
              `Aún no se detecta el pago en Binance Pay (estado: ${res.gatewayStatus}). Si acabas de pagar, intenta de nuevo en unos segundos.`,
              `Payment not detected on Binance Pay yet (status: ${res.gatewayStatus}). If you just paid, retry in a few seconds.`,
            ),
          );
        }
      } else if (providerType === 'PAYPAL' && pendingSub?.externalTransactionId) {
        const res = await api.capturePayPalOrder({
          orderId: pendingSub.externalTransactionId,
          subscriptionId,
        });
        pushToast(
          'success',
          tr(
            `¡Pago confirmado con PayPal! Tu plan "${res.subscription.plan.name}" ya está activo.`,
            `PayPal payment confirmed! Your "${res.subscription.plan.name}" plan is now active.`,
          ),
        );
        await refreshGlobalState();
      }
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : tr('No se pudo verificar el estado del pago.', 'Could not verify payment status.');
      pushToast('error', msg);
    } finally {
      setIsVerifyingGateway(false);
    }
  };

  const handleCancelPendingGateway = async (subscriptionId: string): Promise<void> => {
    setIsCancellingPending(true);
    try {
      await api.cancelPendingGatewayCheckout(subscriptionId);
      setBinanceModal(null);
      pushToast(
        'info',
        tr(
          'Checkout pendiente cancelado. Ahora puedes elegir otro plan o método.',
          'Pending checkout cancelled. You can now choose another plan or payment method.',
        ),
      );
      await loadAll();
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : tr('No se pudo cancelar el intento pendiente.', 'Could not cancel pending attempt.');
      pushToast('error', msg);
    } finally {
      setIsCancellingPending(false);
    }
  };

  const activeSub = summary?.activeSubscriptions[0] ?? null;
  const pendingSub = summary?.pendingSubscription ?? null;
  const hasPending = summary?.hasPendingRequest ?? false;
  const isPendingDirectGateway =
    pendingSub?.paymentMethod?.providerType === 'PAYPAL' ||
    pendingSub?.paymentMethod?.providerType === 'BINANCE_PAY';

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
          <h2 className="text-2xl font-bold tracking-tight text-white">{t('subs.title')}</h2>
          <p className="mt-1 text-sm text-zinc-400">
            {t('subs.subtitle')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <TutorialButton section="subscriptions" />
          <button
            type="button"
            onClick={() => void loadAll()}
            className="inline-flex w-fit items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs font-medium text-zinc-300 transition hover:bg-zinc-800"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            {t('common.refresh')}
          </button>
        </div>
      </div>

      {/* Banner de procesamiento al regresar de PayPal / Binance Pay */}
      {gatewayProcessingMessage && (
        <div className="flex items-center gap-3 rounded-2xl border border-cyan-500/40 bg-cyan-500/10 p-4 text-sm text-cyan-200">
          <Loader2 className="h-5 w-5 animate-spin text-cyan-400" />
          <span className="font-semibold">{gatewayProcessingMessage}</span>
        </div>
      )}

      {isLoading ? (
        <div className="flex h-56 items-center justify-center">
          <Loader2 className="h-7 w-7 animate-spin text-fuchsia-400" />
        </div>
      ) : (
        <>
          {/* Aviso bloqueante si hay solicitud PENDING */}
          {pendingSub && (
            <div className="flex flex-col gap-3 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-5 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/20 text-amber-300">
                  <Clock className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-amber-200">
                    {isPendingDirectGateway
                      ? tr(
                          `Pago pendiente en ${pendingSub.paymentMethod?.name}`,
                          `Pending payment via ${pendingSub.paymentMethod?.name}`,
                        )
                      : tr('Tienes un pago en revisión', 'You have a payment under review')}
                  </h3>
                  <p className="mt-0.5 text-xs text-amber-100/80">
                    {isPendingDirectGateway ? (
                      <>
                        {tr('Generaste una orden para', 'You created an order for')}{' '}
                        <span className="font-bold">{pendingSub.plan.name}</span> ($
                        {pendingSub.amountPaid.toFixed(2)} USD {tr('vía', 'via')}{' '}
                        {pendingSub.paymentMethod?.name}
                        ).{' '}
                        {tr(
                          'Si ya completaste el pago, haz clic en verificar; si no lo completaste, puedes cancelar este intento.',
                          'If you already paid, click verify; otherwise you can cancel this attempt.',
                        )}
                      </>
                    ) : (
                      <>
                        {tr('Tu comprobante para', 'Your receipt for')}{' '}
                        <span className="font-bold">{pendingSub.plan.name}</span> ($
                        {pendingSub.amountPaid.toFixed(2)} USD {tr('vía', 'via')}{' '}
                        {pendingSub.paymentMethod?.name ?? tr('Pago Manual', 'Manual Payment')}){' '}
                        {tr(
                          'está siendo verificado por un administrador. No podrás enviar nuevas solicitudes hasta que sea procesada.',
                          'is being verified by an administrator. You cannot submit new requests until it is processed.',
                        )}
                      </>
                    )}
                  </p>
                  {pendingSub.paymentReference && (
                    <p className="mt-1 font-mono text-[11px] text-amber-200/90">
                      {tr('Referencia enviada', 'Submitted reference')}: {pendingSub.paymentReference}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {pendingSub.bonusDaysGranted > 0 && (
                  <span className="inline-flex w-fit shrink-0 items-center gap-1 rounded-full border border-fuchsia-400/40 bg-fuchsia-500/20 px-3 py-1 text-[11px] font-bold text-fuchsia-200">
                    <Gift className="h-3.5 w-3.5" />+
                    {tr(
                      `${pendingSub.bonusDaysGranted} días gratis reservados`,
                      `${pendingSub.bonusDaysGranted} bonus days reserved`,
                    )}
                  </span>
                )}
                {isPendingDirectGateway && pendingSub.paymentMethod && (
                  <>
                    <button
                      type="button"
                      disabled={isVerifyingGateway}
                      onClick={() =>
                        void handleVerifyPendingGateway(
                          pendingSub.id,
                          pendingSub.paymentMethod!.providerType,
                        )
                      }
                      className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-emerald-500 disabled:opacity-50"
                    >
                      {isVerifyingGateway && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      {tr('Verificar Pago', 'Verify Payment')}
                    </button>
                    <button
                      type="button"
                      disabled={isCancellingPending}
                      onClick={() => void handleCancelPendingGateway(pendingSub.id)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/15 px-3 py-1.5 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/25 disabled:opacity-50"
                    >
                      {isCancellingPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      {tr('Cancelar Intento', 'Cancel Attempt')}
                    </button>
                  </>
                )}
              </div>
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
                      ? tr(`Plan Activo: ${activeSub.plan.name}`, `Active Plan: ${activeSub.plan.name}`)
                      : user?.role === 'ADMIN'
                        ? tr('Acceso Administrativo Total', 'Full Administrative Access')
                        : tr('Sin suscripción activa', 'No active subscription')}
                  </h3>
                  {activeSub && (
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                        activeSub.isTrial
                          ? 'border-cyan-500/40 bg-cyan-500/15 text-cyan-300'
                          : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                      }`}
                    >
                      {activeSub.isTrial ? t('subs.trialBadge') : t('subs.status.ACTIVE')}
                    </span>
                  )}
                </div>

                {activeSub ? (
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-3 text-xs text-zinc-300">
                      {activeSub.expiresAt && (
                        <span className="inline-flex items-center gap-1.5">
                          <CalendarClock className="h-3.5 w-3.5 text-cyan-400" />
                          {activeSub.isTrial
                            ? tr('La prueba finaliza el ', 'Trial ends on ')
                            : tr('Vence el ', 'Expires on ')}
                          <strong className="text-white">
                            {new Date(activeSub.expiresAt).toLocaleDateString(locale, {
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
                          {tr(
                            `Recibiste +${activeSub.bonusDaysGranted} días gratis extra`,
                            `You received +${activeSub.bonusDaysGranted} extra free days`,
                          )}
                        </span>
                      )}
                    </div>
                    {activeSub.isTrial && (
                      <p className="text-[11px] text-cyan-200/80">
                        {tr(
                          'Al vencer tu período de prueba, los juegos se bloquearán automáticamente hasta que adquieras un plan. Puedes activar un plan pago en cualquier momento.',
                          'When your trial expires, games will automatically lock until you subscribe. You can upgrade to a paid plan anytime.',
                        )}
                      </p>
                    )}
                  </div>
                ) : user?.role === 'ADMIN' ? (
                  <p className="text-xs text-zinc-400">
                    {tr(
                      'Como administrador tienes acceso ilimitado a todos los juegos sin requerir suscripción.',
                      'As an administrator, you have unlimited access to all games without requiring a subscription.',
                    )}
                  </p>
                ) : (
                  <p className="text-xs text-zinc-400">
                    {tr(
                      'Elige uno de los planes activos abajo (o inicia una prueba gratuita si aplica) para desbloquear los juegos interactivos en tu panel.',
                      'Choose one of the active plans below (or start a free trial if eligible) to unlock interactive games.',
                    )}
                  </p>
                )}
              </div>

              {/* Juegos desbloqueados */}
              {unlockedGames.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-[11px] font-semibold tracking-wide text-zinc-400 uppercase">
                    {tr('Juegos desbloqueados', 'Unlocked games')} ({unlockedGames.length})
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
                            {t('common.beta')}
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
                {t('subs.availablePlans')}
              </h3>
            </div>

            {plans.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-zinc-800 bg-zinc-900/40 p-10 text-center text-sm text-zinc-400">
                {t('subs.noPlans')}
              </div>
            ) : (
              <div className="grid gap-4 lg:grid-cols-3">
                {plans.map((plan) => {
                  const isCurrentPaid = plan.upgradeAction === 'CURRENT';
                  const isBlockedLower = plan.upgradeAction === 'LOWER_OR_EQUAL_BLOCKED';
                  const isUpgrade = plan.upgradeAction === 'UPGRADE';
                  const isTrialConvert = plan.upgradeAction === 'TRIAL_CONVERT';
                  const isCurrentTrialCard = activeSub?.isTrial && activeSub.planId === plan.id;
                  const hasBonus = plan.eligibleBonusDays > 0 && plan.bonusLabel;
                  const canStartTrial = plan.canStartTrial && plan.eligibleTrialDays > 0;

                  return (
                    <div
                      key={plan.id}
                      className={`relative flex flex-col justify-between rounded-2xl border p-6 transition ${
                        isCurrentPaid || isCurrentTrialCard
                          ? 'border-cyan-400/50 bg-gradient-to-b from-cyan-500/10 via-zinc-900/85 to-zinc-900 shadow-lg shadow-cyan-950/25'
                          : isUpgrade
                            ? 'border-emerald-500/45 bg-gradient-to-b from-emerald-500/10 via-zinc-900/85 to-zinc-900 shadow-lg shadow-emerald-950/20'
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
                          {isCurrentPaid && (
                            <span className="rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[10px] font-bold text-emerald-300 uppercase">
                              {tr('Plan Actual', 'Current Plan')}
                            </span>
                          )}
                          {isCurrentTrialCard && (
                            <span className="rounded-full bg-cyan-500/20 px-2.5 py-0.5 text-[10px] font-bold text-cyan-300 uppercase">
                              {tr('En Prueba', 'On Trial')}
                            </span>
                          )}
                          {isUpgrade && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[10px] font-bold text-emerald-300 uppercase">
                              <TrendingUp className="h-3 w-3" />
                              Upgrade
                            </span>
                          )}
                        </div>

                        {/* Badge promocional de días gratis si aplica al usuario */}
                        {hasBonus && (
                          <div className="rounded-xl border border-fuchsia-400/40 bg-gradient-to-r from-fuchsia-600/25 to-amber-500/20 px-3 py-2 text-xs font-extrabold text-fuchsia-100 shadow-sm">
                            🎁 {plan.bonusLabel}
                          </div>
                        )}

                        {/* Badge de Prorrateo si es Upgrade */}
                        {isUpgrade && plan.proration && plan.proration.creditAmount > 0 && (
                          <div className="rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-3 py-2 text-xs text-emerald-100">
                            <p className="font-bold text-emerald-300">
                              {t('subs.prorationCredit', { credit: plan.proration.creditAmount.toFixed(2) })}
                            </p>
                            <p className="mt-0.5 text-[11px] text-emerald-200/80">
                              {tr(
                                `Por tus ${plan.proration.remainingDays} días restantes de ${plan.proration.currentPlanName}.`,
                                `From your ${plan.proration.remainingDays} remaining days of ${plan.proration.currentPlanName}.`,
                              )}
                            </p>
                          </div>
                        )}

                        {/* Precio y Descuento (condicionado a isDiscountEligible) */}
                        <div>
                          <div className="flex items-baseline gap-2">
                            <span className="text-3xl font-extrabold text-white">
                              ${(isUpgrade ? plan.effectivePriceToPay : plan.effectivePrice).toFixed(2)}
                            </span>
                            <span className="text-xs text-zinc-400">
                              USD / {t('subs.durationDays', { days: plan.durationDays })}
                            </span>
                          </div>
                          {isUpgrade && plan.proration && plan.proration.creditAmount > 0 ? (
                            <div className="mt-1 flex flex-wrap items-center gap-1.5">
                              <span className="text-xs text-zinc-500 line-through">
                                ${plan.effectivePrice.toFixed(2)} USD
                              </span>
                              <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                                {tr('CON PRORRATEO', 'PRORATED')}
                              </span>
                              {plan.isDiscountEligible && plan.effectiveDiscountPercent > 0 && (
                                <span className="rounded-full bg-fuchsia-500/20 px-2 py-0.5 text-[10px] font-bold text-fuchsia-200">
                                  -{plan.effectiveDiscountPercent}%
                                  {plan.discountLabel ? ` · ${plan.discountLabel}` : ''}
                                </span>
                              )}
                            </div>
                          ) : (
                            plan.isDiscountEligible &&
                            plan.effectiveDiscountPercent > 0 && (
                              <div className="mt-1.5 space-y-1">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="text-xs text-zinc-500 line-through">
                                    ${plan.price.toFixed(2)} USD
                                  </span>
                                  <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                                    {tr(`AHORRA ${plan.effectiveDiscountPercent}%`, `SAVE ${plan.effectiveDiscountPercent}%`)}
                                  </span>
                                  {plan.discountLabel && (
                                    <span className="rounded-full border border-amber-400/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-200">
                                      {plan.discountLabel}
                                    </span>
                                  )}
                                </div>
                                {plan.discountCondition === 'DATE_RANGE' && plan.discountEndDate && (
                                  <p className="text-[11px] text-amber-200/80">
                                    {tr('Válido hasta el ', 'Valid until ')}
                                    {new Date(plan.discountEndDate).toLocaleDateString(locale, {
                                      day: '2-digit',
                                      month: 'short',
                                      year: 'numeric',
                                    })}
                                  </p>
                                )}
                              </div>
                            )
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
                            {t('subs.includedGames')} ({plan.planGames.length})
                          </p>
                          {plan.planGames.length === 0 ? (
                            <p className="text-xs text-zinc-500">{t('subs.noGamesInPlan')}</p>
                          ) : (
                            <ul className="space-y-1.5 text-xs text-zinc-200">
                              {plan.planGames.map((g) => (
                                <li key={g.id} className="flex items-center gap-2">
                                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-cyan-400" />
                                  <span className="truncate">{g.name}</span>
                                  {g.isBeta && (
                                    <span className="inline-flex items-center gap-0.5 rounded bg-amber-500/20 px-1.5 py-0.5 text-[9px] font-bold text-amber-300">
                                      <FlaskConical className="h-2.5 w-2.5" />
                                      {t('common.beta')}
                                    </span>
                                  )}
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      </div>

                      <div className="mt-6 space-y-2 border-t border-zinc-800 pt-4">
                        {/* Aviso claro si intenta adquirir plan igual o inferior teniendo uno activo */}
                        {isBlockedLower && plan.blockedReason && (
                          <p className="rounded-lg border border-zinc-800 bg-zinc-950/90 px-2.5 py-2 text-[11px] leading-snug text-zinc-400">
                            {plan.blockedReason}
                          </p>
                        )}

                        {/* Botón de Prueba Gratuita ($0) si el usuario califica */}
                        {canStartTrial && (
                          <button
                            type="button"
                            disabled={hasPending}
                            onClick={() => setTrialPlanTarget(plan)}
                            className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-cyan-400/50 bg-cyan-500/15 px-4 py-2.5 text-xs font-bold text-cyan-200 transition hover:bg-cyan-500/25 disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            <Clock className="h-3.5 w-3.5" />
                            {t('subs.startFreeTrial', { days: plan.eligibleTrialDays })}
                          </button>
                        )}

                        <button
                          type="button"
                          disabled={hasPending || isCurrentPaid || isBlockedLower}
                          onClick={() => openCheckout(plan)}
                          className={`inline-flex w-full items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-bold transition ${
                            hasPending
                              ? 'cursor-not-allowed border border-amber-500/30 bg-amber-500/10 text-amber-300/80'
                              : isCurrentPaid
                                ? 'cursor-not-allowed border border-emerald-500/30 bg-emerald-500/10 text-emerald-300/90'
                                : isBlockedLower
                                  ? 'cursor-not-allowed border border-zinc-800 bg-zinc-900 text-zinc-500'
                                  : isUpgrade
                                    ? 'bg-gradient-to-r from-emerald-500 to-cyan-500 text-white hover:brightness-110 tiksync-on-solid'
                                    : 'bg-gradient-to-r from-fuchsia-600 to-cyan-500 text-white hover:brightness-110 tiksync-on-solid'
                          }`}
                        >
                          {hasPending ? (
                            tr('Pago pendiente / en revisión', 'Payment pending / under review')
                          ) : isCurrentPaid ? (
                            t('subs.currentActivePlanBtn')
                          ) : isBlockedLower ? (
                            tr('Ya cuentas con un plan activo', 'You already have an active plan')
                          ) : isUpgrade ? (
                            <>
                              <ArrowUpRight className="h-4 w-4" />
                              {tr(
                                `Mejorar Plan ($${plan.effectivePriceToPay.toFixed(2)} USD)`,
                                `Upgrade Plan ($${plan.effectivePriceToPay.toFixed(2)} USD)`,
                              )}
                            </>
                          ) : isTrialConvert ? (
                            tr('Activar Plan Completo', 'Activate Full Plan')
                          ) : (
                            t('subs.choosePlan')
                          )}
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

      {/* Modal de Confirmación para Iniciar Prueba Gratuita ($0) */}
      <ConfirmModal
        open={trialPlanTarget !== null}
        variant="info"
        title={tr('Iniciar Prueba Gratuita', 'Start Free Trial')}
        description={
          trialPlanTarget
            ? tr(
                `Activarás "${trialPlanTarget.name}" en modo Prueba Gratuita por ${trialPlanTarget.eligibleTrialDays} día${trialPlanTarget.eligibleTrialDays === 1 ? '' : 's'} a costo $0.00 USD sin ingresar método de pago. Al finalizar el período de prueba, los juegos volverán a bloquearse automáticamente hasta que elijas un plan.`,
                `You will activate "${trialPlanTarget.name}" as a ${trialPlanTarget.eligibleTrialDays}-day Free Trial at $0.00 USD with no payment method required. When the trial ends, games will lock automatically until you choose a plan.`,
              )
            : ''
        }
        confirmLabel={
          trialPlanTarget
            ? tr(
                `Activar ${trialPlanTarget.eligibleTrialDays} días gratis`,
                `Activate ${trialPlanTarget.eligibleTrialDays} free days`,
              )
            : tr('Activar Prueba', 'Activate Trial')
        }
        isLoading={isStartingTrial}
        onConfirm={confirmStartTrial}
        onCancel={() => setTrialPlanTarget(null)}
      />

      {/* Modal de Checkout (Soporta Prorrateo + PayPal Directo + Binance Pay Directo + Manual) */}
      {checkoutPlan && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-zinc-800 bg-zinc-900 p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h3 className="flex items-center gap-2 text-lg font-bold text-white">
                  <Crown className="h-5 w-5 text-amber-400" />
                  {checkoutPlan.upgradeAction === 'UPGRADE'
                    ? tr(`Mejorar a ${checkoutPlan.name}`, `Upgrade to ${checkoutPlan.name}`)
                    : tr(`Activar ${checkoutPlan.name}`, `Activate ${checkoutPlan.name}`)}
                </h3>
                <p className="text-xs text-zinc-400">
                  {checkoutPlan.upgradeAction === 'UPGRADE'
                    ? tr(
                        'Tu plan actual será reemplazado con el saldo a favor aplicado y renovación reiniciada.',
                        'Your current plan will be replaced with your prorated credit applied and a fresh billing period.',
                      )
                    : tr(
                        'Revisa los días incluidos y elige cómo deseas completar tu pago.',
                        'Review the included days and choose how to complete your payment.',
                      )}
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
              {/* Resumen de días y desglose de precio / prorrateo */}
              <div className="space-y-2 rounded-2xl border border-cyan-500/30 bg-cyan-950/20 p-4 text-xs">
                <div className="flex items-center justify-between text-zinc-300">
                  <span>{tr('Duración base del nuevo plan:', 'Base plan duration:')}</span>
                  <span className="font-semibold text-white">
                    {t('subs.durationDays', { days: checkoutPlan.durationDays })}
                  </span>
                </div>
                {checkoutPlan.eligibleBonusDays > 0 && (
                  <div className="flex items-center justify-between text-fuchsia-300">
                    <span className="inline-flex items-center gap-1 font-medium">
                      <Gift className="h-3.5 w-3.5" />
                      {tr('Días gratuitos promocionales:', 'Promotional bonus days:')}
                    </span>
                    <span className="font-bold">
                      {t('subs.bonusDays', { days: checkoutPlan.eligibleBonusDays })}
                    </span>
                  </div>
                )}
                <div className="flex items-center justify-between border-b border-zinc-800 pb-2 text-sm font-bold text-cyan-200">
                  <span>{tr('Total de días que recibirás:', 'Total days you will receive:')}</span>
                  <span>{t('subs.durationDays', { days: checkoutPlan.totalDaysWithBonus })}</span>
                </div>

                {/* Desglose financiero transparente */}
                <div className="space-y-1.5 pt-1">
                  <div className="flex items-center justify-between text-zinc-300">
                    <span className="flex flex-wrap items-center gap-1.5">
                      {tr('Costo del nuevo plan:', 'New plan price:')}
                      {checkoutPlan.isDiscountEligible && checkoutPlan.discountLabel && (
                        <span className="rounded-full border border-amber-400/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-200">
                          {checkoutPlan.discountLabel}
                        </span>
                      )}
                    </span>
                    <div className="flex items-baseline gap-2">
                      {checkoutPlan.isDiscountEligible &&
                        checkoutPlan.effectiveDiscountPercent > 0 && (
                          <span className="text-[11px] text-zinc-500 line-through">
                            ${checkoutPlan.price.toFixed(2)}
                          </span>
                        )}
                      <span className="font-semibold text-white">
                        ${checkoutPlan.effectivePrice.toFixed(2)} USD
                      </span>
                    </div>
                  </div>

                  {checkoutPlan.proration && checkoutPlan.proration.creditAmount > 0 && (
                    <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-emerald-200">
                      <div className="flex items-center justify-between font-bold">
                        <span>{tr('Saldo a favor por días restantes:', 'Credit for remaining days:')}</span>
                        <span className="text-emerald-300">
                          -${checkoutPlan.proration.creditAmount.toFixed(2)} USD
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-emerald-200/80">
                        {tr(
                          `${checkoutPlan.proration.remainingDays} días restantes de ${checkoutPlan.proration.currentPlanName} ($${checkoutPlan.proration.dailyRate.toFixed(2)}/día). Al completarse el pago, tu plan anterior pasará a EXPIRADO y el nuevo iniciará por ${checkoutPlan.totalDaysWithBonus} días completos.`,
                          `${checkoutPlan.proration.remainingDays} days remaining on ${checkoutPlan.proration.currentPlanName} ($${checkoutPlan.proration.dailyRate.toFixed(2)}/day). Upon payment, your previous plan expires and the new one starts for a full ${checkoutPlan.totalDaysWithBonus} days.`,
                        )}
                      </p>
                    </div>
                  )}

                  <div className="flex items-center justify-between border-t border-zinc-800 pt-2 text-sm font-extrabold text-white">
                    <span>{tr('Total a pagar ahora:', 'Total due now:')}</span>
                    <span className="text-base text-emerald-300">
                      ${checkoutPlan.effectivePriceToPay.toFixed(2)} USD
                    </span>
                  </div>
                </div>
              </div>

              {/* Formas de Pago */}
              {checkoutPlan.effectivePriceToPay > 0 ? (
                <>
                  <div className="space-y-2">
                    <label className="text-xs font-semibold text-zinc-300">
                      {tr('Selecciona una forma de pago', 'Select a payment method')}
                    </label>
                    {paymentMethods.length === 0 ? (
                      <div className="flex items-center gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-200">
                        <AlertTriangle className="h-4 w-4 shrink-0" />
                        {tr(
                          'No hay formas de pago activas configuradas por el administrador.',
                          'No active payment methods are configured by the administrator.',
                        )}
                      </div>
                    ) : (
                      <div className="grid gap-2 sm:grid-cols-3">
                        {paymentMethods.map((method) => {
                          const isSelected = method.id === selectedMethodId;
                          const isDirect =
                            method.providerType === 'PAYPAL' ||
                            method.providerType === 'BINANCE_PAY';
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
                              {isDirect && (
                                <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[9px] font-bold text-emerald-300 uppercase">
                                  {tr('Instantáneo', 'Instant')}
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Vista específica según proveedor: PAYPAL directo / BINANCE_PAY directo / MANUAL */}
                  {selectedMethod?.providerType === 'PAYPAL' ? (
                    <div className="space-y-2 rounded-xl border border-blue-500/35 bg-blue-950/20 p-4 text-xs text-blue-100">
                      <div className="flex items-center gap-2 font-bold text-white">
                        <ShieldCheck className="h-4 w-4 text-blue-400" />
                        {tr('Pago Directo Oficial con PayPal', 'Official Direct PayPal Checkout')}
                      </div>
                      <p className="leading-relaxed text-blue-100/80">
                        {tr(
                          'Serás redirigido de forma segura al checkout oficial de PayPal para aprobar el pago de',
                          'You will be securely redirected to official PayPal checkout to approve the payment of',
                        )}{' '}
                        <strong className="text-white">
                          ${checkoutPlan.effectivePriceToPay.toFixed(2)} USD
                        </strong>
                        .{' '}
                        {tr(
                          'Al confirmar, tu plan se activará al instante y enviaremos tu factura al correo sin esperas manuales.',
                          'Upon confirmation, your plan activates instantly and your invoice will be emailed automatically.',
                        )}
                      </p>
                    </div>
                  ) : selectedMethod?.providerType === 'BINANCE_PAY' ? (
                    <div className="space-y-2 rounded-xl border border-amber-500/35 bg-amber-950/20 p-4 text-xs text-amber-100">
                      <div className="flex items-center gap-2 font-bold text-white">
                        <QrCode className="h-4 w-4 text-amber-400" />
                        {tr(
                          'Pago Directo Oficial con Binance Pay (USDT)',
                          'Official Direct Binance Pay Checkout (USDT)',
                        )}
                      </div>
                      <p className="leading-relaxed text-amber-100/80">
                        {tr(
                          'Generaremos una orden oficial de Binance Pay por',
                          'We will generate an official Binance Pay order for',
                        )}{' '}
                        <strong className="text-white">
                          ${checkoutPlan.effectivePriceToPay.toFixed(2)} USDT
                        </strong>{' '}
                        {tr(
                          'con código QR y enlace directo. Tu suscripción se activará automáticamente al completarse el pago y recibirás tu factura por correo.',
                          'with a QR code and direct link. Your subscription activates automatically upon payment and you will receive your invoice by email.',
                        )}
                      </p>
                    </div>
                  ) : selectedMethod ? (
                    <>
                      <div className="space-y-2 rounded-xl border border-zinc-800 bg-zinc-950 p-4">
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-white">
                            <Wallet className="h-3.5 w-3.5 text-cyan-400" />
                            {tr(
                              `Datos para pagar con ${selectedMethod.name}`,
                              `Payment instructions for ${selectedMethod.name}`,
                            )}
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
                            {copiedDetails ? t('common.copied') : t('common.copy')}
                          </button>
                        </div>
                        <p className="whitespace-pre-wrap text-xs leading-relaxed text-zinc-300">
                          {selectedMethod.details}
                        </p>
                      </div>

                      <div className="space-y-1">
                        <label className="text-xs font-semibold text-zinc-300">
                          {t('subs.manualRefLabel')} <span className="text-rose-400">*</span>
                        </label>
                        <input
                          type="text"
                          required
                          value={paymentReference}
                          onChange={(e) => setPaymentReference(e.target.value)}
                          placeholder={t('subs.manualRefPlaceholder')}
                          className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-fuchsia-500 focus:outline-none"
                        />
                      </div>
                    </>
                  ) : null}
                </>
              ) : (
                <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3.5 text-xs text-emerald-200">
                  {tr('El total a pagar es', 'Total due is')} <strong>$0.00 USD</strong>
                  {checkoutPlan.proration
                    ? tr(
                        ' gracias a tu saldo a favor por prorrateo',
                        ' thanks to your prorated balance credit',
                      )
                    : ''}
                  .{' '}
                  {tr(
                    'Tu nuevo plan se activará de forma inmediata al confirmar.',
                    'Your new plan will activate immediately upon confirmation.',
                  )}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCheckoutPlan(null)}
                  className="rounded-xl border border-zinc-700 px-4 py-2 text-xs text-zinc-300"
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="submit"
                  disabled={
                    isSubmitting ||
                    (checkoutPlan.effectivePriceToPay > 0 && paymentMethods.length === 0)
                  }
                  className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-fuchsia-600 to-cyan-500 px-5 py-2 text-xs font-bold text-white transition hover:brightness-110 disabled:opacity-50"
                >
                  {isSubmitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {checkoutPlan.effectivePriceToPay <= 0
                    ? tr('Activar Gratis Ahora', 'Activate Free Now')
                    : selectedMethod?.providerType === 'PAYPAL'
                      ? `${t('subs.payWithPaypal')} ($${checkoutPlan.effectivePriceToPay.toFixed(2)} USD)`
                      : selectedMethod?.providerType === 'BINANCE_PAY'
                        ? `${t('subs.payWithBinance')} ($${checkoutPlan.effectivePriceToPay.toFixed(2)} USDT)`
                        : t('subs.submitManual')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal de Pago Directo Binance Pay (QR + Enlace Oficial + Verificación) */}
      {binanceModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-amber-500/40 bg-zinc-900 p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h3 className="flex items-center gap-2 text-base font-bold text-white">
                  <QrCode className="h-5 w-5 text-amber-400" />
                  {tr('Completar pago en Binance Pay', 'Complete payment in Binance Pay')}
                </h3>
                <p className="text-xs text-zinc-400">
                  {binanceModal.planName} ·{' '}
                  <strong className="text-amber-300">
                    ${binanceModal.amountUsd.toFixed(2)} USDT
                  </strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBinanceModal(null)}
                className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-4 text-center">
              {binanceModal.qrCodeUrl && (
                <div className="mx-auto w-fit rounded-2xl border border-zinc-800 bg-white p-3">
                  <img
                    src={binanceModal.qrCodeUrl}
                    alt={tr('Código QR de Binance Pay', 'Binance Pay QR Code')}
                    className="h-52 w-52 object-contain"
                  />
                </div>
              )}

              <p className="text-xs leading-relaxed text-zinc-300">
                {tr(
                  'Escanea el código QR desde tu app de Binance o abre el enlace oficial de checkout. En cuanto Binance confirme el pago, tu suscripción se activará automáticamente y recibirás tu factura por correo.',
                  'Scan the QR code from your Binance app or open the official checkout link. Once Binance confirms payment, your subscription activates automatically and your invoice is emailed.',
                )}
              </p>

              {binanceModal.merchantTradeNo && (
                <p className="font-mono text-[11px] text-zinc-500">
                  {tr('Orden', 'Order')}: {binanceModal.merchantTradeNo}
                </p>
              )}

              <div className="flex flex-col gap-2 pt-1">
                <a
                  href={binanceModal.checkoutUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 py-2.5 text-xs font-bold text-white transition hover:bg-amber-600 tiksync-on-solid"
                >
                  <ExternalLink className="h-4 w-4" />
                  {tr('Abrir Checkout de Binance Pay', 'Open Binance Pay Checkout')}
                </a>

                <button
                  type="button"
                  disabled={isVerifyingGateway}
                  onClick={() =>
                    void handleVerifyPendingGateway(binanceModal.subscriptionId, 'BINANCE_PAY')
                  }
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-4 py-2 text-xs font-bold text-emerald-200 transition hover:bg-emerald-500/25 disabled:opacity-50"
                >
                  {isVerifyingGateway && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {tr('Ya completé el pago — Verificar ahora', 'I already paid — Verify now')}
                </button>

                <button
                  type="button"
                  disabled={isCancellingPending}
                  onClick={() => void handleCancelPendingGateway(binanceModal.subscriptionId)}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-950 px-4 py-2 text-xs font-medium text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-200 disabled:opacity-50"
                >
                  {isCancellingPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {tr('Cancelar esta orden', 'Cancel this order')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
