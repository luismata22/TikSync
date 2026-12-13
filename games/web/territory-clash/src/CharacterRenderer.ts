import type {
  CountryFlagCode,
  FootballKitStyle,
  TeamSide,
  TerritoryThemeId,
} from './types';

export interface FighterDrawParams {
  side: TeamSide;
  /** Coordenada X de la frontera central luminosa */
  borderX: number;
  /** Coordenada Y base del suelo / centro de choque */
  clashY: number;
  /** Escala dinámica del personaje (crece al dominar, se encoge al retroceder) */
  scale: number;
  teamColor: string;
  teamName: string;
  theme: TerritoryThemeId;
  footballKit: FootballKitStyle;
  flagCode: CountryFlagCode;
  /** 0..1 esfuerzo de empuje actual */
  effort: number;
  /** 0..1 pulso instantáneo de impacto por regalo */
  impactPulse: number;
  /** >0 cuando está sufriendo retroceso/sabotaje */
  hurtTimer: number;
  /** Multiplicador activo (1, 4, 8, 12) */
  multiplier: number;
  /** true si este lado supera el 70% de dominio */
  isDominating: boolean;
  time: number;
}

export interface CrowdDrawParams {
  side: TeamSide;
  xStart: number;
  xEnd: number;
  groundY: number;
  height: number;
  teamColor: string;
  teamName: string;
  excitement: number;
  isDominating: boolean;
  time: number;
  isPortrait: boolean;
}

export function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '').trim();
  const parsed = Number.parseInt(clean.length === 6 ? clean : 'ffffff', 16);
  const r = (parsed >> 16) & 255;
  const g = (parsed >> 8) & 255;
  const b = parsed & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function shadeHex(hex: string, amount: number): string {
  const clean = hex.replace('#', '').trim();
  const parsed = Number.parseInt(clean.length === 6 ? clean : '666666', 16);
  const r = Math.max(0, Math.min(255, ((parsed >> 16) & 255) + amount));
  const g = Math.max(0, Math.min(255, ((parsed >> 8) & 255) + amount));
  const b = Math.max(0, Math.min(255, (parsed & 255) + amount));
  return `rgb(${r}, ${g}, ${b})`;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function drawStar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  points = 5,
): void {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i += 1) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = (i * Math.PI) / points - Math.PI / 2;
    const px = cx + Math.cos(angle) * r;
    const py = cy + Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
}

/**
 * Dibuja una bandera nacional ondeando en Canvas (para el tema Banderas / Países).
 */
