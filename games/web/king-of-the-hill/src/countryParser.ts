import { ALL_COUNTRIES, getCountryByCode } from '@tiksync/shared';
import type { CountryBadge } from './types';

function normalizeWord(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const COUNTRY_ALIASES: ReadonlyArray<readonly [alias: string, code: string]> = [
  ['venezuela', 'VE'],
  ['vzla', 'VE'],
  ['venezolano', 'VE'],
  ['venezolana', 'VE'],
  ['mexico', 'MX'],
  ['mex', 'MX'],
  ['mexicano', 'MX'],
  ['mexicana', 'MX'],
  ['colombia', 'CO'],
  ['colombiano', 'CO'],
  ['colombiana', 'CO'],
  ['argentina', 'AR'],
  ['arg', 'AR'],
  ['argentino', 'AR'],
  ['argentina', 'AR'],
  ['espana', 'ES'],
  ['spain', 'ES'],
  ['espanol', 'ES'],
  ['estados unidos', 'US'],
  ['united states', 'US'],
  ['usa', 'US'],
  ['eeuu', 'US'],
  ['ee uu', 'US'],
  ['chile', 'CL'],
  ['chileno', 'CL'],
  ['chilena', 'CL'],
  ['peru', 'PE'],
  ['peruano', 'PE'],
  ['peruana', 'PE'],
  ['ecuador', 'EC'],
  ['ecuatoriano', 'EC'],
  ['brasil', 'BR'],
  ['brazil', 'BR'],
  ['republica dominicana', 'DO'],
  ['dominicana', 'DO'],
  ['dominicano', 'DO'],
  ['rd', 'DO'],
  ['puerto rico', 'PR'],
  ['boricua', 'PR'],
  ['costa rica', 'CR'],
  ['tico', 'CR'],
  ['el salvador', 'SV'],
  ['salvadoreno', 'SV'],
  ['guatemala', 'GT'],
  ['guate', 'GT'],
  ['honduras', 'HN'],
  ['catracho', 'HN'],
  ['nicaragua', 'NI'],
  ['nica', 'NI'],
  ['panama', 'PA'],
  ['bolivia', 'BO'],
  ['paraguay', 'PY'],
  ['uruguay', 'UY'],
  ['cuba', 'CU'],
  ['cubano', 'CU'],
  ['canada', 'CA'],
  ['francia', 'FR'],
  ['france', 'FR'],
  ['italia', 'IT'],
  ['italy', 'IT'],
  ['alemania', 'DE'],
  ['germany', 'DE'],
  ['portugal', 'PT'],
  ['reino unido', 'GB'],
  ['inglaterra', 'GB'],
  ['england', 'GB'],
  ['japon', 'JP'],
  ['japan', 'JP'],
  ['corea', 'KR'],
  ['korea', 'KR'],
  ['china', 'CN'],
  ['rusia', 'RU'],
  ['russia', 'RU'],
  ['australia', 'AU'],
  ['marruecos', 'MA'],
  ['morocco', 'MA'],
];

interface IndexedCountryPattern {
  normalizedName: string;
  code: string;
}

const COUNTRY_NAME_INDEX: IndexedCountryPattern[] = (() => {
  const seen = new Set<string>();
  const list: IndexedCountryPattern[] = [];

  for (const [alias, code] of COUNTRY_ALIASES) {
    const key = `${alias}|${code}`;
    if (!seen.has(key)) {
      seen.add(key);
      list.push({ normalizedName: alias, code });
    }
  }

  for (const country of ALL_COUNTRIES) {
    const norm = normalizeWord(country.name);
    if (norm.length >= 3) {
      const key = `${norm}|${country.code}`;
      if (!seen.has(key)) {
        seen.add(key);
        list.push({ normalizedName: norm, code: country.code });
      }
    }
  }

  // Ordenar más largos primero para evitar coincidencias parciales (ej. "costa rica" antes de "rica")
  list.sort((a, b) => b.normalizedName.length - a.normalizedName.length);
  return list;
})();

const REGIONAL_INDICATOR_START = 0x1f1e6;
const REGIONAL_INDICATOR_END = 0x1f1ff;

/**
 * Extrae una bandera emoji Unicode (ej. 🇻🇪, 🇲🇽, 🇦🇷) desde cualquier texto de chat.
 */
function extractFlagEmojiCountry(rawText: string): CountryBadge | null {
  const chars = Array.from(rawText);
  for (let i = 0; i < chars.length - 1; i++) {
    const cp1 = chars[i]?.codePointAt(0) ?? 0;
    const cp2 = chars[i + 1]?.codePointAt(0) ?? 0;
    if (
      cp1 >= REGIONAL_INDICATOR_START &&
      cp1 <= REGIONAL_INDICATOR_END &&
      cp2 >= REGIONAL_INDICATOR_START &&
      cp2 <= REGIONAL_INDICATOR_END
    ) {
      const iso =
        String.fromCharCode(65 + (cp1 - REGIONAL_INDICATOR_START)) +
        String.fromCharCode(65 + (cp2 - REGIONAL_INDICATOR_START));
      const found = getCountryByCode(iso);
      if (found) {
        return { code: found.code, name: found.name, flag: found.flag };
      }
    }
  }
  return null;
}

/**
 * Detecta si un comentario de TikTok Live contiene una bandera o nombre de país.
 * Evita falsos positivos con códigos cortos de 2 letras dentro de frases normales.
 */
export function parseCountryFromComment(rawComment: string): CountryBadge | null {
  if (!rawComment || !rawComment.trim()) return null;

  // 1) Bandera emoji directa (🇻🇪, 🇲🇽, 🇨🇴, etc.)
  const emojiMatch = extractFlagEmojiCountry(rawComment);
  if (emojiMatch) return emojiMatch;

  const trimmed = rawComment.trim();
  const normalized = normalizeWord(trimmed);
  if (!normalized) return null;

  // 2) Código ISO exacto de 2 letras solo si es todo el mensaje (ej. "VE", "MX", "#AR")
  if (/^[a-z]{2}$/.test(normalized)) {
    const byCode = getCountryByCode(normalized.toUpperCase());
    if (byCode) {
      return { code: byCode.code, name: byCode.name, flag: byCode.flag };
    }
  }

  // 3) Coincidencia por nombre completo o alias reconocido con límites de palabra
  const padded = ` ${normalized} `;
  for (const entry of COUNTRY_NAME_INDEX) {
    if (padded.includes(` ${entry.normalizedName} `)) {
      const country = getCountryByCode(entry.code);
      if (country) {
        return { code: country.code, name: country.name, flag: country.flag };
      }
    }
  }

  return null;
}

export const DEMO_COUNTRIES: readonly CountryBadge[] = [
  'VE',
  'MX',
  'CO',
  'AR',
  'ES',
  'CL',
  'PE',
  'EC',
  'DO',
  'US',
  'BR',
  'CR',
]
  .map((code) => getCountryByCode(code))
  .filter((c): c is NonNullable<typeof c> => Boolean(c))
  .map((c) => ({ code: c.code, name: c.name, flag: c.flag }));
