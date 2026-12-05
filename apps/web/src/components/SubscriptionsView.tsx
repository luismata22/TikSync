import { CheckCircle2, Crown, Sparkles, Zap } from 'lucide-react';
import { useTikSyncStore } from '../store/useTikSyncStore';

const PLAN_CARDS = [
  {
    id: 'FREE',
    name: 'Plan Free',
    price: '$0 / mes',
    description: 'Ideal para comenzar a conectar tus streams de TikTok Live con Roblox.',
    features: [
      'Conexión en tiempo real TikTok Live ↔ Roblox',
      'Catálogo regional de regalos con caché automática',
      'Personalización de columnas Sabotajes / Ayudas',
      'Simulador de eventos integrado',
    ],
  },
  {
    id: 'PRO',
    name: 'Plan PRO',
    price: 'Próximamente',
    description: 'Para streamers frecuentes que buscan prioridad y herramientas avanzadas.',
    features: [
      'Todo lo incluido en el Plan Free',
      'Múltiples perfiles de reglas y presets por juego',
      'Prioridad en cola de eventos de alta concurrencia',
      'Soporte preferencial por Discord',
    ],
  },
  {
    id: 'VIP',
    name: 'Plan VIP / Partner',
    price: 'Por invitación',
    description: 'Para creadores destacados con juegos personalizados y acceso anticipado.',
    features: [
      'Todo lo incluido en el Plan PRO',
      'Acceso anticipado a nuevos juegos interactivos',
      'Métricas históricas extendidas y eventos exclusivos',
      'Integraciones personalizadas para torneos',
    ],
  },
] as const;

/**
 * Vista "Suscripción y Plan" (sección `subscriptions` del menú granular).
 * Preparada para futuras suscripciones, mostrando el estado real del usuario actual.
 */
export function SubscriptionsView() {
  const user = useTikSyncStore((s) => s.user);
  const currentPlan = user?.subscriptionStatus ?? 'FREE';

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-white">Suscripción y Plan</h2>
          <p className="mt-1 text-sm text-zinc-400">
            Consulta el estado actual de tu cuenta y los beneficios disponibles en TikSync.
          </p>
        </div>

        <div className="inline-flex items-center gap-2 rounded-2xl border border-cyan-500/30 bg-cyan-500/10 px-4 py-2 text-xs font-semibold text-cyan-200">
          <Crown className="h-4 w-4 text-amber-300" />
          Tu plan actual: <span className="font-bold uppercase">{currentPlan}</span>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        {PLAN_CARDS.map((plan) => {
          const isCurrent = plan.id === currentPlan;
          return (
            <div
              key={plan.id}
              className={`flex flex-col justify-between rounded-2xl border p-6 ${
                isCurrent
                  ? 'border-fuchsia-500/50 bg-gradient-to-b from-fuchsia-500/15 via-zinc-900/80 to-zinc-900 shadow-lg shadow-fuchsia-950/25'
                  : 'border-zinc-800 bg-zinc-900/60'
              }`}
            >
              <div>
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-sm font-bold text-white">
                    {plan.id === 'FREE' ? (
                      <Zap className="h-4 w-4 text-cyan-400" />
                    ) : plan.id === 'PRO' ? (
                      <Sparkles className="h-4 w-4 text-fuchsia-400" />
                    ) : (
                      <Crown className="h-4 w-4 text-amber-400" />
                    )}
                    {plan.name}
                  </span>
                  {isCurrent && (
                    <span className="rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[10px] font-bold text-emerald-300 uppercase">
                      Activo
                    </span>
                  )}
                </div>

                <p className="mt-3 text-2xl font-extrabold text-white">{plan.price}</p>
                <p className="mt-1 text-xs text-zinc-400">{plan.description}</p>

                <ul className="mt-5 space-y-2.5 text-xs text-zinc-300">
                  {plan.features.map((feat) => (
                    <li key={feat} className="flex items-start gap-2">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cyan-400" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="mt-6 border-t border-zinc-800 pt-4">
                <button
                  type="button"
                  disabled
                  className={`w-full rounded-xl px-4 py-2 text-xs font-semibold ${
                    isCurrent
                      ? 'border border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                      : 'border border-zinc-800 bg-zinc-950 text-zinc-500'
                  }`}
                >
                  {isCurrent ? 'Plan Actual' : 'Disponible Próximamente'}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
