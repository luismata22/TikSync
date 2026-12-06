import type { EmailTemplate } from '@prisma/client';
import {
  EMAIL_TEMPLATE_KEYS,
  EmailTemplateKeySchema,
  type EmailTemplateDto,
  type EmailTemplateKey,
  type UpdateEmailTemplateInput,
} from '@tiksync/shared';
import { prisma } from '../../db/prisma.js';
import { AppError } from '../../utils/errors.js';
import {
  DEFAULT_EMAIL_TEMPLATES,
  getDefaultEmailTemplateDefinition,
} from './defaultTemplates.js';

function parseAvailableVariables(raw: string): string[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.filter((item): item is string => typeof item === 'string');
    }
    return [];
  } catch {
    return [];
  }
}

export function serializeEmailTemplate(record: EmailTemplate): EmailTemplateDto {
  const keyParsed = EmailTemplateKeySchema.safeParse(record.key);
  const key: EmailTemplateKey = keyParsed.success ? keyParsed.data : 'VERIFICATION';

  return {
    id: record.id,
    key,
    name: record.name,
    description: record.description,
    isActive: record.isActive,
    subject: record.subject,
    bodyHtml: record.bodyHtml,
    defaultSubject: record.defaultSubject,
    defaultBodyHtml: record.defaultBodyHtml,
    availableVariables: parseAvailableVariables(record.availableVariables),
    updatedAt: record.updatedAt.toISOString(),
  };
}

/**
 * Servicio CRUD y de restauración para las 10 plantillas editables de correo (`EmailTemplate`).
 */
class EmailTemplateService {
  /**
   * Garantiza que las 10 plantillas existan en base de datos sin sobrescribir
   * ediciones personalizadas (`subject`, `bodyHtml`, `isActive`) hechas por el Admin.
   */
  public async ensureDefaultTemplates(): Promise<void> {
    for (const def of DEFAULT_EMAIL_TEMPLATES) {
      await prisma.emailTemplate.upsert({
        where: { key: def.key },
        update: {
          name: def.name,
          description: def.description,
          defaultSubject: def.defaultSubject,
          defaultBodyHtml: def.defaultBodyHtml,
          availableVariables: JSON.stringify(def.availableVariables),
        },
        create: {
          key: def.key,
          name: def.name,
          description: def.description,
          isActive: true,
          subject: def.defaultSubject,
          bodyHtml: def.defaultBodyHtml,
          defaultSubject: def.defaultSubject,
          defaultBodyHtml: def.defaultBodyHtml,
          availableVariables: JSON.stringify(def.availableVariables),
        },
      });
    }
  }

  /**
   * Obtiene una plantilla por clave, creándola desde los valores por defecto si aún no existe.
   */
  public async getRecordByKey(key: EmailTemplateKey): Promise<EmailTemplate> {
    const existing = await prisma.emailTemplate.findUnique({ where: { key } });
    if (existing) {
      return existing;
    }

    const def = getDefaultEmailTemplateDefinition(key);
    return prisma.emailTemplate.upsert({
      where: { key: def.key },
      update: {},
      create: {
        key: def.key,
        name: def.name,
        description: def.description,
        isActive: true,
        subject: def.defaultSubject,
        bodyHtml: def.defaultBodyHtml,
        defaultSubject: def.defaultSubject,
        defaultBodyHtml: def.defaultBodyHtml,
        availableVariables: JSON.stringify(def.availableVariables),
      },
    });
  }

  /**
   * Lista las 10 plantillas oficiales en orden consistente para el panel de Administración.
   */
  public async listTemplates(): Promise<EmailTemplateDto[]> {
    const count = await prisma.emailTemplate.count();
    if (count < DEFAULT_EMAIL_TEMPLATES.length) {
      await this.ensureDefaultTemplates();
    }

    const records = await prisma.emailTemplate.findMany();
    const byKey = new Map(records.map((r) => [r.key, r]));

    const ordered: EmailTemplateDto[] = [];
    for (const key of EMAIL_TEMPLATE_KEYS) {
      const rec = byKey.get(key) ?? (await this.getRecordByKey(key));
      ordered.push(serializeEmailTemplate(rec));
    }
    return ordered;
  }

  /**
   * Actualiza estado (`isActive`), asunto (`subject`) y/o cuerpo HTML (`bodyHtml`) de una plantilla.
   */
  public async updateTemplate(
    rawKey: string,
    input: UpdateEmailTemplateInput,
  ): Promise<EmailTemplateDto> {
    const parsedKey = EmailTemplateKeySchema.safeParse(rawKey);
    if (!parsedKey.success) {
      throw new AppError(404, 'Plantilla de correo no encontrada.', 'EMAIL_TEMPLATE_NOT_FOUND');
    }

    const existing = await this.getRecordByKey(parsedKey.data);

    const updated = await prisma.emailTemplate.update({
      where: { id: existing.id },
      data: {
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        ...(input.subject !== undefined ? { subject: input.subject } : {}),
        ...(input.bodyHtml !== undefined ? { bodyHtml: input.bodyHtml } : {}),
      },
    });

    return serializeEmailTemplate(updated);
  }

  /**
   * Restaura `subject` y `bodyHtml` a los valores originales (`defaultSubject` y `defaultBodyHtml`).
   */
  public async restoreTemplate(rawKey: string): Promise<EmailTemplateDto> {
    const parsedKey = EmailTemplateKeySchema.safeParse(rawKey);
    if (!parsedKey.success) {
      throw new AppError(404, 'Plantilla de correo no encontrada.', 'EMAIL_TEMPLATE_NOT_FOUND');
    }

    const existing = await this.getRecordByKey(parsedKey.data);
    const updated = await prisma.emailTemplate.update({
      where: { id: existing.id },
      data: {
        subject: existing.defaultSubject,
        bodyHtml: existing.defaultBodyHtml,
      },
    });

    return serializeEmailTemplate(updated);
  }
}

export const emailTemplateService = new EmailTemplateService();
