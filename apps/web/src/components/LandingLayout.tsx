import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { SocialLinkItem, SocialPlatformKey } from '@tiksync/shared';
import {
  FileText,
  LayoutDashboard,
  LogIn,
  Menu,
  Shield,
  UserPlus,
  X,
} from 'lucide-react';
import { useTranslation } from '../i18n';
import { useTikSyncStore } from '../store/useTikSyncStore';
import { Logo } from './Logo';
import { PreferencesControls } from './PreferencesControls';
import { TermsModal } from './TermsModal';

function FooterSocialIcon({ platform }: { platform: SocialPlatformKey }) {
  switch (platform) {
    case 'tiktok':
      return (
        <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current" aria-hidden="true">
          <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64 2.93 2.93 0 0 1 .88.13V9.4a6.84 6.84 0 0 0-1-.05A6.33 6.33 0 0 0 5 20.1a6.34 6.34 0 0 0 10.86-4.43v-7a8.16 8.16 0 0 0 4.77 1.52v-3.4a4.85 4.85 0 0 1-1-.1z" />
        </svg>
      );
    case 'discord':
      return (
        <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current" aria-hidden="true">
          <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994.021-.041.001-.09-.041-.106a13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.028zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z" />
        </svg>
      );
    case 'youtube':
      return (
        <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current" aria-hidden="true">
          <path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z" />
        </svg>
      );
    case 'instagram':
      return (
        <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current" aria-hidden="true">
          <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838c-3.403 0-6.162 2.759-6.162 6.162s2.759 6.163 6.162 6.163 6.162-2.759 6.162-6.163c0-3.403-2.759-6.162-6.162-6.162zm0 10.162c-2.209 0-4-1.79-4-4 0-2.209 1.791-4 4-4s4 1.791 4 4c0 2.21-1.791 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z" />
        </svg>
      );
    case 'x':
      return (
        <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current" aria-hidden="true">
          <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
        </svg>
      );
  }
}

