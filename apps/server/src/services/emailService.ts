import nodemailer, { type Transporter } from 'nodemailer';
import { AppError } from '../utils/errors.js';
import { platformService, type RuntimeSmtpConfig } from './platformService.js';

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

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

    const subject = `Tu código de verificación de TikSync: ${params.code}`;
    const text = [
      `Hola @${params.username},`,
      '',
      'Gracias por registrarte en TikSync.',
      `Tu código de verificación de 6 dígitos es: ${params.code}`,
      '',
      'Este código expira en 15 minutos. Si no solicitaste esta cuenta, puedes ignorar este mensaje.',
    ].join('\n');

    const safeUser = escapeHtml(params.username);
    const safeCode = escapeHtml(params.code);

    const html = `
      <div style="font-family: Inter, Arial, sans-serif; background:#09090b; color:#f4f4f5; padding:32px; border-radius:16px; max-width:520px; margin:0 auto; border:1px solid #27272a;">
        <h2 style="margin:0 0 12px; color:#ffffff; font-size:22px;">Confirma tu correo en <span style="color:#e879f9;">TikSync</span></h2>
        <p style="color:#a1a1aa; font-size:14px; line-height:1.6;">
          Hola <strong style="color:#22d3ee;">@${safeUser}</strong>, ingresa el siguiente código de 6 dígitos para activar tu cuenta de streamer:
        </p>
        <div style="margin:24px 0; padding:18px; background:#18181b; border:1px solid #3f3f46; border-radius:12px; text-align:center; letter-spacing:8px; font-size:32px; font-weight:800; color:#22d3ee; font-family:monospace;">
          ${safeCode}
        </div>
        <p style="color:#71717a; font-size:12px;">
          Este código expira en 15 minutos. Si no creaste esta cuenta, ignora este correo.
        </p>
      </div>
    `;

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
        subject,
        text,
        html,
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
   * Notifica al streamer por correo electrónico cuando su solicitud de pago fue rechazada,
   * incluyendo el motivo detallado escrito por el administrador.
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

    const subject = `TikSync: Tu comprobante de pago para ${params.planName} fue rechazado`;
    const amountLabel = `$${params.amountPaid.toFixed(2)} USD`;
    const refLabel = params.paymentReference || 'Sin referencia';

    const text = [
      `Hola @${params.username},`,
      '',
      `Tu solicitud de suscripción para el plan "${params.planName}" (${amountLabel}) no pudo ser aprobada.`,
      `Referencia registrada: ${refLabel}`,
      '',
      'Motivo del rechazo:',
      params.reason,
      '',
      'Puedes revisar los datos del pago y enviar una nueva solicitud desde la sección Suscripción en TikSync.',
    ].join('\n');

    const html = `
      <div style="font-family: Inter, Arial, sans-serif; background:#09090b; color:#f4f4f5; padding:32px; border-radius:16px; max-width:560px; margin:0 auto; border:1px solid #3f1d2e;">
        <h2 style="margin:0 0 10px; color:#ffffff; font-size:20px;">Solicitud de pago rechazada — <span style="color:#e879f9;">TikSync</span></h2>
        <p style="color:#a1a1aa; font-size:14px; line-height:1.6;">
          Hola <strong style="color:#22d3ee;">@${escapeHtml(params.username)}</strong>, lamentamos informarte que tu comprobante para el plan <strong style="color:#ffffff;">${escapeHtml(params.planName)}</strong> (${escapeHtml(amountLabel)}) fue rechazado.
        </p>
        <div style="margin:18px 0; padding:16px; background:#18181b; border:1px solid #f43f5e66; border-radius:12px;">
          <p style="margin:0 0 6px; font-size:11px; font-weight:700; text-transform:uppercase; letter-spacing:0.06em; color:#fda4af;">Motivo del rechazo</p>
          <p style="margin:0; font-size:14px; line-height:1.6; color:#ffe4e6; white-space:pre-wrap;">${escapeHtml(params.reason)}</p>
        </div>
        <p style="color:#a1a1aa; font-size:12px; margin:0 0 8px;">
          <strong>Referencia enviada:</strong> <code style="color:#fbbf24;">${escapeHtml(refLabel)}</code>
        </p>
        <p style="color:#71717a; font-size:12px; line-height:1.5;">
          Si consideras que se trata de un error o ya corregiste tu comprobante, puedes enviar una nueva solicitud desde tu panel de Suscripción en TikSync.
        </p>
      </div>
    `;

    if (!transporter) {
      console.log('\n==============================================================');
      console.log('  [TikSync EmailService] AVISO DE RECHAZO (SMTP no configurado)');
      console.log(`  Para   : ${params.to} (@${params.username})`);
      console.log(`  Plan   : ${params.planName} (${amountLabel})`);
      console.log(`  Motivo : ${params.reason}`);
      console.log('==============================================================\n');
      return { deliveredVia: 'console' };
    }

    try {
      await transporter.sendMail({
        from: config.from,
        to: params.to,
        subject,
        text,
        html,
      });
      return { deliveredVia: 'smtp' };
    } catch (error: unknown) {
      console.error('[EmailService] Error enviando correo de rechazo de suscripción:', error);
      return { deliveredVia: 'console' };
    }
  }

  /**
   * Envía un aviso al correo administrativo configurado (`adminNotificationEmail`)
   * cuando un streamer envía un pago manual que entra en estado PENDING (en revisión).
   */
  public async sendPaymentPendingAdminNotification(params: {
    username: string;
    userEmail: string;
    planName: string;
    amountPaid: number;
    paymentMethodName: string;
    paymentReference: string | null;
  }): Promise<{ deliveredVia: 'smtp' | 'console' | 'skipped' }> {
    const config = await platformService.getRuntimeSmtpConfig();
    if (!config.adminNotificationEmail) {
      return { deliveredVia: 'skipped' };
    }

    const transporter = this.buildTransporter(config);
    const amountLabel = `$${params.amountPaid.toFixed(2)} USD`;
    const refLabel = params.paymentReference || 'Sin referencia';

    const subject = `[TikSync] Nuevo pago en revisión: @${params.username} (${params.planName})`;
    const text = [
      'Se ha recibido una nueva solicitud de suscripción pendiente de revisión en TikSync:',
      '',
      `Usuario    : @${params.username} (${params.userEmail})`,
      `Plan       : ${params.planName}`,
      `Monto      : ${amountLabel}`,
      `Método     : ${params.paymentMethodName}`,
      `Referencia : ${refLabel}`,
      '',
      'Ingresa al Panel de Administración -> Suscripciones y Pagos para aprobar o rechazar la solicitud.',
    ].join('\n');

    const html = `
      <div style="font-family: Inter, Arial, sans-serif; background:#09090b; color:#f4f4f5; padding:28px; border-radius:16px; max-width:560px; margin:0 auto; border:1px solid #27272a;">
        <h2 style="margin:0 0 10px; color:#ffffff; font-size:20px;">Nuevo pago en revisión — <span style="color:#22d3ee;">TikSync Admin</span></h2>
        <p style="color:#a1a1aa; font-size:14px;">Un streamer ha enviado un comprobante de pago pendiente de verificación:</p>
        <div style="margin:16px 0; padding:16px; background:#18181b; border:1px solid #3f3f46; border-radius:12px; font-size:13px; line-height:1.8;">
          <div><strong style="color:#a1a1aa;">Usuario:</strong> <span style="color:#22d3ee;">@${escapeHtml(params.username)}</span> (${escapeHtml(params.userEmail)})</div>
          <div><strong style="color:#a1a1aa;">Plan:</strong> <strong style="color:#ffffff;">${escapeHtml(params.planName)}</strong></div>
          <div><strong style="color:#a1a1aa;">Monto:</strong> <strong style="color:#34d399;">${escapeHtml(amountLabel)}</strong></div>
          <div><strong style="color:#a1a1aa;">Forma de pago:</strong> ${escapeHtml(params.paymentMethodName)}</div>
          <div><strong style="color:#a1a1aa;">Referencia:</strong> <code style="color:#fbbf24;">${escapeHtml(refLabel)}</code></div>
        </div>
        <p style="color:#71717a; font-size:12px;">Revisa y procesa esta solicitud en <strong>Panel Admin → Suscripciones y Pagos</strong>.</p>
      </div>
    `;

    if (!transporter) {
      console.log('\n==============================================================');
      console.log('  [TikSync EmailService] AVISO ADMIN DE PAGO EN REVISIÓN');
      console.log(`  Admin    : ${config.adminNotificationEmail}`);
      console.log(`  Streamer : @${params.username} (${params.planName} — ${amountLabel})`);
      console.log(`  Ref      : ${refLabel}`);
      console.log('==============================================================\n');
      return { deliveredVia: 'console' };
    }

    try {
      await transporter.sendMail({
        from: config.from,
        to: config.adminNotificationEmail,
        subject,
        text,
        html,
      });
      return { deliveredVia: 'smtp' };
    } catch (error: unknown) {
      console.error('[EmailService] Error enviando aviso de pago pendiente al administrador:', error);
      return { deliveredVia: 'console' };
    }
  }

  /**
   * Envía un correo real de prueba utilizando la configuración SMTP activa en `PlatformSetting`.
   * Lanza un `AppError` descriptivo si el servidor SMTP no está configurado o rechaza la conexión.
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

    try {
      await transporter.verify();
      await transporter.sendMail({
        from: config.from,
        to,
        subject: 'TikSync — Correo de prueba SMTP exitoso',
        text: [
          '¡Hola!',
          '',
          'Este es un correo de prueba enviado desde la Configuración de Plataforma de TikSync.',
          `Origen de credenciales: ${config.source === 'database' ? 'Panel Admin (Base de Datos)' : 'Variables de entorno (.env)'}`,
          `Servidor SMTP: ${config.host}:${config.port}`,
          `Fecha y hora: ${nowLabel}`,
        ].join('\n'),
        html: `
          <div style="font-family: Inter, Arial, sans-serif; background:#09090b; color:#f4f4f5; padding:28px; border-radius:16px; max-width:520px; margin:0 auto; border:1px solid #22d3ee55;">
            <h2 style="margin:0 0 10px; color:#ffffff; font-size:20px;">Conexión SMTP verificada en <span style="color:#e879f9;">TikSync</span></h2>
            <p style="color:#a1a1aa; font-size:14px; line-height:1.6;">
              Tu servidor SMTP está enviando correos correctamente. Los códigos de verificación de registro y las notificaciones de suscripción ya se entregarán a través de esta configuración.
            </p>
            <div style="margin:18px 0; padding:14px; background:#18181b; border:1px solid #27272a; border-radius:12px; font-size:12px; color:#d4d4d8;">
              <div><strong>Servidor:</strong> ${escapeHtml(config.host)}:${config.port} (${config.secure ? 'SSL/TLS' : 'STARTTLS'})</div>
              <div><strong>Remitente:</strong> ${escapeHtml(config.from)}</div>
              <div><strong>Fecha:</strong> ${escapeHtml(nowLabel)}</div>
            </div>
          </div>
        `,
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
