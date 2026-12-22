import type { LandingSectionDto, PublicGameSummaryDto } from '@tiksync/shared';

/**
 * Fallback inmediato del catálogo de juegos para evitar que la sección quede vacía
 * mientras responde `/api/public/games`.
 */
export const FALLBACK_PUBLIC_GAMES: readonly PublicGameSummaryDto[] = [
  {
    id: 'fallback-robot-cleaner',
    slug: 'robot-cleaner',
    name: 'Robot Cleaner 2D',
    description:
      'Juego web vertical 9:16 a 60 FPS donde tu audiencia ensucia el piso o despliega escuadrones de mini-robots con regalos en vivo.',
    platform: 'WEB',
    imageUrl: null,
    isBeta: false,
  },
  {
    id: 'fallback-robot-cleaner-3d',
    slug: 'robot-cleaner-3d',
    name: 'Robot Cleaner 3D',
    description:
      'Experiencia 3D en supermercado con ratones, camión de basura, torbellinos y escuadrones de mini-robots en tiempo real.',
    platform: 'WEB',
    imageUrl: null,
    isBeta: false,
  },
  {
    id: 'fallback-tower-battle',
    slug: 'tower-battle',
    name: 'Tower Battle VS',
    description:
      'Batalla 2.5D de torres entre dos bandos donde los comentarios y regalos del chat construyen bloques o lanzan meteoritos al rival.',
    platform: 'WEB',
    imageUrl: null,
    isBeta: false,
  },
  {
    id: 'fallback-versus-arena',
    slug: 'versus-arena',
    name: 'Versus Arena TikTok',
    description:
      'Duelo 1vs1 tira y afloja en vivo: el chat elige bando y empuja la esfera de energía con regalos, ráfagas y ultimates.',
    platform: 'WEB',
    imageUrl: null,
    isBeta: false,
  },
  {
    id: 'fallback-territory-clash',
    slug: 'territory-clash',
    name: 'Territory Clash VS',
    description:
      'Conquista de territorio en pantalla dividida con multiplicadores acumulables X4 y choques en la línea central.',
    platform: 'WEB',
    imageUrl: null,
    isBeta: false,
  },
  {
    id: 'fallback-subway-runner-tiktok',
    slug: 'subway-runner-tiktok',
    name: 'Subway Runner TikTok',
    description:
      'Endless Runner 3D de 3 carriles con 12 efectos anime/meme: trenes expreso, meteoritos, Nube Voladora y Escudo Infinito.',
    platform: 'WEB',
    imageUrl: null,
    isBeta: false,
  },
  {
    id: 'fallback-plinko-chaos',
    slug: 'plinko-chaos',
    name: 'Plinko Caos VS',
    description:
      'Tablero Neon Arcade 9:16 con física 60 FPS, avatares de espectadores rebotando por pines y 10 acciones interactivas.',
    platform: 'WEB',
    imageUrl: null,
    isBeta: false,
  },
  {
    id: 'fallback-penalty-shootout-vs',
    slug: 'penalty-shootout-vs',
    name: 'Penales en Vivo VS',
    description:
      'Estadio nocturno 2.5D con 5 zonas de tiro, portero animado y batalla directa entre pateadores y defensores del chat.',
    platform: 'WEB',
    imageUrl: null,
    isBeta: false,
  },
  {
    id: 'fallback-lava-climb',
    slug: 'lava-climb',
    name: 'Lava Climb TikTok',
    description:
      'Escalada volcánica contrarreloj mientras sube la lava: tus espectadores te impulsan o te sabotean en cada salto.',
    platform: 'WEB',
    imageUrl: null,
    isBeta: false,
  },
  {
    id: 'fallback-king-of-the-hill',
    slug: 'king-of-the-hill',
    name: 'Rey de la Colina VS',
    description:
      'Defiende la corona real en el podio central con banderas del chat, escudos reales y avalanchas de caos.',
    platform: 'WEB',
    imageUrl: null,
    isBeta: false,
  },
  {
    id: 'fallback-obby-caotico-tiktok',
    slug: 'obby-caotico-tiktok',
    name: 'Obby Caótico TikTok',
    description:
      'Experiencia interactiva de Roblox con 16 poderes temáticos de héroes y villanos sincronizados con tus regalos de TikTok Live.',
    platform: 'ROBLOX',
    imageUrl: null,
    isBeta: false,
  },
];

const NOW_ISO = new Date().toISOString();

