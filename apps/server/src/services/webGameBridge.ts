import crypto from 'node:crypto';
import {
  mergeActionParams,
  WebGameAckPayloadSchema,
  type ActionParams,
  type WebGameConfigPayload,
  type WebGameConnectedPayload,
  type WebGameRuleItem,
  type WebGameUnauthorizedCode,
  type WebGameUnauthorizedPayload,
} from '@tiksync/shared';
import { prisma } from '../db/prisma.js';
import { verifyJwtToken } from '../utils/auth.js';
import { subscriptionService } from './subscriptionService.js';

export interface RawWebGameHandshakeInput {
  gameId?: string | null;
  gameSlug?: string | null;
  apiKey?: string | null;
  token?: string | null;
  userId?: string | null;
  tiktokUsername?: string | null;
}

export type WebGameHandshakeOutcome =
  | {
      authorized: true;
      connected: WebGameConnectedPayload;
    }
  | {
      authorized: false;
      unauthorized: WebGameUnauthorizedPayload;
    };

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Títulos por defecto de las columnas laterales de cada juego cuando el streamer
 * aún no los ha personalizado en el panel web.
 */
export function getDefaultColumnTitlesForGame(gameSlug: string): {
  sabotageColumnTitle: string;
  helpColumnTitle: string;
} {
  switch (gameSlug.trim().toLowerCase()) {
    case 'robot-cleaner-3d':
      return { sabotageColumnTitle: 'VILLANOS', helpColumnTitle: 'HÉROES' };
    case 'penalty-shootout-vs':
      return { sabotageColumnTitle: 'DEFENSA', helpColumnTitle: 'ATAQUE' };
    case 'king-of-the-hill':
      return { sabotageColumnTitle: 'ATAQUES Y CAOS', helpColumnTitle: 'DEFENSA DEL REY' };
    default:
      return { sabotageColumnTitle: 'SABOTAJES', helpColumnTitle: 'AYUDAS' };
  }
}

function safeApiKeyEquals(expected: string, provided: string): boolean {
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(provided, 'utf8');
  if (a.length !== b.length) {
    return false;
  }
  return crypto.timingSafeEqual(a, b);
}

function buildUnauthorized(
  code: WebGameUnauthorizedCode,
  message: string,
  gameId: string | null = null,
): WebGameHandshakeOutcome {
  return {
    authorized: false,
    unauthorized: {
      code,
      message,
      gameId,
      timestamp: new Date().toISOString(),
    },
  };
}

/**
 * Determina el tipo normalizado de acción ('SABOTAGE' | 'HELP') a partir de la categoría y clave.
 */
export function resolveGameActionType(category: string, actionKey: string): 'SABOTAGE' | 'HELP' {
  const catLower = category.toLowerCase();
  if (catLower.includes('sabot')) {
    return 'SABOTAGE';
  }
  const sabotageKeys = new Set([
    // Territory Clash VS (Equipo Izquierdo)
    'LEFT_PUSH_20',
    'LEFT_PUSH_100',
    'LEFT_MULTIPLIER_X4',
    'LEFT_MEGA_INVASION_1000',
    'LEFT_SHRINK_RIVAL_300',
    // Versus Arena TikTok (Equipo 1 / Izquierdo)
    'TEAM1_PUSH_20',
    'TEAM1_PUSH_100',
    'TEAM1_MEGA_PUSH_500',
    'TEAM1_ULTIMATE_2000',
    'TEAM1_SABOTAGE_OPPONENT_300',
    // Tower Battle VS (Equipo 1 / Izquierdo)
    'TEAM1_ADD_20',
    'TEAM1_ADD_100',
    'TEAM1_ADD_500',
    'TEAM1_MEGA_2000',
    'TEAM1_ATTACK_RIVAL_300',
    // Robot Cleaner 2D / 3D (Sabotajes)
    'MUD_SPLASH',
    'SOCK_JAM',
    'TRASH_RAIN',
    'SHRINK_ROBOT',
    'REVERSE_CONTROLS',
    'CONFUSE_PATH',
    'MOUSE_INVASION',
    'GARBAGE_TRUCK',
    'MUD_BUCKETS',
    'OIL_SPILL',
    'MISCHIEVOUS_PET',
    'DUST_TORNADO',
    // Obby Caótico TikTok (8 Sabotajes)
    'SUKUNA_SLASH',
    'FRIEZA_DEATH_BEAM',
    'MAJIN_EXPLOSION',
    'MADARA_METEOR',
    'DEIDARA_BOMBS',
    'DOUMA_ICE_FLOOR',
    'AKAZA_GRAVITY',
    'DEMON_CURSE_SIZE',
    // Claves legacy retrocompatibles
    'SPAWN_TNT',
    'METEOR_SHOWER',
    'LOW_GRAVITY',
    'HIGH_GRAVITY',
    'GIANT_OR_TINY',
    'SLIPPERY_FLOOR',
    'PUSH_BACK',
    'PUSH_PLAYER',
    'SPAWN_BOULDER',
  ]);
  return sabotageKeys.has(actionKey) ? 'SABOTAGE' : 'HELP';
}

