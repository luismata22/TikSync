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
    title: 'Cómo conectar tu TikTok Live con Roblox',
    subtitle:
      'Sigue estos pasos antes de iniciar transmisión para que cada regalo del público dispare acciones en tiempo real dentro de tu partida.',
    steps: [
      {
        title: '1. Verifica tu Perfil y Juego Activo',
        description:
          'Asegúrate de tener guardado tu usuario exacto de Roblox en "Mi Perfil" y selecciona el juego interactivo que vas a jugar hoy.',
        bullets: [
          'Tu usuario de Roblox determina a qué jugador le llegan las ayudas y sabotajes.',
          'Puedes cambiar de juego activo en cualquier momento desde el selector superior.',
        ],
        highlight: 'Si aún no configuraste tu cuenta de Roblox, haz clic en "Mi Perfil" primero.',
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
          'Durante tu directo puedes pausar momentáneamente los eventos sin desconectar el live (ideal para descansos o cambiar de mapa).',
        bullets: [
          'En ejecución: los regalos activan acciones en Roblox inmediatamente.',
          'Pausado: el feed sigue registrando regalos pero no interrumpe tu partida.',
        ],
      },
      {
        title: '4. Prueba todo antes de salir en vivo',
        description:
          'Usa el Simulador de Eventos en la parte inferior para lanzar regalos de prueba y comprobar que aparecen dentro de Roblox.',
        bullets: [
          'Entra al juego de Roblox con tu cuenta vinculada.',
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
      'Desde aquí eliges qué juego de Roblox usar en tu transmisión, revisas qué planes lo desbloquean y reportas errores o ideas.',
    steps: [
      {
        title: '1. Elige un Juego Desbloqueado',
        description:
          'Los juegos incluidos en tu suscripción activa aparecen listos para usar con botones directos a Control en Vivo y Reglas.',
        bullets: [
          'La etiqueta BETA indica juegos recientes en constante mejora.',
          'Los juegos con candado muestran qué plan los incluye para desbloquearlos al instante.',
        ],
      },
      {
        title: '2. Pasa directo a configurar tus regalos',
        description:
          'Al pulsar "Configurar Reglas" en cualquier tarjeta, TikSync selecciona ese juego automáticamente y te lleva a sus acciones.',
        bullets: [
          'Cada juego guarda sus propias reglas y títulos de bandos de forma independiente.',
          'Puedes tener configuraciones distintas listas para alternar juegos en el mismo stream.',
        ],
      },
      {
        title: '3. Reporta Errores o Sugiere Mejoras',
        description:
          'Usa el botón de "Reportar Error / Mejora" en la tarjeta de cualquier juego si notas algún fallo o tienes una idea divertida.',
        bullets: [
          'El equipo administrador recibe tu ticket con el juego exacto asociado.',
          'Podrás revisar las novedades y correcciones en la sección de Novedades.',
        ],
      },
    ],
    quickTips: [
      'Asegúrate de entrar al enlace oficial del juego en Roblox antes de conectar TikTok Live.',
      'Si acabas de activar una prueba gratuita o plan, los juegos se desbloquean inmediatamente.',
    ],
  },
  rules: {
    section: 'rules',
    badge: 'Reglas, Regalos y Overlay en Juego',
    title: 'Configura tus regalos, acciones y paneles visuales',
    subtitle:
      'Define qué regalo de TikTok activa cada Ayuda o Sabotaje y personaliza los títulos de los bandos que verán tus espectadores en Roblox.',
    steps: [
      {
        title: '1. Personaliza los Títulos de Bandos / Overlay',
        description:
          'Edita los nombres de las dos columnas (por ejemplo "VILLANOS" y "HÉROES" o "SABOTAJES" y "AYUDAS") y pulsa Guardar Títulos.',
        bullets: [
          'Estos títulos se sincronizan automáticamente con los paneles/widgets dentro del juego de Roblox.',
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
          'Los regalos con imagen lista se mostrarán automáticamente en el tablero visual de tu transmisión dentro de Roblox.',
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
      'Empieza con 4 a 6 reglas claras (ej. Rosa = pequeño sabotaje, Corazón = pequeña ayuda) para no abrumar a tu audiencia.',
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
    title: 'Vincula tu cuenta de TikTok y Roblox correctamente',
    subtitle:
      'Este paso es fundamental para que TikSync sepa de qué transmisión leer regalos y a qué personaje de Roblox enviar los efectos.',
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
        title: '2. Verifica tu Usuario Exacto de Roblox',
        description:
          'Escribe tu nombre de usuario real de Roblox (no el Display Name si es distinto) y pulsa "Verificar".',
        bullets: [
          'Al verificar, verás tu avatar oficial de Roblox confirmando que el nombre es exacto.',
          'Esto garantiza que en servidores con varios streamers, los regalos de tu live solo te afecten a ti.',
        ],
        highlight: 'Recuerda pulsar "Guardar Cambios" al final del formulario para aplicar la vinculación.',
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
      'Verifica siempre que el avatar de Roblox coincida con tu cuenta antes de iniciar tu primer directo.',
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
