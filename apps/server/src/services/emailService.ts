import nodemailer, { type Transporter } from 'nodemailer';
import type { ProrationBreakdown } from '@tiksync/shared';
import { AppError } from '../utils/errors.js';
import {
  buildManualPlanAssignedEmailTemplate,
  buildPaymentPendingAdminEmailTemplate,
  buildPurchaseInvoiceEmailTemplate,
  buildSubscriptionRejectedEmailTemplate,
  buildTestEmailTemplate,
  buildVerificationEmailTemplate,
} from './email/templates.js';
import { platformService, type RuntimeSmtpConfig } from './platformService.js';

/**
 * Servicio dinámico de envío de correos transaccionales de TikSync (Nodemailer).
 * Lee las credenciales SMTP directamente desde `PlatformSetting` en base de datos
 * (con respaldo automático en `.env`), sin requerir reiniciar el servidor.
 */
class EmailService {
  private buildTransporter(config: RuntimeSmtpConfig): Transporter | null {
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

  /**
   * Envía el código de verificación de 6 dígitos al registrarse o reenviar verificación.
   */
  public async sendVerificationEmail(params: {
    to: string;
    username: string;
    code: string;
  }): Promise<{ deliveredVia: 'smtp' | 'console' }> {
    const config = await platformService.getRuntimeSmtpConfig();
    const transporter = this.buildTransporter(config);
    const tpl = buildVerificationEmailTemplate({
      username: params.username,
      code: params.code,
    });

    if (!transporter) {
      console.log('\n==============================================================');
      console.log('  [TikSync EmailService] SMTP no configurado — MODO DESARROLLO');
      console.log(`  Para     : ${params.to} (@${params.username})`);
      console.log(`  CÓDIGO   : ${params.code}`);
      console.log('  Expira   : 15 minutos');
      console.log('==============================================================\n');
      return { deliveredVia: 'console' };
    }

    try {
      await transporter.sendMail({
        from: config.from,
        to: params.to,
        subject: tpl.subject,
        text: tpl.text,
        html: tpl.html,
      });
      return { deliveredVia: 'smtp' };
    } catch (error: unknown) {
      console.error(
        '[EmailService] Error enviando correo de verificación vía SMTP, mostrando respaldo en consola:',
        error,
      );
      console.log('\n==============================================================');
      console.log('  [TikSync EmailService] RESPALDO DE CÓDIGO DE VERIFICACIÓN');
      console.log(`  Para     : ${params.to} (@${params.username})`);
      console.log(`  CÓDIGO   : ${params.code}`);
      console.log('==============================================================\n');
      return { deliveredVia: 'console' };
    }
  }

  /**
   * 1. Pago Manual en Revisión (Hacia el Admin configurado en `adminNotificationEmail`).
   */
  public async sendPaymentPendingAdminNotification(params: {
    username: string;
    userName: string;
    userEmail: string;
    planName: string;
    amountPaid: number;
    paymentMethodName: string;
    paymentReference: string | null;
    proration?: ProrationBreakdown | null;
  }): Promise<{ deliveredVia: 'smtp' | 'console' | 'skipped' }> {
    const config = await platformService.getRuntimeSmtpConfig();
    if (!config.adminNotificationEmail) {
      return { deliveredVia: 'skipped' };
    }

    const transporter = this.buildTransporter(config);
    const tpl = buildPaymentPendingAdminEmailTemplate(params);

    if (!transporter) {
      console.log('\n==============================================================');
      console.log('  [TikSync EmailService] AVISO ADMIN DE PAGO EN REVISIÓN');
      console.log(`  Admin    : ${config.adminNotificationEmail}`);
      console.log(`  Streamer : @${params.username} (${params.planName} — $${params.amountPaid.toFixed(2)} USD)`);
      console.log(`  Método   : ${params.paymentMethodName}`);
      console.log(`  Ref      : ${params.paymentReference || 'Sin referencia'}`);
      console.log('==============================================================\n');
      return { deliveredVia: 'console' };
    }

    try {
      await transporter.sendMail({
        from: config.from,
        to: config.adminNotificationEmail,
        subject: tpl.subject,
        text: tpl.text,
        html: tpl.html,
      });
      return { deliveredVia: 'smtp' };
    } catch (error: unknown) {
      console.error('[EmailService] Error enviando aviso de pago pendiente al administrador:', error);
      return { deliveredVia: 'console' };
    }
  }

  /**
   * 2. Rechazo de Pago (Hacia el Usuario), incluyendo el motivo del rechazo.
   */
  public async sendSubscriptionRejectedEmail(params: {
    to: string;
    username: string;
    planName: string;
    amountPaid: number;
    paymentReference: string | null;
    reason: string;
  }): Promise<{ deliveredVia: 'smtp' | 'console' }> {
    const config = await platformService.getRuntimeSmtpConfig();
    const transporter = this.buildTransporter(config);
    const tpl = buildSubscriptionRejectedEmailTemplate(params);

    if (!transporter) {
      console.log('\n==============================================================');
      console.log('  [TikSync EmailService] AVISO DE RECHAZO (SMTP no configurado)');
      console.log(`  Para   : ${params.to} (@${params.username})`);
      console.log(`  Plan   : ${params.planName} ($${params.amountPaid.toFixed(2)} USD)`);
      console.log(`  Motivo : ${params.reason}`);
      console.log('==============================================================\n');
      return { deliveredVia: 'console' };
    }

    try {
      await transporter.sendMail({
        from: config.from,
        to: params.to,
        subject: tpl.subject,
        text: tpl.text,
        html: tpl.html,
      });
      return { deliveredVia: 'smtp' };
    } catch (error: unknown) {
      console.error('[EmailService] Error enviando correo de rechazo de suscripción:', error);
      return { deliveredVia: 'console' };
    }
  }

  /**
   * 3. Asignación Manual de Plan (Hacia el Usuario).
   */
  public async sendManualPlanAssignedEmail(params: {
    to: string;
    userName: string;
    username: string;
    planName: string;
    durationDays: number;
    bonusDaysGranted: number;
    startsAt: Date;
    expiresAt: Date;
    includedGames: string[];
    note: string | null;
  }): Promise<{ deliveredVia: 'smtp' | 'console' }> {
    const config = await platformService.getRuntimeSmtpConfig();
    const transporter = this.buildTransporter(config);
    const tpl = buildManualPlanAssignedEmailTemplate(params);

    if (!transporter) {
      console.log('\n==============================================================');
      console.log('  [TikSync EmailService] ASIGNACIÓN MANUAL DE PLAN (Modo consola)');
      console.log(`  Para   : ${params.to} (@${params.username})`);
      console.log(`  Plan   : ${params.planName}`);
      console.log(`  Vence  : ${params.expiresAt.toISOString()}`);
      console.log(`  Juegos : ${params.includedGames.join(', ') || '-'}`);
      console.log('==============================================================\n');
      return { deliveredVia: 'console' };
    }

    try {
      await transporter.sendMail({
        from: config.from,
        to: params.to,
        subject: tpl.subject,
        text: tpl.text,
        html: tpl.html,
      });
      return { deliveredVia: 'smtp' };
    } catch (error: unknown) {
      console.error('[EmailService] Error enviando correo de asignación manual de plan:', error);
      return { deliveredVia: 'console' };
    }
  }

  /**
   * 4. Factura / Recibo de Compra (Hacia el Usuario) tras aprobación manual o pago directo PayPal/Binance.
   */
  public async sendPurchaseInvoiceEmail(params: {
    to: string;
    subscriptionId: string;
    userName: string;
    username: string;
    planName: string;
    planBasePrice: number;
    planDiscountPercent: number;
    planDiscountedPrice: number;
    amountPaid: number;
    durationDays: number;
    bonusDaysGranted: number;
    paymentMethodName: string;
    transactionReference: string | null;
    startsAt: Date;
    expiresAt: Date;
    includedGames: string[];
    proration?: ProrationBreakdown | null;
  }): Promise<{ deliveredVia: 'smtp' | 'console' }> {
    const config = await platformService.getRuntimeSmtpConfig();
    const transporter = this.buildTransporter(config);
    const tpl = buildPurchaseInvoiceEmailTemplate({
      ...params,
      userEmail: params.to,
    });

    if (!transporter) {
      console.log('\n==============================================================');
      console.log('  [TikSync EmailService] FACTURA / RECIBO DE COMPRA (Modo consola)');
      console.log(`  Para    : ${params.to} (@${params.username})`);
      console.log(`  Asunto  : ${tpl.subject}`);
      console.log(`  Plan    : ${params.planName} — Pagado: $${params.amountPaid.toFixed(2)} USD`);
      console.log(`  Método  : ${params.paymentMethodName}`);
      console.log(`  Vigencia: ${params.startsAt.toISOString()} -> ${params.expiresAt.toISOString()}`);
      console.log('==============================================================\n');
      return { deliveredVia: 'console' };
    }

    try {
      await transporter.sendMail({
        from: config.from,
        to: params.to,
        subject: tpl.subject,
        text: tpl.text,
        html: tpl.html,
      });
      return { deliveredVia: 'smtp' };
    } catch (error: unknown) {
      console.error('[EmailService] Error enviando factura de compra por correo:', error);
      return { deliveredVia: 'console' };
    }
  }

  /**
   * Envía un correo real de prueba utilizando la configuración SMTP activa en `PlatformSetting`.
   */
  public async sendTestEmail(to: string): Promise<{ to: string; source: 'database' | 'env' }> {
    const config = await platformService.getRuntimeSmtpConfig();
    const transporter = this.buildTransporter(config);

    if (!transporter || config.source === 'none') {
      throw new AppError(
        400,
        'La configuración SMTP está incompleta. Guarda Host, Usuario y Contraseña SMTP antes de probar el envío.',
        'SMTP_NOT_CONFIGURED',
      );
    }

    const nowLabel = new Date().toLocaleString('es-ES');
    const tpl = buildTestEmailTemplate({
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
        subject: tpl.subject,
        text: tpl.text,
        html: tpl.html,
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
}

export const emailService = new EmailService();
