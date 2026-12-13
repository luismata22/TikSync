import type {
  AnimeStyle,
  ArenaThemeId,
  CountryFlagCode,
  FootballKitStyle,
  TeamId,
} from './types';

export interface CharacterRenderState {
  team: TeamId;
  x: number;
  y: number;
  scale: number;
  color: string;
  label: string;
  theme: ArenaThemeId;
  footballKit: FootballKitStyle;
  animeStyle: AnimeStyle;
  flagCode: CountryFlagCode;
  /** 0..1 intensidad del tirón / aura activa */
  effort: number;
  /** >0 indica aturdimiento por sabotaje rival */
  stunTimer: number;
  time: number;
}

export interface RopeAnchor {
  x: number;
  y: number;
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '').trim();
  const parsed = Number.parseInt(clean.length === 6 ? clean : 'ffffff', 16);
  const r = (parsed >> 16) & 255;
  const g = (parsed >> 8) & 255;
  const b = parsed & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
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
 * Dibuja el aura de energía bajo y alrededor del personaje/bandera.
 */
function drawPowerAura(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  color: string,
  effort: number,
  time: number,
  isStunned: boolean,
): void {
  const pulse = 1 + Math.sin(time * (5 + effort * 8)) * (0.06 + effort * 0.08);
  const auraColor = isStunned ? '#facc15' : color;

  // Sombra elíptica y anillo de piso 3D
  ctx.save();
  ctx.translate(x, y + 66 * scale);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
  ctx.beginPath();
  ctx.ellipse(0, 0, 52 * scale, 15 * scale, 0, 0, Math.PI * 2);
  ctx.fill();

  const ringGrad = ctx.createRadialGradient(0, 0, 8 * scale, 0, 0, 66 * scale * pulse);
  ringGrad.addColorStop(0, hexToRgba(auraColor, 0.48 + effort * 0.35));
  ringGrad.addColorStop(0.6, hexToRgba(auraColor, 0.16 + effort * 0.2));
  ringGrad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = ringGrad;
  ctx.beginPath();
  ctx.ellipse(0, 0, 68 * scale * pulse, 22 * scale * pulse, 0, 0, Math.PI * 2);
  ctx.fill();

  // Llamaradas verticales de aura cuando hay esfuerzo alto
  if (effort > 0.12 && !isStunned) {
    const flameCount = 7;
    for (let i = 0; i < flameCount; i += 1) {
      const phase = time * 6.5 + i * 1.13;
      const fx = Math.sin(i * 2.1 + time * 2) * 34 * scale;
      const fh = (55 + effort * 95 + Math.sin(phase) * 18) * scale;
      const fw = (14 + effort * 12) * scale;
      const grad = ctx.createLinearGradient(fx, 0, fx, -fh);
      grad.addColorStop(0, hexToRgba(auraColor, 0.55 * effort));
      grad.addColorStop(0.55, hexToRgba(auraColor, 0.22 * effort));
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(fx - fw, 0);
      ctx.quadraticCurveTo(fx - fw * 0.3, -fh * 0.6, fx, -fh);
      ctx.quadraticCurveTo(fx + fw * 0.3, -fh * 0.6, fx + fw, 0);
      ctx.closePath();
      ctx.fill();
    }
  }
  ctx.restore();
}

/**
 * Dibuja efecto de aturdimiento (estrellas giratorias sobre la cabeza) tras sabotaje rival.
 */
function drawStunIndicator(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  time: number,
): void {
  ctx.save();
  ctx.translate(x, y - 82 * scale);
  for (let i = 0; i < 3; i += 1) {
    const a = time * 6.5 + (i * Math.PI * 2) / 3;
    const sx = Math.cos(a) * 28 * scale;
    const sy = Math.sin(a) * 8 * scale;
    ctx.fillStyle = i % 2 === 0 ? '#fde047' : '#fb923c';
    drawStar(ctx, sx, sy, 7 * scale, 3 * scale, 5);
  }
  ctx.restore();
}

/**
 * Renderiza el personaje Chibi estilizado (Fútbol, Género o Anime) en postura inclinada
 * tirando de la cuerda hacia su lado, y devuelve las coordenadas exactas donde sus manos sujetan la cuerda.
 */
