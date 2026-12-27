import * as THREE from 'three';

function finalizeCanvasTex(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/** High-res "WANTED — VARRETH — 1,000,000,000 GOLD" parchment poster. */
export function makeWantedVarrethTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 680;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#ead8b2';
  ctx.fillRect(0, 0, 512, 680);
  ctx.strokeStyle = '#5a3a22';
  ctx.lineWidth = 14;
  ctx.strokeRect(20, 20, 472, 640);
  ctx.lineWidth = 4;
  ctx.strokeRect(34, 34, 444, 612);

  // Scary crimson Demon King silhouette portrait
  ctx.fillStyle = '#2a0f18';
  ctx.fillRect(68, 128, 376, 326);
  ctx.fillStyle = '#6c121e';
  ctx.beginPath();
  ctx.arc(256, 305, 130, 0, Math.PI * 2);
  ctx.fill();
  // Horns
  ctx.fillStyle = '#111014';
  ctx.beginPath();
  ctx.moveTo(160, 240); ctx.lineTo(108, 135); ctx.lineTo(192, 206); ctx.closePath(); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(352, 240); ctx.lineTo(404, 135); ctx.lineTo(320, 206); ctx.closePath(); ctx.fill();
  // Head & silver hair spikes
  ctx.fillStyle = '#dde4f2';
  ctx.beginPath();
  ctx.moveTo(148, 220); ctx.lineTo(175, 152); ctx.lineTo(220, 185);
  ctx.lineTo(256, 140); ctx.lineTo(292, 185); ctx.lineTo(337, 152);
  ctx.lineTo(364, 220); ctx.lineTo(340, 290); ctx.lineTo(172, 290);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#1b141a';
  ctx.fillRect(178, 242, 156, 132);
  // Blazing red eyes + jagged grin
  ctx.fillStyle = '#ff2222';
  ctx.beginPath(); ctx.moveTo(196, 282); ctx.lineTo(240, 296); ctx.lineTo(198, 306); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(316, 282); ctx.lineTo(272, 296); ctx.lineTo(314, 306); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#ff4444';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(205, 344); ctx.lineTo(228, 358); ctx.lineTo(256, 342); ctx.lineTo(284, 358); ctx.lineTo(307, 344);
  ctx.stroke();

  ctx.fillStyle = '#2d1a12';
  ctx.font = 'bold 68px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('WANTED', 256, 108);
  ctx.fillStyle = '#8b161b';
  ctx.font = 'bold 58px Georgia, serif';
  ctx.fillText('VARRETH', 256, 522);
  ctx.fillStyle = '#2d1a12';
  ctx.font = 'bold 42px Georgia, serif';
  ctx.fillText('1,000,000,000', 256, 582);
  ctx.font = 'bold 34px Georgia, serif';
  ctx.fillStyle = '#9c6c18';
  ctx.fillText('GOLD', 256, 622);
  return finalizeCanvasTex(c);
}

/** Hilarious crude stick-face "BAD MAN — 40 goats" poster. */
export function makeWantedBadManTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 420;
  c.height = 560;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#f2e6c8';
  ctx.fillRect(0, 0, 420, 560);
  ctx.strokeStyle = '#4a3520';
  ctx.lineWidth = 8;
  ctx.strokeRect(18, 18, 384, 524);
  ctx.fillStyle = '#2e1d10';
  ctx.font = 'bold 50px Comic Sans MS, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('WANTED', 210, 86);
  ctx.strokeStyle = '#181412';
  ctx.lineWidth = 9;
  ctx.beginPath(); ctx.arc(210, 240, 96, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = '#181412';
  ctx.beginPath(); ctx.arc(176, 222, 12, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(244, 222, 12, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.moveTo(162, 198); ctx.lineTo(192, 210); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(258, 198); ctx.lineTo(228, 210); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(170, 276); ctx.quadraticCurveTo(210, 250, 250, 278); ctx.stroke();
  ctx.fillStyle = '#2e1d10';
  ctx.font = 'bold 46px Comic Sans MS, sans-serif';
  ctx.fillText('BAD MAN', 210, 412);
  ctx.fillStyle = '#75461b';
  ctx.font = 'bold 44px Comic Sans MS, sans-serif';
  ctx.fillText('40 goats', 210, 482);
  return finalizeCanvasTex(c);
}

/** Sunburst Hero Orion poster for Lucas's bedroom wall. */
export function makeOrionPosterTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 680;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(256, 250, 40, 256, 250, 420);
  grad.addColorStop(0, '#fff29c');
  grad.addColorStop(0.55, '#4fb36b');
  grad.addColorStop(1, '#1d5e3a');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 680);
  // Sunburst rays
  ctx.fillStyle = 'rgba(255,244,160,0.28)';
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(256, 280);
    ctx.lineTo(256 + Math.cos(a) * 520, 280 + Math.sin(a) * 520);
    ctx.lineTo(256 + Math.cos(a + 0.2) * 520, 280 + Math.sin(a + 0.2) * 520);
    ctx.closePath(); ctx.fill();
  }
  // Golden hero silhouette holding radiant sword straight up
  ctx.fillStyle = '#f2c144';
  ctx.fillRect(242, 72, 28, 220); // blade
  ctx.fillStyle = '#fff9d6';
  ctx.fillRect(251, 82, 10, 198);
  ctx.fillStyle = '#d49a28';
  ctx.fillRect(204, 282, 104, 18); // crossguard
  ctx.fillStyle = '#f8d26a';
  ctx.beginPath(); ctx.arc(256, 360, 52, 0, Math.PI * 2); ctx.fill(); // head
  ctx.fillRect(194, 412, 124, 152); // golden armor
  ctx.strokeStyle = '#ffdf78';
  ctx.lineWidth = 14;
  ctx.strokeRect(16, 16, 480, 648);
  ctx.fillStyle = '#fffdf0';
  ctx.font = 'bold 84px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.shadowColor = '#174024';
  ctx.shadowBlur = 12;
  ctx.fillText('ORION', 256, 622);
  return finalizeCanvasTex(c);
}

