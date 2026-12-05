import { useEffect, useState, type FormEvent } from 'react';
import { DEFAULT_SOCIAL_LINKS, type SocialLinkItem } from '@tiksync/shared';
import {
  Clock,
  Eye,
  FileText,
  Globe,
  Link2,
  Loader2,
  Pencil,
  Save,
  Share2,
} from 'lucide-react';
import { api } from '../lib/api';
import { useTikSyncStore } from '../store/useTikSyncStore';

/**
 * Sección "Configuración de Plataforma" exclusiva del Administrador:
 * - Editor amplio de Términos y Condiciones (texto / Markdown con vista previa).
 * - Gestor de enlaces y visibilidad de las Redes Sociales oficiales de TikSync.
 */
export function AdminPlatformPanel() {
  const pushToast = useTikSyncStore((s) => s.pushToast);
  const loadPlatformConfig = useTikSyncStore((s) => s.loadPlatformConfig);

  const [terms, setTerms] = useState('');
  const [termsUpdatedAt, setTermsUpdatedAt] = useState<string | null>(null);
  const [socialLinks, setSocialLinks] = useState<SocialLinkItem[]>(DEFAULT_SOCIAL_LINKS);

  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [editorTab, setEditorTab] = useState<'edit' | 'preview'>('edit');

  const fetchConfig = async (): Promise<void> => {
    setIsLoading(true);
    try {
      const cfg = await api.adminGetPlatformConfig();
      setTerms(cfg.termsAndConditions);
      setTermsUpdatedAt(cfg.termsUpdatedAt);
      setSocialLinks(cfg.socialLinks);
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'No se pudo cargar la configuración global de la plataforma.';
      pushToast('error', msg);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void fetchConfig();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const updateSocialField = <K extends keyof SocialLinkItem>(
    index: number,
    field: K,
    value: SocialLinkItem[K],
  ): void => {
    setSocialLinks((prev) =>
      prev.map((item, idx) => (idx === index ? { ...item, [field]: value } : item)),
    );
  };

  const handleSave = async (e: FormEvent): Promise<void> => {
    e.preventDefault();
    setIsSaving(true);
    try {
      const updated = await api.adminUpdatePlatformConfig({
        termsAndConditions: terms,
        socialLinks,
      });
      setTerms(updated.termsAndConditions);
      setTermsUpdatedAt(updated.termsUpdatedAt);
      setSocialLinks(updated.socialLinks);
      await loadPlatformConfig();
      pushToast('success', 'Configuración de plataforma guardada y publicada en tiempo real.');
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'No se pudo guardar la configuración de plataforma.';
      pushToast('error', msg);
    } finally {
      setIsSaving(false);
    }
  };

  if (isLoading) {
    return (
      <div className="flex h-64 items-center justify-center text-zinc-400">
        <Loader2 className="h-7 w-7 animate-spin text-fuchsia-400" />
      </div>
    );
  }

  return (
    <form onSubmit={(e) => void handleSave(e)} className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-white">
            Configuración de Plataforma
          </h2>
          <p className="mt-0.5 text-sm text-zinc-400">
            Administra los Términos y Condiciones legales mostrados en el registro y las redes
            sociales oficiales visibles en el menú lateral de TikSync.
          </p>
        </div>

        <button
          type="submit"
          disabled={isSaving}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 via-violet-600 to-fuchsia-600 px-5 py-2.5 text-xs font-bold text-white shadow-lg shadow-fuchsia-600/20 transition hover:brightness-110 disabled:opacity-50"
        >
          {isSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          Guardar Configuración
        </button>
      </div>

      {/* 1. Editor de Términos y Condiciones */}
      <section className="space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-fuchsia-500/15 text-fuchsia-300">
              <FileText className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-white">Términos y Condiciones</h3>
              <p className="flex items-center gap-1.5 text-xs text-zinc-400">
                <Clock className="h-3.5 w-3.5 text-zinc-500" />
                {termsUpdatedAt
                  ? `Última actualización: ${new Date(termsUpdatedAt).toLocaleString('es-ES')}`
                  : 'Sin fecha registrada'}
              </p>
            </div>
          </div>

          <div className="inline-flex rounded-xl border border-zinc-800 bg-zinc-950 p-1 text-xs">
            <button
              type="button"
              onClick={() => setEditorTab('edit')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold transition ${
                editorTab === 'edit'
                  ? 'bg-fuchsia-500/20 text-fuchsia-200'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Pencil className="h-3.5 w-3.5" />
              Editor (Markdown)
            </button>
            <button
              type="button"
              onClick={() => setEditorTab('preview')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold transition ${
                editorTab === 'preview'
                  ? 'bg-cyan-500/20 text-cyan-200'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Eye className="h-3.5 w-3.5" />
              Vista Previa
            </button>
          </div>
        </div>

        {editorTab === 'edit' ? (
          <div className="space-y-1.5">
            <textarea
              required
              minLength={10}
              rows={14}
              value={terms}
              onChange={(e) => setTerms(e.target.value)}
              placeholder="# Términos y Condiciones de Uso de TikSync..."
              className="w-full rounded-xl border border-zinc-800 bg-zinc-950 p-4 font-mono text-xs leading-relaxed text-zinc-100 placeholder:text-zinc-600 focus:border-fuchsia-500 focus:outline-none"
            />
            <p className="text-[11px] text-zinc-500">
              Admite encabezados Markdown (<code>#</code>, <code>##</code>, <code>###</code>),
              listas con guiones (<code>-</code>) y negritas. Los nuevos usuarios deberán aceptar
              este texto al registrarse.
            </p>
          </div>
        ) : (
          <div className="max-h-96 space-y-2.5 overflow-y-auto rounded-xl border border-zinc-800 bg-zinc-950/80 p-5 text-sm leading-relaxed text-zinc-300">
            {terms.split('\n').map((line, idx) => {
              const trimmed = line.trim();
              if (!trimmed) return <div key={idx} className="h-1.5" />;
              if (trimmed.startsWith('### ')) {
                return (
                  <h5 key={idx} className="pt-2 text-sm font-bold text-cyan-300">
                    {trimmed.slice(4)}
                  </h5>
                );
              }
              if (trimmed.startsWith('## ')) {
                return (
                  <h4 key={idx} className="pt-3 text-base font-bold text-white">
                    {trimmed.slice(3)}
                  </h4>
                );
              }
              if (trimmed.startsWith('# ')) {
                return (
                  <h3 key={idx} className="text-lg font-extrabold text-white">
                    {trimmed.slice(2)}
                  </h3>
                );
              }
              if (trimmed.startsWith('- ')) {
                return (
                  <p
                    key={idx}
                    className="pl-4 before:mr-2 before:text-fuchsia-400 before:content-['•']"
                  >
                    {trimmed.slice(2).replace(/\*\*(.*?)\*\*/g, '$1')}
                  </p>
                );
              }
              return <p key={idx}>{trimmed.replace(/\*\*(.*?)\*\*/g, '$1')}</p>;
            })}
          </div>
        )}
      </section>

      {/* 2. Gestión de Redes Sociales Oficiales */}
      <section className="space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-6">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-cyan-500/15 text-cyan-300">
            <Share2 className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-white">Redes Sociales Oficiales de TikSync</h3>
            <p className="text-xs text-zinc-400">
              Configura las URLs oficiales mostradas al pie del menú lateral. Si una red está activa
              sin enlace, puedes decidir si ocultarla o mostrarla como &quot;Próximamente&quot;.
            </p>
          </div>
        </div>

        <div className="space-y-3">
          {socialLinks.map((item, idx) => (
            <div
              key={item.key}
              className={`grid gap-3 rounded-xl border p-4 transition sm:grid-cols-12 sm:items-center ${
                item.isActive
                  ? 'border-zinc-800 bg-zinc-950/80'
                  : 'border-zinc-800/50 bg-zinc-950/35 opacity-65'
              }`}
            >
              <div className="flex items-center gap-2.5 sm:col-span-3">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-zinc-900 text-cyan-300">
                  <Globe className="h-4 w-4" />
                </div>
                <div>
                  <p className="text-sm font-bold text-white">{item.label}</p>
                  <p className="font-mono text-[10px] text-zinc-500">{item.key}</p>
                </div>
              </div>

              <div className="relative sm:col-span-5">
                <Link2 className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
                <input
                  type="url"
                  value={item.url}
                  onChange={(e) => updateSocialField(idx, 'url', e.target.value)}
                  placeholder={`https://${item.key === 'x' ? 'x.com' : `${item.key}.com`}/tiksync`}
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-900 py-2 pr-3 pl-8 text-xs text-zinc-100 placeholder:text-zinc-600 focus:border-cyan-400 focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap items-center justify-end gap-4 sm:col-span-4">
                <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-zinc-300">
                  <input
                    type="checkbox"
                    checked={item.showComingSoon}
                    onChange={(e) => updateSocialField(idx, 'showComingSoon', e.target.checked)}
                    className="h-3.5 w-3.5 rounded accent-cyan-400"
                  />
                  Próximamente
                </label>

                <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-semibold text-zinc-200">
                  <input
                    type="checkbox"
                    checked={item.isActive}
                    onChange={(e) => updateSocialField(idx, 'isActive', e.target.checked)}
                    className="h-4 w-4 rounded accent-fuchsia-500"
                  />
                  Activa
                </label>
              </div>
            </div>
          ))}
        </div>
      </section>
    </form>
  );
}
