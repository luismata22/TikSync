import nodemailer, { type Transporter } from 'nodemailer';
import {
  EMAIL_TEMPLATE_SAMPLE_VARIABLES,
  EmailTemplateKeySchema,
  type EmailTemplateKey,
} from '@tiksync/shared';
import { env } from '../../config/env.js';
import { AppError } from '../../utils/errors.js';
import { platformService, type RuntimeSmtpConfig } from '../platformService.js';
import { buildSmtpDiagnosticEmail } from './defaultTemplates.js';
import { emailTemplateService } from './emailTemplateService.js';
import {
  htmlToPlainText,
  renderTemplateString,
  type TemplateVariablesMap,
} from './templateEngine.js';

export type EmailDeliveryStatus = 'smtp' | 'console' | 'disabled' | 'skipped';

export interface SendTemplatedEmailResult {
  deliveredVia: EmailDeliveryStatus;
  subject: string;
}

function buildTransporter(config: RuntimeSmtpConfig): Transporter | null {
  if (!config.isConfigured) {
    return null;
  }

  return nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.secure,
    auth: {
      user: config.user,
      pass: config.pass,
    },
  });
}

function logConsoleFallback(params: {
  templateKey: EmailTemplateKey;
  to: string;
  subject: string;
  variables: TemplateVariablesMap;
  reason: string;
}): void {
  console.log('\n==============================================================');
  console.log(`  [TikSync Email] ${params.templateKey} — ${params.reason}`);
  console.log(`  Para    : ${params.to}`);
  console.log(`  Asunto  : ${params.subject}`);
  if (params.variables['code']) {
    console.log(`  CÓDIGO  : ${String(params.variables['code'])}`);
  }
  if (params.variables['planName']) {
    console.log(`  Plan    : ${String(params.variables['planName'])}`);
  }
  if (params.variables['amount']) {
    console.log(`  Monto   : ${String(params.variables['amount'])}`);
  }
  if (params.variables['daysLeft']) {
    console.log(`  Días    : ${String(params.variables['daysLeft'])} restante(s)`);
  }
  if (params.variables['trialDays']) {
    console.log(`  Prueba  : ${String(params.variables['trialDays'])} día(s)`);
  }
  if (params.variables['expiresAt']) {
    console.log(`  Vence   : ${String(params.variables['expiresAt'])}`);
  }
  if (params.variables['loginUrl']) {
    console.log(`  Acceso  : ${String(params.variables['loginUrl'])}`);
  }
  if (params.variables['deletedAt']) {
    console.log(`  Baja    : ${String(params.variables['deletedAt'])}`);
  }
  console.log('==============================================================\n');
}

/**
 * Función centralizada y unificada para enviar correos basados en `EmailTemplate`.
 *
 * 1. Busca la plantilla en base de datos por `templateKey`.
 * 2. Si `isActive === false`, no envía ningún correo, registra log informativo y retorna éxito.
 * 3. Reemplaza todas las etiquetas `{{variable}}` en `subject` y `bodyHtml`.
 * 4. Envía mediante la configuración SMTP dinámica de `PlatformSetting` (o respaldo consola en dev).
 */
export async function sendTemplatedEmail(
  templateKey: EmailTemplateKey,
  to: string,
  variables: TemplateVariablesMap,
): Promise<SendTemplatedEmailResult> {
  const template = await emailTemplateService.getRecordByKey(templateKey);

  if (!template.isActive) {
    console.log(
      `[TikSync Email] Plantilla "${templateKey}" desactivada por el administrador; se omite envío a ${to}.`,
    );
    return {
      deliveredVia: 'disabled',
      subject: template.subject,
    };
  }

  const renderedSubject = renderTemplateString(template.subject, variables, {
    escapeValues: false,
  });
  const renderedHtml = renderTemplateString(template.bodyHtml, variables, {
    escapeValues: true,
  });
  const renderedText = htmlToPlainText(renderedHtml);

  const config = await platformService.getRuntimeSmtpConfig();
  const transporter = buildTransporter(config);

  if (!transporter) {
    logConsoleFallback({
      templateKey,
      to,
      subject: renderedSubject,
      variables,
      reason: 'SMTP no configurado (Modo Desarrollo)',
    });
    return {
      deliveredVia: 'console',
      subject: renderedSubject,
    };
  }

  try {
    await transporter.sendMail({
      from: config.from,
      to,
      subject: renderedSubject,
      text: renderedText,
      html: renderedHtml,
    });
    return {
      deliveredVia: 'smtp',
      subject: renderedSubject,
    };
  } catch (error: unknown) {
    console.error(
      `[TikSync Email] Error enviando plantilla "${templateKey}" vía SMTP a ${to}:`,
      error,
    );
    logConsoleFallback({
      templateKey,
      to,
      subject: renderedSubject,
      variables,
      reason: 'Respaldo en consola tras fallo SMTP',
    });
    return {
      deliveredVia: 'console',
      subject: renderedSubject,
    };
  }
}