function formatCompactAmount(value: number): string {
  const abs = Math.abs(Math.round(value));
  if (abs >= 1_000_000_000) {
    const n = abs / 1_000_000_000;
    return `${Number.isInteger(n) ? n : Number(n.toFixed(2))}B`;
  }
  if (abs >= 1_000_000) {
    const n = abs / 1_000_000;
    return `${Number.isInteger(n) ? n : Number(n.toFixed(2))}M`;
  }
  if (abs >= 1_000) {
    const n = abs / 1_000;
    return `${Number.isInteger(n) ? n : Number(n.toFixed(2))}K`;
  }
  return String(abs);
}

/**
 * Construye una etiqueta corta y legible con el efecto/valor de la acción
 * para los overlays en pantalla de Roblox y Juegos Web.
 */
export function buildGameActionShortDetail(
  actionKey: string,
  displayName: string,
  params: ActionParams,
  options?: { gameSlug?: string; actionType?: 'SABOTAGE' | 'HELP' },
): string {
  const readNum = (key: string): number | null => {
    const raw = params[key];
    return typeof raw === 'number' && Number.isFinite(raw) ? raw : null;
  };
  const readStr = (key: string): string => {
    const raw = params[key];
    return typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  };

  if (options?.gameSlug === 'robot-cleaner-3d') {
    const amount = readNum('amount');
    if (amount !== null && amount > 0) {
      const sign = options.actionType === 'HELP' ? '-' : '+';
      return `${sign}${formatCompactAmount(amount)}`;
    }
  }

  switch (actionKey) {
    // --- TERRITORY CLASH VS: EQUIPO IZQUIERDO Y EQUIPO DERECHO ---
    case 'LEFT_PUSH_20':
    case 'RIGHT_PUSH_20': {
      const pts = readNum('points') ?? 20;
      return `+${Math.max(1, Math.floor(pts)).toLocaleString()}`;
    }
    case 'LEFT_PUSH_100':
    case 'RIGHT_PUSH_100': {
      const pts = readNum('points') ?? 100;
      return `+${Math.max(1, Math.floor(pts)).toLocaleString()} ⚡`;
    }
    case 'LEFT_MULTIPLIER_X4':
    case 'RIGHT_MULTIPLIER_X4': {
      const mult = readNum('multiplier') ?? 4;
      const dur = readNum('duration') ?? 12;
      return `X${Math.max(2, Math.floor(mult))} ⚡ ${Math.floor(dur)}s`;
    }
    case 'LEFT_MEGA_INVASION_1000':
    case 'RIGHT_MEGA_INVASION_1000': {
      const pts = readNum('points') ?? 1000;
      return `+${Math.max(1, Math.floor(pts)).toLocaleString()} 🔥`;
    }
    case 'LEFT_SHRINK_RIVAL_300':
    case 'RIGHT_SHRINK_RIVAL_300': {
      const dmg = readNum('damage') ?? 300;
      return `-${Math.max(1, Math.floor(dmg)).toLocaleString()} Rival`;
    }

    // --- VERSUS ARENA TIKTOK: EQUIPO 1 (IZQUIERDO) Y EQUIPO 2 (DERECHO) ---
    case 'TEAM1_PUSH_20':
    case 'TEAM2_PUSH_20': {
      const pts = readNum('points') ?? 20;
      return `+${Math.max(1, Math.floor(pts)).toLocaleString()}`;
    }
    case 'TEAM1_PUSH_100':
    case 'TEAM2_PUSH_100': {
      const pts = readNum('points') ?? 100;
      return `+${Math.max(1, Math.floor(pts)).toLocaleString()}`;
    }
    case 'TEAM1_MEGA_PUSH_500':
    case 'TEAM2_MEGA_PUSH_500': {
      const pts = readNum('points') ?? 500;
      return `+${Math.max(1, Math.floor(pts)).toLocaleString()}`;
    }
    case 'TEAM1_ULTIMATE_2000':
    case 'TEAM2_ULTIMATE_2000': {
      const pts = readNum('points') ?? 2000;
      return `+${Math.max(1, Math.floor(pts)).toLocaleString()}`;
    }
    case 'TEAM1_SABOTAGE_OPPONENT_300':
    case 'TEAM2_SABOTAGE_OPPONENT_300': {
      const dmg = readNum('damage') ?? 300;
      return `-${Math.max(1, Math.floor(dmg)).toLocaleString()}`;
    }

    // --- TOWER BATTLE VS: EQUIPO 1 (IZQUIERDO) Y EQUIPO 2 (DERECHO) ---
    case 'TEAM1_ADD_20':
    case 'TEAM2_ADD_20': {
      const pts = readNum('points') ?? 20;
      return `+${Math.max(1, Math.floor(pts)).toLocaleString()} pts`;
    }
    case 'TEAM1_ADD_100':
    case 'TEAM2_ADD_100': {
      const pts = readNum('points') ?? 100;
      return `+${Math.max(1, Math.floor(pts)).toLocaleString()} pts`;
    }
    case 'TEAM1_ADD_500':
    case 'TEAM2_ADD_500': {
      const pts = readNum('points') ?? 500;
      return `+${Math.max(1, Math.floor(pts)).toLocaleString()} pts`;
    }
    case 'TEAM1_MEGA_2000':
    case 'TEAM2_MEGA_2000': {
      const pts = readNum('points') ?? 2000;
      return `+${Math.max(1, Math.floor(pts)).toLocaleString()} pts`;
    }
    case 'TEAM1_ATTACK_RIVAL_300':
    case 'TEAM2_ATTACK_RIVAL_300': {
      const dmg = readNum('damage') ?? 300;
      return `-${Math.max(1, Math.floor(dmg)).toLocaleString()} Rival`;
    }

    // --- SUBWAY RUNNER TIKTOK: 6 SABOTAJES + 6 AYUDAS ---
    case 'SPAWN_TRAIN_BLUE':
      return '🚆 Tren Azul';
    case 'SPAWN_METEOR_MADARA': {
      const count = readNum('meteorCount') ?? 1;
      return count > 1 ? `☄️ Meteoros x${Math.floor(count)}` : '☄️ Meteorito';
    }
    case 'SPAWN_DEIDARA_BOMB':
      return '💣 Bomba Deidara';
    case 'SUMMON_HULK_SMASH':
      return '💪 Hulk Smash';
    case 'SPAWN_RHINO_CHARGE':
      return '🦏 Rinoceronte';
    case 'TORNADO_WIND': {
      const dur = readNum('duration') ?? 7;
      return `🌪️ Tornado ${Math.floor(dur)}s`;
    }
    case 'FLYING_NIMBUS': {
      const dur = readNum('duration') ?? 8;
      return `☁️ Nube SSJ ${Math.floor(dur)}s`;
    }
    case 'INFINITY_SHIELD': {
      const charges = readNum('charges') ?? 1;
      return `🛡️ Gojo x${Math.max(1, Math.floor(charges))}`;
    }
    case 'COIN_MAGNET': {
      const dur = readNum('duration') ?? 12;
      return `🧲 Imán ${Math.floor(dur)}s`;
    }
    case 'JETPACK_ROCKET': {
      const dur = readNum('duration') ?? 7;
      return `🚀 Jetpack ${Math.floor(dur)}s`;
    }
    case 'SPEED_BOOST': {
      const dur = readNum('duration') ?? 8;
      return `🔥 Turbo ${Math.floor(dur)}s`;
    }
    case 'KURAMA_SAVE_HEAL': {
      const lives = readNum('lives') ?? 1;
      return `🦊 Kurama +${Math.max(1, Math.floor(lives))}`;
    }

    // --- ROBOT CLEANER: 5 SABOTAJES ---
    case 'MUD_SPLASH': {
      const dirt = readNum('dirtAmount') ?? 1200;
      return `Barro +${Math.max(100, Math.floor(dirt)).toLocaleString()}`;
    }
    case 'SOCK_JAM': {
      const dur = readNum('duration') ?? 6;
      return `Atasco ${Math.floor(dur)}s`;
    }
    case 'TRASH_RAIN': {
      const dur = readNum('duration') ?? 8;
      return `Basura ${Math.floor(dur)}s`;
    }
    case 'SHRINK_ROBOT': {
      const dur = readNum('duration') ?? 10;
      return `Mini 50% ${Math.floor(dur)}s`;
    }
    case 'REVERSE_CONTROLS': {
      const dur = readNum('duration') ?? 8;
      return `Giro Loco ${Math.floor(dur)}s`;
    }
    case 'CONFUSE_PATH': {
      const dur = readNum('duration') ?? 8;
      return `Ruta Confusa ${Math.floor(dur)}s`;
    }

    // --- ROBOT CLEANER: 5 AYUDAS ---
    case 'ROBOT_SQUAD': {
      const count = readNum('count') ?? 3;
      const dur = readNum('duration') ?? 15;
      return `${Math.max(1, Math.floor(count))} Mini-Bots ${Math.floor(dur)}s`;
    }
    case 'TURBO_BOOST': {
      const dur = readNum('duration') ?? 12;
      return `Turbo x2 ${Math.floor(dur)}s`;
    }
    case 'MOP_MODE': {
      const dur = readNum('duration') ?? 12;
      return `Mopa x3 ${Math.floor(dur)}s`;
    }
    case 'CLEAN_BOMB': {
      const clean = readNum('cleanAmount') ?? 1500;
      return `Espuma -${Math.max(100, Math.floor(clean)).toLocaleString()}`;
    }
    case 'SHIELD_BUBBLE': {
      const charges = readNum('charges') ?? 2;
      return `Escudo x${Math.max(1, Math.floor(charges))}`;
    }

    // --- OBBY CAÓTICO TIKTOK: 8 SABOTAJES ---
    case 'SUKUNA_SLASH': {
      const rollback = readNum('rollbackStages') ?? 0;
      return rollback >= 1 ? `Sukuna Corte (-${Math.floor(rollback)})` : 'Corte Sukuna';
    }
    case 'FRIEZA_DEATH_BEAM': {
      const rollback = readNum('rollbackStages') ?? 0;
      return rollback >= 1 ? `Rayo Frieza (-${Math.floor(rollback)})` : 'Rayo Frieza';
    }
    case 'MAJIN_EXPLOSION':
      return 'Onda Majin Buu';
    case 'MADARA_METEOR':
    case 'METEOR_SHOWER': {
      const count = readNum('meteorCount') ?? 7;
      return `Meteoros x${Math.max(1, Math.floor(count))}`;
    }
    case 'DEIDARA_BOMBS':
    case 'SPAWN_TNT': {
      const amount = readNum('amount') ?? 3;
      return `Bombas x${Math.max(1, Math.floor(amount))}`;
    }
    case 'DOUMA_ICE_FLOOR':
    case 'SLIPPERY_FLOOR': {
      const dur = readNum('duration') ?? 10;
      return `Hielo ${Math.floor(dur)}s`;
    }
    case 'AKAZA_GRAVITY':
    case 'LOW_GRAVITY':
    case 'HIGH_GRAVITY': {
      const mode = readStr('mode');
      const dur = readNum('duration') ?? 10;
      const label = actionKey === 'HIGH_GRAVITY' || mode === 'high' ? 'Grav. Pesada' : 'Grav. Lunar';
      return `${label} ${Math.floor(dur)}s`;
    }
    case 'DEMON_CURSE_SIZE':
    case 'GIANT_OR_TINY': {
      const mode = readStr('mode');
      if (mode === 'giant') return 'Gigante';
      if (mode === 'tiny') return 'Miniatura';
      return 'Gigante / Mini';
    }
    case 'PUSH_BACK':
    case 'PUSH_PLAYER': {
      const char = readStr('character');
      const rollback = readNum('rollbackStages') ?? 0;
      const name = char === 'goku' ? 'Kamehameha' : char === 'naruto' ? 'Rasengan' : 'Empujón Anime';
      return rollback >= 1 ? `${name} (-${Math.floor(rollback)})` : name;
    }

    // --- OBBY CAÓTICO TIKTOK: 8 AYUDAS ---
    case 'GOKU_KAMEHAMEHA_BRIDGE':
    case 'SPAWN_BRIDGE': {
      const dur = readNum('duration') ?? 14;
      return `Puente Goku ${Math.floor(dur)}s`;
    }
    case 'SUPER_SAIYAN_BOOST':
    case 'SUPER_SPEED': {
      const dur = readNum('duration') ?? 12;
      return `Super Saiyajin ${Math.floor(dur)}s`;
    }
    case 'RENGOKU_FLAME_DASH': {
      const dur = readNum('duration') ?? 10;
      return `Llama Rengoku ${Math.floor(dur)}s`;
    }
    case 'GOJO_INFINITY_SHIELD':
    case 'GIVE_SHIELD': {
      const charges = readNum('charges') ?? 2;
      return `Infinito Gojo x${Math.max(1, Math.floor(charges))}`;
    }
    case 'SHINOBU_HEAL_CHECKPOINT':
    case 'HEAL_AND_CHECKPOINT':
      return 'Curar + Save';
    case 'NARUTO_CLONE_RESCUE':
    case 'SPAWN_PET_HELPER':
      return 'Rescate Naruto';
    case 'GYOMEI_STONE_GUARD': {
      const dur = readNum('duration') ?? 14;
      return `Roca Gyomei ${Math.floor(dur)}s`;
    }
    case 'NIMBUS_SKIP_CHECKPOINT':
    case 'SKIP_STAGE': {
      const stages = Math.max(1, Math.floor(readNum('stages') ?? 1));
      return `+${stages} Checkpoint`;
    }
    default: {
      const cleanName = displayName.replace(/^[^\p{L}\p{N}]+/u, '').trim() || displayName;
      return cleanName.length > 22 ? `${cleanName.slice(0, 21)}…` : cleanName;
    }
  }
}

