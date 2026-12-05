import {
  DEFAULT_SOCIAL_LINKS,
  SOCIAL_PLATFORM_ORDER,
  SocialLinkItemSchema,
  type PlatformPublicConfig,
  type SocialLinkItem,
  type UpdatePlatformSettingsInput,
} from '@tiksync/shared';
import { prisma } from '../db/prisma.js';

const DEFAULT_SETTING_ID = 'default';

const FALLBACK_TERMS = `# Términos y Condiciones de Uso de TikSync

Bienvenido a TikSync. Al utilizar la plataforma aceptas cumplir nuestras políticas de uso responsable y las normas de comunidad de TikTok Live y Roblox.`;

function parseSocialLinks(rawJson: string | null | undefined): SocialLinkItem[] {
  if (!rawJson) {
    return DEFAULT_SOCIAL_LINKS.map((item) => ({ ...item }));
  }

  try {
    const parsed: unknown = JSON.parse(rawJson);
    if (!Array.isArray(parsed)) {
      return DEFAULT_SOCIAL_LINKS.map((item) => ({ ...item }));
    }

    const byKey = new Map<string, SocialLinkItem>();
    for (const entry of parsed) {
      const validated = SocialLinkItemSchema.safeParse(entry);
      if (validated.success) {
        byKey.set(validated.data.key, validated.data);
      }
    }

    // Asegurar que siempre estén las 5 plataformas oficiales en orden consistente
    return SOCIAL_PLATFORM_ORDER.map((platformKey) => {
      const found = byKey.get(platformKey);
      if (found) return found;
      const fallback = DEFAULT_SOCIAL_LINKS.find((d) => d.key === platformKey);
      return fallback
        ? { ...fallback }
        : { key: platformKey, label: platformKey.toUpperCase(), url: '', isActive: false, showComingSoon: false };
    });
  } catch {
    return DEFAULT_SOCIAL_LINKS.map((item) => ({ ...item }));
  }
}

/**
 * Servicio de configuración global de la plataforma (`PlatformSetting`):
 * Gestiona Términos y Condiciones vigentes y enlaces oficiales de redes sociales.
 */
class PlatformService {
  private async ensureSettingRecord() {
    return prisma.platformSetting.upsert({
      where: { id: DEFAULT_SETTING_ID },
      update: {},
      create: {
        id: DEFAULT_SETTING_ID,
        termsAndConditions: FALLBACK_TERMS,
        termsUpdatedAt: new Date(),
        socialLinksJson: JSON.stringify(DEFAULT_SOCIAL_LINKS),
      },
    });
  }

  /**
   * Devuelve la configuración pública (Términos vigentes y redes sociales activas).
   */
  public async getPublicConfig(): Promise<PlatformPublicConfig> {
    const record = await this.ensureSettingRecord();
    const allSocials = parseSocialLinks(record.socialLinksJson);

    // En la vista pública se devuelven solo las redes activas que tengan URL o estén marcadas como "Próximamente"
    const visibleSocials = allSocials.filter(
      (link) => link.isActive && (link.url.trim().length > 0 || link.showComingSoon),
    );

    return {
      termsAndConditions: record.termsAndConditions,
      termsUpdatedAt: record.termsUpdatedAt.toISOString(),
      socialLinks: visibleSocials,
    };
  }

  /**
   * Devuelve la configuración completa para el editor del Administrador (incluyendo redes inactivas).
   */
  public async getAdminConfig(): Promise<PlatformPublicConfig> {
    const record = await this.ensureSettingRecord();
    return {
      termsAndConditions: record.termsAndConditions,
      termsUpdatedAt: record.termsUpdatedAt.toISOString(),
      socialLinks: parseSocialLinks(record.socialLinksJson),
    };
  }

  /**
   * Actualiza los Términos y Condiciones y enlaces de redes sociales desde el Panel Admin.
   */
  public async updateSettings(input: UpdatePlatformSettingsInput): Promise<PlatformPublicConfig> {
    const current = await this.ensureSettingRecord();
    const termsChanged = current.termsAndConditions.trim() !== input.termsAndConditions.trim();

    const normalizedSocials = parseSocialLinks(JSON.stringify(input.socialLinks));

    const updated = await prisma.platformSetting.update({
      where: { id: DEFAULT_SETTING_ID },
      data: {
        termsAndConditions: input.termsAndConditions,
        ...(termsChanged ? { termsUpdatedAt: new Date() } : {}),
        socialLinksJson: JSON.stringify(normalizedSocials),
      },
    });

    return {
      termsAndConditions: updated.termsAndConditions,
      termsUpdatedAt: updated.termsUpdatedAt.toISOString(),
      socialLinks: parseSocialLinks(updated.socialLinksJson),
    };
  }
}

export const platformService = new PlatformService();
