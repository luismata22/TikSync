import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  DEFAULT_ALLOWED_MENUS,
  MENU_PERMISSION_DEFINITIONS,
  getCountryByCode,
  type UserRole,
} from '@tiksync/shared';
import {
  Ban,
  CheckCircle2,
  Crown,
  Edit3,
  KeyRound,
  Loader2,
  MailCheck,
  MailWarning,
  Plus,
  RefreshCw,
  Search,
  Shield,
  ShieldAlert,
  Trash2,
  UserCheck,
  UserX,
  Users,
  X,
} from 'lucide-react';
import { getLocalizedCountryName, useTranslation } from '../i18n';
import { api, type AdminSubscriptionPlanRow, type AdminUserRow } from '../lib/api';
import { useTikSyncStore } from '../store/useTikSyncStore';
import { ConfirmModal } from './ConfirmModal';
import { CountrySelector } from './CountrySelector';
import { UserMenuPermissionsModal } from './UserMenuPermissionsModal';

interface UserFormState {
  id: string | null;
  username: string;
  name: string;
  email: string;
  password: string;
  role: UserRole;
  isActive: boolean;
  emailVerified: boolean;
  tiktokUsername: string;
  robloxUsername: string;
  countryCode: string;
}

const EMPTY_USER_FORM: UserFormState = {
  id: null,
  username: '',
  name: '',
  email: '',
  password: '',
  role: 'STREAMER',
  isActive: true,
  emailVerified: true,
  tiktokUsername: '',
  robloxUsername: '',
  countryCode: 'VE',
};

