import crypto from 'node:crypto';
import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { PrismaClient, type Prisma } from '@prisma/client';
import {
  DEFAULT_ALLOWED_MENUS,
  DEFAULT_SOCIAL_LINKS,
  DEFAULT_TIKTOK_GIFTS,
  calculateDiscountedPrice,
  parseActionParamsJson,
  sanitizeAllowedMenus,
  type CreateGameActionInput,
  type EventType,
  type MenuKey,
  type StreakMode,
} from '@tiksync/shared';
import { DEFAULT_EMAIL_TEMPLATES } from '../src/services/email/defaultTemplates.js';
import { DEFAULT_LANDING_SECTIONS } from '../src/services/landingDefaults.js';

const DEFAULT_TERMS_AND_CONDITIONS = `# Términos y Condiciones de Uso de TikSync

**Última actualización:** Diciembre 2026

Bienvenido a **TikSync**, la plataforma SaaS interactiva que conecta eventos en tiempo real de **TikTok Live** con experiencias y juegos de **Roblox** y otros motores compatibles. Al crear una cuenta o utilizar nuestros servicios, aceptas íntegramente las siguientes condiciones:

## 1. Uso de la Plataforma y Cuentas de Usuario
- Cada usuario debe registrarse con un **alias único** y un correo electrónico válido y verificado.
- Eres responsable de mantener la confidencialidad de tus credenciales de acceso y de la correcta vinculación de tu cuenta de TikTok Live y tu usuario de Roblox.
- TikSync puede suspender o inhabilitar cuentas que incumplan estas normas, realicen abusos sobre la API o intenten interferir con la sesión de otros streamers.

## 2. Integraciones de Terceros (TikTok Live y Roblox)
- TikSync opera como un puente técnico de eventos en tiempo real y **no está afiliado, patrocinado ni respaldado oficialmente por TikTok ni por Roblox Corporation**.
- El uso de regalos virtuales, likes, comentarios y acciones dentro del juego debe cumplir en todo momento con las Normas de la Comunidad de TikTok y los Términos de Uso de Roblox.

## 3. Privacidad y Datos de Conexión
- Almacenamos únicamente la información necesaria para operar tu cuenta (alias, correo, configuración de reglas, país del catálogo de regalos y nombres de usuario vinculados).
- No vendemos ni compartimos tus datos personales con terceros ajenos a la operación técnica del servicio.

## 4. Disponibilidad del Servicio y Planes
- Trabajamos continuamente para mantener baja latencia y alta disponibilidad; sin embargo, cambios externos en las plataformas conectadas pueden generar interrupciones temporales.
- El acceso a módulos específicos del panel puede variar según tu plan de suscripción o los permisos asignados por el administrador de la plataforma.

## 5. Modificaciones
- El administrador de TikSync podrá actualizar estos Términos y Condiciones en cualquier momento. La versión vigente estará siempre disponible para consulta pública desde la plataforma.

Si tienes dudas o requieres soporte, contáctanos a través de nuestros canales oficiales.`;

const prisma = new PrismaClient();

const DEFAULT_ADMIN_EMAIL = process.env['SEED_ADMIN_EMAIL'] ?? 'admin@tiksync.local';
const DEFAULT_ADMIN_PASSWORD = process.env['SEED_ADMIN_PASSWORD'] ?? 'Admin1234!';

const DEFAULT_STREAMER_EMAIL = process.env['SEED_STREAMER_EMAIL'] ?? 'streamer@tiksync.local';
const DEFAULT_STREAMER_PASSWORD = process.env['SEED_STREAMER_PASSWORD'] ?? 'Streamer1234!';

function generateGameApiKey(): string {
  return `tk_dev_${crypto.randomBytes(24).toString('hex')}`;
}

interface SeedMappingDefinition {
  actionKey: string;
  eventType: EventType;
  tiktokGiftId?: number;
  tiktokGiftName?: string;
  giftCoinValue?: number;
  giftImageUrl?: string;
  threshold?: number;
  chatKeyword?: string;
  paramsOverrideJson?: string;
  cooldownMs: number;
  priority: number;
  streakMode: StreakMode;
}

/**
 * 16 acciones temáticas oficiales de "Obby Caótico TikTok" (8 Sabotajes + 8 Ayudas):
 * Aprovechan los 21 modelos y efectos 3D reales (.rbxm) en `ReplicatedStorage.CustomModels`.
 */
const OBBY_GAME_ACTIONS: ReadonlyArray<CreateGameActionInput> = [
  // --- 8 SABOTAJES (VILLANOS) ---
  {
    actionKey: 'SUKUNA_SLASH',
    displayName: '⚔️ Corte Desmantelar — Sukuna',
    description:
      'Invoca a Sukuna con su aura maldita lanzando un corte oscuro que empuja al jugador hacia atrás.',
    category: 'Sabotaje',
    defaultParamsJson: JSON.stringify({ force: 95, rollbackStages: 0 }),
  },
  {
    actionKey: 'FRIEZA_DEATH_BEAM',
    displayName: '⚡ Rayo Mortal — Golden Frieza',
    description:
      'Golden Frieza apunta y dispara un rayo mortal de energía dorada que aplica un knockback fuerte.',
    category: 'Sabotaje',
    defaultParamsJson: JSON.stringify({ force: 110, rollbackStages: 0 }),
  },
  {
    actionKey: 'MAJIN_EXPLOSION',
    displayName: '💥 Onda Explosiva — Majin Buu',
    description:
      'Majin Buu libera una onda expansiva rosa que lanza al jugador por los aires con temblor de cámara.',
    category: 'Sabotaje',
    defaultParamsJson: JSON.stringify({ force: 105, liftForce: 72 }),
  },
  {
    actionKey: 'MADARA_METEOR',
    displayName: '☄️ Tengai Shinsei — Madara',
    description:
      'Madara flota en el cielo e invoca una lluvia de meteoritos con impactos sísmicos y temblor de cámara.',
    category: 'Sabotaje',
    defaultParamsJson: JSON.stringify({ duration: 7, meteorCount: 7 }),
  },
  {
    actionKey: 'DEIDARA_BOMBS',
    displayName: '💣 Arcilla Explosiva — Deidara',
    description:
      'Deidara arroja bombas de arcilla alrededor del jugador con mecha encendida y detonación en cadena.',
    category: 'Sabotaje',
    defaultParamsJson: JSON.stringify({ amount: 3, power: 68, fuseSeconds: 2.0 }),
  },
  {
    actionKey: 'DOUMA_ICE_FLOOR',
    displayName: '❄️ Hielo Cristalino — Douma',
    description:
      'Douma congela las plataformas cercanas volviéndolas resbaladizas por varios segundos.',
    category: 'Sabotaje',
    defaultParamsJson: JSON.stringify({ duration: 10 }),
  },
  {
    actionKey: 'AKAZA_GRAVITY',
    displayName: '🌀 Aguja de Brújula — Akaza',
    description:
      'Akaza golpea el suelo alterando la gravedad del jugador (gravedad lunar o pesada usando mode: low | high).',
    category: 'Sabotaje',
    defaultParamsJson: JSON.stringify({ mode: 'low', gravityScale: 0.35, duration: 10 }),
  },
  {
    actionKey: 'DEMON_CURSE_SIZE',
    displayName: '👹 Maldición Demoníaca — Muzan / Kokushibo',
    description:
      'Alterna entre Muzan y Kokushibo para encoger o volver gigante torpe al jugador temporalmente.',
    category: 'Sabotaje',
    defaultParamsJson: JSON.stringify({ mode: 'random', character: 'random', duration: 12 }),
  },

  // --- 8 AYUDAS (HÉROES) ---
  {
    actionKey: 'GOKU_KAMEHAMEHA_BRIDGE',
    displayName: '🌊 Puente Kamehameha — Goku',
    description:
      'Goku dispara su Kamehameha frente al jugador creando un puente sólido de energía azul.',
    category: 'Ayuda',
    defaultParamsJson: JSON.stringify({ length: 40, duration: 14 }),
  },
  {
    actionKey: 'SUPER_SAIYAN_BOOST',
    displayName: '⚡ Modo Super Saiyajin — Goku',
    description:
      'Goku envuelve al jugador con aura Super Saiyajin otorgando súper velocidad y súper salto.',
    category: 'Ayuda',
    defaultParamsJson: JSON.stringify({ walkSpeed: 34, jumpPower: 76, duration: 12 }),
  },
  {
    actionKey: 'RENGOKU_FLAME_DASH',
    displayName: '🔥 Respiración de la Llama — Rengoku',
    description:
      'Rengoku equipa llamas alrededor del jugador impulsándolo hacia adelante con velocidad y resistencia.',
    category: 'Ayuda',
    defaultParamsJson: JSON.stringify({ walkSpeed: 38, dashForce: 85, duration: 10 }),
  },
  {
    actionKey: 'GOJO_INFINITY_SHIELD',
    displayName: '🛡️ Infinito — Gojo',
    description:
      'Gojo activa su aura Infinito alrededor del jugador haciéndolo inmune a los próximos sabotajes.',
    category: 'Ayuda',
    defaultParamsJson: JSON.stringify({ duration: 20, charges: 2 }),
  },
  {
    actionKey: 'SHINOBU_HEAL_CHECKPOINT',
    displayName: '🦋 Bendición Mariposa — Shinobu',
    description:
      'Shinobu cura al 100% al jugador y asegura su punto de aparición actual como checkpoint.',
    category: 'Ayuda',
    defaultParamsJson: JSON.stringify({}),
  },
  {
    actionKey: 'NARUTO_CLONE_RESCUE',
    displayName: '🦊 Rescate Ninja — Naruto',
    description:
      'Naruto acompaña al jugador y lo impulsa hacia arriba si cae al vacío (salvavidas de 1 uso).',
    category: 'Ayuda',
    defaultParamsJson: JSON.stringify({ duration: 120 }),
  },
  {
    actionKey: 'GYOMEI_STONE_GUARD',
    displayName: '🪨 Postura de Roca — Gyomei',
    description:
      'Gyomei estabiliza al jugador volviéndolo inmune al retroceso, empujes y al hielo temporalmente.',
    category: 'Ayuda',
    defaultParamsJson: JSON.stringify({ duration: 14 }),
  },
  {
    actionKey: 'NIMBUS_SKIP_CHECKPOINT',
    displayName: '☁️ Impulso Celestial — Goku / Naruto',
    description:
      'Teletransporta e impulsa al jugador directamente hacia el siguiente checkpoint.',
    category: 'Ayuda',
    defaultParamsJson: JSON.stringify({ stages: 1, character: 'random' }),
  },
];

/**
 * Mapa seguro de migración desde las 12 claves anteriores hacia el catálogo ampliado de 16 acciones,
 * garantizando que jamás se eliminen reglas de regalos existentes (`EventMapping`) de los streamers.
 */
const LEGACY_ACTION_MIGRATION_MAP: Readonly<Record<string, string>> = {
  SPAWN_TNT: 'DEIDARA_BOMBS',
  METEOR_SHOWER: 'MADARA_METEOR',
  LOW_GRAVITY: 'AKAZA_GRAVITY',
  GIANT_OR_TINY: 'DEMON_CURSE_SIZE',
  SLIPPERY_FLOOR: 'DOUMA_ICE_FLOOR',
  PUSH_BACK: 'SUKUNA_SLASH',
  SPAWN_BRIDGE: 'GOKU_KAMEHAMEHA_BRIDGE',
  SUPER_SPEED: 'SUPER_SAIYAN_BOOST',
  GIVE_SHIELD: 'GOJO_INFINITY_SHIELD',
  SKIP_STAGE: 'NIMBUS_SKIP_CHECKPOINT',
  HEAL_AND_CHECKPOINT: 'SHINOBU_HEAL_CHECKPOINT',
  SPAWN_PET_HELPER: 'NARUTO_CLONE_RESCUE',
};

/**
 * Catálogo oficial de 10 acciones interactivas de "Robot Cleaner 2D" (5 Sabotajes + 5 Ayudas).
 */
const ROBOT_CLEANER_ACTIONS: ReadonlyArray<CreateGameActionInput> = [
  // --- 5 SABOTAJES ---
  {
    actionKey: 'MUD_SPLASH',
    displayName: '💩 Salpicadura de Barro',
    description:
      'Lanza manchas grandes de barro sobre zonas ya limpias aumentando el contador DIRT LEFT.',
    category: 'Sabotaje',
    defaultParamsJson: JSON.stringify({ splatCount: 3, dirtAmount: 1200 }),
  },
  {
    actionKey: 'SOCK_JAM',
    displayName: '🧦 Atasco de Calcetín',
    description:
      'Lanza un calcetín/cable al robot que atasca los cepillos por 6 segundos reduciendo su velocidad al 15%.',
    category: 'Sabotaje',
    defaultParamsJson: JSON.stringify({ duration: 6 }),
  },
  {
    actionKey: 'TRASH_RAIN',
    displayName: '🗑️ Lluvia de Basura',
    description:
      'Desata una lluvia continua de basura, vasos y papeles por todo el mapa durante 8 segundos.',
    category: 'Sabotaje',
    defaultParamsJson: JSON.stringify({ duration: 8 }),
  },
  {
    actionKey: 'SHRINK_ROBOT',
    displayName: '🔽 Mini Robot (50%)',
    description:
      'Reduce el tamaño del robot aspiradora y su radio de limpieza a la mitad por 10 segundos.',
    category: 'Sabotaje',
    defaultParamsJson: JSON.stringify({ duration: 10 }),
  },
  {
    actionKey: 'REVERSE_CONTROLS',
    displayName: '💫 Controles Invertidos',
    description:
      'Confunde e invierte temporalmente el giro y la dirección del robot aspiradora durante 8 segundos.',
    category: 'Sabotaje',
    defaultParamsJson: JSON.stringify({ duration: 8 }),
  },

  // --- 5 AYUDAS ---
  {
    actionKey: 'ROBOT_SQUAD',
    displayName: '🤖 Escuadrón Mini-Robots',
    description:
      'Invoca 3 mini-robots autónomos con el avatar y nombre del espectador que ayudan a limpiar por 15 segundos.',
    category: 'Ayuda',
    defaultParamsJson: JSON.stringify({ count: 3, duration: 15 }),
  },
  {
    actionKey: 'TURBO_BOOST',
    displayName: '🔥 Turbo Neón x2',
    description:
      'Duplica la velocidad y el radio de limpieza con estela de fuego y neón durante 12 segundos.',
    category: 'Ayuda',
    defaultParamsJson: JSON.stringify({ duration: 12 }),
  },
  {
    actionKey: 'MOP_MODE',
    displayName: '🧽 Modo Mopa Gigante',
    description:
      'Activa el accesorio de Mopa Gigante (limpia el triple de ancho y deja brillo extra) por 12 segundos.',
    category: 'Ayuda',
    defaultParamsJson: JSON.stringify({ duration: 12 }),
  },
  {
    actionKey: 'CLEAN_BOMB',
    displayName: '🫧 Bomba de Espuma',
    description:
      'Detona una bomba de espuma gigante que limpia instantáneamente un área circular enorme (-1,500 de suciedad).',
    category: 'Ayuda',
    defaultParamsJson: JSON.stringify({ cleanAmount: 1500 }),
  },
  {
    actionKey: 'SHIELD_BUBBLE',
    displayName: '🛡️ Escudo Burbuja',
    description:
      'Activa un escudo azul alrededor del robot que bloquea automáticamente los próximos 2 sabotajes del chat.',
    category: 'Ayuda',
    defaultParamsJson: JSON.stringify({ charges: 2 }),
  },
];

/**
 * Catálogo oficial de 16 acciones interactivas de "Robot Cleaner 3D" (11 Sabotajes + 5 Ayudas).
 */
const ROBOT_CLEANER_3D_ACTIONS: ReadonlyArray<CreateGameActionInput> = [
  // --- 11 SABOTAJES ---
  {
    actionKey: 'MUD_SPLASH',
    displayName: '💩 Salpicadura de Barro',
    description:
      'Lanza manchas grandes de barro y derrames en los pasillos del supermercado aumentando la Suciedad Restante.',
    category: 'Sabotaje',
    defaultParamsJson: JSON.stringify({ splatCount: 6, dirtAmount: 1800, amount: 1000 }),
  },
  {
    actionKey: 'SOCK_JAM',
    displayName: '🧦 Atasco de Calcetín',
    description:
      'Lanza un calcetín/objeto que atasca el cepillo del robot por 6 segundos reduciendo su velocidad al 15%.',
    category: 'Sabotaje',
    defaultParamsJson: JSON.stringify({ duration: 6, amount: 10000 }),
  },
  {
    actionKey: 'TRASH_RAIN',
    displayName: '🗑️ Lluvia de Productos y Basura',
    description:
      'Caen cajas, latas y botellas desde las estanterías 3D ensuciando los pasillos durante 8 segundos.',
    category: 'Sabotaje',
    defaultParamsJson: JSON.stringify({ duration: 8, amount: 100000 }),
  },
  {
    actionKey: 'SHRINK_ROBOT',
    displayName: '🔽 Mini Robot 3D (50%)',
    description:
      'Reduce el tamaño del robot 3D y su radio de limpieza a la mitad durante 10 segundos.',
    category: 'Sabotaje',
    defaultParamsJson: JSON.stringify({ duration: 10, amount: 10000 }),
  },
  {
    actionKey: 'CONFUSE_PATH',
    displayName: '💫 Ruta Confundida',
    description:
      'Altera temporalmente la dirección y navegación del robot por los pasillos durante 8 segundos.',
    category: 'Sabotaje',
    defaultParamsJson: JSON.stringify({ duration: 8, amount: 10000 }),
  },
  {
    actionKey: 'MOUSE_INVASION',
    displayName: '🐭 Invasión de Ratones',
    description:
      'Suelta entre 5 y 8 ratones 3D animados corriendo en zig-zag por todo el escenario dejando un rastro continuo de manchas y migajas antes de escapar.',
    category: 'Sabotaje',
    defaultParamsJson: JSON.stringify({ count: 6, duration: 8, amount: 100000 }),
  },
  {
    actionKey: 'GARBAGE_TRUCK',
    displayName: '🚛 Camión de Basura',
    description:
      'Un camión de basura 3D con luces intermitentes entra al escenario, levanta su compuerta trasera y descarga una gran pila de bolsas, cajas y manchas con temblor de cámara.',
    category: 'Sabotaje',
    defaultParamsJson: JSON.stringify({ amount: 300000 }),
  },
  {
    actionKey: 'MUD_BUCKETS',
    displayName: '🪣 Lluvia de Botes de Suciedad / Pintura',
    description:
      'Caen desde arriba varios botes 3D inclinados que golpean el suelo, ruedan varios metros y derraman amplios charcos de lodo y pintura brillante.',
    category: 'Sabotaje',
    defaultParamsJson: JSON.stringify({ count: 6, amount: 100000 }),
  },
  {
    actionKey: 'OIL_SPILL',
    displayName: '🛢️ Derrame Gigante Resbaladizo',
    description:
      'Un bidón derrama un enorme charco brillante de aceite en el centro del mapa que aumenta la suciedad y hace patinar al robot haciéndole perder el control brevemente.',
    category: 'Sabotaje',
    defaultParamsJson: JSON.stringify({ duration: 16, amount: 100000 }),
  },
  {
    actionKey: 'MISCHIEVOUS_PET',
    displayName: '🐾 Mascota Traviesa',
    description:
      'Un perro o gato 3D cruza corriendo a toda velocidad derrapando por los pasillos, tumbando objetos y dejando huellas de barro por todo el recorrido.',
    category: 'Sabotaje',
    defaultParamsJson: JSON.stringify({ amount: 10000 }),
  },
  {
    actionKey: 'DUST_TORNADO',
    displayName: '🌪️ Torbellino de Basura',
    description:
      'Un torbellino grisáceo 3D recorre el escenario esparciendo basura y manchas en múltiples puntos aleatorios mientras empuja ligeramente al robot.',
    category: 'Sabotaje',
    defaultParamsJson: JSON.stringify({ duration: 9, amount: 300000 }),
  },

  // --- 5 AYUDAS ---
  {
    actionKey: 'ROBOT_SQUAD',
    displayName: '🤖 Escuadrón 3 Mini-Robots 3D',
    description:
      'Despliega 3 mini-robots 3D autónomos con la foto de perfil y nombre del espectador encima que limpian los pasillos por 15 segundos.',
    category: 'Ayuda',
    defaultParamsJson: JSON.stringify({ count: 3, duration: 15, amount: 300000 }),
  },
  {
    actionKey: 'TURBO_BOOST',
    displayName: '🔥 Turbo Neón x2',
    description:
      'Duplica la velocidad y el radio de limpieza con estela de neón y fuego por 12 segundos.',
    category: 'Ayuda',
    defaultParamsJson: JSON.stringify({ duration: 12, amount: 10000 }),
  },
  {
    actionKey: 'MOP_MODE',
    displayName: '🧽 Modo Mopa 3D Gigante',
    description:
      'Acopla una mopa gigante 3D al robot que limpia el triple de ancho y deja el piso reluciente por 12 segundos.',
    category: 'Ayuda',
    defaultParamsJson: JSON.stringify({ duration: 12, amount: 100000 }),
  },
  {
    actionKey: 'CLEAN_BOMB',
    displayName: '🫧 Bomba de Espuma',
    description:
      'Explosión de espuma limpiadora que despeja al instante un pasillo entero (-1,500 de suciedad).',
    category: 'Ayuda',
    defaultParamsJson: JSON.stringify({ cleanAmount: 1500, amount: 1000000 }),
  },
  {
    actionKey: 'SHIELD_BUBBLE',
    displayName: '🛡️ Cúpula Escudo 3D',
    description:
      'Activa una cúpula de energía azul 3D alrededor del robot que bloquea los próximos 2 sabotajes.',
    category: 'Ayuda',
    defaultParamsJson: JSON.stringify({ charges: 2, amount: 100000 }),
  },
];

