import type { DefaultGiftSeedItem } from './entities.js';

/**
 * Países frecuentes para el selector de catálogo regional de regalos en TikTok Live.
 */
export const SUPPORTED_COUNTRIES: ReadonlyArray<{ code: string; name: string }> = [
  { code: 'VE', name: 'Venezuela' },
  { code: 'MX', name: 'México' },
  { code: 'CO', name: 'Colombia' },
  { code: 'ES', name: 'España' },
  { code: 'AR', name: 'Argentina' },
  { code: 'CL', name: 'Chile' },
  { code: 'PE', name: 'Perú' },
  { code: 'EC', name: 'Ecuador' },
  { code: 'DO', name: 'República Dominicana' },
  { code: 'US', name: 'Estados Unidos' },
];

/**
 * Ícono gráfico público de Roblox por defecto para regalos que aún no están
 * mapeados en el diccionario interno.
 */
export const DEFAULT_FALLBACK_GIFT_ROBLOX_ASSET_ID = 'rbxassetid://6031265976';

/**
 * Catálogo base completo de respaldo (Venezuela / Latinoamérica) con imágenes oficiales
 * del CDN de TikTok Live (para el panel web) y su ícono gráfico válido `rbxassetid://...`
 * asignado automáticamente para las columnas overlay dentro de Roblox.
 */