export function drawWavingCountryFlag(
  ctx: CanvasRenderingContext2D,
  code: CountryFlagCode,
  x: number,
  y: number,
  w: number,
  h: number,
  time: number,
  facing: 1 | -1,
): void {
  ctx.save();
  ctx.translate(x, y);

  // Deformación sutil en franjas verticales para efecto de tela ondeando
  const slices = 12;
  const sliceW = w / slices;

  // Clip con borde ondulado de bandera
  ctx.beginPath();
  for (let i = 0; i <= slices; i += 1) {
    const t = i / slices;
    const px = t * w;
    const wave = Math.sin(time * 7.5 - t * 4.5) * (4.5 * t);
    if (i === 0) ctx.moveTo(px, wave);
    else ctx.lineTo(px, wave);
  }
  for (let i = slices; i >= 0; i -= 1) {
    const t = i / slices;
    const px = t * w;
    const wave = Math.sin(time * 7.5 - t * 4.5) * (4.5 * t);
    ctx.lineTo(px, h + wave);
  }
  ctx.closePath();
  ctx.save();
  ctx.clip();

  const drawHStripes = (colors: string[], weights?: number[]): void => {
    const total = weights ? weights.reduce((a, b) => a + b, 0) : colors.length;
    let cy = -8;
    const totalH = h + 16;
    colors.forEach((col, idx) => {
      const ratio = (weights ? weights[idx] ?? 1 : 1) / total;
      const sh = totalH * ratio;
      ctx.fillStyle = col;
      ctx.fillRect(0, cy, w, sh + 1);
      cy += sh;
    });
  };

  const drawVStripes = (colors: string[]): void => {
    const sw = w / colors.length;
    colors.forEach((col, idx) => {
      ctx.fillStyle = col;
      ctx.fillRect(idx * sw, -8, sw + 1, h + 16);
    });
  };

  switch (code) {
    case 'VE':
      drawHStripes(['#facc15', '#1d4ed8', '#dc2626']);
      ctx.fillStyle = '#ffffff';
      for (let i = 0; i < 8; i += 1) {
        const ang = Math.PI + ((i + 0.5) / 8) * Math.PI;
        const sx = w * 0.5 + Math.cos(ang) * (w * 0.22);
        const sy = h * 0.56 + Math.sin(ang) * (h * 0.17);
        drawStar(ctx, sx, sy, Math.max(2.3, h * 0.045), Math.max(1.1, h * 0.02), 5);
      }
      break;
    case 'CO':
      drawHStripes(['#facc15', '#1d4ed8', '#dc2626'], [2, 1, 1]);
      break;
    case 'EC':
      drawHStripes(['#facc15', '#1d4ed8', '#dc2626'], [2, 1, 1]);
      ctx.fillStyle = '#92400e';
      ctx.beginPath();
      ctx.ellipse(w * 0.5, h * 0.5, w * 0.08, h * 0.14, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      break;
    case 'MX':
      drawVStripes(['#15803d', '#ffffff', '#dc2626']);
      ctx.fillStyle = '#78350f';
      ctx.beginPath();
      ctx.arc(w * 0.5, h * 0.5, h * 0.13, 0, Math.PI * 2);
      ctx.fill();
      break;
    case 'AR':
      drawHStripes(['#38bdf8', '#ffffff', '#38bdf8']);
      ctx.fillStyle = '#eab308';
      drawStar(ctx, w * 0.5, h * 0.5, h * 0.13, h * 0.075, 10);
      break;
    case 'ES':
      drawHStripes(['#dc2626', '#facc15', '#dc2626'], [1, 2, 1]);
      ctx.fillStyle = '#b91c1c';
      drawRoundedRect(ctx, w * 0.25, h * 0.36, w * 0.14, h * 0.28, 3);
      ctx.fill();
      break;
    case 'BR':
      ctx.fillStyle = '#16a34a';
      ctx.fillRect(0, -8, w, h + 16);
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.moveTo(w * 0.5, h * 0.12);
      ctx.lineTo(w * 0.88, h * 0.5);
      ctx.lineTo(w * 0.5, h * 0.88);
      ctx.lineTo(w * 0.12, h * 0.5);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#1d4ed8';
      ctx.beginPath();
      ctx.arc(w * 0.5, h * 0.5, h * 0.22, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = Math.max(2, h * 0.05);
      ctx.beginPath();
      ctx.arc(w * 0.5, h * 0.62, h * 0.24, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();
      break;
    case 'PE':
      drawVStripes(['#dc2626', '#ffffff', '#dc2626']);
      break;
    case 'CL':
      drawHStripes(['#ffffff', '#dc2626']);
      ctx.fillStyle = '#1d4ed8';
      ctx.fillRect(0, -8, w * 0.38, h * 0.5 + 8);
      ctx.fillStyle = '#ffffff';
      drawStar(ctx, w * 0.19, h * 0.25, h * 0.13, h * 0.055, 5);
      break;
    case 'US': {
      const stripes = 7;
      for (let s = 0; s < stripes; s += 1) {
        ctx.fillStyle = s % 2 === 0 ? '#dc2626' : '#ffffff';
        ctx.fillRect(0, (s * h) / stripes - 2, w, h / stripes + 3);
      }
      ctx.fillStyle = '#1e3a8a';
      ctx.fillRect(0, -8, w * 0.44, h * 0.54 + 8);
      ctx.fillStyle = '#ffffff';
      for (let r = 0; r < 3; r += 1) {
        for (let c = 0; c < 4; c += 1) {
          drawStar(ctx, w * (0.08 + c * 0.095), h * (0.12 + r * 0.15), 2.5, 1.1, 5);
        }
      }
      break;
    }
    case 'DO':
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, -8, w, h + 16);
      ctx.fillStyle = '#1d4ed8';
      ctx.fillRect(0, -8, w * 0.44, h * 0.44 + 8);
      ctx.fillRect(w * 0.56, h * 0.56, w * 0.44, h * 0.44 + 8);
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(w * 0.56, -8, w * 0.44, h * 0.44 + 8);
      ctx.fillRect(0, h * 0.56, w * 0.44, h * 0.44 + 8);
      ctx.fillStyle = '#15803d';
      ctx.beginPath();
      ctx.arc(w * 0.5, h * 0.5, h * 0.09, 0, Math.PI * 2);
      ctx.fill();
      break;
    case 'PT':
      ctx.fillStyle = '#15803d';
      ctx.fillRect(0, -8, w * 0.4, h + 16);
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(w * 0.4, -8, w * 0.6, h + 16);
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.arc(w * 0.4, h * 0.5, h * 0.17, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#b91c1c';
      ctx.beginPath();
      ctx.arc(w * 0.4, h * 0.5, h * 0.11, 0, Math.PI * 2);
      ctx.fill();
      break;
  }

  // Brillos de pliegue ondulante
  for (let i = 0; i < slices; i += 1) {
    const t = i / slices;
    const shade = Math.cos(time * 7.5 - t * 4.5);
    if (shade > 0) {
      ctx.fillStyle = `rgba(255, 255, 255, ${shade * 0.16})`;
    } else {
      ctx.fillStyle = `rgba(0, 0, 0, ${-shade * 0.18})`;
    }
    ctx.fillRect(i * sliceW, -10, sliceW + 0.8, h + 20);
  }

  ctx.restore();

  // Contorno nítido
  ctx.strokeStyle = 'rgba(255,255,255,0.5)';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Sutil brillo en el extremo
  if (facing === -1) {
    ctx.fillStyle = 'rgba(255,255,255,0.04)';
    ctx.fill();
  }

  ctx.restore();
}

/**
 * Dibuja la multitud animada de fans en estilo cartoon/silueta detrás de cada personaje,
 * saltando y agitando banderas y pancartas personalizadas con el nombre del equipo.
 */
export function drawAnimatedFanCrowd(ctx: CanvasRenderingContext2D, params: CrowdDrawParams): void {
  const {
    side,
    xStart,
    xEnd,
    groundY,
    height,
    teamColor,
    teamName,
    excitement,
    isDominating,
    time,
    isPortrait,
  } = params;

  const blockWidth = xEnd - xStart;
  if (blockWidth < 28) return;

  ctx.save();
  ctx.beginPath();
  ctx.rect(xStart, 0, blockWidth, height);
  ctx.clip();

  const upperName = teamName.toUpperCase();
  const jumpBoost = 1 + excitement * 0.9 + (isDominating ? 0.55 : 0);
  const darkFillBack = shadeHex(teamColor, -78);
  const darkFillFront = shadeHex(teamColor, -52);
  const accentOutline = hexToRgba('#ffffff', 0.24);

  // Fila trasera de fans (siluetas más pequeñas)
  const spacingBack = isPortrait ? 38 : 48;
  const countBack = Math.max(4, Math.ceil(blockWidth / spacingBack) + 2);
  const startBack = side === 'left' ? xStart - 10 : xEnd + 10;
  const dir = side === 'left' ? 1 : -1;

  for (let i = 0; i < countBack; i += 1) {
    const seed = i * 1.73 + (side === 'left' ? 0.4 : 3.9);
    const fx = startBack + dir * (i * spacingBack + 16);
    const hop = Math.abs(Math.sin(time * (4.6 + (i % 3) * 0.65) + seed)) * 9 * jumpBoost;
    const baseY = groundY + 18 - hop;
    const headR = isPortrait ? 9.5 : 12;

    ctx.fillStyle = darkFillBack;
    // Cuerpo
    ctx.beginPath();
    ctx.ellipse(fx, baseY + headR * 2.1, headR * 1.25, headR * 1.8, 0, 0, Math.PI * 2);
    ctx.fill();
    // Cabeza
    ctx.beginPath();
    ctx.arc(fx, baseY, headR, 0, Math.PI * 2);
    ctx.fill();

    // Brazos levantados animando
    const armWave = Math.sin(time * 8 + seed) * 0.35;
    ctx.strokeStyle = darkFillBack;
    ctx.lineWidth = isPortrait ? 4.5 : 6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(fx - headR * 0.8, baseY + headR * 1.1);
    ctx.lineTo(fx - headR * 1.6, baseY - headR * (0.9 + armWave));
    ctx.moveTo(fx + headR * 0.8, baseY + headR * 1.1);
    ctx.lineTo(fx + headR * 1.6, baseY - headR * (0.9 - armWave));
    ctx.stroke();

    // Banderines pequeños en algunos fans traseros
    if (i % 3 === 1) {
      const poleX = fx + dir * headR * 1.5;
      const poleTopY = baseY - headR * 3.1;
      ctx.strokeStyle = 'rgba(255,255,255,0.55)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(poleX, baseY - headR * 0.6);
      ctx.lineTo(poleX, poleTopY);
      ctx.stroke();

      const waveOff = Math.sin(time * 9 + seed) * 4;
      ctx.fillStyle = i % 2 === 0 ? '#fde047' : '#ffffff';
      ctx.beginPath();
      ctx.moveTo(poleX, poleTopY);
      ctx.lineTo(poleX + dir * 24, poleTopY + 7 + waveOff);
      ctx.lineTo(poleX, poleTopY + 15);
      ctx.closePath();
      ctx.fill();
    }
  }

  // Pancartas personalizadas levantadas por la multitud
  const bannerTemplates =
    side === 'left'
      ? [`WE SUPPORT ${upperName}!`, `GO ${upperName}!!`]
      : [`${upperName} ALL THE WAY!`, `WE SUPPORT ${upperName}!`];

  const bannerPositions =
    blockWidth > 320
      ? [0.24, 0.56]
      : blockWidth > 165
        ? [0.36]
        : [];

  bannerPositions.forEach((relPos, idx) => {
    const bx =
      side === 'left' ? xStart + blockWidth * relPos : xEnd - blockWidth * relPos;
    const sway = Math.sin(time * 4.2 + idx * 2.1 + (side === 'left' ? 0 : 1.7)) * 0.06;
    const bounce = Math.abs(Math.sin(time * 5.2 + idx * 1.6)) * 7 * jumpBoost;
    const by = groundY - (isPortrait ? 52 : 66) - (idx % 2) * 28 - bounce;
    const label = bannerTemplates[idx % bannerTemplates.length] ?? upperName;

    ctx.save();
    ctx.translate(bx, by);
    ctx.rotate(sway);

    // Palos de soporte de la pancarta
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-26, 12);
    ctx.lineTo(-26, 62);
    ctx.moveTo(26, 12);
    ctx.lineTo(26, 62);
    ctx.stroke();

    const fontSize = isPortrait ? 10 : 12;
    ctx.font = `900 ${fontSize}px "Chakra Petch", sans-serif`;
    const textW = ctx.measureText(label).width;
    const bw = Math.min(blockWidth * 0.72, Math.max(96, textW + 22));
    const bh = isPortrait ? 24 : 28;

    // Sombra de pancarta
    ctx.fillStyle = 'rgba(0,0,0,0.32)';
    drawRoundedRect(ctx, -bw / 2 + 3, -bh / 2 + 4, bw, bh, 7);
    ctx.fill();

    // Cuerpo de pancarta estilo arcade
    ctx.fillStyle = idx === 0 ? '#ffffff' : '#fef08a';
    drawRoundedRect(ctx, -bw / 2, -bh / 2, bw, bh, 7);
    ctx.fill();
    ctx.strokeStyle = shadeHex(teamColor, -85);
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // Texto de la pancarta
    ctx.fillStyle = '#0f172a';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 0, 0.5, bw - 12);

    ctx.restore();
  });

  // Fila delantera de fans (estilo cartoon más expresivo)
  const spacingFront = isPortrait ? 46 : 62;
  const countFront = Math.max(3, Math.ceil(blockWidth / spacingFront) + 1);
  for (let i = 0; i < countFront; i += 1) {
    const seed = i * 2.31 + (side === 'left' ? 1.1 : 5.2);
    const fx = startBack + dir * (i * spacingFront + 32);
    const hop = Math.abs(Math.sin(time * (5.6 + (i % 4) * 0.5) + seed)) * 11 * jumpBoost;
    const baseY = groundY + 46 - hop;
    const headR = isPortrait ? 12 : 15;

    ctx.fillStyle = darkFillFront;
    ctx.strokeStyle = accentOutline;
    ctx.lineWidth = 1.6;

    // Torso
    ctx.beginPath();
    ctx.ellipse(fx, baseY + headR * 2.1, headR * 1.4, headR * 1.9, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Cabeza
    ctx.beginPath();
    ctx.arc(fx, baseY, headR, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Brazos vitoreando
    const wave = Math.sin(time * 9.5 + seed) * 5;
    ctx.strokeStyle = darkFillFront;
    ctx.lineWidth = isPortrait ? 6 : 8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(fx - headR * 0.9, baseY + headR * 1.15);
    ctx.lineTo(fx - headR * 1.75, baseY - headR * 0.7 + wave);
    ctx.moveTo(fx + headR * 0.9, baseY + headR * 1.15);
    ctx.lineTo(fx + headR * 1.75, baseY - headR * 0.7 - wave);
    ctx.stroke();

    // Ojos brillantes mirando hacia el centro del duelo
    ctx.fillStyle = 'rgba(255,255,255,0.82)';
    const eyeOff = dir * headR * 0.28;
    ctx.beginPath();
    ctx.arc(fx + eyeOff - 3, baseY - 1, 2.2, 0, Math.PI * 2);
    ctx.arc(fx + eyeOff + 3, baseY - 1, 2.2, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

/**
 * Dibuja los efectos de aura bajo los pies y energía de multiplicador/dominio.
 */
function drawFighterAura(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  color: string,
  effort: number,
  multiplier: number,
  isDominating: boolean,
  time: number,
): void {
  ctx.save();
  ctx.translate(x, y + 66 * scale);

  // Sombra de contacto en el suelo
  ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
  ctx.beginPath();
  ctx.ellipse(0, 0, 56 * scale, 14 * scale, 0, 0, Math.PI * 2);
  ctx.fill();

  // Aura ardiente al dominar o tener multiplicador activo
  const power = Math.min(1, effort + (isDominating ? 0.55 : 0) + (multiplier > 1 ? 0.45 : 0));
  if (power > 0.15) {
    const auraColor = isDominating ? '#fb923c' : multiplier > 1 ? '#fde047' : '#ffffff';
    const flameCount = isDominating ? 8 : 5;
    for (let i = 0; i < flameCount; i += 1) {
      const fx = Math.sin(i * 1.9 + time * 3) * 34 * scale;
      const fh = (50 + power * 85 + Math.sin(time * 9 + i * 1.4) * 18) * scale;
      const fw = (14 + power * 10) * scale;
      const grad = ctx.createLinearGradient(fx, 0, fx, -fh);
      grad.addColorStop(0, hexToRgba(auraColor, 0.55 * power));
      grad.addColorStop(0.6, hexToRgba(color, 0.25 * power));
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(fx - fw, 0);
      ctx.quadraticCurveTo(fx - fw * 0.25, -fh * 0.65, fx, -fh);
      ctx.quadraticCurveTo(fx + fw * 0.25, -fh * 0.65, fx + fw, 0);
      ctx.closePath();
      ctx.fill();
    }
  }

  ctx.restore();
}

/**
 * Dibuja al personaje principal de cada equipo frente a frente empujando la línea central
 * con las manos extendidas. Soporta los 4 temas intercambiables en caliente.
 */
export function drawPushingFighter(ctx: CanvasRenderingContext2D, params: FighterDrawParams): void {
  const {
    side,
    borderX,
    clashY,
    scale,
    teamColor,
    theme,
    footballKit,
    flagCode,
    effort,
    impactPulse,
    hurtTimer,
    multiplier,
    isDominating,
    time,
  } = params;

  const facing: 1 | -1 = side === 'left' ? 1 : -1;
  const isHurt = hurtTimer > 0;

  // Distancia del cuerpo respecto a la línea de choque (las palmas tocan exactamente borderX)
  const lunge = impactPulse * 10 * scale;
  const recoil = isHurt ? Math.sin(time * 32) * 5 * scale + 10 * scale : 0;
  const bodyCenterX = borderX - facing * (54 * scale - lunge + recoil);
  const bodyCenterY = clashY + Math.abs(Math.sin(time * (6.5 + effort * 4))) * 3.5 * scale;

  drawFighterAura(
    ctx,
    bodyCenterX,
    bodyCenterY,
    scale,
    teamColor,
    effort,
    multiplier,
    isDominating,
    time,
  );

  // Si el tema es Banderas/Países, dibujar además el asta con la bandera gigante ondeando detrás
  if (theme === 'flags') {
    ctx.save();
    const poleBaseX = bodyCenterX - facing * 14 * scale;
    const poleBaseY = bodyCenterY + 54 * scale;
    const poleTopX = bodyCenterX - facing * 56 * scale;
    const poleTopY = bodyCenterY - 94 * scale;

    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 6 * scale;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(poleBaseX, poleBaseY);
    ctx.lineTo(poleTopX, poleTopY);
    ctx.stroke();

    // Esfera dorada en la punta del asta
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.arc(poleTopX, poleTopY, 7.5 * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#92400e';
    ctx.lineWidth = 2 * scale;
    ctx.stroke();

    // Bandera ondeando hacia el lado de su territorio
    const flagW = 104 * scale;
    const flagH = 62 * scale;
    ctx.save();
    ctx.translate(poleTopX, poleTopY + 8 * scale);
    if (side === 'left') {
      ctx.scale(-1, 1);
    }
    drawWavingCountryFlag(ctx, flagCode, 0, 0, flagW, flagH, time, facing);
    ctx.restore();
    ctx.restore();
  }

  ctx.save();
  ctx.translate(bodyCenterX, bodyCenterY);
  ctx.scale(facing * scale, scale);

  // Inclinación hacia adelante haciendo fuerza contra la frontera
  const pushStrain = Math.sin(time * (9 + effort * 6)) * (0.03 + effort * 0.03);
  const leanForward = isHurt ? -0.14 : 0.16 + effort * 0.1 + impactPulse * 0.08 + pushStrain;
  ctx.rotate(leanForward);

  // Paleta específica por tema
  const skinColor =
    theme === 'football'
      ? side === 'left'
        ? '#f6cfb0'
        : '#eec09d'
      : theme === 'anime'
        ? '#fbd5b5'
        : side === 'left'
          ? '#fde2cc'
          : '#f5caa8';

  const outlineColor = '#0f172a';

  // --- CAPA ONDEANTE (Chica en tema Género o Guerrero Anime) ---
  if (theme === 'gender' && side === 'left') {
    const capeWave = Math.sin(time * 9.5) * 9;
    ctx.fillStyle = shadeHex(teamColor, 40);
    ctx.strokeStyle = outlineColor;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-10, -24);
    ctx.quadraticCurveTo(-56, -12 + capeWave, -68, 34 + capeWave * 0.7);
    ctx.quadraticCurveTo(-36, 38, -8, 18);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // --- PIERNAS PLANTADAS EMPUJANDO CONTRA EL SUELO ---
  const shortsColor =
    theme === 'football'
      ? side === 'left'
        ? footballKit === 'club'
          ? '#1e3a8a'
          : '#0f172a'
        : footballKit === 'club'
          ? '#f8fafc'
          : '#14532d'
      : theme === 'anime'
        ? side === 'left'
          ? '#ea580c'
          : '#1e293b'
        : side === 'left'
          ? '#831843'
          : '#1e3a8a';

  // Pierna trasera (apoyo fuerte hacia atrás)
  ctx.lineWidth = 3.2;
  ctx.strokeStyle = outlineColor;
  ctx.fillStyle = shortsColor;
  ctx.beginPath();
  ctx.moveTo(-12, 18);
  ctx.lineTo(-34, 48);
  ctx.lineTo(-20, 56);
  ctx.lineTo(0, 26);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Bota / zapatilla trasera
  ctx.fillStyle = '#ffffff';
  drawRoundedRect(ctx, -40, 46, 26, 15, 7);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = teamColor;
  ctx.fillRect(-36, 54, 18, 4);

  // Pierna delantera (rodilla flexionada empujando)
  ctx.fillStyle = shortsColor;
  ctx.beginPath();
  ctx.moveTo(4, 18);
  ctx.lineTo(22, 46);
  ctx.lineTo(8, 56);
  ctx.lineTo(-8, 28);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Bota / zapatilla delantera
  ctx.fillStyle = '#ffffff';
  drawRoundedRect(ctx, 4, 48, 28, 15, 7);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#facc15';
  ctx.fillRect(8, 56, 20, 4);

  // --- TORSO / CAMISETA ---
  const torsoMainColor =
    theme === 'football'
      ? side === 'left'
        ? footballKit === 'club'
          ? '#1d4ed8'
          : '#38bdf8'
        : footballKit === 'club'
          ? '#ffffff'
          : '#b91c1c'
      : theme === 'anime'
        ? side === 'left'
          ? '#f97316'
          : '#0f172a'
        : theme === 'flags'
          ? shadeHex(teamColor, 22)
          : side === 'left'
            ? '#ffffff'
            : '#0f172a';

  ctx.fillStyle = torsoMainColor;
  drawRoundedRect(ctx, -20, -26, 40, 50, 14);
  ctx.fill();

  // Detalles de camiseta por tema
  if (theme === 'football') {
    ctx.save();
    drawRoundedRect(ctx, -20, -26, 40, 50, 14);
    ctx.clip();
    if (side === 'left') {
      ctx.fillStyle = footballKit === 'club' ? '#dc2626' : '#ffffff';
      ctx.fillRect(-12, -26, 8, 50);
      ctx.fillRect(4, -26, 8, 50);
    } else if (footballKit === 'club') {
      ctx.fillStyle = '#facc15';
      ctx.fillRect(-20, -26, 40, 6);
      ctx.fillRect(-4, -26, 8, 50);
    } else {
      ctx.fillStyle = '#15803d';
      ctx.fillRect(-20, 4, 40, 20);
    }
    ctx.restore();

    // Número dorsal/pecho (#10 o #7)
    ctx.font = '900 16px "Chakra Petch", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = side === 'right' && footballKit === 'club' ? '#0f172a' : '#fef08a';
    ctx.strokeStyle = outlineColor;
    ctx.lineWidth = 3;
    const jerseyNum = side === 'left' ? '10' : '7';
    ctx.strokeText(jerseyNum, 2, -1);
    ctx.fillText(jerseyNum, 2, -1);
  } else if (theme === 'anime') {
    // Cinturón / faja marcial
    ctx.fillStyle = side === 'left' ? '#1d4ed8' : '#38bdf8';
    ctx.fillRect(-20, 8, 40, 10);
    if (side === 'left') {
      // Escudo Kanji redondo en el pecho
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(4, -8, 8, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Armadura / chaleco ninja diagonal
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-16, -22);
      ctx.lineTo(16, 12);
      ctx.stroke();
    }
  } else {
    // Franja deportiva brillante en torso (Género / Banderas)
    ctx.fillStyle = teamColor;
    ctx.fillRect(-20, -8, 40, 12);
    ctx.fillStyle = '#fde047';
    drawStar(ctx, 2, -2, 7.5, 3.2, 5);
  }

  ctx.strokeStyle = outlineColor;
  ctx.lineWidth = 3.2;
  drawRoundedRect(ctx, -20, -26, 40, 50, 14);
  ctx.stroke();

  // --- BRAZO TRASERO EXTENDIDO EMPUJANDO ---
  ctx.strokeStyle = outlineColor;
  ctx.lineWidth = 3;
  ctx.fillStyle = skinColor;
  drawRoundedRect(ctx, 4, -22, 42, 13, 6);
  ctx.fill();
  ctx.stroke();

  // --- CABEZA EXPRESIVA ---
  ctx.save();
  ctx.translate(4, -50);

  // Coleta dinámica detrás de la cabeza para Chica (Género)
  if (theme === 'gender' && side === 'left') {
    const ponyWag = Math.sin(time * 8.5) * 6;
    ctx.fillStyle = '#9d174d';
    ctx.strokeStyle = outlineColor;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-18, -8);
    ctx.quadraticCurveTo(-48, -22 + ponyWag, -54, 12 + ponyWag);
    ctx.quadraticCurveTo(-36, 16, -20, 4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Moño brillante
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.arc(-22, -8, 6.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Rostro
  ctx.fillStyle = skinColor;
  ctx.strokeStyle = outlineColor;
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.arc(0, 0, 26, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Cabello según tema
  if (theme === 'anime' && side === 'left') {
    // Cabello Super Saiyajin dorado en punta
    ctx.fillStyle = isDominating || multiplier > 1 ? '#fef08a' : '#facc15';
    ctx.beginPath();
    ctx.moveTo(-24, -4);
    ctx.lineTo(-34, -28);
    ctx.lineTo(-14, -22);
    ctx.lineTo(-10, -48);
    ctx.lineTo(4, -28);
    ctx.lineTo(22, -46);
    ctx.lineTo(18, -20);
    ctx.lineTo(34, -24);
    ctx.lineTo(22, -4);
    ctx.quadraticCurveTo(0, -16, -24, -4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (theme === 'anime' && side === 'right') {
    // Cabello Ninja oscuro + banda frontal metálica
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.moveTo(-25, -2);
    ctx.lineTo(-32, -24);
    ctx.lineTo(-12, -24);
    ctx.lineTo(-2, -40);
    ctx.lineTo(10, -24);
    ctx.lineTo(26, -34);
    ctx.lineTo(24, -4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Banda frontal ninja + cinta ondeante
    ctx.fillStyle = teamColor;
    ctx.fillRect(-25, -15, 50, 8);
    ctx.strokeRect(-25, -15, 50, 8);
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(4, -14, 15, 6);
    ctx.strokeStyle = teamColor;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-25, -11);
    ctx.quadraticCurveTo(-44, -14 + Math.sin(time * 10) * 6, -54, -2);
    ctx.stroke();
  } else if (theme === 'gender' && side === 'left') {
    // Flequillo estilizado femenino
    ctx.fillStyle = '#be185d';
    ctx.beginPath();
    ctx.arc(0, -4, 27, Math.PI * 0.92, Math.PI * 2.08);
    ctx.lineTo(16, -8);
    ctx.lineTo(4, -15);
    ctx.lineTo(-12, -6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (theme === 'football') {
    // Peinado futbolero + barba sutil para #10
    ctx.fillStyle = side === 'left' ? '#451a03' : '#1e293b';
    ctx.beginPath();
    ctx.arc(0, -5, 26, Math.PI * 0.95, Math.PI * 2.05);
    if (side === 'right') {
      ctx.lineTo(22, -24);
      ctx.lineTo(6, -32);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    if (side === 'left') {
      ctx.fillStyle = 'rgba(69, 26, 3, 0.35)';
      ctx.beginPath();
      ctx.arc(4, 9, 16, 0.15, Math.PI - 0.15);
      ctx.fill();
    }
  } else {
    // Peinado deportivo (Chico / Banderas) + banda deportiva
    ctx.fillStyle = side === 'left' ? '#1e293b' : '#0f172a';
    ctx.beginPath();
    ctx.arc(0, -5, 26, Math.PI * 0.92, Math.PI * 2.05);
    ctx.lineTo(20, -24);
    ctx.lineTo(4, -30);
    ctx.lineTo(-10, -24);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#fde047';
    ctx.fillRect(-25, -14, 50, 6);
    ctx.strokeRect(-25, -14, 50, 6);
  }

  // Ojos determinados (o apretados si recibe sabotaje)
  if (isHurt) {
    ctx.strokeStyle = outlineColor;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(4, -5);
    ctx.lineTo(13, 0);
    ctx.lineTo(4, 5);
    ctx.stroke();
  } else {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(10, -1, 7, 8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = outlineColor;
    ctx.lineWidth = 2.2;
    ctx.stroke();

    ctx.fillStyle = theme === 'anime' && side === 'left' ? '#06b6d4' : '#0f172a';
    ctx.beginPath();
    ctx.arc(13, -1, 3.6, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(14.5, -2.5, 1.5, 0, Math.PI * 2);
    ctx.fill();

    // Ceja intensa de esfuerzo
    ctx.strokeStyle = outlineColor;
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(2, -12);
    ctx.lineTo(18, -7);
    ctx.stroke();
  }

  // Boca de esfuerzo / grito de batalla
  ctx.fillStyle = '#991b1b';
  ctx.strokeStyle = outlineColor;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.ellipse(12, 13, 7, isHurt ? 6 : 4.5 + effort * 3, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(7, 10, 10, 3);

  // Gotas de sudor cuando está siendo empujado hacia atrás
  if (isHurt || scale < 0.92) {
    const dropY = -12 + ((time * 40) % 18);
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.arc(-14, dropY, 4, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();

  // --- BRAZO DELANTERO Y GUANTE / PALMA EMPUJANDO CONTRA LA FRONTERA ---
  ctx.fillStyle = skinColor;
  ctx.strokeStyle = outlineColor;
  ctx.lineWidth = 3.2;
  drawRoundedRect(ctx, 2, -12, 46, 15, 7);
  ctx.fill();
  ctx.stroke();

  // Muñequera
  ctx.fillStyle = '#fde047';
  ctx.fillRect(32, -13, 9, 17);
  ctx.strokeRect(32, -13, 9, 17);

  // Palma / guante presionando directamente la línea central
  ctx.fillStyle = '#ffffff';
  drawRoundedRect(ctx, 41, -19, 15, 29, 7);
  ctx.fill();
  ctx.stroke();

  ctx.restore();
}