/**
 * Catálogo oficial de 10 acciones interactivas de "Tower Battle VS"
 * (5 acciones Equipo 1 / Izquierdo + 5 acciones Equipo 2 / Derecho).
 */
const TOWER_BATTLE_ACTIONS: ReadonlyArray<CreateGameActionInput> = [
  // --- 5 ACCIONES EQUIPO 1 (IZQUIERDO) ---
  {
    actionKey: 'TEAM1_ADD_20',
    displayName: '🧱 +20 Puntos — Equipo 1',
    description:
      'Suma +20 puntos a la torre del Equipo 1 soltando un bloque mediano con estela de chispas.',
    category: 'Sabotaje',
    defaultParamsJson: JSON.stringify({ points: 20, blocks: 1 }),
  },
  {
    actionKey: 'TEAM1_ADD_100',
    displayName: '⚡ +100 Puntos (Ráfaga) — Equipo 1',
    description:
      'Suma +100 puntos al Equipo 1 con una ráfaga rápida de 5 bloques y haz láser neón.',
    category: 'Sabotaje',
    defaultParamsJson: JSON.stringify({ points: 100, blocks: 5 }),
  },
  {
    actionKey: 'TEAM1_ADD_500',
    displayName: '👑 +500 Puntos (Mega-Bloque) — Equipo 1',
    description:
      'Suma +500 puntos al Equipo 1 dejando caer un mega-bloque dorado con el avatar grande del espectador.',
    category: 'Sabotaje',
    defaultParamsJson: JSON.stringify({ points: 500, blocks: 1 }),
  },
  {
    actionKey: 'TEAM1_MEGA_2000',
    displayName: '🚀 +2,000 Puntos (Lluvia Masiva) — Equipo 1',
    description:
      'Suma +2,000 puntos al Equipo 1 desatando una lluvia masiva de bloques con confeti espacial.',
    category: 'Sabotaje',
    defaultParamsJson: JSON.stringify({ points: 2000, blocks: 14 }),
  },
  {
    actionKey: 'TEAM1_ATTACK_RIVAL_300',
    displayName: '☄️ Ataque Rival (-300) — Equipo 1',
    description:
      'Lanza un impacto meteoro/capibara que resta -300 puntos y hace estallar bloques superiores de la torre del Equipo 2.',
    category: 'Sabotaje',
    defaultParamsJson: JSON.stringify({ damage: 300, shatterBlocks: 5 }),
  },

  // --- 5 ACCIONES EQUIPO 2 (DERECHO) ---
  {
    actionKey: 'TEAM2_ADD_20',
    displayName: '🧱 +20 Puntos — Equipo 2',
    description:
      'Suma +20 puntos a la torre del Equipo 2 soltando un bloque mediano con estela de chispas.',
    category: 'Ayuda',
    defaultParamsJson: JSON.stringify({ points: 20, blocks: 1 }),
  },
  {
    actionKey: 'TEAM2_ADD_100',
    displayName: '⚡ +100 Puntos (Ráfaga) — Equipo 2',
    description:
      'Suma +100 puntos al Equipo 2 con una ráfaga rápida de 5 bloques y haz láser neón.',
    category: 'Ayuda',
    defaultParamsJson: JSON.stringify({ points: 100, blocks: 5 }),
  },
  {
    actionKey: 'TEAM2_ADD_500',
    displayName: '👑 +500 Puntos (Mega-Bloque) — Equipo 2',
    description:
      'Suma +500 puntos al Equipo 2 dejando caer un mega-bloque dorado con el avatar grande del espectador.',
    category: 'Ayuda',
    defaultParamsJson: JSON.stringify({ points: 500, blocks: 1 }),
  },
  {
    actionKey: 'TEAM2_MEGA_2000',
    displayName: '🚀 +2,000 Puntos (Lluvia Masiva) — Equipo 2',
    description:
      'Suma +2,000 puntos al Equipo 2 desatando una lluvia masiva de bloques con confeti espacial.',
    category: 'Ayuda',
    defaultParamsJson: JSON.stringify({ points: 2000, blocks: 14 }),
  },
  {
    actionKey: 'TEAM2_ATTACK_RIVAL_300',
    displayName: '☄️ Ataque Rival (-300) — Equipo 2',
    description:
      'Lanza un impacto meteoro/capibara que resta -300 puntos y hace estallar bloques superiores de la torre del Equipo 1.',
    category: 'Ayuda',
    defaultParamsJson: JSON.stringify({ damage: 300, shatterBlocks: 5 }),
  },
];

/**
 * Catálogo oficial de 10 acciones interactivas de "Versus Arena TikTok"
 * (5 acciones Equipo 1 / Izquierdo + 5 acciones Equipo 2 / Derecho).
 */
const VERSUS_ARENA_ACTIONS: ReadonlyArray<CreateGameActionInput> = [
  // --- 5 ACCIONES EQUIPO 1 (IZQUIERDO) ---
  {
    actionKey: 'TEAM1_PUSH_20',
    displayName: '✨ +20 Empuje — Equipo 1',
    description:
      'Suma +20 puntos y tira del balón/esfera de energía hacia la izquierda con destellos.',
    category: 'Sabotaje',
    defaultParamsJson: JSON.stringify({ points: 20 }),
  },
  {
    actionKey: 'TEAM1_PUSH_100',
    displayName: '⚡ +100 Ráfaga de Fuerza — Equipo 1',
    description:
      'Suma +100 puntos al Equipo 1 con ráfaga de fuerza y aura luminosa tirando hacia la izquierda.',
    category: 'Sabotaje',
    defaultParamsJson: JSON.stringify({ points: 100 }),
  },
  {
    actionKey: 'TEAM1_MEGA_PUSH_500',
    displayName: '👑 +500 Súper Empuje — Equipo 1',
    description:
      'Suma +500 puntos invocando un súper empuje con el avatar y nombre del espectador.',
    category: 'Sabotaje',
    defaultParamsJson: JSON.stringify({ points: 500 }),
  },
  {
    actionKey: 'TEAM1_ULTIMATE_2000',
    displayName: '💥 +2,000 Ultimate Masivo — Equipo 1',
    description:
      'Suma +2,000 puntos desatando una explosión masiva de energía y ondas expansivas hacia la izquierda.',
    category: 'Sabotaje',
    defaultParamsJson: JSON.stringify({ points: 2000 }),
  },
  {
    actionKey: 'TEAM1_SABOTAGE_OPPONENT_300',
    displayName: '🎉 Sabotaje Rival (-300) — Equipo 1',
    description:
      'Resta -300 puntos al Equipo 2 lanzando una lluvia de confeti y obstáculos que frena al rival.',
    category: 'Sabotaje',
    defaultParamsJson: JSON.stringify({ damage: 300 }),
  },

  // --- 5 ACCIONES EQUIPO 2 (DERECHO) ---
  {
    actionKey: 'TEAM2_PUSH_20',
    displayName: '✨ +20 Empuje — Equipo 2',
    description:
      'Suma +20 puntos y tira del balón/esfera de energía hacia la derecha con destellos.',
    category: 'Ayuda',
    defaultParamsJson: JSON.stringify({ points: 20 }),
  },
  {
    actionKey: 'TEAM2_PUSH_100',
    displayName: '⚡ +100 Ráfaga de Fuerza — Equipo 2',
    description:
      'Suma +100 puntos al Equipo 2 con ráfaga de fuerza y aura luminosa tirando hacia la derecha.',
    category: 'Ayuda',
    defaultParamsJson: JSON.stringify({ points: 100 }),
  },
  {
    actionKey: 'TEAM2_MEGA_PUSH_500',
    displayName: '👑 +500 Súper Empuje — Equipo 2',
    description:
      'Suma +500 puntos invocando un súper empuje con el avatar y nombre del espectador.',
    category: 'Ayuda',
    defaultParamsJson: JSON.stringify({ points: 500 }),
  },
  {
    actionKey: 'TEAM2_ULTIMATE_2000',
    displayName: '💥 +2,000 Ultimate Masivo — Equipo 2',
    description:
      'Suma +2,000 puntos desatando una explosión masiva de energía y ondas expansivas hacia la derecha.',
    category: 'Ayuda',
    defaultParamsJson: JSON.stringify({ points: 2000 }),
  },
  {
    actionKey: 'TEAM2_SABOTAGE_OPPONENT_300',
    displayName: '🎉 Sabotaje Rival (-300) — Equipo 2',
    description:
      'Resta -300 puntos al Equipo 1 lanzando una lluvia de confeti y obstáculos que frena al rival.',
    category: 'Ayuda',
    defaultParamsJson: JSON.stringify({ damage: 300 }),
  },
];

/**
 * Catálogo oficial de 10 acciones interactivas de "Territory Clash VS"
 * (5 acciones Equipo Izquierdo + 5 acciones Equipo Derecho).
 */
const TERRITORY_CLASH_ACTIONS: ReadonlyArray<CreateGameActionInput> = [
  // --- 5 ACCIONES EQUIPO IZQUIERDO ---
  {
    actionKey: 'LEFT_PUSH_20',
    displayName: '👊 +20 Empuje — Equipo Izquierdo',
    description:
      'Empuje +20 con onda de choque y avatar del espectador expandiendo el bloque del Equipo Izquierdo.',
    category: 'Sabotaje',
    defaultParamsJson: JSON.stringify({ points: 20 }),
  },
  {
    actionKey: 'LEFT_PUSH_100',
    displayName: '✨ +100 Súper Empuje — Equipo Izquierdo',
    description:
      'Súper empuje +100 con destello de energía en la línea central para el Equipo Izquierdo.',
    category: 'Sabotaje',
    defaultParamsJson: JSON.stringify({ points: 100 }),
  },
  {
    actionKey: 'LEFT_MULTIPLIER_X4',
    displayName: '⚡ Multiplicador X4 (12s) — Equipo Izquierdo',
    description:
      'Activa Multiplicador X4 ⚡ por 12 segundos (acumulable hasta X12 ⚡) para todos los puntos del Equipo Izquierdo.',
    category: 'Sabotaje',
    defaultParamsJson: JSON.stringify({ multiplier: 4, duration: 12 }),
  },
  {
    actionKey: 'LEFT_MEGA_INVASION_1000',
    displayName: '🔥 +1,000 Invasión Masiva — Equipo Izquierdo',
    description:
      'Invasión masiva +1,000 con lluvia de partículas y temblor de pantalla empujando al rival.',
    category: 'Sabotaje',
    defaultParamsJson: JSON.stringify({ points: 1000 }),
  },
  {
    actionKey: 'LEFT_SHRINK_RIVAL_300',
    displayName: '💥 Retroceso Rival (-300) — Equipo Izquierdo',
    description:
      'Resta -300 puntos al Equipo Derecho haciendo retroceder su bloque de territorio.',
    category: 'Sabotaje',
    defaultParamsJson: JSON.stringify({ damage: 300 }),
  },

  // --- 5 ACCIONES EQUIPO DERECHO ---
  {
    actionKey: 'RIGHT_PUSH_20',
    displayName: '👊 +20 Empuje — Equipo Derecho',
    description:
      'Empuje +20 con onda de choque y avatar del espectador expandiendo el bloque del Equipo Derecho.',
    category: 'Ayuda',
    defaultParamsJson: JSON.stringify({ points: 20 }),
  },
  {
    actionKey: 'RIGHT_PUSH_100',
    displayName: '✨ +100 Súper Empuje — Equipo Derecho',
    description:
      'Súper empuje +100 con destello de energía en la línea central para el Equipo Derecho.',
    category: 'Ayuda',
    defaultParamsJson: JSON.stringify({ points: 100 }),
  },
  {
    actionKey: 'RIGHT_MULTIPLIER_X4',
    displayName: '⚡ Multiplicador X4 (12s) — Equipo Derecho',
    description:
      'Activa Multiplicador X4 ⚡ por 12 segundos (acumulable hasta X12 ⚡) para todos los puntos del Equipo Derecho.',
    category: 'Ayuda',
    defaultParamsJson: JSON.stringify({ multiplier: 4, duration: 12 }),
  },
  {
    actionKey: 'RIGHT_MEGA_INVASION_1000',
    displayName: '🔥 +1,000 Invasión Masiva — Equipo Derecho',
    description:
      'Invasión masiva +1,000 con lluvia de partículas y temblor de pantalla empujando al rival.',
    category: 'Ayuda',
    defaultParamsJson: JSON.stringify({ points: 1000 }),
  },
  {
    actionKey: 'RIGHT_SHRINK_RIVAL_300',
    displayName: '💥 Retroceso Rival (-300) — Equipo Derecho',
    description:
      'Resta -300 puntos al Equipo Izquierdo haciendo retroceder su bloque de territorio.',
    category: 'Ayuda',
    defaultParamsJson: JSON.stringify({ damage: 300 }),
  },
];

/**
 * Catálogo oficial de 12 acciones interactivas de "Subway Runner TikTok"
 * (6 Sabotajes Anime/Meme + 6 Ayudas/Poderes).
 */
const SUBWAY_RUNNER_ACTIONS: ReadonlyArray<CreateGameActionInput> = [
  // --- 6 SABOTAJES ---
  {
    actionKey: 'SPAWN_TRAIN_BLUE',
    displayName: '🚆 Tren Azul Expreso',
    description:
      'Envía un tren azul veloz en sentido contrario por un carril específico con bocina y luces encendidas.',
    category: 'Sabotaje',
    defaultParamsJson: JSON.stringify({ speed: 26 }),
  },
  {
    actionKey: 'SPAWN_METEOR_MADARA',
    displayName: '☄️ Meteorito Madara (Tengai Shinsei)',
    description:
      'Invoca un meteorito ardiente que cae en diagonal bloqueando el carril con cráter y temblor de cámara.',
    category: 'Sabotaje',
    defaultParamsJson: JSON.stringify({ meteorCount: 1 }),
  },
  {
    actionKey: 'SPAWN_DEIDARA_BOMB',
    displayName: '💣 Bomba Explosiva Deidara',
    description:
      'Coloca una bomba de arcilla con mecha encendida que explota si el jugador no cambia de carril a tiempo.',
    category: 'Sabotaje',
    defaultParamsJson: JSON.stringify({ fuseSeconds: 1.55 }),
  },
  {
    actionKey: 'SUMMON_HULK_SMASH',
    displayName: '💪 Hulk Smash (Bloquea 2 Carriles)',
    description:
      'Invoca una figura verde gigante que golpea el suelo con onda expansiva bloqueando temporalmente dos carriles.',
    category: 'Sabotaje',
    defaultParamsJson: JSON.stringify({}),
  },
  {
    actionKey: 'SPAWN_RHINO_CHARGE',
    displayName: '🦏 Embestida Rinoceronte',
    description:
      'Un rinoceronte blindado embiste a toda velocidad por el carril del jugador levantando polvo.',
    category: 'Sabotaje',
    defaultParamsJson: JSON.stringify({ speed: 28 }),
  },
  {
    actionKey: 'TORNADO_WIND',
    displayName: '🌪️ Tornado en Carril Central',
    description:
      'Un torbellino 3D avanza por el carril central empujando y ralentizando al corredor temporalmente.',
    category: 'Sabotaje',
    defaultParamsJson: JSON.stringify({ duration: 7 }),
  },

  // --- 6 AYUDAS ---
  {
    actionKey: 'FLYING_NIMBUS',
    displayName: '☁️ Nube Voladora / Super Saiyajin',
    description:
      'Sube al corredor a la Nube Voladora con aura Super Saiyajin volviéndolo invulnerable mientras recolecta monedas aéreas.',
    category: 'Ayuda',
    defaultParamsJson: JSON.stringify({ duration: 8 }),
  },
  {
    actionKey: 'INFINITY_SHIELD',
    displayName: '🛡️ Escudo Infinito (Gojo)',
    description:
      'Crea una barrera energética Infinito que absorbe el siguiente choque contra cualquier tren u obstáculo.',
    category: 'Ayuda',
    defaultParamsJson: JSON.stringify({ duration: 20, charges: 1 }),
  },
  {
    actionKey: 'COIN_MAGNET',
    displayName: '🧲 Imán de Monedas (3 Carriles)',
    description:
      'Activa un campo magnético que atrae automáticamente todas las monedas de los 3 carriles durante X segundos.',
    category: 'Ayuda',
    defaultParamsJson: JSON.stringify({ duration: 12 }),
  },
  {
    actionKey: 'JETPACK_ROCKET',
    displayName: '🚀 Jetpack Cohete Aéreo',
    description:
      'Eleva al jugador por encima de todos los trenes con propulsores de fuego y lluvia de monedas aéreas.',
    category: 'Ayuda',
    defaultParamsJson: JSON.stringify({ duration: 7 }),
  },
  {
    actionKey: 'SPEED_BOOST',
    displayName: '🔥 Turbo Aceleración de Fuego',
    description:
      'Activa un impulso de velocidad con estela de fuego y partículas acelerando el avance hacia la meta.',
    category: 'Ayuda',
    defaultParamsJson: JSON.stringify({ duration: 8 }),
  },
  {
    actionKey: 'KURAMA_SAVE_HEAL',
    displayName: '🦊 Esfera Kurama (Vida Extra & Curación)',
    description:
      'Envuelve al corredor en energía naranja de Kurama curándolo al 100% y otorgando una vida extra automática ante choques.',
    category: 'Ayuda',
    defaultParamsJson: JSON.stringify({ lives: 1 }),
  },
];

/**
 * Catálogo oficial de 10 acciones interactivas de "Plinko Caos VS"
 * (6 Ayudas + 4 Sabotajes).
 */
