import type { ProrationBreakdown } from '@tiksync/shared';
import { env } from '../config/env.js';
import { platformService } from './platformService.js';
import {
  sendSmtpDiagnosticEmail,
  sendTemplatedEmail,
  sendTemplateTestEmail,
  type EmailDeliveryStatus,
} from './email/mailer.js';
import {
  formatDateLongEs,
  formatReceiptNumber,
  formatUsd,
} from './email/templateEngine.js';

export type { EmailDeliveryStatus };

/**
 * Servicio unificado de envío de correos transaccionales de TikSync.
 * Todos los envíos del sistema pasan exclusivamente por `sendTemplatedEmail(...)`
 * utilizando las 10 plantillas editables almacenadas en `EmailTemplate`.
 */
class EmailService {
  /**
   * Correo de Bienvenida tras confirmar el correo o crear cuenta nueva vía Google/Discord OAuth.
   */
  public async sendWelcomeEmail(params: {
    to: string;
    userName: string;
  }): Promise<{ deliveredVia: EmailDeliveryStatus }> {
    const loginUrl = `${env.frontendUrl}/login`;
    const res = await sendTemplatedEmail('WELCOME', params.to, {
      userName: params.userName,
      email: params.to,
      loginUrl,
    });
    return { deliveredVia: res.deliveredVia };
  }

  /**
   * Comprobante / Factura oficial al activar una suscripción con Días de Prueba Gratuita ($0.00).
   */
  public async sendTrialStartedEmail(params: {
    to: string;
    userName: string;
    planName: string;
    trialDays: number;
    startsAt: Date;
    expiresAt: Date;
    includedGames: string[];
  }): Promise<{ deliveredVia: EmailDeliveryStatus }> {
    const res = await sendTemplatedEmail('TRIAL_STARTED', params.to, {
      userName: params.userName,
      planName: params.planName,
      trialDays: String(params.trialDays),
      amount: '$0.00 (Período de Prueba Gratuita)',
      startsAt: formatDateLongEs(params.startsAt),
      expiresAt: formatDateLongEs(params.expiresAt),
      gamesList:
        params.includedGames.length > 0
          ? params.includedGames.join(', ')
          : 'Juegos activos de tu plan de prueba',
    });
    return { deliveredVia: res.deliveredVia };
  }

  /**
   * 1. Código de verificación de correo (6 dígitos) al registrarse o reenviar verificación.
   */
  public async sendVerificationEmail(params: {
    to: string;
    userName?: string;
    username: string;
    code: string;
    expiresMinutes?: number;
  }): Promise<{ deliveredVia: EmailDeliveryStatus }> {
    const res = await sendTemplatedEmail('VERIFICATION', params.to, {
      userName: params.userName?.trim() || params.username,
      username: params.username,
      code: params.code,
      expiresMinutes: String(params.expiresMinutes ?? 15),
    });
    return { deliveredVia: res.deliveredVia };
  }

  /**
   * 2. Código de recuperación de contraseña (6 dígitos, 15 minutos de vigencia).
   */
  public async sendPasswordResetEmail(params: {
    to: string;
    userName: string;
    username: string;
    code: string;
    expiresMinutes?: number;
  }): Promise<{ deliveredVia: EmailDeliveryStatus }> {
    const res = await sendTemplatedEmail('PASSWORD_RESET', params.to, {
      userName: params.userName,
      username: params.username,
      code: params.code,
      expiresMinutes: String(params.expiresMinutes ?? 15),
    });
    return { deliveredVia: res.deliveredVia };
  }