export function AdminUsersPanel() {
  const { t, tr, locale, language } = useTranslation();
  const currentUser = useTikSyncStore((s) => s.user);
  const pushToast = useTikSyncStore((s) => s.pushToast);

  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'ALL' | UserRole>('ALL');
  const [busyId, setBusyId] = useState<string | null>(null);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [form, setForm] = useState<UserFormState>(EMPTY_USER_FORM);
  const [isSaving, setIsSaving] = useState(false);
  const [permissionsUser, setPermissionsUser] = useState<AdminUserRow | null>(null);
  const [userToDelete, setUserToDelete] = useState<AdminUserRow | null>(null);
  const [isDeletingUser, setIsDeletingUser] = useState(false);

  // Asignación manual de plan a un usuario y cancelación de plan actual (Regla de Plan Único)
  const [plans, setPlans] = useState<AdminSubscriptionPlanRow[]>([]);
  const [assignUser, setAssignUser] = useState<AdminUserRow | null>(null);
  const [assignPlanId, setAssignPlanId] = useState('');
  const [assignGrantBonus, setAssignGrantBonus] = useState(true);
  const [assignReference, setAssignReference] = useState('');
  const [isAssigningPlan, setIsAssigningPlan] = useState(false);
  const [cancelPlanUser, setCancelPlanUser] = useState<AdminUserRow | null>(null);
  const [isCancellingPlan, setIsCancellingPlan] = useState(false);

  const loadUsers = async (): Promise<void> => {
    setIsLoading(true);
    try {
      const [list, planList] = await Promise.all([api.adminGetUsers(), api.adminGetPlans()]);
      setUsers(list);
      setPlans(planList);
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : tr('No se pudieron cargar los usuarios.', 'Could not load users.');
      pushToast('error', msg);
    } finally {
      setIsLoading(false);
    }
  };

  const openAssignPlanModal = (u: AdminUserRow): void => {
    if (u.activeSubscription) {
      setCancelPlanUser(u);
      return;
    }
    setAssignUser(u);
    setAssignPlanId(plans.find((p) => p.isActive)?.id ?? plans[0]?.id ?? '');
    setAssignGrantBonus(true);
    setAssignReference('');
  };

  const confirmCancelActivePlan = async (): Promise<void> => {
    if (!cancelPlanUser?.activeSubscription) return;
    setIsCancellingPlan(true);
    setBusyId(cancelPlanUser.id);
    try {
      await api.adminCancelSubscription(cancelPlanUser.activeSubscription.id);
      pushToast(
        'warning',
        tr(
          `Plan "${cancelPlanUser.activeSubscription.planName}" cancelado para @${cancelPlanUser.username}. Ahora puedes asignarle un nuevo plan.`,
          `Plan "${cancelPlanUser.activeSubscription.planName}" cancelled for @${cancelPlanUser.username}. You can now assign a new plan.`,
        ),
      );
      setCancelPlanUser(null);
      await loadUsers();
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : tr('No se pudo cancelar el plan actual.', 'Could not cancel current plan.');
      pushToast('error', msg);
    } finally {
      setIsCancellingPlan(false);
      setBusyId(null);
    }
  };

  const handleAssignPlan = async (e: FormEvent): Promise<void> => {
    e.preventDefault();
    if (!assignUser || !assignPlanId) return;
    setIsAssigningPlan(true);
    try {
      const res = await api.adminAssignSubscription({
        userId: assignUser.id,
        planId: assignPlanId,
        grantBonusDays: assignGrantBonus,
        paymentReference: assignReference.trim() || null,
      });
      pushToast(
        'success',
        res.emailDelivery?.deliveredVia === 'smtp'
          ? tr(
              `Plan asignado a @${assignUser.username} y notificación enviada a ${assignUser.email}.`,
              `Plan assigned to @${assignUser.username} and notification sent to ${assignUser.email}.`,
            )
          : tr(
              `Plan asignado y activado correctamente para @${assignUser.username}.`,
              `Plan assigned and activated for @${assignUser.username}.`,
            ),
      );
      setAssignUser(null);
      await loadUsers();
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : tr('No se pudo asignar el plan.', 'Could not assign plan.');
      pushToast('error', msg);
    } finally {
      setIsAssigningPlan(false);
    }
  };

  useEffect(() => {
    void loadUsers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter !== 'ALL' && u.role !== roleFilter) return false;
      if (!q) return true;
      return (
        u.username.toLowerCase().includes(q) ||
        u.name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        (u.tiktokUsername?.toLowerCase().includes(q) ?? false) ||
        (u.robloxUsername?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [users, search, roleFilter]);

  const stats = useMemo(() => {
    return {
      total: users.length,
      admins: users.filter((u) => u.role === 'ADMIN').length,
      activeStreamers: users.filter((u) => u.role === 'STREAMER' && u.isActive).length,
      liveNow: users.filter((u) => u.liveStatus === 'CONNECTED').length,
    };
  }, [users]);

  const openCreateModal = (): void => {
    setForm(EMPTY_USER_FORM);
    setIsModalOpen(true);
  };

  const openEditModal = (u: AdminUserRow): void => {
    setForm({
      id: u.id,
      username: u.username,
      name: u.name,
      email: u.email,
      password: '',
      role: u.role,
      isActive: u.isActive,
      emailVerified: u.emailVerified,
      tiktokUsername: u.tiktokUsername ?? '',
      robloxUsername: u.robloxUsername ?? '',
      countryCode: u.countryCode ?? 'VE',
    });
    setIsModalOpen(true);
  };

  const handleSaveUser = async (e: FormEvent): Promise<void> => {
    e.preventDefault();
    setIsSaving(true);
    try {
      if (form.id) {
        await api.adminUpdateUser(form.id, {
          username: form.username.trim(),
          name: form.name.trim(),
          email: form.email.trim(),
          ...(form.password.trim() ? { password: form.password } : {}),
          role: form.role,
          isActive: form.isActive,
          emailVerified: form.emailVerified,
          tiktokUsername: form.tiktokUsername.trim() || null,
          robloxUsername: form.robloxUsername.trim() || null,
          countryCode: form.countryCode,
        });
        pushToast(
          'success',
          tr(
            `Usuario @${form.username.trim()} actualizado.`,
            `User @${form.username.trim()} updated.`,
          ),
        );
      } else {
        await api.adminCreateUser({
          username: form.username.trim(),
          name: form.name.trim(),
          email: form.email.trim(),
          password: form.password,
          role: form.role,
          isActive: form.isActive,
          emailVerified: form.emailVerified,
          subscriptionStatus: 'FREE',
          allowedMenus: [...DEFAULT_ALLOWED_MENUS],
          tiktokUsername: form.tiktokUsername.trim() || null,
          robloxUsername: form.robloxUsername.trim() || null,
          countryCode: form.countryCode,
        });
        pushToast(
          'success',
          tr(
            `Usuario @${form.username.trim()} (${form.role}) creado correctamente.`,
            `User @${form.username.trim()} (${form.role}) created successfully.`,
          ),
        );
      }
      setIsModalOpen(false);
      await loadUsers();
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : tr('No se pudo guardar el usuario.', 'Could not save user.');
      pushToast('error', msg);
    } finally {
      setIsSaving(false);
    }
  };

  const handleToggleRole = async (u: AdminUserRow): Promise<void> => {
    const nextRole: UserRole = u.role === 'ADMIN' ? 'STREAMER' : 'ADMIN';
    setBusyId(u.id);
    try {
      await api.adminUpdateUser(u.id, { role: nextRole });
      pushToast(
        'success',
        tr(`Rol de ${u.name} cambiado a ${nextRole}.`, `${u.name}’s role changed to ${nextRole}.`),
      );
      await loadUsers();
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : tr('No se pudo cambiar el rol.', 'Could not change role.');
      pushToast('error', msg);
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleActive = async (u: AdminUserRow): Promise<void> => {
    const nextActive = !u.isActive;
    setBusyId(u.id);
    try {
      await api.adminUpdateUser(u.id, { isActive: nextActive });
      pushToast(
        nextActive ? 'success' : 'warning',
        nextActive
          ? tr(`Cuenta de ${u.name} habilitada.`, `${u.name}’s account enabled.`)
          : tr(
              `Cuenta de ${u.name} inhabilitada y sesiones desconectadas.`,
              `${u.name}’s account disabled and active sessions disconnected.`,
            ),
      );
      await loadUsers();
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : tr('No se pudo cambiar el estado.', 'Could not change status.');
      pushToast('error', msg);
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteUser = (u: AdminUserRow): void => {
    setUserToDelete(u);
  };

  const confirmDeleteUser = async (): Promise<void> => {
    if (!userToDelete) return;
    setIsDeletingUser(true);
    setBusyId(userToDelete.id);
    try {
      await api.adminDeleteUser(userToDelete.id);
      pushToast('info', tr(`Usuario ${userToDelete.name} eliminado.`, `User ${userToDelete.name} deleted.`));
      setUserToDelete(null);
      await loadUsers();
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : tr('No se pudo eliminar el usuario.', 'Could not delete user.');
      pushToast('error', msg);
    } finally {
      setIsDeletingUser(false);
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-white">{t('admin.users.title')}</h2>
          <p className="mt-0.5 text-sm text-zinc-400">
            {t('admin.users.subtitle')}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadUsers()}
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
            {t('admin.users.newUser')}
          </button>
        </div>
      </div>

      {/* Métricas */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
          <p className="text-xs text-zinc-400">{tr('Usuarios registrados', 'Registered users')}</p>
          <p className="mt-1 text-2xl font-bold text-white">{stats.total}</p>
        </div>
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
          <p className="text-xs text-zinc-400">{tr('Streamers activos', 'Active streamers')}</p>
          <p className="mt-1 text-2xl font-bold text-emerald-400">{stats.activeStreamers}</p>
        </div>
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
          <p className="text-xs text-zinc-400">{tr('Administradores', 'Administrators')}</p>
          <p className="mt-1 text-2xl font-bold text-amber-400">{stats.admins}</p>
        </div>
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
          <p className="text-xs text-zinc-400">{tr('Lives conectados ahora', 'Connected lives now')}</p>
          <p className="mt-1 text-2xl font-bold text-fuchsia-400">{stats.liveNow}</p>
        </div>
      </div>

      {/* Filtros */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-zinc-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('admin.users.searchPlaceholder')}
            className="w-full rounded-xl border border-zinc-800 bg-zinc-900 py-2 pr-3 pl-9 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-fuchsia-500 focus:outline-none"
          />
        </div>
        <select
          value={roleFilter}
          onChange={(e) => setRoleFilter(e.target.value as 'ALL' | UserRole)}
          className="rounded-xl border border-zinc-800 bg-zinc-900 px-3.5 py-2 text-sm text-zinc-200 focus:border-fuchsia-500 focus:outline-none"
        >
          <option value="ALL">{tr('Todos los roles', 'All roles')}</option>
          <option value="STREAMER">{tr('Solo STREAMER', 'STREAMER only')}</option>
          <option value="ADMIN">{tr('Solo ADMIN', 'ADMIN only')}</option>
        </select>
      </div>

      {/* Tabla */}
      {isLoading ? (
        <div className="flex h-48 items-center justify-center text-zinc-400">
          <Loader2 className="h-6 w-6 animate-spin text-fuchsia-400" />
        </div>
      ) : filteredUsers.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-zinc-800 bg-zinc-900/40 p-10 text-center text-sm text-zinc-400">
          <Users className="mx-auto mb-2 h-7 w-7 text-zinc-600" />
          {tr('No se encontraron usuarios con esos filtros.', 'No users match those filters.')}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-zinc-800 bg-zinc-900/60">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-zinc-800 bg-zinc-950/70 text-[11px] font-semibold tracking-wide text-zinc-400 uppercase">
              <tr>
                <th className="px-4 py-3">{tr('Usuario', 'User')}</th>
                <th className="px-4 py-3">TikTok / Roblox</th>
                <th className="px-4 py-3">{tr('Rol / Plan', 'Role / Plan')}</th>
                <th className="px-4 py-3">{t('common.status')}</th>
                <th className="px-4 py-3">{tr('Menús / Reglas', 'Menus / Rules')}</th>
                <th className="px-4 py-3 text-right">{t('common.actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/70">
              {filteredUsers.map((u) => {
                const isSelf = u.id === currentUser?.id;
                const isBusy = busyId === u.id;
                return (
                  <tr key={u.id} className="transition hover:bg-zinc-900/80">
                    <td className="px-4 py-3">
                      <p className="font-semibold text-white">
                        <span className="font-mono text-cyan-300">@{u.username}</span>{' '}
                        <span className="text-zinc-300">· {u.name}</span>{' '}
                        {isSelf && (
                          <span className="text-[10px] text-fuchsia-400">({tr('Tú', 'You')})</span>
                        )}
                      </p>
                      <div className="mt-0.5 flex items-center gap-1.5 text-zinc-400">
                        <span>{u.email}</span>
                        {u.emailVerified ? (
                          <span
                            title={tr('Correo verificado', 'Email verified')}
                            className="inline-flex items-center text-emerald-400"
                          >
                            <MailCheck className="h-3 w-3" />
                          </span>
                        ) : (
                          <span
                            title={tr('Correo pendiente de verificación', 'Email pending verification')}
                            className="inline-flex items-center text-amber-400"
                          >
                            <MailWarning className="h-3 w-3" />
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px]">
                      <div className="text-zinc-300">
                        TT: {u.tiktokUsername ? `@${u.tiktokUsername}` : '—'}
                      </div>
                      <div className="text-cyan-300">RBX: {u.robloxUsername ?? '—'}</div>
                      <div className="text-[10px] text-zinc-500">
                        {tr('País:', 'Country:')}{' '}
                        {(() => {
                          const country = getCountryByCode(u.countryCode ?? 'VE');
                          if (!country) return u.countryCode ?? 'VE';
                          const localized = getLocalizedCountryName(country.code, country.name, language);
                          return `${country.flag} ${localized} (${country.code})`;
                        })()}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-col gap-1">
                        <span
                          className={`inline-flex w-fit items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${
                            u.role === 'ADMIN'
                              ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                              : 'border-fuchsia-500/40 bg-fuchsia-500/15 text-fuchsia-300'
                          }`}
                        >
                          <Shield className="h-3 w-3" />
                          {u.role}
                        </span>
                        <div className="flex flex-wrap items-center gap-1">
                          <span className="w-fit rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] font-semibold text-zinc-300">
                            {u.activeSubscription
                              ? u.activeSubscription.planName
                              : `Plan ${u.subscriptionStatus}`}
                          </span>
                          {u.activeSubscription?.isTrial && (
                            <span className="rounded bg-cyan-500/20 px-1.5 py-0.5 text-[9px] font-bold text-cyan-300 uppercase">
                              {tr('PRUEBA', 'TRIAL')}
                            </span>
                          )}
                        </div>
                        {u.activeSubscription?.expiresAt && (
                          <span className="text-[10px] text-emerald-400">
                            {tr('Vence:', 'Expires:')}{' '}
                            {new Date(u.activeSubscription.expiresAt).toLocaleDateString(locale)}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-col gap-1">
                        <span
                          className={`inline-flex w-fit items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            u.isActive
                              ? 'bg-emerald-500/15 text-emerald-300'
                              : 'bg-rose-500/15 text-rose-300'
                          }`}
                        >
                          {u.isActive ? (
                            <>
                              <CheckCircle2 className="h-3 w-3" /> {t('common.active')}
                            </>
                          ) : (
                            <>
                              <ShieldAlert className="h-3 w-3" /> {t('common.disabled')}
                            </>
                          )}
                        </span>
                        {u.liveStatus === 'CONNECTED' && (
                          <span className="text-[10px] font-semibold text-fuchsia-400">
                            ● {tr('En vivo ahora', 'Live now')}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-zinc-300">
                      <div className="font-semibold text-cyan-300">
                        {u.allowedMenus.length}/{MENU_PERMISSION_DEFINITIONS.length}{' '}
                        {tr('menús', 'menus')}
                      </div>
                      <div className="text-[11px] text-zinc-400">
                        {u._count.mappings} {tr('reglas', 'rules')} · {u._count.eventLogs} logs
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1.5">
                        {u.activeSubscription ? (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setCancelPlanUser(u)}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-500/10 px-2 py-1 text-[11px] font-semibold text-rose-200 transition hover:bg-rose-500/20 disabled:opacity-40"
                            title={tr(
                              'El usuario ya tiene un plan activo. Quítalo o cancélalo antes de asignar otro.',
                              'User already has an active plan. Cancel it before assigning another.',
                            )}
                          >
                            <Ban className="h-3 w-3" />
                            {t('admin.users.cancelPlan')}
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={isBusy || plans.length === 0}
                            onClick={() => openAssignPlanModal(u)}
                            className="inline-flex items-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/10 px-2 py-1 text-[11px] font-semibold text-amber-200 transition hover:bg-amber-500/20 disabled:opacity-40"
                            title={tr(
                              'Asignar plan de suscripción manualmente',
                              'Manually assign subscription plan',
                            )}
                          >
                            <Crown className="h-3 w-3" />
                            {t('admin.users.assignPlan')}
                          </button>
                        )}

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setPermissionsUser(u)}
                          className="inline-flex items-center gap-1 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-2 py-1 text-[11px] font-semibold text-cyan-200 transition hover:bg-cyan-500/20 disabled:opacity-40"
                          title={tr('Configurar Permisos de Acceso al Menú', 'Configure Menu Access Permissions')}
                        >
                          <KeyRound className="h-3 w-3" />
                          {t('admin.users.permissions')}
                        </button>

                        <button
                          type="button"
                          disabled={isBusy || isSelf}
                          onClick={() => void handleToggleRole(u)}
                          className="rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-1 text-[11px] font-medium text-zinc-200 transition hover:border-amber-500/50 hover:text-amber-200 disabled:opacity-40"
                          title={tr('Cambiar rol entre STREAMER y ADMIN', 'Toggle role between STREAMER and ADMIN')}
                        >
                          {u.role === 'ADMIN' ? tr('A Streamer', 'To Streamer') : tr('A Admin', 'To Admin')}
                        </button>

                        <button
                          type="button"
                          disabled={isBusy || isSelf}
                          onClick={() => void handleToggleActive(u)}
                          className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium transition disabled:opacity-40 ${
                            u.isActive
                              ? 'border-rose-500/40 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20'
                              : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20'
                          }`}
                        >
                          {u.isActive ? (
                            <>
                              <UserX className="h-3 w-3" /> {tr('Inhabilitar', 'Disable')}
                            </>
                          ) : (
                            <>
                              <UserCheck className="h-3 w-3" /> {tr('Habilitar', 'Enable')}
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => openEditModal(u)}
                          className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-zinc-800 hover:text-white"
                          title={tr('Editar usuario', 'Edit user')}
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>

                        <button
                          type="button"
                          disabled={isBusy || isSelf}
                          onClick={() => handleDeleteUser(u)}
                          className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-rose-500/15 hover:text-rose-400 disabled:opacity-30"
                          title={tr('Eliminar usuario', 'Delete user')}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Modal Crear / Editar Usuario */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-2xl border border-zinc-800 bg-zinc-900 p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-lg font-bold text-white">
                {form.id ? tr('Editar Usuario', 'Edit User') : tr('Crear Nuevo Usuario', 'Create New User')}
              </h3>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSaveUser(e)} className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-zinc-300">{t('profile.usernameLabel')}</label>
                  <input
                    type="text"
                    required
                    minLength={3}
                    maxLength={30}
                    value={form.username}
                    onChange={(e) => setForm((p) => ({ ...p, username: e.target.value }))}
                    placeholder={tr('ej: streamer_pro', 'e.g. streamer_pro')}
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 font-mono text-sm text-zinc-100"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-medium text-zinc-300">{t('profile.nameLabel')}</label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    value={form.name}
                    onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-medium text-zinc-300">{t('auth.email')}</label>
                  <input
                    type="email"
                    required
                    value={form.email}
                    onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-medium text-zinc-300">
                    {t('auth.password')}{' '}
                    {form.id && <span className="text-zinc-500">{t('common.optional')}</span>}
                  </label>
                  <input
                    type="password"
                    required={!form.id}
                    minLength={6}
                    value={form.password}
                    onChange={(e) => setForm((p) => ({ ...p, password: e.target.value }))}
                    placeholder={
                      form.id
                        ? tr('Dejar vacío para mantener', 'Leave blank to keep current')
                        : t('forgotPassword.newPasswordPlaceholder')
                    }
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-medium text-zinc-300">{tr('Rol', 'Role')}</label>
                  <select
                    value={form.role}
                    onChange={(e) => setForm((p) => ({ ...p, role: e.target.value as UserRole }))}
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100"
                  >
                    <option value="STREAMER">STREAMER</option>
                    <option value="ADMIN">ADMIN</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-medium text-zinc-300">{tr('País', 'Country')}</label>
                  <CountrySelector
                    value={form.countryCode}
                    onChange={(code) => setForm((p) => ({ ...p, countryCode: code }))}
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-medium text-zinc-300">{tr('Usuario TikTok', 'TikTok Username')}</label>
                  <input
                    type="text"
                    value={form.tiktokUsername}
                    onChange={(e) => setForm((p) => ({ ...p, tiktokUsername: e.target.value }))}
                    placeholder={tr('sin @', 'without @')}
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-medium text-zinc-300">{t('profile.robloxLabel')}</label>
                  <input
                    type="text"
                    value={form.robloxUsername}
                    onChange={(e) => setForm((p) => ({ ...p, robloxUsername: e.target.value }))}
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <label className="flex items-center gap-2 text-xs text-zinc-300">
                  <input
                    type="checkbox"
                    checked={form.isActive}
                    onChange={(e) => setForm((p) => ({ ...p, isActive: e.target.checked }))}
                    className="h-4 w-4 rounded accent-fuchsia-500"
                  />
                  {tr(
                    'Cuenta activa (puede iniciar sesión y conectar TikTok Live)',
                    'Active account (can sign in and connect TikTok Live)',
                  )}
                </label>

                <label className="flex items-center gap-2 text-xs text-zinc-300">
                  <input
                    type="checkbox"
                    checked={form.emailVerified}
                    onChange={(e) => setForm((p) => ({ ...p, emailVerified: e.target.checked }))}
                    className="h-4 w-4 rounded accent-cyan-400"
                  />
                  {tr('Correo electrónico verificado', 'Email address verified')}
                </label>
              </div>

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
                  {form.id ? t('common.saveChanges') : t('admin.users.newUser')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Modal Permisos de Acceso al Menú */}
      {permissionsUser && (
        <UserMenuPermissionsModal
          key={permissionsUser.id}
          user={permissionsUser}
          onClose={() => setPermissionsUser(null)}
          onSaved={loadUsers}
        />
      )}

      {/* Modal Asignación Manual de Plan */}
      {assignUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-900 p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h3 className="flex items-center gap-2 text-base font-bold text-white">
                  <Crown className="h-4 w-4 text-amber-400" />
                  {tr('Asignar Plan Manualmente', 'Manually Assign Plan')}
                </h3>
                <p className="mt-0.5 text-xs text-zinc-400">
                  {tr('Usuario:', 'User:')}{' '}
                  <span className="font-mono text-cyan-300">@{assignUser.username}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAssignUser(null)}
                className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={(e) => void handleAssignPlan(e)} className="space-y-4">
              <div className="space-y-1">
                <label className="text-xs font-medium text-zinc-300">
                  {tr('Plan de Suscripción', 'Subscription Plan')}
                </label>
                <select
                  required
                  value={assignPlanId}
                  onChange={(e) => setAssignPlanId(e.target.value)}
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100"
                >
                  {plans.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} — ${p.finalPrice.toFixed(2)} ({t('subs.durationDays', { days: p.durationDays })}
                      {p.freeDays > 0
                        ? tr(` + hasta ${p.freeDays} gratis`, ` + up to ${p.freeDays} free`)
                        : ''}
                      )
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-zinc-300">
                  {tr('Referencia / Motivo (opcional)', 'Reference / Reason (optional)')}
                </label>
                <input
                  type="text"
                  value={assignReference}
                  onChange={(e) => setAssignReference(e.target.value)}
                  placeholder={tr(
                    'Ej: Cortesía Partner / Pago validado por Discord',
                    'e.g. Partner courtesy / Verified via Discord',
                  )}
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100"
                />
              </div>

              <label className="flex items-center gap-2 text-xs text-zinc-300">
                <input
                  type="checkbox"
                  checked={assignGrantBonus}
                  onChange={(e) => setAssignGrantBonus(e.target.checked)}
                  className="h-4 w-4 rounded accent-amber-400"
                />
                {tr(
                  'Aplicar días gratuitos promocionales si el usuario califica',
                  'Grant promotional bonus days if user qualifies',
                )}
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAssignUser(null)}
                  className="rounded-xl border border-zinc-700 px-4 py-2 text-xs text-zinc-300"
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="submit"
                  disabled={isAssigningPlan || !assignPlanId}
                  className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-600 disabled:opacity-50 tiksync-on-solid"
                >
                  {isAssigningPlan && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {tr('Activar Plan Ahora', 'Activate Plan Now')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal de Confirmación para Quitar / Cancelar Plan Actual (Regla de Plan Único) */}
      <ConfirmModal
        open={cancelPlanUser !== null}
        variant="warning"
        title={t('admin.users.cancelPlan')}
        description={
          cancelPlanUser?.activeSubscription
            ? tr(
                `El usuario @${cancelPlanUser.username} posee actualmente "${cancelPlanUser.activeSubscription.planName}"${cancelPlanUser.activeSubscription.isTrial ? ' (Prueba Gratuita)' : ''}${cancelPlanUser.activeSubscription.expiresAt ? ` vigente hasta el ${new Date(cancelPlanUser.activeSubscription.expiresAt).toLocaleDateString(locale)}` : ''}. Un usuario no puede tener múltiples planes activos al mismo tiempo. ¿Deseas cancelar su plan actual ahora para bloquear sus juegos y habilitar la asignación de otro plan?`,
                `User @${cancelPlanUser.username} currently has "${cancelPlanUser.activeSubscription.planName}"${cancelPlanUser.activeSubscription.isTrial ? ' (Free Trial)' : ''}${cancelPlanUser.activeSubscription.expiresAt ? ` valid until ${new Date(cancelPlanUser.activeSubscription.expiresAt).toLocaleDateString(locale)}` : ''}. A user cannot hold multiple active plans simultaneously. Cancel their current plan now to lock games and allow assigning another plan?`,
              )
            : ''
        }
        confirmLabel={t('admin.users.cancelPlan')}
        isLoading={isCancellingPlan}
        onConfirm={confirmCancelActivePlan}
        onCancel={() => setCancelPlanUser(null)}
      />

      {/* Modal de Confirmación para Eliminar Usuario */}
      <ConfirmModal
        open={userToDelete !== null}
        variant="danger"
        title={tr('Eliminar Usuario Permanentemente', 'Permanently Delete User')}
        description={
          userToDelete
            ? tr(
                `¿Eliminar permanentemente a "${userToDelete.name}" (@${userToDelete.username} · ${userToDelete.email}) junto con sus reglas, configuraciones y suscripciones? Esta acción no se puede deshacer.`,
                `Permanently delete "${userToDelete.name}" (@${userToDelete.username} · ${userToDelete.email}) along with their rules, settings, and subscriptions? This action cannot be undone.`,
              )
            : ''
        }
        confirmLabel={tr('Eliminar Usuario', 'Delete User')}
        isLoading={isDeletingUser}
        onConfirm={confirmDeleteUser}
        onCancel={() => setUserToDelete(null)}
      />
    </div>
  );
}
