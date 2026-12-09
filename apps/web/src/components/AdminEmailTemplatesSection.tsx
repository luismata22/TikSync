import { useEffect, useRef, useState } from 'react';
import {
  EMAIL_TEMPLATE_SAMPLE_VARIABLES,
  type EmailTemplateDto,
  type EmailTemplateKey,
} from '@tiksync/shared';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Code2,
  Copy,
  Eye,
  Loader2,
  MailCheck,
  Pencil,
  RotateCcw,
  Save,
  Send,
  Sparkles,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import { useTranslation } from '../i18n';
import { useTikSyncStore } from '../store/useTikSyncStore';
import { ConfirmModal } from './ConfirmModal';

interface TemplateDraft {
  subject: string;
  bodyHtml: string;
}

function escapeHtmlClient(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderPreviewString(
  template: string,
  sampleVars: Record<string, string>,
  escapeValues: boolean,
): string {
  return template.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (match, rawKey: string) => {
    if (!(rawKey in sampleVars)) {
      return match;
    }
    const value = sampleVars[rawKey] ?? '';
    return escapeValues ? escapeHtmlClient(value) : value;
  });
}

function buildPreviewDocument(bodyHtml: string, lang: string): string {
  return `<!DOCTYPE html>
<html lang="${lang}">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <style>
      body {
        margin: 0;
        padding: 0;
        background: #050507;
        color: #f4f4f5;
      }
    </style>
  </head>
  <body>${bodyHtml}</body>
</html>`;
}

/**
 * Módulo "Plantillas y Tipos de Correos" dentro de la sección SMTP de Configuración de Plataforma.
 * Permite encender/apagar al instante cada uno de los 10 correos automáticos, editar asunto y HTML,
 * insertar variables en el cursor, ver vista previa renderizada, enviar prueba real y restaurar original.
 */
