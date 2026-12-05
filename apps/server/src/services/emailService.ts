import nodemailer, { type Transporter } from 'nodemailer';
import { env } from '../config/env.js';

/**
 * Servicio de envío de correos electrónicos transaccionales de TikSync (Nodemailer).
 * Si las credenciales SMTP no están configuradas en desarrollo, imprime claramente
 * el código de verificación en la consola del servidor para pruebas locales.
 */
class EmailService {
  private transporter: Transporter | null = null;

  private getTransporter(): Transporter | null {
    if (!env.isSmtpConfigured) {
      return null;
    }

    if (!this.transporter) {
      this.transporter = nodemailer.createTransport({
        host: env.SMTP_HOST,
        port: env.SMTP_PORT,
        secure: env.SMTP_SECURE,
        auth: {
          user: env.SMTP_USER,
          pass: env.SMTP_PASS,
        },
      });
    }

    return this.transporter;
  }

  public async sendVerificationEmail(params: {
    to: string;
    username: string;
    code: string;
  }): Promise<{ deliveredVia: 'smtp' | 'console' }> {
    const transporter = this.getTransporter();

    const subject = `Tu código de verificación de TikSync: ${params.code}`;
    const text = [
      `Hola @${params.username},`,
      '',
      'Gracias por registrarte en TikSync.',
      `Tu código de verificación de 6 dígitos es: ${params.code}`,
      '',
      'Este código expira en 15 minutos. Si no solicitaste esta cuenta, puedes ignorar este mensaje.',
    ].join('\n');

    const html = `
      <div style="font-family: Inter, Arial, sans-serif; background:#09090b; color:#f4f4f5; padding:32px; border-radius:16px; max-width:520px; margin:0 auto; border:1px solid #27272a;">
        <h2 style="margin:0 0 12px; color:#ffffff; font-size:22px;">Confirma tu correo en <span style="color:#e879f9;">TikSync</span></h2>
        <p style="color:#a1a1aa; font-size:14px; line-height:1.6;">
          Hola <strong style="color:#22d3ee;">@${params.username}</strong>, ingresa el siguiente código de 6 dígitos para activar tu cuenta de streamer:
        </p>
        <div style="margin:24px 0; padding:18px; background:#18181b; border:1px solid #3f3f46; border-radius:12px; text-align:center; letter-spacing:8px; font-size:32px; font-weight:800; color:#22d3ee; font-family:monospace;">
          ${params.code}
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
        from: env.SMTP_FROM,
        to: params.to,
        subject,
        text,
        html,
      });
      return { deliveredVia: 'smtp' };
    } catch (error: unknown) {
      console.error('[EmailService] Error enviando correo vía SMTP, mostrando respaldo en consola:', error);
      console.log('\n==============================================================');
      console.log('  [TikSync EmailService] RESPALDO DE CÓDIGO DE VERIFICACIÓN');
      console.log(`  Para     : ${params.to} (@${params.username})`);
      console.log(`  CÓDIGO   : ${params.code}`);
      console.log('==============================================================\n');
      return { deliveredVia: 'console' };
    }
  }
}

export const emailService = new EmailService();