/** Green & gold "ORION" metal lunchbox front art. */
export function makeOrionLunchboxTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 360;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#257c4b';
  ctx.fillRect(0, 0, 512, 360);
  ctx.strokeStyle = '#f2c94c';
  ctx.lineWidth = 18;
  ctx.strokeRect(16, 16, 480, 328);
  ctx.fillStyle = '#ffe580';
  ctx.font = 'bold 88px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('ORION', 256, 200);
  ctx.font = 'bold 30px Georgia, serif';
  ctx.fillText('HERO OF LIGHT', 256, 258);
  return finalizeCanvasTex(c);
}

/** Royal Magic Academy entrance exam parchment flyer. */
export function makeAcademyFlyerTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 660;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#f6ebd0';
  ctx.fillRect(0, 0, 512, 660);
  ctx.strokeStyle = '#26684f';
  ctx.lineWidth = 12;
  ctx.strokeRect(20, 20, 472, 620);
  ctx.fillStyle = '#1e543e';
  ctx.font = 'bold 38px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('ROYAL MAGIC', 256, 108);
  ctx.fillText('ACADEMY', 256, 158);
  ctx.fillStyle = '#b58420';
  ctx.fillRect(76, 184, 360, 8);
  ctx.fillStyle = '#2a221c';
  ctx.font = 'bold 34px Georgia, serif';
  ctx.fillText('ENTRANCE EXAM', 256, 252);
  ctx.fillStyle = '#385e4c';
  ctx.font = 'italic 30px Georgia, serif';
  ctx.fillText('Be a hero like Orion!', 256, 368);
  ctx.fillStyle = '#735a42';
  ctx.font = '24px Georgia, serif';
  ctx.fillText('(bring a wand', 256, 488);
  ctx.fillText('and a snack)', 256, 522);
  ctx.fillStyle = '#d4a63a';
  ctx.beginPath(); ctx.arc(256, 588, 28, 0, Math.PI * 2); ctx.fill();
  return finalizeCanvasTex(c);
}

/** Wooden doorframe height-growth notch chart. */
export function makeHeightChartTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 768;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#6e4930';
  ctx.fillRect(0, 0, 256, 768);
  ctx.strokeStyle = '#3f2616';
  ctx.lineWidth = 6;
  const marks = [
    [680, 'AGE 2'], [590, 'AGE 5'], [500, 'AGE 7'],
    [390, 'AGE 10'], [280, 'AGE 13'], [170, 'AGE 17'],
  ] as const;
  ctx.font = 'bold 26px Georgia, serif';
  ctx.fillStyle = '#f4e0bc';
  for (const [y, label] of marks) {
    ctx.beginPath(); ctx.moveTo(20, y); ctx.lineTo(118, y); ctx.stroke();
    ctx.fillText(label, 126, y + 8);
  }
  return finalizeCanvasTex(c);
}

/** Black-and-white spotted cow hide CanvasTexture. */
export function makeCowHideTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#f5f2eb';
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = '#1f1d22';
  for (const [x, y, rx, ry] of [
    [64, 70, 52, 42], [186, 154, 58, 48], [108, 210, 44, 34], [210, 48, 36, 30],
  ]) {
    ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0.3, 0, Math.PI * 2); ctx.fill();
  }
  return finalizeCanvasTex(c);
}

/** Cratered white Moon surface texture. */
export function makeMoonSurfaceTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#d4d6dc';
  ctx.fillRect(0, 0, 512, 512);
  for (const [x, y, r] of [
    [110, 120, 48], [290, 96, 32], [380, 260, 62], [160, 340, 54],
    [80, 430, 28], [320, 410, 40], [230, 220, 22], [440, 110, 35],
  ]) {
    ctx.fillStyle = '#b4b8c2';
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#9aa0ac';
    ctx.beginPath(); ctx.arc(x + 6, y + 6, r * 0.72, 0, Math.PI * 2); ctx.fill();
  }
  return finalizeCanvasTex(c);
}

/** Stone target emerald & gold sun emblem texture. */
export function makeStoneTargetTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#2e6b54';
  ctx.fillRect(0, 0, 512, 512);
  ctx.strokeStyle = '#e5be54';
  ctx.lineWidth = 22;
  ctx.beginPath(); ctx.arc(256, 256, 218, 0, Math.PI * 2); ctx.stroke();
  ctx.lineWidth = 14;
  ctx.beginPath(); ctx.arc(256, 256, 146, 0, Math.PI * 2); ctx.stroke();
  ctx.lineWidth = 10;
  ctx.beginPath(); ctx.arc(256, 256, 78, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = '#f2cf62';
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(256 + Math.cos(a) * 86, 256 + Math.sin(a) * 86);
    ctx.lineTo(256 + Math.cos(a + 0.16) * 204, 256 + Math.sin(a + 0.16) * 204);
    ctx.lineTo(256 + Math.cos(a - 0.16) * 204, 256 + Math.sin(a - 0.16) * 204);
    ctx.closePath(); ctx.fill();
  }
  ctx.fillStyle = '#fff5b8';
  ctx.beginPath(); ctx.arc(256, 256, 44, 0, Math.PI * 2); ctx.fill();
  return finalizeCanvasTex(c);
}