function renderChibiFighter(
  ctx: CanvasRenderingContext2D,
  state: CharacterRenderState,
): RopeAnchor {
  const { team, x, y, scale, color, theme, footballKit, animeStyle, effort, stunTimer, time } =
    state;
  const facing = team === 1 ? 1 : -1; // Equipo 1 mira a la derecha (+1), Equipo 2 mira a la izquierda (-1)
  const isStunned = stunTimer > 0;

  // Inclinación hacia atrás para hacer fuerza tirando de la cuerda
  const tugCycle = Math.sin(time * (7 + effort * 8)) * (0.04 + effort * 0.05);
  const leanAngle = isStunned
    ? Math.sin(time * 22) * 0.18
    : -facing * (0.16 + effort * 0.14 + tugCycle);
  const bobY = isStunned ? Math.sin(time * 18) * 3 * scale : Math.abs(Math.sin(time * 6)) * 3 * scale;

  ctx.save();
  ctx.translate(x, y + bobY);
  ctx.scale(facing * scale, scale);
  ctx.rotate(leanAngle * facing);

  // --- PIERNAS Y CALZADO (postura plantada empujando contra el suelo) ---
  const pantsColor =
    theme === 'football'
      ? team === 1
        ? footballKit === 'national'
          ? '#0f172a'
          : '#1e3a8a'
        : footballKit === 'national'
          ? '#14532d'
          : '#f1f5f9'
      : theme === 'gender'
        ? team === 1
          ? '#312e81'
          : '#1e293b'
        : animeStyle === 'saiyan'
          ? team === 1
            ? '#ea580c'
            : '#1d4ed8'
          : '#1e293b';

  const shoeColor =
    theme === 'football'
      ? color
      : theme === 'anime' && animeStyle === 'saiyan' && team === 2
        ? '#f8fafc'
        : '#0f172a';

  // Pierna trasera (apoyada atrás)
  ctx.lineCap = 'round';
  ctx.strokeStyle = pantsColor;
  ctx.lineWidth = 13;
  ctx.beginPath();
  ctx.moveTo(-8, 22);
  ctx.lineTo(-22, 54);
  ctx.stroke();

  // Pierna delantera (anclada hacia adelante)
  ctx.beginPath();
  ctx.moveTo(8, 22);
  ctx.lineTo(24, 54);
  ctx.stroke();

  // Botas / tacos
  ctx.fillStyle = shoeColor;
  drawRoundedRect(ctx, -33, 50, 22, 12, 6);
  ctx.fill();
  drawRoundedRect(ctx, 14, 50, 24, 12, 6);
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // --- CAPA / BUFANDA / CINTURÓN TRASERO ANIMADO ---
  if (theme === 'anime' && animeStyle === 'ninja') {
    const wave1 = Math.sin(time * 9) * 8;
    const wave2 = Math.cos(time * 11) * 10;
    ctx.fillStyle = team === 1 ? '#dc2626' : '#2563eb';
    ctx.beginPath();
    ctx.moveTo(-14, -10);
    ctx.quadraticCurveTo(-48, -16 + wave1, -74, -2 + wave2);
    ctx.lineTo(-68, 12 + wave2);
    ctx.quadraticCurveTo(-42, 2 + wave1, -14, 4);
    ctx.closePath();
    ctx.fill();
  }

  // --- TORSO / CAMISETA / ARMADURA ---
  const torsoW = 42;
  const torsoH = 44;
  ctx.save();
  drawRoundedRect(ctx, -torsoW / 2, -16, torsoW, torsoH, 13);
  ctx.clip();

  if (theme === 'football') {
    if (team === 1) {
      if (footballKit === 'national') {
        // Argentina: franjas celestes y blancas
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(-torsoW / 2, -16, torsoW, torsoH);
        ctx.fillStyle = '#38bdf8';
        for (let sx = -20; sx <= 20; sx += 14) {
          ctx.fillRect(sx, -16, 7, torsoH);
        }
      } else {
        // Barça: franjas azulgrana
        ctx.fillStyle = '#1d4ed8';
        ctx.fillRect(-torsoW / 2, -16, torsoW, torsoH);
        ctx.fillStyle = '#be123c';
        for (let sx = -18; sx <= 18; sx += 14) {
          ctx.fillRect(sx, -16, 7, torsoH);
        }
      }
    } else if (footballKit === 'national') {
      // Portugal: carmesí con franja verde esmeralda
      ctx.fillStyle = '#b91c1c';
      ctx.fillRect(-torsoW / 2, -16, torsoW, torsoH);
      ctx.fillStyle = '#15803d';
      ctx.fillRect(-torsoW / 2, 12, torsoW, 18);
    } else {
      // Real Madrid: blanco impecable con acento dorado
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(-torsoW / 2, -16, torsoW, torsoH);
      ctx.fillStyle = '#eab308';
      ctx.fillRect(-torsoW / 2, -16, torsoW, 6);
      ctx.fillRect(-torsoW / 2, 22, torsoW, 4);
    }
  } else if (theme === 'gender') {
    const jacketGrad = ctx.createLinearGradient(0, -16, 0, 28);
    if (team === 1) {
      jacketGrad.addColorStop(0, '#ff3b8d');
      jacketGrad.addColorStop(1, '#db2777');
    } else {
      jacketGrad.addColorStop(0, '#0ea5e9');
      jacketGrad.addColorStop(1, '#1d4ed8');
    }
    ctx.fillStyle = jacketGrad;
    ctx.fillRect(-torsoW / 2, -16, torsoW, torsoH);
    // Franja central streetwear
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fillRect(-6, -16, 12, torsoH);
  } else if (animeStyle === 'saiyan') {
    if (team === 1) {
      // Gi naranja estilo Goku + camiseta azul interior
      ctx.fillStyle = '#f97316';
      ctx.fillRect(-torsoW / 2, -16, torsoW, torsoH);
      ctx.fillStyle = '#1e3a8a';
      ctx.beginPath();
      ctx.moveTo(-10, -16);
      ctx.lineTo(10, -16);
      ctx.lineTo(0, 2);
      ctx.closePath();
      ctx.fill();
      // Cinturón azul
      ctx.fillStyle = '#1d4ed8';
      ctx.fillRect(-torsoW / 2, 16, torsoW, 8);
    } else {
      // Armadura Saiyajin estilo Vegeta
      ctx.fillStyle = '#1d4ed8';
      ctx.fillRect(-torsoW / 2, -16, torsoW, torsoH);
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(-torsoW / 2, -14, torsoW, 30);
      ctx.fillStyle = '#facc15';
      ctx.fillRect(-torsoW / 2, -14, torsoW, 6);
      ctx.fillRect(-16, -2, 32, 4);
      ctx.fillRect(-16, 6, 32, 4);
    }
  } else {
    // Ninja rojo vs azul
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(-torsoW / 2, -16, torsoW, torsoH);
    ctx.fillStyle = team === 1 ? '#ef4444' : '#3b82f6';
    ctx.beginPath();
    ctx.moveTo(-18, -16);
    ctx.lineTo(18, 28);
    ctx.lineTo(8, 28);
    ctx.lineTo(-18, -4);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // Contorno del torso
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.85)';
  ctx.lineWidth = 2.5;
  drawRoundedRect(ctx, -torsoW / 2, -16, torsoW, torsoH, 13);
  ctx.stroke();

  // Dorsal en camiseta de fútbol (10 vs 7)
  if (theme === 'football') {
    ctx.save();
    // Si está volteado por facing === -1, revertir X para leer el número correctamente
    ctx.scale(facing, 1);
    ctx.font = '900 18px "Chakra Petch", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = '#0f172a';
    const jerseyNum = team === 1 ? '10' : '7';
    ctx.strokeText(jerseyNum, 0, 8);
    ctx.fillStyle = team === 2 && footballKit === 'club' ? '#1e293b' : '#ffffff';
    ctx.fillText(jerseyNum, 0, 8);
    ctx.restore();
  }

  // --- CABEZA CHIBI EXPRESIVA ---
  const skinColor = theme === 'gender' && team === 1 ? '#fde2d2' : '#f7cfa8';
  const headY = -44;
  const headR = 29;

  // Cabello trasero (coletas para Chibi Girl)
  if (theme === 'gender' && team === 1) {
    const hairBounce = Math.sin(time * 8) * 4;
    ctx.fillStyle = '#ff2e93';
    ctx.beginPath();
    ctx.ellipse(-28, headY + 4 + hairBounce, 12, 22, 0.45, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(-20, headY - 12 + hairBounce * 0.5, 10, 14, 0.25, 0, Math.PI * 2);
    ctx.fill();
  }

  // Esfera de cabeza con sombreado suave 3D
  const headGrad = ctx.createRadialGradient(8, headY - 10, 4, 0, headY, headR);
  headGrad.addColorStop(0, '#fff2e6');
  headGrad.addColorStop(0.55, skinColor);
  headGrad.addColorStop(1, '#d99e73');
  ctx.fillStyle = headGrad;
  ctx.beginPath();
  ctx.arc(0, headY, headR, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  // Máscara ninja sobre parte inferior del rostro
  if (theme === 'anime' && animeStyle === 'ninja') {
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(0, headY, headR, 0.08 * Math.PI, 0.92 * Math.PI);
    ctx.closePath();
    ctx.fill();
  }

  // Barba corta estilizada para Chibi Messi
  if (theme === 'football' && team === 1) {
    ctx.fillStyle = 'rgba(71, 45, 32, 0.85)';
    ctx.beginPath();
    ctx.arc(4, headY + 2, headR - 1, 0.22 * Math.PI, 0.72 * Math.PI);
    ctx.quadraticCurveTo(4, headY + 18, 22, headY + 14);
    ctx.closePath();
    ctx.fill();
  }

  // --- CABELLO / ESTILO POR TEMA ---
  if (theme === 'football') {
    ctx.fillStyle = team === 1 ? '#3b2417' : '#18181b';
    ctx.beginPath();
    ctx.arc(-1, headY - 4, headR + 1, Math.PI * 0.95, Math.PI * 2.02);
    if (team === 2) {
      // Peinado con tupé estilo CR7
      ctx.lineTo(24, headY - 24);
      ctx.lineTo(8, headY - 38);
      ctx.lineTo(-10, headY - 32);
    } else {
      // Flequillo estilo Messi
      ctx.lineTo(18, headY - 18);
      ctx.lineTo(2, headY - 22);
      ctx.lineTo(-14, headY - 16);
    }
    ctx.closePath();
    ctx.fill();
  } else if (theme === 'gender') {
    if (team === 1) {
      // Cabello neón rosa/fucsia + lazo/diadema
      ctx.fillStyle = '#ec4899';
      ctx.beginPath();
      ctx.arc(0, headY - 3, headR + 2, Math.PI * 0.88, Math.PI * 2.08);
      ctx.lineTo(18, headY - 14);
      ctx.lineTo(4, headY - 18);
      ctx.lineTo(-14, headY - 10);
      ctx.closePath();
      ctx.fill();
      // Diadema brillante
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, headY - 4, headR + 1, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();
    } else {
      // Cabello puntiagudo azul oscuro + banda deportiva cian
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.moveTo(-26, headY - 8);
      ctx.lineTo(-30, headY - 26);
      ctx.lineTo(-12, headY - 24);
      ctx.lineTo(-6, headY - 40);
      ctx.lineTo(8, headY - 28);
      ctx.lineTo(22, headY - 36);
      ctx.lineTo(28, headY - 12);
      ctx.closePath();
      ctx.fill();
      // Banda deportiva neón
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(-27, headY - 17, 54, 7);
    }
  } else if (animeStyle === 'saiyan') {
    // Cabello Super Saiyajin dorado (Goku) / dorado eléctrico (Vegeta)
    const ssjGrad = ctx.createLinearGradient(0, headY - 62, 0, headY - 10);
    ssjGrad.addColorStop(0, '#fef08a');
    ssjGrad.addColorStop(0.55, '#facc15');
    ssjGrad.addColorStop(1, '#eab308');
    ctx.fillStyle = ssjGrad;
    ctx.strokeStyle = '#854d0e';
    ctx.lineWidth = 2;
    ctx.beginPath();
    if (team === 1) {
      ctx.moveTo(-28, headY - 8);
      ctx.lineTo(-42, headY - 26);
      ctx.lineTo(-22, headY - 30);
      ctx.lineTo(-30, headY - 54);
      ctx.lineTo(-6, headY - 40);
      ctx.lineTo(4, headY - 64);
      ctx.lineTo(18, headY - 40);
      ctx.lineTo(34, headY - 48);
      ctx.lineTo(26, headY - 18);
      ctx.lineTo(12, headY - 12);
      ctx.lineTo(-18, headY - 12);
    } else {
      // Corona alta puntiaguda estilo Vegeta
      ctx.moveTo(-24, headY - 10);
      ctx.lineTo(-28, headY - 44);
      ctx.lineTo(-14, headY - 36);
      ctx.lineTo(-4, headY - 68);
      ctx.lineTo(10, headY - 40);
      ctx.lineTo(24, headY - 56);
      ctx.lineTo(26, headY - 14);
      ctx.lineTo(8, headY - 18);
      ctx.lineTo(-14, headY - 16);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else {
    // Ninja: capucha + banda metálica en la frente
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(0, headY - 2, headR + 2, Math.PI * 0.92, Math.PI * 2.06);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = team === 1 ? '#dc2626' : '#2563eb';
    ctx.fillRect(-28, headY - 17, 56, 9);
    ctx.fillStyle = '#cbd5e1';
    drawRoundedRect(ctx, -4, headY - 16, 22, 7, 2);
    ctx.fill();
  }

  // --- OJOS Y EXPRESIÓN COMPETITIVA ---
  const eyeX = 11;
  const eyeY = headY - 2;
  if (isStunned) {
    // Ojos en X (aturdido)
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(eyeX - 5, eyeY - 4);
    ctx.lineTo(eyeX + 5, eyeY + 4);
    ctx.moveTo(eyeX + 5, eyeY - 4);
    ctx.lineTo(eyeX - 5, eyeY + 4);
    ctx.stroke();
  } else {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(eyeX, eyeY, 6.5, 7.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Pupila brillante (verde/cian en SSJ, roja/cian en Ninja)
    ctx.fillStyle =
      theme === 'anime'
        ? animeStyle === 'saiyan'
          ? '#06b6d4'
          : team === 1
            ? '#ef4444'
            : '#38bdf8'
        : '#0f172a';
    ctx.beginPath();
    ctx.arc(eyeX + 2, eyeY, 3.6, 0, Math.PI * 2);
    ctx.fill();

    // Destello ocular
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(eyeX + 3.5, eyeY - 2.2, 1.5, 0, Math.PI * 2);
    ctx.fill();

    // Ceja decidida / intensa
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(eyeX - 7, eyeY - 10);
    ctx.lineTo(eyeX + 8, eyeY - 6);
    ctx.stroke();
  }

  // Boca (grito de esfuerzo si effort > 0.35)
  if (!(theme === 'anime' && animeStyle === 'ninja')) {
    ctx.strokeStyle = '#7c2d12';
    ctx.fillStyle = '#991b1b';
    ctx.lineWidth = 2;
    if (effort > 0.35 && !isStunned) {
      ctx.beginPath();
      ctx.ellipse(11, headY + 13, 6.5, 5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(10, headY + 11, 5.5, 0.1 * Math.PI, 0.85 * Math.PI);
      ctx.stroke();
    }
  }

  // --- BRAZOS EXTENDIDOS TIRANDO DE LA CUERDA ---
  const handLocalX = 34;
  const handLocalY = 2;
  ctx.strokeStyle =
    theme === 'football'
      ? skinColor
      : theme === 'anime' && animeStyle === 'saiyan' && team === 2
        ? '#f8fafc'
        : color;
  ctx.lineWidth = 11;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-2, -4);
  ctx.lineTo(handLocalX, handLocalY);
  ctx.stroke();

  // Puño agarrando la cuerda
  ctx.fillStyle = theme === 'anime' && animeStyle === 'saiyan' && team === 2 ? '#f8fafc' : skinColor;
  ctx.beginPath();
  ctx.arc(handLocalX, handLocalY, 8.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Calcular posición global exacta de la mano usando la transformación aplicada
  const cos = Math.cos(leanAngle * facing);
  const sin = Math.sin(leanAngle * facing);
  const rx = handLocalX * cos - handLocalY * sin;
  const ry = handLocalX * sin + handLocalY * cos;
  const anchorX = x + rx * facing * scale;
  const anchorY = y + bobY + ry * scale;

  ctx.restore();

  if (isStunned) {
    drawStunIndicator(ctx, x, y, scale, time);
  }

  return { x: anchorX, y: anchorY };
}

/**
 * Dibuja una bandera nacional ondeando en tela 3D procedural con escudo / estrellas.
 */
function drawCountryFlagCloth(
  ctx: CanvasRenderingContext2D,
  flagCode: CountryFlagCode,
  w: number,
  h: number,
  time: number,
  effort: number,
  facing: number,
): void {
  const slices = 22;
  const sliceW = w / slices;
  const waveSpeed = 5.2 + effort * 6;
  const waveAmp = 5.5 + effort * 5.5;

  for (let i = 0; i < slices; i += 1) {
    const t0 = i / slices;
    const t1 = (i + 1) / slices;
    const x0 = i * sliceW * facing;
    const x1 = (i + 1) * sliceW * facing;

    const dy0 = Math.sin(t0 * 5.2 - time * waveSpeed) * waveAmp * t0;
    const dy1 = Math.sin(t1 * 5.2 - time * waveSpeed) * waveAmp * t1;
    const shade = Math.cos(t0 * 5.2 - time * waveSpeed) * 0.14 * t0;

    const drawBand = (yFrac0: number, yFrac1: number, fill: string): void => {
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.moveTo(x0, dy0 + h * yFrac0);
      ctx.lineTo(x1, dy1 + h * yFrac0);
      ctx.lineTo(x1, dy1 + h * yFrac1);
      ctx.lineTo(x0, dy0 + h * yFrac1);
      ctx.closePath();
      ctx.fill();
    };

    if (flagCode === 'VE') {
      drawBand(0, 1 / 3, '#facc15');
      drawBand(1 / 3, 2 / 3, '#1d4ed8');
      drawBand(2 / 3, 1, '#dc2626');
    } else if (flagCode === 'CO') {
      drawBand(0, 0.5, '#facc15');
      drawBand(0.5, 0.75, '#1d4ed8');
      drawBand(0.75, 1, '#dc2626');
    } else if (flagCode === 'AR') {
      drawBand(0, 1 / 3, '#38bdf8');
      drawBand(1 / 3, 2 / 3, '#f8fafc');
      drawBand(2 / 3, 1, '#38bdf8');
    } else if (flagCode === 'BR') {
      drawBand(0, 1, '#16a34a');
    } else if (flagCode === 'MX') {
      const col = t0 < 1 / 3 ? '#15803d' : t0 < 2 / 3 ? '#f8fafc' : '#dc2626';
      drawBand(0, 1, col);
    } else {
      // España
      drawBand(0, 0.25, '#dc2626');
      drawBand(0.25, 0.75, '#facc15');
      drawBand(0.75, 1, '#dc2626');
    }

    // Sombreado dinámico de pliegue de tela
    if (shade !== 0) {
      ctx.fillStyle =
        shade > 0 ? `rgba(255,255,255,${shade.toFixed(3)})` : `rgba(0,0,0,${(-shade).toFixed(3)})`;
      ctx.beginPath();
      ctx.moveTo(x0, dy0);
      ctx.lineTo(x1, dy1);
      ctx.lineTo(x1, dy1 + h);
      ctx.lineTo(x0, dy0 + h);
      ctx.closePath();
      ctx.fill();
    }
  }

  // Emblema / escudo central animado con la onda de la tela
  const centerDy = Math.sin(0.5 * 5.2 - time * waveSpeed) * waveAmp * 0.5;
  const cx = w * 0.5 * facing;
  const cy = h * 0.5 + centerDy;

  ctx.save();
  if (flagCode === 'VE') {
    // Arco de 8 estrellas blancas en la franja azul
    ctx.fillStyle = '#ffffff';
    for (let s = 0; s < 8; s += 1) {
      const a = Math.PI + ((s + 0.5) / 8) * Math.PI;
      const sx = cx + Math.cos(a) * (w * 0.2);
      const sy = cy + h * 0.09 + Math.sin(a) * (h * 0.14);
      drawStar(ctx, sx, sy, 3.3, 1.5, 5);
    }
  } else if (flagCode === 'AR') {
    // Sol de Mayo dorado
    ctx.fillStyle = '#eab308';
    ctx.beginPath();
    ctx.arc(cx, cy, h * 0.13, 0, Math.PI * 2);
    ctx.fill();
    for (let r = 0; r < 12; r += 1) {
      const ang = (r * Math.PI * 2) / 12;
      ctx.strokeStyle = '#ca8a04';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(ang) * (h * 0.13), cy + Math.sin(ang) * (h * 0.13));
      ctx.lineTo(cx + Math.cos(ang) * (h * 0.21), cy + Math.sin(ang) * (h * 0.21));
      ctx.stroke();
    }
  } else if (flagCode === 'BR') {
    // Rombo amarillo + globo azul + banda blanca
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.moveTo(cx, cy - h * 0.36);
    ctx.lineTo(cx + w * 0.34, cy);
    ctx.lineTo(cx, cy + h * 0.36);
    ctx.lineTo(cx - w * 0.34, cy);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#1e3a8a';
    ctx.beginPath();
    ctx.arc(cx, cy, h * 0.22, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.arc(cx, cy + h * 0.18, h * 0.26, Math.PI * 1.25, Math.PI * 1.75);
    ctx.stroke();
  } else if (flagCode === 'MX') {
    // Escudo dorado del águila en la franja blanca
    ctx.fillStyle = '#92400e';
    ctx.beginPath();
    ctx.arc(cx, cy, h * 0.16, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#15803d';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(cx, cy + 2, h * 0.18, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();
  } else if (flagCode === 'ES') {
    // Escudo real desplazado hacia el asta
    const shieldX = w * 0.33 * facing;
    const shieldDy = Math.sin(0.33 * 5.2 - time * waveSpeed) * waveAmp * 0.33;
    ctx.fillStyle = '#b91c1c';
    ctx.strokeStyle = '#ca8a04';
    ctx.lineWidth = 2.2;
    drawRoundedRect(ctx, shieldX - 9, h * 0.36 + shieldDy, 18, 22, 5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#facc15';
    ctx.fillRect(shieldX - 7, h * 0.29 + shieldDy, 14, 5);
  } else if (flagCode === 'CO') {
    // Escudo estilizado en el centro
    ctx.fillStyle = '#1e3a8a';
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, h * 0.14, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#facc15';
    drawStar(ctx, cx, cy, h * 0.08, h * 0.035, 5);
  }
  ctx.restore();
}

/**
 * Renderiza el tema Banderas / Países: asta metálica con escudo nacional y bandera gigante ondeando.
 */
function renderFlagPoleUnit(
  ctx: CanvasRenderingContext2D,
  state: CharacterRenderState,
): RopeAnchor {
  const { team, x, y, scale, color, flagCode, effort, stunTimer, time } = state;
  const facing = team === 1 ? 1 : -1;
  const isStunned = stunTimer > 0;
  const bend = isStunned
    ? Math.sin(time * 22) * 0.12
    : -facing * (0.06 + effort * 0.11 + Math.sin(time * 6) * 0.02);

  ctx.save();
  ctx.translate(x, y + 62 * scale);
  ctx.rotate(bend);
  ctx.scale(scale, scale);

  // Pedestal metálico luminoso
  const baseGrad = ctx.createLinearGradient(-34, -14, 34, 8);
  baseGrad.addColorStop(0, '#334155');
  baseGrad.addColorStop(0.5, '#64748b');
  baseGrad.addColorStop(1, '#1e293b');
  ctx.fillStyle = baseGrad;
  drawRoundedRect(ctx, -34, -14, 68, 20, 8);
  ctx.fill();
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.4;
  ctx.stroke();

  // Asta alta con reflejo cromado
  const poleH = 166;
  const poleGrad = ctx.createLinearGradient(-5, 0, 5, 0);
  poleGrad.addColorStop(0, '#64748b');
  poleGrad.addColorStop(0.4, '#f8fafc');
  poleGrad.addColorStop(1, '#334155');
  ctx.fillStyle = poleGrad;
  drawRoundedRect(ctx, -4.5, -poleH, 9, poleH - 8, 4);
  ctx.fill();

  // Remate dorado superior
  ctx.fillStyle = '#facc15';
  ctx.beginPath();
  ctx.arc(0, -poleH - 6, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#854d0e';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Bandera gigante ondeando hacia el lado exterior (para no tapar la cuerda ni el balón)
  ctx.save();
  ctx.translate(0, -poleH + 8);
  // Ondeando hacia afuera del centro para máxima legibilidad
  drawCountryFlagCloth(ctx, flagCode, 118, 76, time, effort, -facing);
  ctx.restore();

  // Escudo insignia del país en el pedestal
  ctx.fillStyle = '#0f172a';
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(0, -42, 20, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 13px "Chakra Petch", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(flagCode, 0, -41);

  // Anillo de anclaje de la cuerda de energía
  const anchorLocalX = 6 * facing;
  const anchorLocalY = -68;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(anchorLocalX, anchorLocalY, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.restore();

  const cos = Math.cos(bend);
  const sin = Math.sin(bend);
  const ax = anchorLocalX * scale;
  const ay = anchorLocalY * scale;
  const anchorX = x + (ax * cos - ay * sin);
  const anchorY = y + 62 * scale + (ax * sin + ay * cos);

  if (isStunned) {
    drawStunIndicator(ctx, x, y - 34 * scale, scale, time);
  }

  return { x: anchorX, y: anchorY };
}

/**
 * Punto de entrada principal para dibujar un contendiente (personaje o bandera) y su aura.
 */
export function renderArenaContender(
  ctx: CanvasRenderingContext2D,
  state: CharacterRenderState,
): RopeAnchor {
  drawPowerAura(
    ctx,
    state.x,
    state.y,
    state.scale,
    state.color,
    state.effort,
    state.time,
    state.stunTimer > 0,
  );

  if (state.theme === 'flags') {
    return renderFlagPoleUnit(ctx, state);
  }
  return renderChibiFighter(ctx, state);
}

/**
 * Dibuja el balón/esfera de energía central suspendido en la cuerda de fuerza.
 */
export function renderCenterSphere(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  theme: ArenaThemeId,
  team1Color: string,
  team2Color: string,
  ballNormalized: number,
  spinAngle: number,
  energyBoost: number,
  time: number,
): void {
  const dominantColor =
    ballNormalized < -0.06 ? team1Color : ballNormalized > 0.06 ? team2Color : '#facc15';

  ctx.save();
  ctx.translate(x, y);

  // Halo energético exterior pulsante
  const glowR = radius * (2.15 + energyBoost * 0.75 + Math.sin(time * 8) * 0.12);
  const halo = ctx.createRadialGradient(0, 0, radius * 0.4, 0, 0, glowR);
  halo.addColorStop(0, 'rgba(255,255,255,0.85)');
  halo.addColorStop(0.32, hexToRgba(dominantColor, 0.72));
  halo.addColorStop(0.7, hexToRgba(dominantColor, 0.2));
  halo.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(0, 0, glowR, 0, Math.PI * 2);
  ctx.fill();

  // Anillos orbitales de energía alrededor de la esfera
  ctx.save();
  ctx.rotate(time * 2.2);
  ctx.strokeStyle = hexToRgba(team1Color, 0.72);
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.ellipse(0, 0, radius * 1.48, radius * 0.56, 0.4, 0, Math.PI * 2);
  ctx.stroke();

  ctx.rotate(-time * 4.1);
  ctx.strokeStyle = hexToRgba(team2Color, 0.72);
  ctx.beginPath();
  ctx.ellipse(0, 0, radius * 1.48, radius * 0.56, -0.4, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  if (theme === 'football') {
    // Balón de fútbol 3D rotando con paneles pentagonales
    const ballGrad = ctx.createRadialGradient(-radius * 0.3, -radius * 0.32, radius * 0.1, 0, 0, radius);
    ballGrad.addColorStop(0, '#ffffff');
    ballGrad.addColorStop(0.68, '#e2e8f0');
    ballGrad.addColorStop(1, '#64748b');
    ctx.fillStyle = ballGrad;
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.clip();
    ctx.rotate(spinAngle);

    ctx.fillStyle = '#0f172a';
    // Pentágono central
    drawStar(ctx, 0, 0, radius * 0.36, radius * 0.3, 5);
    // 5 pentágonos periféricos
    for (let i = 0; i < 5; i += 1) {
      const a = (i * Math.PI * 2) / 5;
      const px = Math.cos(a) * radius * 0.92;
      const py = Math.sin(a) * radius * 0.92;
      drawStar(ctx, px, py, radius * 0.34, radius * 0.28, 5);
      ctx.strokeStyle = 'rgba(15,23,42,0.45)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * radius * 0.3, Math.sin(a) * radius * 0.3);
      ctx.lineTo(px, py);
      ctx.stroke();
    }
    ctx.restore();

    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.stroke();
  } else {
    // Esfera de energía plasma brillante (Género, Banderas, Anime)
    const coreGrad = ctx.createRadialGradient(
      -radius * 0.28,
      -radius * 0.28,
      radius * 0.08,
      0,
      0,
      radius,
    );
    coreGrad.addColorStop(0, '#ffffff');
    coreGrad.addColorStop(0.38, dominantColor);
    coreGrad.addColorStop(0.82, '#0f172a');
    coreGrad.addColorStop(1, dominantColor);
    ctx.fillStyle = coreGrad;
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fill();

    // Rayos de plasma internos
    ctx.save();
    ctx.rotate(spinAngle * 0.8);
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 4; i += 1) {
      const a = (i * Math.PI) / 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * radius * 0.2, Math.sin(a) * radius * 0.2);
      ctx.quadraticCurveTo(
        Math.cos(a + 0.4) * radius * 0.55,
        Math.sin(a + 0.4) * radius * 0.55,
        Math.cos(a) * radius * 0.88,
        Math.sin(a) * radius * 0.88,
      );
      ctx.stroke();
    }
    ctx.restore();

    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.restore();
}