const PLINKO_CHAOS_ACTIONS: ReadonlyArray<CreateGameActionInput> = [
  // --- 6 AYUDAS ---
  {
    actionKey: 'DROP_1_BALL',
    displayName: '⚪ Lanzar 1 Bola',
    description:
      'Lanza 1 bola estándar con el avatar y @usuario del espectador desde la cima del tablero Plinko.',
    category: 'Ayuda',
    defaultParamsJson: JSON.stringify({ count: 1 }),
  },
  {
    actionKey: 'DROP_5_BALLS',
    displayName: '🔵 Ráfaga de 5 Bolas',
    description:
      'Lanza una ráfaga seguida de 5 bolas con el avatar del espectador rebotando por las clavijas.',
    category: 'Ayuda',
    defaultParamsJson: JSON.stringify({ count: 5 }),
  },
  {
    actionKey: 'DROP_20_MEGA_RAIN',
    displayName: '🌟 Lluvia Masiva 20 Bolas Doradas',
    description:
      'Desata una lluvia masiva de 20 bolas doradas simultáneas con estelas brillantes y confeti.',
    category: 'Ayuda',
    defaultParamsJson: JSON.stringify({ count: 20 }),
  },
  {
    actionKey: 'GIANT_GOLD_BALL',
    displayName: '🟡 Bola Gigante Dorada (x5)',
    description:
      'Lanza una bola gigante pesada con aura dorada que vale x5 puntos al caer en cualquier ranura de premio.',
    category: 'Ayuda',
    defaultParamsJson: JSON.stringify({ multiplier: 5 }),
  },
  {
    actionKey: 'ACTIVATE_X2_BOARD',
    displayName: '⚡ Activar Tablero x2 (20s)',
    description:
      'Duplica el valor de todas las casillas inferiores del tablero durante 20 segundos.',
    category: 'Ayuda',
    defaultParamsJson: JSON.stringify({ duration: 20, multiplier: 2 }),
  },
  {
    actionKey: 'MAGNET_JACKPOT',
    displayName: '🧲 Imán Jackpot Central (12s)',
    description:
      'Activa un campo magnético en la casilla central JACKPOT durante 12 segundos atrayendo las bolas que caen.',
    category: 'Ayuda',
    defaultParamsJson: JSON.stringify({ duration: 12 }),
  },

  // --- 4 SABOTAJES ---
  {
    actionKey: 'SHUFFLE_SLOTS',
    displayName: '🔀 Mezclar Casillas Inferiores',
    description:
      'Mezcla aleatoriamente las casillas de premios y castigos en vivo mientras las bolas van cayendo.',
    category: 'Sabotaje',
    defaultParamsJson: JSON.stringify({}),
  },
  {
    actionKey: 'ADD_BOMB_SLOTS',
    displayName: '💣 3 Casillas Bomba -2 Wins (20s)',
    description:
      'Convierte temporalmente 3 casillas inferiores en bombas de -2 WINS durante 20 segundos.',
    category: 'Sabotaje',
    defaultParamsJson: JSON.stringify({ count: 3, duration: 20, penalty: 2 }),
  },
  {
    actionKey: 'REVERSE_GRAVITY_PULSE',
    displayName: '🌀 Pulso Gravedad Inversa',
    description:
      'Lanza una onda energética hacia arriba que hace rebotar todas las bolas activas de vuelta a la cima.',
    category: 'Sabotaje',
    defaultParamsJson: JSON.stringify({ impulse: 920 }),
  },
  {
    actionKey: 'SHRINK_JACKPOT',
    displayName: '🔻 Encoger Jackpot y Premios (15s)',
    description:
      'Reduce el ancho de las casillas de premio y agranda las de castigo y bombas durante 15 segundos.',
    category: 'Sabotaje',
    defaultParamsJson: JSON.stringify({ duration: 15 }),
  },
];

/**
 * Catálogo oficial de 10 acciones interactivas de "Penales en Vivo VS"
 * (5 Gol / Ataque [Ayuda] + 5 Defensa / Sabotaje [Sabotaje]).
 */
const PENALTY_SHOOTOUT_ACTIONS: ReadonlyArray<CreateGameActionInput> = [
  // --- 5 GOL / ATAQUE (AYUDA) ---
  {
    actionKey: 'SHOT_NORMAL',
    displayName: '⚽ Disparo Rápido',
    description:
      'Disparo rápido con el avatar y @usuario del espectador dirigido a una zona aleatoria de la portería.',
    category: 'Ayuda',
    defaultParamsJson: JSON.stringify({ count: 1 }),
  },
  {
    actionKey: 'FIRE_BALL_SHOT',
    displayName: '🔥 Balón de Fuego (+2 Goles)',
    description:
      'Balón en llamas imparable que rompe las manos del portero sumando +2 Goles al marcador.',
    category: 'Ayuda',
    defaultParamsJson: JSON.stringify({ goals: 2 }),
  },
  {
    actionKey: 'TRIPLE_PENALTY_BARRAGE',
    displayName: '⚡ Ráfaga 3 Penales',
    description:
      'Lanza 3 penales consecutivos a distintas esquinas de la portería con el avatar del espectador.',
    category: 'Ayuda',
    defaultParamsJson: JSON.stringify({ count: 3, intervalMs: 280 }),
  },
  {
    actionKey: 'TINY_GOALKEEPER',
    displayName: '🐜 Mini Portero (15s)',
    description:
      'Encoge al portero a tamaño miniatura durante 15 segundos facilitando los goles del chat.',
    category: 'Ayuda',
    defaultParamsJson: JSON.stringify({ duration: 15 }),
  },
  {
    actionKey: 'FREEZE_GOALKEEPER',
    displayName: '❄️ Congelar Portero (8s)',
    description:
      'Congela al portero en un bloque de hielo cristalino durante 8 segundos impidiéndole lanzarse.',
    category: 'Ayuda',
    defaultParamsJson: JSON.stringify({ duration: 8 }),
  },

  // --- 5 DEFENSA / SABOTAJE ---
  {
    actionKey: 'GIANT_GOALKEEPER',
    displayName: '🧤 Portero Gigante (15s)',
    description:
      'Hace crecer al portero hasta cubrir casi toda la portería durante 15 segundos.',
    category: 'Sabotaje',
    defaultParamsJson: JSON.stringify({ duration: 15 }),
  },
  {
    actionKey: 'BRICK_WALL',
    displayName: '🧱 Muro de Ladrillos (3 Tiros)',
    description:
      'Levanta un muro de ladrillos frente a la portería que bloquea los próximos 3 disparos.',
    category: 'Sabotaje',
    defaultParamsJson: JSON.stringify({ blocks: 3 }),
  },
  {
    actionKey: 'DOUBLE_KEEPER',
    displayName: '👥 Doble Portero Clon (15s)',
    description:
      'Invoca un segundo portero clon que cubre el lado opuesto de la portería durante 15 segundos.',
    category: 'Sabotaje',
    defaultParamsJson: JSON.stringify({ duration: 15 }),
  },
  {
    actionKey: 'STRONG_WIND_CURVE',
    displayName: '💨 Viento Lateral (12s)',
    description:
      'Desata una ráfaga de viento lateral que desvía los balones fuera del arco durante 12 segundos.',
    category: 'Sabotaje',
    defaultParamsJson: JSON.stringify({ duration: 12 }),
  },
  {
    actionKey: 'REMOVE_GOALS_2',
    displayName: '🟥 Tarjeta Roja (-2 Goles)',
    description:
      'El árbitro saca tarjeta roja con silbato y resta -2 Goles al marcador actual.',
    category: 'Sabotaje',
    defaultParamsJson: JSON.stringify({ penalty: 2 }),
  },
];

/**
 * Catálogo oficial de 10 acciones interactivas de "Lava Climb TikTok"
 * (5 Ayudas + 5 Sabotajes).
 */
const LAVA_CLIMB_ACTIONS: ReadonlyArray<CreateGameActionInput> = [
  // --- 5 AYUDAS ---
  {
    actionKey: 'CLIMB_BOOST_25M',
    displayName: '⚡ Impulso +25m',
    description:
      'Impulsa al escalador +25 metros hacia arriba con estela de energía cian y partículas ascendentes.',
    category: 'Ayuda',
    defaultParamsJson: JSON.stringify({ meters: 25 }),
  },
  {
    actionKey: 'JETPACK_FLIGHT_100M',
    displayName: '🚀 Jetpack +100m (Inmune)',
    description:
      'Activa un jetpack que eleva al escalador +100 metros a toda velocidad siendo inmune a obstáculos y sabotajes.',
    category: 'Ayuda',
    defaultParamsJson: JSON.stringify({ meters: 100 }),
  },
  {
    actionKey: 'COOL_DOWN_LAVA',
    displayName: '🧊 Congelar Lava (-80m)',
    description:
      'Lanza un chorro criogénico que congela la lava y la hace descender -80 metros.',
    category: 'Ayuda',
    defaultParamsJson: JSON.stringify({ meters: 80 }),
  },
  {
    actionKey: 'MAGIC_ESCALATOR',
    displayName: '✨ Escalera Mágica (15s)',
    description:
      'Genera una escalera eléctrica dorada que acelera la velocidad de subida durante 15 segundos.',
    category: 'Ayuda',
    defaultParamsJson: JSON.stringify({ duration: 15 }),
  },
  {
    actionKey: 'HEAT_SHIELD',
    displayName: '🛡️ Escudo Térmico',
    description:
      'Crea una burbuja térmica que salva al escalador una vez si toca la lava, impulsándolo hacia arriba.',
    category: 'Ayuda',
    defaultParamsJson: JSON.stringify({ charges: 1 }),
  },

  // --- 5 SABOTAJES ---
  {
    actionKey: 'RISE_LAVA_60M',
    displayName: '🌋 Erupción Lava (+60m)',
    description:
      'Erupción volcánica masiva que hace subir la lava +60 metros de golpe con temblor de pantalla.',
    category: 'Sabotaje',
    defaultParamsJson: JSON.stringify({ meters: 60 }),
  },
  {
    actionKey: 'DROP_ANVIL',
    displayName: '🔨 Yunque Gigante (-40m)',
    description:
      'Deja caer un yunque gigante desde arriba que aplasta al escalador y lo hace retroceder -40 metros.',
    category: 'Sabotaje',
    defaultParamsJson: JSON.stringify({ meters: 40 }),
  },
  {
    actionKey: 'FREEZE_CLIMBER',
    displayName: '❄️ Congelar Escalador (4s)',
    description:
      'Congela al escalador en un bloque de hielo durante 4 segundos mientras la lava sigue subiendo.',
    category: 'Sabotaje',
    defaultParamsJson: JSON.stringify({ duration: 4 }),
  },
  {
    actionKey: 'SLIPPERY_STEPS',
    displayName: '🛢️ Escalones con Aceite (12s)',
    description:
      'Cubre los escalones de aceite haciendo que el escalador resbale y avance a mitad de velocidad por 12 segundos.',
    category: 'Sabotaje',
    defaultParamsJson: JSON.stringify({ duration: 12 }),
  },
  {
    actionKey: 'METEOR_BARRAGE',
    displayName: '☄️ Lluvia Meteoritos (-75m)',
    description:
      'Caen 3 bolas de fuego que destruyen las plataformas cercanas y hacen retroceder al escalador -75 metros.',
    category: 'Sabotaje',
    defaultParamsJson: JSON.stringify({ count: 3, meters: 75 }),
  },
];

/**
 * Catálogo oficial de 10 acciones interactivas de "Rey de la Colina VS"
 * (6 Ataques / Caos / Sabotaje al Rey + 4 Defensa del Rey).
 */
const KING_OF_THE_HILL_ACTIONS: ReadonlyArray<CreateGameActionInput> = [
  // --- 6 ATAQUES / CAOS / SABOTAJE AL REY ---
  {
    actionKey: 'CHALLENGE_PUSH',
    displayName: '🥊 Reto al Trono',
    description:
      'Lanza un guante/esfera con el avatar del espectador que golpea el podio y toma la corona si no tiene escudo.',
    category: 'Sabotaje',
    defaultParamsJson: JSON.stringify({ power: 1 }),
  },
  {
    actionKey: 'SUPER_KNOCKOUT',
    displayName: '⚡ Rayo Destronador (+10s)',
    description:
      'Envía un rayo épico que destrona al rey actual incluso si tiene escudo, poniendo al atacante con +10s iniciales.',
    category: 'Sabotaje',
    defaultParamsJson: JSON.stringify({ bonusSeconds: 10 }),
  },
  {
    actionKey: 'BOMBARDMENT_CROWD',
    displayName: '☄️ Bombardeo del Chat (×5)',
    description:
      'Lluvia de 5 proyectiles de espectadores aleatorios del chat disputándose el podio.',
    category: 'Sabotaje',
    defaultParamsJson: JSON.stringify({ count: 5 }),
  },
  {
    actionKey: 'STEAL_15_SECONDS',
    displayName: '🏴‍☠️ Robar Corona +15s',
    description:
      'Toma la corona y roba 15 segundos del contador del rey anterior.',
    category: 'Sabotaje',
    defaultParamsJson: JSON.stringify({ seconds: 15 }),
  },
  {
    actionKey: 'EARTHQUAKE_RESET',
    displayName: '🌋 Terremoto Reset',
    description:
      'Terremoto que derriba al rey actual dejando el trono vacío y reiniciando el reloj de la ronda.',
    category: 'Sabotaje',
    defaultParamsJson: JSON.stringify({ intensity: 1 }),
  },
  {
    actionKey: 'FREEZE_CLOCK',
    displayName: '❄️ Congelar Reloj (10s)',
    description:
      'Congela el cronómetro del rey actual durante 10 segundos para que no pueda sumar hacia la Win.',
    category: 'Sabotaje',
    defaultParamsJson: JSON.stringify({ duration: 10 }),
  },

  // --- 4 DEFENSA DEL REY ---
  {
    actionKey: 'KING_SHIELD',
    displayName: '🛡️ Escudo Real (3 Golpes)',
    description:
      'Otorga una cúpula protectora al rey actual que bloquea los próximos 3 ataques.',
    category: 'Ayuda',
    defaultParamsJson: JSON.stringify({ blocks: 3 }),
  },
  {
    actionKey: 'DOUBLE_TIME_X2',
    displayName: '⏱️ Reloj Turbo X2 (15s)',
    description:
      'Hace que el reloj del rey actual avance al doble de velocidad (2s por segundo) durante 15 segundos.',
    category: 'Ayuda',
    defaultParamsJson: JSON.stringify({ duration: 15 }),
  },
  {
    actionKey: 'HEAL_PODIUM',
    displayName: '✨ Podio Dorado + Onda',
    description:
      'Refuerza el podio con armadura dorada y envía una onda que repele ataques cercanos.',
    category: 'Ayuda',
    defaultParamsJson: JSON.stringify({ duration: 12 }),
  },
  {
    actionKey: 'GIANT_KING_MODE',
    displayName: '🔥 Rey Gigante (+20s)',
    description:
      'Agranda al avatar del rey actual con aura de fuego y suma +20 segundos directos hacia la victoria.',
    category: 'Ayuda',
    defaultParamsJson: JSON.stringify({ bonusSeconds: 20, duration: 15 }),
  },
];

function findGift(giftId: number) {
  return DEFAULT_TIKTOK_GIFTS.find((g) => g.giftId === giftId);
}

const EXAMPLE_MAPPINGS: ReadonlyArray<SeedMappingDefinition> = [
  {
    actionKey: 'DEIDARA_BOMBS',
    eventType: 'GIFT',
    tiktokGiftId: 5655,
    tiktokGiftName: 'Rosa',
    giftCoinValue: 1,
    giftImageUrl: findGift(5655)?.imageUrl,
    paramsOverrideJson: JSON.stringify({ amount: 2, power: 60, fuseSeconds: 2.0 }),
    cooldownMs: 1200,
    priority: 15,
    streakMode: 'ON_REPEAT_END',
  },
  {
    actionKey: 'SUPER_SAIYAN_BOOST',
    eventType: 'GIFT',
    tiktokGiftId: 6064,
    tiktokGiftName: 'GG',
    giftCoinValue: 1,
    giftImageUrl: findGift(6064)?.imageUrl,
    cooldownMs: 1500,
    priority: 15,
    streakMode: 'ON_REPEAT_END',
  },
  {
    actionKey: 'SHINOBU_HEAL_CHECKPOINT',
    eventType: 'GIFT',
    tiktokGiftId: 5827,
    tiktokGiftName: 'Helado',
    giftCoinValue: 1,
    giftImageUrl: findGift(5827)?.imageUrl,
    cooldownMs: 2000,
    priority: 15,
    streakMode: 'ON_REPEAT_END',
  },
  {
    actionKey: 'DOUMA_ICE_FLOOR',
    eventType: 'GIFT',
    tiktokGiftId: 5879,
    tiktokGiftName: 'Dona',
    giftCoinValue: 30,
    giftImageUrl: findGift(5879)?.imageUrl,
    cooldownMs: 3000,
    priority: 30,
    streakMode: 'ON_REPEAT_END',
  },
  {
    actionKey: 'DEMON_CURSE_SIZE',
    eventType: 'GIFT',
    tiktokGiftId: 5659,
    tiktokGiftName: 'Gorra',
    giftCoinValue: 99,
    giftImageUrl: findGift(5659)?.imageUrl,
    cooldownMs: 4000,
    priority: 40,
    streakMode: 'ON_REPEAT_END',
  },
  {
    actionKey: 'GOJO_INFINITY_SHIELD',
    eventType: 'GIFT',
    tiktokGiftId: 5762,
    tiktokGiftName: 'Confeti',
    giftCoinValue: 100,
    giftImageUrl: findGift(5762)?.imageUrl,
    cooldownMs: 5000,
    priority: 45,
    streakMode: 'ON_REPEAT_END',
  },
  {
    actionKey: 'SUKUNA_SLASH',
    eventType: 'GIFT',
    tiktokGiftId: 6070,
    tiktokGiftName: 'Pistola de Dinero',
    giftCoinValue: 500,
    giftImageUrl: findGift(6070)?.imageUrl,
    paramsOverrideJson: JSON.stringify({ force: 110, rollbackStages: 1 }),
    cooldownMs: 4000,
    priority: 75,
    streakMode: 'ON_REPEAT_END',
  },
  {
    actionKey: 'MADARA_METEOR',
    eventType: 'GIFT',
    tiktokGiftId: 5897,
    tiktokGiftName: 'Sandía',
    giftCoinValue: 1000,
    giftImageUrl: findGift(5897)?.imageUrl,
    cooldownMs: 5000,
    priority: 85,
    streakMode: 'ON_REPEAT_END',
  },
  {
    actionKey: 'NIMBUS_SKIP_CHECKPOINT',
    eventType: 'GIFT',
    tiktokGiftId: 5650,
    tiktokGiftName: 'Galaxia',
    giftCoinValue: 1000,
    giftImageUrl: findGift(5650)?.imageUrl,
    cooldownMs: 5000,
    priority: 95,
    streakMode: 'ON_REPEAT_END',
  },
  {
    actionKey: 'GOKU_KAMEHAMEHA_BRIDGE',
    eventType: 'LIKE_THRESHOLD',
    threshold: 100,
    cooldownMs: 5000,
    priority: 25,
    streakMode: 'ON_REPEAT_END',
  },
  {
    actionKey: 'NARUTO_CLONE_RESCUE',
    eventType: 'FOLLOW',
    cooldownMs: 5000,
    priority: 25,
    streakMode: 'ON_REPEAT_END',
  },
];

async function enableSqliteWalIfNeeded(): Promise<void> {
  const dbUrl = process.env['DATABASE_URL'] ?? 'file:./dev.db';
  if (dbUrl.trim().toLowerCase().startsWith('file:')) {
    await prisma.$queryRawUnsafe('PRAGMA journal_mode = WAL;');
    await prisma.$queryRawUnsafe('PRAGMA busy_timeout = 5000;');
  }
}