/**
 * Fallback seguro de secciones por defecto mientras carga `/api/public/landing`.
 */
export const FALLBACK_LANDING_SECTIONS: readonly LandingSectionDto[] = [
  {
    id: 'fallback-hero',
    key: 'hero',
    type: 'HERO',
    order: 0,
    isVisible: true,
    createdAt: NOW_ISO,
    updatedAt: NOW_ISO,
    config: {
      es: {
        badge: 'Plataforma Interactiva TikTok Live · Web + Roblox',
        title: 'Juegos Interactivos para TikTok Live en Tiempo Real',
        highlight: 'Web y Roblox en un solo lugar',
        subtitle:
          'Convierte los regalos, likes y comentarios de tu audiencia en sabotajes, ayudas y batallas en vivo. Juega al instante desde el navegador sin instalar nada o conecta Roblox.',
        primaryCtaText: 'Crear Cuenta Gratis',
        primaryCtaHref: '/register',
        secondaryCtaText: 'Iniciar Sesión',
        secondaryCtaHref: '/login',
        quickAccessTitle: 'Acceso rápido para streamers',
        quickAccessSubtitle:
          'Conecta tu cuenta de TikTok Live en menos de 2 minutos y empieza a monetizar cada interacción.',
      },
      en: {
        badge: 'Interactive TikTok Live Platform · Web + Roblox',
        title: 'Interactive Games for TikTok Live in Real Time',
        highlight: 'Web & Roblox in one platform',
        subtitle:
          'Turn viewer gifts, likes, and chat commands into live sabotages, boosts, and battles. Launch instant browser games with zero downloads or connect Roblox.',
        primaryCtaText: 'Create Free Account',
        primaryCtaHref: '/register',
        secondaryCtaText: 'Sign In',
        secondaryCtaHref: '/login',
        quickAccessTitle: 'Quick streamer access',
        quickAccessSubtitle:
          'Link your TikTok Live account in under 2 minutes and turn every viewer gift into live action.',
      },
    },
  },
  {
    id: 'fallback-compatibility',
    key: 'compatibility',
    type: 'COMPATIBILITY',
    order: 1,
    isVisible: true,
    createdAt: NOW_ISO,
    updatedAt: NOW_ISO,
    config: {
      es: {
        title: 'Compatible con todo tu setup de transmisión',
        platforms: [
          { id: 'tiktok', icon: 'radio', name: 'TikTok LIVE', subtitle: 'Regalos, likes y chat' },
          { id: 'obs', icon: 'monitor', name: 'OBS Studio', subtitle: 'Escenas 9:16 y 16:9' },
          { id: 'live-studio', icon: 'video', name: 'TikTok LIVE Studio', subtitle: 'Captura directa' },
          { id: 'browser', icon: 'globe', name: 'Navegador Web', subtitle: '60 FPS sin descargas' },
          { id: 'roblox', icon: 'box', name: 'Roblox', subtitle: 'SDK & Open Cloud' },
        ],
      },
      en: {
        title: 'Works seamlessly with your streaming setup',
        platforms: [
          { id: 'tiktok', icon: 'radio', name: 'TikTok LIVE', subtitle: 'Gifts, likes & chat' },
          { id: 'obs', icon: 'monitor', name: 'OBS Studio', subtitle: '9:16 & 16:9 scenes' },
          { id: 'live-studio', icon: 'video', name: 'TikTok LIVE Studio', subtitle: 'Direct capture' },
          { id: 'browser', icon: 'globe', name: 'Web Browser', subtitle: '60 FPS zero installs' },
          { id: 'roblox', icon: 'box', name: 'Roblox', subtitle: 'SDK & Open Cloud' },
        ],
      },
    },
  },
  {
    id: 'fallback-games',
    key: 'games-catalog',
    type: 'GAMES_CATALOG',
    order: 2,
    isVisible: true,
    createdAt: NOW_ISO,
    updatedAt: NOW_ISO,
    config: {
      es: {
        badge: 'Catálogo Oficial',
        title: 'Juegos Interactivos Listos para tu Directo',
        subtitle:
          'Alterna entre juegos web instantáneos sin descargas y experiencias conectadas de Roblox.',
      },
      en: {
        badge: 'Official Catalog',
        title: 'Interactive Games Ready for Your Stream',
        subtitle: 'Switch between zero-download browser games and connected Roblox experiences.',
      },
    },
  },
];
