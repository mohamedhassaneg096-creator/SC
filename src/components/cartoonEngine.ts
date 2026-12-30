import type {
  CameraMotion,
  ChatMessageMock,
  ReferenceProfile,
  ShotScene,
  WordTimestamp,
} from '../types/studio';
import { findActiveSceneAtTime, findActiveWordIndex } from '../utils/studioLogic';

const INK = '#151922';

function easeOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - c, 3);
}

function easeOutBack(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(c - 1, 3) + c1 * Math.pow(c - 1, 2);
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function getCameraTransform(
  motion: CameraMotion,
  progress: number,
  w: number,
  h: number
): { scale: number; tx: number; ty: number } {
  const p = easeOutCubic(progress);
  switch (motion) {
    case 'zoom_in':
      return { scale: 1 + p * 0.085, tx: 0, ty: -p * 6 };
    case 'zoom_out':
      return { scale: 1.09 - p * 0.09, tx: 0, ty: (1 - p) * -6 };
    case 'pan_left':
      return { scale: 1.06, tx: (0.5 - p) * w * 0.03, ty: 0 };
    case 'pan_right':
      return { scale: 1.06, tx: (p - 0.5) * w * 0.03, ty: 0 };
    case 'shake_pop': {
      const pop = progress < 0.2 ? easeOutBack(progress / 0.2) : 1;
      const shake = progress < 0.35 ? Math.sin(progress * 55) * (1 - progress / 0.35) * 6 : 0;
      return { scale: 0.96 + pop * 0.08, tx: shake, ty: shake * 0.5 };
    }
    default:
      return { scale: 1, tx: 0, ty: 0 };
  }
}

function getEnvelopeEnergy(envelope: number[], timeMs: number, totalMs: number): number {
  if (!envelope || envelope.length === 0 || totalMs <= 0) {
    return 0.45 + Math.abs(Math.sin(timeMs * 0.015)) * 0.4;
  }
  const idx = Math.min(
    envelope.length - 1,
    Math.max(0, Math.floor((timeMs / totalMs) * envelope.length))
  );
  return envelope[idx] ?? 0.35;
}

/**
 * Draws a crisp flat-2D cartoon character with thick dark ink outlines.
 */
function drawCharacter(
  ctx: CanvasRenderingContext2D,
  opts: {
    x: number;
    y: number;
    scale: number;
    variant: 'faisal' | 'nora' | 'boss' | 'coworker_m' | 'coworker_f';
    timeSec: number;
    speaking: boolean;
    mood?: 'shocked' | 'happy' | 'laughing' | 'neutral' | 'angry';
    holdingPhone?: boolean;
    waving?: boolean;
  }
) {
  const { x, y, scale, variant, timeSec, speaking, mood = 'neutral', holdingPhone, waving } = opts;
  ctx.save();
  ctx.translate(x, y);
  const bob = Math.sin(timeSec * (speaking ? 7 : 2.6)) * (speaking ? 3.2 : 1.8);
  ctx.scale(scale, scale);
  ctx.translate(0, bob);

  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3.5;

  const skin =
    variant === 'boss'
      ? '#c9936a'
      : variant === 'nora'
        ? '#e8b994'
        : variant === 'coworker_f'
          ? '#eabfa0'
          : '#d8a47c';

  // Torso
  if (variant === 'faisal') {
    // Charcoal zip hoodie
    roundRect(ctx, -46, 52, 92, 130, 26);
    ctx.fillStyle = '#2c3645';
    ctx.fill();
    ctx.stroke();

    // Inner grey tee
    roundRect(ctx, -18, 52, 36, 128, 8);
    ctx.fillStyle = '#64748b';
    ctx.fill();
    ctx.stroke();

    // Teal lanyard & ID badge
    ctx.strokeStyle = '#14b8a6';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(-16, 56);
    ctx.lineTo(0, 120);
    ctx.lineTo(16, 56);
    ctx.stroke();

    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.5;
    roundRect(ctx, -15, 118, 30, 38, 5);
    ctx.fillStyle = '#f8fafc';
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#0d9488';
    ctx.fillRect(-10, 124, 20, 8);

    // Arms
    roundRect(ctx, -64, 58, 26, 90, 14);
    ctx.fillStyle = '#2c3645';
    ctx.fill();
    ctx.stroke();

    roundRect(ctx, 38, 58, 26, 90, 14);
    ctx.fillStyle = '#2c3645';
    ctx.fill();
    ctx.stroke();

    // Hand holding phone
    if (holdingPhone) {
      ctx.save();
      ctx.translate(4, 120);
      roundRect(ctx, 18, -28, 26, 46, 6);
      ctx.fillStyle = '#1e293b';
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(21, -22, 20, 34);
      ctx.restore();
    }
    // Hands
    ctx.fillStyle = skin;
    ctx.beginPath();
    ctx.arc(-50, 148, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(holdingPhone ? 24 : 50, holdingPhone ? 126 : 148, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (variant === 'nora') {
    // Vibrant orange varsity jacket over white shirt
    roundRect(ctx, -46, 52, 92, 130, 26);
    ctx.fillStyle = '#ea580c';
    ctx.fill();
    ctx.stroke();

    roundRect(ctx, -18, 52, 36, 128, 4);
    ctx.fillStyle = '#f8fafc';
    ctx.fill();
    ctx.stroke();

    // Jacket stripes
    ctx.strokeStyle = '#fef3c7';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-42, 170);
    ctx.lineTo(42, 170);
    ctx.stroke();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3.5;

    // Raised waving arm
    ctx.save();
    const waveAngle = waving ? -0.6 + Math.sin(timeSec * 8) * 0.22 : 0.15;
    ctx.translate(-42, 68);
    ctx.rotate(waveAngle);
    roundRect(ctx, -20, -76, 26, 86, 14);
    ctx.fillStyle = '#ea580c';
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = skin;
    ctx.beginPath();
    ctx.arc(-7, -80, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Other arm on hip/face
    ctx.save();
    ctx.translate(42, 68);
    ctx.rotate(waving ? -0.45 : -0.1);
    roundRect(ctx, -6, 0, 24, 78, 12);
    ctx.fillStyle = '#ea580c';
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = skin;
    ctx.beginPath();
    ctx.arc(6, 80, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  } else if (variant === 'boss') {
    // Charcoal tailored suit, crisp shirt, red tie
    roundRect(ctx, -56, 54, 112, 120, 26);
    ctx.fillStyle = '#1f2937';
    ctx.fill();
    ctx.stroke();

    // Shirt triangle
    ctx.beginPath();
    ctx.moveTo(-22, 54);
    ctx.lineTo(22, 54);
    ctx.lineTo(0, 125);
    ctx.closePath();
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.stroke();

    // Red tie
    ctx.beginPath();
    ctx.moveTo(-8, 60);
    ctx.lineTo(8, 60);
    ctx.lineTo(11, 118);
    ctx.lineTo(0, 134);
    ctx.lineTo(-11, 118);
    ctx.closePath();
    ctx.fillStyle = '#dc2626';
    ctx.fill();
    ctx.stroke();

    // Gold pocket square
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(26, 98, 16, 8);
  } else {
    // Coworkers
    roundRect(ctx, -36, 54, 72, 110, 20);
    ctx.fillStyle = variant === 'coworker_f' ? '#334155' : '#059669';
    ctx.fill();
    ctx.stroke();
  }

  // Neck
  roundRect(ctx, -12, 34, 24, 26, 6);
  ctx.fillStyle = skin;
  ctx.fill();
  ctx.stroke();

  // Head
  const headTilt = speaking ? Math.sin(timeSec * 6.5) * 0.04 : Math.sin(timeSec * 1.8) * 0.015;
  ctx.save();
  ctx.translate(0, -10);
  ctx.rotate(headTilt);

  // Back hair for Nora / female coworker
  if (variant === 'nora' || variant === 'coworker_f') {
    roundRect(ctx, -46, -54, 92, 110, 42);
    ctx.fillStyle = variant === 'nora' ? '#7c4a2d' : '#1e293b';
    ctx.fill();
    ctx.stroke();
  }

  // Ears
  ctx.fillStyle = skin;
  ctx.beginPath();
  ctx.arc(-44, 2, 11, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(44, 2, 11, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Face oval
  roundRect(ctx, -42, -52, 84, 98, 40);
  ctx.fillStyle = skin;
  ctx.fill();
  ctx.stroke();

  // Hair front
  if (variant === 'faisal') {
    ctx.beginPath();
    ctx.moveTo(-45, -14);
    ctx.quadraticCurveTo(-48, -68, 0, -68);
    ctx.quadraticCurveTo(48, -68, 45, -14);
    ctx.quadraticCurveTo(22, -40, -10, -30);
    ctx.quadraticCurveTo(-30, -38, -45, -14);
    ctx.closePath();
    ctx.fillStyle = '#3b281c';
    ctx.fill();
    ctx.stroke();
  } else if (variant === 'nora') {
    ctx.beginPath();
    ctx.arc(0, -28, 44, Math.PI, 0);
    ctx.lineTo(44, -22);
    ctx.quadraticCurveTo(0, -40, -44, -22);
    ctx.closePath();
    ctx.fillStyle = '#8b5435';
    ctx.fill();
    ctx.stroke();
    // High ponytail
    ctx.beginPath();
    ctx.ellipse(0, -64, 22, 14, -0.2, 0, Math.PI * 2);
    ctx.fillStyle = '#7c4a2d';
    ctx.fill();
    ctx.stroke();
  } else if (variant === 'boss') {
    // Slick silver-grey hair + goatee
    ctx.beginPath();
    ctx.moveTo(-44, -18);
    ctx.quadraticCurveTo(-42, -66, 0, -66);
    ctx.quadraticCurveTo(44, -66, 44, -18);
    ctx.quadraticCurveTo(18, -38, -44, -18);
    ctx.closePath();
    ctx.fillStyle = '#6b7280';
    ctx.fill();
    ctx.stroke();

    // Goatee beard
    ctx.fillStyle = '#4b5563';
    ctx.beginPath();
    ctx.arc(0, 32, 18, 0, Math.PI);
    ctx.fill();
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.arc(0, -22, 42, Math.PI, 0);
    ctx.closePath();
    ctx.fillStyle = '#292524';
    ctx.fill();
    ctx.stroke();
  }

  // Eyes (blinking every ~3.2s)
  const blink = (timeSec % 3.2) > 3.07;
  if (variant === 'boss') {
    // Gold-rimmed aviator sunglasses
    ctx.fillStyle = '#1e293b';
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 4;
    roundRect(ctx, -35, -18, 30, 22, 8);
    ctx.fill();
    ctx.stroke();
    roundRect(ctx, 5, -18, 30, 22, 8);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-5, -9);
    ctx.lineTo(5, -9);
    ctx.stroke();
    // Specular glint
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.7)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-28, -14);
    ctx.lineTo(-18, -2);
    ctx.moveTo(12, -14);
    ctx.lineTo(22, -2);
    ctx.stroke();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3.5;
  } else if (blink) {
    ctx.strokeStyle = INK;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-25, -6);
    ctx.lineTo(-11, -6);
    ctx.moveTo(11, -6);
    ctx.lineTo(25, -6);
    ctx.stroke();
  } else {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(-18, -6, 10, 12, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(18, -6, 10, 12, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#111827';
    ctx.beginPath();
    ctx.arc(-17, -6, 5.2, 0, Math.PI * 2);
    ctx.arc(19, -6, 5.2, 0, Math.PI * 2);
    ctx.fill();

    // Eye catchlight
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(-15, -9, 2, 0, Math.PI * 2);
    ctx.arc(21, -9, 2, 0, Math.PI * 2);
    ctx.fill();
  }

  // Eyebrows
  ctx.strokeStyle = INK;
  ctx.lineWidth = 4.5;
  const browLift = mood === 'shocked' ? -7 : mood === 'laughing' ? -4 : 0;
  ctx.beginPath();
  ctx.moveTo(-28, -22 + browLift);
  ctx.lineTo(-8, -20 + browLift);
  ctx.moveTo(8, -20 + browLift);
  ctx.lineTo(28, -22 + browLift);
  ctx.stroke();

  // Nose
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(0, -1);
  ctx.quadraticCurveTo(5, 8, -2, 11);
  ctx.stroke();

  // Mouth (lip-sync + mood)
  const openAmt = speaking ? 6 + Math.abs(Math.sin(timeSec * 18)) * 10 : mood === 'laughing' ? 12 : 0;
  if (mood === 'laughing' || (speaking && mood === 'happy')) {
    ctx.fillStyle = '#7f1d1d';
    ctx.beginPath();
    ctx.arc(0, 20, 16, 0, Math.PI);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(-13, 20, 26, 6);
  } else if (openAmt > 3) {
    ctx.fillStyle = '#7f1d1d';
    ctx.beginPath();
    ctx.ellipse(0, 24, 12, Math.max(4, openAmt * 0.7), 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(-8, 19, 16, 4);
  } else if (mood === 'shocked') {
    ctx.fillStyle = '#7f1d1d';
    ctx.beginPath();
    ctx.ellipse(0, 25, 8, 9, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.arc(0, 19, 10, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();
  }

  ctx.restore(); // end head
  ctx.restore();
}

/**
 * Scene 1: Sunlit Arabic cartoon bedroom (Nora & Faisal)
 */
function renderBedroomScene(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  progress: number,
  timeSec: number,
  scene: ShotScene
) {
  // Warm cream wall
  ctx.fillStyle = '#f4ebd4';
  ctx.fillRect(0, 0, w, h);

  // Subtle wall wainscoting
  ctx.fillStyle = '#e7d9bc';
  ctx.fillRect(0, h * 0.56, w, h * 0.24);

  // Window with sunlit city skyline on left
  ctx.save();
  roundRect(ctx, w * 0.05, h * 0.08, w * 0.26, h * 0.44, 10);
  ctx.fillStyle = '#cbe7f8';
  ctx.fill();
  ctx.clip();
  // Sky gradient
  const skyGrad = ctx.createLinearGradient(0, h * 0.08, 0, h * 0.52);
  skyGrad.addColorStop(0, '#9bd2f0');
  skyGrad.addColorStop(1, '#fff3cd');
  ctx.fillStyle = skyGrad;
  ctx.fillRect(w * 0.05, h * 0.08, w * 0.26, h * 0.44);
  // Skyline buildings
  ctx.fillStyle = '#a7b6c4';
  ctx.fillRect(w * 0.08, h * 0.28, w * 0.05, h * 0.25);
  ctx.fillStyle = '#8b9cad';
  ctx.fillRect(w * 0.14, h * 0.2, w * 0.06, h * 0.34);
  ctx.fillStyle = '#c1cdd8';
  ctx.fillRect(w * 0.22, h * 0.26, w * 0.07, h * 0.28);
  ctx.restore();

  // Window frame
  ctx.strokeStyle = INK;
  ctx.lineWidth = 4;
  roundRect(ctx, w * 0.05, h * 0.08, w * 0.26, h * 0.44, 10);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(w * 0.18, h * 0.08);
  ctx.lineTo(w * 0.18, h * 0.52);
  ctx.stroke();

  // Wood floor
  ctx.fillStyle = '#b98b5b';
  ctx.fillRect(0, h * 0.72, w, h * 0.28);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, h * 0.72);
  ctx.lineTo(w, h * 0.72);
  ctx.stroke();

  // Wooden desk on left
  roundRect(ctx, w * 0.04, h * 0.56, w * 0.34, h * 0.2, 8);
  ctx.fillStyle = '#d49a57';
  ctx.fill();
  ctx.stroke();
  // Desk lamp
  ctx.fillStyle = '#f59e0b';
  ctx.beginPath();
  ctx.moveTo(w * 0.09, h * 0.42);
  ctx.lineTo(w * 0.14, h * 0.42);
  ctx.lineTo(w * 0.16, h * 0.48);
  ctx.lineTo(w * 0.07, h * 0.48);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(w * 0.115, h * 0.48);
  ctx.lineTo(w * 0.115, h * 0.56);
  ctx.stroke();
  // Warm glow
  const glow = ctx.createRadialGradient(w * 0.115, h * 0.5, 4, w * 0.115, h * 0.5, 95);
  glow.addColorStop(0, 'rgba(251, 191, 36, 0.38)');
  glow.addColorStop(1, 'rgba(251, 191, 36, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(w * 0.02, h * 0.36, 210, 180);

  // Bed on right side
  roundRect(ctx, w * 0.42, h * 0.32, w * 0.42, h * 0.3, 18);
  ctx.fillStyle = '#8b633c';
  ctx.fill();
  ctx.stroke();
  roundRect(ctx, w * 0.435, h * 0.35, w * 0.39, h * 0.22, 12);
  ctx.fillStyle = '#cbd5e1';
  ctx.fill();
  ctx.stroke();
  // White pillows
  roundRect(ctx, w * 0.45, h * 0.47, w * 0.16, h * 0.1, 14);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.stroke();
  roundRect(ctx, w * 0.63, h * 0.47, w * 0.16, h * 0.1, 14);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.stroke();
  // Blanket
  roundRect(ctx, w * 0.41, h * 0.55, w * 0.45, h * 0.22, 14);
  ctx.fillStyle = '#f8fafc';
  ctx.fill();
  ctx.stroke();

  // Shopping bags on bed (reference match!)
  const bags = [
    { x: w * 0.69, color: '#f97316', h: 72 },
    { x: w * 0.74, color: '#ec4899', h: 66 },
    { x: w * 0.785, color: '#3b82f6', h: 60 },
  ];
  bags.forEach((b) => {
    roundRect(ctx, b.x, h * 0.64 - b.h * 0.5, 46, b.h, 6);
    ctx.fillStyle = b.color;
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(b.x + 23, h * 0.64 - b.h * 0.5, 10, Math.PI, 0);
    ctx.stroke();
  });

  // Door on far right
  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(w * 0.89, h * 0.16, w * 0.09, h * 0.56);
  ctx.strokeRect(w * 0.89, h * 0.16, w * 0.09, h * 0.56);

  // Characters
  const noraSpeaking = scene.speaker.includes('نورة');
  drawCharacter(ctx, {
    x: w * 0.27,
    y: h * 0.5 + (progress > 0.4 ? -8 : 0),
    scale: 1.08,
    variant: 'faisal',
    timeSec,
    speaking: !noraSpeaking,
    mood: scene.characterMood === 'shocked' ? 'shocked' : 'neutral',
    holdingPhone: true,
  });

  drawCharacter(ctx, {
    x: w * 0.58,
    y: h * 0.44,
    scale: 1.24,
    variant: 'nora',
    timeSec,
    speaking: noraSpeaking || true,
    mood: 'shocked',
    waving: true,
  });
}

/**
 * Draws the scrolling WhatsApp group chat UI inside a phone frame.
 */
function drawWhatsAppPhoneContent(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  progress: number,
  timeSec: number,
  messages: ChatMessageMock[],
  unreadCount: number
) {
  ctx.save();
  roundRect(ctx, x, y, w, h, 26);
  ctx.clip();

  // Warm WhatsApp chat wallpaper
  ctx.fillStyle = '#efeae2';
  ctx.fillRect(x, y, w, h);

  // Header
  ctx.fillStyle = '#075e54';
  ctx.fillRect(x, y, w, 62);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 20px Cairo, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText('قروب الدوام', x + w - 58, y + 32);
  ctx.font = '12px "IBM Plex Sans Arabic", sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.82)';
  ctx.fillText('أبو راشد، خالد، ريم، سعد، منى، ماجد، أنت', x + w - 58, y + 51);

  // Group avatar circle
  ctx.fillStyle = '#10b981';
  ctx.beginPath();
  ctx.arc(x + w - 30, y + 32, 18, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 14px Cairo, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('ق', x + w - 30, y + 37);

  // Scrollable message area
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y + 62, w, h - 62);
  ctx.clip();

  const totalScroll = Math.max(0, messages.length * 76 - (h - 140));
  const scrollY = easeOutCubic(progress) * totalScroll;
  let cy = y + 82 - scrollY;

  messages.forEach((m, i) => {
    if (m.systemLeave) {
      const pillW = w * 0.56;
      const pillX = x + (w - pillW) / 2;
      roundRect(ctx, pillX, cy, pillW, 32, 10);
      ctx.fillStyle = '#fef3c7';
      ctx.fill();
      ctx.strokeStyle = 'rgba(217, 119, 6, 0.25)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = '#78350f';
      ctx.font = 'bold 14px "IBM Plex Sans Arabic", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(m.text || 'غادر المجموعة', x + w / 2, cy + 21);
      cy += 48;
      return;
    }

    const bubbleW = w * 0.82;
    const bubbleH = m.isVoice ? 74 : 62;
    const bx = x + w - bubbleW - 16;

    roundRect(ctx, bx, cy, bubbleW, bubbleH, 12);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.08)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Sender name
    ctx.fillStyle = m.color;
    ctx.font = 'bold 14px Cairo, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(m.sender, bx + bubbleW - 16, cy + 20);

    if (m.isVoice) {
      // Avatar circle
      ctx.fillStyle = m.color;
      ctx.beginPath();
      ctx.arc(bx + bubbleW - 30, cy + 46, 15, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 13px Cairo, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(m.initial, bx + bubbleW - 30, cy + 51);

      // Play triangle cleanly separated on the left
      ctx.fillStyle = '#0f766e';
      ctx.beginPath();
      ctx.moveTo(bx + 18, cy + 36);
      ctx.lineTo(bx + 18, cy + 52);
      ctx.lineTo(bx + 32, cy + 44);
      ctx.closePath();
      ctx.fill();

      // Animated waveform bars
      const waveX = bx + 48;
      const barCount = 24;
      const waveSpan = Math.max(80, bubbleW - 114);
      for (let b = 0; b < barCount; b++) {
        const amp =
          6 +
          Math.abs(Math.sin(b * 0.65 + timeSec * 7 + i)) * 16 * (b < 14 ? 1 : 0.65);
        ctx.fillStyle = b < progress * barCount ? '#14b8a6' : '#94a3b8';
        roundRect(ctx, waveX + b * (waveSpan / barCount), cy + 43 - amp / 2, 3.2, amp, 2);
        ctx.fill();
      }

      // Duration cleanly underneath waveform with zero overlap
      ctx.fillStyle = '#64748b';
      ctx.font = '600 11px "JetBrains Mono", monospace';
      ctx.textAlign = 'left';
      ctx.fillText(m.voiceDuration || '0:12', bx + 48, cy + 65);
    } else {
      ctx.fillStyle = '#1e293b';
      ctx.font = 'bold 15px "IBM Plex Sans Arabic", sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(m.text || '', bx + bubbleW - 16, cy + 44);

      ctx.fillStyle = '#94a3b8';
      ctx.font = '10px "JetBrains Mono", monospace';
      ctx.textAlign = 'left';
      ctx.fillText(m.timeLabel || '9:16', bx + 12, cy + 52);
    }

    cy += bubbleH + 16;
  });

  ctx.restore();

  // Floating green unread badge (matches reference 27 → 33 → 40 → 47!)
  const badgeX = x + 36;
  const badgeY = y + h - 44;
  ctx.fillStyle = '#25d366';
  ctx.beginPath();
  ctx.arc(badgeX, badgeY, 20, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.fillStyle = '#052e16';
  ctx.font = 'bold 14px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText(String(unreadCount), badgeX, badgeY + 5);

  ctx.restore();
}

/**
 * Scene 2: Screen-in-screen scrolling WhatsApp group chat
 */
function renderWhatsAppScene(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  progress: number,
  timeSec: number,
  scene: ShotScene
) {
  // Dark blurred studio backdrop
  const bg = ctx.createRadialGradient(w * 0.5, h * 0.45, 60, w * 0.5, h * 0.5, w * 0.72);
  bg.addColorStop(0, '#334155');
  bg.addColorStop(1, '#090d16');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Tilted phone screen
  ctx.save();
  ctx.translate(w / 2, h * 0.47);
  ctx.rotate(-0.025 + Math.sin(progress * Math.PI) * 0.012);
  const pw = w * 0.62;
  const ph = h * 0.72;

  // Phone drop shadow
  ctx.shadowColor = 'rgba(0,0,0,0.55)';
  ctx.shadowBlur = 40;
  ctx.shadowOffsetY = 18;
  roundRect(ctx, -pw / 2 - 12, -ph / 2 - 12, pw + 24, ph + 24, 34);
  ctx.fillStyle = '#111827';
  ctx.fill();

  // Fully clear shadow state so inner chat bubbles never render ghost copies
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 0;

  ctx.strokeStyle = INK;
  ctx.lineWidth = 4;
  ctx.stroke();

  const startUnread = scene.chatUnreadStart ?? 27;
  const endUnread = scene.chatUnreadEnd ?? 47;
  const unread = Math.round(startUnread + (endUnread - startUnread) * progress);

  drawWhatsAppPhoneContent(
    ctx,
    -pw / 2,
    -ph / 2,
    pw,
    ph,
    progress,
    timeSec,
    scene.chatMessages || [
      { id: 'd1', sender: 'خالد', initial: 'خ', color: '#0f766e', text: 'شفتوا الإشعار؟ مليون دولار!', timeLabel: '9:16' },
      { id: 'd2', sender: 'سعد', initial: 'س', color: '#e11d48', isVoice: true, voiceDuration: '0:09', timeLabel: '9:16' },
      { id: 'd3', sender: 'النظام', initial: '', color: '#fef3c7', systemLeave: true, text: 'غادر خالد المجموعة', timeLabel: '' },
      { id: 'd4', sender: 'منى', initial: 'م', color: '#9333ea', text: 'لا أحد يتصل علي، أنا مليونيرة!', timeLabel: '9:16' },
      { id: 'd5', sender: 'ماجد', initial: 'م', color: '#d97706', isVoice: true, voiceDuration: '0:21', timeLabel: '9:16' },
      { id: 'd6', sender: 'النظام', initial: '', color: '#fef3c7', systemLeave: true, text: 'غادرت ريم المجموعة', timeLabel: '' },
    ],
    unread
  );
  ctx.restore();
}

/**
 * Scene 3: Diagonal split-screen hands holding two smartphones
 */
function renderSplitPhonesScene(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  progress: number,
  timeSec: number,
  scene: ShotScene
) {
  // Left half backdrop (teal-slate)
  ctx.fillStyle = '#334155';
  ctx.fillRect(0, 0, w, h);

  // Right half diagonal background
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(w * 0.56, 0);
  ctx.lineTo(w, 0);
  ctx.lineTo(w, h);
  ctx.lineTo(w * 0.44, h);
  ctx.closePath();
  ctx.fillStyle = '#1f2937';
  ctx.fill();
  ctx.restore();

  // Left phone: Bank account $1,000,000.00 + cheering cartoon guy
  ctx.save();
  ctx.translate(w * 0.28, h * 0.48);
  ctx.rotate(-0.07 + Math.sin(timeSec * 2) * 0.01);
  const pw = 236;
  const ph = 420;
  roundRect(ctx, -pw / 2 - 8, -ph / 2 - 8, pw + 16, ph + 16, 30);
  ctx.fillStyle = '#0f172a';
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 4;
  ctx.stroke();

  roundRect(ctx, -pw / 2, -ph / 2, pw, ph, 24);
  ctx.fillStyle = '#1d4ed8';
  ctx.fill();
  ctx.save();
  ctx.clip();
  const bankGrad = ctx.createLinearGradient(0, -ph / 2, 0, ph / 2);
  bankGrad.addColorStop(0, '#0f172a');
  bankGrad.addColorStop(1, '#1e3a8a');
  ctx.fillStyle = bankGrad;
  ctx.fillRect(-pw / 2, -ph / 2, pw, ph);

  // Dollar amount pill
  const pop = 0.94 + Math.min(1, progress * 2) * 0.08;
  ctx.save();
  ctx.scale(pop, pop);
  roundRect(ctx, -96, -120, 192, 62, 16);
  ctx.fillStyle = '#064e3b';
  ctx.fill();
  ctx.strokeStyle = '#34d399';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = '#a7f3d0';
  ctx.font = 'bold 26px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText(scene.highlightAmount || '$1,000,000.00', 0, -82);
  ctx.restore();

  // Mini celebrating character
  drawCharacter(ctx, {
    x: 0,
    y: 45,
    scale: 0.95,
    variant: 'coworker_m',
    timeSec,
    speaking: true,
    mood: 'laughing',
  });
  ctx.restore();
  ctx.restore();

  // Right phone: Live scrolling WhatsApp group
  ctx.save();
  ctx.translate(w * 0.72, h * 0.48);
  ctx.rotate(0.06 - Math.sin(timeSec * 2) * 0.01);
  roundRect(ctx, -pw / 2 - 8, -ph / 2 - 8, pw + 16, ph + 16, 30);
  ctx.fillStyle = '#0f172a';
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 4;
  ctx.stroke();

  drawWhatsAppPhoneContent(
    ctx,
    -pw / 2,
    -ph / 2,
    pw,
    ph,
    progress,
    timeSec,
    [
      { id: 's1', sender: 'سعد', initial: 'س', color: '#e11d48', isVoice: true, voiceDuration: '0:12', timeLabel: '9:16' },
      { id: 's2', sender: 'النظام', initial: '', color: '#fef3c7', systemLeave: true, text: 'غادر خالد المجموعة', timeLabel: '' },
      { id: 's3', sender: 'ريم', initial: 'ر', color: '#0284c7', text: 'وداعاً للراتب!', timeLabel: '9:16' },
      { id: 's4', sender: 'هند', initial: 'ه', color: '#2563eb', text: 'أنا بالمطار الحين', timeLabel: '9:16' },
    ],
    44
  );
  ctx.restore();

  // Crisp diagonal white/ink slash divider (reference signature!)
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(w * 0.56, -10);
  ctx.lineTo(w * 0.44, h + 10);
  ctx.stroke();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(w * 0.56 - 4, -10);
  ctx.lineTo(w * 0.44 - 4, h + 10);
  ctx.moveTo(w * 0.56 + 4, -10);
  ctx.lineTo(w * 0.44 + 4, h + 10);
  ctx.stroke();
}

/**
 * Scene 4: Giant Bank Balance celebration screen ("وداعاً للدوام للأبد!")
 */
function renderBankPopupScene(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  progress: number,
  timeSec: number,
  scene: ShotScene
) {
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, w, h);

  // Inner cinema frame
  const fw = w * 0.68;
  const fh = h * 0.72;
  const fx = (w - fw) / 2;
  const fy = h * 0.1;

  ctx.save();
  roundRect(ctx, fx, fy, fw, fh, 20);
  const grad = ctx.createRadialGradient(w / 2, fy + fh * 0.4, 30, w / 2, fy + fh * 0.5, fw * 0.6);
  grad.addColorStop(0, '#1d4ed8');
  grad.addColorStop(1, '#111827');
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.clip();

  // Confetti sparkles
  for (let i = 0; i < 18; i++) {
    const cx = fx + ((i * 79 + progress * 120) % fw);
    const cy = fy + ((i * 53 + Math.sin(timeSec * 3 + i) * 35 + 40) % fh);
    ctx.fillStyle = i % 3 === 0 ? '#f59e0b' : i % 3 === 1 ? '#34d399' : '#fef08a';
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(timeSec * 2 + i);
    ctx.fillRect(-5, -5, 10, 10);
    ctx.restore();
  }

  // Big cheering character
  drawCharacter(ctx, {
    x: w / 2,
    y: fy + fh * 0.52,
    scale: 1.45,
    variant: 'coworker_m',
    timeSec,
    speaking: true,
    mood: 'laughing',
  });

  // Glowing money pill at top of frame
  const amtPop = easeOutBack(Math.min(1, progress * 2.4));
  ctx.save();
  ctx.translate(w / 2, fy + 82);
  ctx.scale(amtPop, amtPop);
  roundRect(ctx, -180, -34, 360, 68, 16);
  ctx.fillStyle = '#065f46';
  ctx.fill();
  ctx.strokeStyle = '#34d399';
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.fillStyle = '#ecfdf5';
  ctx.font = 'bold 34px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText(scene.highlightAmount || '$1,000,000.00', 0, 12);
  ctx.restore();

  // Banner text inside frame
  roundRect(ctx, fx, fy + fh - 82, fw, 66, 0);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 34px Cairo, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(scene.captionSummary || 'وداعاً للدوام للأبد!', w / 2, fy + fh - 38);

  ctx.restore();
}

/**
 * Scene 5 & 6 shared exterior: Sunlit Corporate HQ ("مجموعة الراشد")
 */
function renderCorporateBackdrop(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  timeSec: number,
  buildingName: string
) {
  // Sunny sky
  const sky = ctx.createLinearGradient(0, 0, 0, h * 0.65);
  sky.addColorStop(0, '#7dd3fc');
  sky.addColorStop(1, '#e0f2fe');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  // Soft clouds
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  ctx.beginPath();
  ctx.arc(w * 0.25 + (timeSec * 8) % 60, h * 0.14, 28, 0, Math.PI * 2);
  ctx.arc(w * 0.28 + (timeSec * 8) % 60, h * 0.12, 34, 0, Math.PI * 2);
  ctx.fill();

  // Glass building facade
  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(w * 0.08, h * 0.12, w * 0.84, h * 0.68);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 4;
  ctx.strokeRect(w * 0.08, h * 0.12, w * 0.84, h * 0.68);

  // Turquoise glass windows grid
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 5; col++) {
      if (row === 1 && col >= 1 && col <= 3) continue; // entrance doors
      const wx = w * 0.1 + col * w * 0.16;
      const wy = h * 0.26 + row * h * 0.22;
      ctx.fillStyle = '#38bdf8';
      ctx.globalAlpha = 0.55;
      ctx.fillRect(wx, wy, w * 0.13, h * 0.17);
      ctx.globalAlpha = 1;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.5;
      ctx.strokeRect(wx, wy, w * 0.13, h * 0.17);
    }
  }

  // Grand entrance awning & doors
  roundRect(ctx, w * 0.26, h * 0.08, w * 0.48, h * 0.16, 12);
  ctx.fillStyle = '#e5e7eb';
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 4;
  ctx.stroke();

  // Sign text ("مجموعة الراشد")
  ctx.fillStyle = '#1e293b';
  ctx.font = 'bold 42px Cairo, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(buildingName || 'مجموعة الراشد', w / 2, h * 0.185);

  // Entrance glass doors
  ctx.fillStyle = '#bae6fd';
  ctx.fillRect(w * 0.34, h * 0.36, w * 0.32, h * 0.44);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 4;
  ctx.strokeRect(w * 0.34, h * 0.36, w * 0.32, h * 0.44);

  // Coworkers watching inside
  drawCharacter(ctx, { x: w * 0.4, y: h * 0.58, scale: 0.56, variant: 'coworker_m', timeSec, speaking: false });
  drawCharacter(ctx, { x: w * 0.5, y: h * 0.58, scale: 0.56, variant: 'coworker_f', timeSec, speaking: false });
  drawCharacter(ctx, { x: w * 0.6, y: h * 0.58, scale: 0.56, variant: 'coworker_m', timeSec, speaking: false });

  // Palm tree on left
  ctx.fillStyle = '#78350f';
  ctx.fillRect(w * 0.03, h * 0.42, 24, h * 0.38);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3;
  ctx.strokeRect(w * 0.03, h * 0.42, 24, h * 0.38);
  ctx.save();
  ctx.translate(w * 0.04, h * 0.42);
  const sway = Math.sin(timeSec * 1.8) * 0.06;
  ctx.rotate(sway);
  for (let a = -2; a <= 2; a++) {
    ctx.beginPath();
    ctx.ellipse(a * 28, -12, 46, 12, a * 0.35, 0, Math.PI * 2);
    ctx.fillStyle = '#16a34a';
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();

  // Sidewalk & road
  ctx.fillStyle = '#d6d3d1';
  ctx.fillRect(0, h * 0.78, w, h * 0.12);
  ctx.fillStyle = '#334155';
  ctx.fillRect(0, h * 0.88, w, h * 0.12);
}

function renderOfficeExteriorScene(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  _progress: number,
  timeSec: number,
  scene: ShotScene
) {
  renderCorporateBackdrop(ctx, w, h, timeSec, scene.buildingName || 'مجموعة الراشد');
  drawCharacter(ctx, {
    x: w * 0.25,
    y: h * 0.62,
    scale: 1.48,
    variant: 'faisal',
    timeSec,
    speaking: false,
    mood: 'neutral',
    holdingPhone: false,
  });
}

function renderBossCarScene(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  progress: number,
  timeSec: number,
  scene: ShotScene
) {
  renderCorporateBackdrop(ctx, w, h, timeSec, scene.buildingName || 'مجموعة الراشد');

  // Faisal shocked in background left
  drawCharacter(ctx, {
    x: w * 0.16,
    y: h * 0.62,
    scale: 1.16,
    variant: 'faisal',
    timeSec,
    speaking: false,
    mood: 'shocked',
  });

  // Luxury dark sedan sliding smoothly into frame
  const carSlide = easeOutCubic(Math.min(1, progress * 1.4));
  const carX = w * 1.15 - carSlide * w * 0.62;
  const carY = h * 0.56;

  ctx.save();
  ctx.translate(carX, carY);

  // Boss sitting inside driver window
  drawCharacter(ctx, {
    x: 20,
    y: 4,
    scale: 1.18,
    variant: 'boss',
    timeSec,
    speaking: true,
    mood: 'laughing',
  });

  // Sleek dark car body
  ctx.fillStyle = '#0f172a';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(-290, 62);
  ctx.lineTo(-220, -28);
  ctx.lineTo(130, -28);
  ctx.lineTo(250, 62);
  ctx.lineTo(310, 82);
  ctx.lineTo(310, 180);
  ctx.lineTo(-330, 180);
  ctx.lineTo(-330, 84);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Window cutout rim
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 3;
  ctx.strokeRect(-140, -14, 210, 74);

  // Re-draw boss head slightly in front of door sill
  drawCharacter(ctx, {
    x: 20,
    y: 12,
    scale: 1.1,
    variant: 'boss',
    timeSec,
    speaking: true,
    mood: 'laughing',
  });

  // Lower door panel overlay
  roundRect(ctx, -320, 68, 620, 118, 12);
  ctx.fillStyle = '#111827';
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 4;
  ctx.stroke();

  // Specular highlight stripe
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(-260, 86);
  ctx.lineTo(250, 86);
  ctx.stroke();

  // Headlight glow
  roundRect(ctx, -318, 92, 46, 22, 8);
  ctx.fillStyle = '#fef08a';
  ctx.fill();

  ctx.restore();
}

/**
 * Persistent Signature Broadcast HUD matching the reference video corners.
 */
function drawPersistentHud(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  timeMs: number,
  energy: number,
  ref: ReferenceProfile
) {
  // Top-Left Live Clock Badge ("مباشر · اليوم الأول · 09:15 ص")
  const pillX = 28;
  const pillY = 24;
  const pillW = 282;
  const pillH = 48;

  ctx.save();
  const tealGrad = ctx.createLinearGradient(pillX, pillY, pillX + pillW, pillY);
  tealGrad.addColorStop(0, ref.hudAccentColor || '#0d9488');
  tealGrad.addColorStop(1, '#14b8a6');
  roundRect(ctx, pillX, pillY, pillW, pillH, 24);
  ctx.fillStyle = tealGrad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Live red indicator dot inside HUD
  ctx.fillStyle = '#ef4444';
  ctx.beginPath();
  ctx.arc(pillX + pillW - 22, pillY + 24, 6.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 14px Cairo, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText('مباشر', pillX + pillW - 35, pillY + 29);

  ctx.font = 'bold 17px Cairo, sans-serif';
  ctx.fillText(ref.dayBadgeText || 'اليوم الأول', pillX + pillW - 88, pillY + 30);

  ctx.font = 'bold 18px "JetBrains Mono", monospace';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ecfeff';
  const extraMin = Math.floor(timeMs / 10000);
  const baseLabel = ref.startClockLabel || '09:15 ص';
  ctx.fillText(
    extraMin > 0 ? baseLabel.replace('15', String(15 + extraMin).padStart(2, '0')) : baseLabel,
    pillX + 18,
    pillY + 30
  );
  ctx.restore();

  // Bottom-Left Brand Lettermark ("لو")
  const markSize = 60;
  const mx = 28;
  const my = h - markSize - 24;
  ctx.save();
  roundRect(ctx, mx, my, markSize, markSize, 14);
  ctx.fillStyle = ref.accentColor || '#f59e0b';
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.fillStyle = INK;
  ctx.font = '900 32px Cairo, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(ref.brandMark || 'لو', mx + markSize / 2, my + 42);
  ctx.restore();

  // Top-Right Narrator Avatar Bubble + Live Audio Equalizer Bars
  const ax = w - 92;
  const ay = 94;
  const ar = 60;
  ctx.save();
  ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
  ctx.beginPath();
  ctx.arc(ax, ay, ar + 6, 0, Math.PI * 2);
  ctx.fill();

  ctx.beginPath();
  ctx.arc(ax, ay, ar, 0, Math.PI * 2);
  ctx.fillStyle = '#f59e0b';
  ctx.fill();
  ctx.save();
  ctx.clip();
  // Avatar head silhouette
  ctx.fillStyle = '#d8a47c';
  ctx.beginPath();
  ctx.arc(ax, ay + 6, 30, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3;
  ctx.stroke();
  // Hair cap
  ctx.fillStyle = '#292524';
  ctx.beginPath();
  ctx.arc(ax, ay - 6, 30, Math.PI, 0);
  ctx.fill();
  // Glasses
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3;
  ctx.strokeRect(ax - 22, ay - 2, 18, 13);
  ctx.strokeRect(ax + 4, ay - 2, 18, 13);
  // Headphones band & cups
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.arc(ax, ay + 2, 34, Math.PI * 1.05, Math.PI * 1.95);
  ctx.stroke();
  ctx.fillStyle = '#1e293b';
  roundRect(ctx, ax - 42, ay - 4, 14, 28, 6);
  ctx.fill();
  roundRect(ctx, ax + 28, ay - 4, 14, 28, 6);
  ctx.fill();
  ctx.restore();

  // Golden border ring
  ctx.strokeStyle = ref.accentColor || '#f59e0b';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(ax, ay, ar, 0, Math.PI * 2);
  ctx.stroke();

  // Narrator pill label
  roundRect(ctx, ax - 46, ay + ar - 16, 92, 28, 14);
  ctx.fillStyle = '#111827';
  ctx.fill();
  ctx.strokeStyle = ref.accentColor || '#f59e0b';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 14px Cairo, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(ref.narratorName || 'الراوي', ax, ay + ar + 3);

  // Equalizer bars driven by real audio energy
  for (let i = 0; i < 4; i++) {
    const bh = 6 + energy * 18 * (0.55 + Math.abs(Math.sin(timeMs * 0.015 + i * 1.4)) * 0.65);
    ctx.fillStyle = ref.accentColor || '#f59e0b';
    roundRect(ctx, ax - 24 + i * 14, ay + ar + 22 - bh / 2, 6, bh, 3);
    ctx.fill();
  }

  ctx.restore();
}

/**
 * Bottom-Center Sub-Second Word-Level Karaoke Caption Bar (Arabic RTL).
 */
function drawKaraokeCaptions(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  words: WordTimestamp[],
  timeMs: number,
  ref: ReferenceProfile
) {
  if (words.length === 0) return;
  const activeIdx = findActiveWordIndex(words, timeMs);
  if (activeIdx < 0) return;

  // Keep a crisp phrase window of 7 words centered around the active word
  const chunkSize = 7;
  const chunkStart = Math.floor(activeIdx / chunkSize) * chunkSize;
  const phrase = words.slice(chunkStart, chunkStart + chunkSize);
  const speaker = words[activeIdx].speaker || ref.narratorName || 'الراوي';

  ctx.save();
  ctx.font = '800 34px Cairo, sans-serif';
  ctx.textBaseline = 'middle';

  const padX = 28;
  const gap = 16;
  const widths = phrase.map((wItem) => ctx.measureText(wItem.word).width);
  const totalTextWidth =
    widths.reduce((acc, cw) => acc + cw, 0) + gap * Math.max(0, phrase.length - 1);

  const boxW = Math.min(w - 190, Math.max(360, totalTextWidth + padX * 2 + 24));
  const boxH = 74;
  const bx = (w - boxW) / 2 + 12;
  const by = h - boxH - 22;

  // Dark rounded slate capsule
  roundRect(ctx, bx, by, boxW, boxH, 16);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Floating speaker tag on top-right edge of caption box
  const tagColor = speaker.includes('نورة')
    ? '#f43f5e'
    : speaker.includes('راشد')
      ? '#0ea5e9'
      : ref.accentColor || '#f59e0b';
  const tagW = Math.max(76, speaker.length * 14 + 28);
  roundRect(ctx, bx + boxW - tagW - 18, by - 18, tagW, 28, 14);
  ctx.fillStyle = tagColor;
  ctx.fill();
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 14px Cairo, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(speaker, bx + boxW - tagW / 2 - 18, by - 4);

  // Render RTL words with exact sub-second golden highlight on the spoken word
  ctx.font = '800 32px Cairo, sans-serif';
  let cursorX = bx + boxW - padX - Math.max(0, (boxW - padX * 2 - totalTextWidth) / 2);

  phrase.forEach((wItem, localIdx) => {
    const globalIdx = chunkStart + localIdx;
    const isActive = globalIdx === activeIdx;
    const wordW = ctx.measureText(wItem.word).width;
    const centerX = cursorX - wordW / 2;
    const centerY = by + boxH / 2 + 1;

    if (isActive) {
      const elapsed = Math.max(0, timeMs - wItem.startMs);
      const pop = elapsed < 120 ? 1 + easeOutBack(elapsed / 120) * 0.08 : 1.04;
      ctx.save();
      ctx.translate(centerX, centerY);
      ctx.scale(pop, pop);
      roundRect(ctx, -wordW / 2 - 10, -24, wordW + 20, 48, 10);
      ctx.fillStyle = ref.accentColor || '#f59e0b';
      ctx.fill();
      ctx.fillStyle = '#0f172a';
      ctx.textAlign = 'center';
      ctx.fillText(wItem.word, 0, 1);
      ctx.restore();
    } else {
      ctx.fillStyle = globalIdx < activeIdx ? '#f8fafc' : 'rgba(241, 245, 249, 0.72)';
      ctx.textAlign = 'center';
      ctx.fillText(wItem.word, centerX, centerY);
    }

    cursorX -= wordW + gap;
  });

  ctx.restore();
}

export interface RenderFrameParams {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  timeMs: number;
  totalDurationMs: number;
  scenes: ShotScene[];
  words: WordTimestamp[];
  envelope: number[];
  reference: ReferenceProfile;
}

/**
 * Main deterministic 30fps frame renderer (Remotion-inspired frame composition).
 */
export function renderStudioFrame({
  ctx,
  width,
  height,
  timeMs,
  totalDurationMs,
  scenes,
  words,
  envelope,
  reference,
}: RenderFrameParams) {
  const safeDuration = Math.max(1000, totalDurationMs);
  const clampedMs = Math.max(0, Math.min(safeDuration, timeMs));
  const timeSec = clampedMs / 1000;
  const activeScene = findActiveSceneAtTime(scenes, clampedMs);

  ctx.clearRect(0, 0, width, height);

  if (!activeScene) {
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 28px Cairo, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('أضف نصاً أو صوتاً لبناء المشاهد', width / 2, height / 2);
    return;
  }

  const sceneDur = Math.max(250, activeScene.endMs - activeScene.startMs);
  const progress = Math.max(0, Math.min(1, (clampedMs - activeScene.startMs) / sceneDur));
  const cam = getCameraTransform(activeScene.cameraMotion, progress, width, height);

  ctx.save();
  ctx.translate(width / 2 + cam.tx, height / 2 + cam.ty);
  ctx.scale(cam.scale, cam.scale);
  ctx.translate(-width / 2, -height / 2);

  switch (activeScene.template) {
    case 'bedroom_dialogue':
      renderBedroomScene(ctx, width, height, progress, timeSec, activeScene);
      break;
    case 'whatsapp_scroll':
      renderWhatsAppScene(ctx, width, height, progress, timeSec, activeScene);
      break;
    case 'split_phones':
      renderSplitPhonesScene(ctx, width, height, progress, timeSec, activeScene);
      break;
    case 'bank_popup':
      renderBankPopupScene(ctx, width, height, progress, timeSec, activeScene);
      break;
    case 'office_exterior':
      renderOfficeExteriorScene(ctx, width, height, progress, timeSec, activeScene);
      break;
    case 'boss_car':
      renderBossCarScene(ctx, width, height, progress, timeSec, activeScene);
      break;
  }

  ctx.restore();

  // Subtle top vignette for crisp HUD contrast
  const vig = ctx.createLinearGradient(0, 0, 0, 140);
  vig.addColorStop(0, 'rgba(11, 15, 23, 0.35)');
  vig.addColorStop(1, 'rgba(11, 15, 23, 0)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, width, 140);

  const energy = getEnvelopeEnergy(envelope, clampedMs, safeDuration);
  drawPersistentHud(ctx, width, height, clampedMs, energy, reference);
  drawKaraokeCaptions(ctx, width, height, words, clampedMs, reference);

  // Brief punchy cut flash at scene transition
  if (progress < 0.045 && activeScene.startMs > 0) {
    ctx.fillStyle = `rgba(255, 255, 255, ${(1 - progress / 0.045) * 0.22})`;
    ctx.fillRect(0, 0, width, height);
  }
}