export class WebGameBridgeService {
  private readonly liveAccessCache = new Map<
    string,
    { expiresAtMs: number | null; checkedAt: number }
  >();

  public invalidateAccessCache(userId?: string, gameId?: string): void {
    if (!userId) {
      this.liveAccessCache.clear();
      return;
    }
    if (gameId) {
      this.liveAccessCache.delete(`${userId}:${gameId}`);
      return;
    }
    const prefix = `${userId}:`;
    for (const key of this.liveAccessCache.keys()) {
      if (key.startsWith(prefix)) {
        this.liveAccessCache.delete(key);
      }
    }
  }

  /**
   * Verificación estricta de suscripción activa para un juego web:
   * - Permite acceso completo si `user.role === 'ADMIN'`.
   * - Ejecuta Lazy Expiration y exige una `UserSubscription` en estado `ACTIVE`
   *   con `expiresAt > now` cuyo plan incluya explícitamente `gameId`.
   */
  public async hasStrictActiveGameSubscription(
    user: { id: string; role: 'ADMIN' | 'STREAMER' },
    gameId: string,
  ): Promise<{ hasAccess: boolean; expiresAtMs: number | null }> {
    if (user.role === 'ADMIN') {
      return { hasAccess: true, expiresAtMs: null };
    }

    await subscriptionService.syncExpiredSubscriptions(user.id);
    const now = new Date();

    const activeSub = await prisma.userSubscription.findFirst({
      where: {
        userId: user.id,
        status: 'ACTIVE',
        expiresAt: { gt: now },
        plan: {
          planGames: {
            some: { id: gameId },
          },
        },
      },
      select: {
        id: true,
        expiresAt: true,
      },
      orderBy: { expiresAt: 'desc' },
    });

    if (!activeSub || !activeSub.expiresAt) {
      return { hasAccess: false, expiresAtMs: null };
    }

    return {
      hasAccess: true,
      expiresAtMs: activeSub.expiresAt.getTime(),
    };
  }

