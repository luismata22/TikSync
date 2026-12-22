import type { LandingSectionConfig, LandingSectionType } from '@tiksync/shared';

export interface DefaultLandingSectionSeed {
  key: string;
  type: LandingSectionType;
  order: number;
  isVisible: boolean;
  config: LandingSectionConfig;
}

/**
 * Secciones iniciales por defecto de la Landing Page pública de TikSync (ES + EN),
 * orientadas a juegos interactivos para TikTok Live (Juegos Web instantáneos y Roblox).
 */
export const DEFAULT_LANDING_SECTIONS: readonly DefaultLandingSectionSeed[] = [
  {
    key: 'hero',
    type: 'HERO',
    order: 0,
    isVisible: true,
    config: {
      es: {
        badge: 'Plataforma Interactiva TikTok Live · Web + Roblox',
        title: 'Juegos Interactivos para TikTok Live en Tiempo Real',
        highlight: 'Web y Roblox en un solo lugar',
        subtitle:
          'Convierte los regalos, likes y comentarios de tu audiencia en sabotajes, ayudas y batallas en vivo. Juega al instante desde el navegador sin instalar nada o conecta tus experiencias de Roblox.',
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
          'Turn viewer gifts, likes, and chat commands into live sabotages, boosts, and battles. Launch instant browser games with zero downloads or connect your Roblox experiences.',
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
    key: 'compatibility',
    type: 'COMPATIBILITY',
    order: 1,
    isVisible: true,
    config: {
      es: {
        title: 'Compatible con todo tu setup de transmisión',
        subtitle: 'Integración directa sin plugins pesados ni configuraciones complicadas.',
        platforms: [
          { id: 'tiktok', icon: 'radio', name: 'TikTok LIVE', subtitle: 'Regalos, likes y chat' },
          { id: 'obs', icon: 'monitor', name: 'OBS Studio', subtitle: 'Listo para escenas 9:16 y 16:9' },
          { id: 'live-studio', icon: 'video', name: 'TikTok LIVE Studio', subtitle: 'Captura directa sin lag' },
          { id: 'browser', icon: 'globe', name: 'Navegador Web', subtitle: 'Juegos instantáneos 60 FPS' },
          { id: 'roblox', icon: 'box', name: 'Roblox', subtitle: 'SDK oficial & Open Cloud' },
        ],
      },
      en: {
        title: 'Works seamlessly with your streaming setup',
        subtitle: 'Direct integration with zero heavy plugins or complicated setup.',
        platforms: [
          { id: 'tiktok', icon: 'radio', name: 'TikTok LIVE', subtitle: 'Gifts, likes & chat' },
          { id: 'obs', icon: 'monitor', name: 'OBS Studio', subtitle: 'Ready for 9:16 & 16:9 scenes' },
          { id: 'live-studio', icon: 'video', name: 'TikTok LIVE Studio', subtitle: 'Zero-lag direct capture' },
          { id: 'browser', icon: 'globe', name: 'Web Browser', subtitle: 'Instant 60 FPS games' },
          { id: 'roblox', icon: 'box', name: 'Roblox', subtitle: 'Official SDK & Open Cloud' },
        ],
      },
    },
  },
  {
    key: 'stats',
    type: 'STATS',
    order: 2,
    isVisible: true,
    config: {
      es: {
        badge: 'Métricas en tiempo real',
        title: 'Impulsando directos interactivos todos los días',
        subtitle: 'Datos reales de nuestra plataforma SaaS multi-streamer y multi-juego.',
        statLabels: {
          users: 'Usuarios Registrados',
          events: 'Eventos Enviados',
          games: 'Juegos Disponibles',
          gifts: 'Regalos Sincronizados',
        },
      },
      en: {
        badge: 'Live platform metrics',
        title: 'Powering interactive livestreams every day',
        subtitle: 'Real-time data from our multi-streamer, multi-game SaaS platform.',
        statLabels: {
          users: 'Registered Streamers',
          events: 'Events Dispatched',
          games: 'Available Games',
          gifts: 'Synced Gifts',
        },
      },
    },
  },
  {
    key: 'how-it-works',
    type: 'HOW_IT_WORKS',
    order: 3,
    isVisible: true,
    config: {
      es: {
        badge: 'En 4 simples pasos',
        title: '¿Cómo funciona TikSync?',
        subtitle: 'Pasa de cero a un directo lleno de interacción en cuestión de minutos.',
        steps: [
          {
            id: 'step-1',
            stepNumber: '01',
            icon: 'user-plus',
            title: 'Crea tu cuenta',
            description: 'Regístrate gratis con correo, Google o Discord y accede al panel de control.',
          },
          {
            id: 'step-2',
            stepNumber: '02',
            icon: 'link',
            title: 'Vincula tu TikTok',
            description: 'Ingresa tu @usuario de TikTok Live y selecciona tu país para cargar el catálogo de regalos.',
          },
          {
            id: 'step-3',
            stepNumber: '03',
            icon: 'sliders',
            title: 'Configura regalos y reglas',
            description: 'Asigna cada regalo, meta de likes o comando de chat a sabotajes, ayudas o puntos de equipo.',
          },
          {
            id: 'step-4',
            stepNumber: '04',
            icon: 'radio',
            title: 'Transmite en vivo',
            description: 'Abre cualquier juego web en tu navegador o inicia Roblox, captúralo en OBS y disfruta el caos.',
          },
        ],
      },
      en: {
        badge: 'In 4 simple steps',
        title: 'How does TikSync work?',
        subtitle: 'Go from zero to an interactive livestream packed with gifts in minutes.',
        steps: [
          {
            id: 'step-1',
            stepNumber: '01',
            icon: 'user-plus',
            title: 'Create your account',
            description: 'Sign up for free with email, Google, or Discord and open your streamer dashboard.',
          },
          {
            id: 'step-2',
            stepNumber: '02',
            icon: 'link',
            title: 'Link your TikTok',
            description: 'Add your TikTok Live @username and pick your region to load the exact gift catalog.',
          },
          {
            id: 'step-3',
            stepNumber: '03',
            icon: 'sliders',
            title: 'Configure gifts & rules',
            description: 'Map gifts, like thresholds, or chat keywords to sabotages, boosts, or team battles.',
          },
          {
            id: 'step-4',
            stepNumber: '04',
            icon: 'radio',
            title: 'Go live',
            description: 'Open any instant web game or Roblox experience, capture in OBS, and let viewers play.',
          },
        ],
      },
    },
  },
  {
    key: 'games-catalog',
    type: 'GAMES_CATALOG',
    order: 4,
    isVisible: true,
    config: {
      es: {
        badge: 'Catálogo Oficial',
        title: 'Juegos Interactivos Listos para tu Directo',
        subtitle:
          'Alterna entre juegos web instantáneos sin descargas y experiencias conectadas de Roblox. Cada juego incluye acciones de sabotaje, ayuda y batallas VS.',
      },
      en: {
        badge: 'Official Catalog',
        title: 'Interactive Games Ready for Your Stream',
        subtitle:
          'Switch between zero-download browser games and connected Roblox experiences. Every game includes sabotages, boosts, and VS battles.',
      },
    },
  },
  {
    key: 'carousel',
    type: 'CAROUSEL',
    order: 5,
    isVisible: true,
    config: {
      autoplayMs: 5500,
      es: {
        badge: 'Galería Destacada',
        title: 'Experiencias diseñadas para retener a tu audiencia',
        subtitle:
          'Overlays verticales 9:16 y horizontales 16:9 con avatares en vivo, efectos de partículas y tableros dinámicos.',
        slides: [
          {
            id: 'slide-1',
            imageUrl: '/og-image.png',
            alt: 'Panel de control y juegos web interactivos de TikSync para TikTok Live',
            badge: 'Juegos Web 60 FPS',
            title: 'Juega al instante desde tu navegador',
            description:
              'Robot Cleaner 2D/3D, Plinko Caos, Penales VS, Lava Climb, Subway Runner y más sin instalar programas.',
            ctaText: 'Explorar catálogo',
            ctaHref: '#juegos',
            accent: 'cyan',
          },
          {
            id: 'slide-2',
            imageUrl: '/og-image.png',
            alt: 'Batallas VS en pantalla dividida con chat y regalos de TikTok Live',
            badge: 'Batallas VS en Vivo',
            title: 'Divide al chat en equipos y dispara los regalos',
            description:
              'Tower Battle VS, Versus Arena, Territory Clash y Rey de la Colina muestran el avatar y nombre de cada espectador.',
            ctaText: 'Crear cuenta gratis',
            ctaHref: '/register',
            accent: 'fuchsia',
          },
          {
            id: 'slide-3',
            imageUrl: '/og-image.png',
            alt: 'Integración de regalos de TikTok Live con Roblox en tiempo real mediante TikSync',
            badge: 'Roblox + Open Cloud',
            title: 'Conecta regalos de TikTok Live con Roblox',
            description:
              'Invoca héroes, villanos, meteoritos y escudos en tiempo real con íconos automáticos de regalos en pantalla.',
            ctaText: 'Empezar ahora',
            ctaHref: '/register',
            accent: 'violet',
          },
        ],
      },
      en: {
        badge: 'Featured Showcase',
        title: 'Experiences engineered to keep viewers hooked',
        subtitle:
          'Vertical 9:16 and widescreen 16:9 layouts with live viewer avatars, particle effects, and real-time leaderboards.',
        slides: [
          {
            id: 'slide-1',
            imageUrl: '/og-image.png',
            alt: 'TikSync interactive web games and control dashboard for TikTok Live',
            badge: '60 FPS Web Games',
            title: 'Play instantly right in your browser',
            description:
              'Robot Cleaner 2D/3D, Plinko Chaos, Penalty Shootout VS, Lava Climb, Subway Runner and more with zero installs.',
            ctaText: 'Explore catalog',
            ctaHref: '#juegos',
            accent: 'cyan',
          },
          {
            id: 'slide-2',
            imageUrl: '/og-image.png',
            alt: 'Split-screen VS battles powered by TikTok Live chat and gifts',
            badge: 'Live VS Battles',
            title: 'Split your chat into teams and spark gift battles',
            description:
              'Tower Battle VS, Versus Arena, Territory Clash, and King of the Hill showcase every supporter’s avatar live.',
            ctaText: 'Create free account',
            ctaHref: '/register',
            accent: 'fuchsia',
          },
          {
            id: 'slide-3',
            imageUrl: '/og-image.png',
            alt: 'TikTok Live gift integration with Roblox experiences powered by TikSync',
            badge: 'Roblox + Open Cloud',
            title: 'Connect TikTok Live gifts directly to Roblox',
            description:
              'Trigger heroes, villains, meteors, and shields in real time with automatic in-game gift icons.',
            ctaText: 'Get started',
            ctaHref: '/register',
            accent: 'violet',
          },
        ],
      },
    },
  },
  {
    key: 'features',
    type: 'FEATURES',
    order: 6,
    isVisible: true,
    config: {
      es: {
        badge: 'Ventajas TikSync',
        title: 'Todo lo que necesitas para hacer crecer tu directo',
        subtitle:
          'Diseñado desde cero para streamers que buscan estabilidad, baja latencia y máxima interacción.',
        features: [
          {
            id: 'feat-1',
            icon: 'globe',
            badge: 'Sin descargas',
            title: 'Juegos Web Instantáneos',
            description:
              'Abre el juego en una pestaña del navegador y captúralo en OBS o TikTok LIVE Studio. Sin ejecutables ni instalaciones.',
          },
          {
            id: 'feat-2',
            icon: 'zap',
            badge: 'Baja latencia',
            title: 'Sincronización en Tiempo Real',
            description:
              'Cada regalo, racha, meta de likes o comentario dispara efectos al instante vía WebSockets aislados por streamer.',
          },
          {
            id: 'feat-3',
            icon: 'smartphone',
            badge: '9:16 y 16:9',
            title: 'Listo para Vertical y Horizontal',
            description:
              'Juegos adaptados a formato vertical 9:16 para TikTok Live y pantalla completa 16:9 para directos multiplataforma.',
          },
          {
            id: 'feat-4',
            icon: 'sliders',
            badge: '100% personalizable',
            title: 'Reglas de Sabotajes y Ayudas',
            description:
              'Elige qué regalo activa cada acción, ajusta enfriamientos, metas de likes, rachas y títulos personalizados por bando.',
          },
          {
            id: 'feat-5',
            icon: 'layers',
            badge: 'Multi-plataforma',
            title: 'Web + Roblox desde un solo panel',
            description:
              'Cambia de juego en segundos sin reconfigurar tu cuenta ni perder tus reglas personalizadas de regalos.',
          },
          {
            id: 'feat-6',
            icon: 'shield',
            badge: 'Control total',
            title: 'Simulador y Pausa de Emergencia',
            description:
              'Prueba todos tus regalos antes de salir en vivo y pausa o reanuda el despacho de eventos con un solo clic.',
          },
        ],
      },
      en: {
        badge: 'Why TikSync',
        title: 'Everything you need to level up your livestream',
        subtitle:
          'Built from the ground up for streamers who want stability, ultra-low latency, and nonstop engagement.',
        features: [
          {
            id: 'feat-1',
            icon: 'globe',
            badge: 'Zero downloads',
            title: 'Instant Browser Games',
            description:
              'Launch any web game in a browser tab and capture it in OBS or TikTok LIVE Studio. No installers required.',
          },
          {
            id: 'feat-2',
            icon: 'zap',
            badge: 'Low latency',
            title: 'Real-Time Synchronization',
            description:
              'Every gift, streak, like milestone, or chat command triggers actions instantly over isolated streamer WebSockets.',
          },
          {
            id: 'feat-3',
            icon: 'smartphone',
            badge: '9:16 & 16:9',
            title: 'Vertical & Widescreen Ready',
            description:
              'Crafted for vertical 9:16 TikTok Live streams and full 16:9 widescreen layouts with crisp overlays.',
          },
          {
            id: 'feat-4',
            icon: 'sliders',
            badge: 'Fully customizable',
            title: 'Custom Sabotage & Boost Rules',
            description:
              'Map any gift to any action, fine-tune cooldowns, like thresholds, streaks, and custom team labels.',
          },
          {
            id: 'feat-5',
            icon: 'layers',
            badge: 'Multi-platform',
            title: 'Web + Roblox in One Dashboard',
            description:
              'Switch games in seconds without losing your gift mappings or reconnecting your TikTok account.',
          },
          {
            id: 'feat-6',
            icon: 'shield',
            badge: 'Full control',
            title: 'Live Simulator & Instant Pause',
            description:
              'Test every gift action before going live and pause or resume incoming events with a single click.',
          },
        ],
      },
    },
  },
  {
    key: 'pricing',
    type: 'PRICING',
    order: 7,
    isVisible: true,
    config: {
      es: {
        badge: 'Planes Flexibles',
        title: 'Elige el plan ideal para tu canal',
        subtitle:
          'Desbloquea juegos interactivos, días promocionales y pruebas gratuitas según el plan activo.',
        primaryCtaText: 'Comenzar con este plan',
      },
      en: {
        badge: 'Flexible Plans',
        title: 'Choose the right plan for your channel',
        subtitle:
          'Unlock interactive games, bonus promo days, and free trials depending on your active plan.',
        primaryCtaText: 'Start with this plan',
      },
    },
  },
  {
    key: 'announcements',
    type: 'ANNOUNCEMENTS',
    order: 8,
    isVisible: true,
    config: {
      es: {
        badge: 'Novedades',
        title: 'Últimas actualizaciones de TikSync',
        subtitle:
          'Nuevos juegos interactivos, mejoras de rendimiento y funciones lanzadas recientemente.',
      },
      en: {
        badge: 'What’s New',
        title: 'Latest TikSync updates',
        subtitle: 'New interactive games, performance upgrades, and recently launched features.',
      },
    },
  },
  {
    key: 'faq',
    type: 'FAQ',
    order: 9,
    isVisible: true,
    config: {
      es: {
        badge: 'Preguntas Frecuentes',
        title: 'Resolvemos tus dudas antes de salir en vivo',
        subtitle: 'Todo lo que necesitas saber sobre juegos web, OBS, Roblox y pagos en TikSync.',
        faqs: [
          {
            id: 'faq-1',
            question: '¿Necesito instalar algo para los juegos web?',
            answer:
              'No. Todos los juegos web de TikSync corren directamente en tu navegador (Chrome, Edge, Brave u OBS Browser/Window Capture) a 60 FPS sin descargar ejecutables ni plugins externos.',
          },
          {
            id: 'faq-2',
            question: '¿Funciona con OBS y TikTok LIVE Studio?',
            answer:
              'Sí. Todos nuestros juegos están diseñados para capturarse fácilmente desde OBS Studio y TikTok LIVE Studio, con soporte nativo para formato vertical 9:16 y horizontal 16:9.',
          },
          {
            id: 'faq-3',
            question: '¿Cómo conecto los regalos de TikTok Live con Roblox?',
            answer:
              'Solo creas tu cuenta en TikSync, vinculas tu @usuario de TikTok y tu usuario de Roblox en Mi Perfil, eliges tus reglas de regalos en el configurador y entras a la experiencia oficial de Roblox. TikSync sincroniza los eventos automáticamente.',
          },
          {
            id: 'faq-4',
            question: '¿Necesito cuenta de Roblox para usar TikSync?',
            answer:
              'No es obligatorio. Si solo deseas usar nuestros Juegos Web interactivos (como Robot Cleaner, Plinko Caos, Penales VS, Subway Runner o Lava Climb), no necesitas cuenta de Roblox. Solo la necesitas si quieres jugar experiencias de Roblox.',
          },
          {
            id: 'faq-5',
            question: '¿Qué métodos de pago aceptan?',
            answer:
              'Aceptamos múltiples formas de pago configuradas en el panel, incluyendo Binance Pay (USDT), PayPal y métodos locales/manuales como Pago Móvil, además de días de prueba gratuitos cuando estén activos en un plan.',
          },
        ],
      },
      en: {
        badge: 'Frequently Asked Questions',
        title: 'Answers before you go live',
        subtitle: 'Everything you need to know about web games, OBS, Roblox, and payments on TikSync.',
        faqs: [
          {
            id: 'faq-1',
            question: 'Do I need to install anything for the web games?',
            answer:
              'No. Every TikSync web game runs directly in your browser (Chrome, Edge, Brave, or OBS capture) at 60 FPS with zero downloads or external executables.',
          },
          {
            id: 'faq-2',
            question: 'Does it work with OBS Studio and TikTok LIVE Studio?',
            answer:
              'Yes. All our games are built for clean capture in OBS Studio and TikTok LIVE Studio, supporting both vertical 9:16 and widescreen 16:9 formats.',
          },
          {
            id: 'faq-3',
            question: 'How do I connect TikTok Live gifts with Roblox?',
            answer:
              'Create your TikSync account, link your TikTok @username and Roblox username in Profile, map your gift rules in the configurator, and join the Roblox experience. Events sync automatically in real time.',
          },
          {
            id: 'faq-4',
            question: 'Do I need a Roblox account to use TikSync?',
            answer:
              'Not at all. If you only want to stream our instant browser games (like Robot Cleaner, Plinko Chaos, Penalty Shootout VS, Subway Runner, or Lava Climb), you do not need a Roblox account.',
          },
          {
            id: 'faq-5',
            question: 'Which payment methods do you accept?',
            answer:
              'We support multiple payment methods configured in the dashboard, including Binance Pay (USDT), PayPal, and regional manual payment options, plus free trial days when active on a plan.',
          },
        ],
      },
    },
  },
  {
    key: 'cta',
    type: 'CTA',
    order: 10,
    isVisible: true,
    config: {
      es: {
        badge: '¿Listo para tu próximo directo?',
        title: 'Haz que tu audiencia juegue contigo hoy mismo',
        subtitle:
          'Únete a TikSync gratis, configura tus regalos favoritos y transforma cada TikTok Live en una experiencia inolvidable.',
        primaryCtaText: 'Crear Cuenta Gratis',
        primaryCtaHref: '/register',
        secondaryCtaText: 'Ya tengo cuenta',
        secondaryCtaHref: '/login',
      },
      en: {
        badge: 'Ready for your next stream?',
        title: 'Let your audience play with you today',
        subtitle:
          'Join TikSync for free, configure your favorite gifts, and turn every TikTok Live into an unforgettable show.',
        primaryCtaText: 'Create Free Account',
        primaryCtaHref: '/register',
        secondaryCtaText: 'I already have an account',
        secondaryCtaHref: '/login',
      },
    },
  },
];

/**
 * Genera una configuración inicial limpia al crear una nueva sección desde el panel Admin.
 */
export function buildDefaultConfigForType(type: LandingSectionType): LandingSectionConfig {
  const existing = DEFAULT_LANDING_SECTIONS.find((s) => s.type === type);
  if (existing) {
    return JSON.parse(JSON.stringify(existing.config)) as LandingSectionConfig;
  }

  return {
    es: {
      badge: 'Sección Personalizada',
      title: 'Título de tu nueva sección',
      subtitle: 'Subtítulo descriptivo para destacar información clave de TikSync.',
      description:
        'Edita este contenido desde el panel de administración en español e inglés. También puedes añadir una imagen o botón de acción.',
      primaryCtaText: 'Crear Cuenta',
      primaryCtaHref: '/register',
      imageUrl: '',
      imageAlt: 'Imagen destacada de TikSync',
    },
    en: {
      badge: 'Custom Section',
      title: 'Your new section title',
      subtitle: 'Descriptive subtitle to highlight key information about TikSync.',
      description:
        'Edit this content from the admin panel in both Spanish and English. You can also add an image or call-to-action button.',
      primaryCtaText: 'Create Account',
      primaryCtaHref: '/register',
      imageUrl: '',
      imageAlt: 'TikSync featured visual',
    },
  };
}
