import type { EmailTemplateKey } from '@tiksync/shared';
import { escapeHtml } from './templateEngine.js';

export interface DefaultEmailTemplateDefinition {
  key: EmailTemplateKey;
  name: string;
  description: string;
  defaultSubject: string;
  defaultBodyHtml: string;
  availableVariables: string[];
}

function wrapEmailShell(params: {
  borderColor: string;
  badgeText: string;
  badgeColor: string;
  titleHtml: string;
  bodyHtml: string;
  footerText?: string;
}): string {
  const footer =
    params.footerText ??
    'Este correo fue enviado automáticamente por TikSync. Si necesitas ayuda, contáctanos a través de nuestros canales oficiales de soporte.';

  return `<div style="margin:0; padding:24px 12px; background:#050507; font-family:Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; color:#f4f4f5;">
  <div style="max-width:600px; margin:0 auto; background:#09090b; border:1px solid ${params.borderColor}; border-radius:18px; overflow:hidden; box-shadow:0 16px 40px rgba(0,0,0,0.45);">
    <div style="padding:22px 28px; background:linear-gradient(135deg, #111118 0%, #170d24 60%, #091d26 100%); border-bottom:1px solid #27272a;">
      <div style="display:inline-block; padding:4px 10px; border-radius:999px; font-size:10px; font-weight:700; letter-spacing:0.08em; text-transform:uppercase; color:${params.badgeColor}; border:1px solid ${params.badgeColor}55; background:${params.badgeColor}18; margin-bottom:10px;">
        ${params.badgeText}
      </div>
      <h1 style="margin:0; font-size:21px; line-height:1.3; font-weight:800; color:#ffffff;">
        ${params.titleHtml}
      </h1>
    </div>
    <div style="padding:26px 28px;">
      ${params.bodyHtml}
    </div>
    <div style="padding:16px 28px; background:#0c0c10; border-top:1px solid #1f1f25; font-size:11px; line-height:1.6; color:#71717a;">
      ${footer}
    </div>
  </div>
</div>`;
}

/**
 * Definición oficial de las 10 plantillas automáticas editables de TikSync.
 * Se precargan mediante `prisma/seed.ts` (upsert) y sirven de respaldo y restauración.
 */