  /**
   * Verifica antes de despachar `game:event` o `game:chat` hacia una sala de juego web
   * que el streamer siga activo y conserve una suscripción ACTIVE (`expiresAt > now`)
   * para ese `gameId` (o sea `ADMIN`).
   */
  public async verifyLiveRoomAccess(
    userId: string,
    gameId: string,
    maxCacheMs = 0,
  ): Promise<
    { authorized: true } | { authorized: false; unauthorized: WebGameUnauthorizedPayload }
  > {
    const cacheKey = `${userId}:${gameId}`;
    const nowMs = Date.now();

    if (maxCacheMs > 0) {
      const cached = this.liveAccessCache.get(cacheKey);
      if (
        cached &&
        nowMs - cached.checkedAt < maxCacheMs &&
        (cached.expiresAtMs === null || cached.expiresAtMs > nowMs)
      ) {
        return { authorized: true };
      }
    }

    const [game, user] = await Promise.all([
      prisma.game.findUnique({
        where: { id: gameId },
        select: { id: true, name: true, isActive: true },
      }),
      prisma.user.findUnique({
        where: { id: userId },
        select: { id: true, role: true, isActive: true },
      }),
    ]);

    if (!game || !game.isActive) {
      this.liveAccessCache.delete(cacheKey);
      return {
        authorized: false,
        unauthorized: {
          code: !game ? 'GAME_NOT_FOUND' : 'GAME_DISABLED',
          message: 'El juego ya no se encuentra disponible.',
          gameId,
          timestamp: new Date().toISOString(),
        },
      };
    }

    if (!user || !user.isActive) {
      this.liveAccessCache.delete(cacheKey);
      return {
        authorized: false,
        unauthorized: {
          code: !user ? 'USER_NOT_FOUND' : 'ACCOUNT_DISABLED',
          message: 'Tu cuenta no se encuentra activa.',
          gameId,
          timestamp: new Date().toISOString(),
        },
      };
    }

    const subCheck = await this.hasStrictActiveGameSubscription(
      { id: user.id, role: user.role },
      game.id,
    );

    if (!subCheck.hasAccess) {
      this.liveAccessCache.delete(cacheKey);
      return {
        authorized: false,
        unauthorized: {
          code: 'SUBSCRIPTION_REQUIRED',
          message: `Suscripción inactiva — Activa un plan que incluya "${game.name}" en apptiksync.com para habilitar las interacciones en vivo.`,
          gameId: game.id,
          timestamp: new Date().toISOString(),
        },
      };
    }

    this.liveAccessCache.set(cacheKey, {
      expiresAtMs: subCheck.expiresAtMs,
      checkedAt: Date.now(),
    });

    return { authorized: true };
  }
  /**
   * Autentica una conexión Socket.IO entrante de un Juego Web.
   * Soporta dos flujos complementarios:
   * 1) Lanzamiento directo desde el Panel SaaS: `token` (JWT del streamer) + `gameId` (o `gameSlug`).
   * 2) Conexión dedicada / OBS / SDK externo: `gameId` (o `gameSlug`) + `apiKey` + (`userId` | `tiktokUsername`).
   *
   * En ambos casos verifica cuenta activa, juego habilitado y suscripción activa para ese `gameId`
   * (o rol `ADMIN`). Si falla, retorna un payload tipado para emitir el evento `unauthorized`.
   */
  public async authenticateHandshake(
    input: RawWebGameHandshakeInput,
  ): Promise<WebGameHandshakeOutcome> {
    const rawGameId = input.gameId?.trim() || '';
    const rawGameSlug = input.gameSlug?.trim() || '';
    const rawApiKey = input.apiKey?.trim() || '';
    const rawToken = input.token?.trim() || '';
    const rawUserId = input.userId?.trim() || '';
    const rawTikTok = input.tiktokUsername?.trim().replace(/^@+/, '') || '';

    const gameIdentifier = rawGameId || rawGameSlug;
    if (!gameIdentifier && !rawApiKey) {
      return buildUnauthorized(
        'MISSING_CREDENTIALS',
        'Debes indicar el juego (gameId o gameSlug) para conectar con TikSync.',
      );
    }

    // 1. Resolver el juego por UUID, slug o apiKey
    const game = gameIdentifier
      ? UUID_REGEX.test(gameIdentifier)
        ? await prisma.game.findUnique({ where: { id: gameIdentifier } })
        : await prisma.game.findUnique({ where: { slug: gameIdentifier.toLowerCase() } })
      : await prisma.game.findUnique({ where: { apiKey: rawApiKey } });

    if (!game) {
      return buildUnauthorized(
        'GAME_NOT_FOUND',
        'El juego solicitado no existe en TikSync.',
        rawGameId || null,
      );
    }

    if (!game.isActive) {
      return buildUnauthorized(
        'GAME_DISABLED',
        `El juego "${game.name}" está deshabilitado actualmente por el administrador.`,
        game.id,
      );
    }

    // 2. Validar credenciales:
    //    - Si viene `token` JWT válido (apertura desde "Jugar / Abrir Juego"), resuelve al streamer dueño del token
    //      (y si además viene `apiKey`, valida que coincida).
    //    - Si NO viene `token`, exige obligatoriamente `apiKey` válida del juego + (`userId` o `tiktokUsername`).
    if (rawApiKey.length > 0 && !safeApiKeyEquals(game.apiKey, rawApiKey)) {
      return buildUnauthorized(
        'INVALID_API_KEY',
        'La clave API (apiKey) proporcionada para este juego web es inválida.',
        game.id,
      );
    }

    let resolvedUser: {
      id: string;
      username: string;
      name: string;
      role: 'ADMIN' | 'STREAMER';
      isActive: boolean;
      tiktokUsername: string | null;
    } | null = null;

    if (rawToken.length > 0) {
      const jwtPayload = verifyJwtToken(rawToken);
      if (!jwtPayload) {
        return buildUnauthorized(
          'INVALID_TOKEN',
          'Tu sesión de TikSync expiró o el token es inválido. Vuelve a abrir el juego desde el panel web.',
          game.id,
        );
      }
      resolvedUser = await prisma.user.findUnique({
        where: { id: jwtPayload.sub },
        select: {
          id: true,
          username: true,
          name: true,
          role: true,
          isActive: true,
          tiktokUsername: true,
        },
      });
    } else {
      if (!rawApiKey) {
        return buildUnauthorized(
          'MISSING_CREDENTIALS',
          'Autenticación requerida: abre el juego desde tu panel de TikSync o proporciona gameId + apiKey + userId/tiktokUsername.',
          game.id,
        );
      }

      if (!rawUserId && !rawTikTok) {
        return buildUnauthorized(
          'MISSING_CREDENTIALS',
          'Falta identificar al streamer (userId o tiktokUsername).',
          game.id,
        );
      }

      if (rawUserId) {
        resolvedUser = await prisma.user.findUnique({
          where: { id: rawUserId },
          select: {
            id: true,
            username: true,
            name: true,
            role: true,
            isActive: true,
            tiktokUsername: true,
          },
        });
      } else if (rawTikTok) {
        const candidates = await prisma.user.findMany({
          where: { isActive: true },
          select: {
            id: true,
            username: true,
            name: true,
            role: true,
            isActive: true,
            tiktokUsername: true,
          },
        });
        const targetLower = rawTikTok.toLowerCase();
        resolvedUser =
          candidates.find(
            (u) => (u.tiktokUsername ?? '').trim().replace(/^@+/, '').toLowerCase() === targetLower,
          ) ??
          candidates.find((u) => u.username.trim().toLowerCase() === targetLower) ??
          null;
      }
    }

    if (!resolvedUser) {
      return buildUnauthorized(
        'USER_NOT_FOUND',
        'No se encontró la cuenta del streamer vinculada en TikSync.',
        game.id,
      );
    }

    if (!resolvedUser.isActive) {
      return buildUnauthorized(
        'ACCOUNT_DISABLED',
        'Esta cuenta de TikSync se encuentra inhabilitada.',
        game.id,
      );
    }

    // 3. Validación estricta de suscripción activa (`ACTIVE` + `expiresAt > now`) o rol ADMIN
    this.invalidateAccessCache(resolvedUser.id, game.id);
    const subCheck = await this.hasStrictActiveGameSubscription(
      { id: resolvedUser.id, role: resolvedUser.role },
      game.id,
    );

    if (!subCheck.hasAccess) {
      return buildUnauthorized(
        'SUBSCRIPTION_REQUIRED',
        `Suscripción inactiva — Activa un plan que incluya "${game.name}" en apptiksync.com para habilitar las interacciones en vivo.`,
        game.id,
      );
    }

    this.liveAccessCache.set(`${resolvedUser.id}:${game.id}`, {
      expiresAtMs: subCheck.expiresAtMs,
      checkedAt: Date.now(),
    });

    return {
      authorized: true,
      connected: {
        gameId: game.id,
        gameName: game.name,
        gameSlug: game.slug,
        userId: resolvedUser.id,
        username: resolvedUser.username,
        displayName: resolvedUser.name,
        tiktokUsername: resolvedUser.tiktokUsername,
        serverTime: new Date().toISOString(),
      },
    };
  }

