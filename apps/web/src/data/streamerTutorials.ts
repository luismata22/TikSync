import type { Language } from '../i18n';

export type StreamerTutorialSection =
  | 'live'
  | 'games'
  | 'rules'
  | 'subscriptions'
  | 'profile'
  | 'announcements';

export interface TutorialStep {
  title: string;
  description: string;
  bullets: string[];
  highlight?: string;
}

export interface TutorialGuide {
  section: StreamerTutorialSection;
  badge: string;
  title: string;
  subtitle: string;
  steps: TutorialStep[];
  quickTips: string[];
}

export const STREAMER_TUTORIALS: Record<StreamerTutorialSection, TutorialGuide> = {
  live: {
    section: 'live',
    badge: 'Control en Vivo & TikTok Live',
    title: 'Cómo conectar tu TikTok Live con tus juegos interactivos',
    subtitle:
      'Sigue estos pasos antes de iniciar transmisión para que cada regalo del público dispare acciones en tiempo real dentro de tu juego Web o de Roblox.',
    steps: [
      {
        title: '1. Selecciona tu Juego Activo y abre la partida',
        description:
          'Elige el juego interactivo que vas a transmitir hoy desde el selector superior (Juego Web instantáneo o experiencia de Roblox).',
        bullets: [
          'Si eliges un Juego Web, haz clic en "Abrir Juego" para abrirlo sincronizado en tiempo real (no requiere cuenta de Roblox).',
          'Si eliges un juego de Roblox, asegúrate de haber vinculado tu usuario exacto de Roblox en "Mi Perfil".',
        ],
        highlight:
          'Puedes alternar entre Juegos Web y experiencias de Roblox en cualquier momento desde el selector superior.',
      },
      {
        title: '2. Inicia tu Live en TikTok y Conecta aquí',
        description:
          'Primero inicia tu transmisión en TikTok (en tu teléfono o TikTok LIVE Studio). Luego escribe tu @usuario de TikTok y pulsa "Conectar".',
        bullets: [
          'No necesitas el símbolo @; TikSync lo limpia automáticamente.',
          'El indicador cambiará a "En Vivo Conectado" y comenzará a mostrar espectadores y likes.',
        ],
      },
      {
        title: '3. Controla el Flujo (Play, Pausa y Detener)',
        description:
          'Durante tu directo puedes pausar momentáneamente los eventos sin desconectar el live (ideal para descansos o cambiar de juego).',
        bullets: [
          'En ejecución: los regalos activan acciones en el juego inmediatamente.',
          'Pausado: el feed sigue registrando regalos pero no interrumpe tu partida.',
        ],
      },
      {
        title: '4. Prueba todo antes de salir en vivo',
        description:
          'Usa el Simulador de Eventos en la parte inferior para lanzar regalos de prueba y comprobar que reaccionan al instante en tu juego.',
        bullets: [
          'Abre tu Juego Web o entra al servidor de Roblox correspondiente.',
          'Pulsa un regalo rápido o envía una simulación para validar la conexión al instante.',
        ],
      },
    ],
    quickTips: [
      'Mantén abierta esta pestaña mientras transmites para monitorear el feed en tiempo real.',
      'Si tu conexión de TikTok se corta por internet, TikSync intentará reconectar automáticamente.',
      'Antes de cada stream, prueba al menos 1 sabotaje y 1 ayuda con el simulador.',
    ],
  },
  games: {
    section: 'games',
    badge: 'Juegos Disponibles & Soporte',
    title: 'Explora juegos interactivos y envía reportes',
    subtitle:
      'Desde aquí filtras entre Juegos Web instantáneos y experiencias de Roblox, revisas qué planes los desbloquean y reportas errores o ideas.',
    steps: [
      {
        title: '1. Filtra por Plataforma y Elige un Juego Desbloqueado',
        description:
          'Usa las pestañas superiores (Todos, Juegos Web, Juegos Roblox) para encontrar rápidamente el juego que deseas usar en tu directo.',
        bullets: [
          'Los Juegos Web se abren directo en el navegador con el botón "Abrir Juego", listos para OBS y sin instalar nada.',
          'Los juegos de Roblox muestran su enlace oficial "Ver en Roblox" cuando tienes suscripción activa.',
          'La etiqueta BETA indica juegos recientes en constante mejora.',
        ],
      },
      {
        title: '2. Pasa directo a configurar tus regalos',
        description:
          'Al pulsar "Reglas" en cualquier tarjeta, TikSync selecciona ese juego automáticamente y te lleva a sus acciones.',
        bullets: [
          'Cada juego guarda sus propias reglas y títulos de bandos de forma independiente.',
          'Puedes tener configuraciones distintas listas para alternar juegos en el mismo stream.',
        ],
      },
      {
        title: '3. Reporta Errores o Sugiere Mejoras',
        description:
          'Usa el botón de "Reportar / Sugerir" en la tarjeta de cualquier juego si notas algún fallo o tienes una idea divertida.',
        bullets: [
          'El equipo administrador recibe tu ticket con el juego exacto asociado.',
          'Podrás revisar las novedades y correcciones en la sección de Novedades.',
        ],
      },
    ],
    quickTips: [
      'Los Juegos Web se conectan automáticamente con tu sesión al abrirlos desde su tarjeta.',
      'Si acabas de activar una prueba gratuita o plan, los juegos incluidos se desbloquean inmediatamente.',
    ],
  },
  rules: {
    section: 'rules',
    badge: 'Reglas, Regalos y Overlay en Juego',
    title: 'Configura tus regalos, acciones y paneles visuales',
    subtitle:
      'Define qué regalo de TikTok activa cada Ayuda o Sabotaje y personaliza los títulos de los bandos que verán tus espectadores en pantalla.',
    steps: [
      {
        title: '1. Personaliza los Títulos de Bandos / Overlay',
        description:
          'Edita los nombres de las dos columnas (por ejemplo "VILLANOS" y "HÉROES" o "SABOTAJES" y "AYUDAS") y pulsa Guardar Títulos.',
        bullets: [
          'Estos títulos se sincronizan automáticamente con los paneles/overlays de tus Juegos Web y de Roblox.',
          'Puedes cambiarlos incluso en medio del directo sin reiniciar el juego.',
        ],
      },
      {
        title: '2. Crea Reglas en 2 Clics',
        description:
          'Pulsa "+ Nueva Regla" o haz clic directamente sobre cualquier regalo del catálogo visual o cualquier acción del juego.',
        bullets: [
          'Elige el regalo oficial de TikTok con su imagen y valor en monedas.',
          'Selecciona la acción de Ayuda o Sabotaje; los parámetros técnicos ya vienen equilibrados.',
          'Activa o desactiva cualquier regla con su interruptor sin tener que borrarla.',
        ],
        highlight:
          'Tus reglas activas se reflejan automáticamente en el panel visual de regalos del juego para tu audiencia.',
      },
      {
        title: '3. Mantén tu Catálogo Regional Sincronizado',
        description:
          'Si ves regalos nuevos en tu país, pulsa "Sincronizar TikTok" para actualizar la lista oficial de regalos y monedas.',
        bullets: [
          'Usa la barra de búsqueda o filtros por rango de monedas (1-10, 11-100, etc.) para encontrar regalos rápido.',
          'Equilibra regalos económicos para acciones frecuentes y regalos grandes para eventos épicos.',
        ],
      },
    ],
    quickTips: [
      'Empieza con 4 a 6 reglas claras (ej. Rosa = pequeño sabotaje, GG = pequeña ayuda) para no abrumar a tu audiencia.',
      'Puedes desactivar temporalmente una regla muy caótica usando el interruptor verde/gris.',
    ],
  },
  subscriptions: {
    section: 'subscriptions',
    badge: 'Suscripción y Planes',
    title: 'Gestiona tu plan, pruebas gratuitas y upgrades',
    subtitle:
      'Activa una prueba gratuita si está disponible, mejora tu plan con descuento automático por prorrateo o paga con tu método preferido.',
    steps: [
      {
        title: '1. Revisa tu Plan Actual y Días Restantes',
        description:
          'En la tarjeta superior verás el estado de tu suscripción, fecha de vencimiento y qué juegos tienes desbloqueados.',
        bullets: [
          'Si un plan ofrece Prueba Gratuita ($0), puedes activarla con un clic sin ingresar pagos.',
          'Recibirás un aviso por correo antes de que venza tu prueba gratuita.',
        ],
      },
      {
        title: '2. Mejora de Plan con Prorrateo Inteligente',
        description:
          'Si ya tienes un plan pago activo y quieres subir a uno superior, TikSync descuenta automáticamente el valor de los días que no usaste.',
        bullets: [
          'Solo pagas la diferencia prorrateada y tu nueva vigencia comienza desde hoy.',
          'Los días promocionales extra se suman automáticamente si cumples la condición.',
        ],
      },
      {
        title: '3. Métodos de Pago Automáticos y Manuales',
        description:
          'Puedes pagar al instante con PayPal o Binance Pay (activación automática), o enviar tu referencia en pagos manuales (Zelle, Pago Móvil, etc.).',
        bullets: [
          'Pagos automáticos: se activan en segundos al confirmar la transacción.',
          'Pagos manuales: ingresa la referencia del comprobante y un administrador lo aprobará rápidamente.',
        ],
      },
    ],
    quickTips: [
      'Cuando cambies o renueves un plan, tus juegos se desbloquean sin perder ninguna de tus reglas configuradas.',
      'Guarda tu correo actualizado para recibir facturas y avisos de activación.',
    ],
  },
  profile: {
    section: 'profile',
    badge: 'Mi Perfil & Vinculación',
    title: 'Vincula tu cuenta de TikTok y tus plataformas de juego',
    subtitle:
      'Configura tu cuenta de TikTok Live y tu país para sincronizar regalos. El usuario de Roblox es opcional y solo se necesita si juegas experiencias de Roblox.',
    steps: [
      {
        title: '1. Configura tu @Usuario de TikTok',
        description:
          'Escribe el usuario exacto con el que transmites en TikTok Live (sin espacios ni enlaces completos).',
        bullets: [
          'Ejemplo: si tu enlace es tiktok.com/@alexplays, escribe solo alexplays.',
          'Usa el botón "Sincronizar Regalos" junto al campo para actualizar el catálogo de tu región.',
        ],
      },
      {
        title: '2. Usuario de Roblox (Opcional — Solo para juegos de Roblox)',
        description:
          'Si planeas jugar experiencias de Roblox, escribe tu nombre de usuario real (no el Display Name) y pulsa "Verificar Roblox". Si solo usarás Juegos Web, puedes dejar este campo vacío.',
        bullets: [
          'Al verificar, verás tu avatar oficial de Roblox confirmando que el nombre es exacto.',
          'En Juegos Web no necesitas cuenta de Roblox: la conexión se realiza automáticamente con tu sesión de TikSync.',
        ],
        highlight: 'Recuerda pulsar "Guardar Perfil" al final del formulario para aplicar los cambios.',
      },
      {
        title: '3. Selecciona tu País',
        description:
          'Tu país ajusta la lista de regalos regionales disponibles en TikTok Live.',
        bullets: [
          'Cambiar tu país actualizará los regalos sugeridos en tu configurador de reglas.',
        ],
      },
    ],
    quickTips: [
      'Si cambias tu nombre en TikTok o Roblox en el futuro, solo actualízalo aquí y guarda; tus reglas seguirán intactas.',
      'Para Juegos Web basta con tener tu @usuario de TikTok configurado.',
    ],
  },
  announcements: {
    section: 'announcements',
    badge: 'Novedades y Soporte',
    title: 'Mantente al día con nuevos juegos y mejoras',
    subtitle:
      'Consulta lanzamientos, actualizaciones de mecánicas, correcciones de errores y eventos especiales de la comunidad TikSync.',
    steps: [
      {
        title: '1. Filtra por Categoría',
        description:
          'Usa los filtros superiores para ver rápidamente Nuevos Juegos, Actualizaciones de Juegos, cambios de Plataforma o Eventos.',
        bullets: [
          'Las publicaciones de los últimos 7 días aparecen destacadas con la insignia "Nuevo".',
          'Si una novedad corresponde a un juego específico, verás su nombre y versión.',
        ],
      },
      {
        title: '2. Aprovecha las Nuevas Acciones',
        description:
          'Cada vez que se anuncia una actualización de juego, suele incluir nuevas Ayudas o Sabotajes listos para asignar en Regalos y Reglas.',
        bullets: [
          'Vuelve al configurador de reglas tras una actualización para probar las mecánicas nuevas en tu siguiente directo.',
        ],
      },
    ],
    quickTips: [
      'El punto luminoso en el botón "Novedades" de la barra superior te avisa cuando hay anuncios recientes.',
      '¿Tienes una sugerencia? Ve a Juegos Disponibles y usa "Reportar Error / Mejora" en el juego correspondiente.',
    ],
  },
};

