import type { ActionParams, TikSyncWebClient, WebGameEventPayload } from '@tiksync/web-sdk';
import type { SubwayRunnerEngine } from './SubwayRunnerEngine';
import {
  resolveSubwayActionKey,
  SUBWAY_ACTIONS_META,
  type ActionAlertPayload,
  type LaneIndex,
  type SubwayActionKey,
  type ViewerAttribution,
} from './types';

function readParamNumber(params: ActionParams | undefined, key: string): number | undefined {
  if (!params) return undefined;
  const val = params[key];
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string') {
    const parsed = Number(val);
    if (Number.isFinite(parsed)) return parsed;
  }
  return undefined;
}

function resolveOptionalLane(params: ActionParams | undefined): LaneIndex | undefined {
  const raw = readParamNumber(params, 'lane');
  if (raw === -1 || raw === 0 || raw === 1) return raw;
  return undefined;
}

export interface ActionExecutionCallbacks {
  onActionAlert: (alert: ActionAlertPayload) => void;
}

/**
 * ActionHandlers: Despacha las 12 acciones oficiales (6 Sabotajes + 6 Ayudas)
 * y alias retrocompatibles desde eventos de TikTok Live (`@tiksync/web-sdk`)
 * o desde el simulador del Panel de Streamer.
 */
export class ActionHandlers {
  private readonly engine: SubwayRunnerEngine;
  private readonly callbacks: ActionExecutionCallbacks;

  constructor(engine: SubwayRunnerEngine, callbacks: ActionExecutionCallbacks) {
    this.engine = engine;
    this.callbacks = callbacks;
  }

  public execute(
    rawActionKey: string,
    viewer: ViewerAttribution,
    params?: ActionParams,
  ): boolean {
    const actionKey = resolveSubwayActionKey(rawActionKey);
    if (!actionKey) {
      return false;
    }

    const meta = SUBWAY_ACTIONS_META[actionKey];
    const bonusMeters = readParamNumber(params, 'bonusMeters');
    if (bonusMeters && bonusMeters > 0) {
      this.engine.addBonusDistance(bonusMeters);
    }

    let subtitle = meta.label;

    switch (actionKey) {
      // --- 6 SABOTAJES ---
      case 'SPAWN_TRAIN_BLUE': {
        const lane = resolveOptionalLane(params);
        const speed = readParamNumber(params, 'speed') ?? 26;
        this.engine.triggerSpawnTrainBlue(lane, speed);
        subtitle = '¡Tren Azul Expreso en camino!';
        break;
      }
      case 'SPAWN_METEOR_MADARA': {
        const lane = resolveOptionalLane(params);
        const count = readParamNumber(params, 'meteorCount') ?? 1;
        this.engine.triggerMeteorMadara(lane, count);
        subtitle = count > 1 ? `¡Lluvia de ${Math.round(count)} Meteoritos!` : '¡Tengai Shinsei en pista!';
        break;
      }
      case 'SPAWN_DEIDARA_BOMB': {
        const lane = resolveOptionalLane(params);
        const fuseSeconds = readParamNumber(params, 'fuseSeconds') ?? 1.55;
        this.engine.triggerDeidaraBomb(lane, fuseSeconds);
        subtitle = '¡Cambia de carril antes de que explote!';
        break;
      }
      case 'SUMMON_HULK_SMASH': {
        this.engine.triggerHulkSmash();
        subtitle = '¡Hulk bloquea 2 carriles con su golpe!';
        break;
      }
      case 'SPAWN_RHINO_CHARGE': {
        const lane = resolveOptionalLane(params);
        const speed = readParamNumber(params, 'speed') ?? 28;
        this.engine.triggerRhinoCharge(lane, speed);
        subtitle = '¡Bestia embistiendo a toda velocidad!';
        break;
      }
      case 'TORNADO_WIND': {
        const duration = readParamNumber(params, 'duration') ?? 7;
        this.engine.triggerTornadoWind(duration);
        subtitle = `¡Torbellino en carril central (${Math.round(duration)}s)!`;
        break;
      }

      // --- 6 AYUDAS ---
      case 'FLYING_NIMBUS': {
        const duration = readParamNumber(params, 'duration') ?? 8;
        this.engine.activateFlyingNimbus(duration);
        subtitle = `¡Vuelo invulnerable SSJ (${Math.round(duration)}s)!`;
        break;
      }
      case 'INFINITY_SHIELD': {
        const duration = readParamNumber(params, 'duration') ?? 20;
        const charges = readParamNumber(params, 'charges') ?? 1;
        this.engine.activateInfinityShield(duration, charges);
        subtitle = `¡Infinito Gojo absorbe ${Math.round(charges)} choque${charges > 1 ? 's' : ''}!`;
        break;
      }
      case 'COIN_MAGNET': {
        const duration = readParamNumber(params, 'duration') ?? 12;
        this.engine.activateCoinMagnet(duration);
        subtitle = `¡Atrae monedas de los 3 carriles (${Math.round(duration)}s)!`;
        break;
      }
      case 'JETPACK_ROCKET': {
        const duration = readParamNumber(params, 'duration') ?? 7;
        this.engine.activateJetpackRocket(duration);
        subtitle = `¡Vuelo cohete sobre las vías (${Math.round(duration)}s)!`;
        break;
      }
      case 'SPEED_BOOST': {
        const duration = readParamNumber(params, 'duration') ?? 8;
        this.engine.activateSpeedBoost(duration);
        subtitle = `¡Aceleración con estela de fuego (${Math.round(duration)}s)!`;
        break;
      }
      case 'KURAMA_SAVE_HEAL': {
        const lives = readParamNumber(params, 'lives') ?? 1;
        this.engine.activateKuramaSaveHeal(lives);
        subtitle = `¡Esfera Kurama: +${Math.round(lives)} Vida Extra & Curación!`;
        break;
      }
    }

    if (meta.category === 'sabotage') {
      this.engine.notifySabotageAction(viewer.username);
    }

    this.callbacks.onActionAlert({
      actionKey,
      category: meta.category,
      title: `${meta.emoji} ${meta.label}`,
      subtitle,
      emoji: meta.emoji,
      viewer,
    });

    return true;
  }