  /**
   * Construye la configuración sincronizada de reglas y títulos de columnas del streamer
   * para emitir `game:config` hacia el juego web. Revalida el acceso en tiempo real.
   */
  public async buildConfigPayload(
    gameId: string,
    userId: string,
  ): Promise<
    | { authorized: true; config: WebGameConfigPayload }
    | { authorized: false; unauthorized: WebGameUnauthorizedPayload }
  > {
    const [game, user] = await Promise.all([
      prisma.game.findUnique({
        where: { id: gameId },
        select: { id: true, name: true, slug: true, isActive: true },
      }),
      prisma.user.findUnique({
        where: { id: userId },
        select: {
          id: true,
          username: true,
          role: true,
          isActive: true,
          tiktokUsername: true,
          countryCode: true,
        },
      }),
    ]);

    if (!game || !game.isActive) {
      return {
        authorized: false,
        unauthorized: {
          code: !game ? 'GAME_NOT_FOUND' : 'GAME_DISABLED',
          message: 'El juego ya no se encuentra disponible.',
          gameId,
          timestamp: new Date().toISOString(),
        },
      };
    }

    if (!user || !user.isActive) {
      return {
        authorized: false,
        unauthorized: {
          code: !user ? 'USER_NOT_FOUND' : 'ACCOUNT_DISABLED',
          message: 'Tu cuenta no se encuentra activa.',
          gameId,
          timestamp: new Date().toISOString(),
        },
      };
    }

    this.invalidateAccessCache(user.id, game.id);
    const subCheck = await this.hasStrictActiveGameSubscription(
      { id: user.id, role: user.role },
      game.id,
    );

    if (!subCheck.hasAccess) {
      return {
        authorized: false,
        unauthorized: {
          code: 'SUBSCRIPTION_REQUIRED',
          message: `Suscripción inactiva — Activa un plan que incluya "${game.name}" en apptiksync.com para habilitar las interacciones en vivo.`,
          gameId: game.id,
          timestamp: new Date().toISOString(),
        },
      };
    }

    this.liveAccessCache.set(`${user.id}:${game.id}`, {
      expiresAtMs: subCheck.expiresAtMs,
      checkedAt: Date.now(),
    });

    const [customConfig, mappings, catalogImages] = await Promise.all([
      prisma.streamerGameConfig.findUnique({
        where: {
          userId_gameId: {
            userId: user.id,
            gameId: game.id,
          },
        },
      }),
      prisma.eventMapping.findMany({
        where: {
          userId: user.id,
          gameId: game.id,
          isEnabled: true,
        },
        include: {
          gameAction: true,
        },
        orderBy: [{ priority: 'desc' }, { giftCoinValue: 'asc' }],
      }),
      prisma.giftCatalog.findMany({
        where: {
          countryCode: (user.countryCode ?? 'VE').trim().toUpperCase(),
          imageUrl: { not: null },
        },
        select: {
          giftId: true,
          imageUrl: true,
        },
      }),
    ]);

    const imageByGiftId = new Map<number, string>();
    for (const item of catalogImages) {
      if (item.imageUrl && !imageByGiftId.has(item.giftId)) {
        imageByGiftId.set(item.giftId, item.imageUrl);
      }
    }

    const rules: WebGameRuleItem[] = mappings.map((mapping) => {
      const mergedParams = mergeActionParams(
        mapping.gameAction.defaultParamsJson,
        mapping.paramsOverrideJson,
      );
      const actionType = resolveGameActionType(
        mapping.gameAction.category,
        mapping.gameAction.actionKey,
      );
      const actionShortDetail = buildGameActionShortDetail(
        mapping.gameAction.actionKey,
        mapping.gameAction.displayName,
        mergedParams,
        { gameSlug: game.slug, actionType },
      );
      const resolvedImageUrl =
        mapping.giftImageUrl ??
        (mapping.tiktokGiftId !== null ? (imageByGiftId.get(mapping.tiktokGiftId) ?? null) : null);

      return {
        id: mapping.id,
        eventType: mapping.eventType,
        tiktokGiftId: mapping.tiktokGiftId,
        tiktokGiftName: mapping.tiktokGiftName,
        giftCoinValue: mapping.giftCoinValue,
        giftImageUrl: resolvedImageUrl,
        threshold: mapping.threshold,
        chatKeyword: mapping.chatKeyword,
        actionKey: mapping.gameAction.actionKey,
        actionDisplayName: mapping.gameAction.displayName,
        actionType,
        actionShortDetail,
        category: mapping.gameAction.category,
        params: mergedParams,
      };
    });

    const defaultTitles = getDefaultColumnTitlesForGame(game.slug);
    const sabotageColumnTitle =
      customConfig?.sabotageColumnTitle?.trim() || defaultTitles.sabotageColumnTitle;
    const helpColumnTitle =
      customConfig?.helpColumnTitle?.trim() || defaultTitles.helpColumnTitle;

    return {
      authorized: true,
      config: {
        gameId: game.id,
        gameName: game.name,
        gameSlug: game.slug,
        userId: user.id,
        username: user.username,
        tiktokUsername: user.tiktokUsername,
        hasActiveSubscription: true,
        isAuthorized: true,
        sabotageColumnTitle,
        helpColumnTitle,
        rules,
        serverTime: new Date().toISOString(),
      },
    };
  }