export const DEFAULT_EMAIL_TEMPLATES: readonly DefaultEmailTemplateDefinition[] = [
  {
    key: 'WELCOME',
    name: 'Correo de Bienvenida',
    description:
      'Se envía automáticamente al confirmar el correo electrónico o al crear una cuenta nueva por primera vez con Google o Discord OAuth.',
    defaultSubject: '¡Bienvenido a TikSync, {{userName}}! Tu panel está listo',
    availableVariables: ['{{userName}}', '{{email}}', '{{loginUrl}}'],
    defaultBodyHtml: wrapEmailShell({
      borderColor: '#22d3ee66',
      badgeText: 'Bienvenido a TikSync',
      badgeColor: '#22d3ee',
      titleHtml: '¡Hola <span style="color:#e879f9;">{{userName}}</span>, bienvenido a TikSync!',
      bodyHtml: `<p style="margin:0 0 16px; color:#a1a1aa; font-size:14px; line-height:1.65;">
        Tu cuenta asociada a <strong style="color:#ffffff;">{{email}}</strong> ya está activa y lista para conectar tus transmisiones de <strong style="color:#22d3ee;">TikTok Live</strong> con juegos interactivos de <strong style="color:#e879f9;">Roblox</strong> en tiempo real.
      </p>
      <div style="margin:20px 0; padding:18px 20px; background:#141419; border:1px solid #27272a; border-radius:14px;">
        <p style="margin:0 0 12px; font-size:11px; font-weight:700; text-transform:uppercase; letter-spacing:0.08em; color:#67e8f9;">
          Tus primeros 3 pasos en TikSync
        </p>
        <table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse; font-size:13px; color:#e4e4e7;">
          <tr>
            <td style="padding:7px 10px 7px 0; vertical-align:top; width:26px; font-weight:800; color:#22d3ee;">1.</td>
            <td style="padding:7px 0; line-height:1.55;">
              <strong style="color:#ffffff;">Vincula tu cuenta en Mi Perfil:</strong> configura tu <span style="color:#e879f9;">@usuario de TikTok Live</span>, verifica tu usuario exacto de <span style="color:#22d3ee;">Roblox</span> y sincroniza el catálogo de regalos de tu país.
            </td>
          </tr>
          <tr>
            <td style="padding:7px 10px 7px 0; vertical-align:top; width:26px; font-weight:800; color:#a855f7;">2.</td>
            <td style="padding:7px 0; line-height:1.55;">
              <strong style="color:#ffffff;">Explora los Juegos Interactivos:</strong> descubre el catálogo disponible y personaliza tus reglas de sabotajes, ayudas, likes y comandos de chat.
            </td>
          </tr>
          <tr>
            <td style="padding:7px 10px 7px 0; vertical-align:top; width:26px; font-weight:800; color:#e879f9;">3.</td>
            <td style="padding:7px 0; line-height:1.55;">
              <strong style="color:#ffffff;">Activa un Plan o Prueba Gratuita:</strong> desbloquea tus juegos favoritos desde la sección <strong style="color:#34d399;">Suscripción</strong> y sal en vivo en minutos.
            </td>
          </tr>
        </table>
      </div>
      <div style="margin:24px 0 8px; text-align:center;">
        <a href="{{loginUrl}}" target="_blank" rel="noopener noreferrer" style="display:inline-block; padding:13px 28px; border-radius:12px; background:linear-gradient(90deg, #06b6d4 0%, #7c3aed 50%, #d946ef 100%); color:#ffffff; font-size:14px; font-weight:800; text-decoration:none; letter-spacing:0.02em;">
          Acceder a mi Panel de TikSync →
        </a>
      </div>
      <p style="margin:14px 0 0; text-align:center; color:#71717a; font-size:11px; line-height:1.5;">
        Si el botón no abre automáticamente, copia y pega este enlace en tu navegador:<br />
        <span style="color:#22d3ee; word-break:break-all;">{{loginUrl}}</span>
      </p>`,
    }),
  },
  {
    key: 'VERIFICATION',
    name: 'Verificación de Correo Electrónico',
    description:
      'Se envía al registrarse un nuevo usuario o al solicitar el reenvío del código de 6 dígitos para confirmar su correo.',
    defaultSubject: 'Tu código de verificación de TikSync: {{code}}',
    availableVariables: ['{{userName}}', '{{username}}', '{{code}}', '{{expiresMinutes}}'],
    defaultBodyHtml: wrapEmailShell({
      borderColor: '#22d3ee55',
      badgeText: 'Verificación de Cuenta',
      badgeColor: '#22d3ee',
      titleHtml: 'Confirma tu correo en <span style="color:#e879f9;">TikSync</span>',
      bodyHtml: `<p style="margin:0 0 16px; color:#a1a1aa; font-size:14px; line-height:1.6;">
        Hola <strong style="color:#ffffff;">{{userName}}</strong> (<strong style="color:#22d3ee;">@{{username}}</strong>), ingresa el siguiente código de 6 dígitos para confirmar tu correo y activar tu cuenta:
      </p>
      <div style="margin:22px 0; padding:18px; background:#18181b; border:1px solid #3f3f46; border-radius:14px; text-align:center; letter-spacing:10px; font-size:32px; font-weight:800; color:#22d3ee; font-family:monospace;">
        {{code}}
      </div>
      <p style="margin:0; color:#71717a; font-size:12px; line-height:1.5;">
        Este código expira en <strong>{{expiresMinutes}} minutos</strong>. Si no creaste esta cuenta en TikSync, puedes ignorar este mensaje.
      </p>`,
    }),
  },
  {
    key: 'PASSWORD_RESET',
    name: 'Recuperación de Contraseña',
    description:
      'Se envía cuando un usuario solicita restablecer su contraseña desde la opción "¿Olvidaste tu contraseña?" en el Login.',
    defaultSubject: 'Código de recuperación de contraseña — TikSync',
    availableVariables: ['{{userName}}', '{{username}}', '{{code}}', '{{expiresMinutes}}'],
    defaultBodyHtml: wrapEmailShell({
      borderColor: '#e879f955',
      badgeText: 'Seguridad de Cuenta',
      badgeColor: '#e879f9',
      titleHtml: 'Recupera el acceso a <span style="color:#22d3ee;">TikSync</span>',
      bodyHtml: `<p style="margin:0 0 16px; color:#a1a1aa; font-size:14px; line-height:1.6;">
        Hola <strong style="color:#ffffff;">{{userName}}</strong> (<strong style="color:#22d3ee;">@{{username}}</strong>), recibimos una solicitud para restablecer la contraseña de tu cuenta. Ingresa el siguiente código de 6 dígitos para continuar:
      </p>
      <div style="margin:22px 0; padding:18px; background:#18181b; border:1px solid #a855f766; border-radius:14px; text-align:center; letter-spacing:10px; font-size:32px; font-weight:800; color:#e879f9; font-family:monospace;">
        {{code}}
      </div>
      <div style="padding:12px 14px; background:#18181b; border:1px solid #27272a; border-radius:12px; font-size:12px; line-height:1.6; color:#a1a1aa;">
        <strong style="color:#fbbf24;">Importante:</strong> Este código vence en <strong>{{expiresMinutes}} minutos</strong> y se invalidará automáticamente si se superan 5 intentos fallidos. Si no solicitaste este cambio, ignora este correo: tu contraseña actual seguirá protegida.
      </div>`,
    }),
  },
  {
    key: 'ADMIN_PAYMENT_REVIEW',
    name: 'Aviso al Admin: Pago Manual en Revisión',
    description:
      'Se envía al correo de notificaciones del administrador cada vez que un streamer registra un comprobante de pago manual pendiente.',
    defaultSubject: '[TikSync] Nuevo pago manual en revisión: @{{username}} ({{planName}})',
    availableVariables: [
      '{{userName}}',
      '{{username}}',
      '{{userEmail}}',
      '{{planName}}',
      '{{amount}}',
      '{{paymentMethod}}',
      '{{reference}}',
      '{{prorationInfo}}',
    ],
    defaultBodyHtml: wrapEmailShell({
      borderColor: '#f59e0b55',
      badgeText: 'Acción Requerida · Admin',
      badgeColor: '#fbbf24',
      titleHtml: 'Nuevo pago manual en revisión — <span style="color:#22d3ee;">TikSync</span>',
      bodyHtml: `<p style="margin:0 0 16px; color:#a1a1aa; font-size:14px; line-height:1.6;">
        Un streamer ha enviado un comprobante de pago manual que requiere tu verificación para activar la suscripción:
      </p>
      <div style="padding:18px; background:#18181b; border:1px solid #3f3f46; border-radius:12px; font-size:13px; line-height:1.85; color:#e4e4e7;">
        <div><strong style="color:#a1a1aa;">Usuario:</strong> <strong style="color:#ffffff;">{{userName}}</strong> (<span style="color:#22d3ee;">@{{username}}</span>)</div>
        <div><strong style="color:#a1a1aa;">Correo:</strong> {{userEmail}}</div>
        <div><strong style="color:#a1a1aa;">Plan solicitado:</strong> <strong style="color:#ffffff;">{{planName}}</strong></div>
        <div><strong style="color:#a1a1aa;">Monto a validar:</strong> <strong style="color:#34d399;">{{amount}}</strong></div>
        <div><strong style="color:#a1a1aa;">Método de pago:</strong> {{paymentMethod}}</div>
        <div><strong style="color:#a1a1aa;">Referencia:</strong> <code style="padding:2px 6px; border-radius:6px; background:#27272a; color:#fbbf24;">{{reference}}</code></div>
        <div style="margin-top:8px; padding-top:8px; border-top:1px dashed #3f3f46; color:#c084fc;">{{prorationInfo}}</div>
      </div>
      <p style="margin:16px 0 0; color:#a1a1aa; font-size:12px;">
        Revisa y procesa esta solicitud en <strong style="color:#ffffff;">Panel Admin → Suscripciones y Pagos</strong>.
      </p>`,
    }),
  },
  {
    key: 'PAYMENT_REJECTED',
    name: 'Rechazo de Comprobante de Pago',
    description:
      'Se envía al usuario cuando un administrador rechaza su comprobante de pago manual, incluyendo el motivo del rechazo.',
    defaultSubject: 'TikSync: Tu comprobante de pago para {{planName}} fue rechazado',
    availableVariables: [
      '{{userName}}',
      '{{username}}',
      '{{planName}}',
      '{{amount}}',
      '{{reference}}',
      '{{reason}}',
    ],
    defaultBodyHtml: wrapEmailShell({
      borderColor: '#f43f5e55',
      badgeText: 'Comprobante Rechazado',
      badgeColor: '#fb7185',
      titleHtml: 'Solicitud de pago rechazada — <span style="color:#e879f9;">TikSync</span>',
      bodyHtml: `<p style="margin:0 0 16px; color:#a1a1aa; font-size:14px; line-height:1.6;">
        Hola <strong style="color:#ffffff;">{{userName}}</strong> (<strong style="color:#22d3ee;">@{{username}}</strong>), lamentamos informarte que tu comprobante para el plan <strong style="color:#ffffff;">{{planName}}</strong> ({{amount}}) no pudo ser aprobado.
      </p>
      <div style="margin:18px 0; padding:16px; background:#18181b; border:1px solid #f43f5e66; border-radius:12px;">
        <p style="margin:0 0 6px; font-size:11px; font-weight:700; text-transform:uppercase; letter-spacing:0.06em; color:#fda4af;">Motivo indicado por el administrador</p>
        <p style="margin:0; font-size:14px; line-height:1.6; color:#ffe4e6; white-space:pre-wrap;">{{reason}}</p>
      </div>
      <p style="margin:0 0 10px; color:#a1a1aa; font-size:12px;">
        <strong>Referencia enviada:</strong> <code style="padding:2px 6px; border-radius:6px; background:#27272a; color:#fbbf24;">{{reference}}</code>
      </p>
      <p style="margin:0; color:#71717a; font-size:12px; line-height:1.5;">
        Si consideras que se trata de un error o ya corregiste tu comprobante, puedes enviar una nueva solicitud desde la sección <strong>Suscripción</strong> en tu panel de TikSync.
      </p>`,
    }),
  },
  {
    key: 'MANUAL_PLAN_ASSIGNED',
    name: 'Asignación Manual de Plan',
    description:
      'Se envía al usuario cuando un administrador le asigna y activa directamente un plan de suscripción desde el panel.',
    defaultSubject: '¡Tu plan {{planName}} en TikSync ha sido activado!',
    availableVariables: [
      '{{userName}}',
      '{{username}}',
      '{{planName}}',
      '{{durationDays}}',
      '{{bonusDays}}',
      '{{startsAt}}',
      '{{expiresAt}}',
      '{{gamesList}}',
      '{{note}}',
    ],
    defaultBodyHtml: wrapEmailShell({
      borderColor: '#10b98155',
      badgeText: 'Plan Activado',
      badgeColor: '#34d399',
      titleHtml: '¡Tu plan <span style="color:#22d3ee;">{{planName}}</span> está activo!',
      bodyHtml: `<p style="margin:0 0 16px; color:#a1a1aa; font-size:14px; line-height:1.6;">
        Hola <strong style="color:#ffffff;">{{userName}}</strong> (<span style="color:#22d3ee;">@{{username}}</span>), un administrador ha activado una suscripción en tu cuenta de TikSync.
      </p>
      <div style="padding:18px; background:#18181b; border:1px solid #3f3f46; border-radius:14px; margin-bottom:18px;">
        <table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse; font-size:13px; color:#e4e4e7;">
          <tr>
            <td style="padding:6px 0; color:#a1a1aa;">Plan activado</td>
            <td style="padding:6px 0; text-align:right; font-weight:700; color:#ffffff;">{{planName}}</td>
          </tr>
          <tr>
            <td style="padding:6px 0; color:#a1a1aa;">Duración base / Días extra</td>
            <td style="padding:6px 0; text-align:right; font-weight:700; color:#34d399;">{{durationDays}} días (+{{bonusDays}} gratis)</td>
          </tr>
          <tr>
            <td style="padding:6px 0; color:#a1a1aa;">Fecha de inicio</td>
            <td style="padding:6px 0; text-align:right;">{{startsAt}}</td>
          </tr>
          <tr>
            <td style="padding:6px 0; color:#a1a1aa;">Fecha de vencimiento</td>
            <td style="padding:6px 0; text-align:right; font-weight:700; color:#22d3ee;">{{expiresAt}}</td>
          </tr>
          <tr>
            <td style="padding:6px 0; color:#a1a1aa;">Nota / Referencia</td>
            <td style="padding:6px 0; text-align:right; color:#fbbf24;">{{note}}</td>
          </tr>
        </table>
      </div>
      <div style="padding:14px 16px; background:#08334466; border:1px solid #06b6d455; border-radius:12px; margin-bottom:16px;">
        <p style="margin:0 0 6px; font-size:11px; font-weight:700; text-transform:uppercase; letter-spacing:0.06em; color:#67e8f9;">Juegos desbloqueados</p>
        <p style="margin:0; font-size:13px; color:#cffafe; line-height:1.6;">{{gamesList}}</p>
      </div>
      <p style="margin:0; color:#a1a1aa; font-size:13px; line-height:1.5;">
        ¡Todo listo! Ya puedes abrir tu panel de TikSync y conectar tu transmisión en vivo.
      </p>`,
    }),
  },
  {
    key: 'INVOICE',
    name: 'Factura / Recibo de Compra',
    description:
      'Se envía automáticamente al usuario como comprobante oficial tras la aprobación de un pago manual o un pago confirmado por PayPal / Binance Pay.',
    defaultSubject: 'Factura / Recibo {{receiptNumber}} — {{planName}} en TikSync',
    availableVariables: [
      '{{receiptNumber}}',
      '{{userName}}',
      '{{username}}',
      '{{userEmail}}',
      '{{planName}}',
      '{{basePrice}}',
      '{{discountInfo}}',
      '{{prorationInfo}}',
      '{{amount}}',
      '{{durationDays}}',
      '{{bonusDays}}',
      '{{paymentMethod}}',
      '{{reference}}',
      '{{startsAt}}',
      '{{expiresAt}}',
      '{{gamesList}}',
    ],
    defaultBodyHtml: wrapEmailShell({
      borderColor: '#22d3ee55',
      badgeText: 'Recibo {{receiptNumber}}',
      badgeColor: '#22d3ee',
      titleHtml: 'Comprobante de Compra — <span style="color:#e879f9;">TikSync</span>',
      bodyHtml: `<p style="margin:0 0 18px; color:#a1a1aa; font-size:14px; line-height:1.6;">
        Hola <strong style="color:#ffffff;">{{userName}}</strong>, tu pago ha sido confirmado exitosamente y tu suscripción ya se encuentra activa. Aquí tienes tu comprobante oficial de compra:
      </p>
      <div style="padding:18px; background:#141419; border:1px solid #27272a; border-radius:14px; margin-bottom:18px;">
        <table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse; font-size:12px; color:#d4d4d8;">
          <tr>
            <td style="padding:5px 0; color:#71717a;">Nº de Recibo</td>
            <td style="padding:5px 0; text-align:right; font-family:monospace; font-weight:700; color:#22d3ee;">{{receiptNumber}}</td>
          </tr>
          <tr>
            <td style="padding:5px 0; color:#71717a;">Cliente</td>
            <td style="padding:5px 0; text-align:right; color:#ffffff;">{{userName}} (@{{username}})</td>
          </tr>
          <tr>
            <td style="padding:5px 0; color:#71717a;">Correo</td>
            <td style="padding:5px 0; text-align:right; color:#d4d4d8;">{{userEmail}}</td>
          </tr>
          <tr>
            <td style="padding:5px 0; color:#71717a;">Método de pago</td>
            <td style="padding:5px 0; text-align:right; color:#ffffff;">{{paymentMethod}}</td>
          </tr>
          <tr>
            <td style="padding:5px 0; color:#71717a;">Referencia / TxID</td>
            <td style="padding:5px 0; text-align:right; font-family:monospace; color:#fbbf24;">{{reference}}</td>
          </tr>
          <tr>
            <td style="padding:5px 0; color:#71717a;">Vigencia</td>
            <td style="padding:5px 0; text-align:right; font-weight:700; color:#34d399;">{{startsAt}} → {{expiresAt}}</td>
          </tr>
        </table>
      </div>
      <div style="padding:18px; background:#18181b; border:1px solid #3f3f46; border-radius:14px; margin-bottom:18px;">
        <p style="margin:0 0 10px; font-size:11px; font-weight:700; text-transform:uppercase; letter-spacing:0.06em; color:#a1a1aa;">Resumen de Facturación</p>
        <table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse; font-size:13px; color:#e4e4e7;">
          <tr>
            <td style="padding:6px 0;">
              <strong style="color:#ffffff;">{{planName}}</strong>
              <div style="font-size:11px; color:#a1a1aa;">{{durationDays}} días base · +{{bonusDays}} días promocionales</div>
            </td>
            <td style="padding:6px 0; text-align:right; vertical-align:top;">{{basePrice}}</td>
          </tr>
          <tr>
            <td colspan="2" style="padding:4px 0; font-size:12px; color:#34d399;">{{discountInfo}}</td>
          </tr>
          <tr>
            <td colspan="2" style="padding:4px 0; font-size:12px; color:#e879f9;">{{prorationInfo}}</td>
          </tr>
          <tr>
            <td style="padding:12px 0 2px; border-top:1px solid #3f3f46; font-size:15px; font-weight:800; color:#ffffff;">Total Pagado</td>
            <td style="padding:12px 0 2px; border-top:1px solid #3f3f46; text-align:right; font-size:17px; font-weight:800; color:#34d399;">{{amount}}</td>
          </tr>
        </table>
      </div>
      <div style="padding:14px 16px; background:#08334466; border:1px solid #06b6d455; border-radius:12px;">
        <p style="margin:0 0 6px; font-size:11px; font-weight:700; text-transform:uppercase; letter-spacing:0.06em; color:#67e8f9;">Juegos desbloqueados</p>
        <p style="margin:0; font-size:13px; color:#cffafe; line-height:1.6;">{{gamesList}}</p>
      </div>`,
    }),
  },
  {
    key: 'TRIAL_STARTED',
    name: 'Comprobante de Suscripción con Días de Prueba',
    description:
      'Se envía automáticamente al usuario como comprobante oficial cuando activa un plan utilizando Días de Prueba Gratuita ($0.00).',
    defaultSubject: 'Comprobante de Prueba Gratuita — {{planName}} en TikSync',
    availableVariables: [
      '{{userName}}',
      '{{planName}}',
      '{{trialDays}}',
      '{{amount}}',
      '{{startsAt}}',
      '{{expiresAt}}',
      '{{gamesList}}',
    ],
    defaultBodyHtml: wrapEmailShell({
      borderColor: '#34d39966',
      badgeText: 'Comprobante · Prueba Gratuita',
      badgeColor: '#34d399',
      titleHtml: 'Tu prueba gratuita de <span style="color:#22d3ee;">{{planName}}</span> está activa',
      bodyHtml: `<p style="margin:0 0 18px; color:#a1a1aa; font-size:14px; line-height:1.6;">
        Hola <strong style="color:#ffffff;">{{userName}}</strong>, hemos activado exitosamente tu período de prueba gratuita en TikSync. Aquí tienes tu comprobante oficial de suscripción:
      </p>
      <div style="padding:18px; background:#141419; border:1px solid #27272a; border-radius:14px; margin-bottom:18px;">
        <table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse; font-size:13px; color:#d4d4d8;">
          <tr>
            <td style="padding:6px 0; color:#71717a;">Titular</td>
            <td style="padding:6px 0; text-align:right; font-weight:700; color:#ffffff;">{{userName}}</td>
          </tr>
          <tr>
            <td style="padding:6px 0; color:#71717a;">Plan en prueba</td>
            <td style="padding:6px 0; text-align:right; font-weight:700; color:#e879f9;">{{planName}}</td>
          </tr>
          <tr>
            <td style="padding:6px 0; color:#71717a;">Días de prueba otorgados</td>
            <td style="padding:6px 0; text-align:right; font-weight:700; color:#34d399;">{{trialDays}} día(s)</td>
          </tr>
          <tr>
            <td style="padding:6px 0; color:#71717a;">Fecha de inicio</td>
            <td style="padding:6px 0; text-align:right; color:#e4e4e7;">{{startsAt}}</td>
          </tr>
          <tr>
            <td style="padding:6px 0; color:#71717a;">Vencimiento exacto de la prueba</td>
            <td style="padding:6px 0; text-align:right; font-weight:800; color:#fbbf24;">{{expiresAt}}</td>
          </tr>
        </table>
      </div>
      <div style="padding:18px; background:#18181b; border:1px solid #3f3f46; border-radius:14px; margin-bottom:18px;">
        <p style="margin:0 0 10px; font-size:11px; font-weight:700; text-transform:uppercase; letter-spacing:0.06em; color:#a1a1aa;">Resumen del Comprobante</p>
        <table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse; font-size:13px; color:#e4e4e7;">
          <tr>
            <td style="padding:6px 0;">
              <strong style="color:#ffffff;">{{planName}}</strong>
              <div style="font-size:11px; color:#a1a1aa;">Acceso completo durante {{trialDays}} día(s) de prueba gratuita</div>
            </td>
            <td style="padding:6px 0; text-align:right; vertical-align:top; color:#34d399; font-weight:700;">$0.00</td>
          </tr>
          <tr>
            <td style="padding:12px 0 2px; border-top:1px solid #3f3f46; font-size:14px; font-weight:800; color:#ffffff;">Total Facturado</td>
            <td style="padding:12px 0 2px; border-top:1px solid #3f3f46; text-align:right; font-size:14px; font-weight:800; color:#34d399;">{{amount}}</td>
          </tr>
        </table>
      </div>
      <div style="padding:14px 16px; background:#08334466; border:1px solid #06b6d455; border-radius:12px; margin-bottom:16px;">
        <p style="margin:0 0 6px; font-size:11px; font-weight:700; text-transform:uppercase; letter-spacing:0.06em; color:#67e8f9;">Juegos desbloqueados</p>
        <p style="margin:0; font-size:13px; color:#cffafe; line-height:1.6;">{{gamesList}}</p>
      </div>
      <p style="margin:0; color:#a1a1aa; font-size:12px; line-height:1.6;">
        Recuerda que tu prueba gratuita finalizará el <strong style="color:#fbbf24;">{{expiresAt}}</strong>. Puedes actualizar a un plan completo en cualquier momento desde la sección <strong style="color:#e879f9;">Suscripción</strong> de tu panel para continuar sin interrupciones.
      </p>`,
    }),
  },
  {
    key: 'TRIAL_EXPIRING',
    name: 'Aviso de Vencimiento de Prueba Gratuita',
    description:
      'Se envía automáticamente al streamer antes de que expire su período de prueba gratuita según los días de anticipación configurados.',
    defaultSubject: 'Tu prueba gratuita de {{planName}} vence en {{daysLeft}} día(s) — TikSync',
    availableVariables: [
      '{{userName}}',
      '{{username}}',
      '{{planName}}',
      '{{daysLeft}}',
      '{{expiresAt}}',
    ],
    defaultBodyHtml: wrapEmailShell({
      borderColor: '#f59e0b66',
      badgeText: 'Prueba Gratuita por Vencer',
      badgeColor: '#fbbf24',
      titleHtml: 'Tu prueba de <span style="color:#22d3ee;">{{planName}}</span> vence pronto',
      bodyHtml: `<p style="margin:0 0 16px; color:#a1a1aa; font-size:14px; line-height:1.6;">
        Hola <strong style="color:#ffffff;">{{userName}}</strong> (<span style="color:#22d3ee;">@{{username}}</span>), queremos recordarte que tu período de prueba gratuita en TikSync está próximo a finalizar.
      </p>
      <div style="margin:20px 0; padding:18px; background:#18181b; border:1px solid #f59e0b55; border-radius:14px;">
        <table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse; font-size:13px; color:#e4e4e7;">
          <tr>
            <td style="padding:6px 0; color:#a1a1aa;">Plan en prueba</td>
            <td style="padding:6px 0; text-align:right; font-weight:700; color:#ffffff;">{{planName}}</td>
          </tr>
          <tr>
            <td style="padding:6px 0; color:#a1a1aa;">Tiempo restante</td>
            <td style="padding:6px 0; text-align:right; font-weight:800; color:#fbbf24;">{{daysLeft}} día(s)</td>
          </tr>
          <tr>
            <td style="padding:6px 0; color:#a1a1aa;">Fecha de vencimiento</td>
            <td style="padding:6px 0; text-align:right; font-weight:700; color:#22d3ee;">{{expiresAt}}</td>
          </tr>
        </table>
      </div>
      <p style="margin:0; color:#a1a1aa; font-size:13px; line-height:1.6;">
        Para evitar interrupciones en tus transmisiones de TikTok Live y conservar el acceso inmediato a tus juegos y reglas configuradas, ingresa a la sección <strong style="color:#e879f9;">Suscripción</strong> en tu panel de TikSync y activa tu plan definitivo antes del vencimiento.
      </p>`,
    }),
  },
  {
    key: 'ACCOUNT_DELETED',
    name: 'Confirmación de Eliminación de Cuenta',
    description:
      'Se envía automáticamente al correo del usuario cuando elimina su propia cuenta de TikSync de forma permanente.',
    defaultSubject: 'Confirmación de eliminación de tu cuenta en TikSync',
    availableVariables: ['{{userName}}', '{{email}}', '{{deletedAt}}'],
    defaultBodyHtml: wrapEmailShell({
      borderColor: '#f43f5e66',
      badgeText: 'Cuenta Eliminada',
      badgeColor: '#fb7185',
      titleHtml: 'Tu cuenta en <span style="color:#e879f9;">TikSync</span> ha sido eliminada',
      bodyHtml: `<p style="margin:0 0 16px; color:#a1a1aa; font-size:14px; line-height:1.65;">
        Hola <strong style="color:#ffffff;">{{userName}}</strong>, te confirmamos que tu cuenta de <strong style="color:#22d3ee;">TikSync</strong> asociada al correo <strong style="color:#ffffff;">{{email}}</strong> y todos sus datos asociados han sido eliminados permanentemente de nuestra plataforma.
      </p>
      <div style="margin:20px 0; padding:18px; background:#141419; border:1px solid #f43f5e55; border-radius:14px;">
        <table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse; font-size:13px; color:#e4e4e7;">
          <tr>
            <td style="padding:6px 0; color:#a1a1aa;">Titular</td>
            <td style="padding:6px 0; text-align:right; font-weight:700; color:#ffffff;">{{userName}}</td>
          </tr>
          <tr>
            <td style="padding:6px 0; color:#a1a1aa;">Correo eliminado</td>
            <td style="padding:6px 0; text-align:right; font-weight:700; color:#22d3ee;">{{email}}</td>
          </tr>
          <tr>
            <td style="padding:6px 0; color:#a1a1aa;">Fecha de eliminación</td>
            <td style="padding:6px 0; text-align:right; font-weight:700; color:#fb7185;">{{deletedAt}}</td>
          </tr>
        </table>
      </div>
      <div style="padding:14px 16px; background:#18181b; border:1px solid #27272a; border-radius:12px; font-size:12px; line-height:1.6; color:#a1a1aa; margin-bottom:16px;">
        <strong style="color:#e4e4e7;">¿Qué fue eliminado?</strong> Tu perfil, vinculaciones de TikTok Live y Roblox, reglas de eventos, configuraciones de juegos, suscripciones y reportes fueron borrados definitivamente y tus sesiones activas fueron desconectadas.
      </div>
      <p style="margin:0; color:#71717a; font-size:12px; line-height:1.6;">
        Gracias por haber formado parte de TikSync. Si en el futuro deseas volver a conectar tus transmisiones interactivas, siempre podrás crear una nueva cuenta. Si no reconoces esta acción, contáctanos de inmediato a través de nuestros canales oficiales de soporte.
      </p>`,
    }),
  },
];