export function AdminEmailTemplatesSection() {
  const { t, tr, locale } = useTranslation();
  const currentUser = useTikSyncStore((s) => s.user);
  const pushToast = useTikSyncStore((s) => s.pushToast);

  const [templates, setTemplates] = useState<EmailTemplateDto[]>([]);
  const [drafts, setDrafts] = useState<Record<string, TemplateDraft>>({});
  const [expandedKey, setExpandedKey] = useState<EmailTemplateKey | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const [togglingKey, setTogglingKey] = useState<EmailTemplateKey | null>(null);
  const [savingKey, setSavingKey] = useState<EmailTemplateKey | null>(null);
  const [testingKey, setTestingKey] = useState<EmailTemplateKey | null>(null);
  const [copiedVar, setCopiedVar] = useState<string | null>(null);

  const [previewTemplate, setPreviewTemplate] = useState<{
    name: string;
    key: EmailTemplateKey;
    renderedSubject: string;
    renderedHtml: string;
  } | null>(null);

  const [restoreTarget, setRestoreTarget] = useState<EmailTemplateDto | null>(null);
  const [isRestoring, setIsRestoring] = useState(false);

  // Refs para insertar variables directamente en la posición del cursor (Asunto o Cuerpo HTML)
  const subjectInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const bodyTextareaRefs = useRef<Record<string, HTMLTextAreaElement | null>>({});
  const lastFocusedFieldRef = useRef<Record<string, 'subject' | 'bodyHtml'>>({});

  const syncDraftForTemplate = (tpl: EmailTemplateDto): void => {
    setDrafts((prev) => ({
      ...prev,
      [tpl.key]: {
        subject: tpl.subject,
        bodyHtml: tpl.bodyHtml,
      },
    }));
  };

  const fetchTemplates = async (): Promise<void> => {
    setIsLoading(true);
    try {
      const list = await api.adminGetEmailTemplates();
      setTemplates(list);
      const nextDrafts: Record<string, TemplateDraft> = {};
      for (const tpl of list) {
        nextDrafts[tpl.key] = {
          subject: tpl.subject,
          bodyHtml: tpl.bodyHtml,
        };
      }
      setDrafts(nextDrafts);
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : tr(
              'No se pudieron cargar las plantillas de correo electrónico.',
              'Could not load email templates.',
            );
      pushToast('error', msg);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void fetchTemplates();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleToggleActive = async (tpl: EmailTemplateDto): Promise<void> => {
    const nextState = !tpl.isActive;
    setTogglingKey(tpl.key);
    try {
      const updated = await api.adminUpdateEmailTemplate(tpl.key, { isActive: nextState });
      setTemplates((prev) => prev.map((item) => (item.key === updated.key ? updated : item)));
      pushToast(
        'success',
        nextState
          ? tr(`Correo "${updated.name}" activado.`, `Email "${updated.name}" enabled.`)
          : tr(
              `Correo "${updated.name}" desactivado. No se enviará hasta reactivarlo.`,
              `Email "${updated.name}" disabled. It will not be sent until re-enabled.`,
            ),
      );
    } catch (err: unknown) {
      pushToast(
        'error',
        err instanceof Error
          ? err.message
          : tr(
              'No se pudo cambiar el estado de la plantilla.',
              'Could not update the template status.',
            ),
      );
    } finally {
      setTogglingKey(null);
    }
  };

  const handleDraftChange = (
    key: EmailTemplateKey,
    field: 'subject' | 'bodyHtml',
    value: string,
  ): void => {
    setDrafts((prev) => ({
      ...prev,
      [key]: {
        subject: prev[key]?.subject ?? '',
        bodyHtml: prev[key]?.bodyHtml ?? '',
        [field]: value,
      },
    }));
  };

  const handleInsertVariable = (key: EmailTemplateKey, variableToken: string): void => {
    const targetField = lastFocusedFieldRef.current[key] ?? 'bodyHtml';
    const element =
      targetField === 'subject'
        ? subjectInputRefs.current[key]
        : bodyTextareaRefs.current[key];

    const currentDraft = drafts[key] ?? { subject: '', bodyHtml: '' };
    const currentValue = currentDraft[targetField];

    if (element) {
      const start = element.selectionStart ?? currentValue.length;
      const end = element.selectionEnd ?? currentValue.length;
      const nextValue =
        currentValue.slice(0, start) + variableToken + currentValue.slice(end);
      handleDraftChange(key, targetField, nextValue);

      requestAnimationFrame(() => {
        element.focus();
        const cursorPos = start + variableToken.length;
        element.setSelectionRange(cursorPos, cursorPos);
      });
    } else {
      handleDraftChange(key, targetField, `${currentValue}${variableToken}`);
    }

    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(variableToken).catch(() => {
        // Ignorar si el navegador bloquea el portapapeles
      });
    }

    const copiedId = `${key}:${variableToken}`;
    setCopiedVar(copiedId);
    setTimeout(() => {
      setCopiedVar((prev) => (prev === copiedId ? null : prev));
    }, 1500);
  };

  const handleSaveTemplate = async (tpl: EmailTemplateDto): Promise<void> => {
    const draft = drafts[tpl.key];
    if (!draft) return;

    setSavingKey(tpl.key);
    try {
      const updated = await api.adminUpdateEmailTemplate(tpl.key, {
        subject: draft.subject,
        bodyHtml: draft.bodyHtml,
      });
      setTemplates((prev) => prev.map((item) => (item.key === updated.key ? updated : item)));
      syncDraftForTemplate(updated);
      pushToast(
        'success',
        tr(
          `Plantilla "${updated.name}" guardada correctamente.`,
          `Template "${updated.name}" saved successfully.`,
        ),
      );
    } catch (err: unknown) {
      pushToast(
        'error',
        err instanceof Error
          ? err.message
          : tr('No se pudo guardar la plantilla de correo.', 'Could not save the email template.'),
      );
    } finally {
      setSavingKey(null);
    }
  };

  const handleOpenPreview = (tpl: EmailTemplateDto): void => {
    const draft = drafts[tpl.key] ?? { subject: tpl.subject, bodyHtml: tpl.bodyHtml };
    const sampleVars = EMAIL_TEMPLATE_SAMPLE_VARIABLES[tpl.key];

    const renderedSubject = renderPreviewString(draft.subject, sampleVars, false);
    const renderedHtml = renderPreviewString(draft.bodyHtml, sampleVars, true);

    setPreviewTemplate({
      name: tpl.name,
      key: tpl.key,
      renderedSubject,
      renderedHtml,
    });
  };

  const handleSendTestTemplate = async (tpl: EmailTemplateDto): Promise<void> => {
    const draft = drafts[tpl.key] ?? { subject: tpl.subject, bodyHtml: tpl.bodyHtml };
    setTestingKey(tpl.key);
    try {
      const res = await api.adminSendTestEmailTemplate(tpl.key, {
        ...(currentUser?.email ? { to: currentUser.email } : {}),
        subject: draft.subject,
        bodyHtml: draft.bodyHtml,
      });
      pushToast('success', res.message);
    } catch (err: unknown) {
      pushToast(
        'error',
        err instanceof Error
          ? err.message
          : tr(
              'No se pudo enviar el correo de prueba de la plantilla.',
              'Could not send the template test email.',
            ),
      );
    } finally {
      setTestingKey(null);
    }
  };

  const handleConfirmRestore = async (): Promise<void> => {
    if (!restoreTarget) return;
    setIsRestoring(true);
    try {
      const res = await api.adminRestoreEmailTemplate(restoreTarget.key);
      setTemplates((prev) =>
        prev.map((item) => (item.key === res.template.key ? res.template : item)),
      );
      syncDraftForTemplate(res.template);
      pushToast('success', res.message);
      setRestoreTarget(null);
    } catch (err: unknown) {
      pushToast(
        'error',
        err instanceof Error
          ? err.message
          : tr(
              'No se pudo restaurar la plantilla original.',
              'Could not restore the original template.',
            ),
      );
    } finally {
      setIsRestoring(false);
    }
  };

  const activeCount = templates.filter((item) => item.isActive).length;

  return (
    <div className="space-y-4 border-t border-zinc-800/80 pt-5">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-fuchsia-500/35 bg-fuchsia-500/15 text-fuchsia-300">
            <Sparkles className="h-4 w-4" />
          </div>
          <div>
            <h4 className="text-sm font-bold text-white">
              {tr('Plantillas y Tipos de Correos', 'Email Templates & Types')}
            </h4>
            <p className="text-xs text-zinc-400">
              {tr(
                'Activa o desactiva cada correo automático al instante, personaliza su diseño HTML y prueba el resultado con datos reales de ejemplo.',
                'Enable or disable each automated email instantly, customize its HTML design, and test the result with realistic sample data.',
              )}
            </p>
          </div>
        </div>

        <span className="inline-flex w-fit items-center gap-1.5 rounded-full border border-zinc-700 bg-zinc-950 px-3 py-1 text-[11px] font-semibold text-zinc-300">
          <MailCheck className="h-3.5 w-3.5 text-cyan-400" />
          {activeCount} / {templates.length || 10} {tr('activos', 'active')}
        </span>
      </div>

      {isLoading ? (
        <div className="flex h-32 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-950/60">
          <Loader2 className="h-6 w-6 animate-spin text-cyan-400" />
        </div>
      ) : (
        <div className="space-y-3">
          {templates.map((tpl) => {
            const isExpanded = expandedKey === tpl.key;
            const draft = drafts[tpl.key] ?? { subject: tpl.subject, bodyHtml: tpl.bodyHtml };
            const isDirty =
              draft.subject !== tpl.subject || draft.bodyHtml !== tpl.bodyHtml;
            const isToggling = togglingKey === tpl.key;
            const isSaving = savingKey === tpl.key;
            const isTesting = testingKey === tpl.key;

            return (
              <div
                key={tpl.key}
                className={`overflow-hidden rounded-xl border transition ${
                  tpl.isActive
                    ? 'border-zinc-800 bg-zinc-950/80'
                    : 'border-zinc-800/60 bg-zinc-950/40'
                }`}
              >
                {/* Cabecera de la tarjeta / acordeón */}
                <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h5
                        className={`text-sm font-bold ${
                          tpl.isActive ? 'text-white' : 'text-zinc-400'
                        }`}
                      >
                        {tpl.name}
                      </h5>
                      <span className="rounded-md border border-zinc-800 bg-zinc-900 px-2 py-0.5 font-mono text-[10px] font-semibold text-zinc-400">
                        {tpl.key}
                      </span>
                      <span
                        className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                          tpl.isActive
                            ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                            : 'border-zinc-700 bg-zinc-800/80 text-zinc-400'
                        }`}
                      >
                        {tpl.isActive ? t('common.active') : tr('Desactivado', 'Disabled')}
                      </span>
                      {isDirty && (
                        <span className="rounded-full border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                          {tr('Sin guardar', 'Unsaved')}
                        </span>
                      )}
                    </div>
                    <p className="text-xs leading-relaxed text-zinc-400">{tpl.description}</p>
                  </div>

                  <div className="flex shrink-0 items-center gap-3">
                    {/* Interruptor Toggle Switch instantáneo */}
                    <button
                      type="button"
                      role="switch"
                      aria-checked={tpl.isActive}
                      aria-label={tr(
                        `Activar o desactivar ${tpl.name}`,
                        `Toggle ${tpl.name}`,
                      )}
                      disabled={isToggling}
                      onClick={() => void handleToggleActive(tpl)}
                      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors focus:outline-none disabled:opacity-50 ${
                        tpl.isActive
                          ? 'border-cyan-600/70 bg-cyan-600 dark:border-cyan-400/60 dark:bg-cyan-500/80'
                          : 'border-slate-400 bg-slate-300 dark:border-zinc-700 dark:bg-zinc-800'
                      }`}
                    >
                      <span
                        className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-sm ring-1 ring-black/15 transition-transform ${
                          tpl.isActive ? 'translate-x-5' : 'translate-x-1'
                        }`}
                      />
                    </button>

                    {/* Botón Editar / Plegar */}
                    <button
                      type="button"
                      onClick={() => setExpandedKey(isExpanded ? null : tpl.key)}
                      className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                        isExpanded
                          ? 'border-fuchsia-500/40 bg-fuchsia-500/15 text-fuchsia-200'
                          : 'border-zinc-700 bg-zinc-900 text-zinc-200 hover:border-cyan-400/50 hover:text-white'
                      }`}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      {isExpanded
                        ? tr('Ocultar editor', 'Hide editor')
                        : tr('Editar plantilla', 'Edit template')}
                      {isExpanded ? (
                        <ChevronUp className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronDown className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                </div>

                {/* Cuerpo desplegable del editor visual */}
                {isExpanded && (
                  <div className="space-y-4 border-t border-zinc-800/90 bg-zinc-900/45 p-4">
                    {/* Asunto */}
                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-zinc-300">
                        {tr('Asunto del correo', 'Email subject')} (
                        <code className="text-cyan-300">subject</code>)
                      </label>
                      <input
                        ref={(el) => {
                          subjectInputRefs.current[tpl.key] = el;
                        }}
                        type="text"
                        value={draft.subject}
                        onFocus={() => {
                          lastFocusedFieldRef.current[tpl.key] = 'subject';
                        }}
                        onChange={(e) => handleDraftChange(tpl.key, 'subject', e.target.value)}
                        placeholder={tr('Asunto del correo...', 'Email subject...')}
                        className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-cyan-400 focus:outline-none"
                      />
                    </div>

                    {/* Botones rápidos de Variables Disponibles */}
                    <div className="space-y-2 rounded-xl border border-zinc-800/80 bg-zinc-950/70 p-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-bold tracking-wide text-zinc-300 uppercase">
                          <Code2 className="h-3.5 w-3.5 text-fuchsia-400" />
                          {tr('Variables disponibles', 'Available variables')}
                        </span>
                        <span className="text-[11px] text-zinc-500">
                          {tr(
                            'Haz clic para insertar en el cursor y copiar al portapapeles',
                            'Click to insert at cursor and copy to clipboard',
                          )}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {tpl.availableVariables.map((varToken) => {
                          const isCopied = copiedVar === `${tpl.key}:${varToken}`;
                          return (
                            <button
                              key={varToken}
                              type="button"
                              onClick={() => handleInsertVariable(tpl.key, varToken)}
                              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 font-mono text-[11px] font-semibold transition ${
                                isCopied
                                  ? 'border-emerald-500/50 bg-emerald-500/20 text-emerald-200'
                                  : 'border-cyan-500/30 bg-cyan-500/10 text-cyan-200 hover:border-fuchsia-400/60 hover:bg-fuchsia-500/15 hover:text-fuchsia-200'
                              }`}
                            >
                              {isCopied ? (
                                <Check className="h-3 w-3" />
                              ) : (
                                <Copy className="h-3 w-3 opacity-70" />
                              )}
                              {varToken}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Editor HTML amplio */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-semibold text-zinc-300">
                          {tr('Cuerpo / Estructura HTML', 'Body / HTML Structure')} (
                          <code className="text-fuchsia-300">bodyHtml</code>)
                        </label>
                        <span className="text-[11px] text-zinc-500">
                          {tr('Última actualización:', 'Last updated:')}{' '}
                          {new Date(tpl.updatedAt).toLocaleString(locale)}
                        </span>
                      </div>
                      <textarea
                        ref={(el) => {
                          bodyTextareaRefs.current[tpl.key] = el;
                        }}
                        rows={13}
                        value={draft.bodyHtml}
                        onFocus={() => {
                          lastFocusedFieldRef.current[tpl.key] = 'bodyHtml';
                        }}
                        onChange={(e) => handleDraftChange(tpl.key, 'bodyHtml', e.target.value)}
                        spellCheck={false}
                        className="w-full rounded-xl border border-zinc-800 bg-zinc-950 p-3.5 font-mono text-xs leading-relaxed text-zinc-100 placeholder:text-zinc-600 focus:border-fuchsia-500 focus:outline-none"
                      />
                    </div>

                    {/* Barra de acciones de la plantilla */}
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-800/80 pt-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleOpenPreview(tpl)}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-500/40 bg-cyan-500/15 px-3 py-2 text-xs font-semibold text-cyan-200 transition hover:bg-cyan-500/25"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          {tr('Vista Previa', 'Preview')}
                        </button>

                        <button
                          type="button"
                          disabled={isTesting}
                          onClick={() => void handleSendTestTemplate(tpl)}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-violet-500/40 bg-violet-500/15 px-3 py-2 text-xs font-semibold text-violet-200 transition hover:bg-violet-500/25 disabled:opacity-50"
                        >
                          {isTesting ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Send className="h-3.5 w-3.5" />
                          )}
                          {tr('Enviar Prueba a mi Correo', 'Send Test to My Email')}
                        </button>

                        <button
                          type="button"
                          onClick={() => setRestoreTarget(tpl)}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-xs font-semibold text-amber-200 transition hover:bg-amber-500/20"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          {tr('Restaurar Plantilla Original', 'Restore Original Template')}
                        </button>
                      </div>

                      <button
                        type="button"
                        disabled={isSaving || !isDirty}
                        onClick={() => void handleSaveTemplate(tpl)}
                        className="tiksync-on-solid inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-cyan-500 via-violet-600 to-fuchsia-600 px-4 py-2 text-xs font-bold text-white shadow-md shadow-fuchsia-600/20 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-45"
                      >
                        {isSaving ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Save className="h-3.5 w-3.5" />
                        )}
                        {tr('Guardar Plantilla', 'Save Template')}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Modal de Vista Previa del Correo Renderizado */}
      {previewTemplate && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) {
              setPreviewTemplate(null);
            }
          }}
        >
          <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-cyan-500/35 bg-zinc-900 shadow-2xl shadow-cyan-950/40">
            <div className="flex items-start justify-between gap-3 border-b border-zinc-800 bg-zinc-950/80 px-5 py-4">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <Eye className="h-4 w-4 text-cyan-400" />
                  <h3 className="text-sm font-bold text-white">
                    {tr('Vista Previa', 'Preview')} — {previewTemplate.name}
                  </h3>
                </div>
                <p className="mt-1 truncate text-xs text-zinc-400">
                  <strong className="text-zinc-300">{tr('Asunto:', 'Subject:')}</strong>{' '}
                  <span className="text-cyan-200">{previewTemplate.renderedSubject}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewTemplate(null)}
                className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-zinc-800 hover:text-white"
                aria-label={tr('Cerrar vista previa', 'Close preview')}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-hidden bg-[#050507] p-3">
              <iframe
                title={tr(
                  `Vista previa ${previewTemplate.key}`,
                  `Preview ${previewTemplate.key}`,
                )}
                srcDoc={buildPreviewDocument(
                  previewTemplate.renderedHtml,
                  locale.startsWith('en') ? 'en' : 'es',
                )}
                sandbox=""
                className="h-[65vh] w-full rounded-xl border border-zinc-800 bg-[#050507]"
              />
            </div>

            <div className="flex items-center justify-between border-t border-zinc-800 bg-zinc-950/80 px-5 py-3 text-xs text-zinc-400">
              <span>
                {tr(
                  'Renderizado con datos ficticios de ejemplo antes de guardar.',
                  'Rendered with sample placeholder data before saving.',
                )}
              </span>
              <button
                type="button"
                onClick={() => setPreviewTemplate(null)}
                className="rounded-xl border border-zinc-700 bg-zinc-900 px-4 py-1.5 font-semibold text-zinc-200 transition hover:bg-zinc-800 hover:text-white"
              >
                {tr('Cerrar Vista Previa', 'Close Preview')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Confirmación Propio para Restaurar Plantilla Original */}
      <ConfirmModal
        open={Boolean(restoreTarget)}
        variant="warning"
        title={tr('Restaurar Plantilla Original', 'Restore Original Template')}
        description={
          restoreTarget
            ? tr(
                `¿Seguro que deseas restaurar "${restoreTarget.name}" a su asunto y diseño HTML original de TikSync? Se perderán los cambios personalizados actuales.`,
                `Are you sure you want to restore "${restoreTarget.name}" to its original TikSync subject and HTML layout? Current custom changes will be lost.`,
              )
            : ''
        }
        confirmLabel={tr('Sí, restaurar original', 'Yes, restore original')}
        cancelLabel={t('common.cancel')}
        isLoading={isRestoring}
        onConfirm={() => void handleConfirmRestore()}
        onCancel={() => {
          if (!isRestoring) {
            setRestoreTarget(null);
          }
        }}
      />
    </div>
  );
}
