import * as THREE from 'three';

export interface PresentationScreenController {
  texture: THREE.CanvasTexture;
  update: (opts: {
    talkName: string;
    stageLabel: string;
    isRecording: boolean;
    isDarkMode: boolean;
  }) => void;
  dispose: () => void;
}

export function createWoodFloorTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#5c3c24';
  ctx.fillRect(0, 0, 512, 512);

  const plankHeight = 64;
  for (let y = 0; y < 512; y += plankHeight) {
    const shade = ((y / plankHeight) % 3) * 7 - 7;
    ctx.fillStyle = `rgb(${94 + shade}, ${62 + shade}, ${38 + Math.round(shade * 0.6)})`;
    ctx.fillRect(0, y, 512, plankHeight - 2);

    // Subtle wood grain lines
    ctx.strokeStyle = 'rgba(38, 22, 12, 0.22)';
    ctx.lineWidth = 1;
    for (let g = 0; g < 10; g++) {
      const gy = y + 4 + g * 5.6;
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.bezierCurveTo(160, gy + (g % 2 === 0 ? 2 : -2), 340, gy - 1.5, 512, gy);
      ctx.stroke();
    }

    // Plank seam
    ctx.fillStyle = 'rgba(22, 12, 6, 0.55)';
    ctx.fillRect(0, y + plankHeight - 2, 512, 2);

    const jointX = ((y / plankHeight) * 173 + 80) % 512;
    ctx.fillRect(jointX, y, 2, plankHeight);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(4, 4);
  texture.anisotropy = maxAnisotropy;
  return texture;
}

export function createAcousticWallTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  // Dark acoustic felt backing
  ctx.fillStyle = '#1b1918';
  ctx.fillRect(0, 0, 512, 512);

  // Vertical architectural oak slats
  const slatPitch = 32;
  for (let x = 0; x < 512; x += slatPitch) {
    const grad = ctx.createLinearGradient(x, 0, x + 20, 0);
    grad.addColorStop(0, '#6a482d');
    grad.addColorStop(0.5, '#825938');
    grad.addColorStop(1, '#573922');
    ctx.fillStyle = grad;
    ctx.fillRect(x + 4, 0, 20, 512);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(3, 1);
  texture.anisotropy = maxAnisotropy;
  return texture;
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(128, 128, 12, 128, 128, 124);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.65)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.25)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function createPresentationScreenController(
  maxAnisotropy: number
): PresentationScreenController {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = maxAnisotropy;

  const update = ({
    talkName,
    stageLabel,
    isRecording,
    isDarkMode,
  }: {
    talkName: string;
    stageLabel: string;
    isRecording: boolean;
    isDarkMode: boolean;
  }) => {
    const bgGrad = ctx.createLinearGradient(0, 0, 1024, 512);
    if (isDarkMode) {
      bgGrad.addColorStop(0, '#0f172a');
      bgGrad.addColorStop(1, '#1e1b4b');
    } else {
      bgGrad.addColorStop(0, '#f8fafc');
      bgGrad.addColorStop(1, '#eef2ff');
    }
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, 1024, 512);

    // Subtle geometric slide grid lines
    ctx.strokeStyle = isDarkMode ? 'rgba(129, 140, 248, 0.12)' : 'rgba(79, 70, 229, 0.08)';
    ctx.lineWidth = 1;
    for (let x = 64; x < 1024; x += 64) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 512);
      ctx.stroke();
    }
    for (let y = 64; y < 512; y += 64) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(1024, y);
      ctx.stroke();
    }

    // Accent bar
    ctx.fillStyle = isRecording ? '#e11d48' : '#4f46e5';
    ctx.fillRect(64, 68, 120, 8);

    // Header label
    ctx.fillStyle = isRecording
      ? '#f43f5e'
      : isDarkMode
      ? '#a5b4fc'
      : '#4338ca';
    ctx.font = 'bold 24px sans-serif';
    ctx.fillText(stageLabel.toUpperCase(), 64, 118);

    // Main Presentation Title
    ctx.fillStyle = isDarkMode ? '#f8fafc' : '#0f172a';
    ctx.font = '800 54px sans-serif';
    ctx.fillText(talkName || 'SpeakSharp Auditorium', 64, 194);

    // Subtitle
    ctx.fillStyle = isDarkMode ? '#94a3b8' : '#475569';
    ctx.font = '500 24px sans-serif';
    ctx.fillText('Live Rehearsal Stage  ·  Pace · Fillers · Vocal Clarity', 64, 244);

    // Slide visual bars on bottom half
    const barHeights = isRecording
      ? [64, 112, 86, 134, 98, 120, 74, 108, 92, 126, 78, 95]
      : [42, 68, 54, 84, 60, 76, 48, 72, 58, 80, 50, 62];
    barHeights.forEach((h, idx) => {
      const bx = 64 + idx * 74;
      const by = 436 - h;
      ctx.fillStyle = isRecording
        ? idx % 2 === 0
          ? 'rgba(244, 63, 94, 0.78)'
          : 'rgba(129, 140, 248, 0.72)'
        : idx % 2 === 0
        ? 'rgba(79, 70, 229, 0.72)'
        : 'rgba(14, 165, 233, 0.55)';
      ctx.fillRect(bx, by, 44, h);
    });

    texture.needsUpdate = true;
  };

  const dispose = () => {
    texture.dispose();
  };

  return { texture, update, dispose };
}
