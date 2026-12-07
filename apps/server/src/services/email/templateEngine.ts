/**
 * Motor de renderizado de plantillas de correo de TikSync.
 * Reemplaza variables con sintaxis `{{variable}}`, protege contra inyección HTML
 * y genera automáticamente la versión de texto plano de respaldo.
 */

export type TemplateVariablesMap = Record<string, string | number | null | undefined>;

export function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function formatUsd(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `$${safe.toFixed(2)} USD`;
}

export function formatDateLongEs(date: Date): string {
  return date.toLocaleDateString('es-ES', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
}

export function formatReceiptNumber(subscriptionId: string, createdAt: Date): string {
  const y = createdAt.getFullYear();
  const m = String(createdAt.getMonth() + 1).padStart(2, '0');
  const d = String(createdAt.getDate()).padStart(2, '0');
  const suffix = subscriptionId.replace(/-/g, '').slice(0, 8).toUpperCase();
  return `TS-${y}${m}${d}-${suffix}`;
}

/**
 * Reemplaza todas las ocurrencias de `{{clave}}` dentro de una cadena.
 * - Para asuntos (`escapeValues = false`): limpia saltos de línea para evitar header injection.
 * - Para HTML (`escapeValues = true`): escapa caracteres especiales HTML.
 */
export function renderTemplateString(
  template: string,
  variables: TemplateVariablesMap,
  options?: { escapeValues?: boolean },
): string {
  const shouldEscape = options?.escapeValues ?? false;

  const rendered = template.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (match, rawKey: string) => {
    if (!(rawKey in variables)) {
      return match;
    }
    const rawValue = variables[rawKey];
    const strValue = rawValue === null || rawValue === undefined ? '' : String(rawValue);
    return shouldEscape ? escapeHtml(strValue) : strValue.replace(/[\r\n]+/g, ' ');
  });

  return rendered;
}

/**
 * Convierte el HTML renderizado de un correo en texto plano legible como respaldo (`text`).
 */
export function htmlToPlainText(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|tr|h1|h2|h3|h4|h5|h6|li)>/gi, '\n')
    .replace(/<\/td>/gi, '  ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
