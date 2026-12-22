export const SITE_ORIGIN = 'https://apptiksync.com';

export const DEFAULT_SEO_ES = {
  title: 'TikSync | Juegos Interactivos para TikTok Live (Web y Roblox)',
  description:
    'Conecta los regalos y comentarios de tu TikTok Live con juegos interactivos web y de Roblox en tiempo real. Juega desde el navegador sin instalar nada.',
  canonical: `${SITE_ORIGIN}/`,
  ogImage: `${SITE_ORIGIN}/og-image.png`,
} as const;

export const DEFAULT_SEO_EN = {
  title: 'TikSync | Interactive Games for TikTok Live (Web & Roblox)',
  description:
    'Connect TikTok Live gifts and comments with interactive web and Roblox games in real time. Play directly in your browser with zero downloads.',
  canonical: `${SITE_ORIGIN}/`,
  ogImage: `${SITE_ORIGIN}/og-image.png`,
} as const;

export interface PageSeoOptions {
  title: string;
  description: string;
  canonical?: string;
  ogImage?: string;
  robots?: string;
}

function upsertMetaTag(attrName: 'name' | 'property', attrValue: string, content: string): void {
  if (typeof document === 'undefined') return;
  let meta = document.head.querySelector<HTMLMetaElement>(`meta[${attrName}="${attrValue}"]`);
  if (!meta) {
    meta = document.createElement('meta');
    meta.setAttribute(attrName, attrValue);
    document.head.appendChild(meta);
  }
  meta.setAttribute('content', content);
}

function upsertCanonical(href: string): void {
  if (typeof document === 'undefined') return;
  let link = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!link) {
    link = document.createElement('link');
    link.setAttribute('rel', 'canonical');
    document.head.appendChild(link);
  }
  link.setAttribute('href', href);
}

/**
 * Actualiza dinámicamente `<title>`, meta description, canonical, Open Graph, Twitter y robots.
 */
export function applyPageSeo(options: PageSeoOptions): void {
  if (typeof document === 'undefined') return;

  const canonical = options.canonical || DEFAULT_SEO_ES.canonical;
  const ogImage = options.ogImage || DEFAULT_SEO_ES.ogImage;

  document.title = options.title;
  upsertMetaTag('name', 'description', options.description);
  upsertCanonical(canonical);

  upsertMetaTag('property', 'og:title', options.title);
  upsertMetaTag('property', 'og:description', options.description);
  upsertMetaTag('property', 'og:url', canonical);
  upsertMetaTag('property', 'og:image', ogImage);

  upsertMetaTag('name', 'twitter:title', options.title);
  upsertMetaTag('name', 'twitter:description', options.description);
  upsertMetaTag('name', 'twitter:image', ogImage);

  if (options.robots) {
    upsertMetaTag('name', 'robots', options.robots);
  } else {
    upsertMetaTag('name', 'robots', 'index, follow');
  }
}

/**
 * Restaura los metadatos principales de la Landing Page de TikSync.
 */
export function restoreDefaultSeo(lang: 'es' | 'en' = 'es'): void {
  const base = lang === 'en' ? DEFAULT_SEO_EN : DEFAULT_SEO_ES;
  applyPageSeo({
    title: base.title,
    description: base.description,
    canonical: base.canonical,
    ogImage: base.ogImage,
    robots: 'index, follow',
  });
}

/**
 * Inyecta o elimina un bloque JSON-LD estructurado identificado por `id`.
 */
export function setJsonLd(id: string, payload: Record<string, unknown> | null): void {
  if (typeof document === 'undefined') return;
  const selector = `script[type="application/ld+json"][data-tiksync-jsonld="${id}"]`;
  const existing = document.head.querySelector<HTMLScriptElement>(selector);

  if (!payload) {
    existing?.remove();
    return;
  }

  const script = existing ?? document.createElement('script');
  script.type = 'application/ld+json';
  script.setAttribute('data-tiksync-jsonld', id);
  script.textContent = JSON.stringify(payload);
  if (!existing) {
    document.head.appendChild(script);
  }
}
