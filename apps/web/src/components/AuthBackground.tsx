import { useEffect, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { applyPageSeo, DEFAULT_SEO_EN, DEFAULT_SEO_ES, restoreDefaultSeo } from '../lib/seo';
import { useTranslation } from '../i18n';
import { Logo } from './Logo';
import { PreferencesControls } from './PreferencesControls';

interface ParticleSpec {
  left: string;
  top: string;
  size: number;
  color: string;
  duration: string;
  delay: string;
}

const PARTICLES: readonly ParticleSpec[] = [
  { left: '8%', top: '78%', size: 4, color: 'bg-cyan-400', duration: '9s', delay: '0s' },
  { left: '16%', top: '42%', size: 3, color: 'bg-fuchsia-400', duration: '11s', delay: '1.5s' },
  { left: '24%', top: '86%', size: 5, color: 'bg-violet-400', duration: '10s', delay: '2.2s' },
  { left: '34%', top: '65%', size: 3, color: 'bg-cyan-300', duration: '12s', delay: '0.8s' },
  { left: '46%', top: '88%', size: 4, color: 'bg-fuchsia-500', duration: '8.5s', delay: '3.1s' },
  { left: '58%', top: '74%', size: 3, color: 'bg-cyan-400', duration: '10.5s', delay: '1.2s' },
  { left: '68%', top: '90%', size: 5, color: 'bg-violet-400', duration: '13s', delay: '0.4s' },
  { left: '78%', top: '62%', size: 4, color: 'bg-fuchsia-400', duration: '9.5s', delay: '2.7s' },
  { left: '86%', top: '82%', size: 3, color: 'bg-cyan-300', duration: '11.5s', delay: '1.9s' },
  { left: '92%', top: '50%', size: 4, color: 'bg-violet-300', duration: '10s', delay: '3.8s' },
  { left: '12%', top: '24%', size: 3, color: 'bg-cyan-400', duration: '14s', delay: '2.5s' },
  { left: '82%', top: '28%', size: 3, color: 'bg-fuchsia-400', duration: '12.5s', delay: '0.6s' },
];

/**
 * Fondo animado cibernético/neon reutilizable para las pantallas públicas (Login, Registro y Verificación),
 * con barra superior pública que expone los selectores globales de Tema (Claro/Oscuro/Auto) e Idioma (ES/EN).
 */
export function AuthBackground({ children }: { children: ReactNode }) {
  const { language } = useTranslation();

  useEffect(() => {
    const base = language === 'en' ? DEFAULT_SEO_EN : DEFAULT_SEO_ES;
    applyPageSeo({
      title: base.title,
      description: base.description,
      canonical: base.canonical,
      robots: 'noindex, follow',
    });
    return () => {
      restoreDefaultSeo(language);
    };
  }, [language]);

  return (
    <div className="relative flex min-h-screen flex-col overflow-hidden bg-zinc-950 text-zinc-100">
      {/* Barra superior pública con selectores globales de Tema e Idioma */}
      <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center justify-between gap-3 border-b border-zinc-800/70 bg-zinc-950/80 px-4 backdrop-blur-md sm:px-6">
        <Link to="/" aria-label="TikSync" className="inline-flex items-center">
          <Logo size="sm" />
        </Link>
        <PreferencesControls />
      </header>

      {/* Grid cibernético animado */}
      <div
        aria-hidden="true"
        className="tiksync-cyber-grid pointer-events-none absolute inset-0 opacity-60 [mask-image:radial-gradient(ellipse_at_center,black_30%,transparent_80%)]"
      />

      {/* Gradientes neon flotantes */}
      <div
        aria-hidden="true"
        className="tiksync-orb-1 pointer-events-none absolute -top-32 -left-24 h-96 w-96 rounded-full bg-cyan-500/20 blur-[120px] dark:bg-cyan-500/20"
      />
      <div
        aria-hidden="true"
        className="tiksync-orb-2 pointer-events-none absolute -right-24 -bottom-32 h-[28rem] w-[28rem] rounded-full bg-fuchsia-600/20 blur-[130px] dark:bg-fuchsia-600/20"
      />
      <div
        aria-hidden="true"
        className="tiksync-orb-3 pointer-events-none absolute top-1/2 left-1/2 h-80 w-80 -translate-x-1/2 -translate-y-1/2 rounded-full bg-violet-600/15 blur-[110px]"
      />

      {/* Partículas luminosas flotantes */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        {PARTICLES.map((p, idx) => (
          <span
            key={idx}
            className={`tiksync-particle absolute rounded-full ${p.color} shadow-[0_0_12px_currentColor]`}
            style={{
              left: p.left,
              top: p.top,
              width: `${p.size}px`,
              height: `${p.size}px`,
              animationDuration: p.duration,
              animationDelay: p.delay,
            }}
          />
        ))}
      </div>

      {/* Contenido en primer plano */}
      <main className="relative z-10 flex flex-1 items-center justify-center px-4 py-8">
        <div className="w-full">{children}</div>
      </main>
    </div>
  );
}