export function LandingNavbar() {
  const { tr } = useTranslation();
  const user = useTikSyncStore((s) => s.user);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const panelHref = user?.role === 'ADMIN' ? '/admin' : '/dashboard';

  const navLinks = [
    { href: '/#juegos', label: tr('Juegos', 'Games') },
    { href: '/#como-funciona', label: tr('Cómo funciona', 'How it works') },
    { href: '/#planes', label: tr('Planes', 'Pricing') },
    { href: '/#faq', label: tr('Preguntas', 'FAQ') },
  ];

  return (
    <header className="sticky top-0 z-40 border-b border-zinc-800/80 bg-zinc-950/85 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
        <Link
          to="/"
          aria-label="TikSync"
          className="inline-flex shrink-0 items-center rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
        >
          <Logo size="sm" />
        </Link>

        {/* Navegación principal desktop */}
        <nav
          aria-label={tr('Navegación principal', 'Main navigation')}
          className="hidden items-center gap-1 lg:flex"
        >
          {navLinks.map((item) => (
            <a
              key={item.href}
              href={item.href}
              className="rounded-xl px-3.5 py-2 text-xs font-semibold text-zinc-300 transition hover:bg-zinc-900 hover:text-white"
            >
              {item.label}
            </a>
          ))}
        </nav>

        {/* Controles derecha: Tema, Idioma + Login / Registro / Ir al Panel */}
        <div className="flex items-center gap-2 sm:gap-2.5">
          <PreferencesControls compact className="hidden sm:inline-flex" />

          {user ? (
            <div className="flex items-center gap-2">
              {user.role === 'ADMIN' && (
                <Link
                  to="/admin"
                  className="hidden items-center gap-1.5 rounded-xl border border-fuchsia-500/40 bg-fuchsia-500/15 px-3 py-2 text-xs font-semibold text-fuchsia-200 transition hover:bg-fuchsia-500/25 md:inline-flex"
                >
                  <Shield className="h-3.5 w-3.5" />
                  Admin
                </Link>
              )}
              <Link
                to="/dashboard"
                className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-cyan-500 via-violet-600 to-fuchsia-600 px-3.5 py-2 text-xs font-bold text-white shadow-lg shadow-fuchsia-950/30 transition hover:brightness-110 tiksync-on-solid"
              >
                <LayoutDashboard className="h-3.5 w-3.5" />
                <span>{tr('Ir al Panel', 'Go to Dashboard')}</span>
              </Link>
            </div>
          ) : (
            <div className="hidden items-center gap-2 sm:flex">
              <Link
                to="/login"
                className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-700/90 bg-zinc-900/90 px-3.5 py-2 text-xs font-semibold text-zinc-100 transition hover:border-cyan-400/60 hover:bg-zinc-800 hover:text-white"
              >
                <LogIn className="h-3.5 w-3.5 text-cyan-400" />
                <span>{tr('Iniciar Sesión', 'Sign In')}</span>
              </Link>
              <Link
                to="/register"
                className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-cyan-500 via-violet-600 to-fuchsia-600 px-3.5 py-2 text-xs font-bold text-white shadow-lg shadow-fuchsia-950/30 transition hover:brightness-110 tiksync-on-solid"
              >
                <UserPlus className="h-3.5 w-3.5" />
                <span>{tr('Crear Cuenta', 'Sign Up')}</span>
              </Link>
            </div>
          )}

          {/* Botón menú móvil */}
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-label={mobileMenuOpen ? tr('Cerrar menú', 'Close menu') : tr('Abrir menú', 'Open menu')}
            aria-expanded={mobileMenuOpen}
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-900/80 text-zinc-200 transition hover:bg-zinc-800 lg:hidden"
          >
            {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* Menú desplegable móvil */}
      {mobileMenuOpen && (
        <div className="border-t border-zinc-800/80 bg-zinc-950/95 px-4 py-4 backdrop-blur-xl lg:hidden">
          <nav className="flex flex-col gap-1" aria-label={tr('Menú móvil', 'Mobile navigation')}>
            {navLinks.map((item) => (
              <a
                key={item.href}
                href={item.href}
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-xl px-3 py-2.5 text-sm font-semibold text-zinc-200 transition hover:bg-zinc-900"
              >
                {item.label}
              </a>
            ))}
          </nav>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-zinc-800/80 pt-4">
            <PreferencesControls compact />

            {user ? (
              <Link
                to={panelHref}
                onClick={() => setMobileMenuOpen(false)}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-cyan-500 via-violet-600 to-fuchsia-600 px-4 py-2.5 text-xs font-bold text-white tiksync-on-solid"
              >
                <LayoutDashboard className="h-3.5 w-3.5" />
                {tr('Ir al Panel', 'Go to Dashboard')}
              </Link>
            ) : (
              <div className="flex w-full gap-2 sm:w-auto">
                <Link
                  to="/login"
                  onClick={() => setMobileMenuOpen(false)}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-900 px-3.5 py-2.5 text-xs font-semibold text-zinc-100"
                >
                  <LogIn className="h-3.5 w-3.5 text-cyan-400" />
                  {tr('Iniciar Sesión', 'Sign In')}
                </Link>
                <Link
                  to="/register"
                  onClick={() => setMobileMenuOpen(false)}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-cyan-500 via-violet-600 to-fuchsia-600 px-3.5 py-2.5 text-xs font-bold text-white tiksync-on-solid"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  {tr('Crear Cuenta', 'Sign Up')}
                </Link>
              </div>
            )}
          </div>
        </div>
      )}
    </header>
  );
}

interface LandingFooterProps {
  socialLinks: SocialLinkItem[];
}