  /**
   * Resuelve un juego por UUID (`gameId`) o `gameSlug` y construye la configuración completa
   * (incluyendo `sabotageColumnTitle`, `helpColumnTitle` y reglas activas del streamer).
   */
  public async buildConfigPayloadByIdentifier(
    gameIdentifier: string,
    userId: string,
  ): Promise<
    | { authorized: true; config: WebGameConfigPayload }
    | { authorized: false; unauthorized: WebGameUnauthorizedPayload }
  > {
    const trimmed = gameIdentifier.trim();
    if (!trimmed) {
      return {
        authorized: false,
        unauthorized: {
          code: 'GAME_NOT_FOUND',
          message: 'Debes indicar el identificador o slug del juego.',
          gameId: null,
          timestamp: new Date().toISOString(),
        },
      };
    }

    const game = UUID_REGEX.test(trimmed)
      ? await prisma.game.findUnique({ where: { id: trimmed }, select: { id: true } })
      : await prisma.game.findUnique({
          where: { slug: trimmed.toLowerCase() },
          select: { id: true },
        });

    if (!game) {
      return {
        authorized: false,
        unauthorized: {
          code: 'GAME_NOT_FOUND',
          message: 'El juego solicitado no existe en TikSync.',
          gameId: null,
          timestamp: new Date().toISOString(),
        },
      };
    }

    return this.buildConfigPayload(game.id, userId);
  }

  /**
   * Registra la confirmación de ejecución (`EXECUTED` | `FAILED`) reportada por el SDK Web.
   */
  public async acknowledgeEvent(gameId: string, userId: string, rawPayload: unknown): Promise<void> {
    const parsed = WebGameAckPayloadSchema.safeParse(rawPayload);
    if (!parsed.success) {
      return;
    }

    await prisma.eventLog.updateMany({
      where: {
        id: parsed.data.eventId,
        gameId,
        userId,
      },
      data: {
        status: parsed.data.status,
      },
    });
  }
}

export const webGameBridgeService = new WebGameBridgeService();