async function main(): Promise<void> {
  console.log('Iniciando seed SaaS de TikSync (Fase A)...');
  await enableSqliteWalIfNeeded();

  // 0. Configuración global de plataforma (Términos y Condiciones + Redes Sociales)
  // Se usa `update: {}` para jamás sobrescribir ediciones realizadas por el Administrador.
  await prisma.platformSetting.upsert({
    where: { id: 'default' },
    update: {},
    create: {
      id: 'default',
      termsAndConditions: DEFAULT_TERMS_AND_CONDITIONS,
      termsUpdatedAt: new Date(),
      socialLinksJson: JSON.stringify(DEFAULT_SOCIAL_LINKS),
    },
  });
  console.log('Configuración global de plataforma (Términos y Redes Sociales) asegurada.');

  // 0.1 Precargar las 10 plantillas de correo editables (upsert preservando ediciones del Admin)
  for (const tpl of DEFAULT_EMAIL_TEMPLATES) {
    await prisma.emailTemplate.upsert({
      where: { key: tpl.key },
      update: {
        name: tpl.name,
        description: tpl.description,
        defaultSubject: tpl.defaultSubject,
        defaultBodyHtml: tpl.defaultBodyHtml,
        availableVariables: JSON.stringify(tpl.availableVariables),
      },
      create: {
        key: tpl.key,
        name: tpl.name,
        description: tpl.description,
        isActive: true,
        subject: tpl.defaultSubject,
        bodyHtml: tpl.defaultBodyHtml,
        defaultSubject: tpl.defaultSubject,
        defaultBodyHtml: tpl.defaultBodyHtml,
        availableVariables: JSON.stringify(tpl.availableVariables),
      },
    });
  }
  console.log(
    `Plantillas de correo editables precargadas: ${DEFAULT_EMAIL_TEMPLATES.length} plantillas.`,
  );

  const defaultMenusJson = JSON.stringify(DEFAULT_ALLOWED_MENUS);
  const now = new Date();

  // 1. Crear usuario ADMIN por defecto
  const adminPasswordHash = await bcrypt.hash(DEFAULT_ADMIN_PASSWORD, 10);
  const adminUser = await prisma.user.upsert({
    where: { email: DEFAULT_ADMIN_EMAIL },
    update: {
      role: 'ADMIN',
      isActive: true,
      emailVerified: true,
    },
    create: {
      username: 'admin',
      name: 'Administrador TikSync',
      email: DEFAULT_ADMIN_EMAIL,
      passwordHash: adminPasswordHash,
      role: 'ADMIN',
      isActive: true,
      emailVerified: true,
      acceptedTermsAt: now,
      subscriptionStatus: 'VIP',
      allowedMenus: defaultMenusJson,
      tiktokUsername: null,
      robloxUsername: null,
      countryCode: 'VE',
    },
  });

  // 2. Crear usuario STREAMER de prueba
  const streamerPasswordHash = await bcrypt.hash(DEFAULT_STREAMER_PASSWORD, 10);
  const streamerUser = await prisma.user.upsert({
    where: { email: DEFAULT_STREAMER_EMAIL },
    update: {
      isActive: true,
      emailVerified: true,
    },
    create: {
      username: 'streamer_demo',
      name: 'Streamer Demo',
      email: DEFAULT_STREAMER_EMAIL,
      passwordHash: streamerPasswordHash,
      role: 'STREAMER',
      isActive: true,
      emailVerified: true,
      acceptedTermsAt: now,
      subscriptionStatus: 'FREE',
      allowedMenus: defaultMenusJson,
      tiktokUsername: 'streamer_demo',
      robloxUsername: 'StreamerDemoRBX',
      countryCode: 'VE',
    },
  });

  // 3. Sembrar catálogo base de regalos de respaldo (VE / LATAM) en GiftCatalog sin IDs genéricos falsos
  // (los `robloxAssetId` reales se generan automáticamente vía Roblox Open Cloud Assets API al sincronizar).
  const defaultCountry = 'VE';
  for (const gift of DEFAULT_TIKTOK_GIFTS) {
    await prisma.giftCatalog.upsert({
      where: {
        giftId_countryCode: {
          giftId: gift.giftId,
          countryCode: defaultCountry,
        },
      },
      update: {
        name: gift.name,
        diamondCount: gift.diamondCount,
        imageUrl: gift.imageUrl,
      },
      create: {
        giftId: gift.giftId,
        name: gift.name,
        diamondCount: gift.diamondCount,
        imageUrl: gift.imageUrl,
        robloxAssetId: null,
        countryCode: defaultCountry,
        isCustom: false,
      },
    });
  }
  console.log(
    `Catálogo regional de regalos (${defaultCountry}) asegurado (${DEFAULT_TIKTOK_GIFTS.length} regalos base).`,
  );

  // 4. Crear o asegurar juego "Obby Caótico TikTok" (idempotente con upsert)
  const gameSlug = 'obby-caotico-tiktok';
  const game = await prisma.game.upsert({
    where: { slug: gameSlug },
    update: {
      platform: 'ROBLOX',
    },
    create: {
      name: 'Obby Caótico TikTok',
      slug: gameSlug,
      description:
        'Carrera de obstáculos interactiva donde el chat y los regalos de TikTok Live eligen entre sabotear o ayudar al streamer en tiempo real.',
      thumbnailUrl: null,
      imageUrl: null,
      isBeta: true,
      platform: 'ROBLOX',
      robloxUniverseId: null,
      robloxPlaceId: null,
      apiKey: generateGameApiKey(),
      isActive: true,
      deliveryMode: 'POLLING',
    },
  });

  console.log(`Juego asegurado: ${game.name} (${game.slug})`);

  // 5. Crear o actualizar las 16 acciones temáticas (8 Sabotajes + 8 Ayudas) usando upsert
  const actionMap = new Map<string, string>();
  for (const action of OBBY_GAME_ACTIONS) {
    const savedAction = await prisma.gameAction.upsert({
      where: {
        gameId_actionKey: {
          gameId: game.id,
          actionKey: action.actionKey,
        },
      },
      update: {
        displayName: action.displayName,
        description: action.description ?? null,
        category: action.category,
        defaultParamsJson: action.defaultParamsJson,
      },
      create: {
        gameId: game.id,
        actionKey: action.actionKey,
        displayName: action.displayName,
        description: action.description ?? null,
        category: action.category,
        defaultParamsJson: action.defaultParamsJson,
      },
    });
    actionMap.set(savedAction.actionKey, savedAction.id);
  }

  // 5.1 Migrar de forma segura cualquier regla existente (EventMapping) que apuntara a una de las
  //     12 claves anteriores hacia su equivalente del catálogo de 16 acciones, sin eliminar jamás
  //     reglas configuradas por los usuarios.
  let migratedMappingsCount = 0;
  let cleanedLegacyActionsCount = 0;
  for (const [legacyKey, targetKey] of Object.entries(LEGACY_ACTION_MIGRATION_MAP)) {
    const targetActionId = actionMap.get(targetKey);
    if (!targetActionId) continue;

    const legacyAction = await prisma.gameAction.findUnique({
      where: {
        gameId_actionKey: {
          gameId: game.id,
          actionKey: legacyKey,
        },
      },
      select: { id: true },
    });

    if (!legacyAction) continue;

    const updated = await prisma.eventMapping.updateMany({
      where: {
        gameId: game.id,
        gameActionId: legacyAction.id,
      },
      data: {
        gameActionId: targetActionId,
      },
    });
    migratedMappingsCount += updated.count;

    // Eliminar la acción legacy únicamente cuando ya no tenga ninguna regla asociada
    const remainingRefs = await prisma.eventMapping.count({
      where: { gameActionId: legacyAction.id },
    });
    if (remainingRefs === 0) {
      await prisma.gameAction.delete({ where: { id: legacyAction.id } });
      cleanedLegacyActionsCount += 1;
    }
  }

  console.log(
    `Acciones temáticas sincronizadas: ${actionMap.size} acciones (8 Sabotajes, 8 Ayudas).` +
      (migratedMappingsCount > 0
        ? ` Reglas preservadas y actualizadas: ${migratedMappingsCount}.`
        : '') +
      (cleanedLegacyActionsCount > 0
        ? ` Claves legacy retiradas: ${cleanedLegacyActionsCount}.`
        : ''),
  );

  // 6. Crear configuración personalizada por defecto para el Streamer de prueba
  await prisma.streamerGameConfig.upsert({
    where: {
      userId_gameId: {
        userId: streamerUser.id,
        gameId: game.id,
      },
    },
    update: {},
    create: {
      userId: streamerUser.id,
      gameId: game.id,
      sabotageColumnTitle: 'SABOTAJES',
      helpColumnTitle: 'AYUDAS',
    },
  });

  // 7. Crear mapeos de ejemplo para el Streamer de prueba si aún no tiene ninguno
  const existingMappingsCount = await prisma.eventMapping.count({
    where: {
      userId: streamerUser.id,
      gameId: game.id,
    },
  });

  if (existingMappingsCount === 0) {
    for (const mapping of EXAMPLE_MAPPINGS) {
      const gameActionId = actionMap.get(mapping.actionKey);
      if (!gameActionId) {
        throw new Error(`No se encontró la acción ${mapping.actionKey} al sembrar mapeos.`);
      }

      await prisma.eventMapping.create({
        data: {
          userId: streamerUser.id,
          gameId: game.id,
          gameActionId,
          eventType: mapping.eventType,
          tiktokGiftId: mapping.tiktokGiftId ?? null,
          tiktokGiftName: mapping.tiktokGiftName ?? null,
          giftCoinValue: mapping.giftCoinValue ?? null,
          giftImageUrl: mapping.giftImageUrl ?? null,
          robloxAssetId: null,
          threshold: mapping.threshold ?? null,
          chatKeyword: mapping.chatKeyword ?? null,
          paramsOverrideJson: mapping.paramsOverrideJson ?? null,
          cooldownMs: mapping.cooldownMs,
          priority: mapping.priority,
          isEnabled: true,
          streakMode: mapping.streakMode,
        },
      });
    }
    console.log(`Mapeos de ejemplo creados para ${streamerUser.email}: ${EXAMPLE_MAPPINGS.length} reglas.`);
  } else {
    console.log(
      `El streamer de prueba ya cuenta con ${existingMappingsCount} reglas configuradas; se omite duplicación.`,
    );
  }

  // 7.1 Registrar juego web "Robot Cleaner 2D" (idempotente con upsert) + 10 acciones interactivas
  const robotCleanerSlug = 'robot-cleaner';
  const defaultRobotPlayUrl =
    process.env['ROBOT_CLEANER_PLAY_URL']?.trim() || '/play/robot-cleaner/';
  const existingRobotCleaner = await prisma.game.findUnique({
    where: { slug: robotCleanerSlug },
    select: { playUrl: true },
  });

  const robotCleanerGame = await prisma.game.upsert({
    where: { slug: robotCleanerSlug },
    update: {
      name: 'Robot Cleaner 2D',
      platform: 'WEB',
      robloxUniverseId: null,
      robloxPlaceId: null,
      robloxUrl: null,
      ...(existingRobotCleaner?.playUrl ? {} : { playUrl: defaultRobotPlayUrl }),
    },
    create: {
      name: 'Robot Cleaner 2D',
      slug: robotCleanerSlug,
      description:
        'Juego web vertical 9:16 a 60 FPS para TikTok Live: limpia baldosas llenas de barro con tu Robot Aspiradora mientras el chat lanza sabotajes o invoca escuadrones de mini-robots en tiempo real.',
      thumbnailUrl: null,
      imageUrl: null,
      isBeta: false,
      platform: 'WEB',
      robloxUniverseId: null,
      robloxPlaceId: null,
      robloxUrl: null,
      playUrl: defaultRobotPlayUrl,
      apiKey: generateGameApiKey(),
      isActive: true,
      deliveryMode: 'POLLING',
    },
  });
  console.log(
    `Juego web asegurado: ${robotCleanerGame.name} (${robotCleanerGame.slug} -> ${robotCleanerGame.playUrl})`,
  );

  const robotActionMap = new Map<string, string>();
  for (const action of ROBOT_CLEANER_ACTIONS) {
    const saved = await prisma.gameAction.upsert({
      where: {
        gameId_actionKey: {
          gameId: robotCleanerGame.id,
          actionKey: action.actionKey,
        },
      },
      update: {
        displayName: action.displayName,
        description: action.description ?? null,
        category: action.category,
        defaultParamsJson: action.defaultParamsJson,
      },
      create: {
        gameId: robotCleanerGame.id,
        actionKey: action.actionKey,
        displayName: action.displayName,
        description: action.description ?? null,
        category: action.category,
        defaultParamsJson: action.defaultParamsJson,
      },
    });
    robotActionMap.set(saved.actionKey, saved.id);
  }
  console.log(
    `Acciones de Robot Cleaner 2D sincronizadas: ${robotActionMap.size} acciones (5 Sabotajes, 5 Ayudas).`,
  );

  await prisma.streamerGameConfig.upsert({
    where: {
      userId_gameId: {
        userId: streamerUser.id,
        gameId: robotCleanerGame.id,
      },
    },
    update: {},
    create: {
      userId: streamerUser.id,
      gameId: robotCleanerGame.id,
      sabotageColumnTitle: 'SABOTAJES',
      helpColumnTitle: 'AYUDAS',
    },
  });

  const ROBOT_EXAMPLE_MAPPINGS: ReadonlyArray<SeedMappingDefinition> = [
    {
      actionKey: 'MUD_SPLASH',
      eventType: 'GIFT',
      tiktokGiftId: 5655,
      tiktokGiftName: 'Rosa',
      giftCoinValue: 1,
      giftImageUrl: findGift(5655)?.imageUrl,
      cooldownMs: 800,
      priority: 15,
      streakMode: 'ON_REPEAT_END',
    },
    {
      actionKey: 'TURBO_BOOST',
      eventType: 'GIFT',
      tiktokGiftId: 6064,
      tiktokGiftName: 'GG',
      giftCoinValue: 1,
      giftImageUrl: findGift(6064)?.imageUrl,
      cooldownMs: 1000,
      priority: 15,
      streakMode: 'ON_REPEAT_END',
    },
    {
      actionKey: 'REVERSE_CONTROLS',
      eventType: 'GIFT',
      tiktokGiftId: 5827,
      tiktokGiftName: 'Helado',
      giftCoinValue: 1,
      giftImageUrl: findGift(5827)?.imageUrl,
      cooldownMs: 1500,
      priority: 20,
      streakMode: 'ON_REPEAT_END',
    },
    {
      actionKey: 'SOCK_JAM',
      eventType: 'GIFT',
      tiktokGiftId: 5879,
      tiktokGiftName: 'Dona',
      giftCoinValue: 30,
      giftImageUrl: findGift(5879)?.imageUrl,
      cooldownMs: 2500,
      priority: 35,
      streakMode: 'ON_REPEAT_END',
    },
    {
      actionKey: 'MOP_MODE',
      eventType: 'GIFT',
      tiktokGiftId: 5659,
      tiktokGiftName: 'Gorra',
      giftCoinValue: 99,
      giftImageUrl: findGift(5659)?.imageUrl,
      cooldownMs: 2500,
      priority: 40,
      streakMode: 'ON_REPEAT_END',
    },
    {
      actionKey: 'SHIELD_BUBBLE',
      eventType: 'GIFT',
      tiktokGiftId: 5762,
      tiktokGiftName: 'Confeti',
      giftCoinValue: 100,
      giftImageUrl: findGift(5762)?.imageUrl,
      cooldownMs: 3000,
      priority: 45,
      streakMode: 'ON_REPEAT_END',
    },
    {
      actionKey: 'TRASH_RAIN',
      eventType: 'GIFT',
      tiktokGiftId: 6070,
      tiktokGiftName: 'Pistola de Dinero',
      giftCoinValue: 500,
      giftImageUrl: findGift(6070)?.imageUrl,
      cooldownMs: 3500,
      priority: 70,
      streakMode: 'ON_REPEAT_END',
    },
    {
      actionKey: 'ROBOT_SQUAD',
      eventType: 'GIFT',
      tiktokGiftId: 5897,
      tiktokGiftName: 'Sandía',
      giftCoinValue: 1000,
      giftImageUrl: findGift(5897)?.imageUrl,
      cooldownMs: 3500,
      priority: 85,
      streakMode: 'ON_REPEAT_END',
    },
    {
      actionKey: 'CLEAN_BOMB',
      eventType: 'GIFT',
      tiktokGiftId: 5650,
      tiktokGiftName: 'Galaxia',
      giftCoinValue: 1000,
      giftImageUrl: findGift(5650)?.imageUrl,
      cooldownMs: 3500,
      priority: 95,
      streakMode: 'ON_REPEAT_END',
    },
    {
      actionKey: 'SHRINK_ROBOT',
      eventType: 'LIKE_THRESHOLD',
      threshold: 100,
      cooldownMs: 4000,
      priority: 25,
      streakMode: 'ON_REPEAT_END',
    },
  ];

  const existingRobotMappings = await prisma.eventMapping.count({
    where: {
      userId: streamerUser.id,
      gameId: robotCleanerGame.id,
    },
  });

  if (existingRobotMappings === 0) {
    for (const mapping of ROBOT_EXAMPLE_MAPPINGS) {
      const gameActionId = robotActionMap.get(mapping.actionKey);
      if (!gameActionId) continue;
      await prisma.eventMapping.create({
        data: {
          userId: streamerUser.id,
          gameId: robotCleanerGame.id,
          gameActionId,
          eventType: mapping.eventType,
          tiktokGiftId: mapping.tiktokGiftId ?? null,
          tiktokGiftName: mapping.tiktokGiftName ?? null,
          giftCoinValue: mapping.giftCoinValue ?? null,
          giftImageUrl: mapping.giftImageUrl ?? null,
          robloxAssetId: null,
          threshold: mapping.threshold ?? null,
          chatKeyword: mapping.chatKeyword ?? null,
          paramsOverrideJson: mapping.paramsOverrideJson ?? null,
          cooldownMs: mapping.cooldownMs,
          priority: mapping.priority,
          isEnabled: true,
          streakMode: mapping.streakMode,
        },
      });
    }
    console.log(
      `Mapeos de ejemplo de Robot Cleaner 2D creados para ${streamerUser.email}: ${ROBOT_EXAMPLE_MAPPINGS.length} reglas.`,
    );
  }

  // 7.2 Registrar juego web "Robot Cleaner 3D" (idempotente con upsert) + 16 acciones interactivas
  const robotCleaner3DSlug = 'robot-cleaner-3d';
  const defaultRobot3DPlayUrl =
    process.env['ROBOT_CLEANER_3D_PLAY_URL']?.trim() || '/play/robot-cleaner-3d/';
  const existingRobotCleaner3D = await prisma.game.findUnique({
    where: { slug: robotCleaner3DSlug },
    select: { playUrl: true },
  });

  const robotCleaner3DGame = await prisma.game.upsert({
    where: { slug: robotCleaner3DSlug },
    update: {
      name: 'Robot Cleaner 3D',
      platform: 'WEB',
      robloxUniverseId: null,
      robloxPlaceId: null,
      robloxUrl: null,
      ...(existingRobotCleaner3D?.playUrl ? {} : { playUrl: defaultRobot3DPlayUrl }),
    },
    create: {
      name: 'Robot Cleaner 3D',
      slug: robotCleaner3DSlug,
      description:
        'Juego web en 3D real (Three.js) en formato vertical 9:16: recorre los pasillos de un supermercado limpiando barro y derrames con tu Robot Aspiradora 3D mientras TikTok Live lanza sabotajes o despliega escuadrones de mini-robots en tiempo real.',
      thumbnailUrl: null,
      imageUrl: null,
      isBeta: false,
      platform: 'WEB',
      robloxUniverseId: null,
      robloxPlaceId: null,
      robloxUrl: null,
      playUrl: defaultRobot3DPlayUrl,
      apiKey: generateGameApiKey(),
      isActive: true,
      deliveryMode: 'POLLING',
    },
  });
  console.log(
    `Juego web 3D asegurado: ${robotCleaner3DGame.name} (${robotCleaner3DGame.slug} -> ${robotCleaner3DGame.playUrl})`,
  );

  const robot3DActionMap = new Map<string, string>();
  for (const action of ROBOT_CLEANER_3D_ACTIONS) {
    const existingAction = await prisma.gameAction.findUnique({
      where: {
        gameId_actionKey: {
          gameId: robotCleaner3DGame.id,
          actionKey: action.actionKey,
        },
      },
      select: { id: true, defaultParamsJson: true },
    });

    const seedParams = parseActionParamsJson(action.defaultParamsJson);
    const existingParams = parseActionParamsJson(existingAction?.defaultParamsJson);
    const hasValidExistingAmount =
      typeof existingParams['amount'] === 'number' &&
      Number.isFinite(existingParams['amount']) &&
      existingParams['amount'] > 0;
    const mergedDefaultParamsJson = JSON.stringify({
      ...seedParams,
      ...existingParams,
      ...(hasValidExistingAmount ? {} : { amount: seedParams['amount'] }),
    });

    const saved = await prisma.gameAction.upsert({
      where: {
        gameId_actionKey: {
          gameId: robotCleaner3DGame.id,
          actionKey: action.actionKey,
        },
      },
      update: hasValidExistingAmount
        ? {}
        : {
            defaultParamsJson: mergedDefaultParamsJson,
          },
      create: {
        gameId: robotCleaner3DGame.id,
        actionKey: action.actionKey,
        displayName: action.displayName,
        description: action.description ?? null,
        category: action.category,
        defaultParamsJson: action.defaultParamsJson,
      },
    });
    robot3DActionMap.set(saved.actionKey, saved.id);
  }
  console.log(
    `Acciones de Robot Cleaner 3D sincronizadas: ${robot3DActionMap.size} acciones (11 Sabotajes, 5 Ayudas).`,
  );

  await prisma.streamerGameConfig.upsert({
    where: {
      userId_gameId: {
        userId: streamerUser.id,
        gameId: robotCleaner3DGame.id,
      },
    },
    update: {},
    create: {
      userId: streamerUser.id,
      gameId: robotCleaner3DGame.id,
      sabotageColumnTitle: 'SABOTAJES',
      helpColumnTitle: 'AYUDAS',
    },
  });

  const ROBOT_3D_EXAMPLE_MAPPINGS: ReadonlyArray<SeedMappingDefinition> = [
    {
      actionKey: 'MUD_SPLASH',
      eventType: 'GIFT',
      tiktokGiftId: 5655,
      tiktokGiftName: 'Rosa',
      giftCoinValue: 1,
      giftImageUrl: findGift(5655)?.imageUrl,
      cooldownMs: 800,
      priority: 15,
      streakMode: 'ON_REPEAT_END',
    },
    {
      actionKey: 'TURBO_BOOST',
      eventType: 'GIFT',
      tiktokGiftId: 6064,
      tiktokGiftName: 'GG',
      giftCoinValue: 1,
      giftImageUrl: findGift(6064)?.imageUrl,
      cooldownMs: 1000,
      priority: 15,
      streakMode: 'ON_REPEAT_END',
    },
    {
      actionKey: 'CONFUSE_PATH',
      eventType: 'GIFT',
      tiktokGiftId: 5827,
      tiktokGiftName: 'Helado',
      giftCoinValue: 1,
      giftImageUrl: findGift(5827)?.imageUrl,
      cooldownMs: 1500,
      priority: 20,
      streakMode: 'ON_REPEAT_END',
    },
    {
      actionKey: 'SOCK_JAM',
      eventType: 'GIFT',
      tiktokGiftId: 5879,
      tiktokGiftName: 'Dona',
      giftCoinValue: 30,
      giftImageUrl: findGift(5879)?.imageUrl,
      cooldownMs: 2500,
      priority: 35,
      streakMode: 'ON_REPEAT_END',
    },
    {
      actionKey: 'MOP_MODE',
      eventType: 'GIFT',
      tiktokGiftId: 5659,
      tiktokGiftName: 'Gorra',
      giftCoinValue: 99,
      giftImageUrl: findGift(5659)?.imageUrl,
      cooldownMs: 2500,
      priority: 40,
      streakMode: 'ON_REPEAT_END',
    },
    {
      actionKey: 'SHIELD_BUBBLE',
      eventType: 'GIFT',
      tiktokGiftId: 5762,
      tiktokGiftName: 'Confeti',
      giftCoinValue: 100,
      giftImageUrl: findGift(5762)?.imageUrl,
      cooldownMs: 3000,
      priority: 45,
      streakMode: 'ON_REPEAT_END',
    },
    {
      actionKey: 'TRASH_RAIN',
      eventType: 'GIFT',
      tiktokGiftId: 6070,
      tiktokGiftName: 'Pistola de Dinero',
      giftCoinValue: 500,
      giftImageUrl: findGift(6070)?.imageUrl,
      cooldownMs: 3500,
      priority: 70,
      streakMode: 'ON_REPEAT_END',
    },
    {
      actionKey: 'ROBOT_SQUAD',
      eventType: 'GIFT',
      tiktokGiftId: 5897,
      tiktokGiftName: 'Sandía',
      giftCoinValue: 1000,
      giftImageUrl: findGift(5897)?.imageUrl,
      cooldownMs: 3500,
      priority: 85,
      streakMode: 'ON_REPEAT_END',
    },
    {
      actionKey: 'CLEAN_BOMB',
      eventType: 'GIFT',
      tiktokGiftId: 5650,
      tiktokGiftName: 'Galaxia',
      giftCoinValue: 1000,
      giftImageUrl: findGift(5650)?.imageUrl,
      cooldownMs: 3500,
      priority: 95,
      streakMode: 'ON_REPEAT_END',
    },
    {
      actionKey: 'SHRINK_ROBOT',
      eventType: 'LIKE_THRESHOLD',
      threshold: 100,
      cooldownMs: 4000,
      priority: 25,
      streakMode: 'ON_REPEAT_END',
    },
  ];

  const existingRobot3DMappings = await prisma.eventMapping.count({
    where: {
      userId: streamerUser.id,
      gameId: robotCleaner3DGame.id,
    },
  });

  if (existingRobot3DMappings === 0) {
    for (const mapping of ROBOT_3D_EXAMPLE_MAPPINGS) {
      const gameActionId = robot3DActionMap.get(mapping.actionKey);
      if (!gameActionId) continue;
      await prisma.eventMapping.create({
        data: {
          userId: streamerUser.id,
          gameId: robotCleaner3DGame.id,
          gameActionId,
          eventType: mapping.eventType,
          tiktokGiftId: mapping.tiktokGiftId ?? null,
          tiktokGiftName: mapping.tiktokGiftName ?? null,
          giftCoinValue: mapping.giftCoinValue ?? null,
          giftImageUrl: mapping.giftImageUrl ?? null,
          robloxAssetId: null,
          threshold: mapping.threshold ?? null,
          chatKeyword: mapping.chatKeyword ?? null,
          paramsOverrideJson: mapping.paramsOverrideJson ?? null,
          cooldownMs: mapping.cooldownMs,
          priority: mapping.priority,
          isEnabled: true,
          streakMode: mapping.streakMode,
        },
      });
    }
    console.log(
      `Mapeos de ejemplo de Robot Cleaner 3D creados para ${streamerUser.email}: ${ROBOT_3D_EXAMPLE_MAPPINGS.length} reglas.`,
    );
  }

  // 7.3 Registrar juego web "Tower Battle VS" (idempotente con upsert) + 10 acciones interactivas
  const towerBattleSlug = 'tower-battle';
  const defaultTowerBattlePlayUrl =
    process.env['TOWER_BATTLE_PLAY_URL']?.trim() || '/play/tower-battle/';
  const existingTowerBattle = await prisma.game.findUnique({
    where: { slug: towerBattleSlug },
    select: { playUrl: true },
  });

  const towerBattleGame = await prisma.game.upsert({
    where: { slug: towerBattleSlug },
    update: {
      name: 'Tower Battle VS',
      platform: 'WEB',
      robloxUniverseId: null,
      robloxPlaceId: null,
      robloxUrl: null,
      ...(existingTowerBattle?.playUrl ? {} : { playUrl: defaultTowerBattlePlayUrl }),
    },
    create: {
      name: 'Tower Battle VS',
      slug: towerBattleSlug,
      description:
        'Batalla interactiva de torres 2.5D en vivo para TikTok Live (responsive horizontal y vertical): dos equipos compiten apilando bloques por comentarios del chat y regalos mientras lanzan ataques destructivos a la torre rival hasta ganar la Copa.',
      thumbnailUrl: null,
      imageUrl: null,
      isBeta: false,
      platform: 'WEB',
      robloxUniverseId: null,
      robloxPlaceId: null,
      robloxUrl: null,
      playUrl: defaultTowerBattlePlayUrl,
      apiKey: generateGameApiKey(),
      isActive: true,
      deliveryMode: 'POLLING',
    },
  });
  console.log(
    `Juego web asegurado: ${towerBattleGame.name} (${towerBattleGame.slug} -> ${towerBattleGame.playUrl})`,
  );

  const towerActionMap = new Map<string, string>();
  for (const action of TOWER_BATTLE_ACTIONS) {
    const saved = await prisma.gameAction.upsert({
      where: {
        gameId_actionKey: {
          gameId: towerBattleGame.id,
          actionKey: action.actionKey,
        },
      },
      update: {
        displayName: action.displayName,
        description: action.description ?? null,
        category: action.category,
        defaultParamsJson: action.defaultParamsJson,
      },
      create: {
        gameId: towerBattleGame.id,
        actionKey: action.actionKey,
        displayName: action.displayName,
        description: action.description ?? null,
        category: action.category,
        defaultParamsJson: action.defaultParamsJson,
      },
    });
    towerActionMap.set(saved.actionKey, saved.id);
  }
  console.log(
    `Acciones de Tower Battle VS sincronizadas: ${towerActionMap.size} acciones (5 Equipo 1, 5 Equipo 2).`,
  );

  await prisma.streamerGameConfig.upsert({
    where: {
      userId_gameId: {
        userId: streamerUser.id,
        gameId: towerBattleGame.id,
      },
    },
    update: {},
    create: {
      userId: streamerUser.id,
      gameId: towerBattleGame.id,
      sabotageColumnTitle: 'EQUIPO 1 (13)',
      helpColumnTitle: 'EQUIPO 2 (22)',
    },
  });

  const TOWER_EXAMPLE_MAPPINGS: ReadonlyArray<SeedMappingDefinition> = [
    // Equipo 1 (Izquierdo)
    {
      actionKey: 'TEAM1_ADD_20',
      eventType: 'GIFT',
      tiktokGiftId: 5655,
      tiktokGiftName: 'Rosa',
      giftCoinValue: 1,
      giftImageUrl: findGift(5655)?.imageUrl,
      cooldownMs: 300,
      priority: 15,
      streakMode: 'PER_UNIT',
    },
    {
      actionKey: 'TEAM1_ADD_100',
      eventType: 'GIFT',
      tiktokGiftId: 5879,
      tiktokGiftName: 'Dona',
      giftCoinValue: 30,
      giftImageUrl: findGift(5879)?.imageUrl,
      cooldownMs: 500,
      priority: 30,
      streakMode: 'ON_REPEAT_END',
    },
    {
      actionKey: 'TEAM1_ADD_500',
      eventType: 'GIFT',
      tiktokGiftId: 5659,
      tiktokGiftName: 'Gorra',
      giftCoinValue: 99,
      giftImageUrl: findGift(5659)?.imageUrl,
      cooldownMs: 800,
      priority: 55,
      streakMode: 'ON_REPEAT_END',
    },
    {
      actionKey: 'TEAM1_MEGA_2000',
      eventType: 'GIFT',
      tiktokGiftId: 5897,
      tiktokGiftName: 'Sandía',
      giftCoinValue: 1000,
      giftImageUrl: findGift(5897)?.imageUrl,
      cooldownMs: 1200,
      priority: 90,
      streakMode: 'ON_REPEAT_END',
    },
    {
      actionKey: 'TEAM1_ATTACK_RIVAL_300',
      eventType: 'GIFT',
      tiktokGiftId: 6070,
      tiktokGiftName: 'Pistola de Dinero',
      giftCoinValue: 500,
      giftImageUrl: findGift(6070)?.imageUrl,
      cooldownMs: 1000,
      priority: 75,
      streakMode: 'ON_REPEAT_END',
    },
    // Equipo 2 (Derecho)
    {
      actionKey: 'TEAM2_ADD_20',
      eventType: 'GIFT',
      tiktokGiftId: 6064,
      tiktokGiftName: 'GG',
      giftCoinValue: 1,
      giftImageUrl: findGift(6064)?.imageUrl,
      cooldownMs: 300,
      priority: 15,
      streakMode: 'PER_UNIT',
    },
    {
      actionKey: 'TEAM2_ADD_100',
      eventType: 'GIFT',
      tiktokGiftId: 5827,
      tiktokGiftName: 'Helado',
      giftCoinValue: 1,
      giftImageUrl: findGift(5827)?.imageUrl,
      cooldownMs: 500,
      priority: 30,
      streakMode: 'ON_REPEAT_END',
    },
    {
      actionKey: 'TEAM2_ADD_500',
      eventType: 'GIFT',
      tiktokGiftId: 5762,
      tiktokGiftName: 'Confeti',
      giftCoinValue: 100,
      giftImageUrl: findGift(5762)?.imageUrl,
      cooldownMs: 800,
      priority: 55,
      streakMode: 'ON_REPEAT_END',
    },
    {
      actionKey: 'TEAM2_MEGA_2000',
      eventType: 'GIFT',
      tiktokGiftId: 5650,
      tiktokGiftName: 'Galaxia',
      giftCoinValue: 1000,
      giftImageUrl: findGift(5650)?.imageUrl,
      cooldownMs: 1200,
      priority: 90,
      streakMode: 'ON_REPEAT_END',
    },
    {
      actionKey: 'TEAM2_ATTACK_RIVAL_300',
      eventType: 'GIFT',
      tiktokGiftId: 5269,
      tiktokGiftName: 'TikTok',
      giftCoinValue: 1,
      giftImageUrl: findGift(5269)?.imageUrl,
      cooldownMs: 1000,
      priority: 75,
      streakMode: 'ON_REPEAT_END',
    },
  ];

  const existingTowerMappings = await prisma.eventMapping.count({
    where: {
      userId: streamerUser.id,
      gameId: towerBattleGame.id,
    },
  });

  if (existingTowerMappings === 0) {
    for (const mapping of TOWER_EXAMPLE_MAPPINGS) {
      const gameActionId = towerActionMap.get(mapping.actionKey);
      if (!gameActionId) continue;
      await prisma.eventMapping.create({
        data: {
          userId: streamerUser.id,
          gameId: towerBattleGame.id,
          gameActionId,
          eventType: mapping.eventType,
          tiktokGiftId: mapping.tiktokGiftId ?? null,
          tiktokGiftName: mapping.tiktokGiftName ?? null,
          giftCoinValue: mapping.giftCoinValue ?? null,
          giftImageUrl: mapping.giftImageUrl ?? null,
          robloxAssetId: null,
          threshold: mapping.threshold ?? null,
          chatKeyword: mapping.chatKeyword ?? null,
          paramsOverrideJson: mapping.paramsOverrideJson ?? null,
          cooldownMs: mapping.cooldownMs,
          priority: mapping.priority,
          isEnabled: true,
          streakMode: mapping.streakMode,
        },
      });
    }
    console.log(
      `Mapeos de ejemplo de Tower Battle VS creados para ${streamerUser.email}: ${TOWER_EXAMPLE_MAPPINGS.length} reglas.`,
    );
  }

  // 7.4 Registrar juego web "Versus Arena TikTok" (idempotente con upsert) + 10 acciones interactivas
  const versusArenaSlug = 'versus-arena';
  const defaultVersusArenaPlayUrl =
    process.env['VERSUS_ARENA_PLAY_URL']?.trim() || '/play/versus-arena/';
  const existingVersusArena = await prisma.game.findUnique({
    where: { slug: versusArenaSlug },
    select: { playUrl: true },
  });

  const versusArenaGame = await prisma.game.upsert({
    where: { slug: versusArenaSlug },
    update: {
      name: 'Versus Arena TikTok',
      platform: 'WEB',
      robloxUniverseId: null,
      robloxPlaceId: null,
      robloxUrl: null,
      ...(existingVersusArena?.playUrl ? {} : { playUrl: defaultVersusArenaPlayUrl }),
    },
    create: {
      name: 'Versus Arena TikTok',
      slug: versusArenaSlug,
      description:
        'Batalla interactiva 1vs1 de tira y afloja a pantalla completa (responsive 16:9 y 9:16) para TikTok Live: dos bandos personalizables (Fútbol Messi vs CR7, Género Girls vs Boys, Banderas de Países o Anime) compiten por chat y regalos desplazando la esfera de energía hasta la zona de Win/Gol.',
      thumbnailUrl: null,
      imageUrl: null,
      isBeta: false,
      platform: 'WEB',
      robloxUniverseId: null,
      robloxPlaceId: null,
      robloxUrl: null,
      playUrl: defaultVersusArenaPlayUrl,
      apiKey: generateGameApiKey(),
      isActive: true,
      deliveryMode: 'POLLING',
    },
  });
  console.log(
    `Juego web asegurado: ${versusArenaGame.name} (${versusArenaGame.slug} -> ${versusArenaGame.playUrl})`,
  );

  const versusActionMap = new Map<string, string>();
  for (const action of VERSUS_ARENA_ACTIONS) {
    const saved = await prisma.gameAction.upsert({
      where: {
        gameId_actionKey: {
          gameId: versusArenaGame.id,
          actionKey: action.actionKey,
        },
      },
      update: {
        displayName: action.displayName,
        description: action.description ?? null,
        category: action.category,
        defaultParamsJson: action.defaultParamsJson,
      },
      create: {
        gameId: versusArenaGame.id,
        actionKey: action.actionKey,
        displayName: action.displayName,
        description: action.description ?? null,
        category: action.category,
        defaultParamsJson: action.defaultParamsJson,
      },
    });
    versusActionMap.set(saved.actionKey, saved.id);
  }
  console.log(
    `Acciones de Versus Arena TikTok sincronizadas: ${versusActionMap.size} acciones (5 Equipo 1, 5 Equipo 2).`,
  );

  await prisma.streamerGameConfig.upsert({
    where: {
      userId_gameId: {
        userId: streamerUser.id,
        gameId: versusArenaGame.id,
      },
    },
    update: {},
    create: {
      userId: streamerUser.id,
      gameId: versusArenaGame.id,
      sabotageColumnTitle: 'EQUIPO 1 (IZQ)',
      helpColumnTitle: 'EQUIPO 2 (DER)',
    },
  });

  const VERSUS_EXAMPLE_MAPPINGS: ReadonlyArray<SeedMappingDefinition> = [
    // Equipo 1 (Izquierdo)
    {
      actionKey: 'TEAM1_PUSH_20',
      eventType: 'GIFT',
      tiktokGiftId: 5655,
      tiktokGiftName: 'Rosa',
      giftCoinValue: 1,
      giftImageUrl: findGift(5655)?.imageUrl,
      cooldownMs: 300,
      priority: 15,
      streakMode: 'PER_UNIT',
    },
    {
      actionKey: 'TEAM1_PUSH_100',
      eventType: 'GIFT',
      tiktokGiftId: 5879,
      tiktokGiftName: 'Dona',
      giftCoinValue: 30,
      giftImageUrl: findGift(5879)?.imageUrl,
      cooldownMs: 500,
      priority: 30,
      streakMode: 'ON_REPEAT_END',
    },
    {
      actionKey: 'TEAM1_MEGA_PUSH_500',
      eventType: 'GIFT',
      tiktokGiftId: 5659,
      tiktokGiftName: 'Gorra',
      giftCoinValue: 99,
      giftImageUrl: findGift(5659)?.imageUrl,
      cooldownMs: 800,
      priority: 55,
      streakMode: 'ON_REPEAT_END',
    },
    {
      actionKey: 'TEAM1_ULTIMATE_2000',
      eventType: 'GIFT',
      tiktokGiftId: 5897,
      tiktokGiftName: 'Sandía',
      giftCoinValue: 1000,
      giftImageUrl: findGift(5897)?.imageUrl,
      cooldownMs: 1200,
      priority: 90,
      streakMode: 'ON_REPEAT_END',
    },
    {
      actionKey: 'TEAM1_SABOTAGE_OPPONENT_300',
      eventType: 'GIFT',
      tiktokGiftId: 6070,
      tiktokGiftName: 'Pistola de Dinero',
      giftCoinValue: 500,
      giftImageUrl: findGift(6070)?.imageUrl,
      cooldownMs: 1000,
      priority: 75,
      streakMode: 'ON_REPEAT_END',
    },
    // Equipo 2 (Derecho)
    {
      actionKey: 'TEAM2_PUSH_20',
      eventType: 'GIFT',
      tiktokGiftId: 6064,
      tiktokGiftName: 'GG',
      giftCoinValue: 1,
      giftImageUrl: findGift(6064)?.imageUrl,
      cooldownMs: 300,
      priority: 15,
      streakMode: 'PER_UNIT',
    },
    {
      actionKey: 'TEAM2_PUSH_100',
      eventType: 'GIFT',
      tiktokGiftId: 5827,
      tiktokGiftName: 'Helado',
      giftCoinValue: 1,
      giftImageUrl: findGift(5827)?.imageUrl,
      cooldownMs: 500,
      priority: 30,
      streakMode: 'ON_REPEAT_END',
    },
    {
      actionKey: 'TEAM2_MEGA_PUSH_500',
      eventType: 'GIFT',
      tiktokGiftId: 5762,
      tiktokGiftName: 'Confeti',
      giftCoinValue: 100,
      giftImageUrl: findGift(5762)?.imageUrl,
      cooldownMs: 800,
      priority: 55,
      streakMode: 'ON_REPEAT_END',
    },
    {
      actionKey: 'TEAM2_ULTIMATE_2000',
      eventType: 'GIFT',
      tiktokGiftId: 5650,
      tiktokGiftName: 'Galaxia',
      giftCoinValue: 1000,
      giftImageUrl: findGift(5650)?.imageUrl,
      cooldownMs: 1200,
      priority: 90,
      streakMode: 'ON_REPEAT_END',
    },
    {
      actionKey: 'TEAM2_SABOTAGE_OPPONENT_300',
      eventType: 'GIFT',
      tiktokGiftId: 5269,
      tiktokGiftName: 'TikTok',
      giftCoinValue: 1,
      giftImageUrl: findGift(5269)?.imageUrl,
      cooldownMs: 1000,
      priority: 75,
      streakMode: 'ON_REPEAT_END',
    },
  ];

  const existingVersusMappings = await prisma.eventMapping.count({
    where: {
      userId: streamerUser.id,
      gameId: versusArenaGame.id,
    },
  });

  if (existingVersusMappings === 0) {
    for (const mapping of VERSUS_EXAMPLE_MAPPINGS) {
      const gameActionId = versusActionMap.get(mapping.actionKey);
      if (!gameActionId) continue;
      await prisma.eventMapping.create({
        data: {
          userId: streamerUser.id,
          gameId: versusArenaGame.id,
          gameActionId,
          eventType: mapping.eventType,
          tiktokGiftId: mapping.tiktokGiftId ?? null,
          tiktokGiftName: mapping.tiktokGiftName ?? null,
          giftCoinValue: mapping.giftCoinValue ?? null,
          giftImageUrl: mapping.giftImageUrl ?? null,
          robloxAssetId: null,
          threshold: mapping.threshold ?? null,
          chatKeyword: mapping.chatKeyword ?? null,
          paramsOverrideJson: mapping.paramsOverrideJson ?? null,
          cooldownMs: mapping.cooldownMs,
          priority: mapping.priority,
          isEnabled: true,
          streakMode: mapping.streakMode,
        },
      });
    }
    console.log(
      `Mapeos de ejemplo de Versus Arena TikTok creados para ${streamerUser.email}: ${VERSUS_EXAMPLE_MAPPINGS.length} reglas.`,
    );
  }

  // 7.5 Registrar juego web "Territory Clash VS" (idempotente con upsert) + 10 acciones interactivas
  const territoryClashSlug = 'territory-clash';
  const defaultTerritoryClashPlayUrl =
    process.env['TERRITORY_CLASH_PLAY_URL']?.trim() || '/play/territory-clash/';
  const existingTerritoryClash = await prisma.game.findUnique({
    where: { slug: territoryClashSlug },
    select: { playUrl: true },
  });

  const territoryClashGame = await prisma.game.upsert({
    where: { slug: territoryClashSlug },
    update: {
      name: 'Territory Clash VS',
      platform: 'WEB',
      robloxUniverseId: null,
      robloxPlaceId: null,
      robloxUrl: null,
      ...(existingTerritoryClash?.playUrl ? {} : { playUrl: defaultTerritoryClashPlayUrl }),
    },
    create: {
      name: 'Territory Clash VS',
      slug: territoryClashSlug,
      description:
        'Conquista de territorio en pantalla dividida dinámica (responsive 16:9 y 9:16) para TikTok Live: dos bloques vibrantes se expanden con física de resorte empujando la línea central luminosa, personajes frente a frente, multitudes animadas con pancartas, multiplicadores X4/X12 y alerta DOMINATING!!.',
      thumbnailUrl: null,
      imageUrl: null,
      isBeta: false,
      platform: 'WEB',
      robloxUniverseId: null,
      robloxPlaceId: null,
      robloxUrl: null,
      playUrl: defaultTerritoryClashPlayUrl,
      apiKey: generateGameApiKey(),
      isActive: true,
      deliveryMode: 'POLLING',
    },
  });
  console.log(
    `Juego web asegurado: ${territoryClashGame.name} (${territoryClashGame.slug} -> ${territoryClashGame.playUrl})`,
  );

  const territoryActionMap = new Map<string, string>();
  for (const action of TERRITORY_CLASH_ACTIONS) {
    const saved = await prisma.gameAction.upsert({
      where: {
        gameId_actionKey: {
          gameId: territoryClashGame.id,
          actionKey: action.actionKey,
        },
      },
      update: {
        displayName: action.displayName,
        description: action.description ?? null,
        category: action.category,
        defaultParamsJson: action.defaultParamsJson,
      },
      create: {
        gameId: territoryClashGame.id,
        actionKey: action.actionKey,
        displayName: action.displayName,
        description: action.description ?? null,
        category: action.category,
        defaultParamsJson: action.defaultParamsJson,
      },
    });
    territoryActionMap.set(saved.actionKey, saved.id);
  }
  console.log(
    `Acciones de Territory Clash VS sincronizadas: ${territoryActionMap.size} acciones (5 Izquierda, 5 Derecha).`,
  );

  await prisma.streamerGameConfig.upsert({
    where: {
      userId_gameId: {
        userId: streamerUser.id,
        gameId: territoryClashGame.id,
      },
    },
    update: {},
    create: {
      userId: streamerUser.id,
      gameId: territoryClashGame.id,
      sabotageColumnTitle: 'TEAM G (IZQ)',
      helpColumnTitle: 'TEAM B (DER)',
    },
  });

  const TERRITORY_EXAMPLE_MAPPINGS: ReadonlyArray<SeedMappingDefinition> = [
    // Equipo Izquierdo
    {
      actionKey: 'LEFT_PUSH_20',
      eventType: 'GIFT',
      tiktokGiftId: 5655,
      tiktokGiftName: 'Rosa',
      giftCoinValue: 1,
      giftImageUrl: findGift(5655)?.imageUrl,
      cooldownMs: 300,
      priority: 15,
      streakMode: 'PER_UNIT',
    },
    {
      actionKey: 'LEFT_PUSH_100',
      eventType: 'GIFT',
      tiktokGiftId: 5879,
      tiktokGiftName: 'Dona',
      giftCoinValue: 30,
      giftImageUrl: findGift(5879)?.imageUrl,
      cooldownMs: 500,
      priority: 30,
      streakMode: 'ON_REPEAT_END',
    },
    {
      actionKey: 'LEFT_MULTIPLIER_X4',
      eventType: 'GIFT',
      tiktokGiftId: 5659,
      tiktokGiftName: 'Gorra',
      giftCoinValue: 99,
      giftImageUrl: findGift(5659)?.imageUrl,
      cooldownMs: 800,
      priority: 60,
      streakMode: 'ON_REPEAT_END',
    },
    {
      actionKey: 'LEFT_MEGA_INVASION_1000',
      eventType: 'GIFT',
      tiktokGiftId: 5897,
      tiktokGiftName: 'Sandía',
      giftCoinValue: 1000,
      giftImageUrl: findGift(5897)?.imageUrl,
      cooldownMs: 1200,
      priority: 90,
      streakMode: 'ON_REPEAT_END',
    },
    {
      actionKey: 'LEFT_SHRINK_RIVAL_300',
      eventType: 'GIFT',
      tiktokGiftId: 6070,
      tiktokGiftName: 'Pistola de Dinero',
      giftCoinValue: 500,
      giftImageUrl: findGift(6070)?.imageUrl,
      cooldownMs: 1000,
      priority: 75,
      streakMode: 'ON_REPEAT_END',
    },
    // Equipo Derecho
    {
      actionKey: 'RIGHT_PUSH_20',
      eventType: 'GIFT',
      tiktokGiftId: 6064,
      tiktokGiftName: 'GG',
      giftCoinValue: 1,
      giftImageUrl: findGift(6064)?.imageUrl,
      cooldownMs: 300,
      priority: 15,
      streakMode: 'PER_UNIT',
    },
    {
      actionKey: 'RIGHT_PUSH_100',
      eventType: 'GIFT',
      tiktokGiftId: 5827,
      tiktokGiftName: 'Helado',
      giftCoinValue: 1,
      giftImageUrl: findGift(5827)?.imageUrl,
      cooldownMs: 500,
      priority: 30,
      streakMode: 'ON_REPEAT_END',
    },
    {
      actionKey: 'RIGHT_MULTIPLIER_X4',
      eventType: 'GIFT',
      tiktokGiftId: 5762,
      tiktokGiftName: 'Confeti',
      giftCoinValue: 100,
      giftImageUrl: findGift(5762)?.imageUrl,
      cooldownMs: 800,
      priority: 60,
      streakMode: 'ON_REPEAT_END',
    },
    {
      actionKey: 'RIGHT_MEGA_INVASION_1000',
      eventType: 'GIFT',
      tiktokGiftId: 5650,
      tiktokGiftName: 'Galaxia',
      giftCoinValue: 1000,
      giftImageUrl: findGift(5650)?.imageUrl,
      cooldownMs: 1200,
      priority: 90,
      streakMode: 'ON_REPEAT_END',
    },
    {
      actionKey: 'RIGHT_SHRINK_RIVAL_300',
      eventType: 'GIFT',
      tiktokGiftId: 5269,
      tiktokGiftName: 'TikTok',
      giftCoinValue: 1,
      giftImageUrl: findGift(5269)?.imageUrl,
      cooldownMs: 1000,
      priority: 75,
      streakMode: 'ON_REPEAT_END',
    },
  ];

  const existingTerritoryMappings = await prisma.eventMapping.count({
    where: {
      userId: streamerUser.id,
      gameId: territoryClashGame.id,
    },
  });

  if (existingTerritoryMappings === 0) {
    for (const mapping of TERRITORY_EXAMPLE_MAPPINGS) {
      const gameActionId = territoryActionMap.get(mapping.actionKey);
      if (!gameActionId) continue;
      await prisma.eventMapping.create({
        data: {
          userId: streamerUser.id,
          gameId: territoryClashGame.id,
          gameActionId,
          eventType: mapping.eventType,
          tiktokGiftId: mapping.tiktokGiftId ?? null,
          tiktokGiftName: mapping.tiktokGiftName ?? null,
          giftCoinValue: mapping.giftCoinValue ?? null,
          giftImageUrl: mapping.giftImageUrl ?? null,
          robloxAssetId: null,
          threshold: mapping.threshold ?? null,
          chatKeyword: mapping.chatKeyword ?? null,
          paramsOverrideJson: mapping.paramsOverrideJson ?? null,
          cooldownMs: mapping.cooldownMs,
          priority: mapping.priority,
          isEnabled: true,
          streakMode: mapping.streakMode,
        },
      });
    }
    console.log(
      `Mapeos de ejemplo de Territory Clash VS creados para ${streamerUser.email}: ${TERRITORY_EXAMPLE_MAPPINGS.length} reglas.`,
    );
  }

  // 7.6 Registrar juego web 3D "Subway Runner TikTok" (idempotente con upsert) + 12 acciones interactivas
  const subwayRunnerSlug = 'subway-runner-tiktok';
  const defaultSubwayRunnerPlayUrl =
    process.env['SUBWAY_RUNNER_PLAY_URL']?.trim() || '/play/subway-runner-tiktok/';
  const existingSubwayRunner = await prisma.game.findUnique({
    where: { slug: subwayRunnerSlug },
    select: { playUrl: true },
  });

  const subwayRunnerGame = await prisma.game.upsert({
    where: { slug: subwayRunnerSlug },
    update: {
      name: 'Subway Runner TikTok',
      platform: 'WEB',
      robloxUniverseId: null,
      robloxPlaceId: null,
      robloxUrl: null,
      ...(existingSubwayRunner?.playUrl ? {} : { playUrl: defaultSubwayRunnerPlayUrl }),
    },
    create: {
      name: 'Subway Runner TikTok',
      slug: subwayRunnerSlug,
      description:
        'Endless Runner 3D (Three.js) en 3 carriles ferroviarios optimizado para 9:16 y 16:9: esquiva trenes azules, vallas, túneles y rampas mientras TikTok Live invoca 12 efectos Anime/Meme en tiempo real (Tren Azul, Meteorito Madara, Bomba Deidara, Hulk Smash, Rinoceronte, Tornado, Nube SSJ, Infinito Gojo, Imán, Jetpack, Turbo y Kurama).',
      thumbnailUrl: null,
      imageUrl: null,
      isBeta: false,
      platform: 'WEB',
      robloxUniverseId: null,
      robloxPlaceId: null,
      robloxUrl: null,
      playUrl: defaultSubwayRunnerPlayUrl,
      apiKey: generateGameApiKey(),
      isActive: true,
      deliveryMode: 'POLLING',
    },
  });
  console.log(
    `Juego web asegurado: ${subwayRunnerGame.name} (${subwayRunnerGame.slug} -> ${subwayRunnerGame.playUrl})`,
  );

  const subwayActionMap = new Map<string, string>();
  for (const action of SUBWAY_RUNNER_ACTIONS) {
    const saved = await prisma.gameAction.upsert({
      where: {
        gameId_actionKey: {
          gameId: subwayRunnerGame.id,
          actionKey: action.actionKey,
        },
      },
      update: {
        displayName: action.displayName,
        description: action.description ?? null,
        category: action.category,
        defaultParamsJson: action.defaultParamsJson,
      },
      create: {
        gameId: subwayRunnerGame.id,
        actionKey: action.actionKey,
        displayName: action.displayName,
        description: action.description ?? null,
        category: action.category,
        defaultParamsJson: action.defaultParamsJson,
      },
    });
    subwayActionMap.set(saved.actionKey, saved.id);
  }
  console.log(
    `Acciones de Subway Runner TikTok sincronizadas: ${subwayActionMap.size} acciones (6 Sabotajes, 6 Ayudas).`,
  );

  await prisma.streamerGameConfig.upsert({
    where: {
      userId_gameId: {
        userId: streamerUser.id,
        gameId: subwayRunnerGame.id,
      },
    },
    update: {},
    create: {
      userId: streamerUser.id,
      gameId: subwayRunnerGame.id,
      sabotageColumnTitle: 'SABOTAJES',
      helpColumnTitle: 'AYUDAS',
    },
  });

  const SUBWAY_EXAMPLE_MAPPINGS: ReadonlyArray<SeedMappingDefinition> = [
    // 6 Sabotajes
    {
      actionKey: 'SPAWN_TRAIN_BLUE',
      eventType: 'GIFT',
      tiktokGiftId: 5655,
      tiktokGiftName: 'Rosa',
      giftCoinValue: 1,
      giftImageUrl: findGift(5655)?.imageUrl,
      cooldownMs: 1200,
      priority: 25,
      streakMode: 'ON_REPEAT_END',
    },
    {
      actionKey: 'SPAWN_DEIDARA_BOMB',
      eventType: 'GIFT',
      tiktokGiftId: 5879,
      tiktokGiftName: 'Dona',
      giftCoinValue: 30,
      giftImageUrl: findGift(5879)?.imageUrl,
      cooldownMs: 1600,
      priority: 40,
      streakMode: 'ON_REPEAT_END',
    },
    {
      actionKey: 'SPAWN_RHINO_CHARGE',
      eventType: 'GIFT',
      tiktokGiftId: 5659,
      tiktokGiftName: 'Gorra',
      giftCoinValue: 99,
      giftImageUrl: findGift(5659)?.imageUrl,
      cooldownMs: 2200,
      priority: 55,
      streakMode: 'ON_REPEAT_END',
    },
    {
      actionKey: 'TORNADO_WIND',
      eventType: 'GIFT',
      tiktokGiftId: 5762,
      tiktokGiftName: 'Confeti',
      giftCoinValue: 100,
      giftImageUrl: findGift(5762)?.imageUrl,
      cooldownMs: 3000,
      priority: 65,
      streakMode: 'ON_REPEAT_END',
    },
    {
      actionKey: 'SUMMON_HULK_SMASH',
      eventType: 'GIFT',
      tiktokGiftId: 6070,
      tiktokGiftName: 'Pistola de Dinero',
      giftCoinValue: 500,
      giftImageUrl: findGift(6070)?.imageUrl,
      cooldownMs: 3500,
      priority: 85,
      streakMode: 'ON_REPEAT_END',
    },
    {
      actionKey: 'SPAWN_METEOR_MADARA',
      eventType: 'GIFT',
      tiktokGiftId: 5650,
      tiktokGiftName: 'Galaxia',
      giftCoinValue: 1000,
      giftImageUrl: findGift(5650)?.imageUrl,
      cooldownMs: 4000,
      priority: 95,
      streakMode: 'ON_REPEAT_END',
    },
    // 6 Ayudas
    {
      actionKey: 'SPEED_BOOST',
      eventType: 'GIFT',
      tiktokGiftId: 5827,
      tiktokGiftName: 'Helado',
      giftCoinValue: 1,
      giftImageUrl: findGift(5827)?.imageUrl,
      cooldownMs: 1200,
      priority: 25,
      streakMode: 'ON_REPEAT_END',
    },
    {
      actionKey: 'COIN_MAGNET',
      eventType: 'GIFT',
      tiktokGiftId: 6064,
      tiktokGiftName: 'GG',
      giftCoinValue: 1,
      giftImageUrl: findGift(6064)?.imageUrl,
      cooldownMs: 1500,
      priority: 30,
      streakMode: 'ON_REPEAT_END',
    },
    {
      actionKey: 'INFINITY_SHIELD',
      eventType: 'GIFT',
      tiktokGiftId: 5269,
      tiktokGiftName: 'TikTok',
      giftCoinValue: 1,
      giftImageUrl: findGift(5269)?.imageUrl,
      cooldownMs: 1800,
      priority: 45,
      streakMode: 'ON_REPEAT_END',
    },
    {
      actionKey: 'JETPACK_ROCKET',
      eventType: 'GIFT',
      tiktokGiftId: 5658,
      tiktokGiftName: 'Perfume',
      giftCoinValue: 20,
      giftImageUrl: findGift(5658)?.imageUrl,
      cooldownMs: 2500,
      priority: 60,
      streakMode: 'ON_REPEAT_END',
    },
    {
      actionKey: 'FLYING_NIMBUS',
      eventType: 'GIFT',
      tiktokGiftId: 5897,
      tiktokGiftName: 'Sandía',
      giftCoinValue: 1000,
      giftImageUrl: findGift(5897)?.imageUrl,
      cooldownMs: 3000,
      priority: 80,
      streakMode: 'ON_REPEAT_END',
    },
    {
      actionKey: 'KURAMA_SAVE_HEAL',
      eventType: 'GIFT',
      tiktokGiftId: 7934,
      tiktokGiftName: 'Corazón Me',
      giftCoinValue: 1,
      giftImageUrl: findGift(7934)?.imageUrl,
      cooldownMs: 2500,
      priority: 90,
      streakMode: 'ON_REPEAT_END',
    },
  ];

  const existingSubwayMappings = await prisma.eventMapping.count({
    where: {
      userId: streamerUser.id,
      gameId: subwayRunnerGame.id,
    },
  });

  if (existingSubwayMappings === 0) {
    for (const mapping of SUBWAY_EXAMPLE_MAPPINGS) {
      const gameActionId = subwayActionMap.get(mapping.actionKey);
      if (!gameActionId) continue;
      await prisma.eventMapping.create({
        data: {
          userId: streamerUser.id,
          gameId: subwayRunnerGame.id,
          gameActionId,
          eventType: mapping.eventType,
          tiktokGiftId: mapping.tiktokGiftId ?? null,
          tiktokGiftName: mapping.tiktokGiftName ?? null,
          giftCoinValue: mapping.giftCoinValue ?? null,
          giftImageUrl: mapping.giftImageUrl ?? null,
          robloxAssetId: null,
          threshold: mapping.threshold ?? null,
          chatKeyword: mapping.chatKeyword ?? null,
          paramsOverrideJson: mapping.paramsOverrideJson ?? null,
          cooldownMs: mapping.cooldownMs,
          priority: mapping.priority,
          isEnabled: true,
          streakMode: mapping.streakMode,
        },
      });
    }
    console.log(
      `Mapeos de ejemplo de Subway Runner TikTok creados para ${streamerUser.email}: ${SUBWAY_EXAMPLE_MAPPINGS.length} reglas.`,
    );
  }

  // 7.7 Registrar juego web "Plinko Caos VS" (idempotente con upsert) + 10 acciones interactivas
  const plinkoChaosSlug = 'plinko-chaos';
  const defaultPlinkoChaosPlayUrl =
    process.env['PLINKO_CHAOS_PLAY_URL']?.trim() || '/play/plinko-chaos/';
  const existingPlinkoChaos = await prisma.game.findUnique({
    where: { slug: plinkoChaosSlug },
    select: { playUrl: true },
  });

  const plinkoChaosGame = await prisma.game.upsert({
    where: { slug: plinkoChaosSlug },
    update: {
      name: 'Plinko Caos VS',
      platform: 'WEB',
      robloxUniverseId: null,
      robloxPlaceId: null,
      robloxUrl: null,
      ...(existingPlinkoChaos?.playUrl ? {} : { playUrl: defaultPlinkoChaosPlayUrl }),
    },
    create: {
      name: 'Plinko Caos VS',
      slug: plinkoChaosSlug,
      description:
        'Tablero vertical Plinko Neon Arcade a 60 FPS optimizado para 9:16 en TikTok Live: pirámide de clavijas luminosas con física fluida, bolas con avatar y @usuario del espectador, 7 a 9 ranuras dinámicas (+1/+3 Wins, x2 Multiplicador, Reiniciar Racha, Bomba Caos, Jackpot +10), Top 3 de sesión y 10 acciones interactivas.',
      thumbnailUrl: null,
      imageUrl: null,
      isBeta: false,
      platform: 'WEB',
      robloxUniverseId: null,
      robloxPlaceId: null,
      robloxUrl: null,
      playUrl: defaultPlinkoChaosPlayUrl,
      apiKey: generateGameApiKey(),
      isActive: true,
      deliveryMode: 'POLLING',
    },
  });
  console.log(
    `Juego web asegurado: ${plinkoChaosGame.name} (${plinkoChaosGame.slug} -> ${plinkoChaosGame.playUrl})`,
  );

  const plinkoActionMap = new Map<string, string>();
  for (const action of PLINKO_CHAOS_ACTIONS) {
    const saved = await prisma.gameAction.upsert({
      where: {
        gameId_actionKey: {
          gameId: plinkoChaosGame.id,
          actionKey: action.actionKey,
        },
      },
      update: {
        displayName: action.displayName,
        description: action.description ?? null,
        category: action.category,
        defaultParamsJson: action.defaultParamsJson,
      },
      create: {
        gameId: plinkoChaosGame.id,
        actionKey: action.actionKey,
        displayName: action.displayName,
        description: action.description ?? null,
        category: action.category,
        defaultParamsJson: action.defaultParamsJson,
      },
    });
    plinkoActionMap.set(saved.actionKey, saved.id);
  }
  console.log(
    `Acciones de Plinko Caos VS sincronizadas: ${plinkoActionMap.size} acciones (6 Ayudas, 4 Sabotajes).`,
  );

  await prisma.streamerGameConfig.upsert({
    where: {
      userId_gameId: {
        userId: streamerUser.id,
        gameId: plinkoChaosGame.id,
      },
    },
    update: {},
    create: {
      userId: streamerUser.id,
      gameId: plinkoChaosGame.id,
      sabotageColumnTitle: 'SABOTAJES',
      helpColumnTitle: 'AYUDAS',
    },
  });

  const PLINKO_EXAMPLE_MAPPINGS: ReadonlyArray<SeedMappingDefinition> = [
    // 6 Ayudas
    {
      actionKey: 'DROP_1_BALL',
      eventType: 'GIFT',
      tiktokGiftId: 5655,
      tiktokGiftName: 'Rosa',
      giftCoinValue: 1,
      giftImageUrl: findGift(5655)?.imageUrl,
      cooldownMs: 300,
      priority: 15,
      streakMode: 'PER_UNIT',
    },
    {
      actionKey: 'DROP_5_BALLS',
      eventType: 'GIFT',
      tiktokGiftId: 5879,
      tiktokGiftName: 'Dona',
      giftCoinValue: 30,
      giftImageUrl: findGift(5879)?.imageUrl,
      cooldownMs: 800,
      priority: 35,
      streakMode: 'ON_REPEAT_END',
    },
    {
      actionKey: 'ACTIVATE_X2_BOARD',
      eventType: 'GIFT',
      tiktokGiftId: 5659,
      tiktokGiftName: 'Gorra',
      giftCoinValue: 99,
      giftImageUrl: findGift(5659)?.imageUrl,
      cooldownMs: 1500,
      priority: 60,
      streakMode: 'ON_REPEAT_END',
    },
    {
      actionKey: 'MAGNET_JACKPOT',
      eventType: 'GIFT',
      tiktokGiftId: 5762,
      tiktokGiftName: 'Confeti',
      giftCoinValue: 100,
      giftImageUrl: findGift(5762)?.imageUrl,
      cooldownMs: 1800,
      priority: 70,
      streakMode: 'ON_REPEAT_END',
    },
    {
      actionKey: 'GIANT_GOLD_BALL',
      eventType: 'GIFT',
      tiktokGiftId: 6070,
      tiktokGiftName: 'Pistola de Dinero',
      giftCoinValue: 500,
      giftImageUrl: findGift(6070)?.imageUrl,
      cooldownMs: 1500,
      priority: 85,
      streakMode: 'ON_REPEAT_END',
    },
    {
      actionKey: 'DROP_20_MEGA_RAIN',
      eventType: 'GIFT',
      tiktokGiftId: 5650,
      tiktokGiftName: 'Galaxia',
      giftCoinValue: 1000,
      giftImageUrl: findGift(5650)?.imageUrl,
      cooldownMs: 2500,
      priority: 95,
      streakMode: 'ON_REPEAT_END',
    },
    // 4 Sabotajes
    {
      actionKey: 'SHUFFLE_SLOTS',
      eventType: 'GIFT',
      tiktokGiftId: 6064,
      tiktokGiftName: 'GG',
      giftCoinValue: 1,
      giftImageUrl: findGift(6064)?.imageUrl,
      cooldownMs: 1200,
      priority: 25,
      streakMode: 'ON_REPEAT_END',
    },
    {
      actionKey: 'REVERSE_GRAVITY_PULSE',
      eventType: 'GIFT',
      tiktokGiftId: 5827,
      tiktokGiftName: 'Helado',
      giftCoinValue: 1,
      giftImageUrl: findGift(5827)?.imageUrl,
      cooldownMs: 1500,
      priority: 40,
      streakMode: 'ON_REPEAT_END',
    },
    {
      actionKey: 'ADD_BOMB_SLOTS',
      eventType: 'GIFT',
      tiktokGiftId: 5658,
      tiktokGiftName: 'Perfume',
      giftCoinValue: 20,
      giftImageUrl: findGift(5658)?.imageUrl,
      cooldownMs: 2000,
      priority: 65,
      streakMode: 'ON_REPEAT_END',
    },
    {
      actionKey: 'SHRINK_JACKPOT',
      eventType: 'GIFT',
      tiktokGiftId: 5897,
      tiktokGiftName: 'Sandía',
      giftCoinValue: 1000,
      giftImageUrl: findGift(5897)?.imageUrl,
      cooldownMs: 2500,
      priority: 80,
      streakMode: 'ON_REPEAT_END',
    },
  ];

  const existingPlinkoMappings = await prisma.eventMapping.count({
    where: {
      userId: streamerUser.id,
      gameId: plinkoChaosGame.id,
    },
  });

  if (existingPlinkoMappings === 0) {
    for (const mapping of PLINKO_EXAMPLE_MAPPINGS) {
      const gameActionId = plinkoActionMap.get(mapping.actionKey);
      if (!gameActionId) continue;
      await prisma.eventMapping.create({
        data: {
          userId: streamerUser.id,
          gameId: plinkoChaosGame.id,
          gameActionId,
          eventType: mapping.eventType,
          tiktokGiftId: mapping.tiktokGiftId ?? null,
          tiktokGiftName: mapping.tiktokGiftName ?? null,
          giftCoinValue: mapping.giftCoinValue ?? null,
          giftImageUrl: mapping.giftImageUrl ?? null,
          robloxAssetId: null,
          threshold: mapping.threshold ?? null,
          chatKeyword: mapping.chatKeyword ?? null,
          paramsOverrideJson: mapping.paramsOverrideJson ?? null,
          cooldownMs: mapping.cooldownMs,
          priority: mapping.priority,
          isEnabled: true,
          streakMode: mapping.streakMode,
        },
      });
    }
    console.log(
      `Mapeos de ejemplo de Plinko Caos VS creados para ${streamerUser.email}: ${PLINKO_EXAMPLE_MAPPINGS.length} reglas.`,
    );
  }

  // 7.8 Registrar juego web "Penales en Vivo VS" (idempotente con upsert) + 10 acciones interactivas
  const penaltyShootoutSlug = 'penalty-shootout-vs';
  const defaultPenaltyShootoutPlayUrl =
    process.env['PENALTY_SHOOTOUT_PLAY_URL']?.trim() || '/play/penalty-shootout-vs/';
  const existingPenaltyShootout = await prisma.game.findUnique({
    where: { slug: penaltyShootoutSlug },
    select: { playUrl: true },
  });

  const penaltyShootoutGame = await prisma.game.upsert({
    where: { slug: penaltyShootoutSlug },
    update: {
      name: 'Penales en Vivo VS',
      platform: 'WEB',
      robloxUniverseId: null,
      robloxPlaceId: null,
      robloxUrl: null,
      ...(existingPenaltyShootout?.playUrl ? {} : { playUrl: defaultPenaltyShootoutPlayUrl }),
    },
    create: {
      name: 'Penales en Vivo VS',
      slug: penaltyShootoutSlug,
      description:
        'Estadio nocturno 2.5D de tanda de penales optimizado para 9:16 en TikTok Live: portería con 5 zonas de tiro (1–5), portero animado con guantes brillantes, público y reflectores, disparos del chat y regalos con avatar y @usuario del espectador, 8 temas de camisetas/banderas y 10 acciones interactivas de Ataque y Defensa.',
      thumbnailUrl: null,
      imageUrl: null,
      isBeta: false,
      platform: 'WEB',
      robloxUniverseId: null,
      robloxPlaceId: null,
      robloxUrl: null,
      playUrl: defaultPenaltyShootoutPlayUrl,
      apiKey: generateGameApiKey(),
      isActive: true,
      deliveryMode: 'POLLING',
    },
  });
  console.log(
    `Juego web asegurado: ${penaltyShootoutGame.name} (${penaltyShootoutGame.slug} -> ${penaltyShootoutGame.playUrl})`,
  );

  const penaltyActionMap = new Map<string, string>();
  for (const action of PENALTY_SHOOTOUT_ACTIONS) {
    const saved = await prisma.gameAction.upsert({
      where: {
        gameId_actionKey: {
          gameId: penaltyShootoutGame.id,
          actionKey: action.actionKey,
        },
      },
      update: {
        displayName: action.displayName,
        description: action.description ?? null,
        category: action.category,
        defaultParamsJson: action.defaultParamsJson,
      },
      create: {
        gameId: penaltyShootoutGame.id,
        actionKey: action.actionKey,
        displayName: action.displayName,
        description: action.description ?? null,
        category: action.category,
        defaultParamsJson: action.defaultParamsJson,
      },
    });
    penaltyActionMap.set(saved.actionKey, saved.id);
  }
  console.log(
    `Acciones de Penales en Vivo VS sincronizadas: ${penaltyActionMap.size} acciones (5 Gol/Ataque, 5 Defensa/Sabotaje).`,
  );

  await prisma.streamerGameConfig.upsert({
    where: {
      userId_gameId: {
        userId: streamerUser.id,
        gameId: penaltyShootoutGame.id,
      },
    },
    update: {},
    create: {
      userId: streamerUser.id,
      gameId: penaltyShootoutGame.id,
      sabotageColumnTitle: 'DEFENSA',
      helpColumnTitle: 'ATAQUE',
    },
  });

  const PENALTY_EXAMPLE_MAPPINGS: ReadonlyArray<SeedMappingDefinition> = [
    // 5 Gol / Ataque (Ayuda)
    {
      actionKey: 'SHOT_NORMAL',
      eventType: 'GIFT',
      tiktokGiftId: 5655,
      tiktokGiftName: 'Rosa',
      giftCoinValue: 1,
      giftImageUrl: findGift(5655)?.imageUrl,
      cooldownMs: 300,
      priority: 15,
      streakMode: 'PER_UNIT',
    },
    {
      actionKey: 'TRIPLE_PENALTY_BARRAGE',
      eventType: 'GIFT',
      tiktokGiftId: 5879,
      tiktokGiftName: 'Dona',
      giftCoinValue: 30,
      giftImageUrl: findGift(5879)?.imageUrl,
      cooldownMs: 900,
      priority: 40,
      streakMode: 'ON_REPEAT_END',
    },
    {
      actionKey: 'TINY_GOALKEEPER',
      eventType: 'GIFT',
      tiktokGiftId: 5659,
      tiktokGiftName: 'Gorra',
      giftCoinValue: 99,
      giftImageUrl: findGift(5659)?.imageUrl,
      cooldownMs: 1500,
      priority: 60,
      streakMode: 'ON_REPEAT_END',
    },
    {
      actionKey: 'FREEZE_GOALKEEPER',
      eventType: 'GIFT',
      tiktokGiftId: 5762,
      tiktokGiftName: 'Confeti',
      giftCoinValue: 100,
      giftImageUrl: findGift(5762)?.imageUrl,
      cooldownMs: 1800,
      priority: 70,
      streakMode: 'ON_REPEAT_END',
    },
    {
      actionKey: 'FIRE_BALL_SHOT',
      eventType: 'GIFT',
      tiktokGiftId: 6070,
      tiktokGiftName: 'Pistola de Dinero',
      giftCoinValue: 500,
      giftImageUrl: findGift(6070)?.imageUrl,
      cooldownMs: 1200,
      priority: 90,
      streakMode: 'ON_REPEAT_END',
    },
    // 5 Defensa / Sabotaje
    {
      actionKey: 'STRONG_WIND_CURVE',
      eventType: 'GIFT',
      tiktokGiftId: 6064,
      tiktokGiftName: 'GG',
      giftCoinValue: 1,
      giftImageUrl: findGift(6064)?.imageUrl,
      cooldownMs: 1200,
      priority: 25,
      streakMode: 'ON_REPEAT_END',
    },
    {
      actionKey: 'BRICK_WALL',
      eventType: 'GIFT',
      tiktokGiftId: 5827,
      tiktokGiftName: 'Helado',
      giftCoinValue: 1,
      giftImageUrl: findGift(5827)?.imageUrl,
      cooldownMs: 1400,
      priority: 45,
      streakMode: 'ON_REPEAT_END',
    },
    {
      actionKey: 'DOUBLE_KEEPER',
      eventType: 'GIFT',
      tiktokGiftId: 5658,
      tiktokGiftName: 'Perfume',
      giftCoinValue: 20,
      giftImageUrl: findGift(5658)?.imageUrl,
      cooldownMs: 1800,
      priority: 65,
      streakMode: 'ON_REPEAT_END',
    },
    {
      actionKey: 'GIANT_GOALKEEPER',
      eventType: 'GIFT',
      tiktokGiftId: 5897,
      tiktokGiftName: 'Sandía',
      giftCoinValue: 1000,
      giftImageUrl: findGift(5897)?.imageUrl,
      cooldownMs: 2200,
      priority: 80,
      streakMode: 'ON_REPEAT_END',
    },
    {
      actionKey: 'REMOVE_GOALS_2',
      eventType: 'GIFT',
      tiktokGiftId: 5650,
      tiktokGiftName: 'Galaxia',
      giftCoinValue: 1000,
      giftImageUrl: findGift(5650)?.imageUrl,
      cooldownMs: 2200,
      priority: 95,
      streakMode: 'ON_REPEAT_END',
    },
  ];

  const existingPenaltyMappings = await prisma.eventMapping.count({
    where: {
      userId: streamerUser.id,
      gameId: penaltyShootoutGame.id,
    },
  });

  if (existingPenaltyMappings === 0) {
    for (const mapping of PENALTY_EXAMPLE_MAPPINGS) {
      const gameActionId = penaltyActionMap.get(mapping.actionKey);
      if (!gameActionId) continue;
      await prisma.eventMapping.create({
        data: {
          userId: streamerUser.id,
          gameId: penaltyShootoutGame.id,
          gameActionId,
          eventType: mapping.eventType,
          tiktokGiftId: mapping.tiktokGiftId ?? null,
          tiktokGiftName: mapping.tiktokGiftName ?? null,
          giftCoinValue: mapping.giftCoinValue ?? null,
          giftImageUrl: mapping.giftImageUrl ?? null,
          robloxAssetId: null,
          threshold: mapping.threshold ?? null,
          chatKeyword: mapping.chatKeyword ?? null,
          paramsOverrideJson: mapping.paramsOverrideJson ?? null,
          cooldownMs: mapping.cooldownMs,
          priority: mapping.priority,
          isEnabled: true,
          streakMode: mapping.streakMode,
        },
      });
    }
    console.log(
      `Mapeos de ejemplo de Penales en Vivo VS creados para ${streamerUser.email}: ${PENALTY_EXAMPLE_MAPPINGS.length} reglas.`,
    );
  }

  // 7.9 Registrar juego web "Lava Climb TikTok" (idempotente con upsert) + 10 acciones interactivas
  const lavaClimbSlug = 'lava-climb';
  const defaultLavaClimbPlayUrl =
    process.env['LAVA_CLIMB_PLAY_URL']?.trim() || '/play/lava-climb/';
  const existingLavaClimb = await prisma.game.findUnique({
    where: { slug: lavaClimbSlug },
    select: { playUrl: true },
  });

  const lavaClimbGame = await prisma.game.upsert({
    where: { slug: lavaClimbSlug },
    update: {
      name: 'Lava Climb TikTok',
      platform: 'WEB',
      robloxUniverseId: null,
      robloxPlaceId: null,
      robloxUrl: null,
      ...(existingLavaClimb?.playUrl ? {} : { playUrl: defaultLavaClimbPlayUrl }),
    },
    create: {
      name: 'Lava Climb TikTok',
      slug: lavaClimbSlug,
      description:
        'Escalada volcánica a pantalla completa fluida (100vw x 100vh) para 16:9 y 9:16: escala una torre infinita hacia la cima (0 / 1000 m) mientras la lava incandescente sube sin descanso con alertas de peligro bajo 50m, overlays translúcidos de regalos y 10 acciones interactivas de Ayuda y Sabotaje.',
      thumbnailUrl: null,
      imageUrl: null,
      isBeta: false,
      platform: 'WEB',
      robloxUniverseId: null,
      robloxPlaceId: null,
      robloxUrl: null,
      playUrl: defaultLavaClimbPlayUrl,
      apiKey: generateGameApiKey(),
      isActive: true,
      deliveryMode: 'POLLING',
    },
  });
  console.log(
    `Juego web asegurado: ${lavaClimbGame.name} (${lavaClimbGame.slug} -> ${lavaClimbGame.playUrl})`,
  );

  const lavaClimbActionMap = new Map<string, string>();
  for (const action of LAVA_CLIMB_ACTIONS) {
    const saved = await prisma.gameAction.upsert({
      where: {
        gameId_actionKey: {
          gameId: lavaClimbGame.id,
          actionKey: action.actionKey,
        },
      },
      update: {
        displayName: action.displayName,
        description: action.description ?? null,
        category: action.category,
        defaultParamsJson: action.defaultParamsJson,
      },
      create: {
        gameId: lavaClimbGame.id,
        actionKey: action.actionKey,
        displayName: action.displayName,
        description: action.description ?? null,
        category: action.category,
        defaultParamsJson: action.defaultParamsJson,
      },
    });
    lavaClimbActionMap.set(saved.actionKey, saved.id);
  }
  console.log(
    `Acciones de Lava Climb TikTok sincronizadas: ${lavaClimbActionMap.size} acciones (5 Ayudas, 5 Sabotajes).`,
  );

  await prisma.streamerGameConfig.upsert({
    where: {
      userId_gameId: {
        userId: streamerUser.id,
        gameId: lavaClimbGame.id,
      },
    },
    update: {},
    create: {
      userId: streamerUser.id,
      gameId: lavaClimbGame.id,
      sabotageColumnTitle: 'SABOTAJES',
      helpColumnTitle: 'AYUDAS',
    },
  });

  const LAVA_CLIMB_EXAMPLE_MAPPINGS: ReadonlyArray<SeedMappingDefinition> = [
    // 5 Ayudas
    {
      actionKey: 'CLIMB_BOOST_25M',
      eventType: 'GIFT',
      tiktokGiftId: 5655,
      tiktokGiftName: 'Rosa',
      giftCoinValue: 1,
      giftImageUrl: findGift(5655)?.imageUrl,
      cooldownMs: 350,
      priority: 15,
      streakMode: 'PER_UNIT',
    },
    {
      actionKey: 'HEAT_SHIELD',
      eventType: 'GIFT',
      tiktokGiftId: 5487,
      tiktokGiftName: 'Dedo Corazón',
      giftCoinValue: 5,
      giftImageUrl: findGift(5487)?.imageUrl,
      cooldownMs: 1200,
      priority: 35,
      streakMode: 'ON_REPEAT_END',
    },
    {
      actionKey: 'COOL_DOWN_LAVA',
      eventType: 'GIFT',
      tiktokGiftId: 5879,
      tiktokGiftName: 'Dona',
      giftCoinValue: 30,
      giftImageUrl: findGift(5879)?.imageUrl,
      cooldownMs: 1200,
      priority: 50,
      streakMode: 'ON_REPEAT_END',
    },
    {
      actionKey: 'JETPACK_FLIGHT_100M',
      eventType: 'GIFT',
      tiktokGiftId: 5659,
      tiktokGiftName: 'Gorra',
      giftCoinValue: 99,
      giftImageUrl: findGift(5659)?.imageUrl,
      cooldownMs: 1500,
      priority: 75,
      streakMode: 'ON_REPEAT_END',
    },
    {
      actionKey: 'MAGIC_ESCALATOR',
      eventType: 'GIFT',
      tiktokGiftId: 5762,
      tiktokGiftName: 'Confeti',
      giftCoinValue: 100,
      giftImageUrl: findGift(5762)?.imageUrl,
      cooldownMs: 1800,
      priority: 85,
      streakMode: 'ON_REPEAT_END',
    },
    // 5 Sabotajes
    {
      actionKey: 'SLIPPERY_STEPS',
      eventType: 'GIFT',
      tiktokGiftId: 6064,
      tiktokGiftName: 'GG',
      giftCoinValue: 1,
      giftImageUrl: findGift(6064)?.imageUrl,
      cooldownMs: 1200,
      priority: 25,
      streakMode: 'ON_REPEAT_END',
    },
    {
      actionKey: 'FREEZE_CLIMBER',
      eventType: 'GIFT',
      tiktokGiftId: 5827,
      tiktokGiftName: 'Helado',
      giftCoinValue: 1,
      giftImageUrl: findGift(5827)?.imageUrl,
      cooldownMs: 1600,
      priority: 45,
      streakMode: 'ON_REPEAT_END',
    },
    {
      actionKey: 'DROP_ANVIL',
      eventType: 'GIFT',
      tiktokGiftId: 5658,
      tiktokGiftName: 'Perfume',
      giftCoinValue: 20,
      giftImageUrl: findGift(5658)?.imageUrl,
      cooldownMs: 1400,
      priority: 60,
      streakMode: 'ON_REPEAT_END',
    },
    {
      actionKey: 'RISE_LAVA_60M',
      eventType: 'GIFT',
      tiktokGiftId: 5652,
      tiktokGiftName: 'Sombrero Vaquero',
      giftCoinValue: 100,
      giftImageUrl: findGift(5652)?.imageUrl,
      cooldownMs: 1500,
      priority: 75,
      streakMode: 'ON_REPEAT_END',
    },
    {
      actionKey: 'METEOR_BARRAGE',
      eventType: 'GIFT',
      tiktokGiftId: 6070,
      tiktokGiftName: 'Pistola de Dinero',
      giftCoinValue: 500,
      giftImageUrl: findGift(6070)?.imageUrl,
      cooldownMs: 2000,
      priority: 95,
      streakMode: 'ON_REPEAT_END',
    },
  ];

  const existingLavaClimbMappings = await prisma.eventMapping.count({
    where: {
      userId: streamerUser.id,
      gameId: lavaClimbGame.id,
    },
  });

  if (existingLavaClimbMappings === 0) {
    for (const mapping of LAVA_CLIMB_EXAMPLE_MAPPINGS) {
      const gameActionId = lavaClimbActionMap.get(mapping.actionKey);
      if (!gameActionId) continue;
      await prisma.eventMapping.create({
        data: {
          userId: streamerUser.id,
          gameId: lavaClimbGame.id,
          gameActionId,
          eventType: mapping.eventType,
          tiktokGiftId: mapping.tiktokGiftId ?? null,
          tiktokGiftName: mapping.tiktokGiftName ?? null,
          giftCoinValue: mapping.giftCoinValue ?? null,
          giftImageUrl: mapping.giftImageUrl ?? null,
          robloxAssetId: null,
          threshold: mapping.threshold ?? null,
          chatKeyword: mapping.chatKeyword ?? null,
          paramsOverrideJson: mapping.paramsOverrideJson ?? null,
          cooldownMs: mapping.cooldownMs,
          priority: mapping.priority,
          isEnabled: true,
          streakMode: mapping.streakMode,
        },
      });
    }
    console.log(
      `Mapeos de ejemplo de Lava Climb TikTok creados para ${streamerUser.email}: ${LAVA_CLIMB_EXAMPLE_MAPPINGS.length} reglas.`,
    );
  }

  // 7.10 Registrar juego web "Rey de la Colina VS" (idempotente con upsert) + 10 acciones interactivas
  const kingHillSlug = 'king-of-the-hill';
  const defaultKingHillPlayUrl =
    process.env['KING_OF_THE_HILL_PLAY_URL']?.trim() || '/play/king-of-the-hill/';
  const existingKingHill = await prisma.game.findUnique({
    where: { slug: kingHillSlug },
    select: { playUrl: true },
  });

  const kingOfTheHillGame = await prisma.game.upsert({
    where: { slug: kingHillSlug },
    update: {
      name: 'Rey de la Colina VS',
      platform: 'WEB',
      robloxUniverseId: null,
      robloxPlaceId: null,
      robloxUrl: null,
      ...(existingKingHill?.playUrl ? {} : { playUrl: defaultKingHillPlayUrl }),
    },
    create: {
      name: 'Rey de la Colina VS',
      slug: kingHillSlug,
      description:
        'Coliseo competitivo a pantalla completa fluida (100vw x 100vh) para 16:9 y 9:16: conquista el podio central con corona real, avatar y bandera del chat, defiende el trono hasta completar la meta de segundos para ganar +1 WIN y domina el Salón de la Fama con 10 acciones interactivas.',
      thumbnailUrl: null,
      imageUrl: null,
      isBeta: false,
      platform: 'WEB',
      robloxUniverseId: null,
      robloxPlaceId: null,
      robloxUrl: null,
      playUrl: defaultKingHillPlayUrl,
      apiKey: generateGameApiKey(),
      isActive: true,
      deliveryMode: 'POLLING',
    },
  });
  console.log(
    `Juego web asegurado: ${kingOfTheHillGame.name} (${kingOfTheHillGame.slug} -> ${kingOfTheHillGame.playUrl})`,
  );

  const kingHillActionMap = new Map<string, string>();
  for (const action of KING_OF_THE_HILL_ACTIONS) {
    const saved = await prisma.gameAction.upsert({
      where: {
        gameId_actionKey: {
          gameId: kingOfTheHillGame.id,
          actionKey: action.actionKey,
        },
      },
      update: {
        displayName: action.displayName,
        description: action.description ?? null,
        category: action.category,
        defaultParamsJson: action.defaultParamsJson,
      },
      create: {
        gameId: kingOfTheHillGame.id,
        actionKey: action.actionKey,
        displayName: action.displayName,
        description: action.description ?? null,
        category: action.category,
        defaultParamsJson: action.defaultParamsJson,
      },
    });
    kingHillActionMap.set(saved.actionKey, saved.id);
  }
  console.log(
    `Acciones de Rey de la Colina VS sincronizadas: ${kingHillActionMap.size} acciones (6 Ataques/Caos, 4 Defensa del Rey).`,
  );

  await prisma.streamerGameConfig.upsert({
    where: {
      userId_gameId: {
        userId: streamerUser.id,
        gameId: kingOfTheHillGame.id,
      },
    },
    update: {},
    create: {
      userId: streamerUser.id,
      gameId: kingOfTheHillGame.id,
      sabotageColumnTitle: 'ATAQUES Y CAOS',
      helpColumnTitle: 'DEFENSA DEL REY',
    },
  });

  const KING_HILL_EXAMPLE_MAPPINGS: ReadonlyArray<SeedMappingDefinition> = [
    // 6 Ataques / Caos / Sabotaje al Rey
    {
      actionKey: 'CHALLENGE_PUSH',
      eventType: 'GIFT',
      tiktokGiftId: 5655,
      tiktokGiftName: 'Rosa',
      giftCoinValue: 1,
      giftImageUrl: findGift(5655)?.imageUrl,
      cooldownMs: 350,
      priority: 15,
      streakMode: 'PER_UNIT',
    },
    {
      actionKey: 'FREEZE_CLOCK',
      eventType: 'GIFT',
      tiktokGiftId: 5827,
      tiktokGiftName: 'Helado',
      giftCoinValue: 1,
      giftImageUrl: findGift(5827)?.imageUrl,
      cooldownMs: 1200,
      priority: 30,
      streakMode: 'ON_REPEAT_END',
    },
    {
      actionKey: 'BOMBARDMENT_CROWD',
      eventType: 'GIFT',
      tiktokGiftId: 5658,
      tiktokGiftName: 'Perfume',
      giftCoinValue: 20,
      giftImageUrl: findGift(5658)?.imageUrl,
      cooldownMs: 1500,
      priority: 50,
      streakMode: 'ON_REPEAT_END',
    },
    {
      actionKey: 'STEAL_15_SECONDS',
      eventType: 'GIFT',
      tiktokGiftId: 5879,
      tiktokGiftName: 'Dona',
      giftCoinValue: 30,
      giftImageUrl: findGift(5879)?.imageUrl,
      cooldownMs: 1200,
      priority: 65,
      streakMode: 'ON_REPEAT_END',
    },
    {
      actionKey: 'SUPER_KNOCKOUT',
      eventType: 'GIFT',
      tiktokGiftId: 5659,
      tiktokGiftName: 'Gorra',
      giftCoinValue: 99,
      giftImageUrl: findGift(5659)?.imageUrl,
      cooldownMs: 1400,
      priority: 80,
      streakMode: 'ON_REPEAT_END',
    },
    {
      actionKey: 'EARTHQUAKE_RESET',
      eventType: 'GIFT',
      tiktokGiftId: 6070,
      tiktokGiftName: 'Pistola de Dinero',
      giftCoinValue: 500,
      giftImageUrl: findGift(6070)?.imageUrl,
      cooldownMs: 2000,
      priority: 95,
      streakMode: 'ON_REPEAT_END',
    },
    // 4 Defensa del Rey
    {
      actionKey: 'KING_SHIELD',
      eventType: 'GIFT',
      tiktokGiftId: 6064,
      tiktokGiftName: 'GG',
      giftCoinValue: 1,
      giftImageUrl: findGift(6064)?.imageUrl,
      cooldownMs: 1000,
      priority: 25,
      streakMode: 'ON_REPEAT_END',
    },
    {
      actionKey: 'HEAL_PODIUM',
      eventType: 'GIFT',
      tiktokGiftId: 5487,
      tiktokGiftName: 'Dedo Corazón',
      giftCoinValue: 5,
      giftImageUrl: findGift(5487)?.imageUrl,
      cooldownMs: 1200,
      priority: 40,
      streakMode: 'ON_REPEAT_END',
    },
    {
      actionKey: 'DOUBLE_TIME_X2',
      eventType: 'GIFT',
      tiktokGiftId: 5762,
      tiktokGiftName: 'Confeti',
      giftCoinValue: 100,
      giftImageUrl: findGift(5762)?.imageUrl,
      cooldownMs: 1500,
      priority: 70,
      streakMode: 'ON_REPEAT_END',
    },
    {
      actionKey: 'GIANT_KING_MODE',
      eventType: 'GIFT',
      tiktokGiftId: 5650,
      tiktokGiftName: 'Galaxia',
      giftCoinValue: 1000,
      giftImageUrl: findGift(5650)?.imageUrl,
      cooldownMs: 2000,
      priority: 95,
      streakMode: 'ON_REPEAT_END',
    },
  ];

  const existingKingHillMappings = await prisma.eventMapping.count({
    where: {
      userId: streamerUser.id,
      gameId: kingOfTheHillGame.id,
    },
  });

  if (existingKingHillMappings === 0) {
    for (const mapping of KING_HILL_EXAMPLE_MAPPINGS) {
      const gameActionId = kingHillActionMap.get(mapping.actionKey);
      if (!gameActionId) continue;
      await prisma.eventMapping.create({
        data: {
          userId: streamerUser.id,
          gameId: kingOfTheHillGame.id,
          gameActionId,
          eventType: mapping.eventType,
          tiktokGiftId: mapping.tiktokGiftId ?? null,
          tiktokGiftName: mapping.tiktokGiftName ?? null,
          giftCoinValue: mapping.giftCoinValue ?? null,
          giftImageUrl: mapping.giftImageUrl ?? null,
          robloxAssetId: null,
          threshold: mapping.threshold ?? null,
          chatKeyword: mapping.chatKeyword ?? null,
          paramsOverrideJson: mapping.paramsOverrideJson ?? null,
          cooldownMs: mapping.cooldownMs,
          priority: mapping.priority,
          isEnabled: true,
          streakMode: mapping.streakMode,
        },
      });
    }
    console.log(
      `Mapeos de ejemplo de Rey de la Colina VS creados para ${streamerUser.email}: ${KING_HILL_EXAMPLE_MAPPINGS.length} reglas.`,
    );
  }

  // 8. Asegurar claves 'games' y 'subscriptions' habilitadas por defecto en todos los STREAMER existentes
  const existingStreamers = await prisma.user.findMany({
    where: { role: 'STREAMER' },
    select: { id: true, allowedMenus: true },
  });
  for (const s of existingStreamers) {
    let parsed: MenuKey[] = [...DEFAULT_ALLOWED_MENUS];
    try {
      parsed = sanitizeAllowedMenus(JSON.parse(s.allowedMenus));
    } catch {
      parsed = [...DEFAULT_ALLOWED_MENUS];
    }
    const menuSet = new Set<MenuKey>(parsed);
    let changed = false;
    if (!menuSet.has('games')) {
      menuSet.add('games');
      changed = true;
    }
    if (!menuSet.has('subscriptions')) {
      menuSet.add('subscriptions');
      changed = true;
    }
    if (changed) {
      await prisma.user.update({
        where: { id: s.id },
        data: { allowedMenus: JSON.stringify(Array.from(menuSet)) },
      });
    }
  }

  // 9. Sembrar Planes de Suscripción de ejemplo (idempotente con upsert)
  const basicPlan = await prisma.subscriptionPlan.upsert({
    where: { name: 'Plan Básico' },
    update: {
      planGames: {
        connect: [
          { id: game.id },
          { id: robotCleanerGame.id },
          { id: robotCleaner3DGame.id },
          { id: towerBattleGame.id },
          { id: versusArenaGame.id },
          { id: territoryClashGame.id },
          { id: subwayRunnerGame.id },
          { id: plinkoChaosGame.id },
          { id: penaltyShootoutGame.id },
          { id: lavaClimbGame.id },
          { id: kingOfTheHillGame.id },
        ],
      },
    },
    create: {
      name: 'Plan Básico',
      description:
        'Acceso mensual al catálogo esencial de juegos interactivos de TikSync para iniciar tus streams.',
      price: 9.99,
      discountPercent: 0,
      durationDays: 30,
      freeDays: 0,
      freeDaysCondition: 'NONE',
      isActive: true,
      planGames: {
        connect: [
          { id: game.id },
          { id: robotCleanerGame.id },
          { id: robotCleaner3DGame.id },
          { id: towerBattleGame.id },
          { id: versusArenaGame.id },
          { id: territoryClashGame.id },
          { id: subwayRunnerGame.id },
          { id: plinkoChaosGame.id },
          { id: penaltyShootoutGame.id },
          { id: lavaClimbGame.id },
          { id: kingOfTheHillGame.id },
        ],
      },
    },
  });

  const proPlan = await prisma.subscriptionPlan.upsert({
    where: { name: 'Plan Pro Caos' },
    update: {
      planGames: {
        connect: [
          { id: game.id },
          { id: robotCleanerGame.id },
          { id: robotCleaner3DGame.id },
          { id: towerBattleGame.id },
          { id: versusArenaGame.id },
          { id: territoryClashGame.id },
          { id: subwayRunnerGame.id },
          { id: plinkoChaosGame.id },
          { id: penaltyShootoutGame.id },
          { id: lavaClimbGame.id },
          { id: kingOfTheHillGame.id },
        ],
      },
    },
    create: {
      name: 'Plan Pro Caos',
      description:
        'El favorito de los streamers: incluye 20% de descuento promocional, +5 días gratis en tu primera compra y acceso a todos los juegos del catálogo.',
      price: 19.99,
      discountPercent: 20,
      durationDays: 30,
      freeDays: 5,
      freeDaysCondition: 'FIRST_PURCHASE',
      isActive: true,
      planGames: {
        connect: [
          { id: game.id },
          { id: robotCleanerGame.id },
          { id: robotCleaner3DGame.id },
          { id: towerBattleGame.id },
          { id: versusArenaGame.id },
          { id: territoryClashGame.id },
          { id: subwayRunnerGame.id },
          { id: plinkoChaosGame.id },
          { id: penaltyShootoutGame.id },
          { id: lavaClimbGame.id },
          { id: kingOfTheHillGame.id },
        ],
      },
    },
  });
  console.log(`Planes de suscripción asegurados: "${basicPlan.name}" y "${proPlan.name}".`);

  // 10. Sembrar 3 Formas de Pago por defecto (Binance Pay, PayPal, Pago Móvil en modo MANUAL)
  const binanceMethod = await prisma.paymentMethod.upsert({
    where: { name: 'Binance Pay' },
    update: {},
    create: {
      name: 'Binance Pay',
      providerType: 'MANUAL',
      iconType: 'binance',
      details:
        'Binance Pay ID: 123456789\nCorreo Binance: pagos@tiksync.app\nMoneda: USDT (red sin comisión vía Binance Pay)\nIndica tu @alias de TikSync en la nota y pega el Order ID aquí.',
      isActive: true,
    },
  });

  const paypalMethod = await prisma.paymentMethod.upsert({
    where: { name: 'PayPal' },
    update: {},
    create: {
      name: 'PayPal',
      providerType: 'MANUAL',
      iconType: 'paypal',
      details:
        'Cuenta PayPal: pagos@tiksync.app\nEnvía el monto exacto en USD e incluye tu @alias de TikSync en el mensaje.\nIngresa el ID de transacción de PayPal como referencia.',
      isActive: true,
    },
  });

  const pagoMovilMethod = await prisma.paymentMethod.upsert({
    where: { name: 'Pago Móvil' },
    update: {},
    create: {
      name: 'Pago Móvil',
      providerType: 'MANUAL',
      iconType: 'bank',
      details:
        'Banco: Banesco (0134)\nTeléfono: 0412-0000000\nCédula / RIF: V-20000000\nCalcula el monto en Bs a tasa BCV del día e ingresa los últimos 6-8 dígitos de la referencia.',
      isActive: true,
    },
  });
  console.log(
    `Formas de pago aseguradas: ${binanceMethod.name}, ${paypalMethod.name}, ${pagoMovilMethod.name}.`,
  );

  // 11. Asegurar suscripción ACTIVE para el usuario Streamer de prueba (idempotente, sin duplicar)
  const existingStreamerActiveSub = await prisma.userSubscription.findFirst({
    where: {
      userId: streamerUser.id,
      status: 'ACTIVE',
      OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
    },
  });

  if (!existingStreamerActiveSub) {
    const startsAt = new Date();
    const bonusDaysGranted = proPlan.freeDays;
    const totalDays = proPlan.durationDays + bonusDaysGranted;
    const expiresAt = new Date(startsAt.getTime() + totalDays * 24 * 60 * 60 * 1000);
    const amountPaid = calculateDiscountedPrice(proPlan.price, proPlan.discountPercent);

    await prisma.userSubscription.create({
      data: {
        userId: streamerUser.id,
        planId: proPlan.id,
        paymentMethodId: binanceMethod.id,
        status: 'ACTIVE',
        paymentReference: 'SEED-DEMO-ACTIVO',
        amountPaid,
        bonusDaysGranted,
        startsAt,
        expiresAt,
      },
    });

    await prisma.user.update({
      where: { id: streamerUser.id },
      data: { subscriptionStatus: 'PRO' },
    });

    console.log(
      `Suscripción activa "${proPlan.name}" (+${bonusDaysGranted} días gratis) asignada al streamer de prueba.`,
    );
  } else {
    console.log('El streamer de prueba ya posee una suscripción activa; se omite duplicación.');
  }

  // 12. Sembrar secciones por defecto de la Landing Page dinámica (idempotente con upsert)
  for (const section of DEFAULT_LANDING_SECTIONS) {
    await prisma.landingSection.upsert({
      where: { key: section.key },
      update: {},
      create: {
        key: section.key,
        type: section.type,
        order: section.order,
        isVisible: section.isVisible,
        config: section.config as Prisma.InputJsonValue,
      },
    });
  }
  console.log(
    `Secciones iniciales de la Landing Page aseguradas (${DEFAULT_LANDING_SECTIONS.length}).`,
  );

  console.log('\n==============================================================');
  console.log('  CREDENCIALES INICIALES DE TIKSYNC (FASE A)');
  console.log('==============================================================');
  console.log(`  [ADMIN]    Email: ${adminUser.email}`);
  console.log(`             Pass : ${DEFAULT_ADMIN_PASSWORD}`);
  console.log('--------------------------------------------------------------');
  console.log(`  [STREAMER] Email: ${streamerUser.email}`);
  console.log(`             Pass : ${DEFAULT_STREAMER_PASSWORD}`);
  console.log(`             TikTok: @${streamerUser.tiktokUsername ?? '-'}`);
  console.log(`             Roblox: ${streamerUser.robloxUsername ?? '-'}`);
  console.log('--------------------------------------------------------------');
  console.log(`  [JUEGO]    ${game.name} (${game.slug})`);
  console.log(`             API Key: ${game.apiKey}`);
  console.log('==============================================================\n');
  console.log('Seed completado correctamente.');
}

main()
  .catch((error: unknown) => {
    console.error('Error al ejecutar el seed de Prisma:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