export function LandingFooter({ socialLinks }: LandingFooterProps) {
  const { tr } = useTranslation();
  const [termsOpen, setTermsOpen] = useState(false);

  const visibleSocials = socialLinks.filter(
    (item) => item.isActive && (item.url.trim().length > 0 || item.showComingSoon),
  );

  return (
    <footer className="border-t border-zinc-800/80 bg-zinc-950/90">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid gap-10 md:grid-cols-2 lg:grid-cols-4">
          {/* Marca */}
          <div className="space-y-4 lg:col-span-2">
            <Link to="/" className="inline-flex items-center">
              <Logo size="md" />
            </Link>
            <p className="max-w-md text-sm leading-relaxed text-zinc-400">
              {tr(
                'Plataforma SaaS interactiva para conectar regalos, likes y comentarios de TikTok Live con juegos web instantáneos y experiencias de Roblox en tiempo real.',
                'Interactive SaaS platform connecting TikTok Live gifts, likes, and comments with instant browser games and Roblox experiences in real time.',
              )}
            </p>

            {visibleSocials.length > 0 && (
              <div className="flex flex-wrap gap-2 pt-1">
                {visibleSocials.map((item) =>
                  item.url.trim().length > 0 ? (
                    <a
                      key={item.key}
                      href={item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={item.label}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900/80 px-3 py-1.5 text-xs font-medium text-zinc-300 transition hover:border-cyan-400/50 hover:text-white"
                    >
                      <FooterSocialIcon platform={item.key} />
                      <span>{item.label}</span>
                    </a>
                  ) : (
                    <span
                      key={item.key}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-800/60 bg-zinc-900/40 px-3 py-1.5 text-xs text-zinc-500"
                    >
                      <FooterSocialIcon platform={item.key} />
                      <span>{item.label}</span>
                      <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-[9px] font-bold uppercase text-zinc-400">
                        {tr('Pronto', 'Soon')}
                      </span>
                    </span>
                  ),
                )}
              </div>
            )}
          </div>

          {/* Enlaces rápidos */}
          <div className="space-y-3">
            <h3 className="text-xs font-bold tracking-wider text-zinc-200 uppercase">
              {tr('Explorar', 'Explore')}
            </h3>
            <ul className="space-y-2 text-sm text-zinc-400">
              <li>
                <a href="/#juegos" className="transition hover:text-cyan-300">
                  {tr('Catálogo de Juegos', 'Games Catalog')}
                </a>
              </li>
              <li>
                <a href="/#como-funciona" className="transition hover:text-cyan-300">
                  {tr('Cómo Funciona', 'How It Works')}
                </a>
              </li>
              <li>
                <a href="/#planes" className="transition hover:text-cyan-300">
                  {tr('Planes y Precios', 'Plans & Pricing')}
                </a>
              </li>
              <li>
                <a href="/#faq" className="transition hover:text-cyan-300">
                  {tr('Preguntas Frecuentes', 'FAQ')}
                </a>
              </li>
            </ul>
          </div>

          {/* Cuenta y Legal */}
          <div className="space-y-3">
            <h3 className="text-xs font-bold tracking-wider text-zinc-200 uppercase">
              {tr('Plataforma y Legal', 'Platform & Legal')}
            </h3>
            <ul className="space-y-2 text-sm text-zinc-400">
              <li>
                <Link to="/login" className="transition hover:text-cyan-300">
                  {tr('Iniciar Sesión', 'Sign In')}
                </Link>
              </li>
              <li>
                <Link to="/register" className="transition hover:text-cyan-300">
                  {tr('Crear Cuenta Gratis', 'Create Free Account')}
                </Link>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => setTermsOpen(true)}
                  className="inline-flex items-center gap-1.5 text-left transition hover:text-fuchsia-300"
                >
                  <FileText className="h-3.5 w-3.5" />
                  <span>{tr('Términos y Condiciones', 'Terms & Conditions')}</span>
                </button>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-10 flex flex-col items-center justify-between gap-3 border-t border-zinc-800/80 pt-6 text-xs text-zinc-500 sm:flex-row">
          <p>© {new Date().getFullYear()} TikSync. {tr('Todos los derechos reservados.', 'All rights reserved.')}</p>
          <p className="text-center sm:text-right">
            {tr(
              'TikSync es una plataforma independiente no afiliada ni patrocinada por TikTok ni Roblox Corporation.',
              'TikSync is an independent platform not affiliated with or endorsed by TikTok or Roblox Corporation.',
            )}
          </p>
        </div>
      </div>

      <TermsModal isOpen={termsOpen} onClose={() => setTermsOpen(false)} />
    </footer>
  );
}