export function getDefaultEmailTemplateDefinition(
  key: EmailTemplateKey,
): DefaultEmailTemplateDefinition {
  const found = DEFAULT_EMAIL_TEMPLATES.find((t) => t.key === key);
  if (!found) {
    throw new Error(`Definición de plantilla de correo desconocida: ${key}`);
  }
  return found;
}

/**
 * Plantilla de diagnóstico utilizada exclusivamente por el botón "Probar envío de correo"
 * de la sección SMTP en Configuración de Plataforma.
 */
export function buildSmtpDiagnosticEmail(params: {
  host: string;
  port: number;
  secure: boolean;
  from: string;
  source: 'database' | 'env';
  nowLabel: string;
}): { subject: string; html: string } {
  const sourceLabel =
    params.source === 'database' ? 'Panel Admin (Base de Datos)' : 'Variables de entorno (.env)';

  const bodyHtml = `<p style="margin:0 0 16px; color:#a1a1aa; font-size:14px; line-height:1.6;">
    Tu servidor SMTP está enviando correos correctamente. Los códigos de verificación, recuperación de contraseña, avisos de pagos y facturas electrónicas de TikSync ya se entregarán a través de esta configuración.
  </p>
  <div style="padding:16px; background:#18181b; border:1px solid #27272a; border-radius:12px; font-size:13px; line-height:1.8; color:#d4d4d8;">
    <div><strong style="color:#a1a1aa;">Origen:</strong> ${escapeHtml(sourceLabel)}</div>
    <div><strong style="color:#a1a1aa;">Servidor:</strong> ${escapeHtml(params.host)}:${params.port} (${params.secure ? 'SSL/TLS' : 'STARTTLS'})</div>
    <div><strong style="color:#a1a1aa;">Remitente:</strong> ${escapeHtml(params.from)}</div>
    <div><strong style="color:#a1a1aa;">Fecha:</strong> ${escapeHtml(params.nowLabel)}</div>
  </div>`;

  return {
    subject: 'TikSync — Correo de prueba SMTP exitoso',
    html: wrapEmailShell({
      borderColor: '#22d3ee55',
      badgeText: 'Prueba SMTP',
      badgeColor: '#22d3ee',
      titleHtml: 'Conexión SMTP verificada en <span style="color:#e879f9;">TikSync</span>',
      bodyHtml,
    }),
  };
}