  public bindToSdk(sdkClient: TikSyncWebClient): () => void {
    const keysToRegister: string[] = [
      'SPAWN_TRAIN_BLUE',
      'SPAWN_METEOR_MADARA',
      'METEOR_SHOWER',
      'MADARA_METEOR',
      'SPAWN_DEIDARA_BOMB',
      'SPAWN_TNT',
      'SUMMON_HULK_SMASH',
      'SPAWN_RHINO_CHARGE',
      'TORNADO_WIND',
      'FLYING_NIMBUS',
      'SUPER_SPEED',
      'INFINITY_SHIELD',
      'GOJO_INFINITY_SHIELD',
      'COIN_MAGNET',
      'JETPACK_ROCKET',
      'SPEED_BOOST',
      'KURAMA_SAVE_HEAL',
    ];

    const handlers: Record<string, (event: WebGameEventPayload) => boolean> = {};
    for (const key of keysToRegister) {
      handlers[key] = (event: WebGameEventPayload): boolean => {
        return this.execute(
          event.actionKey,
          {
            username: event.source.tiktokUser || 'espectador',
            displayName: event.source.tiktokDisplayName || event.source.tiktokUser || 'espectador',
            avatarUrl: event.source.avatarUrl ?? null,
            giftName: event.source.giftName ?? null,
            giftImageUrl: event.source.giftImageUrl ?? null,
          },
          event.params,
        );
      };
    }

    return sdkClient.registerActions(handlers);
  }
}

export function getActionCategory(key: SubwayActionKey): 'sabotage' | 'help' {
  return SUBWAY_ACTIONS_META[key].category;
}
