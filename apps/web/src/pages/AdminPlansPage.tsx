import { useEffect, useState, type FormEvent } from 'react';
import {
  calculateDiscountedPrice,
  type DiscountCondition,
  type FreeDaysCondition,
  type TrialCondition,
} from '@tiksync/shared';
import {
  Calendar,
  Check,
  Clock,
  Crown,
  Edit3,
  FlaskConical,
  Gamepad2,
  Gift,
  Loader2,
  Percent,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import { ConfirmModal } from '../components/ConfirmModal';
import {
  api,
  type AdminGameSummary,
  type AdminSubscriptionPlanRow,
} from '../lib/api';
import { useTikSyncStore } from '../store/useTikSyncStore';

interface PlanFormState {
  id: string | null;
  name: string;
  description: string;
  price: string;
  discountPercent: string;
  discountCondition: DiscountCondition;
  discountStartDate: string;
  discountEndDate: string;
  durationDays: string;
  freeDays: string;
  freeDaysCondition: FreeDaysCondition;
  freeDaysStartDate: string;
  freeDaysEndDate: string;
  trialDays: string;
  trialCondition: TrialCondition;
  trialStartDate: string;
  trialEndDate: string;
  isActive: boolean;
  externalPayPalPlanId: string;
  gameIds: string[];
}

const EMPTY_PLAN_FORM: PlanFormState = {
  id: null,
  name: '',
  description: '',
  price: '9.99',
  discountPercent: '0',
  discountCondition: 'ALWAYS',
  discountStartDate: '',
  discountEndDate: '',
  durationDays: '30',
  freeDays: '0',
  freeDaysCondition: 'NONE',
  freeDaysStartDate: '',
  freeDaysEndDate: '',
  trialDays: '0',
  trialCondition: 'NONE',
  trialStartDate: '',
  trialEndDate: '',
  isActive: true,
  externalPayPalPlanId: '',
  gameIds: [],
};

const DISCOUNT_CONDITION_LABELS: Record<DiscountCondition, string> = {
  ALWAYS: 'Aplica a todos los usuarios',
  FIRST_TIME_USER: 'Solo usuarios nuevos (1ra compra)',
  DATE_RANGE: 'Por rango de fechas promocional',
};

const FREE_DAYS_CONDITION_LABELS: Record<FreeDaysCondition, string> = {
  NONE: 'Sin días gratis',
  FIRST_PURCHASE: 'Solo en la primera compra del usuario',
  DATE_RANGE: 'Por rango de fechas promocional',
  ALWAYS: 'Siempre activo en este plan',
};

const TRIAL_CONDITION_LABELS: Record<TrialCondition, string> = {
  NONE: 'Sin período de prueba',
  FIRST_TIME_USER: 'Solo usuarios nuevos (primera vez)',
  DATE_RANGE: 'Por rango de fechas promocional',
  ALWAYS: 'Disponible siempre (1 vez por plan)',
};

function toDateTimeLocalValue(iso: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function AdminPlansPage() {
  const pushToast = useTikSyncStore((s) => s.pushToast);

  const [plans, setPlans] = useState<AdminSubscriptionPlanRow[]>([]);
  const [games, setGames] = useState<AdminGameSummary[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [form, setForm] = useState<PlanFormState>(EMPTY_PLAN_FORM);
  const [isSaving, setIsSaving] = useState(false);
  const [planToDelete, setPlanToDelete] = useState<AdminSubscriptionPlanRow | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const loadData = async (): Promise<void> => {
    setIsLoading(true);
    try {
      const [plansList, gamesList] = await Promise.all([
        api.adminGetPlans(),
        api.adminGetGames(),
      ]);
      setPlans(plansList);
      setGames(gamesList);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'No se pudieron cargar los planes.';
      pushToast('error', msg);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const openCreateModal = (): void => {
    setForm(EMPTY_PLAN_FORM);
    setIsModalOpen(true);
  };

  const openEditModal = (plan: AdminSubscriptionPlanRow): void => {
    setForm({
      id: plan.id,
      name: plan.name,
      description: plan.description ?? '',
      price: String(plan.price),
      discountPercent: String(plan.discountPercent),
      discountCondition: plan.discountCondition,
      discountStartDate: toDateTimeLocalValue(plan.discountStartDate),
      discountEndDate: toDateTimeLocalValue(plan.discountEndDate),
      durationDays: String(plan.durationDays),
      freeDays: String(plan.freeDays),
      freeDaysCondition: plan.freeDaysCondition,
      freeDaysStartDate: toDateTimeLocalValue(plan.freeDaysStartDate),
      freeDaysEndDate: toDateTimeLocalValue(plan.freeDaysEndDate),
      trialDays: String(plan.trialDays),
      trialCondition: plan.trialCondition,
      trialStartDate: toDateTimeLocalValue(plan.trialStartDate),
      trialEndDate: toDateTimeLocalValue(plan.trialEndDate),
      isActive: plan.isActive,
      externalPayPalPlanId: plan.externalPayPalPlanId ?? '',
      gameIds: plan.planGames.map((g) => g.id),
    });
    setIsModalOpen(true);
  };

  const toggleGameSelection = (gameId: string): void => {
    setForm((prev) => ({
      ...prev,
      gameIds: prev.gameIds.includes(gameId)
        ? prev.gameIds.filter((id) => id !== gameId)
        : [...prev.gameIds, gameId],
    }));
  };

  const parsedPrice = Number.parseFloat(form.price) || 0;
  const parsedDiscount = Math.min(100, Math.max(0, Number.parseInt(form.discountPercent, 10) || 0));
  const previewFinalPrice = calculateDiscountedPrice(parsedPrice, parsedDiscount);
  const parsedFreeDays = Math.max(0, Number.parseInt(form.freeDays, 10) || 0);
  const parsedTrialDays = Math.max(0, Number.parseInt(form.trialDays, 10) || 0);

  const handleSave = async (e: FormEvent): Promise<void> => {
    e.preventDefault();
    setIsSaving(true);
    try {
      const isDiscountDateRange =
        parsedDiscount > 0 && form.discountCondition === 'DATE_RANGE';
      const isDateRange = parsedFreeDays > 0 && form.freeDaysCondition === 'DATE_RANGE';
      const isTrialDateRange = parsedTrialDays > 0 && form.trialCondition === 'DATE_RANGE';
      const payload = {
        name: form.name.trim(),
        description: form.description.trim() || null,
        price: parsedPrice,
        discountPercent: parsedDiscount,
        discountCondition:
          parsedDiscount === 0 ? ('ALWAYS' as const) : form.discountCondition,
        discountStartDate:
          isDiscountDateRange && form.discountStartDate
            ? new Date(form.discountStartDate).toISOString()
            : null,
        discountEndDate:
          isDiscountDateRange && form.discountEndDate
            ? new Date(form.discountEndDate).toISOString()
            : null,
        durationDays: Math.max(1, Number.parseInt(form.durationDays, 10) || 30),
        freeDays: form.freeDaysCondition === 'NONE' ? 0 : parsedFreeDays,
        freeDaysCondition: parsedFreeDays === 0 ? ('NONE' as const) : form.freeDaysCondition,
        freeDaysStartDate:
          isDateRange && form.freeDaysStartDate
            ? new Date(form.freeDaysStartDate).toISOString()
            : null,
        freeDaysEndDate:
          isDateRange && form.freeDaysEndDate
            ? new Date(form.freeDaysEndDate).toISOString()
            : null,
        trialDays: form.trialCondition === 'NONE' ? 0 : parsedTrialDays,
        trialCondition: parsedTrialDays === 0 ? ('NONE' as const) : form.trialCondition,
        trialStartDate:
          isTrialDateRange && form.trialStartDate
            ? new Date(form.trialStartDate).toISOString()
            : null,
        trialEndDate:
          isTrialDateRange && form.trialEndDate
            ? new Date(form.trialEndDate).toISOString()
            : null,
        isActive: form.isActive,
        externalPayPalPlanId: form.externalPayPalPlanId.trim() || null,
        gameIds: form.gameIds,
      };

      if (form.id) {
        await api.adminUpdatePlan(form.id, payload);
        pushToast('success', `Plan "${payload.name}" actualizado correctamente.`);
      } else {
        await api.adminCreatePlan(payload);
        pushToast('success', `Plan "${payload.name}" creado correctamente.`);
      }

      setIsModalOpen(false);
      await loadData();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'No se pudo guardar el plan.';
      pushToast('error', msg);
    } finally {
      setIsSaving(false);
    }
  };

  const handleToggleActive = async (plan: AdminSubscriptionPlanRow): Promise<void> => {
    try {
      await api.adminUpdatePlan(plan.id, { isActive: !plan.isActive });
      pushToast(
        !plan.isActive ? 'success' : 'warning',
        !plan.isActive
          ? `Plan "${plan.name}" activado para nuevos suscriptores.`
          : `Plan "${plan.name}" desactivado.`,
      );
      await loadData();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'No se pudo cambiar el estado.';
      pushToast('error', msg);
    }
  };

  const handleDelete = (plan: AdminSubscriptionPlanRow): void => {
    setPlanToDelete(plan);
  };

  const confirmDelete = async (): Promise<void> => {
    if (!planToDelete) return;
    setIsDeleting(true);
    try {
      await api.adminDeletePlan(planToDelete.id);
      pushToast('info', `Plan "${planToDelete.name}" eliminado.`);
      setPlanToDelete(null);
      await loadData();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'No se pudo eliminar el plan.';
      pushToast('error', msg);
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-white">Planes de Suscripción</h2>
          <p className="mt-0.5 text-sm text-zinc-400">
            Configura precios, descuentos, días gratuitos promocionales y los juegos exactos que
            desbloquea cada plan.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadData()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs font-medium text-zinc-300 transition hover:bg-zinc-800"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Actualizar
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 rounded-xl bg-fuchsia-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-fuchsia-500"
          >
            <Plus className="h-4 w-4" />
            Nuevo Plan
          </button>
        </div>
      </div>

      {isLoading ? (
        <div className="flex h-48 items-center justify-center">
          <Loader2 className="h-6 w-6 animate-spin text-fuchsia-400" />
        </div>
      ) : plans.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-zinc-800 bg-zinc-900/40 p-12 text-center">
          <Crown className="mx-auto h-9 w-9 text-zinc-600" />
          <p className="mt-3 text-sm text-zinc-400">
            Todavía no has creado planes de suscripción. Crea el primero para monetizar tus juegos.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {plans.map((plan) => (
            <div
              key={plan.id}
              className={`flex flex-col justify-between rounded-2xl border p-5 transition ${plan.isActive
                  ? 'border-zinc-800 bg-zinc-900/70 hover:border-fuchsia-500/40'
                  : 'border-zinc-800/60 bg-zinc-950/60 opacity-75'
                }`}
            >
              <div className="space-y-3.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <Crown className="h-4 w-4 text-amber-400" />
                      <h3 className="text-base font-bold text-white">{plan.name}</h3>
                    </div>
                    <p className="mt-1 text-xs text-zinc-400">
                      {plan.description || 'Sin descripción.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleToggleActive(plan)}
                    className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${plan.isActive
                        ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                        : 'border-zinc-700 bg-zinc-800 text-zinc-400'
                      }`}
                  >
                    {plan.isActive ? 'ACTIVO' : 'INACTIVO'}
                  </button>
                </div>

                {/* Precio + Descuento */}
                <div className="rounded-xl border border-zinc-800/80 bg-zinc-950/80 p-3">
                  <div className="flex items-baseline gap-2">
                    <span className="text-2xl font-extrabold text-white">
                      ${plan.finalPrice.toFixed(2)}
                    </span>
                    {plan.discountPercent > 0 && (
                      <>
                        <span className="text-xs text-zinc-500 line-through">
                          ${plan.price.toFixed(2)}
                        </span>
                        <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                          -{plan.discountPercent}%
                        </span>
                      </>
                    )}
                    <span className="ml-auto text-xs text-zinc-400">
                      / {plan.durationDays} días
                    </span>
                  </div>

                  {plan.discountPercent > 0 && (
                    <div className="mt-2 flex items-start gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] text-emerald-200">
                      <Percent className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-300" />
                      <div>
                        <span className="font-bold">-{plan.discountPercent}% descuento</span> ·{' '}
                        {DISCOUNT_CONDITION_LABELS[plan.discountCondition]}
                        {plan.discountCondition === 'DATE_RANGE' &&
                          plan.discountStartDate &&
                          plan.discountEndDate && (
                            <p className="mt-0.5 text-[10px] text-emerald-300/90">
                              {new Date(plan.discountStartDate).toLocaleDateString('es-ES')} →{' '}
                              {new Date(plan.discountEndDate).toLocaleDateString('es-ES')}
                            </p>
                          )}
                      </div>
                    </div>
                  )}

                  {plan.freeDays > 0 && plan.freeDaysCondition !== 'NONE' && (
                    <div className="mt-2 flex items-start gap-1.5 rounded-lg border border-fuchsia-500/30 bg-fuchsia-500/10 px-2.5 py-1.5 text-[11px] text-fuchsia-200">
                      <Gift className="mt-0.5 h-3.5 w-3.5 shrink-0 text-fuchsia-300" />
                      <div>
                        <span className="font-bold">+{plan.freeDays} días gratis</span> ·{' '}
                        {FREE_DAYS_CONDITION_LABELS[plan.freeDaysCondition]}
                        {plan.freeDaysCondition === 'DATE_RANGE' &&
                          plan.freeDaysStartDate &&
                          plan.freeDaysEndDate && (
                            <p className="mt-0.5 text-[10px] text-fuchsia-300/90">
                              {new Date(plan.freeDaysStartDate).toLocaleDateString('es-ES')} →{' '}
                              {new Date(plan.freeDaysEndDate).toLocaleDateString('es-ES')}
                            </p>
                          )}
                      </div>
                    </div>
                  )}

                  {plan.trialDays > 0 && plan.trialCondition !== 'NONE' && (
                    <div className="mt-2 flex items-start gap-1.5 rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-2.5 py-1.5 text-[11px] text-cyan-200">
                      <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cyan-300" />
                      <div>
                        <span className="font-bold">
                          Prueba gratuita: {plan.trialDays} día{plan.trialDays === 1 ? '' : 's'} ($0)
                        </span>{' '}
                        · {TRIAL_CONDITION_LABELS[plan.trialCondition]}
                        {plan.trialCondition === 'DATE_RANGE' &&
                          plan.trialStartDate &&
                          plan.trialEndDate && (
                            <p className="mt-0.5 text-[10px] text-cyan-300/90">
                              {new Date(plan.trialStartDate).toLocaleDateString('es-ES')} →{' '}
                              {new Date(plan.trialEndDate).toLocaleDateString('es-ES')}
                            </p>
                          )}
                      </div>
                    </div>
                  )}
                </div>

                {/* Juegos incluidos */}
                <div className="space-y-1.5">
                  <p className="text-[11px] font-semibold tracking-wide text-zinc-400 uppercase">
                    Juegos desbloqueados ({plan.planGames.length})
                  </p>
                  {plan.planGames.length === 0 ? (
                    <p className="text-xs text-zinc-500">Ningún juego asignado todavía.</p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {plan.planGames.map((g) => (
                        <span
                          key={g.id}
                          className="inline-flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-950 px-2 py-1 text-[11px] text-zinc-200"
                        >
                          <Gamepad2 className="h-3 w-3 text-cyan-400" />
                          {g.name}
                          {g.isBeta && (
                            <span className="rounded bg-amber-500/20 px-1 text-[9px] font-bold text-amber-300">
                              BETA
                            </span>
                          )}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-zinc-800/80 pt-3">
                <span className="text-[11px] text-zinc-500">
                  {plan._count.subscriptions} suscripciones históricas
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => openEditModal(plan)}
                    className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1 text-xs font-medium text-zinc-200 hover:bg-zinc-800"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                    Editar
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(plan)}
                    className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-1.5 text-rose-300 hover:bg-rose-500/20"
                    title="Eliminar plan"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Modal Crear / Editar Plan */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-zinc-800 bg-zinc-900 p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-lg font-bold text-white">
                {form.id ? 'Editar Plan de Suscripción' : 'Crear Nuevo Plan de Suscripción'}
              </h3>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1 sm:col-span-2">
                  <label className="text-xs font-medium text-zinc-300">Nombre del Plan</label>
                  <input
                    type="text"
                    required
                    value={form.name}
                    onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                    placeholder="Ej: Plan Pro Streamer"
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100"
                  />
                </div>

                <div className="space-y-1 sm:col-span-2">
                  <label className="text-xs font-medium text-zinc-300">Descripción</label>
                  <textarea
                    rows={2}
                    value={form.description}
                    onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
                    placeholder="Resume los beneficios y juegos que incluye este plan..."
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-medium text-zinc-300">Precio base (USD)</label>
                  <input
                    type="number"
                    required
                    min="0"
                    step="0.01"
                    value={form.price}
                    onChange={(e) => setForm((p) => ({ ...p, price: e.target.value }))}
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100"
                  />
                </div>

                <div className="space-y-1">
                  <label className="flex items-center gap-1 text-xs font-medium text-zinc-300">
                    <Percent className="h-3.5 w-3.5 text-emerald-400" />
                    Descuento (%)
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="1"
                    value={form.discountPercent}
                    onChange={(e) => setForm((p) => ({ ...p, discountPercent: e.target.value }))}
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-medium text-zinc-300">Duración base (días)</label>
                  <input
                    type="number"
                    required
                    min="1"
                    max="3650"
                    value={form.durationDays}
                    onChange={(e) => setForm((p) => ({ ...p, durationDays: e.target.value }))}
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100"
                  />
                </div>

                <div className="flex flex-col justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2">
                  <span className="text-[11px] font-medium text-emerald-200">
                    Precio final con descuento
                  </span>
                  <div className="flex items-baseline gap-2">
                    <span className="text-xl font-extrabold text-white">
                      ${previewFinalPrice.toFixed(2)} USD
                    </span>
                    {parsedDiscount > 0 && (
                      <span className="text-xs text-zinc-400 line-through">
                        ${parsedPrice.toFixed(2)}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Condición de aplicación del descuento (visible solo cuando discountPercent > 0) */}
              {parsedDiscount > 0 && (
                <div className="space-y-3 rounded-2xl border border-emerald-500/30 bg-emerald-950/15 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Percent className="h-4 w-4 text-emerald-400" />
                      <h4 className="text-xs font-bold tracking-wide text-emerald-200 uppercase">
                        Condición del Descuento (-{parsedDiscount}%)
                      </h4>
                    </div>
                    <span className="text-[10px] text-emerald-300/80">
                      Controla quién ve y recibe este precio
                    </span>
                  </div>

                  <div className="space-y-1">
                    <label className="text-xs font-medium text-zinc-300">
                      Condición de aplicación (`discountCondition`)
                    </label>
                    <select
                      value={form.discountCondition}
                      onChange={(e) =>
                        setForm((p) => ({
                          ...p,
                          discountCondition: e.target.value as DiscountCondition,
                        }))
                      }
                      className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-100"
                    >
                      <option value="ALWAYS">Aplica a todos los usuarios</option>
                      <option value="FIRST_TIME_USER">
                        Solo usuarios nuevos (sin suscripción previa)
                      </option>
                      <option value="DATE_RANGE">
                        Por rango de fechas promocional
                      </option>
                    </select>
                  </div>

                  {form.discountCondition === 'DATE_RANGE' && (
                    <div className="grid gap-3 pt-1 sm:grid-cols-2">
                      <div className="space-y-1">
                        <label className="flex items-center gap-1 text-xs font-medium text-zinc-300">
                          <Calendar className="h-3.5 w-3.5 text-emerald-400" />
                          Inicio del descuento (`discountStartDate`)
                        </label>
                        <input
                          type="datetime-local"
                          required
                          value={form.discountStartDate}
                          onChange={(e) =>
                            setForm((p) => ({ ...p, discountStartDate: e.target.value }))
                          }
                          className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-100"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="flex items-center gap-1 text-xs font-medium text-zinc-300">
                          <Calendar className="h-3.5 w-3.5 text-emerald-400" />
                          Fin del descuento (`discountEndDate`)
                        </label>
                        <input
                          type="datetime-local"
                          required
                          value={form.discountEndDate}
                          onChange={(e) =>
                            setForm((p) => ({ ...p, discountEndDate: e.target.value }))
                          }
                          className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-100"
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Sección de Días Gratuitos Promocionales */}
              <div className="space-y-3 rounded-2xl border border-fuchsia-500/30 bg-fuchsia-950/15 p-4">
                <div className="flex items-center gap-2">
                  <Gift className="h-4 w-4 text-fuchsia-400" />
                  <h4 className="text-xs font-bold tracking-wide text-fuchsia-200 uppercase">
                    Días Gratuitos Promocionales
                  </h4>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-zinc-300">
                      Días gratuitos extra (`freeDays`)
                    </label>
                    <input
                      type="number"
                      min="0"
                      max="365"
                      value={form.freeDays}
                      onChange={(e) => {
                        const val = e.target.value;
                        const num = Number.parseInt(val, 10) || 0;
                        setForm((p) => ({
                          ...p,
                          freeDays: val,
                          freeDaysCondition:
                            num > 0 && p.freeDaysCondition === 'NONE'
                              ? 'FIRST_PURCHASE'
                              : num === 0
                                ? 'NONE'
                                : p.freeDaysCondition,
                        }));
                      }}
                      className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-xs font-medium text-zinc-300">
                      Condición de aplicación
                    </label>
                    <select
                      value={form.freeDaysCondition}
                      onChange={(e) =>
                        setForm((p) => ({
                          ...p,
                          freeDaysCondition: e.target.value as FreeDaysCondition,
                        }))
                      }
                      className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-100"
                    >
                      <option value="NONE">Sin días gratis</option>
                      <option value="FIRST_PURCHASE">
                        Solo en la primera compra del usuario
                      </option>
                      <option value="DATE_RANGE">Por rango de fechas promocional</option>
                      <option value="ALWAYS">Siempre activo en este plan</option>
                    </select>
                  </div>
                </div>

                {form.freeDaysCondition === 'DATE_RANGE' && (
                  <div className="grid gap-3 pt-1 sm:grid-cols-2">
                    <div className="space-y-1">
                      <label className="flex items-center gap-1 text-xs font-medium text-zinc-300">
                        <Calendar className="h-3.5 w-3.5 text-cyan-400" />
                        Fecha de inicio (`freeDaysStartDate`)
                      </label>
                      <input
                        type="datetime-local"
                        required
                        value={form.freeDaysStartDate}
                        onChange={(e) =>
                          setForm((p) => ({ ...p, freeDaysStartDate: e.target.value }))
                        }
                        className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-100"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="flex items-center gap-1 text-xs font-medium text-zinc-300">
                        <Calendar className="h-3.5 w-3.5 text-cyan-400" />
                        Fecha de fin (`freeDaysEndDate`)
                      </label>
                      <input
                        type="datetime-local"
                        required
                        value={form.freeDaysEndDate}
                        onChange={(e) =>
                          setForm((p) => ({ ...p, freeDaysEndDate: e.target.value }))
                        }
                        className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-100"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Sección de Días de Prueba Gratuita ($0 USD) */}
              <div className="space-y-3 rounded-2xl border border-cyan-500/30 bg-cyan-950/15 p-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Clock className="h-4 w-4 text-cyan-400" />
                    <h4 className="text-xs font-bold tracking-wide text-cyan-200 uppercase">
                      Días de Prueba Gratuita ($0 USD)
                    </h4>
                  </div>
                  <span className="text-[10px] text-cyan-300/80">
                    Independiente de los días gratis al pagar
                  </span>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-zinc-300">
                      Días de prueba (`trialDays`)
                    </label>
                    <input
                      type="number"
                      min="0"
                      max="365"
                      value={form.trialDays}
                      onChange={(e) => {
                        const val = e.target.value;
                        const num = Number.parseInt(val, 10) || 0;
                        setForm((p) => ({
                          ...p,
                          trialDays: val,
                          trialCondition:
                            num > 0 && p.trialCondition === 'NONE'
                              ? 'FIRST_TIME_USER'
                              : num === 0
                                ? 'NONE'
                                : p.trialCondition,
                        }));
                      }}
                      className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-xs font-medium text-zinc-300">
                      Condición de prueba
                    </label>
                    <select
                      value={form.trialCondition}
                      onChange={(e) =>
                        setForm((p) => ({
                          ...p,
                          trialCondition: e.target.value as TrialCondition,
                        }))
                      }
                      className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-100"
                    >
                      <option value="NONE">Sin período de prueba</option>
                      <option value="FIRST_TIME_USER">
                        Solo usuarios nuevos (primera vez)
                      </option>
                      <option value="DATE_RANGE">Por rango de fechas promocional</option>
                      <option value="ALWAYS">Siempre disponible (1 vez por plan)</option>
                    </select>
                  </div>
                </div>

                {form.trialCondition === 'DATE_RANGE' && (
                  <div className="grid gap-3 pt-1 sm:grid-cols-2">
                    <div className="space-y-1">
                      <label className="flex items-center gap-1 text-xs font-medium text-zinc-300">
                        <Calendar className="h-3.5 w-3.5 text-cyan-400" />
                        Inicio de prueba (`trialStartDate`)
                      </label>
                      <input
                        type="datetime-local"
                        required
                        value={form.trialStartDate}
                        onChange={(e) =>
                          setForm((p) => ({ ...p, trialStartDate: e.target.value }))
                        }
                        className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-100"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="flex items-center gap-1 text-xs font-medium text-zinc-300">
                        <Calendar className="h-3.5 w-3.5 text-cyan-400" />
                        Fin de prueba (`trialEndDate`)
                      </label>
                      <input
                        type="datetime-local"
                        required
                        value={form.trialEndDate}
                        onChange={(e) =>
                          setForm((p) => ({ ...p, trialEndDate: e.target.value }))
                        }
                        className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-100"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Selección de Juegos Incluidos */}
              <div className="space-y-2">
                <label className="text-xs font-semibold text-zinc-300">
                  Juegos que desbloquea este plan ({form.gameIds.length} seleccionados)
                </label>
                {games.length === 0 ? (
                  <p className="text-xs text-zinc-500">No hay juegos registrados todavía.</p>
                ) : (
                  <div className="grid gap-2 sm:grid-cols-2">
                    {games.map((g) => {
                      const checked = form.gameIds.includes(g.id);
                      return (
                        <button
                          key={g.id}
                          type="button"
                          onClick={() => toggleGameSelection(g.id)}
                          className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-left text-xs transition ${checked
                              ? 'border-cyan-400/60 bg-cyan-500/15 text-white'
                              : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:border-zinc-700'
                            }`}
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <span
                              className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${checked
                                  ? 'border-cyan-400 bg-cyan-400 text-zinc-950'
                                  : 'border-zinc-700 bg-zinc-900'
                                }`}
                            >
                              {checked && <Check className="h-3 w-3 stroke-[3]" />}
                            </span>
                            <span className="truncate font-medium">{g.name}</span>
                          </div>
                          <div className="flex shrink-0 items-center gap-1">
                            {g.isBeta && (
                              <span className="inline-flex items-center gap-0.5 rounded bg-amber-500/20 px-1.5 py-0.5 text-[9px] font-bold text-amber-300">
                                <FlaskConical className="h-2.5 w-2.5" />
                                BETA
                              </span>
                            )}
                            {!g.isActive && (
                              <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-[9px] text-zinc-400">
                                Oculto
                              </span>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* PayPal Plan ID futuro + Activo */}
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-zinc-300">
                    PayPal Plan ID externo (opcional)
                  </label>
                  <input
                    type="text"
                    value={form.externalPayPalPlanId}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, externalPayPalPlanId: e.target.value }))
                    }
                    placeholder="P-XXXXXXXXXXXX"
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 font-mono text-xs text-zinc-100"
                  />
                </div>

                <label className="flex items-center gap-2 self-end rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2.5 text-xs text-zinc-200">
                  <input
                    type="checkbox"
                    checked={form.isActive}
                    onChange={(e) => setForm((p) => ({ ...p, isActive: e.target.checked }))}
                    className="h-4 w-4 rounded accent-fuchsia-500"
                  />
                  Plan habilitado para nuevos suscriptores
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="rounded-xl border border-zinc-700 px-4 py-2 text-xs text-zinc-300"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="inline-flex items-center gap-2 rounded-xl bg-fuchsia-600 px-4 py-2 text-xs font-semibold text-white hover:bg-fuchsia-500 disabled:opacity-50"
                >
                  {isSaving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {form.id ? 'Guardar Cambios' : 'Crear Plan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmModal
        open={planToDelete !== null}
        variant="danger"
        title="Eliminar Plan de Suscripción"
        description={
          planToDelete
            ? `¿Eliminar permanentemente el plan "${planToDelete.name}"? Solo es posible si no tiene suscripciones históricas asociadas.`
            : ''
        }
        confirmLabel="Eliminar Plan"
        isLoading={isDeleting}
        onConfirm={confirmDelete}
        onCancel={() => setPlanToDelete(null)}
      />
    </div>
  );
}
