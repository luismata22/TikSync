import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { AnnouncementCategory, PlatformAnnouncementDto } from '@tiksync/shared';
import {
  CalendarDays,
  Edit3,
  Eye,
  EyeOff,
  FlaskConical,
  Gamepad2,
  Layers,
  Loader2,
  Megaphone,
  PartyPopper,
  Plus,
  RefreshCw,
  Tag,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import { ConfirmModal } from '../components/ConfirmModal';
import { useTranslation } from '../i18n';
import { api, type AdminGameSummary } from '../lib/api';
import { useTikSyncStore } from '../store/useTikSyncStore';

interface AnnouncementFormState {
  id: string | null;
  title: string;
  content: string;
  category: AnnouncementCategory;
  gameId: string;
  version: string;
  isPublished: boolean;
}

const EMPTY_FORM: AnnouncementFormState = {
  id: null,
  title: '',
  content: '',
  category: 'PLATFORM',
  gameId: '',
  version: '',
  isPublished: true,
};

const CATEGORY_META: Record<
  AnnouncementCategory,
  { badgeClass: string; Icon: typeof Megaphone }
> = {
  NEW_GAME: {
    badgeClass: 'border-fuchsia-500/40 bg-fuchsia-500/15 text-fuchsia-300',
    Icon: Gamepad2,
  },
  GAME_UPDATE: {
    badgeClass: 'border-cyan-500/40 bg-cyan-500/15 text-cyan-300',
    Icon: Wrench,
  },
  PLATFORM: {
    badgeClass: 'border-violet-500/40 bg-violet-500/15 text-violet-300',
    Icon: Layers,
  },
  EVENT: {
    badgeClass: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
    Icon: PartyPopper,
  },
};

function formatDate(iso: string, locale: string): string {
  try {
    return new Intl.DateTimeFormat(locale, {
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

export function AdminAnnouncementsPage() {
  const { t, tr, locale } = useTranslation();
  const pushToast = useTikSyncStore((s) => s.pushToast);
  const loadAnnouncementsMeta = useTikSyncStore((s) => s.loadAnnouncementsMeta);

  const categoryLabels: Record<AnnouncementCategory, string> = {
    NEW_GAME: tr('Nuevo Juego', 'New Game'),
    GAME_UPDATE: tr('Actualización de Juego', 'Game Update'),
    PLATFORM: tr('Plataforma', 'Platform'),
    EVENT: tr('Evento', 'Event'),
  };

  const [announcements, setAnnouncements] = useState<PlatformAnnouncementDto[]>([]);
  const [games, setGames] = useState<AdminGameSummary[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // Filtros
  const [categoryFilter, setCategoryFilter] = useState<AnnouncementCategory | ''>('');
  const [publishedFilter, setPublishedFilter] = useState<'true' | 'false' | ''>('');
  const [gameFilter, setGameFilter] = useState('');

  // Modal CRUD
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [form, setForm] = useState<AnnouncementFormState>(EMPTY_FORM);
  const [isSaving, setIsSaving] = useState(false);

  // Eliminación
  const [itemToDelete, setItemToDelete] = useState<PlatformAnnouncementDto | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const loadGames = useCallback(async (): Promise<void> => {
    try {
      const list = await api.adminGetGames();
      setGames(list);
    } catch {
      // Silencioso
    }
  }, []);

  const loadAnnouncements = useCallback(async (): Promise<void> => {
    setIsLoading(true);
    try {
      const list = await api.adminGetAnnouncements({
        category: categoryFilter || undefined,
        isPublished: publishedFilter || undefined,
        gameId: gameFilter || undefined,
      });
      setAnnouncements(list);
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : tr('No se pudieron cargar las novedades.', 'Could not load announcements.');
      pushToast('error', msg);
    } finally {
      setIsLoading(false);
    }
  }, [categoryFilter, publishedFilter, gameFilter, pushToast, tr]);

  useEffect(() => {
    void loadGames();
  }, [loadGames]);

  useEffect(() => {
    void loadAnnouncements();
  }, [loadAnnouncements]);

  const openCreateModal = (): void => {
    setForm(EMPTY_FORM);
    setIsModalOpen(true);
  };

  const openEditModal = (item: PlatformAnnouncementDto): void => {
    setForm({
      id: item.id,
      title: item.title,
      content: item.content,
      category: item.category,
      gameId: item.gameId ?? '',
      version: item.version ?? '',
      isPublished: item.isPublished,
    });
    setIsModalOpen(true);
  };

  const handleSave = async (e: FormEvent): Promise<void> => {
    e.preventDefault();
    setIsSaving(true);
    try {
      const payload = {
        title: form.title.trim(),
        content: form.content.trim(),
        category: form.category,
        gameId: form.gameId ? form.gameId : null,
        version: form.version.trim() ? form.version.trim() : null,
        isPublished: form.isPublished,
      };

      if (form.id) {
        await api.adminUpdateAnnouncement(form.id, payload);
        pushToast(
          'success',
          tr('Novedad actualizada correctamente.', 'Announcement updated successfully.'),
        );
      } else {
        await api.adminCreateAnnouncement(payload);
        pushToast(
          'success',
          tr('Novedad creada correctamente.', 'Announcement created successfully.'),
        );
      }

      setIsModalOpen(false);
      await Promise.all([loadAnnouncements(), loadAnnouncementsMeta()]);
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : tr('No se pudo guardar la novedad.', 'Could not save announcement.');
      pushToast('error', msg);
    } finally {
      setIsSaving(false);
    }
  };

  const handleTogglePublished = async (item: PlatformAnnouncementDto): Promise<void> => {
    try {
      await api.adminUpdateAnnouncement(item.id, { isPublished: !item.isPublished });
      pushToast(
        !item.isPublished ? 'success' : 'warning',
        !item.isPublished
          ? tr(
              `"${item.title}" publicada en el tablón de novedades.`,
              `"${item.title}" published to the announcements board.`,
            )
          : tr(
              `"${item.title}" ocultada para los usuarios.`,
              `"${item.title}" hidden from users.`,
            ),
      );
      await Promise.all([loadAnnouncements(), loadAnnouncementsMeta()]);
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : tr(
              'No se pudo cambiar la visibilidad de la novedad.',
              'Could not change announcement visibility.',
            );
      pushToast('error', msg);
    }
  };

  const handleConfirmDelete = async (): Promise<void> => {
    if (!itemToDelete) return;
    setIsDeleting(true);
    try {
      await api.adminDeleteAnnouncement(itemToDelete.id);
      pushToast(
        'info',
        tr(
          `Novedad "${itemToDelete.title}" eliminada.`,
          `Announcement "${itemToDelete.title}" deleted.`,
        ),
      );
      setItemToDelete(null);
      await Promise.all([loadAnnouncements(), loadAnnouncementsMeta()]);
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : tr('No se pudo eliminar la novedad.', 'Could not delete announcement.');
      pushToast('error', msg);
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Cabecera */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-white">
            {tr('Novedades y Actualizaciones', 'News & Updates')}
          </h2>
          <p className="mt-1 text-sm text-zinc-400">
            {tr(
              'Publica anuncios de nuevos juegos, notas de versión y actualizaciones visibles para todos los usuarios.',
              'Publish new game announcements, release notes, and updates visible to all users.',
            )}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadAnnouncements()}
            className="inline-flex items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-900 px-3.5 py-2 text-xs font-semibold text-zinc-200 transition hover:border-zinc-700 hover:text-white"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            {t('common.refresh')}
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 via-violet-600 to-fuchsia-600 px-4 py-2 text-xs font-bold text-white tiksync-on-solid shadow-lg shadow-fuchsia-950/30 transition hover:brightness-110"
          >
            <Plus className="h-4 w-4" />
            {tr('Nueva Novedad', 'New Announcement')}
          </button>
        </div>
      </div>

      {/* Filtros */}
      <div className="grid gap-3 rounded-2xl border border-zinc-800/90 bg-zinc-900/60 p-4 sm:grid-cols-3">
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value as AnnouncementCategory | '')}
          aria-label={tr('Filtrar por categoría', 'Filter by category')}
          className="rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-200 outline-none focus:border-cyan-500/60"
        >
          <option value="">{tr('Todas las categorías', 'All categories')}</option>
          <option value="NEW_GAME">{categoryLabels.NEW_GAME}</option>
          <option value="GAME_UPDATE">{categoryLabels.GAME_UPDATE}</option>
          <option value="PLATFORM">{categoryLabels.PLATFORM}</option>
          <option value="EVENT">{categoryLabels.EVENT}</option>
        </select>

        <select
          value={publishedFilter}
          onChange={(e) => setPublishedFilter(e.target.value as 'true' | 'false' | '')}
          aria-label={tr('Filtrar por visibilidad', 'Filter by visibility')}
          className="rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-200 outline-none focus:border-cyan-500/60"
        >
          <option value="">
            {tr('Todas (Publicadas y Ocultas)', 'All (Published & Hidden)')}
          </option>
          <option value="true">{tr('Solo Publicadas', 'Published Only')}</option>
          <option value="false">{tr('Solo Ocultas / Borradores', 'Hidden / Drafts Only')}</option>
        </select>

        <select
          value={gameFilter}
          onChange={(e) => setGameFilter(e.target.value)}
          aria-label={tr('Filtrar por juego asociado', 'Filter by associated game')}
          className="rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-200 outline-none focus:border-cyan-500/60"
        >
          <option value="">{tr('Todos los juegos', 'All games')}</option>
          {games.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
            </option>
          ))}
        </select>
      </div>

      {/* Listado */}
      {isLoading ? (
        <div className="flex h-64 flex-col items-center justify-center gap-3 text-zinc-400">
          <Loader2 className="h-7 w-7 animate-spin text-fuchsia-400" />
          <p className="text-xs">{tr('Cargando novedades...', 'Loading announcements...')}</p>
        </div>
      ) : announcements.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-zinc-800 bg-zinc-900/40 p-12 text-center">
          <Megaphone className="mx-auto h-10 w-10 text-zinc-600" />
          <h3 className="mt-3 text-base font-bold text-white">
            {tr('No hay novedades registradas', 'No announcements yet')}
          </h3>
          <p className="mt-1 text-xs text-zinc-400">
            {tr(
              'Crea tu primera publicación para anunciar mejoras, lanzamientos o parches de juegos.',
              'Create your first post to announce improvements, releases, or game patches.',
            )}
          </p>
          <button
            type="button"
            onClick={openCreateModal}
            className="mt-4 inline-flex items-center gap-2 rounded-xl bg-zinc-800 px-4 py-2 text-xs font-semibold text-white transition hover:bg-zinc-700"
          >
            <Plus className="h-4 w-4 text-cyan-400" />
            {tr('Crear primera novedad', 'Create first announcement')}
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {announcements.map((item) => {
            const meta = CATEGORY_META[item.category];
            const CategoryIcon = meta.Icon;

            return (
              <div
                key={item.id}
                className={`rounded-2xl border p-5 transition ${
                  item.isPublished
                    ? 'border-zinc-800/90 bg-zinc-900/65 hover:border-zinc-700'
                    : 'border-zinc-800/60 bg-zinc-900/35 opacity-80 hover:opacity-100'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${meta.badgeClass}`}
                    >
                      <CategoryIcon className="h-3 w-3" />
                      {categoryLabels[item.category]}
                    </span>

                    <span
                      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${
                        item.isPublished
                          ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                          : 'border-zinc-700 bg-zinc-800 text-zinc-400'
                      }`}
                    >
                      {item.isPublished ? (
                        <>
                          <Eye className="h-2.5 w-2.5" /> {tr('Publicada', 'Published')}
                        </>
                      ) : (
                        <>
                          <EyeOff className="h-2.5 w-2.5" /> {tr('Oculta', 'Hidden')}
                        </>
                      )}
                    </span>

                    {item.version && (
                      <span className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-0.5 font-mono text-[11px] font-semibold text-cyan-300">
                        <Tag className="h-3 w-3 text-zinc-500" />
                        {item.version}
                      </span>
                    )}

                    {item.game && (
                      <span className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-0.5 text-[11px] font-medium text-zinc-200">
                        <Gamepad2 className="h-3 w-3 text-fuchsia-400" />
                        {item.game.name}
                        {item.game.isBeta && (
                          <span className="inline-flex items-center gap-0.5 rounded bg-amber-500/20 px-1 text-[9px] font-bold text-amber-300 uppercase">
                            <FlaskConical className="h-2.5 w-2.5" />
                            {t('common.beta')}
                          </span>
                        )}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <span className="mr-1 inline-flex items-center gap-1 text-[11px] text-zinc-500">
                      <CalendarDays className="h-3 w-3" />
                      {formatDate(item.createdAt, locale)}
                    </span>

                    <button
                      type="button"
                      onClick={() => void handleTogglePublished(item)}
                      title={
                        item.isPublished
                          ? tr('Ocultar publicación', 'Hide post')
                          : tr('Publicar novedad', 'Publish announcement')
                      }
                      className="rounded-xl border border-zinc-800 bg-zinc-950 p-2 text-zinc-300 transition hover:border-cyan-500/40 hover:text-cyan-300"
                    >
                      {item.isPublished ? (
                        <EyeOff className="h-3.5 w-3.5" />
                      ) : (
                        <Eye className="h-3.5 w-3.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditModal(item)}
                      title={tr('Editar novedad', 'Edit announcement')}
                      className="rounded-xl border border-zinc-800 bg-zinc-950 p-2 text-zinc-300 transition hover:border-fuchsia-500/40 hover:text-fuchsia-300"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setItemToDelete(item)}
                      title={tr('Eliminar novedad', 'Delete announcement')}
                      className="rounded-xl border border-zinc-800 bg-zinc-950 p-2 text-zinc-400 transition hover:border-rose-500/40 hover:bg-rose-500/10 hover:text-rose-300"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <h3 className="mt-3 text-base font-bold text-white">{item.title}</h3>
                <p className="mt-1.5 whitespace-pre-line text-xs leading-relaxed text-zinc-300">
                  {item.content}
                </p>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal Crear / Editar Novedad */}
      {isModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !isSaving) {
              setIsModalOpen(false);
            }
          }}
        >
          <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900 shadow-2xl">
            <div className="flex items-center justify-between border-b border-zinc-800 bg-zinc-950/70 px-6 py-4">
              <div>
                <h3 className="text-base font-bold text-white">
                  {form.id
                    ? tr('Editar Novedad', 'Edit Announcement')
                    : tr('Nueva Novedad / Actualización', 'New Announcement / Update')}
                </h3>
                <p className="mt-0.5 text-xs text-zinc-400">
                  {tr(
                    'Completa los detalles del anuncio para el tablón de Novedades.',
                    'Fill in the announcement details for the News & Updates board.',
                  )}
                </p>
              </div>
              <button
                type="button"
                aria-label={t('common.closeModal')}
                disabled={isSaving}
                onClick={() => setIsModalOpen(false)}
                className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="flex-1 space-y-4 overflow-y-auto p-6">
              <div>
                <label
                  htmlFor="ann-title"
                  className="mb-1.5 block text-xs font-semibold text-zinc-300"
                >
                  {tr('Título de la novedad', 'Announcement Title')}
                </label>
                <input
                  id="ann-title"
                  type="text"
                  required
                  minLength={3}
                  maxLength={160}
                  value={form.title}
                  onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                  placeholder={tr(
                    'Ej. Lanzamiento de Obby Caótico TikTok v1.2',
                    'e.g. Chaotic TikTok Obby v1.2 Launch',
                  )}
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2.5 text-sm text-white placeholder-zinc-500 outline-none focus:border-cyan-500/60"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <label
                    htmlFor="ann-category"
                    className="mb-1.5 block text-xs font-semibold text-zinc-300"
                  >
                    {tr('Categoría', 'Category')}
                  </label>
                  <select
                    id="ann-category"
                    value={form.category}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, category: e.target.value as AnnouncementCategory }))
                    }
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2.5 text-xs text-zinc-100 outline-none focus:border-cyan-500/60"
                  >
                    <option value="NEW_GAME">{categoryLabels.NEW_GAME}</option>
                    <option value="GAME_UPDATE">{categoryLabels.GAME_UPDATE}</option>
                    <option value="PLATFORM">{categoryLabels.PLATFORM}</option>
                    <option value="EVENT">{categoryLabels.EVENT}</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="ann-game"
                    className="mb-1.5 block text-xs font-semibold text-zinc-300"
                  >
                    {tr('Juego asociado (opcional)', 'Associated Game (optional)')}
                  </label>
                  <select
                    id="ann-game"
                    value={form.gameId}
                    onChange={(e) => setForm((f) => ({ ...f, gameId: e.target.value }))}
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2.5 text-xs text-zinc-100 outline-none focus:border-cyan-500/60"
                  >
                    <option value="">{tr('Sin juego específico', 'No specific game')}</option>
                    {games.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="ann-version"
                    className="mb-1.5 block text-xs font-semibold text-zinc-300"
                  >
                    {tr('Versión (opcional)', 'Version (optional)')}
                  </label>
                  <input
                    id="ann-version"
                    type="text"
                    maxLength={40}
                    value={form.version}
                    onChange={(e) => setForm((f) => ({ ...f, version: e.target.value }))}
                    placeholder={tr('ej. v1.2.0', 'e.g. v1.2.0')}
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2.5 font-mono text-xs text-white placeholder-zinc-500 outline-none focus:border-cyan-500/60"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="ann-content"
                  className="mb-1.5 block text-xs font-semibold text-zinc-300"
                >
                  {tr('Contenido / Notas de la actualización', 'Content / Release Notes')}
                </label>
                <textarea
                  id="ann-content"
                  required
                  minLength={10}
                  maxLength={10000}
                  rows={7}
                  value={form.content}
                  onChange={(e) => setForm((f) => ({ ...f, content: e.target.value }))}
                  placeholder={tr(
                    'Describe los cambios, nuevas funciones, correcciones o detalles del evento...',
                    'Describe changes, new features, fixes, or event details...',
                  )}
                  className="w-full resize-y rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2.5 text-sm text-white placeholder-zinc-500 outline-none focus:border-cyan-500/60"
                />
              </div>

              <label className="flex cursor-pointer items-center justify-between rounded-xl border border-zinc-800 bg-zinc-950/70 px-4 py-3">
                <div>
                  <p className="text-xs font-bold text-white">
                    {tr('Publicar inmediatamente', 'Publish immediately')}
                  </p>
                  <p className="text-[11px] text-zinc-400">
                    {tr(
                      'Si está desactivado, se guardará como borrador oculto para los usuarios.',
                      'If unchecked, it will be saved as a hidden draft not visible to users.',
                    )}
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={form.isPublished}
                  onChange={(e) => setForm((f) => ({ ...f, isPublished: e.target.checked }))}
                  className="h-4 w-4 rounded border-zinc-700 bg-zinc-900 text-cyan-500 focus:ring-cyan-500"
                />
              </label>

              <div className="flex items-center justify-end gap-2.5 border-t border-zinc-800/80 pt-4">
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => setIsModalOpen(false)}
                  className="rounded-xl border border-zinc-700 bg-zinc-950 px-4 py-2 text-xs font-semibold text-zinc-300 transition hover:bg-zinc-800 hover:text-white"
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="submit"
                  disabled={
                    isSaving || form.title.trim().length < 3 || form.content.trim().length < 10
                  }
                  className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 via-violet-600 to-fuchsia-600 px-5 py-2 text-xs font-bold text-white tiksync-on-solid transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {isSaving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {form.id
                    ? t('common.saveChanges')
                    : tr('Publicar Novedad', 'Publish Announcement')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Confirmación de eliminación */}
      <ConfirmModal
        open={Boolean(itemToDelete)}
        title={tr('Eliminar novedad', 'Delete announcement')}
        description={tr(
          `¿Deseas eliminar definitivamente la novedad "${itemToDelete?.title ?? ''}"?`,
          `Do you want to permanently delete the announcement "${itemToDelete?.title ?? ''}"?`,
        )}
        confirmLabel={t('common.delete')}
        variant="danger"
        isLoading={isDeleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setItemToDelete(null)}
      />
    </div>
  );
}
