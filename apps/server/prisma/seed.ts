import crypto from 'node:crypto';
import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';
import {
  DEFAULT_ALLOWED_MENUS,
  DEFAULT_SOCIAL_LINKS,
  DEFAULT_TIKTOK_GIFTS,
  calculateDiscountedPrice,
  sanitizeAllowedMenus,
  type CreateGameActionInput,
  type EventType,
  type MenuKey,
  type StreakMode,
} from '@tiksync/shared';
import { DEFAULT_EMAIL_TEMPLATES } from '../src/services/email/defaultTemplates.js';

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
 * 12 acciones temáticas oficiales de "Obby Caótico TikTok" (Fase B):
 * - 6 Sabotajes (dificultan el recorrido del streamer objetivo)
 * - 6 Ayudas (impulsan, curan o protegen al streamer objetivo)
 */
const OBBY_GAME_ACTIONS: ReadonlyArray<CreateGameActionInput> = [
  // --- 6 SABOTAJES ---
  {
    actionKey: 'SPAWN_TNT',
    displayName: 'Sellos Explosivos (TNT)',
    description: 'Genera sellos/dinamita explosiva alrededor del jugador objetivo con cuenta regresiva y knockback.',
    category: 'Sabotaje',
    defaultParamsJson: JSON.stringify({ amount: 3, power: 65, fuseSeconds: 2.0 }),
  },
  {
    actionKey: 'METEOR_SHOWER',
    displayName: 'Meteoros de Madara',
    description: 'Desata una lluvia de meteoritos incandescentes estilo Madara con temblor de cámara.',
    category: 'Sabotaje',
    defaultParamsJson: JSON.stringify({ duration: 7, meteorCount: 7 }),
  },
  {
    actionKey: 'LOW_GRAVITY',
    displayName: 'Gravedad Alterada',
    description: 'Altera la gravedad individual del streamer (baja o alta usando mode: low | high).',
    category: 'Sabotaje',
    defaultParamsJson: JSON.stringify({ mode: 'low', gravityScale: 0.35, duration: 10 }),
  },
  {
    actionKey: 'GIANT_OR_TINY',
    displayName: 'Gigante o Miniatura',
    description: 'Cambia temporalmente la escala del personaje objetivo (gigante torpe o miniatura).',
    category: 'Sabotaje',
    defaultParamsJson: JSON.stringify({ mode: 'random', duration: 12 }),
  },
  {
    actionKey: 'SLIPPERY_FLOOR',
    displayName: 'Jutsu de Hielo',
    description: 'Vuelve resbalosas las plataformas bajo el jugador objetivo durante varios segundos.',
    category: 'Sabotaje',
    defaultParamsJson: JSON.stringify({ duration: 10 }),
  },
  {
    actionKey: 'PUSH_BACK',
    displayName: 'Kamehameha / Rasengan',
    description: 'Invoca a Goku o Naruto para empujar hacia atrás al jugador (o devolverlo 1 checkpoint si es un regalo grande).',
    category: 'Sabotaje',
    defaultParamsJson: JSON.stringify({ character: 'random', force: 95, rollbackStages: 0 }),
  },

  // --- 6 AYUDAS ---
  {
    actionKey: 'SPAWN_BRIDGE',
    displayName: 'Puente Susanoo',
    description: 'Crea un puente brillante de energía frente al jugador objetivo para cruzar obstáculos.',
    category: 'Ayuda',
    defaultParamsJson: JSON.stringify({ length: 36, duration: 14 }),
  },
  {
    actionKey: 'SUPER_SPEED',
    displayName: 'Aura Super Saiyajin',
    description: 'Activa aura dorada aumentando WalkSpeed y JumpPower temporalmente.',
    category: 'Ayuda',
    defaultParamsJson: JSON.stringify({ walkSpeed: 34, jumpPower: 76, duration: 12 }),
  },
  {
    actionKey: 'GIVE_SHIELD',
    displayName: 'Escudo de Gojo',
    description: 'Otorga una cúpula protectora estilo Gojo que bloquea los próximos sabotajes y lava.',
    category: 'Ayuda',
    defaultParamsJson: JSON.stringify({ duration: 20, charges: 2 }),
  },
  {
    actionKey: 'SKIP_STAGE',
    displayName: 'Nube Voladora (+1 Etapa)',
    description: 'Teletransporta al jugador objetivo al siguiente checkpoint sobre una Nube Voladora.',
    category: 'Ayuda',
    defaultParamsJson: JSON.stringify({ stages: 1 }),
  },
  {
    actionKey: 'HEAL_AND_CHECKPOINT',
    displayName: 'Semilla del Ermitaño',
    description: 'Restaura la vida al 100% y guarda la posición actual del streamer como checkpoint.',
    category: 'Ayuda',
    defaultParamsJson: JSON.stringify({}),
  },
  {
    actionKey: 'SPAWN_PET_HELPER',
    displayName: 'Esfera Kurama Salvavidas',
    description: 'Invoca una esfera de chakra que sigue al jugador y lo rescata automáticamente si cae al vacío (1 uso).',
    category: 'Ayuda',
    defaultParamsJson: JSON.stringify({}),
  },
];

