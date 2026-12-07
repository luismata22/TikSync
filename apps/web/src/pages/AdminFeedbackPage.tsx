import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type {
  AdminFeedbackCounts,
  GameFeedbackDto,
  GameFeedbackStatus,
  GameFeedbackType,
} from '@tiksync/shared';
import {
  Bug,
  CheckCircle2,
  Clock,
  FlaskConical,
  Gamepad2,
  Lightbulb,
  Loader2,
  MessageSquareReply,
  MessageSquareWarning,
  RefreshCw,
  Search,
  Trash2,
  User as UserIcon,
  X,
  XCircle,
} from 'lucide-react';
import { ConfirmModal } from '../components/ConfirmModal';
import { api, type AdminGameSummary } from '../lib/api';
import { useTikSyncStore } from '../store/useTikSyncStore';

interface AdminFeedbackPageProps {
  onOpenCountChange?: (openCount: number) => void;
}

const STATUS_META: Record<
  GameFeedbackStatus,
  {
    label: string;
    badgeClass: string;
    cardClass: string;
    Icon: typeof Clock;
  }
> = {
  OPEN: {
    label: 'Abierto',
    badgeClass: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
    cardClass: 'border-amber-500/30 bg-amber-500/10 text-amber-200',
    Icon: Clock,
  },
  IN_REVIEW: {
    label: 'En revisión',
    badgeClass: 'border-cyan-500/40 bg-cyan-500/15 text-cyan-300',
    cardClass: 'border-cyan-500/30 bg-cyan-500/10 text-cyan-200',
    Icon: RefreshCw,
  },
  RESOLVED: {
    label: 'Resuelto',
    badgeClass: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300',
    cardClass: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200',
    Icon: CheckCircle2,
  },
  DISMISSED: {
    label: 'Descartado',
    badgeClass: 'border-zinc-700 bg-zinc-800/80 text-zinc-400',
    cardClass: 'border-zinc-800 bg-zinc-900/70 text-zinc-300',
    Icon: XCircle,
  },
};

const EMPTY_COUNTS: AdminFeedbackCounts = {
  OPEN: 0,
  IN_REVIEW: 0,
  RESOLVED: 0,
  DISMISSED: 0,
};

function formatDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat('es', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function AdminFeedbackPage({ onOpenCountChange }: AdminFeedbackPageProps) {
  const pushToast = useTikSyncStore((s) => s.pushToast);

  const [feedbacks, setFeedbacks] = useState<GameFeedbackDto[]>([]);
  const [counts, setCounts] = useState<AdminFeedbackCounts>(EMPTY_COUNTS);
  const [games, setGames] = useState<AdminGameSummary[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // Filtros
  const [gameFilter, setGameFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState<GameFeedbackType | ''>('');
  const [statusFilter, setStatusFilter] = useState<GameFeedbackStatus | ''>('');
  const [searchQuery, setSearchQuery] = useState('');

  // Modal de gestión / respuesta
  const [selectedReport, setSelectedReport] = useState<GameFeedbackDto | null>(null);
  const [editStatus, setEditStatus] = useState<GameFeedbackStatus>('OPEN');
  const [editNotes, setEditNotes] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  // Eliminación
  const [reportToDelete, setReportToDelete] = useState<GameFeedbackDto | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const loadGames = useCallback(async (): Promise<void> => {
    try {
      const list = await api.adminGetGames();
      setGames(list);
    } catch {
      // Silencioso si falla la lista auxiliar
    }
  }, []);

  const loadFeedbacks = useCallback(async (): Promise<void> => {
    setIsLoading(true);
    try {
      const res = await api.adminGetFeedback({
        gameId: gameFilter || undefined,
        type: typeFilter || undefined,
        status: statusFilter || undefined,
        q: searchQuery || undefined,
      });
      setFeedbacks(res.feedbacks);
      setCounts(res.countsByStatus);
      onOpenCountChange?.(res.openCount);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'No se pudieron cargar los reportes.';
      pushToast('error', msg);
    } finally {
      setIsLoading(false);
    }
  }, [gameFilter, typeFilter, statusFilter, searchQuery, onOpenCountChange, pushToast]);

  useEffect(() => {
    void loadGames();
  }, [loadGames]);

  useEffect(() => {
    void loadFeedbacks();
  }, [loadFeedbacks]);

  const openManageModal = (report: GameFeedbackDto): void => {
    setSelectedReport(report);
    setEditStatus(report.status);
    setEditNotes(report.adminNotes ?? '');
  };

  const handleSaveManage = async (e: FormEvent): Promise<void> => {
    e.preventDefault();
    if (!selectedReport) return;

    setIsSaving(true);
    try {
      const res = await api.adminUpdateFeedback(selectedReport.id, {
        status: editStatus,
        adminNotes: editNotes.trim() || null,
      });
      setCounts(res.countsByStatus);
      onOpenCountChange?.(res.openCount);
      pushToast('success', 'Reporte actualizado correctamente.');
      setSelectedReport(null);
      await loadFeedbacks();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'No se pudo actualizar el reporte.';
      pushToast('error', msg);
    } finally {
      setIsSaving(false);
    }
  };

  const handleConfirmDelete = async (): Promise<void> => {
    if (!reportToDelete) return;
    setIsDeleting(true);
    try {
      const res = await api.adminDeleteFeedback(reportToDelete.id);
      setCounts(res.countsByStatus);
      onOpenCountChange?.(res.openCount);
      pushToast('info', 'Reporte eliminado.');
      setReportToDelete(null);
      await loadFeedbacks();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'No se pudo eliminar el reporte.';
      pushToast('error', msg);
    } finally {
      setIsDeleting(false);
    }
  };

  const hasActiveFilters = Boolean(gameFilter || typeFilter || statusFilter || searchQuery.trim());

  return (
    <div className="space-y-6">
      {/* Cabecera */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-white">Mejoras y Errores</h2>
          <p className="mt-1 text-sm text-zinc-400">
            Revisa reportes de errores y sugerencias enviadas por los streamers para cada juego.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadFeedbacks()}
          className="inline-flex items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-900 px-3.5 py-2 text-xs font-semibold text-zinc-200 transition hover:border-zinc-700 hover:text-white"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          Actualizar
        </button>
      </div>

      {/* Tarjetas de resumen por estado */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {(Object.keys(STATUS_META) as GameFeedbackStatus[]).map((statusKey) => {
          const meta = STATUS_META[statusKey];
          const Icon = meta.Icon;
          const isSelected = statusFilter === statusKey;
          return (
            <button
              key={statusKey}
              type="button"
              onClick={() => setStatusFilter((prev) => (prev === statusKey ? '' : statusKey))}
              className={`flex items-center justify-between rounded-2xl border p-4 text-left transition ${
                isSelected
                  ? `${meta.cardClass} ring-1 ring-white/20`
                  : 'border-zinc-800 bg-zinc-900/60 hover:border-zinc-700'
              }`}
            >
              <div>
                <p className="text-[11px] font-bold tracking-wider text-zinc-400 uppercase">
                  {meta.label}
                </p>
                <p className="mt-1 text-2xl font-extrabold text-white">{counts[statusKey]}</p>
              </div>
              <div
                className={`flex h-10 w-10 items-center justify-center rounded-xl border ${meta.badgeClass}`}
              >
                <Icon className="h-4 w-4" />
              </div>
            </button>
          );
        })}
      </div>

      {/* Barra de filtros */}
      <div className="rounded-2xl border border-zinc-800/90 bg-zinc-900/60 p-4">
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-5">
          {/* Búsqueda */}
          <div className="relative xl:col-span-2">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-zinc-500" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar por título, descripción o @usuario..."
              className="w-full rounded-xl border border-zinc-800 bg-zinc-950 py-2 pr-3 pl-9 text-xs text-white placeholder-zinc-500 outline-none transition focus:border-cyan-500/60"
            />
          </div>

          {/* Filtro por Juego */}
          <select
            value={gameFilter}
            onChange={(e) => setGameFilter(e.target.value)}
            aria-label="Filtrar por juego"
            className="rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-200 outline-none transition focus:border-cyan-500/60"
          >
            <option value="">Todos los juegos</option>
            {games.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>

          {/* Filtro por Tipo */}
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as GameFeedbackType | '')}
            aria-label="Filtrar por tipo"
            className="rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-200 outline-none transition focus:border-cyan-500/60"
          >
            <option value="">Todos los tipos</option>
            <option value="BUG">Error (BUG)</option>
            <option value="IMPROVEMENT">Mejora (IMPROVEMENT)</option>
          </select>

          {/* Filtro por Estado */}
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as GameFeedbackStatus | '')}
            aria-label="Filtrar por estado"
            className="rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-200 outline-none transition focus:border-cyan-500/60"
          >
            <option value="">Todos los estados</option>
            <option value="OPEN">Abierto</option>
            <option value="IN_REVIEW">En revisión</option>
            <option value="RESOLVED">Resuelto</option>
            <option value="DISMISSED">Descartado</option>
          </select>
        </div>

        {hasActiveFilters && (
          <div className="mt-3 flex items-center justify-between border-t border-zinc-800/80 pt-3 text-xs">
            <span className="text-zinc-400">
              Mostrando <strong className="text-white">{feedbacks.length}</strong> reporte(s)
              filtrados.
            </span>
            <button
              type="button"
              onClick={() => {
                setGameFilter('');
                setTypeFilter('');
                setStatusFilter('');
                setSearchQuery('');
              }}
              className="font-semibold text-cyan-400 hover:text-cyan-300"
            >
              Limpiar filtros
            </button>
          </div>
        )}
      </div>

      {/* Lista de Reportes */}
      {isLoading ? (
        <div className="flex h-64 flex-col items-center justify-center gap-3 text-zinc-400">
          <Loader2 className="h-7 w-7 animate-spin text-fuchsia-400" />
          <p className="text-xs">Cargando reportes de usuarios...</p>
        </div>
      ) : feedbacks.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-zinc-800 bg-zinc-900/40 p-12 text-center">
          <MessageSquareWarning className="mx-auto h-10 w-10 text-zinc-600" />
          <h3 className="mt-3 text-base font-bold text-white">No hay reportes que coincidan</h3>
          <p className="mt-1 text-xs text-zinc-400">
            {hasActiveFilters
              ? 'Prueba ajustando los filtros activos para ver más resultados.'
              : 'Cuando los streamers reporten errores o sugieran mejoras aparecerán aquí.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {feedbacks.map((report) => {
            const statusMeta = STATUS_META[report.status];
            const StatusIcon = statusMeta.Icon;

            return (
              <div
                key={report.id}
                className="rounded-2xl border border-zinc-800/90 bg-zinc-900/65 p-5 transition hover:border-zinc-700"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    {report.type === 'BUG' ? (
                      <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/40 bg-rose-500/15 px-2.5 py-0.5 text-[10px] font-bold text-rose-300 uppercase">
                        <Bug className="h-3 w-3" />
                        Error
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full border border-cyan-500/40 bg-cyan-500/15 px-2.5 py-0.5 text-[10px] font-bold text-cyan-300 uppercase">
                        <Lightbulb className="h-3 w-3" />
                        Mejora
                      </span>
                    )}

                    <span
                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase ${statusMeta.badgeClass}`}
                    >
                      <StatusIcon className="h-3 w-3" />
                      {statusMeta.label}
                    </span>

                    {report.game && (
                      <span className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-0.5 text-[11px] font-medium text-zinc-200">
                        <Gamepad2 className="h-3 w-3 text-fuchsia-400" />
                        {report.game.name}
                        {report.game.isBeta && (
                          <span className="inline-flex items-center gap-0.5 rounded bg-amber-500/20 px-1 text-[9px] font-bold text-amber-300 uppercase">
                            <FlaskConical className="h-2.5 w-2.5" />
                            Beta
                          </span>
                        )}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="text-[11px] text-zinc-500">
                      {formatDate(report.createdAt)}
                    </span>
                    <button
                      type="button"
                      onClick={() => openManageModal(report)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-cyan-500 to-violet-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:brightness-110"
                    >
                      <MessageSquareReply className="h-3.5 w-3.5" />
                      Gestionar
                    </button>
                    <button
                      type="button"
                      onClick={() => setReportToDelete(report)}
                      title="Eliminar reporte"
                      className="rounded-xl border border-zinc-800 bg-zinc-950 p-1.5 text-zinc-400 transition hover:border-rose-500/40 hover:bg-rose-500/10 hover:text-rose-300"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <h3 className="mt-3 text-base font-bold text-white">{report.title}</h3>
                <p className="mt-1.5 whitespace-pre-line text-xs leading-relaxed text-zinc-300">
                  {report.description}
                </p>

                {report.user && (
                  <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px] text-zinc-400">
                    <span className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800/80 bg-zinc-950/70 px-2.5 py-1">
                      <UserIcon className="h-3 w-3 text-cyan-400" />
                      <strong className="text-zinc-200">{report.user.name}</strong>
                      <span className="font-mono text-cyan-300">@{report.user.username}</span>
                      <span className="text-zinc-500">· {report.user.email}</span>
                    </span>
                  </div>
                )}

                {report.adminNotes && (
                  <div className="mt-3 rounded-xl border border-violet-500/30 bg-violet-500/10 p-3">
                    <p className="text-[11px] font-bold text-violet-300">
                      Nota / Respuesta Administrativa
                    </p>
                    <p className="mt-1 whitespace-pre-line text-xs leading-relaxed text-zinc-200">
                      {report.adminNotes}
                    </p>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Modal para cambiar estado y escribir nota/respuesta */}
      {selectedReport && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !isSaving) {
              setSelectedReport(null);
            }
          }}
        >
          <div className="w-full max-w-xl overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900 shadow-2xl">
            <div className="flex items-start justify-between gap-3 border-b border-zinc-800 bg-zinc-950/70 px-6 py-4">
              <div>
                <h3 className="text-base font-bold text-white">Gestionar Reporte</h3>
                <p className="mt-0.5 text-xs text-zinc-400">
                  {selectedReport.game?.name ?? 'Juego'} · enviado por @
                  {selectedReport.user?.username ?? 'usuario'}
                </p>
              </div>
              <button
                type="button"
                disabled={isSaving}
                onClick={() => setSelectedReport(null)}
                className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveManage} className="space-y-5 p-6">
              {/* Resumen del reporte */}
              <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-3.5">
                <p className="text-xs font-bold text-white">{selectedReport.title}</p>
                <p className="mt-1 whitespace-pre-line text-xs leading-relaxed text-zinc-400">
                  {selectedReport.description}
                </p>
              </div>

              {/* Estado */}
              <div>
                <label className="mb-2 block text-xs font-semibold text-zinc-300">
                  Estado del reporte
                </label>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {(Object.keys(STATUS_META) as GameFeedbackStatus[]).map((st) => {
                    const meta = STATUS_META[st];
                    const Icon = meta.Icon;
                    const active = editStatus === st;
                    return (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setEditStatus(st)}
                        className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                          active
                            ? meta.badgeClass
                            : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200'
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5" />
                        {meta.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Notas del administrador */}
              <div>
                <label
                  htmlFor="admin-feedback-notes"
                  className="mb-1.5 block text-xs font-semibold text-zinc-300"
                >
                  Nota / Respuesta del Administrador (opcional)
                </label>
                <textarea
                  id="admin-feedback-notes"
                  rows={4}
                  maxLength={4000}
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  placeholder="Ej. Corregido en la versión v1.2.1. Gracias por reportarlo..."
                  className="w-full resize-y rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2.5 text-sm text-white placeholder-zinc-500 outline-none transition focus:border-cyan-500/60"
                />
                <p className="mt-1 text-[11px] text-zinc-500">
                  El usuario podrá ver esta respuesta junto al estado actualizado en su historial.
                </p>
              </div>

              <div className="flex items-center justify-end gap-2.5 border-t border-zinc-800/80 pt-4">
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => setSelectedReport(null)}
                  className="rounded-xl border border-zinc-700 bg-zinc-950 px-4 py-2 text-xs font-semibold text-zinc-300 transition hover:bg-zinc-800 hover:text-white"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 via-violet-600 to-fuchsia-600 px-5 py-2 text-xs font-bold text-white transition hover:brightness-110 disabled:opacity-50"
                >
                  {isSaving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Guardar Cambios
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Confirmación de eliminación */}
      <ConfirmModal
        open={Boolean(reportToDelete)}
        title="Eliminar reporte"
        description={`¿Deseas eliminar definitivamente el reporte "${reportToDelete?.title ?? ''}"? Esta acción no se puede deshacer.`}
        confirmLabel="Eliminar reporte"
        variant="danger"
        isLoading={isDeleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setReportToDelete(null)}
      />
    </div>
  );
}
