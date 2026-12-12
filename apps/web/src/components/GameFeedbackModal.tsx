import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type {
  GameFeedbackDto,
  GameFeedbackStatus,
  GameFeedbackType,
} from '@tiksync/shared';
import {
  Bug,
  CheckCircle2,
  ClipboardList,
  Clock,
  FlaskConical,
  Gamepad2,
  Lightbulb,
  Loader2,
  MessageSquareReply,
  RefreshCw,
  Send,
  X,
  XCircle,
} from 'lucide-react';
import { useTranslation, type TranslationKey } from '../i18n';
import { api } from '../lib/api';
import { useTikSyncStore } from '../store/useTikSyncStore';

export interface FeedbackTargetGame {
  id: string;
  name: string;
  slug: string;
  isBeta?: boolean;
}

interface GameFeedbackModalProps {
  open: boolean;
  game: FeedbackTargetGame | null;
  onClose: () => void;
}

const STATUS_META: Record<
  GameFeedbackStatus,
  { labelKey: TranslationKey; badgeClass: string; Icon: typeof Clock }
> = {
  OPEN: {
    labelKey: 'feedback.status.OPEN',
    badgeClass: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
    Icon: Clock,
  },
  IN_REVIEW: {
    labelKey: 'feedback.status.IN_REVIEW',
    badgeClass: 'border-cyan-500/40 bg-cyan-500/15 text-cyan-300',
    Icon: RefreshCw,
  },
  RESOLVED: {
    labelKey: 'feedback.status.RESOLVED',
    badgeClass: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300',
    Icon: CheckCircle2,
  },
  DISMISSED: {
    labelKey: 'feedback.status.DISMISSED',
    badgeClass: 'border-zinc-700 bg-zinc-800/80 text-zinc-400',
    Icon: XCircle,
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

export function GameFeedbackModal({ open, game, onClose }: GameFeedbackModalProps) {
  const { t, tr, locale } = useTranslation();
  const pushToast = useTikSyncStore((s) => s.pushToast);

  const [activeTab, setActiveTab] = useState<'create' | 'history'>('create');
  const [type, setType] = useState<GameFeedbackType>('BUG');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [historyScope, setHistoryScope] = useState<'game' | 'all'>('game');
  const [myReports, setMyReports] = useState<GameFeedbackDto[]>([]);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);

  const loadMyReports = useCallback(
    async (scope: 'game' | 'all', currentGameId?: string): Promise<void> => {
      setIsLoadingHistory(true);
      try {
        const list = await api.getMyGameFeedback(scope === 'game' ? currentGameId : undefined);
        setMyReports(list);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : t('feedback.loadError');
        pushToast('error', msg);
      } finally {
        setIsLoadingHistory(false);
      }
    },
    [pushToast, t],
  );

  useEffect(() => {
    if (!open || !game) return;
    setActiveTab('create');
    setType('BUG');
    setTitle('');
    setDescription('');
    setHistoryScope('game');
    void loadMyReports('game', game.id);
  }, [open, game, loadMyReports]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape' && !isSubmitting) {
        onClose();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [open, isSubmitting, onClose]);

  if (!open || !game) return null;

  const handleScopeChange = (nextScope: 'game' | 'all'): void => {
    setHistoryScope(nextScope);
    void loadMyReports(nextScope, game.id);
  };

  const handleSubmit = async (e: FormEvent): Promise<void> => {
    e.preventDefault();
    if (!title.trim() || !description.trim()) return;

    setIsSubmitting(true);
    try {
      await api.createGameFeedback({
        gameId: game.id,
        type,
        title: title.trim(),
        description: description.trim(),
      });
      pushToast(
        'success',
        type === 'BUG'
          ? tr(
              'Error reportado correctamente. El equipo administrativo lo revisará pronto.',
              'Bug reported successfully. Our team will review it soon.',
            )
          : tr(
              'Sugerencia de mejora enviada. ¡Gracias por ayudarnos a mejorar TikSync!',
              'Improvement suggestion sent. Thank you for helping us improve TikSync!',
            ),
      );
      setTitle('');
      setDescription('');
      await loadMyReports(historyScope, game.id);
      setActiveTab('history');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : t('feedback.sendError');
      pushToast('error', msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="game-feedback-modal-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !isSubmitting) {
          onClose();
        }
      }}
    >
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900 shadow-2xl shadow-fuchsia-950/30">
        {/* Cabecera del Modal */}
        <div className="flex items-start justify-between gap-3 border-b border-zinc-800 bg-zinc-950/70 px-6 py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-fuchsia-500/20 to-cyan-500/20 text-cyan-300">
                <Gamepad2 className="h-4 w-4" />
              </span>
              <h3
                id="game-feedback-modal-title"
                className="truncate text-base font-bold text-white"
              >
                Feedback · {game.name}
              </h3>
              {game.isBeta && (
                <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/50 bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-300 uppercase">
                  <FlaskConical className="h-2.5 w-2.5" />
                  BETA
                </span>
              )}
            </div>
            <p className="mt-1 text-xs text-zinc-400">
              {tr(
                'Reporta un problema técnico o sugiere mejoras para este juego interactivo.',
                'Report a technical issue or suggest improvements for this interactive game.',
              )}
            </p>
          </div>

          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-zinc-800 hover:text-white disabled:opacity-40"
            aria-label={t('common.closeModal')}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Pestañas internas */}
        <div className="flex items-center gap-2 border-b border-zinc-800/90 bg-zinc-950/40 px-6 pt-3">
          <button
            type="button"
            onClick={() => setActiveTab('create')}
            className={`inline-flex items-center gap-2 border-b-2 px-3 pb-2.5 text-xs font-semibold transition ${
              activeTab === 'create'
                ? 'border-cyan-400 text-cyan-300'
                : 'border-transparent text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Send className="h-3.5 w-3.5" />
            {tr('Nuevo Reporte / Sugerencia', 'New Report / Suggestion')}
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('history');
              void loadMyReports(historyScope, game.id);
            }}
            className={`inline-flex items-center gap-2 border-b-2 px-3 pb-2.5 text-xs font-semibold transition ${
              activeTab === 'history'
                ? 'border-fuchsia-400 text-fuchsia-300'
                : 'border-transparent text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <ClipboardList className="h-3.5 w-3.5" />
            {tr('Mis reportes enviados', 'My submitted reports')}
            <span className="rounded-full bg-zinc-800 px-2 py-0.5 text-[10px] font-bold text-zinc-200">
              {myReports.length}
            </span>
          </button>
        </div>

        {/* Contenido scrolleable */}
        <div className="flex-1 overflow-y-auto p-6">
          {activeTab === 'create' ? (
            <form onSubmit={handleSubmit} className="space-y-5">
              {/* Selector de tipo */}
              <div>
                <label className="mb-2 block text-xs font-semibold text-zinc-300">
                  {tr('¿Qué deseas enviar?', 'What would you like to submit?')}
                </label>
                <div className="grid gap-3 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => setType('BUG')}
                    className={`flex items-start gap-3 rounded-xl border p-3.5 text-left transition ${
                      type === 'BUG'
                        ? 'border-rose-500/60 bg-rose-500/10 ring-1 ring-rose-500/30'
                        : 'border-zinc-800 bg-zinc-950/60 hover:border-zinc-700'
                    }`}
                  >
                    <div
                      className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border ${
                        type === 'BUG'
                          ? 'border-rose-500/40 bg-rose-500/20 text-rose-300'
                          : 'border-zinc-800 bg-zinc-900 text-zinc-400'
                      }`}
                    >
                      <Bug className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-white">{t('feedback.typeBug')}</p>
                      <p className="mt-0.5 text-[11px] leading-relaxed text-zinc-400">
                        {tr(
                          'Fallos en acciones, eventos que no se disparan o bugs dentro del juego.',
                          'Action glitches, events not firing, or bugs inside the game.',
                        )}
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setType('IMPROVEMENT')}
                    className={`flex items-start gap-3 rounded-xl border p-3.5 text-left transition ${
                      type === 'IMPROVEMENT'
                        ? 'border-cyan-500/60 bg-cyan-500/10 ring-1 ring-cyan-500/30'
                        : 'border-zinc-800 bg-zinc-950/60 hover:border-zinc-700'
                    }`}
                  >
                    <div
                      className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border ${
                        type === 'IMPROVEMENT'
                          ? 'border-cyan-500/40 bg-cyan-500/20 text-cyan-300'
                          : 'border-zinc-800 bg-zinc-900 text-zinc-400'
                      }`}
                    >
                      <Lightbulb className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-white">{t('feedback.typeImprovement')}</p>
                      <p className="mt-0.5 text-[11px] leading-relaxed text-zinc-400">
                        {tr(
                          'Nuevas acciones, efectos visuales o ideas para hacer el live más divertido.',
                          'New actions, visual effects, or ideas to make streams more fun.',
                        )}
                      </p>
                    </div>
                  </button>
                </div>
              </div>

              {/* Título */}
              <div>
                <label
                  htmlFor="feedback-title"
                  className="mb-1.5 block text-xs font-semibold text-zinc-300"
                >
                  {t('feedback.titleLabel')}
                </label>
                <input
                  id="feedback-title"
                  type="text"
                  required
                  minLength={4}
                  maxLength={140}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={
                    type === 'BUG'
                      ? tr(
                          'Ej. El sabotaje de gravedad no se reinicia al morir',
                          'e.g. Gravity sabotage does not reset on respawn',
                        )
                      : tr(
                          'Ej. Añadir efecto de cámara lenta por 10 segundos',
                          'e.g. Add a 10-second slow-motion effect',
                        )
                  }
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2.5 text-sm text-white placeholder-zinc-500 outline-none transition focus:border-cyan-500/60 focus:ring-1 focus:ring-cyan-500/30"
                />
              </div>

              {/* Descripción */}
              <div>
                <label
                  htmlFor="feedback-description"
                  className="mb-1.5 block text-xs font-semibold text-zinc-300"
                >
                  {t('feedback.descLabel')}
                </label>
                <textarea
                  id="feedback-description"
                  required
                  minLength={10}
                  maxLength={4000}
                  rows={5}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder={
                    type === 'BUG'
                      ? tr(
                          'Explica qué ocurrió, qué regalo o evento lo disparó y cómo podemos reproducirlo...',
                          'Explain what happened, which gift or event triggered it, and how to reproduce it...',
                        )
                      : tr(
                          'Cuéntanos los detalles de tu idea y cómo beneficiaría tus transmisiones en vivo...',
                          'Share the details of your idea and how it would improve your live streams...',
                        )
                  }
                  className="w-full resize-y rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2.5 text-sm text-white placeholder-zinc-500 outline-none transition focus:border-cyan-500/60 focus:ring-1 focus:ring-cyan-500/30"
                />
                <p className="mt-1 text-right text-[11px] text-zinc-500">
                  {description.length} / 4000 {tr('caracteres', 'characters')}
                </p>
              </div>

              {/* Botones */}
              <div className="flex items-center justify-end gap-2.5 border-t border-zinc-800/80 pt-4">
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={onClose}
                  className="rounded-xl border border-zinc-700 bg-zinc-950 px-4 py-2 text-xs font-semibold text-zinc-300 transition hover:bg-zinc-800 hover:text-white disabled:opacity-40"
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting || title.trim().length < 4 || description.trim().length < 10}
                  className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 via-violet-600 to-fuchsia-600 px-5 py-2 text-xs font-bold text-white shadow-lg shadow-fuchsia-950/40 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {isSubmitting ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Send className="h-3.5 w-3.5" />
                  )}
                  {type === 'BUG'
                    ? tr('Enviar Reporte', 'Submit Bug Report')
                    : tr('Enviar Sugerencia', 'Submit Suggestion')}
                </button>
              </div>
            </form>
          ) : (
            <div className="space-y-4">
              {/* Filtro rápido de historial */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex rounded-xl border border-zinc-800 bg-zinc-950 p-1">
                  <button
                    type="button"
                    onClick={() => handleScopeChange('game')}
                    className={`rounded-lg px-3 py-1 text-[11px] font-semibold transition ${
                      historyScope === 'game'
                        ? 'bg-zinc-800 text-white'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {tr('Solo', 'Only')} {game.name}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleScopeChange('all')}
                    className={`rounded-lg px-3 py-1 text-[11px] font-semibold transition ${
                      historyScope === 'all'
                        ? 'bg-zinc-800 text-white'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {tr('Todos mis juegos', 'All my games')}
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => void loadMyReports(historyScope, game.id)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-[11px] font-medium text-zinc-300 transition hover:border-zinc-700 hover:text-white"
                >
                  <RefreshCw className={`h-3 w-3 ${isLoadingHistory ? 'animate-spin' : ''}`} />
                  {t('common.refresh')}
                </button>
              </div>

              {isLoadingHistory ? (
                <div className="flex flex-col items-center justify-center gap-2 py-12 text-zinc-400">
                  <Loader2 className="h-6 w-6 animate-spin text-fuchsia-400" />
                  <p className="text-xs">
                    {tr('Cargando tus reportes enviados...', 'Loading your submitted reports...')}
                  </p>
                </div>
              ) : myReports.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-zinc-800 bg-zinc-950/50 p-8 text-center">
                  <ClipboardList className="mx-auto h-8 w-8 text-zinc-600" />
                  <p className="mt-2.5 text-sm font-semibold text-zinc-300">
                    {historyScope === 'game'
                      ? tr(`Aún no has enviado reportes para ${game.name}`, `You haven't submitted reports for ${game.name} yet`)
                      : tr('Aún no has enviado reportes', 'You haven’t submitted any reports yet')}
                  </p>
                  <p className="mt-1 text-xs text-zinc-500">
                    {tr(
                      'Cuando reportes un error o envíes una sugerencia podrás seguir su estado aquí.',
                      'When you report a bug or submit a suggestion, you can track its status here.',
                    )}
                  </p>
                  <button
                    type="button"
                    onClick={() => setActiveTab('create')}
                    className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-zinc-800 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-zinc-700"
                  >
                    <Send className="h-3.5 w-3.5 text-cyan-400" />
                    {tr('Enviar primer reporte', 'Submit first report')}
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  {myReports.map((report) => {
                    const statusMeta = STATUS_META[report.status];
                    const StatusIcon = statusMeta.Icon;

                    return (
                      <div
                        key={report.id}
                        className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-4"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {report.type === 'BUG' ? (
                              <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/40 bg-rose-500/15 px-2 py-0.5 text-[10px] font-bold text-rose-300 uppercase">
                                <Bug className="h-2.5 w-2.5" />
                                {tr('Error', 'Bug')}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-full border border-cyan-500/40 bg-cyan-500/15 px-2 py-0.5 text-[10px] font-bold text-cyan-300 uppercase">
                                <Lightbulb className="h-2.5 w-2.5" />
                                {tr('Mejora', 'Improvement')}
                              </span>
                            )}

                            <span
                              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${statusMeta.badgeClass}`}
                            >
                              <StatusIcon className="h-2.5 w-2.5" />
                              {t(statusMeta.labelKey)}
                            </span>

                            {historyScope === 'all' && report.game && (
                              <span className="rounded-full border border-zinc-800 bg-zinc-900 px-2 py-0.5 text-[10px] font-medium text-zinc-300">
                                {report.game.name}
                              </span>
                            )}
                          </div>

                          <span className="text-[11px] text-zinc-500">
                            {formatDate(report.createdAt, locale)}
                          </span>
                        </div>

                        <h4 className="mt-2.5 text-sm font-bold text-white">{report.title}</h4>
                        <p className="mt-1 whitespace-pre-line text-xs leading-relaxed text-zinc-400">
                          {report.description}
                        </p>

                        {report.adminNotes && (
                          <div className="mt-3 rounded-xl border border-violet-500/30 bg-violet-500/10 p-3">
                            <div className="flex items-center gap-1.5 text-[11px] font-bold text-violet-300">
                              <MessageSquareReply className="h-3.5 w-3.5" />
                              {t('feedback.adminReply')}
                            </div>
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
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
