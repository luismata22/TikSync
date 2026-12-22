import { useCallback, useEffect, useState, type DragEvent } from 'react';
import {
  type LandingCompatibilityItem,
  type LandingFaqItem,
  type LandingFeatureItem,
  type LandingLocalizedContent,
  type LandingSectionConfig,
  type LandingSectionDto,
  type LandingSectionType,
  type LandingSlide,
  type LandingStepItem,
} from '@tiksync/shared';
import {
  ArrowDown,
  ArrowUp,
  ExternalLink,
  Eye,
  EyeOff,
  GripVertical,
  Image as ImageIcon,
  LayoutTemplate,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import { useTranslation, type Language } from '../i18n';
import { api } from '../lib/api';
import { useTikSyncStore } from '../store/useTikSyncStore';
import { ConfirmModal } from './ConfirmModal';

const SECTION_TYPE_OPTIONS: ReadonlyArray<{
  type: LandingSectionType;
  labelEs: string;
  labelEn: string;
  badgeColor: string;
}> = [
  { type: 'HERO', labelEs: 'Hero Principal', labelEn: 'Hero Banner', badgeColor: 'border-cyan-500/40 bg-cyan-500/15 text-cyan-300' },
  { type: 'COMPATIBILITY', labelEs: 'Barra de Compatibilidad', labelEn: 'Compatibility Bar', badgeColor: 'border-sky-500/40 bg-sky-500/15 text-sky-300' },
  { type: 'STATS', labelEs: 'Estadísticas en Vivo', labelEn: 'Live Statistics', badgeColor: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300' },
  { type: 'HOW_IT_WORKS', labelEs: 'Cómo Funciona', labelEn: 'How It Works', badgeColor: 'border-indigo-500/40 bg-indigo-500/15 text-indigo-300' },
  { type: 'GAMES_CATALOG', labelEs: 'Catálogo de Juegos', labelEn: 'Games Catalog', badgeColor: 'border-violet-500/40 bg-violet-500/15 text-violet-300' },
  { type: 'CAROUSEL', labelEs: 'Carrusel de Imágenes', labelEn: 'Image Carousel', badgeColor: 'border-fuchsia-500/40 bg-fuchsia-500/15 text-fuchsia-300' },
  { type: 'FEATURES', labelEs: 'Características Clave', labelEn: 'Key Features', badgeColor: 'border-teal-500/40 bg-teal-500/15 text-teal-300' },
  { type: 'PRICING', labelEs: 'Planes y Precios', labelEn: 'Plans & Pricing', badgeColor: 'border-amber-500/40 bg-amber-500/15 text-amber-300' },
  { type: 'ANNOUNCEMENTS', labelEs: 'Últimas Novedades', labelEn: 'Latest Announcements', badgeColor: 'border-pink-500/40 bg-pink-500/15 text-pink-300' },
  { type: 'FAQ', labelEs: 'Preguntas Frecuentes (FAQ)', labelEn: 'FAQ Accordion', badgeColor: 'border-blue-500/40 bg-blue-500/15 text-blue-300' },
  { type: 'CTA', labelEs: 'Llamado a la Acción (CTA)', labelEn: 'Call to Action (CTA)', badgeColor: 'border-rose-500/40 bg-rose-500/15 text-rose-300' },
  { type: 'CUSTOM', labelEs: 'Sección Personalizada', labelEn: 'Custom Section', badgeColor: 'border-zinc-600 bg-zinc-800/80 text-zinc-200' },
];

const ICON_OPTIONS = [
  'sparkles',
  'globe',
  'box',
  'radio',
  'monitor',
  'video',
  'zap',
  'smartphone',
  'sliders',
  'layers',
  'shield',
  'user-plus',
  'link',
  'flame',
  'gift',
] as const;

function getTypeMeta(type: LandingSectionType) {
  return (
    SECTION_TYPE_OPTIONS.find((item) => item.type === type) ??
    SECTION_TYPE_OPTIONS[SECTION_TYPE_OPTIONS.length - 1]!
  );
}

function getPreviewTitle(section: LandingSectionDto, language: Language): string {
  const localized = section.config[language] ?? section.config.es ?? section.config.en;
  if (localized?.title && localized.title.trim().length > 0) {
    return localized.title.trim();
  }
  const meta = getTypeMeta(section.type);
  return language === 'en' ? meta.labelEn : meta.labelEs;
}

function cloneConfig(config: LandingSectionConfig): LandingSectionConfig {
  return JSON.parse(JSON.stringify(config ?? {})) as LandingSectionConfig;
}

export function AdminLandingPanel() {
  const { language, tr } = useTranslation();
  const pushToast = useTikSyncStore((s) => s.pushToast);

  const [sections, setSections] = useState<LandingSectionDto[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isReordering, setIsReordering] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  // Estado de Drag & Drop
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);

  // Modal Agregar Sección
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [newSectionType, setNewSectionType] = useState<LandingSectionType>('CUSTOM');
  const [isCreating, setIsCreating] = useState(false);

  // Modal Editar Sección
  const [editingSection, setEditingSection] = useState<LandingSectionDto | null>(null);
  const [editLang, setEditLang] = useState<Language>('es');
  const [editConfig, setEditConfig] = useState<LandingSectionConfig>({});
  const [editIsVisible, setEditIsVisible] = useState(true);
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  // Confirmación Eliminar Sección
  const [deleteTarget, setDeleteTarget] = useState<LandingSectionDto | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const loadSections = useCallback(async () => {
    setIsLoading(true);
    try {
      const data = await api.adminGetLandingSections();
      setSections([...data].sort((a, b) => a.order - b.order));
    } catch (err: unknown) {
      pushToast(
        'error',
        err instanceof Error
          ? err.message
          : tr('Error cargando las secciones de la landing.', 'Failed to load landing sections.'),
      );
    } finally {
      setIsLoading(false);
    }
  }, [pushToast, tr]);

  useEffect(() => {
    void loadSections();
  }, [loadSections]);

  // Guardar nuevo orden (actualización optimista + persistencia en PATCH /api/admin/landing/reorder)
  const commitReorder = async (nextOrdered: LandingSectionDto[]): Promise<void> => {
    const previous = sections;
    const normalized = nextOrdered.map((item, idx) => ({ ...item, order: idx }));
    setSections(normalized);
    setIsReordering(true);

    try {
      const saved = await api.adminReorderLandingSections({
        orderedIds: normalized.map((s) => s.id),
      });
      setSections([...saved].sort((a, b) => a.order - b.order));
      pushToast(
        'success',
        tr('Orden de la Landing Page actualizado.', 'Landing Page order saved.'),
      );
    } catch (err: unknown) {
      setSections(previous);
      pushToast(
        'error',
        err instanceof Error
          ? err.message
          : tr('No se pudo guardar el nuevo orden.', 'Could not save the new order.'),
      );
    } finally {
      setIsReordering(false);
    }
  };

  const handleMove = (index: number, direction: -1 | 1): void => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= sections.length || isReordering) return;
    const copy = [...sections];
    const [moved] = copy.splice(index, 1);
    if (!moved) return;
    copy.splice(targetIndex, 0, moved);
    void commitReorder(copy);
  };

  const handleDragStart = (e: DragEvent<HTMLDivElement>, sectionId: string): void => {
    setDraggedId(sectionId);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', sectionId);
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>, overId: string): void => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dragOverId !== overId) {
      setDragOverId(overId);
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>, targetId: string): void => {
    e.preventDefault();
    const sourceId = draggedId || e.dataTransfer.getData('text/plain');
    setDraggedId(null);
    setDragOverId(null);

    if (!sourceId || sourceId === targetId || isReordering) return;

    const fromIndex = sections.findIndex((s) => s.id === sourceId);
    const toIndex = sections.findIndex((s) => s.id === targetId);
    if (fromIndex === -1 || toIndex === -1) return;

    const copy = [...sections];
    const [moved] = copy.splice(fromIndex, 1);
    if (!moved) return;
    copy.splice(toIndex, 0, moved);
    void commitReorder(copy);
  };

  const handleDragEnd = (): void => {
    setDraggedId(null);
    setDragOverId(null);
  };

  const handleToggleVisible = async (section: LandingSectionDto): Promise<void> => {
    setTogglingId(section.id);
    const nextVisible = !section.isVisible;
    try {
      const updated = await api.adminUpdateLandingSection(section.id, {
        isVisible: nextVisible,
      });
      setSections((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
      pushToast(
        'success',
        nextVisible
          ? tr('Sección visible en la Landing Page.', 'Section is now visible on Landing Page.')
          : tr('Sección ocultada de la Landing Page.', 'Section hidden from Landing Page.'),
      );
    } catch (err: unknown) {
      pushToast(
        'error',
        err instanceof Error
          ? err.message
          : tr('Error actualizando visibilidad.', 'Failed to update visibility.'),
      );
    } finally {
      setTogglingId(null);
    }
  };

  const handleCreateSection = async (): Promise<void> => {
    setIsCreating(true);
    try {
      const created = await api.adminCreateLandingSection({
        type: newSectionType,
        isVisible: true,
        config: {},
      });
      setSections((prev) => [...prev, created].sort((a, b) => a.order - b.order));
      setAddModalOpen(false);
      pushToast(
        'success',
        tr('Nueva sección agregada al final de la landing.', 'New section added at the end of the landing.'),
      );
      openEditor(created);
    } catch (err: unknown) {
      pushToast(
        'error',
        err instanceof Error
          ? err.message
          : tr('No se pudo crear la sección.', 'Could not create section.'),
      );
    } finally {
      setIsCreating(false);
    }
  };

  const handleDeleteSection = async (): Promise<void> => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    try {
      const remaining = await api.adminDeleteLandingSection(deleteTarget.id);
      setSections([...remaining].sort((a, b) => a.order - b.order));
      setDeleteTarget(null);
      pushToast('success', tr('Sección eliminada correctamente.', 'Section deleted successfully.'));
    } catch (err: unknown) {
      pushToast(
        'error',
        err instanceof Error
          ? err.message
          : tr('Error eliminando la sección.', 'Failed to delete section.'),
      );
    } finally {
      setIsDeleting(false);
    }
  };

  const openEditor = (section: LandingSectionDto): void => {
    setEditingSection(section);
    setEditLang(language);
    setEditConfig(cloneConfig(section.config));
    setEditIsVisible(section.isVisible);
  };

  const activeLocalized: LandingLocalizedContent = editConfig[editLang] ?? {};

  const updateLocalized = (patch: Partial<LandingLocalizedContent>): void => {
    setEditConfig((prev) => ({
      ...prev,
      [editLang]: {
        ...(prev[editLang] ?? {}),
        ...patch,
      },
    }));
  };

  const handleSaveEdit = async (): Promise<void> => {
    if (!editingSection) return;
    setIsSavingEdit(true);
    try {
      const updated = await api.adminUpdateLandingSection(editingSection.id, {
        isVisible: editIsVisible,
        config: editConfig,
      });
      setSections((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
      setEditingSection(null);
      pushToast('success', tr('Sección guardada correctamente.', 'Section saved successfully.'));
    } catch (err: unknown) {
      pushToast(
        'error',
        err instanceof Error
          ? err.message
          : tr('No se pudieron guardar los cambios.', 'Could not save section changes.'),
      );
    } finally {
      setIsSavingEdit(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Cabecera */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full border border-fuchsia-500/35 bg-fuchsia-500/10 px-3 py-1 text-[11px] font-bold text-fuchsia-300 uppercase">
            <LayoutTemplate className="h-3.5 w-3.5" />
            {tr('Editor Dinámico', 'Dynamic Builder')}
          </div>
          <h2 className="mt-2 text-2xl font-bold tracking-tight text-white">
            {tr('Landing Page Pública', 'Public Landing Page')}
          </h2>
          <p className="mt-1 text-sm text-zinc-400">
            {tr(
              'Arrastra las secciones o usa las flechas para cambiar el orden, oculta bloques o edita textos, carruseles y preguntas frecuentes en español e inglés.',
              'Drag sections or use arrows to reorder, toggle visibility, or edit copy, carousels, and FAQs in Spanish and English.',
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadSections()}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-900 px-3.5 py-2 text-xs font-semibold text-zinc-200 transition hover:bg-zinc-800 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            {tr('Recargar', 'Refresh')}
          </button>

          <a
            href="/"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-500/40 bg-cyan-500/15 px-3.5 py-2 text-xs font-semibold text-cyan-200 transition hover:bg-cyan-500/25"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            {tr('Ver Landing', 'View Landing')}
          </a>

          <button
            type="button"
            onClick={() => setAddModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-cyan-500 via-violet-600 to-fuchsia-600 px-4 py-2 text-xs font-bold text-white shadow-lg shadow-fuchsia-950/30 transition hover:brightness-110 tiksync-on-solid"
          >
            <Plus className="h-4 w-4" />
            {tr('Agregar Sección', 'Add Section')}
          </button>
        </div>
      </div>

      {/* Lista reordenable de secciones */}
      {isLoading ? (
        <div className="flex h-64 flex-col items-center justify-center gap-3 rounded-2xl border border-zinc-800 bg-zinc-900/50 text-zinc-400">
          <Loader2 className="h-7 w-7 animate-spin text-fuchsia-400" />
          <p className="text-xs">{tr('Cargando secciones...', 'Loading sections...')}</p>
        </div>
      ) : sections.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-zinc-800 bg-zinc-900/40 p-12 text-center">
          <LayoutTemplate className="mx-auto h-10 w-10 text-zinc-600" />
          <p className="mt-3 text-sm text-zinc-400">
            {tr(
              'Aún no hay secciones registradas. Agrega una nueva o ejecuta el seed de Prisma.',
              'No landing sections yet. Add a new one or run the Prisma seed.',
            )}
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {sections.map((section, index) => {
            const meta = getTypeMeta(section.type);
            const isDragging = draggedId === section.id;
            const isDragOver = dragOverId === section.id && draggedId !== section.id;

            return (
              <div
                key={section.id}
                draggable={!isReordering}
                onDragStart={(e) => handleDragStart(e, section.id)}
                onDragOver={(e) => handleDragOver(e, section.id)}
                onDrop={(e) => handleDrop(e, section.id)}
                onDragEnd={handleDragEnd}
                className={`flex flex-col gap-3 rounded-2xl border p-4 transition sm:flex-row sm:items-center sm:justify-between ${
                  isDragOver
                    ? 'border-cyan-400 bg-cyan-500/10 ring-2 ring-cyan-400/40'
                    : isDragging
                      ? 'border-fuchsia-500/50 bg-zinc-900/40 opacity-60'
                      : section.isVisible
                        ? 'border-zinc-800 bg-zinc-900/75 hover:border-zinc-700'
                        : 'border-zinc-800/60 bg-zinc-950/60 opacity-75'
                }`}
              >
                {/* Izquierda: Grip + Posición + Info */}
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <div
                    title={tr('Arrastra para reordenar', 'Drag to reorder')}
                    className="flex h-9 w-8 shrink-0 cursor-grab items-center justify-center rounded-lg border border-zinc-800 bg-zinc-950 text-zinc-500 transition hover:border-cyan-500/50 hover:text-cyan-300 active:cursor-grabbing"
                  >
                    <GripVertical className="h-4 w-4" />
                  </div>

                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-zinc-950 font-mono text-xs font-black text-zinc-300 ring-1 ring-zinc-800">
                    #{index + 1}
                  </span>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold tracking-wide uppercase ${meta.badgeColor}`}
                      >
                        {language === 'en' ? meta.labelEn : meta.labelEs}
                      </span>
                      <span className="font-mono text-[11px] text-zinc-500">{section.key}</span>
                      {!section.isVisible && (
                        <span className="rounded-full border border-zinc-700 bg-zinc-800 px-2 py-0.5 text-[10px] font-bold text-zinc-400 uppercase">
                          {tr('Oculta', 'Hidden')}
                        </span>
                      )}
                    </div>
                    <p className="mt-1 truncate text-sm font-bold text-white">
                      {getPreviewTitle(section, language)}
                    </p>
                  </div>
                </div>

                {/* Derecha: Flechas ↑/↓ + Toggle Visibilidad + Editar + Eliminar */}
                <div className="flex flex-wrap items-center justify-end gap-1.5 border-t border-zinc-800/70 pt-3 sm:shrink-0 sm:border-t-0 sm:pt-0">
                  <div className="inline-flex items-center rounded-xl border border-zinc-800 bg-zinc-950 p-0.5">
                    <button
                      type="button"
                      disabled={index === 0 || isReordering}
                      onClick={() => handleMove(index, -1)}
                      title={tr('Subir sección', 'Move section up')}
                      aria-label={tr('Subir sección', 'Move section up')}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-zinc-300 transition hover:bg-zinc-800 hover:text-white disabled:cursor-not-allowed disabled:opacity-30"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={index === sections.length - 1 || isReordering}
                      onClick={() => handleMove(index, 1)}
                      title={tr('Bajar sección', 'Move section down')}
                      aria-label={tr('Bajar sección', 'Move section down')}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-zinc-300 transition hover:bg-zinc-800 hover:text-white disabled:cursor-not-allowed disabled:opacity-30"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <button
                    type="button"
                    disabled={togglingId === section.id}
                    onClick={() => void handleToggleVisible(section)}
                    title={
                      section.isVisible
                        ? tr('Ocultar sección', 'Hide section')
                        : tr('Mostrar sección', 'Show section')
                    }
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                      section.isVisible
                        ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                        : 'border-zinc-700 bg-zinc-950 text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {togglingId === section.id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : section.isVisible ? (
                      <Eye className="h-3.5 w-3.5" />
                    ) : (
                      <EyeOff className="h-3.5 w-3.5" />
                    )}
                    <span className="hidden md:inline">
                      {section.isVisible ? tr('Visible', 'Visible') : tr('Oculta', 'Hidden')}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => openEditor(section)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs font-semibold text-zinc-200 transition hover:border-cyan-400/50 hover:text-white"
                  >
                    <Pencil className="h-3.5 w-3.5 text-cyan-400" />
                    <span>{tr('Editar', 'Edit')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setDeleteTarget(section)}
                    title={tr('Eliminar sección', 'Delete section')}
                    className="inline-flex items-center justify-center rounded-xl border border-zinc-800 bg-zinc-950 p-2 text-zinc-400 transition hover:border-rose-500/50 hover:bg-rose-500/10 hover:text-rose-300"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal: Agregar Sección */}
      {addModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900 shadow-2xl">
            <div className="flex items-center justify-between border-b border-zinc-800 px-6 py-4">
              <h3 className="text-base font-bold text-white">
                {tr('Agregar nueva sección', 'Add new section')}
              </h3>
              <button
                type="button"
                onClick={() => setAddModalOpen(false)}
                className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4 p-6">
              <p className="text-xs text-zinc-400">
                {tr(
                  'Selecciona el tipo de bloque que deseas añadir al final de tu Landing Page. Luego podrás arrastrarlo a cualquier posición y editarlo en español e inglés.',
                  'Choose the block type to append to your Landing Page. You can drag it to any position and edit it in Spanish and English.',
                )}
              </p>

              <div className="grid max-h-72 grid-cols-2 gap-2 overflow-y-auto pr-1">
                {SECTION_TYPE_OPTIONS.map((opt) => {
                  const selected = newSectionType === opt.type;
                  return (
                    <button
                      key={opt.type}
                      type="button"
                      onClick={() => setNewSectionType(opt.type)}
                      className={`rounded-xl border p-3 text-left transition ${
                        selected
                          ? 'border-cyan-400 bg-cyan-500/15 ring-1 ring-cyan-400/50'
                          : 'border-zinc-800 bg-zinc-950/70 hover:border-zinc-700'
                      }`}
                    >
                      <span
                        className={`inline-block rounded-full border px-2 py-0.5 text-[9px] font-extrabold uppercase ${opt.badgeColor}`}
                      >
                        {opt.type}
                      </span>
                      <p className="mt-1.5 text-xs font-bold text-white">
                        {language === 'en' ? opt.labelEn : opt.labelEs}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-zinc-800 bg-zinc-950/60 px-6 py-3.5">
              <button
                type="button"
                disabled={isCreating}
                onClick={() => setAddModalOpen(false)}
                className="rounded-xl border border-zinc-700 px-4 py-2 text-xs font-semibold text-zinc-300 hover:bg-zinc-800"
              >
                {tr('Cancelar', 'Cancel')}
              </button>
              <button
                type="button"
                disabled={isCreating}
                onClick={() => void handleCreateSection()}
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 via-violet-600 to-fuchsia-600 px-4 py-2 text-xs font-bold text-white tiksync-on-solid disabled:opacity-50"
              >
                {isCreating && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                {tr('Crear y Editar', 'Create & Edit')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Editar Sección */}
      {editingSection && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900 shadow-2xl">
            {/* Cabecera modal */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800 px-6 py-4">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-base font-bold text-white">
                    {tr('Editar Sección', 'Edit Section')}
                  </h3>
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[10px] font-extrabold uppercase ${getTypeMeta(editingSection.type).badgeColor}`}
                  >
                    {editingSection.type}
                  </span>
                </div>
                <p className="font-mono text-[11px] text-zinc-500">{editingSection.key}</p>
              </div>

              <div className="flex items-center gap-2">
                {/* Selector de Idioma dentro del editor */}
                <div className="inline-flex rounded-xl border border-zinc-700 bg-zinc-950 p-0.5">
                  <button
                    type="button"
                    onClick={() => setEditLang('es')}
                    className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                      editLang === 'es'
                        ? 'bg-gradient-to-r from-cyan-500 to-fuchsia-600 text-white tiksync-on-solid'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    Español (ES)
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditLang('en')}
                    className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                      editLang === 'en'
                        ? 'bg-gradient-to-r from-cyan-500 to-fuchsia-600 text-white tiksync-on-solid'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    English (EN)
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setEditingSection(null)}
                  className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Cuerpo scrollable */}
            <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
              {/* Visibilidad */}
              <div className="flex items-center justify-between rounded-xl border border-zinc-800 bg-zinc-950/70 px-4 py-3">
                <div>
                  <p className="text-xs font-bold text-white">
                    {tr('Mostrar esta sección en la Landing', 'Show this section on Landing')}
                  </p>
                  <p className="text-[11px] text-zinc-400">
                    {tr(
                      'Si se desactiva, permanecerá guardada en el panel pero oculta al público.',
                      'If disabled, it stays saved here but hidden from visitors.',
                    )}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setEditIsVisible((v) => !v)}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                    editIsVisible
                      ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                      : 'border-zinc-700 bg-zinc-900 text-zinc-400'
                  }`}
                >
                  {editIsVisible ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                  {editIsVisible ? tr('Visible', 'Visible') : tr('Oculta', 'Hidden')}
                </button>
              </div>

              {/* Campos comunes por idioma */}
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-zinc-300">
                    {tr('Etiqueta / Badge superior', 'Top Badge')} ({editLang.toUpperCase()})
                  </label>
                  <input
                    type="text"
                    value={activeLocalized.badge ?? ''}
                    onChange={(e) => updateLocalized({ badge: e.target.value })}
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-white focus:border-cyan-400 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-zinc-300">
                    {tr('Título principal', 'Main Title')} ({editLang.toUpperCase()})
                  </label>
                  <input
                    type="text"
                    value={activeLocalized.title ?? ''}
                    onChange={(e) => updateLocalized({ title: e.target.value })}
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-white focus:border-cyan-400 focus:outline-none"
                  />
                </div>

                {editingSection.type === 'HERO' && (
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-semibold text-zinc-300">
                      {tr('Texto resaltado (gradiente)', 'Highlighted Subtitle Line')} ({editLang.toUpperCase()})
                    </label>
                    <input
                      type="text"
                      value={activeLocalized.highlight ?? ''}
                      onChange={(e) => updateLocalized({ highlight: e.target.value })}
                      className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-white focus:border-cyan-400 focus:outline-none"
                    />
                  </div>
                )}

                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-semibold text-zinc-300">
                    {tr('Subtítulo', 'Subtitle')} ({editLang.toUpperCase()})
                  </label>
                  <textarea
                    rows={2}
                    value={activeLocalized.subtitle ?? ''}
                    onChange={(e) => updateLocalized({ subtitle: e.target.value })}
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-white focus:border-cyan-400 focus:outline-none"
                  />
                </div>
              </div>

              {/* Botones CTA para HERO, CTA, PRICING, CUSTOM */}
              {(editingSection.type === 'HERO' ||
                editingSection.type === 'CTA' ||
                editingSection.type === 'PRICING' ||
                editingSection.type === 'CUSTOM') && (
                <div className="grid gap-4 rounded-xl border border-zinc-800/80 bg-zinc-950/50 p-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-zinc-300">
                      {tr('Texto botón principal', 'Primary CTA Label')}
                    </label>
                    <input
                      type="text"
                      value={activeLocalized.primaryCtaText ?? ''}
                      onChange={(e) => updateLocalized({ primaryCtaText: e.target.value })}
                      className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-white focus:border-cyan-400 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-zinc-300">
                      {tr('Enlace botón principal', 'Primary CTA Link')}
                    </label>
                    <input
                      type="text"
                      value={activeLocalized.primaryCtaHref ?? ''}
                      onChange={(e) => updateLocalized({ primaryCtaHref: e.target.value })}
                      placeholder="/register"
                      className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-white focus:border-cyan-400 focus:outline-none"
                    />
                  </div>

                  {(editingSection.type === 'HERO' || editingSection.type === 'CTA') && (
                    <>
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-zinc-300">
                          {tr('Texto botón secundario', 'Secondary CTA Label')}
                        </label>
                        <input
                          type="text"
                          value={activeLocalized.secondaryCtaText ?? ''}
                          onChange={(e) => updateLocalized({ secondaryCtaText: e.target.value })}
                          className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-white focus:border-cyan-400 focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-zinc-300">
                          {tr('Enlace botón secundario', 'Secondary CTA Link')}
                        </label>
                        <input
                          type="text"
                          value={activeLocalized.secondaryCtaHref ?? ''}
                          onChange={(e) => updateLocalized({ secondaryCtaHref: e.target.value })}
                          placeholder="/login"
                          className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-white focus:border-cyan-400 focus:outline-none"
                        />
                      </div>
                    </>
                  )}
                </div>
              )}

              {/* Campos específicos: HERO quick access */}
              {editingSection.type === 'HERO' && (
                <div className="grid gap-4 rounded-xl border border-zinc-800/80 bg-zinc-950/50 p-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-zinc-300">
                      {tr('Título tarjeta acceso rápido', 'Quick Access Card Title')}
                    </label>
                    <input
                      type="text"
                      value={activeLocalized.quickAccessTitle ?? ''}
                      onChange={(e) => updateLocalized({ quickAccessTitle: e.target.value })}
                      className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-white focus:border-cyan-400 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-zinc-300">
                      {tr('Descripción tarjeta acceso rápido', 'Quick Access Card Subtitle')}
                    </label>
                    <input
                      type="text"
                      value={activeLocalized.quickAccessSubtitle ?? ''}
                      onChange={(e) => updateLocalized({ quickAccessSubtitle: e.target.value })}
                      className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-white focus:border-cyan-400 focus:outline-none"
                    />
                  </div>
                </div>
              )}

              {/* Campos específicos: CUSTOM */}
              {editingSection.type === 'CUSTOM' && (
                <div className="space-y-4 rounded-xl border border-zinc-800/80 bg-zinc-950/50 p-4">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-zinc-300">
                      {tr('Contenido / Descripción', 'Content / Description')}
                    </label>
                    <textarea
                      rows={4}
                      value={activeLocalized.description ?? ''}
                      onChange={(e) => updateLocalized({ description: e.target.value })}
                      className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-white focus:border-cyan-400 focus:outline-none"
                    />
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-zinc-300">
                        {tr('URL de imagen (opcional)', 'Image URL (optional)')}
                      </label>
                      <input
                        type="text"
                        value={activeLocalized.imageUrl ?? ''}
                        onChange={(e) => updateLocalized({ imageUrl: e.target.value })}
                        placeholder="https://..."
                        className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-white focus:border-cyan-400 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-zinc-300">
                        {tr('Texto alternativo (alt SEO)', 'Alt Text (SEO)')}
                      </label>
                      <input
                        type="text"
                        value={activeLocalized.imageAlt ?? ''}
                        onChange={(e) => updateLocalized({ imageAlt: e.target.value })}
                        className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-white focus:border-cyan-400 focus:outline-none"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* Campos específicos: STATS */}
              {editingSection.type === 'STATS' && (
                <div className="grid gap-3 rounded-xl border border-zinc-800/80 bg-zinc-950/50 p-4 sm:grid-cols-2">
                  {(
                    [
                      ['users', tr('Etiqueta Usuarios', 'Users Label')],
                      ['events', tr('Etiqueta Eventos', 'Events Label')],
                      ['games', tr('Etiqueta Juegos', 'Games Label')],
                      ['gifts', tr('Etiqueta Regalos', 'Gifts Label')],
                    ] as const
                  ).map(([field, label]) => (
                    <div key={field}>
                      <label className="mb-1 block text-xs font-semibold text-zinc-300">
                        {label}
                      </label>
                      <input
                        type="text"
                        value={activeLocalized.statLabels?.[field] ?? ''}
                        onChange={(e) =>
                          updateLocalized({
                            statLabels: {
                              ...(activeLocalized.statLabels ?? {}),
                              [field]: e.target.value,
                            },
                          })
                        }
                        className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-white focus:border-cyan-400 focus:outline-none"
                      />
                    </div>
                  ))}
                </div>
              )}

              {/* Campos específicos: CAROUSEL */}
              {editingSection.type === 'CAROUSEL' && (
                <div className="space-y-4 rounded-xl border border-zinc-800/80 bg-zinc-950/50 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <ImageIcon className="h-4 w-4 text-fuchsia-400" />
                      <h4 className="text-xs font-bold text-white uppercase">
                        {tr('Slides del Carrusel', 'Carousel Slides')} ({editLang.toUpperCase()})
                      </h4>
                    </div>
                    <div className="flex items-center gap-2">
                      <label className="text-[11px] text-zinc-400">
                        Autoplay (ms):
                        <input
                          type="number"
                          min={2000}
                          max={20000}
                          step={500}
                          value={editConfig.autoplayMs ?? 5500}
                          onChange={(e) =>
                            setEditConfig((prev) => ({
                              ...prev,
                              autoplayMs: Number(e.target.value) || 5500,
                            }))
                          }
                          className="ml-1.5 w-20 rounded-lg border border-zinc-800 bg-zinc-950 px-2 py-1 text-xs text-white"
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          const slides: LandingSlide[] = [...(activeLocalized.slides ?? [])];
                          slides.push({
                            id: `slide-${Date.now()}`,
                            imageUrl: '/og-image.png',
                            alt: tr('Captura destacada de TikSync', 'Featured TikSync screenshot'),
                            badge: tr('Nuevo', 'New'),
                            title: tr('Título del slide', 'Slide title'),
                            description: tr('Descripción del slide.', 'Slide description.'),
                            ctaText: tr('Explorar', 'Explore'),
                            ctaHref: '/register',
                          });
                          updateLocalized({ slides });
                        }}
                        className="inline-flex items-center gap-1 rounded-lg bg-fuchsia-600 px-2.5 py-1.5 text-[11px] font-bold text-white tiksync-on-solid"
                      >
                        <Plus className="h-3 w-3" />
                        {tr('Agregar Slide', 'Add Slide')}
                      </button>
                    </div>
                  </div>

                  <div className="space-y-3">
                    {(activeLocalized.slides ?? []).map((slide, idx) => (
                      <div
                        key={slide.id ?? idx}
                        className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-900/70 p-3.5"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-mono text-[11px] font-bold text-cyan-300">
                            Slide #{idx + 1}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              const next = (activeLocalized.slides ?? []).filter((_, i) => i !== idx);
                              updateLocalized({ slides: next });
                            }}
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-400 hover:text-rose-300"
                          >
                            <Trash2 className="h-3 w-3" />
                            {tr('Quitar', 'Remove')}
                          </button>
                        </div>

                        <div className="grid gap-3 sm:grid-cols-2">
                          <div>
                            <label className="mb-1 block text-[11px] text-zinc-400">
                              {tr('URL de imagen', 'Image URL')}
                            </label>
                            <input
                              type="text"
                              value={slide.imageUrl}
                              onChange={(e) => {
                                const next = [...(activeLocalized.slides ?? [])];
                                next[idx] = { ...slide, imageUrl: e.target.value };
                                updateLocalized({ slides: next });
                              }}
                              className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs text-white"
                            />
                          </div>
                          <div>
                            <label className="mb-1 block text-[11px] text-zinc-400">
                              {tr('Texto alternativo (alt SEO)', 'Alt text (SEO)')}
                            </label>
                            <input
                              type="text"
                              value={slide.alt}
                              onChange={(e) => {
                                const next = [...(activeLocalized.slides ?? [])];
                                next[idx] = { ...slide, alt: e.target.value };
                                updateLocalized({ slides: next });
                              }}
                              className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs text-white"
                            />
                          </div>
                          <div>
                            <label className="mb-1 block text-[11px] text-zinc-400">
                              {tr('Etiqueta / Badge', 'Badge')}
                            </label>
                            <input
                              type="text"
                              value={slide.badge ?? ''}
                              onChange={(e) => {
                                const next = [...(activeLocalized.slides ?? [])];
                                next[idx] = { ...slide, badge: e.target.value };
                                updateLocalized({ slides: next });
                              }}
                              className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs text-white"
                            />
                          </div>
                          <div>
                            <label className="mb-1 block text-[11px] text-zinc-400">
                              {tr('Título', 'Title')}
                            </label>
                            <input
                              type="text"
                              value={slide.title ?? ''}
                              onChange={(e) => {
                                const next = [...(activeLocalized.slides ?? [])];
                                next[idx] = { ...slide, title: e.target.value };
                                updateLocalized({ slides: next });
                              }}
                              className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs text-white"
                            />
                          </div>
                          <div className="sm:col-span-2">
                            <label className="mb-1 block text-[11px] text-zinc-400">
                              {tr('Descripción', 'Description')}
                            </label>
                            <textarea
                              rows={2}
                              value={slide.description ?? ''}
                              onChange={(e) => {
                                const next = [...(activeLocalized.slides ?? [])];
                                next[idx] = { ...slide, description: e.target.value };
                                updateLocalized({ slides: next });
                              }}
                              className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs text-white"
                            />
                          </div>
                          <div>
                            <label className="mb-1 block text-[11px] text-zinc-400">
                              {tr('Botón CTA (opcional)', 'CTA Button (optional)')}
                            </label>
                            <input
                              type="text"
                              value={slide.ctaText ?? ''}
                              onChange={(e) => {
                                const next = [...(activeLocalized.slides ?? [])];
                                next[idx] = { ...slide, ctaText: e.target.value };
                                updateLocalized({ slides: next });
                              }}
                              className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs text-white"
                            />
                          </div>
                          <div>
                            <label className="mb-1 block text-[11px] text-zinc-400">
                              {tr('Enlace CTA', 'CTA Link')}
                            </label>
                            <input
                              type="text"
                              value={slide.ctaHref ?? ''}
                              onChange={(e) => {
                                const next = [...(activeLocalized.slides ?? [])];
                                next[idx] = { ...slide, ctaHref: e.target.value };
                                updateLocalized({ slides: next });
                              }}
                              className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs text-white"
                            />
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Campos específicos: FAQ */}
              {editingSection.type === 'FAQ' && (
                <div className="space-y-3 rounded-xl border border-zinc-800/80 bg-zinc-950/50 p-4">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-bold text-white uppercase">
                      {tr('Preguntas Frecuentes', 'FAQ Items')} ({editLang.toUpperCase()})
                    </h4>
                    <button
                      type="button"
                      onClick={() => {
                        const faqs: LandingFaqItem[] = [...(activeLocalized.faqs ?? [])];
                        faqs.push({
                          id: `faq-${Date.now()}`,
                          question: tr('¿Nueva pregunta frecuente?', 'New FAQ question?'),
                          answer: tr('Respuesta clara para los streamers.', 'Clear answer for streamers.'),
                        });
                        updateLocalized({ faqs });
                      }}
                      className="inline-flex items-center gap-1 rounded-lg bg-cyan-600 px-2.5 py-1.5 text-[11px] font-bold text-white tiksync-on-solid"
                    >
                      <Plus className="h-3 w-3" />
                      {tr('Agregar Pregunta', 'Add Question')}
                    </button>
                  </div>

                  {(activeLocalized.faqs ?? []).map((faq, idx) => (
                    <div
                      key={faq.id ?? idx}
                      className="space-y-2 rounded-xl border border-zinc-800 bg-zinc-900/70 p-3.5"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-[11px] font-bold text-cyan-300">
                          FAQ #{idx + 1}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            const next = (activeLocalized.faqs ?? []).filter((_, i) => i !== idx);
                            updateLocalized({ faqs: next });
                          }}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-400 hover:text-rose-300"
                        >
                          <Trash2 className="h-3 w-3" />
                          {tr('Quitar', 'Remove')}
                        </button>
                      </div>
                      <input
                        type="text"
                        value={faq.question}
                        onChange={(e) => {
                          const next = [...(activeLocalized.faqs ?? [])];
                          next[idx] = { ...faq, question: e.target.value };
                          updateLocalized({ faqs: next });
                        }}
                        placeholder={tr('Pregunta', 'Question')}
                        className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs font-semibold text-white"
                      />
                      <textarea
                        rows={2}
                        value={faq.answer}
                        onChange={(e) => {
                          const next = [...(activeLocalized.faqs ?? [])];
                          next[idx] = { ...faq, answer: e.target.value };
                          updateLocalized({ faqs: next });
                        }}
                        placeholder={tr('Respuesta', 'Answer')}
                        className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-200"
                      />
                    </div>
                  ))}
                </div>
              )}

              {/* Campos específicos: HOW_IT_WORKS */}
              {editingSection.type === 'HOW_IT_WORKS' && (
                <div className="space-y-3 rounded-xl border border-zinc-800/80 bg-zinc-950/50 p-4">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-bold text-white uppercase">
                      {tr('Pasos', 'Steps')} ({editLang.toUpperCase()})
                    </h4>
                    <button
                      type="button"
                      onClick={() => {
                        const steps: LandingStepItem[] = [...(activeLocalized.steps ?? [])];
                        steps.push({
                          id: `step-${Date.now()}`,
                          stepNumber: String(steps.length + 1).padStart(2, '0'),
                          icon: 'sparkles',
                          title: tr('Nuevo paso', 'New step'),
                          description: tr('Descripción breve del paso.', 'Short step description.'),
                        });
                        updateLocalized({ steps });
                      }}
                      className="inline-flex items-center gap-1 rounded-lg bg-cyan-600 px-2.5 py-1.5 text-[11px] font-bold text-white tiksync-on-solid"
                    >
                      <Plus className="h-3 w-3" />
                      {tr('Agregar Paso', 'Add Step')}
                    </button>
                  </div>

                  {(activeLocalized.steps ?? []).map((step, idx) => (
                    <div
                      key={step.id ?? idx}
                      className="grid gap-2.5 rounded-xl border border-zinc-800 bg-zinc-900/70 p-3.5 sm:grid-cols-3"
                    >
                      <input
                        type="text"
                        value={step.title}
                        onChange={(e) => {
                          const next = [...(activeLocalized.steps ?? [])];
                          next[idx] = { ...step, title: e.target.value };
                          updateLocalized({ steps: next });
                        }}
                        placeholder={tr('Título', 'Title')}
                        className="rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs text-white sm:col-span-2"
                      />
                      <div className="flex items-center gap-2">
                        <select
                          value={step.icon ?? 'sparkles'}
                          onChange={(e) => {
                            const next = [...(activeLocalized.steps ?? [])];
                            next[idx] = { ...step, icon: e.target.value };
                            updateLocalized({ steps: next });
                          }}
                          className="flex-1 rounded-lg border border-zinc-800 bg-zinc-950 px-2 py-1.5 text-xs text-white"
                        >
                          {ICON_OPTIONS.map((ic) => (
                            <option key={ic} value={ic}>
                              {ic}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => {
                            const next = (activeLocalized.steps ?? []).filter((_, i) => i !== idx);
                            updateLocalized({ steps: next });
                          }}
                          className="rounded-lg p-1.5 text-rose-400 hover:bg-rose-500/10"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <textarea
                        rows={2}
                        value={step.description}
                        onChange={(e) => {
                          const next = [...(activeLocalized.steps ?? [])];
                          next[idx] = { ...step, description: e.target.value };
                          updateLocalized({ steps: next });
                        }}
                        className="rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-200 sm:col-span-3"
                      />
                    </div>
                  ))}
                </div>
              )}

              {/* Campos específicos: FEATURES */}
              {editingSection.type === 'FEATURES' && (
                <div className="space-y-3 rounded-xl border border-zinc-800/80 bg-zinc-950/50 p-4">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-bold text-white uppercase">
                      {tr('Características', 'Features')} ({editLang.toUpperCase()})
                    </h4>
                    <button
                      type="button"
                      onClick={() => {
                        const features: LandingFeatureItem[] = [...(activeLocalized.features ?? [])];
                        features.push({
                          id: `feat-${Date.now()}`,
                          icon: 'zap',
                          badge: tr('Ventaja', 'Feature'),
                          title: tr('Nueva característica', 'New feature'),
                          description: tr('Explica el beneficio para el streamer.', 'Explain the benefit for streamers.'),
                        });
                        updateLocalized({ features });
                      }}
                      className="inline-flex items-center gap-1 rounded-lg bg-cyan-600 px-2.5 py-1.5 text-[11px] font-bold text-white tiksync-on-solid"
                    >
                      <Plus className="h-3 w-3" />
                      {tr('Agregar', 'Add')}
                    </button>
                  </div>

                  {(activeLocalized.features ?? []).map((feat, idx) => (
                    <div
                      key={feat.id ?? idx}
                      className="grid gap-2.5 rounded-xl border border-zinc-800 bg-zinc-900/70 p-3.5 sm:grid-cols-3"
                    >
                      <input
                        type="text"
                        value={feat.title}
                        onChange={(e) => {
                          const next = [...(activeLocalized.features ?? [])];
                          next[idx] = { ...feat, title: e.target.value };
                          updateLocalized({ features: next });
                        }}
                        placeholder={tr('Título', 'Title')}
                        className="rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs text-white"
                      />
                      <input
                        type="text"
                        value={feat.badge ?? ''}
                        onChange={(e) => {
                          const next = [...(activeLocalized.features ?? [])];
                          next[idx] = { ...feat, badge: e.target.value };
                          updateLocalized({ features: next });
                        }}
                        placeholder="Badge"
                        className="rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs text-white"
                      />
                      <div className="flex items-center gap-2">
                        <select
                          value={feat.icon ?? 'zap'}
                          onChange={(e) => {
                            const next = [...(activeLocalized.features ?? [])];
                            next[idx] = { ...feat, icon: e.target.value };
                            updateLocalized({ features: next });
                          }}
                          className="flex-1 rounded-lg border border-zinc-800 bg-zinc-950 px-2 py-1.5 text-xs text-white"
                        >
                          {ICON_OPTIONS.map((ic) => (
                            <option key={ic} value={ic}>
                              {ic}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => {
                            const next = (activeLocalized.features ?? []).filter((_, i) => i !== idx);
                            updateLocalized({ features: next });
                          }}
                          className="rounded-lg p-1.5 text-rose-400 hover:bg-rose-500/10"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <textarea
                        rows={2}
                        value={feat.description}
                        onChange={(e) => {
                          const next = [...(activeLocalized.features ?? [])];
                          next[idx] = { ...feat, description: e.target.value };
                          updateLocalized({ features: next });
                        }}
                        className="rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-200 sm:col-span-3"
                      />
                    </div>
                  ))}
                </div>
              )}

              {/* Campos específicos: COMPATIBILITY */}
              {editingSection.type === 'COMPATIBILITY' && (
                <div className="space-y-3 rounded-xl border border-zinc-800/80 bg-zinc-950/50 p-4">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-bold text-white uppercase">
                      {tr('Plataformas Compatibles', 'Compatible Platforms')} ({editLang.toUpperCase()})
                    </h4>
                    <button
                      type="button"
                      onClick={() => {
                        const platforms: LandingCompatibilityItem[] = [
                          ...(activeLocalized.platforms ?? []),
                        ];
                        platforms.push({
                          id: `plat-${Date.now()}`,
                          icon: 'globe',
                          name: 'Nueva Plataforma',
                          subtitle: 'Integración directa',
                        });
                        updateLocalized({ platforms });
                      }}
                      className="inline-flex items-center gap-1 rounded-lg bg-cyan-600 px-2.5 py-1.5 text-[11px] font-bold text-white tiksync-on-solid"
                    >
                      <Plus className="h-3 w-3" />
                      {tr('Agregar', 'Add')}
                    </button>
                  </div>

                  {(activeLocalized.platforms ?? []).map((plat, idx) => (
                    <div
                      key={plat.id ?? idx}
                      className="grid gap-2 rounded-xl border border-zinc-800 bg-zinc-900/70 p-3 sm:grid-cols-3"
                    >
                      <input
                        type="text"
                        value={plat.name}
                        onChange={(e) => {
                          const next = [...(activeLocalized.platforms ?? [])];
                          next[idx] = { ...plat, name: e.target.value };
                          updateLocalized({ platforms: next });
                        }}
                        placeholder={tr('Nombre', 'Name')}
                        className="rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs text-white"
                      />
                      <input
                        type="text"
                        value={plat.subtitle ?? ''}
                        onChange={(e) => {
                          const next = [...(activeLocalized.platforms ?? [])];
                          next[idx] = { ...plat, subtitle: e.target.value };
                          updateLocalized({ platforms: next });
                        }}
                        placeholder={tr('Subtítulo', 'Subtitle')}
                        className="rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs text-white"
                      />
                      <div className="flex items-center gap-2">
                        <select
                          value={plat.icon ?? 'globe'}
                          onChange={(e) => {
                            const next = [...(activeLocalized.platforms ?? [])];
                            next[idx] = { ...plat, icon: e.target.value };
                            updateLocalized({ platforms: next });
                          }}
                          className="flex-1 rounded-lg border border-zinc-800 bg-zinc-950 px-2 py-1.5 text-xs text-white"
                        >
                          {ICON_OPTIONS.map((ic) => (
                            <option key={ic} value={ic}>
                              {ic}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => {
                            const next = (activeLocalized.platforms ?? []).filter((_, i) => i !== idx);
                            updateLocalized({ platforms: next });
                          }}
                          className="rounded-lg p-1.5 text-rose-400 hover:bg-rose-500/10"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Pie del modal */}
            <div className="flex items-center justify-end gap-2 border-t border-zinc-800 bg-zinc-950/70 px-6 py-3.5">
              <button
                type="button"
                disabled={isSavingEdit}
                onClick={() => setEditingSection(null)}
                className="rounded-xl border border-zinc-700 px-4 py-2 text-xs font-semibold text-zinc-300 hover:bg-zinc-800"
              >
                {tr('Cancelar', 'Cancel')}
              </button>
              <button
                type="button"
                disabled={isSavingEdit}
                onClick={() => void handleSaveEdit()}
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 via-violet-600 to-fuchsia-600 px-5 py-2 text-xs font-bold text-white tiksync-on-solid disabled:opacity-50"
              >
                {isSavingEdit ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Save className="h-3.5 w-3.5" />
                )}
                {tr('Guardar cambios', 'Save changes')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal propio de confirmación para eliminar */}
      <ConfirmModal
        open={Boolean(deleteTarget)}
        title={tr('Eliminar sección de la Landing', 'Delete Landing section')}
        description={
          deleteTarget
            ? tr(
                `¿Seguro que deseas eliminar la sección "${getPreviewTitle(deleteTarget, language)}" (${deleteTarget.type})? Esta acción reordenará las demás secciones automáticamente.`,
                `Are you sure you want to delete "${getPreviewTitle(deleteTarget, language)}" (${deleteTarget.type})? Remaining sections will be reordered automatically.`,
              )
            : ''
        }
        confirmLabel={tr('Eliminar sección', 'Delete section')}
        variant="danger"
        isLoading={isDeleting}
        onConfirm={() => void handleDeleteSection()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
