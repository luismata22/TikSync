import { prisma } from '../../db/prisma.js';
import { platformService } from '../platformService.js';
import { sendTemplatedEmail } from './mailer.js';
import { formatDateLongEs } from './templateEngine.js';

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const INITIAL_DELAY_MS = 10 * 1000; // 10 segundos tras arrancar el servidor
const CHECK_INTERVAL_MS = 60 * 60 * 1000; // Cada 1 hora

let startupTimer: ReturnType<typeof setTimeout> | null = null;
let recurringTimer: ReturnType<typeof setInterval> | null = null;
let isRunning = false;

/**
 * Consulta suscripciones de prueba gratuita (`isTrial: true`, `status: 'ACTIVE'`, `trialWarningSent: false`)
 * cuya fecha de vencimiento cae dentro de los próximos `trialWarningDaysBefore` días,
 * envía la plantilla `TRIAL_EXPIRING` y marca `trialWarningSent = true`.
 */
export async function runTrialExpiryWarningCheck(): Promise<{ checked: number; notified: number }> {
  if (isRunning) {
    return { checked: 0, notified: 0 };
  }

  isRunning = true;
  try {
    const daysBefore = await platformService.getTrialWarningDaysBefore();
    const now = new Date();
    const thresholdDate = new Date(now.getTime() + daysBefore * MS_PER_DAY);

    const expiringTrials = await prisma.userSubscription.findMany({
      where: {
        isTrial: true,
        status: 'ACTIVE',
        trialWarningSent: false,
        expiresAt: {
          gt: now,
          lte: thresholdDate,
        },
      },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            username: true,
            email: true,
            isActive: true,
          },
        },
        plan: {
          select: {
            id: true,
            name: true,
          },
        },
      },
    });

    let notified = 0;

    for (const sub of expiringTrials) {
      if (!sub.expiresAt || !sub.user.isActive) {
        continue;
      }

      const remainingMs = sub.expiresAt.getTime() - now.getTime();
      const daysLeft = Math.max(1, Math.ceil(remainingMs / MS_PER_DAY));
      const expiresAtFormatted = formatDateLongEs(sub.expiresAt);

      try {
        const result = await sendTemplatedEmail('TRIAL_EXPIRING', sub.user.email, {
          userName: sub.user.name,
          username: sub.user.username,
          planName: sub.plan.name,
          daysLeft: String(daysLeft),
          expiresAt: expiresAtFormatted,
        });

        await prisma.userSubscription.update({
          where: { id: sub.id },
          data: { trialWarningSent: true },
        });

        notified += 1;
        console.log(
          `[TrialExpiryJob] Aviso procesado para @${sub.user.username} (${sub.plan.name}, ${daysLeft}d) vía ${result.deliveredVia}.`,
        );
      } catch (error: unknown) {
        console.error(
          `[TrialExpiryJob] Error procesando aviso de prueba para suscripción ${sub.id}:`,
          error,
        );
      }
    }

    return {
      checked: expiringTrials.length,
      notified,
    };
  } catch (error: unknown) {
    console.error('[TrialExpiryJob] Error general verificando vencimientos de prueba:', error);
    return { checked: 0, notified: 0 };
  } finally {
    isRunning = false;
  }
}

/**
 * Inicia la tarea periódica de aviso de vencimiento de pruebas gratuitas:
 * - Primera ejecución a los 10 segundos de iniciar el servidor.
 * - Ejecuciones recurrentes cada 1 hora.
 */
export function startTrialExpiryJob(): void {
  stopTrialExpiryJob();

  startupTimer = setTimeout(() => {
    void runTrialExpiryWarningCheck();
  }, INITIAL_DELAY_MS);
  startupTimer.unref?.();

  recurringTimer = setInterval(() => {
    void runTrialExpiryWarningCheck();
  }, CHECK_INTERVAL_MS);
  recurringTimer.unref?.();

  console.log(
    '[TrialExpiryJob] Programado: primera revisión en 10s y verificaciones periódicas cada 1 hora.',
  );
}

/**
 * Detiene los temporizadores activos (útil durante el apagado elegante del servidor).
 */
export function stopTrialExpiryJob(): void {
  if (startupTimer) {
    clearTimeout(startupTimer);
    startupTimer = null;
  }
  if (recurringTimer) {
    clearInterval(recurringTimer);
    recurringTimer = null;
  }
}
