import { useEffect, useState, type FormEvent } from 'react';
import type { PaymentMethodDto, PaymentProviderType } from '@tiksync/shared';
import {
  Building2,
  Coins,
  CreditCard,
  Edit3,
  Loader2,
  Plus,
  RefreshCw,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import { ConfirmModal } from '../components/ConfirmModal';
import { useTranslation } from '../i18n';
import { api } from '../lib/api';
import { useTikSyncStore } from '../store/useTikSyncStore';

interface PaymentMethodFormState {
  id: string | null;
  name: string;
  providerType: PaymentProviderType;
  iconType: string;
  details: string;
  isActive: boolean;
}

const EMPTY_FORM: PaymentMethodFormState = {
  id: null,
  name: '',
  providerType: 'MANUAL',
  iconType: 'wallet',
  details: '',
  isActive: true,
};

const PROVIDER_LABELS: Record<PaymentProviderType, { label: string; badgeClass: string }> = {
  MANUAL: {
    label: 'MANUAL (Aprobación Admin)',
    badgeClass: 'border-zinc-700 bg-zinc-800 text-zinc-200',
  },
  BINANCE_PAY: {
    label: 'BINANCE PAY (API / Webhook)',
    badgeClass: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
  },
  PAYPAL: {
    label: 'PAYPAL (API / Webhook)',
    badgeClass: 'border-sky-500/40 bg-sky-500/15 text-sky-300',
  },
};

export function renderPaymentIcon(iconType: string) {
  switch (iconType.toLowerCase()) {
    case 'binance':
      return <Coins className="h-5 w-5 text-amber-400" />;
    case 'paypal':
      return <CreditCard className="h-5 w-5 text-sky-400" />;
    case 'bank':
      return <Building2 className="h-5 w-5 text-emerald-400" />;
    case 'card':
      return <CreditCard className="h-5 w-5 text-fuchsia-400" />;
    default:
      return <Wallet className="h-5 w-5 text-cyan-400" />;
  }
}

export function AdminPaymentMethodsPage() {
  const { t, tr } = useTranslation();
  const pushToast = useTikSyncStore((s) => s.pushToast);

  const providerLabel = (type: PaymentProviderType): string => {
    switch (type) {
      case 'MANUAL':
        return tr('MANUAL (Aprobación Admin)', 'MANUAL (Admin Approval)');
      case 'BINANCE_PAY':
        return 'BINANCE PAY (API / Webhook)';
      case 'PAYPAL':
        return 'PAYPAL (API / Webhook)';
    }
  };

  const [methods, setMethods] = useState<PaymentMethodDto[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [form, setForm] = useState<PaymentMethodFormState>(EMPTY_FORM);
  const [isSaving, setIsSaving] = useState(false);
  const [methodToDelete, setMethodToDelete] = useState<PaymentMethodDto | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const loadMethods = async (): Promise<void> => {
    setIsLoading(true);
    try {
      const list = await api.adminGetPaymentMethods();
      setMethods(list);
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : tr('No se pudieron cargar las formas de pago.', 'Could not load payment methods.');
      pushToast('error', msg);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void loadMethods();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const openCreateModal = (): void => {
    setForm(EMPTY_FORM);
    setIsModalOpen(true);
  };

  const openEditModal = (m: PaymentMethodDto): void => {
    setForm({
      id: m.id,
      name: m.name,
      providerType: m.providerType,
      iconType: m.iconType,
      details: m.details,
      isActive: m.isActive,
    });
    setIsModalOpen(true);
  };

  const handleSave = async (e: FormEvent): Promise<void> => {
    e.preventDefault();
    setIsSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        providerType: form.providerType,
        iconType: form.iconType,
        details: form.details.trim(),
        isActive: form.isActive,
      };

      if (form.id) {
        await api.adminUpdatePaymentMethod(form.id, payload);
        pushToast(
          'success',
          tr(`Forma de pago "${payload.name}" actualizada.`, `Payment method "${payload.name}" updated.`),
        );
      } else {
        await api.adminCreatePaymentMethod(payload);
        pushToast(
          'success',
          tr(`Forma de pago "${payload.name}" creada.`, `Payment method "${payload.name}" created.`),
        );
      }

      setIsModalOpen(false);
      await loadMethods();
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : tr('No se pudo guardar la forma de pago.', 'Could not save payment method.');
      pushToast('error', msg);
    } finally {
      setIsSaving(false);
    }
  };

  const handleToggleActive = async (m: PaymentMethodDto): Promise<void> => {
    try {
      await api.adminUpdatePaymentMethod(m.id, { isActive: !m.isActive });
      pushToast(
        !m.isActive ? 'success' : 'warning',
        !m.isActive
          ? tr(`"${m.name}" activada para el checkout.`, `"${m.name}" enabled for checkout.`)
          : tr(`"${m.name}" desactivada del checkout.`, `"${m.name}" disabled from checkout.`),
      );
      await loadMethods();
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : tr('No se pudo actualizar el estado.', 'Could not update status.');
      pushToast('error', msg);
    }
  };

  const handleDelete = (m: PaymentMethodDto): void => {
    setMethodToDelete(m);
  };

  const confirmDelete = async (): Promise<void> => {
    if (!methodToDelete) return;
    setIsDeleting(true);
    try {
      await api.adminDeletePaymentMethod(methodToDelete.id);
      pushToast(
        'info',
        tr(
          `Forma de pago "${methodToDelete.name}" eliminada.`,
          `Payment method "${methodToDelete.name}" deleted.`,
        ),
      );
      setMethodToDelete(null);
      await loadMethods();
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : tr('No se pudo eliminar la forma de pago.', 'Could not delete payment method.');
      pushToast('error', msg);
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-white">{t('admin.payments.title')}</h2>
          <p className="mt-0.5 text-sm text-zinc-400">
            {t('admin.payments.subtitle')}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadMethods()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs font-medium text-zinc-300 transition hover:bg-zinc-800"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            {t('common.refresh')}
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 rounded-xl bg-fuchsia-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-fuchsia-500"
          >
            <Plus className="h-4 w-4" />
            {t('admin.payments.newMethod')}
          </button>
        </div>
      </div>

      {isLoading ? (
        <div className="flex h-48 items-center justify-center">
          <Loader2 className="h-6 w-6 animate-spin text-fuchsia-400" />
        </div>
      ) : methods.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-zinc-800 bg-zinc-900/40 p-12 text-center">
          <Wallet className="mx-auto h-9 w-9 text-zinc-600" />
          <p className="mt-3 text-sm text-zinc-400">
            {tr('No hay formas de pago configuradas todavía.', 'No payment methods configured yet.')}
          </p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {methods.map((m) => {
            const providerInfo = PROVIDER_LABELS[m.providerType];
            return (
              <div
                key={m.id}
                className={`flex flex-col justify-between rounded-2xl border p-5 transition ${
                  m.isActive
                    ? 'border-zinc-800 bg-zinc-900/70 hover:border-cyan-500/40'
                    : 'border-zinc-800/60 bg-zinc-950/60 opacity-75'
                }`}
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-3">
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-zinc-800 bg-zinc-950">
                        {renderPaymentIcon(m.iconType)}
                      </div>
                      <div>
                        <h3 className="text-sm font-bold text-white">{m.name}</h3>
                        <span
                          className={`mt-1 inline-block rounded-full border px-2 py-0.5 text-[10px] font-semibold ${providerInfo.badgeClass}`}
                        >
                          {providerLabel(m.providerType)}
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => void handleToggleActive(m)}
                      className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${
                        m.isActive
                          ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                          : 'border-zinc-700 bg-zinc-800 text-zinc-400'
                      }`}
                    >
                      {m.isActive ? t('common.active') : t('common.inactive')}
                    </button>
                  </div>

                  <div className="rounded-xl border border-zinc-800/80 bg-zinc-950 p-3">
                    <p className="whitespace-pre-wrap text-xs leading-relaxed text-zinc-300">
                      {m.details}
                    </p>
                  </div>
                </div>

                <div className="mt-4 flex justify-end gap-1.5 border-t border-zinc-800/80 pt-3">
                  <button
                    type="button"
                    onClick={() => openEditModal(m)}
                    className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1 text-xs font-medium text-zinc-200 hover:bg-zinc-800"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                    {t('common.edit')}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(m)}
                    className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-1.5 text-rose-300 hover:bg-rose-500/20"
                    title={tr('Eliminar forma de pago', 'Delete payment method')}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal Crear / Editar Forma de Pago */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-2xl border border-zinc-800 bg-zinc-900 p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-lg font-bold text-white">
                {form.id ? tr('Editar Forma de Pago', 'Edit Payment Method') : t('admin.payments.newMethod')}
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
                  <label className="text-xs font-medium text-zinc-300">
                    {tr('Nombre visible', 'Display name')}
                  </label>
                  <input
                    type="text"
                    required
                    value={form.name}
                    onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                    placeholder={tr(
                      'Ej: Binance Pay, PayPal, Pago Móvil, Zelle',
                      'e.g. Binance Pay, PayPal, Bank Transfer, Zelle',
                    )}
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-medium text-zinc-300">
                    {tr('Tipo de Proveedor', 'Provider Type')}
                  </label>
                  <select
                    value={form.providerType}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        providerType: e.target.value as PaymentProviderType,
                      }))
                    }
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-100"
                  >
                    <option value="MANUAL">
                      {tr('MANUAL (Comprobante + Aprobación)', 'MANUAL (Receipt + Approval)')}
                    </option>
                    <option value="BINANCE_PAY">
                      {tr('BINANCE_PAY (Pasarela / Webhook)', 'BINANCE_PAY (Gateway / Webhook)')}
                    </option>
                    <option value="PAYPAL">
                      {tr('PAYPAL (Pasarela / Webhook)', 'PAYPAL (Gateway / Webhook)')}
                    </option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-medium text-zinc-300">{tr('Ícono', 'Icon')}</label>
                  <select
                    value={form.iconType}
                    onChange={(e) => setForm((p) => ({ ...p, iconType: e.target.value }))}
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-100"
                  >
                    <option value="binance">{tr('Binance / Cripto', 'Binance / Crypto')}</option>
                    <option value="paypal">{tr('PayPal / Tarjeta', 'PayPal / Card')}</option>
                    <option value="bank">{tr('Banco / Pago Móvil', 'Bank / Wire Transfer')}</option>
                    <option value="wallet">{tr('Billetera / Zelle', 'Wallet / Zelle')}</option>
                    <option value="card">{tr('Tarjeta Internacional', 'International Card')}</option>
                  </select>
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-zinc-300">
                  {tr(
                    'Datos de cuenta e instrucciones para el streamer',
                    'Account details and instructions for the streamer',
                  )}
                </label>
                <textarea
                  rows={4}
                  required
                  value={form.details}
                  onChange={(e) => setForm((p) => ({ ...p, details: e.target.value }))}
                  placeholder={tr(
                    'Correo, Binance ID, teléfono, banco, cédula e indicaciones para enviar el comprobante...',
                    'Email, Binance ID, phone, bank account, and instructions for sending receipt...',
                  )}
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100"
                />
              </div>

              <label className="flex items-center gap-2 text-xs text-zinc-300">
                <input
                  type="checkbox"
                  checked={form.isActive}
                  onChange={(e) => setForm((p) => ({ ...p, isActive: e.target.checked }))}
                  className="h-4 w-4 rounded accent-fuchsia-500"
                />
                {tr(
                  'Visible y activa en el checkout de suscripciones',
                  'Visible and active in subscription checkout',
                )}
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="rounded-xl border border-zinc-700 px-4 py-2 text-xs text-zinc-300"
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="inline-flex items-center gap-2 rounded-xl bg-fuchsia-600 px-4 py-2 text-xs font-semibold text-white hover:bg-fuchsia-500 disabled:opacity-50"
                >
                  {isSaving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {tr('Guardar Forma de Pago', 'Save Payment Method')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmModal
        open={methodToDelete !== null}
        variant="danger"
        title={tr('Eliminar Forma de Pago', 'Delete Payment Method')}
        description={
          methodToDelete
            ? tr(
                `¿Eliminar permanentemente la forma de pago "${methodToDelete.name}"? Ya no aparecerá disponible en el checkout.`,
                `Permanently delete payment method "${methodToDelete.name}"? It will no longer appear at checkout.`,
              )
            : ''
        }
        confirmLabel={t('common.delete')}
        isLoading={isDeleting}
        onConfirm={confirmDelete}
        onCancel={() => setMethodToDelete(null)}
      />
    </div>
  );
}