function findGift(giftId: number) {
  return DEFAULT_TIKTOK_GIFTS.find((g) => g.giftId === giftId);
}

const EXAMPLE_MAPPINGS: ReadonlyArray<SeedMappingDefinition> = [
  {
    actionKey: 'SPAWN_TNT',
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
    actionKey: 'SUPER_SPEED',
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
    actionKey: 'HEAL_AND_CHECKPOINT',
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
    actionKey: 'SLIPPERY_FLOOR',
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
    actionKey: 'GIANT_OR_TINY',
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
    actionKey: 'GIVE_SHIELD',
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
    actionKey: 'PUSH_BACK',
    eventType: 'GIFT',
    tiktokGiftId: 6070,
    tiktokGiftName: 'Pistola de Dinero',
    giftCoinValue: 500,
    giftImageUrl: findGift(6070)?.imageUrl,
    paramsOverrideJson: JSON.stringify({ character: 'goku', force: 110, rollbackStages: 1 }),
    cooldownMs: 4000,
    priority: 75,
    streakMode: 'ON_REPEAT_END',
  },
  {
    actionKey: 'METEOR_SHOWER',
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
    actionKey: 'SKIP_STAGE',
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
    actionKey: 'SPAWN_BRIDGE',
    eventType: 'LIKE_THRESHOLD',
    threshold: 100,
    cooldownMs: 5000,
    priority: 25,
    streakMode: 'ON_REPEAT_END',
  },
  {
    actionKey: 'SPAWN_PET_HELPER',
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

  // 3. Sembrar catálogo base de regalos de respaldo (VE / LATAM) en GiftCatalog con robloxAssetId automático
  const defaultCountry = 'VE';
  for (const gift of DEFAULT_TIKTOK_GIFTS) {
    const existingGift = await prisma.giftCatalog.findUnique({
      where: {
        giftId_countryCode: {
          giftId: gift.giftId,
          countryCode: defaultCountry,
        },
      },
      select: { robloxAssetId: true },
    });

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
        ...(existingGift?.robloxAssetId ? {} : { robloxAssetId: gift.robloxAssetId }),
      },
      create: {
        giftId: gift.giftId,
        name: gift.name,
        diamondCount: gift.diamondCount,
        imageUrl: gift.imageUrl,
        robloxAssetId: gift.robloxAssetId,
        countryCode: defaultCountry,
        isCustom: false,
      },
    });
  }
  console.log(
    `Catálogo regional de regalos (${defaultCountry}) sincronizado con robloxAssetId: ${DEFAULT_TIKTOK_GIFTS.length} regalos.`,
  );

  // 4. Crear o asegurar juego "Obby Caótico TikTok" (idempotente con upsert)
  const gameSlug = 'obby-caotico-tiktok';
  const game = await prisma.game.upsert({
    where: { slug: gameSlug },
    update: {},
    create: {
      name: 'Obby Caótico TikTok',
      slug: gameSlug,
      description:
        'Carrera de obstáculos interactiva donde el chat y los regalos de TikTok Live eligen entre sabotear o ayudar al streamer en tiempo real.',
      thumbnailUrl: null,
      imageUrl: null,
      isBeta: true,
      robloxUniverseId: null,
      robloxPlaceId: null,
      apiKey: generateGameApiKey(),
      isActive: true,
      deliveryMode: 'POLLING',
    },
  });

  console.log(`Juego asegurado: ${game.name} (${game.slug})`);

  // 5. Crear o actualizar las 12 acciones temáticas (6 Sabotajes + 6 Ayudas)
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
  console.log(`Acciones temáticas sincronizadas: ${actionMap.size} acciones (6 Sabotajes, 6 Ayudas).`);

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
          robloxAssetId: mapping.tiktokGiftId
            ? (findGift(mapping.tiktokGiftId)?.robloxAssetId ?? null)
            : null,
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
        connect: [{ id: game.id }],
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
        connect: [{ id: game.id }],
      },
    },
  });

  const proPlan = await prisma.subscriptionPlan.upsert({
    where: { name: 'Plan Pro Caos' },
    update: {
      planGames: {
        connect: [{ id: game.id }],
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
        connect: [{ id: game.id }],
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