/**
 * Envía un correo de prueba real para una plantilla específica usando datos ficticios de ejemplo.
 * Permite probar incluso un borrador (`subject` / `bodyHtml`) antes de guardarlo.
 */
export async function sendTemplateTestEmail(params: {
  rawKey: string;
  to: string;
  subjectOverride?: string;
  bodyHtmlOverride?: string;
}): Promise<{ to: string; key: EmailTemplateKey; source: 'database' | 'env' }> {
  const parsedKey = EmailTemplateKeySchema.safeParse(params.rawKey);
  if (!parsedKey.success) {
    throw new AppError(404, 'Plantilla de correo no encontrada.', 'EMAIL_TEMPLATE_NOT_FOUND');
  }

  const config = await platformService.getRuntimeSmtpConfig();
  const transporter = buildTransporter(config);
  if (!transporter || config.source === 'none') {
    throw new AppError(
      400,
      'La configuración SMTP está incompleta. Guarda Host, Usuario y Contraseña SMTP antes de enviar pruebas de plantillas.',
      'SMTP_NOT_CONFIGURED',
    );
  }

  const template = await emailTemplateService.getRecordByKey(parsedKey.data);
  const sampleVars: Record<string, string> = {
    ...EMAIL_TEMPLATE_SAMPLE_VARIABLES[parsedKey.data],
    ...(parsedKey.data === 'WELCOME' ? { loginUrl: `${env.frontendUrl}/login` } : {}),
  };

  const subjectSource = params.subjectOverride?.trim() || template.subject;
  const bodySource = params.bodyHtmlOverride?.trim() || template.bodyHtml;

  const renderedSubject = `[PRUEBA] ${renderTemplateString(subjectSource, sampleVars, {
    escapeValues: false,
  })}`;
  const renderedHtml = renderTemplateString(bodySource, sampleVars, {
    escapeValues: true,
  });
  const renderedText = htmlToPlainText(renderedHtml);

  try {
    await transporter.sendMail({
      from: config.from,
      to: params.to,
      subject: renderedSubject,
      text: renderedText,
      html: renderedHtml,
    });

    return {
      to: params.to,
      key: parsedKey.data,
      source: config.source,
    };
  } catch (error: unknown) {
    const detail = error instanceof Error ? error.message : 'Error desconocido de conexión SMTP.';
    throw new AppError(
      502,
      `No se pudo enviar la prueba de la plantilla vía SMTP: ${detail}`,
      'SMTP_DELIVERY_FAILED',
    );
  }
}

/**
 * Envía un correo real de diagnóstico SMTP desde Configuración de Plataforma.
 */
export async function sendSmtpDiagnosticEmail(
  to: string,
): Promise<{ to: string; source: 'database' | 'env' }> {
  const config = await platformService.getRuntimeSmtpConfig();
  const transporter = buildTransporter(config);

  if (!transporter || config.source === 'none') {
    throw new AppError(
      400,
      'La configuración SMTP está incompleta. Guarda Host, Usuario y Contraseña SMTP antes de probar el envío.',
      'SMTP_NOT_CONFIGURED',
    );
  }

  const nowLabel = new Date().toLocaleString('es-ES');
  const diagnostic = buildSmtpDiagnosticEmail({
    host: config.host,
    port: config.port,
    secure: config.secure,
    from: config.from,
    source: config.source,
    nowLabel,
  });

  try {
    await transporter.verify();
    await transporter.sendMail({
      from: config.from,
      to,
      subject: diagnostic.subject,
      text: htmlToPlainText(diagnostic.html),
      html: diagnostic.html,
    });

    return { to, source: config.source };
  } catch (error: unknown) {
    const detail = error instanceof Error ? error.message : 'Error desconocido de conexión SMTP.';
    throw new AppError(
      502,
      `No se pudo enviar el correo de prueba vía SMTP: ${detail}`,
      'SMTP_DELIVERY_FAILED',
    );
  }
}