export const DEFAULT_TIKTOK_GIFTS: ReadonlyArray<DefaultGiftSeedItem> = [
  {
    giftId: 5655,
    name: 'Rosa',
    diamondCount: 1,
    imageUrl: 'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/eba3a9bb85c33e017f3648eaf88d7189~tplv-obj.webp',
    robloxAssetId: 'rbxassetid://6034509993',
    isCustom: false,
  },
  {
    giftId: 5269,
    name: 'TikTok',
    diamondCount: 1,
    imageUrl: 'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/802a21ae29f9fae5abe3693de9f874bd~tplv-obj.webp',
    robloxAssetId: 'rbxassetid://6034323673',
    isCustom: false,
  },
  {
    giftId: 6064,
    name: 'GG',
    diamondCount: 1,
    imageUrl: 'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/3f02fa9594bd1495ff4e8aa5ae265eef~tplv-obj.webp',
    robloxAssetId: 'rbxassetid://6034287594',
    isCustom: false,
  },
  {
    giftId: 5827,
    name: 'Helado',
    diamondCount: 1,
    imageUrl: 'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/968820bc85e274713c795a6aef3f7c67~tplv-obj.webp',
    robloxAssetId: 'rbxassetid://6034754445',
    isCustom: false,
  },
  {
    giftId: 5760,
    name: 'Pesa',
    diamondCount: 1,
    imageUrl: 'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/5a6386557b3c9624c7f67f4c9268a4d5~tplv-obj.webp',
    robloxAssetId: 'rbxassetid://6034767608',
    isCustom: false,
  },
  {
    giftId: 7934,
    name: 'Corazón Me',
    diamondCount: 1,
    imageUrl: 'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/d56945782445b0b8c8652ed442694f3a~tplv-obj.webp',
    robloxAssetId: 'rbxassetid://6035067836',
    isCustom: false,
  },
  {
    giftId: 5487,
    name: 'Dedo Corazón',
    diamondCount: 5,
    imageUrl: 'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/a4c4dc437fd3a6632aba149769491f49~tplv-obj.webp',
    robloxAssetId: 'rbxassetid://6035067836',
    isCustom: false,
  },
  {
    giftId: 5656,
    name: 'Panda',
    diamondCount: 5,
    imageUrl: 'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/45f394e6f15a2d6b6e41607a6f338b96~tplv-obj.webp',
    robloxAssetId: 'rbxassetid://6034281935',
    isCustom: false,
  },
  {
    giftId: 5658,
    name: 'Perfume',
    diamondCount: 20,
    imageUrl: 'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/20b8f61246c7b6032777bb81bf4ee055~tplv-obj.webp',
    robloxAssetId: 'rbxassetid://6031229361',
    isCustom: false,
  },
  {
    giftId: 5879,
    name: 'Dona',
    diamondCount: 30,
    imageUrl: 'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/4e7ad6bdf0a1d860c538f38026d4e812~tplv-obj.webp',
    robloxAssetId: 'rbxassetid://6031280882',
    isCustom: false,
  },
  {
    giftId: 5659,
    name: 'Gorra',
    diamondCount: 99,
    imageUrl: 'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/cb4e11b3834e149f08e1cdcc93870b26~tplv-obj.webp',
    robloxAssetId: 'rbxassetid://6034973115',
    isCustom: false,
  },
  {
    giftId: 5652,
    name: 'Sombrero Vaquero',
    diamondCount: 100,
    imageUrl: 'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/cb4e11b3834e149f08e1cdcc93870b26~tplv-obj.webp',
    robloxAssetId: 'rbxassetid://6034973115',
    isCustom: false,
  },
  {
    giftId: 5762,
    name: 'Confeti',
    diamondCount: 100,
    imageUrl: 'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/cb9f98b343d2b0b3413c563a727262bc~tplv-obj.webp',
    robloxAssetId: 'rbxassetid://6034996695',
    isCustom: false,
  },
  {
    giftId: 5585,
    name: 'Osito',
    diamondCount: 100,
    imageUrl: 'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/6cd022271dc4669d182cad856384870f~tplv-obj.webp',
    robloxAssetId: 'rbxassetid://6034281935',
    isCustom: false,
  },
  {
    giftId: 5660,
    name: 'Corazón de Manos',
    diamondCount: 100,
    imageUrl: 'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/6548c600b0f6b97c520d8225a15e1c3f~tplv-obj.webp',
    robloxAssetId: 'rbxassetid://6035067836',
    isCustom: false,
  },
  {
    giftId: 5731,
    name: 'Beso',
    diamondCount: 150,
    imageUrl: 'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/3f96003b9a0f4421a4b92e149c1a49e4~tplv-obj.webp',
    robloxAssetId: 'rbxassetid://6035067836',
    isCustom: false,
  },
  {
    giftId: 6267,
    name: 'Gafas de Sol',
    diamondCount: 199,
    imageUrl: 'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/2db3855d0c4138a7c7021712113a9f3e~tplv-obj.webp',
    robloxAssetId: 'rbxassetid://6031075938',
    isCustom: false,
  },
  {
    giftId: 7168,
    name: 'Sartén',
    diamondCount: 200,
    imageUrl: 'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/60a0d556352248127147d07d9d816744~tplv-obj.webp',
    robloxAssetId: 'rbxassetid://6034684930',
    isCustom: false,
  },
  {
    giftId: 6427,
    name: 'Corgi',
    diamondCount: 299,
    imageUrl: 'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/148eef0884fdb12058d1c6897d1e02b9~tplv-obj.webp',
    robloxAssetId: 'rbxassetid://6031763426',
    isCustom: false,
  },
  {
    giftId: 5774,
    name: 'Corona',
    diamondCount: 500,
    imageUrl: 'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/2c9cec686b98281f70a1c72f92f90e84~tplv-obj.webp',
    robloxAssetId: 'rbxassetid://6031265976',
    isCustom: false,
  },
  {
    giftId: 6070,
    name: 'Pistola de Dinero',
    diamondCount: 500,
    imageUrl: 'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/e0589e95a2b41970f0f30f6202f5fce6~tplv-obj.webp',
    robloxAssetId: 'rbxassetid://6034973076',
    isCustom: false,
  },
  {
    giftId: 5946,
    name: 'Cisne',
    diamondCount: 699,
    imageUrl: 'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/1d1650cd9bb0e39d72a6e759525ffe59~tplv-obj.webp',
    robloxAssetId: 'rbxassetid://6034687957',
    isCustom: false,
  },
  {
    giftId: 5650,
    name: 'Galaxia',
    diamondCount: 1000,
    imageUrl: 'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/resource/79a02148079526539f7599150da9fd28.png',
    robloxAssetId: 'rbxassetid://6031302931',
    isCustom: false,
  },
  {
    giftId: 5897,
    name: 'Sandía',
    diamondCount: 1000,
    imageUrl: 'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/1d1650cd9bb0e39d72a6e759525ffe59~tplv-obj.webp',
    robloxAssetId: 'rbxassetid://6034754445',
    isCustom: false,
  },
  {
    giftId: 5780,
    name: 'Fuegos Artificiales',
    diamondCount: 1088,
    imageUrl: 'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/9494c03981b1903b5a7c0dfcb8c2c778~tplv-obj.webp',
    robloxAssetId: 'rbxassetid://6034996695',
    isCustom: false,
  },
  {
    giftId: 5509,
    name: 'Ballena',
    diamondCount: 2150,
    imageUrl: 'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/35870a16a9f0671688573d319c1444c2~tplv-obj.webp',
    robloxAssetId: 'rbxassetid://6034687957',
    isCustom: false,
  },
  {
    giftId: 5765,
    name: 'Moto',
    diamondCount: 2988,
    imageUrl: 'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/e90335f39e85f2269923f613269c0d7d~tplv-obj.webp',
    robloxAssetId: 'rbxassetid://6035039429',
    isCustom: false,
  },
  {
    giftId: 6603,
    name: 'Dragón',
    diamondCount: 4000,
    imageUrl: 'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/a03bf81f5759ed3ffb048e1ca71b2b5e~tplv-obj.webp',
    robloxAssetId: 'rbxassetid://6034684930',
    isCustom: false,
  },
  {
    giftId: 6532,
    name: 'León Bebé',
    diamondCount: 4888,
    imageUrl: 'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/b1667c891ed39fd68ba7252fff7a1e7c~tplv-obj.webp',
    robloxAssetId: 'rbxassetid://6031265976',
    isCustom: false,
  },
  {
    giftId: 5767,
    name: 'OVNI',
    diamondCount: 5000,
    imageUrl: 'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/5d03007f472369c65c42e80d6b235d9f~tplv-obj.webp',
    robloxAssetId: 'rbxassetid://6031302931',
    isCustom: false,
  },
  {
    giftId: 6781,
    name: 'Unicornio',
    diamondCount: 5000,
    imageUrl: 'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/96d9300e7e46c4966142100a084021e2~tplv-obj.webp',
    robloxAssetId: 'rbxassetid://6034996695',
    isCustom: false,
  },
  {
    giftId: 6246,
    name: 'Lobo',
    diamondCount: 5500,
    imageUrl: 'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/c25c42b62165c976b709c7651153e202~tplv-obj.webp',
    robloxAssetId: 'rbxassetid://6031763426',
    isCustom: false,
  },
  {
    giftId: 6652,
    name: 'Castillo',
    diamondCount: 20000,
    imageUrl: 'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/01552467c46a7d397c1522b09438f700~tplv-obj.webp',
    robloxAssetId: 'rbxassetid://6031071053',
    isCustom: false,
  },
  {
    giftId: 6793,
    name: 'Cohete',
    diamondCount: 20000,
    imageUrl: 'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/26a9942a2185c47b8c04d0a63b963d93~tplv-obj.webp',
    robloxAssetId: 'rbxassetid://6035039429',
    isCustom: false,
  },
  {
    giftId: 6369,
    name: 'León',
    diamondCount: 29999,
    imageUrl: 'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/4fb89af20ed8a261edb294b98d8b5a76~tplv-obj.webp',
    robloxAssetId: 'rbxassetid://6031265976',
    isCustom: false,
  },
  {
    giftId: 6646,
    name: 'Universo',
    diamondCount: 44999,
    imageUrl: 'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/8f471afbcebfda3841a6cc515e381f58~tplv-obj.webp',
    robloxAssetId: 'rbxassetid://6031302931',
    isCustom: false,
  },
];

