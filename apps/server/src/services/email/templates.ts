import type { ProrationBreakdown } from '@tiksync/shared';

export interface RenderedEmailTemplate {
  subject: string;
  text: string;
  html: string;
}

export function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatUsd(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `$${safe.toFixed(2)} USD`;
}

function formatDateLongEs(date: Date): string {
  return date.toLocaleDateString('es-ES', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
}

function formatReceiptNumber(subscriptionId: string, createdAt: Date): string {
  const y = createdAt.getFullYear();
  const m = String(createdAt.getMonth() + 1).padStart(2, '0');
  const d = String(createdAt.getDate()).padStart(2, '0');
  const suffix = subscriptionId.replace(/-/g, '').slice(0, 8).toUpperCase();
  return `TS-${y}${m}${d}-${suffix}`;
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
    'Este correo fue enviado automáticamente por TikSync. Si necesitas ayuda, responde a nuestros canales oficiales de soporte.';

  return `
    <div style="margin:0; padding:24px 12px; background:#050507; font-family:Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; color:#f4f4f5;">
      <div style="max-width:600px; margin:0 auto; background:#09090b; border:1px solid ${params.borderColor}; border-radius:18px; overflow:hidden; box-shadow:0 16px 40px rgba(0,0,0,0.45);">
        <div style="padding:22px 28px; background:linear-gradient(135deg, #111118 0%, #170d24 60%, #091d26 100%); border-bottom:1px solid #27272a;">
          <div style="display:inline-block; padding:4px 10px; border-radius:999px; font-size:10px; font-weight:700; letter-spacing:0.08em; text-transform:uppercase; color:${params.badgeColor}; border:1px solid ${params.badgeColor}55; background:${params.badgeColor}18; margin-bottom:10px;">
            ${escapeHtml(params.badgeText)}
          </div>
          <h1 style="margin:0; font-size:21px; line-height:1.3; font-weight:800; color:#ffffff;">
            ${params.titleHtml}
          </h1>
        </div>
        <div style="padding:26px 28px;">
          ${params.bodyHtml}
        </div>
        <div style="padding:16px 28px; background:#0c0c10; border-top:1px solid #1f1f25; font-size:11px; line-height:1.6; color:#71717a;">
          ${escapeHtml(footer)}
        </div>
      </div>
    </div>
  `;
}

// ============================================================================
// 0. Plantillas base: Verificación de Correo y Correo de Prueba SMTP
// ============================================================================

export function buildVerificationEmailTemplate(params: {
  username: string;
  code: string;
}): RenderedEmailTemplate {
  const subject = `Tu código de verificación de TikSync: ${params.code}`;
  const text = [
    `Hola @${params.username},`,
    '',
    'Gracias por registrarte en TikSync.',
    `Tu código de verificación de 6 dígitos es: ${params.code}`,
    '',
    'Este código expira en 15 minutos. Si no solicitaste esta cuenta, puedes ignorar este mensaje.',
  ].join('\n');

  const bodyHtml = `
    <p style="margin:0 0 16px; color:#a1a1aa; font-size:14px; line-height:1.6;">
      Hola <strong style="color:#22d3ee;">@${escapeHtml(params.username)}</strong>, ingresa el siguiente código de 6 dígitos para confirmar tu correo y activar tu cuenta de streamer:
    </p>
    <div style="margin:22px 0; padding:18px; background:#18181b; border:1px solid #3f3f46; border-radius:14px; text-align:center; letter-spacing:10px; font-size:32px; font-weight:800; color:#22d3ee; font-family:monospace;">
      ${escapeHtml(params.code)}
    </div>
    <p style="margin:0; color:#71717a; font-size:12px;">
      Este código expira en 15 minutos. Si no creaste esta cuenta, puedes ignorar este correo.
    </p>
  `;

  return {
    subject,
    text,
    html: wrapEmailShell({
      borderColor: '#27272a',
      badgeText: 'Verificación de Cuenta',
      badgeColor: '#22d3ee',
      titleHtml: 'Confirma tu correo en <span style="color:#e879f9;">TikSync</span>',
      bodyHtml,
    }),
  };
}

export function buildTestEmailTemplate(params: {
  host: string;
  port: number;
  secure: boolean;
  from: string;
  source: 'database' | 'env';
  nowLabel: string;
}): RenderedEmailTemplate {
  const subject = 'TikSync — Correo de prueba SMTP exitoso';
  const sourceLabel =
    params.source === 'database' ? 'Panel Admin (Base de Datos)' : 'Variables de entorno (.env)';

  const text = [
    '¡Hola!',
    '',
    'Este es un correo de prueba enviado desde la Configuración de Plataforma de TikSync.',
    `Origen de credenciales: ${sourceLabel}`,
    `Servidor SMTP: ${params.host}:${params.port}`,
    `Fecha y hora: ${params.nowLabel}`,
  ].join('\n');

  const bodyHtml = `
    <p style="margin:0 0 16px; color:#a1a1aa; font-size:14px; line-height:1.6;">
      Tu servidor SMTP está enviando correos correctamente. Los códigos de verificación, avisos de pagos y facturas electrónicas de TikSync ya se entregarán a través de esta configuración.
    </p>
    <div style="padding:16px; background:#18181b; border:1px solid #27272a; border-radius:12px; font-size:13px; line-height:1.8; color:#d4d4d8;">
      <div><strong style="color:#a1a1aa;">Origen:</strong> ${escapeHtml(sourceLabel)}</div>
      <div><strong style="color:#a1a1aa;">Servidor:</strong> ${escapeHtml(params.host)}:${params.port} (${params.secure ? 'SSL/TLS' : 'STARTTLS'})</div>
      <div><strong style="color:#a1a1aa;">Remitente:</strong> ${escapeHtml(params.from)}</div>
      <div><strong style="color:#a1a1aa;">Fecha:</strong> ${escapeHtml(params.nowLabel)}</div>
    </div>
  `;

  return {
    subject,
    text,
    html: wrapEmailShell({
      borderColor: '#22d3ee55',
      badgeText: 'Prueba SMTP',
      badgeColor: '#22d3ee',
      titleHtml: 'Conexión SMTP verificada en <span style="color:#e879f9;">TikSync</span>',
      bodyHtml,
    }),
  };
}

// ============================================================================
// 1. Pago Manual en Revisión (Hacia el Admin)
// ============================================================================

export function buildPaymentPendingAdminEmailTemplate(params: {
  username: string;
  userName: string;
  userEmail: string;
  planName: string;
  amountPaid: number;
  paymentMethodName: string;
  paymentReference: string | null;
  proration?: ProrationBreakdown | null;
}): RenderedEmailTemplate {
  const amountLabel = formatUsd(params.amountPaid);
  const refLabel = params.paymentReference || 'Sin referencia';

  const subject = `[TikSync] Nuevo pago manual en revisión: @${params.username} (${params.planName})`;
  const textLines = [
    'Se ha recibido un nuevo comprobante de pago manual pendiente de revisión en TikSync:',
    '',
    `Cliente    : ${params.userName} (@${params.username})`,
    `Correo     : ${params.userEmail}`,
    `Plan       : ${params.planName}`,
    `Monto      : ${amountLabel}`,
    `Método     : ${params.paymentMethodName}`,
    `Referencia : ${refLabel}`,
  ];

  if (params.proration) {
    textLines.push(
      `Upgrade    : Desde ${params.proration.currentPlanName} (Saldo a favor: -${formatUsd(params.proration.creditAmount)} por ${params.proration.remainingDays} días restantes)`,
    );
  }

  textLines.push(
    '',
    'Ingresa a Panel de Administración -> Suscripciones y Pagos para aprobar o rechazar la solicitud.',
  );

  const prorationHtml = params.proration
    ? `<div style="margin-top:8px; padding-top:8px; border-top:1px dashed #3f3f46; color:#c084fc;">
         <strong>Prorrateo (Upgrade):</strong> Desde ${escapeHtml(params.proration.currentPlanName)} · Saldo a favor: <strong>-${escapeHtml(formatUsd(params.proration.creditAmount))}</strong> (${params.proration.remainingDays} días restantes)
       </div>`
    : '';

  const bodyHtml = `
    <p style="margin:0 0 16px; color:#a1a1aa; font-size:14px; line-height:1.6;">
      Un streamer ha enviado un comprobante de pago manual que requiere tu verificación para activar el plan:
    </p>
    <div style="padding:18px; background:#18181b; border:1px solid #3f3f46; border-radius:12px; font-size:13px; line-height:1.85; color:#e4e4e7;">
      <div><strong style="color:#a1a1aa;">Usuario:</strong> <strong style="color:#ffffff;">${escapeHtml(params.userName)}</strong> (<span style="color:#22d3ee;">@${escapeHtml(params.username)}</span>)</div>
      <div><strong style="color:#a1a1aa;">Correo:</strong> ${escapeHtml(params.userEmail)}</div>
      <div><strong style="color:#a1a1aa;">Plan solicitado:</strong> <strong style="color:#ffffff;">${escapeHtml(params.planName)}</strong></div>
      <div><strong style="color:#a1a1aa;">Monto a validar:</strong> <strong style="color:#34d399;">${escapeHtml(amountLabel)}</strong></div>
      <div><strong style="color:#a1a1aa;">Método de pago:</strong> ${escapeHtml(params.paymentMethodName)}</div>
      <div><strong style="color:#a1a1aa;">Referencia:</strong> <code style="padding:2px 6px; border-radius:6px; background:#27272a; color:#fbbf24;">${escapeHtml(refLabel)}</code></div>
      ${prorationHtml}
    </div>
    <p style="margin:16px 0 0; color:#a1a1aa; font-size:12px;">
      Revisa y procesa esta solicitud en <strong style="color:#ffffff;">Panel Admin → Suscripciones y Pagos</strong>.
    </p>
  `;

  return {
    subject,
    text: textLines.join('\n'),
    html: wrapEmailShell({
      borderColor: '#f59e0b55',
      badgeText: 'Acción Requerida · Admin',
      badgeColor: '#fbbf24',
      titleHtml: 'Nuevo pago manual en revisión — <span style="color:#22d3ee;">TikSync</span>',
      bodyHtml,
    }),
  };
}

// ============================================================================
// 2. Rechazo de Pago (Hacia el Usuario)
// ============================================================================

export function buildSubscriptionRejectedEmailTemplate(params: {
  username: string;
  planName: string;
  amountPaid: number;
  paymentReference: string | null;
  reason: string;
}): RenderedEmailTemplate {
  const amountLabel = formatUsd(params.amountPaid);
  const refLabel = params.paymentReference || 'Sin referencia';

  const subject = `TikSync: Tu comprobante de pago para ${params.planName} fue rechazado`;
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

  const bodyHtml = `
    <p style="margin:0 0 16px; color:#a1a1aa; font-size:14px; line-height:1.6;">
      Hola <strong style="color:#22d3ee;">@${escapeHtml(params.username)}</strong>, lamentamos informarte que tu comprobante para el plan <strong style="color:#ffffff;">${escapeHtml(params.planName)}</strong> (${escapeHtml(amountLabel)}) no pudo ser aprobado.
    </p>
    <div style="margin:18px 0; padding:16px; background:#18181b; border:1px solid #f43f5e66; border-radius:12px;">
      <p style="margin:0 0 6px; font-size:11px; font-weight:700; text-transform:uppercase; letter-spacing:0.06em; color:#fda4af;">Motivo indicado por el administrador</p>
      <p style="margin:0; font-size:14px; line-height:1.6; color:#ffe4e6; white-space:pre-wrap;">${escapeHtml(params.reason)}</p>
    </div>
    <p style="margin:0 0 10px; color:#a1a1aa; font-size:12px;">
      <strong>Referencia enviada:</strong> <code style="padding:2px 6px; border-radius:6px; background:#27272a; color:#fbbf24;">${escapeHtml(refLabel)}</code>
    </p>
    <p style="margin:0; color:#71717a; font-size:12px; line-height:1.5;">
      Si consideras que se trata de un error o ya corregiste tu comprobante, puedes enviar una nueva solicitud desde la pestaña <strong>Suscripción</strong> en tu panel de TikSync.
    </p>
  `;

  return {
    subject,
    text,
    html: wrapEmailShell({
      borderColor: '#f43f5e55',
      badgeText: 'Comprobante Rechazado',
      badgeColor: '#fb7185',
      titleHtml: 'Solicitud de pago rechazada — <span style="color:#e879f9;">TikSync</span>',
      bodyHtml,
    }),
  };
}

// ============================================================================
// 3. Asignación Manual de Plan (Hacia el Usuario)
// ============================================================================

export function buildManualPlanAssignedEmailTemplate(params: {
  userName: string;
  username: string;
  planName: string;
  durationDays: number;
  bonusDaysGranted: number;
  startsAt: Date;
  expiresAt: Date;
  includedGames: string[];
  note: string | null;
}): RenderedEmailTemplate {
  const totalDays = params.durationDays + params.bonusDaysGranted;
  const startLabel = formatDateLongEs(params.startsAt);
  const expiresLabel = formatDateLongEs(params.expiresAt);
  const gamesListText =
    params.includedGames.length > 0
      ? params.includedGames.map((g) => `  • ${g}`).join('\n')
      : '  • Catálogo configurado en tu plan';

  const subject = `¡Tu plan ${params.planName} en TikSync ha sido activado!`;
  const text = [
    `Hola ${params.userName} (@${params.username}),`,
    '',
    `Un administrador de TikSync ha activado manualmente el plan "${params.planName}" en tu cuenta.`,
    '',
    `Duración total      : ${totalDays} días (${params.durationDays} base${params.bonusDaysGranted > 0 ? ` + ${params.bonusDaysGranted} días gratis` : ''})`,
    `Fecha de inicio     : ${startLabel}`,
    `Fecha de vencimiento: ${expiresLabel}`,
    params.note ? `Nota / Referencia   : ${params.note}` : '',
    '',
    'Juegos desbloqueados:',
    gamesListText,
    '',
    'Ya puedes ingresar a tu panel de TikSync y configurar tus reglas e interacciones en vivo.',
  ]
    .filter((line) => line !== undefined)
    .join('\n');

  const gamesHtml =
    params.includedGames.length > 0
      ? params.includedGames
          .map(
            (g) =>
              `<span style="display:inline-block; margin:3px 6px 3px 0; padding:5px 10px; border-radius:8px; background:#083344; border:1px solid #06b6d455; color:#67e8f9; font-size:12px; font-weight:600;">🎮 ${escapeHtml(g)}</span>`,
          )
          .join('')
      : '<span style="color:#a1a1aa; font-size:12px;">Catálogo activo asignado al plan</span>';

  const bodyHtml = `
    <p style="margin:0 0 16px; color:#a1a1aa; font-size:14px; line-height:1.6;">
      Hola <strong style="color:#ffffff;">${escapeHtml(params.userName)}</strong> (<span style="color:#22d3ee;">@${escapeHtml(params.username)}</span>), un administrador ha activado manualmente una suscripción en tu cuenta de TikSync.
    </p>

    <div style="padding:18px; background:#18181b; border:1px solid #3f3f46; border-radius:14px; margin-bottom:18px;">
      <table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse; font-size:13px; color:#e4e4e7;">
        <tr>
          <td style="padding:6px 0; color:#a1a1aa;">Plan activado</td>
          <td style="padding:6px 0; text-align:right; font-weight:700; color:#ffffff;">${escapeHtml(params.planName)}</td>
        </tr>
        <tr>
          <td style="padding:6px 0; color:#a1a1aa;">Vigencia total</td>
          <td style="padding:6px 0; text-align:right; font-weight:700; color:#34d399;">
            ${totalDays} días${params.bonusDaysGranted > 0 ? ` (+${params.bonusDaysGranted} gratis)` : ''}
          </td>
        </tr>
        <tr>
          <td style="padding:6px 0; color:#a1a1aa;">Fecha de inicio</td>
          <td style="padding:6px 0; text-align:right;">${escapeHtml(startLabel)}</td>
        </tr>
        <tr>
          <td style="padding:6px 0; color:#a1a1aa;">Fecha de vencimiento</td>
          <td style="padding:6px 0; text-align:right; font-weight:700; color:#22d3ee;">${escapeHtml(expiresLabel)}</td>
        </tr>
        ${
          params.note
            ? `<tr>
                 <td style="padding:6px 0; color:#a1a1aa;">Nota</td>
                 <td style="padding:6px 0; text-align:right; color:#fbbf24;">${escapeHtml(params.note)}</td>
               </tr>`
            : ''
        }
      </table>
    </div>

    <div style="margin-bottom:14px;">
      <p style="margin:0 0 8px; font-size:11px; font-weight:700; text-transform:uppercase; letter-spacing:0.06em; color:#a1a1aa;">Juegos incluidos en tu plan</p>
      <div>${gamesHtml}</div>
    </div>

    <p style="margin:16px 0 0; color:#a1a1aa; font-size:13px; line-height:1.5;">
      ¡Todo listo! Ya puedes abrir tu panel de TikSync y conectar tu transmisión en vivo.
    </p>
  `;

  return {
    subject,
    text,
    html: wrapEmailShell({
      borderColor: '#10b98155',
      badgeText: 'Plan Activado',
      badgeColor: '#34d399',
      titleHtml: '¡Tu plan <span style="color:#22d3ee;">' + escapeHtml(params.planName) + '</span> está activo!',
      bodyHtml,
    }),
  };
}

// ============================================================================
// 4. Factura / Recibo de Compra (Hacia el Usuario)
// ============================================================================

export function buildPurchaseInvoiceEmailTemplate(params: {
  subscriptionId: string;
  userName: string;
  username: string;
  userEmail: string;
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
}): RenderedEmailTemplate {
  const receiptNumber = formatReceiptNumber(params.subscriptionId, params.startsAt);
  const startLabel = formatDateLongEs(params.startsAt);
  const expiresLabel = formatDateLongEs(params.expiresAt);
  const discountSaved = Math.max(
    0,
    Math.round((params.planBasePrice - params.planDiscountedPrice) * 100) / 100,
  );
  const totalDays = params.durationDays + params.bonusDaysGranted;

  const subject = `Factura / Recibo ${receiptNumber} — ${params.planName} en TikSync`;

  const textLines = [
    `FACTURA / COMPROBANTE DE COMPRA — TIKSYNC`,
    `==================================================`,
    `Número de recibo    : ${receiptNumber}`,
    `Cliente             : ${params.userName} (@${params.username})`,
    `Correo              : ${params.userEmail}`,
    `Plan adquirido      : ${params.planName}`,
    `Método de pago      : ${params.paymentMethodName}`,
    params.transactionReference ? `Referencia / TxID   : ${params.transactionReference}` : null,
    `Fecha de inicio     : ${startLabel}`,
    `Fecha de renovación : ${expiresLabel} (${totalDays} días totales)`,
    '',
    'DESGLOSE:',
    `  Precio base del plan : ${formatUsd(params.planBasePrice)}`,
    discountSaved > 0
      ? `  Descuento (-${params.planDiscountPercent}%)      : -${formatUsd(discountSaved)}`
      : null,
    params.proration && params.proration.creditAmount > 0
      ? `  Saldo a favor (${params.proration.remainingDays} días de ${params.proration.currentPlanName}): -${formatUsd(params.proration.creditAmount)}`
      : null,
    `  TOTAL PAGADO         : ${formatUsd(params.amountPaid)}`,
    '',
    params.bonusDaysGranted > 0
      ? `Días gratis promocionales incluidos: +${params.bonusDaysGranted} días`
      : null,
    params.includedGames.length > 0
      ? `Juegos desbloqueados: ${params.includedGames.join(', ')}`
      : null,
    '',
    '¡Gracias por confiar en TikSync!',
  ].filter((line): line is string => line !== null);

  const gamesHtml =
    params.includedGames.length > 0
      ? params.includedGames
          .map(
            (g) =>
              `<span style="display:inline-block; margin:3px 6px 3px 0; padding:4px 9px; border-radius:8px; background:#083344; border:1px solid #06b6d455; color:#67e8f9; font-size:11px; font-weight:600;">🎮 ${escapeHtml(g)}</span>`,
          )
          .join('')
      : '<span style="color:#a1a1aa; font-size:12px;">Juegos activos de tu suscripción</span>';

  const bodyHtml = `
    <p style="margin:0 0 18px; color:#a1a1aa; font-size:14px; line-height:1.6;">
      Hola <strong style="color:#ffffff;">${escapeHtml(params.userName)}</strong>, tu pago ha sido confirmado exitosamente y tu suscripción ya se encuentra activa. Aquí tienes tu comprobante oficial de compra:
    </p>

    <div style="padding:18px; background:#141419; border:1px solid #27272a; border-radius:14px; margin-bottom:18px;">
      <table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse; font-size:12px; color:#d4d4d8;">
        <tr>
          <td style="padding:5px 0; color:#71717a;">Nº de Recibo</td>
          <td style="padding:5px 0; text-align:right; font-family:monospace; font-weight:700; color:#22d3ee;">${escapeHtml(receiptNumber)}</td>
        </tr>
        <tr>
          <td style="padding:5px 0; color:#71717a;">Cliente</td>
          <td style="padding:5px 0; text-align:right; color:#ffffff;">${escapeHtml(params.userName)} (@${escapeHtml(params.username)})</td>
        </tr>
        <tr>
          <td style="padding:5px 0; color:#71717a;">Método de pago</td>
          <td style="padding:5px 0; text-align:right; color:#ffffff;">${escapeHtml(params.paymentMethodName)}</td>
        </tr>
        ${
          params.transactionReference
            ? `<tr>
                 <td style="padding:5px 0; color:#71717a;">Referencia / Transacción</td>
                 <td style="padding:5px 0; text-align:right; font-family:monospace; color:#fbbf24;">${escapeHtml(params.transactionReference)}</td>
               </tr>`
            : ''
        }
        <tr>
          <td style="padding:5px 0; color:#71717a;">Fecha de inicio</td>
          <td style="padding:5px 0; text-align:right;">${escapeHtml(startLabel)}</td>
        </tr>
        <tr>
          <td style="padding:5px 0; color:#71717a;">Fecha de renovación</td>
          <td style="padding:5px 0; text-align:right; font-weight:700; color:#34d399;">${escapeHtml(expiresLabel)}</td>
        </tr>
      </table>
    </div>

    <div style="padding:18px; background:#18181b; border:1px solid #3f3f46; border-radius:14px; margin-bottom:18px;">
      <p style="margin:0 0 10px; font-size:11px; font-weight:700; text-transform:uppercase; letter-spacing:0.06em; color:#a1a1aa;">Resumen de Facturación</p>
      <table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse; font-size:13px; color:#e4e4e7;">
        <tr>
          <td style="padding:6px 0;">
            <strong style="color:#ffffff;">${escapeHtml(params.planName)}</strong>
            <div style="font-size:11px; color:#a1a1aa;">
              ${params.durationDays} días base${params.bonusDaysGranted > 0 ? ` + ${params.bonusDaysGranted} días gratis promocionales` : ''}
            </div>
          </td>
          <td style="padding:6px 0; text-align:right; vertical-align:top;">${escapeHtml(formatUsd(params.planBasePrice))}</td>
        </tr>
        ${
          discountSaved > 0
            ? `<tr>
                 <td style="padding:6px 0; color:#34d399;">Descuento del plan (-${params.planDiscountPercent}%)</td>
                 <td style="padding:6px 0; text-align:right; color:#34d399;">-${escapeHtml(formatUsd(discountSaved))}</td>
               </tr>`
            : ''
        }
        ${
          params.proration && params.proration.creditAmount > 0
            ? `<tr>
                 <td style="padding:6px 0; color:#e879f9;">
                   Saldo a favor por prorrateo
                   <div style="font-size:11px; color:#c084fc;">${params.proration.remainingDays} días restantes de ${escapeHtml(params.proration.currentPlanName)}</div>
                 </td>
                 <td style="padding:6px 0; text-align:right; vertical-align:top; color:#e879f9;">-${escapeHtml(formatUsd(params.proration.creditAmount))}</td>
               </tr>`
            : ''
        }
        <tr>
          <td style="padding:12px 0 2px; border-top:1px solid #3f3f46; font-size:15px; font-weight:800; color:#ffffff;">Total Pagado</td>
          <td style="padding:12px 0 2px; border-top:1px solid #3f3f46; text-align:right; font-size:17px; font-weight:800; color:#34d399;">${escapeHtml(formatUsd(params.amountPaid))}</td>
        </tr>
      </table>
    </div>

    <div>
      <p style="margin:0 0 8px; font-size:11px; font-weight:700; text-transform:uppercase; letter-spacing:0.06em; color:#a1a1aa;">Juegos desbloqueados</p>
      <div>${gamesHtml}</div>
    </div>
  `;

  return {
    subject,
    text: textLines.join('\n'),
    html: wrapEmailShell({
      borderColor: '#22d3ee55',
      badgeText: `Recibo ${receiptNumber}`,
      badgeColor: '#22d3ee',
      titleHtml: 'Comprobante de Compra — <span style="color:#e879f9;">TikSync</span>',
      bodyHtml,
    }),
  };
}