export const STREAMER_TUTORIALS_EN: Record<StreamerTutorialSection, TutorialGuide> = {
  live: {
    section: 'live',
    badge: 'Live Control & TikTok Live',
    title: 'How to connect your TikTok Live to interactive games',
    subtitle:
      'Follow these steps before going live so every viewer gift triggers real-time actions inside your Web Game or Roblox experience.',
    steps: [
      {
        title: '1. Pick Your Active Game & Launch It',
        description:
          'Choose the interactive game you want to stream today from the top selector (instant Web Game or Roblox experience).',
        bullets: [
          'For Web Games, click "Open Game" to launch it synced in real time (no Roblox account needed).',
          'For Roblox games, make sure your exact Roblox username is saved in "My Profile".',
        ],
        highlight:
          'You can switch between Web Games and Roblox experiences anytime from the top selector.',
      },
      {
        title: '2. Go Live on TikTok and Connect Here',
        description:
          'Start your live stream on TikTok first (mobile or TikTok LIVE Studio). Then enter your TikTok @username and click "Connect Live".',
        bullets: [
          'No need to include the @ symbol; TikSync strips it automatically.',
          'The status badge turns "Live Connected" and begins displaying viewers and likes.',
        ],
      },
      {
        title: '3. Control the Flow (Start, Pause, Stop)',
        description:
          'You can temporarily pause events during your stream without disconnecting (ideal for breaks or switching games).',
        bullets: [
          'Running: gifts trigger in-game actions immediately.',
          'Paused: the feed logs gifts without interrupting your gameplay.',
        ],
      },
      {
        title: '4. Test Everything Before Going Live',
        description:
          'Use the Simulator panel below to fire test gifts and verify they react immediately inside your game.',
        bullets: [
          'Open your Web Game tab or join your Roblox game server.',
          'Click a quick gift or direct action button to verify the connection instantly.',
        ],
      },
    ],
    quickTips: [
      'Keep this tab open while streaming to monitor the real-time event feed.',
      'If your TikTok stream drops briefly, TikSync will attempt to reconnect automatically.',
      'Before each stream, test at least 1 sabotage and 1 boost using the simulator.',
    ],
  },
  games: {
    section: 'games',
    badge: 'Available Games & Support',
    title: 'Explore interactive games & send feedback',
    subtitle:
      'Filter between instant Web Games and Roblox experiences, see which plans unlock them, and report bugs or ideas.',
    steps: [
      {
        title: '1. Filter by Platform & Pick an Unlocked Game',
        description:
          'Use the top tabs (All, Web Games, Roblox Games) to quickly find the interactive experience you want to stream.',
        bullets: [
          'Web Games open directly in your browser via "Open Game", OBS-ready with zero installation.',
          'Roblox games display their official "View on Roblox" link when included in your plan.',
          'The BETA badge marks recently launched games receiving rapid updates.',
        ],
      },
      {
        title: '2. Jump Straight to Gift Rules',
        description:
          'Clicking "Rules" on any card automatically selects that game and opens its actions configurator.',
        bullets: [
          'Each game stores its own rules and team column titles independently.',
          'Prepare multiple games in advance to switch seamlessly during the same stream.',
        ],
      },
      {
        title: '3. Report Bugs or Suggest Improvements',
        description:
          'Use the "Report / Suggest" button on any unlocked game card if you spot an issue or have a fun idea.',
        bullets: [
          'Our admin team receives your ticket linked directly to that game.',
          'Check fixes and new releases in the "What’s New" feed.',
        ],
      },
    ],
    quickTips: [
      'Web Games auto-authenticate and sync with your session when opened from their card.',
      'As soon as you activate a free trial or plan, included games unlock immediately.',
    ],
  },
  rules: {
    section: 'rules',
    badge: 'Rules, Gifts & In-Game Overlay',
    title: 'Configure your gifts, actions, and visual overlays',
    subtitle:
      'Decide which TikTok gift triggers each Boost or Sabotage and customize the team titles shown to viewers on screen.',
    steps: [
      {
        title: '1. Customize Team / Overlay Titles',
        description:
          'Edit both column headers (e.g. "VILLAINS" and "HEROES" or "SABOTAGES" and "BOOSTS") and click Save Titles.',
        bullets: [
          'These titles automatically sync to your Web Game and Roblox overlays.',
          'You can even update them mid-stream without restarting the game.',
        ],
      },
      {
        title: '2. Create Rules in 2 Clicks',
        description:
          'Click "+ New Rule" or click directly on any gift in the visual catalog or any game action.',
        bullets: [
          'Pick the official TikTok gift with its real image and coin value.',
          'Select a Boost or Sabotage action; technical parameters are pre-balanced.',
          'Enable or disable any rule with its toggle switch without deleting it.',
        ],
        highlight:
          'Your enabled rules automatically sync to the in-game visual gift legend for your viewers.',
      },
      {
        title: '3. Keep Your Regional Catalog Synced',
        description:
          'If TikTok releases new gifts in your region, click "Sync TikTok" to refresh the official catalog.',
        bullets: [
          'Use search and coin range filters (1-10, 11-100, etc.) to find gifts quickly.',
          'Balance low-coin gifts for frequent interactions and high-coin gifts for epic moments.',
        ],
      },
    ],
    quickTips: [
      'Start with 4 to 6 clear rules (e.g. Rose = light sabotage, GG = light boost) so viewers grasp them fast.',
      'Temporarily pause any intense rule anytime using the green/gray toggle.',
    ],
  },
  subscriptions: {
    section: 'subscriptions',
    badge: 'Subscription & Plans',
    title: 'Manage your plan, free trials, and upgrades',
    subtitle:
      'Start a free trial if eligible, upgrade with automatic prorated credit, or pay with your preferred method.',
    steps: [
      {
        title: '1. Check Your Active Plan & Remaining Days',
        description:
          'The top card shows your subscription status, expiration date, and unlocked games.',
        bullets: [
          'If a plan offers a Free Trial ($0), activate it in one click with no payment needed.',
          'You will receive an email reminder before your free trial expires.',
        ],
      },
      {
        title: '2. Upgrade with Smart Proration',
        description:
          'If you already have an active paid plan and upgrade to a higher tier, TikSync automatically credits your unused days.',
        bullets: [
          'You only pay the prorated difference and receive a fresh full duration starting today.',
          'Promotional bonus days are automatically applied if you qualify.',
        ],
      },
      {
        title: '3. Instant & Manual Payment Methods',
        description:
          'Pay instantly with PayPal or Binance Pay (automatic activation), or submit a reference for manual payments.',
        bullets: [
          'Instant gateways: activate within seconds upon confirmation.',
          'Manual payments: enter your receipt reference and an admin will approve it promptly.',
        ],
      },
    ],
    quickTips: [
      'Switching or renewing plans never deletes your saved gift rules or custom titles.',
      'Keep your email up to date to receive invoices and activation notices.',
    ],
  },
  profile: {
    section: 'profile',
    badge: 'My Profile & Linking',
    title: 'Link your TikTok account and game platforms',
    subtitle:
      'Configure your TikTok Live handle and country for gift syncing. Your Roblox username is optional and only needed if you stream Roblox games.',
    steps: [
      {
        title: '1. Set Your TikTok @Username',
        description:
          'Enter the exact handle you stream from on TikTok Live (no spaces or full URLs).',
        bullets: [
          'Example: if your profile URL is tiktok.com/@alexplays, enter only alexplays.',
          'Use "Sync gifts from my TikTok account" next to the field to refresh your regional catalog.',
        ],
      },
      {
        title: '2. Roblox Username (Optional — Only for Roblox Games)',
        description:
          'If you plan to play Roblox games, enter your real Roblox username (not Display Name) and click "Verify Roblox". If you only use Web Games, leave it blank.',
        bullets: [
          'Verification loads your official Roblox avatar to confirm an exact match.',
          'Web Games require no Roblox account—they connect automatically using your TikSync session.',
        ],
        highlight: 'Remember to click "Save Profile" at the bottom of the form to apply changes.',
      },
      {
        title: '3. Choose Your Country',
        description:
          'Your country adjusts the regional list of TikTok Live gifts.',
        bullets: [
          'Changing your country updates suggested gifts in your Rules configurator.',
        ],
      },
    ],
    quickTips: [
      'If you ever change your TikTok or Roblox username, just update it here and save; your rules stay intact.',
      'For Web Games, setting your TikTok @username is all you need.',
    ],
  },
  announcements: {
    section: 'announcements',
    badge: 'News & Updates',
    title: 'Stay up to date with new games and features',
    subtitle:
      'Check out new releases, gameplay mechanics, bug fixes, and TikSync community events.',
    steps: [
      {
        title: '1. Filter by Category',
        description:
          'Use the category pills above to quickly browse New Games, Game Updates, Platform changes, or Events.',
        bullets: [
          'Posts from the last 7 days are highlighted with a "NEW" badge.',
          'Game-specific announcements display the linked game name and version.',
        ],
      },
      {
        title: '2. Use Newly Added Actions',
        description:
          'Game updates often add new Boosts or Sabotages ready to map in Gifts & Rules.',
        bullets: [
          'Visit your Rules configurator after an update to try new mechanics in your next stream.',
        ],
      },
    ],
    quickTips: [
      'The glowing dot on the "What’s New" button in the topbar notifies you of recent announcements.',
      'Have an idea? Go to Available Games and click "Report / Suggest" on that game.',
    ],
  },
};

export function getStreamerTutorial(
  section: StreamerTutorialSection,
  language: Language,
): TutorialGuide {
  return language === 'en' ? STREAMER_TUTORIALS_EN[section] : STREAMER_TUTORIALS[section];
}