  /**
   * 3. Pago Manual en Revisión (hacia `adminNotificationEmail`).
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
  }): Promise<{ deliveredVia: EmailDeliveryStatus }> {
    const config = await platformService.getRuntimeSmtpConfig();
    if (!config.adminNotificationEmail) {
      return { deliveredVia: 'skipped' };
    }

    const prorationInfo = params.proration
      ? `Upgrade desde ${params.proration.currentPlanName} (Saldo a favor: -${formatUsd(params.proration.creditAmount)} por ${params.proration.remainingDays} días restantes)`
      : 'Sin prorrateo aplicable';

    const res = await sendTemplatedEmail('ADMIN_PAYMENT_REVIEW', config.adminNotificationEmail, {
      userName: params.userName,
      username: params.username,
      userEmail: params.userEmail,
      planName: params.planName,
      amount: formatUsd(params.amountPaid),
      paymentMethod: params.paymentMethodName,
      reference: params.paymentReference || 'Sin referencia',
      prorationInfo,
    });
    return { deliveredVia: res.deliveredVia };
  }

  /**
   * 4. Rechazo de Pago Manual (hacia el Usuario), incluyendo el motivo del rechazo.
   */
  public async sendSubscriptionRejectedEmail(params: {
    to: string;
    userName?: string;
    username: string;
    planName: string;
    amountPaid: number;
    paymentReference: string | null;
    reason: string;
  }): Promise<{ deliveredVia: EmailDeliveryStatus }> {
    const res = await sendTemplatedEmail('PAYMENT_REJECTED', params.to, {
      userName: params.userName?.trim() || params.username,
      username: params.username,
      planName: params.planName,
      amount: formatUsd(params.amountPaid),
      reference: params.paymentReference || 'Sin referencia',
      reason: params.reason,
    });
    return { deliveredVia: res.deliveredVia };
  }

  /**
   * 5. Asignación Manual de Plan (hacia el Usuario).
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
  }): Promise<{ deliveredVia: EmailDeliveryStatus }> {
    const res = await sendTemplatedEmail('MANUAL_PLAN_ASSIGNED', params.to, {
      userName: params.userName,
      username: params.username,
      planName: params.planName,
      durationDays: String(params.durationDays),
      bonusDays: String(params.bonusDaysGranted),
      startsAt: formatDateLongEs(params.startsAt),
      expiresAt: formatDateLongEs(params.expiresAt),
      gamesList:
        params.includedGames.length > 0
          ? params.includedGames.join(', ')
          : 'Catálogo activo asignado al plan',
      note: params.note?.trim() || 'Activación administrativa',
    });
    return { deliveredVia: res.deliveredVia };
  }

  /**
   * 6. Factura / Recibo de Compra (hacia el Usuario) tras aprobación manual o pago directo.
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
  }): Promise<{ deliveredVia: EmailDeliveryStatus }> {
    const receiptNumber = formatReceiptNumber(params.subscriptionId, params.startsAt);
    const discountSaved = Math.max(
      0,
      Math.round((params.planBasePrice - params.planDiscountedPrice) * 100) / 100,
    );

    const discountInfo =
      discountSaved > 0
        ? `Descuento del plan (-${params.planDiscountPercent}%): -${formatUsd(discountSaved)}`
        : 'Sin descuento aplicado';

    const prorationInfo =
      params.proration && params.proration.creditAmount > 0
        ? `Saldo a favor (${params.proration.remainingDays} días de ${params.proration.currentPlanName}): -${formatUsd(params.proration.creditAmount)}`
        : 'Sin saldo a favor por prorrateo';

    const res = await sendTemplatedEmail('INVOICE', params.to, {
      receiptNumber,
      userName: params.userName,
      username: params.username,
      userEmail: params.to,
      planName: params.planName,
      basePrice: formatUsd(params.planBasePrice),
      discountInfo,
      prorationInfo,
      amount: formatUsd(params.amountPaid),
      durationDays: String(params.durationDays),
      bonusDays: String(params.bonusDaysGranted),
      paymentMethod: params.paymentMethodName,
      reference: params.transactionReference || 'N/A',
      startsAt: formatDateLongEs(params.startsAt),
      expiresAt: formatDateLongEs(params.expiresAt),
      gamesList:
        params.includedGames.length > 0
          ? params.includedGames.join(', ')
          : 'Juegos activos de tu suscripción',
    });

    return { deliveredVia: res.deliveredVia };
  }

  /**
   * Envía un correo real de prueba para una plantilla específica con datos ficticios.
   */
  public async sendTemplateTestEmail(params: {
    rawKey: string;
    to: string;
    subjectOverride?: string;
    bodyHtmlOverride?: string;
  }) {
    return sendTemplateTestEmail(params);
  }

  /**
   * Envía un correo real de diagnóstico SMTP desde Configuración de Plataforma.
   */
  public async sendTestEmail(to: string): Promise<{ to: string; source: 'database' | 'env' }> {
    return sendSmtpDiagnosticEmail(to);
  }
}

export const emailService = new EmailService();