/**
 * Diccionario interno normalizado (ES + EN) para asignar automáticamente
 * un `robloxAssetId` (`rbxassetid://...`) según el nombre del regalo de TikTok
 * cuando el regalo proviene de una sincronización regional o personalizada.
 */
export const TIKTOK_GIFT_ROBLOX_ASSET_KEYWORDS: ReadonlyArray<{
  keywords: ReadonlyArray<string>;
  robloxAssetId: string;
}> = [
  { keywords: ['rosa', 'rose', 'flor', 'flower'], robloxAssetId: 'rbxassetid://6034509993' },
  {
    keywords: ['dedo corazon', 'corazon con dedos', 'finger heart', 'corazon', 'heart', 'beso', 'kiss'],
    robloxAssetId: 'rbxassetid://6035067836',
  },
  { keywords: ['gg', 'good game', 'game'], robloxAssetId: 'rbxassetid://6034287594' },
  { keywords: ['dona', 'doughnut', 'donut', 'rosquilla'], robloxAssetId: 'rbxassetid://6031280882' },
  {
    keywords: ['sombrero', 'cowboy', 'hat', 'gorra', 'cap'],
    robloxAssetId: 'rbxassetid://6034973115',
  },
  { keywords: ['corgi', 'perro', 'dog', 'lobo', 'wolf'], robloxAssetId: 'rbxassetid://6031763426' },
  { keywords: ['cisne', 'swan', 'ballena', 'whale'], robloxAssetId: 'rbxassetid://6034687957' },
  { keywords: ['leon', 'lion', 'corona', 'crown'], robloxAssetId: 'rbxassetid://6031265976' },
  {
    keywords: ['universo', 'universe', 'galaxia', 'galaxy', 'ovni', 'ufo', 'planeta'],
    robloxAssetId: 'rbxassetid://6031302931',
  },
  { keywords: ['tiktok', 'nota', 'music'], robloxAssetId: 'rbxassetid://6034323673' },
  { keywords: ['helado', 'ice cream', 'sandia', 'watermelon'], robloxAssetId: 'rbxassetid://6034754445' },
  { keywords: ['pesa', 'weight', 'dumbbell', 'gym'], robloxAssetId: 'rbxassetid://6034767608' },
  { keywords: ['panda', 'osito', 'bear', 'oso'], robloxAssetId: 'rbxassetid://6034281935' },
  { keywords: ['perfume', 'pocion', 'potion'], robloxAssetId: 'rbxassetid://6031229361' },
  {
    keywords: ['confeti', 'confetti', 'fuegos', 'firework', 'unicornio', 'unicorn'],
    robloxAssetId: 'rbxassetid://6034996695',
  },
  { keywords: ['gafas', 'sunglasses', 'lentes'], robloxAssetId: 'rbxassetid://6031075938' },
  { keywords: ['pistola', 'money gun', 'dinero', 'cash'], robloxAssetId: 'rbxassetid://6034973076' },
  { keywords: ['moto', 'motorcycle', 'cohete', 'rocket', 'auto', 'car'], robloxAssetId: 'rbxassetid://6035039429' },
  { keywords: ['sarten', 'pan', 'dragon', 'fuego', 'fire', 'bomba', 'tnt'], robloxAssetId: 'rbxassetid://6034684930' },
  { keywords: ['castillo', 'castle'], robloxAssetId: 'rbxassetid://6031071053' },
];

