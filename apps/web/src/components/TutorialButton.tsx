import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  HelpCircle,
  Lightbulb,
  Sparkles,
  X,
} from 'lucide-react';
import {
  getStreamerTutorial,
  type StreamerTutorialSection,
} from '../data/streamerTutorials';
import { useTranslation } from '../i18n';

interface TutorialButtonProps {
  section: StreamerTutorialSection;
  label?: string;
}

/**
 * Botón discreto `? Ver Tutorial` + Panel lateral interactivo paso a paso
 * específico para cada sección del Panel de Streamer.
 */
export function TutorialButton({ section, label }: TutorialButtonProps) {
  const { t, tr, language } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);

  const guide = getStreamerTutorial(section, language);
  const buttonLabel = label ?? t('tutorials.button');
  const currentStep = guide.steps[stepIndex] ?? guide.steps[0]!;
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === guide.steps.length - 1;

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        setIsOpen(false);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [isOpen]);

  const handleOpen = (): void => {
    setStepIndex(0);
    setIsOpen(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={handleOpen}
        className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-500/30 bg-cyan-500/10 px-3 py-1.5 text-xs font-semibold text-cyan-200 transition hover:border-cyan-400/60 hover:bg-cyan-500/20 hover:text-white"
        title={`${tr('Abrir guía interactiva:', 'Open interactive guide:')} ${guide.title}`}
      >
        <HelpCircle className="h-3.5 w-3.5 text-cyan-300" />
        <span>{buttonLabel}</span>
      </button>

      {isOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-sm"
          onClick={() => setIsOpen(false)}
        >
          <aside
            role="dialog"
            aria-modal="true"
            aria-label={guide.title}
            onClick={(e) => e.stopPropagation()}
            className="flex h-full w-full max-w-lg flex-col border-l border-zinc-800 bg-zinc-950 shadow-2xl shadow-fuchsia-950/40"
          >
            {/* Cabecera del panel lateral */}
            <div className="border-b border-zinc-800 bg-gradient-to-br from-fuchsia-500/10 via-zinc-900/90 to-cyan-500/10 px-6 py-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-500/35 bg-cyan-500/15 px-2.5 py-0.5 text-[10px] font-bold tracking-wide text-cyan-200 uppercase">
                    <Sparkles className="h-3 w-3" />
                    {guide.badge}
                  </span>
                  <h3 className="mt-2 text-lg font-extrabold tracking-tight text-white">
                    {guide.title}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-zinc-400">{guide.subtitle}</p>
                </div>

                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  aria-label={tr('Cerrar tutorial', 'Close tutorial')}
                  className="rounded-xl border border-zinc-800 bg-zinc-900/80 p-1.5 text-zinc-400 transition hover:border-zinc-700 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Barra interactiva de pasos */}
              <div className="mt-4 flex items-center gap-1.5">
                {guide.steps.map((step, idx) => {
                  const active = idx === stepIndex;
                  const completed = idx < stepIndex;
                  return (
                    <button
                      key={step.title}
                      type="button"
                      onClick={() => setStepIndex(idx)}
                      className={`h-2 flex-1 rounded-full transition-all ${
                        active
                          ? 'bg-gradient-to-r from-cyan-400 to-fuchsia-500'
                          : completed
                            ? 'bg-emerald-500/70'
                            : 'bg-zinc-800 hover:bg-zinc-700'
                      }`}
                      title={`${tr('Paso', 'Step')} ${idx + 1}: ${step.title}`}
                    />
                  );
                })}
              </div>
              <div className="mt-2 flex items-center justify-between text-[11px] text-zinc-400">
                <span>
                  {t('tutorials.stepProgress', { current: stepIndex + 1, total: guide.steps.length })}
                </span>
                <span>
                  {tr('Haz clic en las barras o navega abajo', 'Click the bars or navigate below')}
                </span>
              </div>
            </div>

            {/* Contenido del paso actual */}
            <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
              {/* Tarjeta del paso activo */}
              <div className="space-y-4 rounded-2xl border border-fuchsia-500/30 bg-zinc-900/70 p-5">
                <h4 className="text-base font-bold text-white">{currentStep.title}</h4>
                <p className="text-xs leading-relaxed text-zinc-300">{currentStep.description}</p>

                <ul className="space-y-2.5">
                  {currentStep.bullets.map((bullet, idx) => (
                    <li
                      key={idx}
                      className="flex items-start gap-2.5 text-xs leading-relaxed text-zinc-200"
                    >
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-cyan-400" />
                      <span>{bullet}</span>
                    </li>
                  ))}
                </ul>

                {currentStep.highlight && (
                  <div className="rounded-xl border border-cyan-500/30 bg-cyan-500/10 p-3 text-xs leading-relaxed text-cyan-100">
                    {currentStep.highlight}
                  </div>
                )}
              </div>

              {/* Índice rápido de todos los pasos */}
              <div className="space-y-2">
                <p className="text-[11px] font-bold tracking-wider text-zinc-500 uppercase">
                  {tr('Todos los pasos de esta guía', 'All steps in this guide')}
                </p>
                <div className="space-y-1.5">
                  {guide.steps.map((step, idx) => {
                    const active = idx === stepIndex;
                    return (
                      <button
                        key={step.title}
                        type="button"
                        onClick={() => setStepIndex(idx)}
                        className={`flex w-full items-center gap-2.5 rounded-xl border px-3 py-2 text-left text-xs transition ${
                          active
                            ? 'border-fuchsia-500/50 bg-fuchsia-500/15 font-semibold text-white'
                            : 'border-zinc-800/80 bg-zinc-900/40 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200'
                        }`}
                      >
                        <span
                          className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${
                            active
                              ? 'bg-fuchsia-500 text-white'
                              : 'bg-zinc-800 text-zinc-400'
                          }`}
                        >
                          {idx + 1}
                        </span>
                        <span className="truncate">{step.title.replace(/^\d+\.\s*/, '')}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Consejos rápidos */}
              <div className="space-y-2.5 rounded-2xl border border-amber-500/25 bg-amber-500/5 p-4">
                <div className="flex items-center gap-2 text-xs font-bold text-amber-300">
                  <Lightbulb className="h-4 w-4" />
                  {tr('Consejos Rápidos', 'Quick Tips')}
                </div>
                <ul className="space-y-2 text-xs leading-relaxed text-zinc-300">
                  {guide.quickTips.map((tip, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-400" />
                      <span>{tip}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            {/* Controles inferiores de navegación */}
            <div className="flex items-center justify-between gap-3 border-t border-zinc-800 bg-zinc-950/95 px-6 py-4">
              <button
                type="button"
                disabled={isFirst}
                onClick={() => setStepIndex((prev) => Math.max(0, prev - 1))}
                className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900 px-3.5 py-2 text-xs font-semibold text-zinc-200 transition hover:bg-zinc-800 disabled:opacity-40"
              >
                <ChevronLeft className="h-4 w-4" />
                {t('common.previous')}
              </button>

              {isLast ? (
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-cyan-500 via-violet-600 to-fuchsia-600 px-5 py-2 text-xs font-bold text-white shadow-lg shadow-fuchsia-600/20 transition hover:brightness-110"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  {t('tutorials.finish')}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setStepIndex((prev) => Math.min(guide.steps.length - 1, prev + 1))}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-fuchsia-600 px-4 py-2 text-xs font-bold text-white transition hover:bg-fuchsia-500"
                >
                  {t('common.next')}
                  <ChevronRight className="h-4 w-4" />
                </button>
              )}
            </div>
          </aside>
        </div>
      )}
    </>
  );
}