function normalizeGiftLookupKey(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

const DEFAULT_ASSET_BY_GIFT_ID = new Map<number, string>(
  DEFAULT_TIKTOK_GIFTS.map((gift) => [gift.giftId, gift.robloxAssetId]),
);

/**
 * Resuelve automáticamente el `robloxAssetId` (`rbxassetid://...`) correspondiente
 * a un regalo de TikTok por su `giftId` o por su nombre (ES/EN).
 * Si no coincide con ninguno conocido, devuelve el ícono gráfico de respaldo.
 */
export function resolveDefaultRobloxAssetId(
  giftId?: number | null,
  giftName?: string | null,
): string {
  if (typeof giftId === 'number' && Number.isFinite(giftId)) {
    const exactById = DEFAULT_ASSET_BY_GIFT_ID.get(giftId);
    if (exactById) {
      return exactById;
    }
  }

  if (typeof giftName === 'string' && giftName.trim().length > 0) {
    const normalized = normalizeGiftLookupKey(giftName);
    for (const entry of TIKTOK_GIFT_ROBLOX_ASSET_KEYWORDS) {
      if (entry.keywords.some((kw) => normalized.includes(kw))) {
        return entry.robloxAssetId;
      }
    }
  }

  return DEFAULT_FALLBACK_GIFT_ROBLOX_ASSET_ID;
}
