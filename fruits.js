/* High-definition 3D glossy cartoon fruit sprites matching reference-level2.jpg.
 * Each painter renders on a 160x160 offscreen canvas centered at (80, 80).
 */
var FRUITS = [
  { id: "strawberry", name: "草莓", physR: 31, paint: paintStrawberry },
  { id: "peach", name: "桃子", physR: 33, paint: paintPeach },
  { id: "blueberry", name: "蓝莓", physR: 31.5, paint: paintBlueberry },
  { id: "mangosteen", name: "山竹", physR: 31, paint: paintMangosteen },
  { id: "orange", name: "橘子", physR: 31, paint: paintOrange },
  { id: "persimmon", name: "柿子", physR: 31, paint: paintPersimmon },
  { id: "watermelon", name: "西瓜", physR: 31.5, paint: paintWatermelon },
  { id: "pear", name: "梨", physR: 29.5, paint: paintPear },
  { id: "banana", name: "香蕉", physR: 28.5, paint: paintBanana },
  { id: "dragonfruit", name: "火龙果", physR: 31.5, paint: paintDragonfruit },
  { id: "melon", name: "哈密瓜", physR: 31, paint: paintMelon },
  { id: "waxapple", name: "莲雾", physR: 30, paint: paintWaxapple },
  { id: "pomegranate", name: "石榴", physR: 31, paint: paintPomegranate },
  { id: "kiwi", name: "猕猴桃", physR: 30, paint: paintKiwi },
];

function ensureRoundRect(ctx) {
  if (!ctx) return;
  ctx.roundRect = function (x, y, w, h, r) {
    const raw = Array.isArray(r) ? r[0] : r;
    const rad = Math.max(0, Math.min(typeof raw === "number" ? raw : 0, Math.min(w, h) / 2));
    this.moveTo(x + rad, y);
    this.arcTo(x + w, y, x + w, y + h, rad);
    this.arcTo(x + w, y + h, x, y + h, rad);
    this.arcTo(x, y + h, x, y, rad);
    this.arcTo(x, y, x + w, y, rad);
    this.closePath();
  };
}

function createOffscreenCanvas(w, h) {
  const api = typeof wx !== "undefined" ? wx : typeof tt !== "undefined" ? tt : null;
  if (api && typeof api.createCanvas === "function") {
    const c = api.createCanvas();
    c.width = w;
    c.height = h;
    return c;
  }
  if (typeof document !== "undefined" && typeof document.createElement === "function") {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    return c;
  }
  throw new Error("No canvas factory available");
}

function createPlatformImage() {
  const api = typeof wx !== "undefined" ? wx : typeof tt !== "undefined" ? tt : null;
  if (api && typeof api.createImage === "function") {
    return api.createImage();
  }
  if (typeof Image !== "undefined") {
    return new Image();
  }
  return null;
}

function sprite(paint) {
  const c = createOffscreenCanvas(160, 160);
  const ctx = c.getContext("2d");
  ensureRoundRect(ctx);
  ctx.translate(80, 80);
  paint(ctx);
  return c;
}

function strokeAndFill(ctx, fillStyle, strokeStyle, lineWidth = 6.5) {
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.fillStyle = fillStyle;
  ctx.fill();
  ctx.lineWidth = lineWidth;
  ctx.strokeStyle = strokeStyle;
  ctx.stroke();
}

function glossOval(ctx, x, y, rx, ry, rot = -0.5, alpha = 0.72) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.fillStyle = `rgba(255,255,255,${alpha})`;
  ctx.beginPath();
  ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/* 0. 草莓 Strawberry — tilted heart-conical, glossy red, recessed golden seeds, 4-leaf green calyx */
function paintStrawberry(ctx) {
  ctx.save();
  ctx.rotate(-0.28);

  // Body path
  ctx.beginPath();
  ctx.moveTo(0, -44);
  ctx.bezierCurveTo(38, -44, 52, -14, 42, 18);
  ctx.bezierCurveTo(32, 44, 14, 56, 0, 58);
  ctx.bezierCurveTo(-14, 56, -32, 44, -42, 18);
  ctx.bezierCurveTo(-52, -14, -38, -44, 0, -44);
  ctx.closePath();

  const g = ctx.createRadialGradient(-14, -18, 6, 4, 8, 62);
  g.addColorStop(0, "#ff766b");
  g.addColorStop(0.45, "#f32b24");
  g.addColorStop(0.85, "#c61114");
  g.addColorStop(1, "#98080c");
  strokeAndFill(ctx, g, "#640c09", 6.5);

  // Rim highlight along bottom-left
  ctx.save();
  ctx.clip();
  ctx.strokeStyle = "rgba(255,190,180,0.55)";
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(0, 6, 44, 0.3, 2.7);
  ctx.stroke();
  ctx.restore();

  // Golden recessed seeds
  const seeds = [
    [-22, -12], [0, -14], [22, -12],
    [-27, 6], [-9, 5], [10, 5], [27, 6],
    [-18, 24], [0, 24], [18, 24],
    [-8, 41], [9, 41],
  ];
  seeds.forEach(([sx, sy]) => {
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(sx * 0.012);
    ctx.fillStyle = "#a30d10";
    ctx.beginPath();
    ctx.ellipse(0, 1, 4.3, 6.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffd84d";
    ctx.strokeStyle = "#b05a0b";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.ellipse(0, 0, 3.1, 4.8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  });

  glossOval(ctx, -18, -22, 11, 5.5, -0.55, 0.68);

  // Green calyx leaves + short stem
  const leaves = [
    [-26, -38, -0.45, 18, 8],
    [-9, -43, -0.15, 17, 8.5],
    [10, -43, 0.18, 17, 8.5],
    [26, -38, 0.48, 18, 8],
  ];
  leaves.forEach(([lx, ly, rot, rx, ry]) => {
    ctx.save();
    ctx.translate(lx, ly);
    ctx.rotate(rot);
    const lg = ctx.createLinearGradient(0, -ry, 0, ry);
    lg.addColorStop(0, "#8be236");
    lg.addColorStop(1, "#2f8c16");
    ctx.beginPath();
    ctx.moveTo(-rx, 0);
    ctx.quadraticCurveTo(0, -ry * 1.35, rx, 0);
    ctx.quadraticCurveTo(0, ry * 1.25, -rx, 0);
    ctx.closePath();
    strokeAndFill(ctx, lg, "#1b550b", 4.5);
    ctx.restore();
  });

  // Stem
  ctx.beginPath();
  ctx.moveTo(-3, -44);
  ctx.quadraticCurveTo(-5, -56, 4, -58);
  ctx.lineWidth = 7;
  ctx.strokeStyle = "#1b550b";
  ctx.stroke();
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = "#76cf2a";
  ctx.stroke();

  ctx.restore();
}

/* 1. 桃子 Peach — plump creamy pink-coral heart with central cleft, brown stem, single bright leaf */
function paintPeach(ctx) {
  ctx.save();
  ctx.rotate(0.08);

  ctx.beginPath();
  ctx.moveTo(0, -42);
  ctx.bezierCurveTo(36, -54, 58, -18, 50, 18);
  ctx.bezierCurveTo(42, 45, 16, 54, 0, 57);
  ctx.bezierCurveTo(-16, 54, -42, 45, -50, 18);
  ctx.bezierCurveTo(-58, -18, -36, -54, 0, -42);
  ctx.closePath();

  const g = ctx.createRadialGradient(-16, -16, 8, 4, 8, 64);
  g.addColorStop(0, "#fff2ee");
  g.addColorStop(0.45, "#ffc2b8");
  g.addColorStop(0.82, "#f78477");
  g.addColorStop(1, "#df5c52");
  strokeAndFill(ctx, g, "#8d372f", 6.2);

  // Soft inner cleft crease
  ctx.beginPath();
  ctx.moveTo(0, -39);
  ctx.bezierCurveTo(-16, -10, -14, 28, -2, 53);
  ctx.strokeStyle = "rgba(218, 92, 82, 0.55)";
  ctx.lineWidth = 4.5;
  ctx.stroke();

  // White rim highlight on left & right top
  glossOval(ctx, -23, -18, 15, 7, -0.7, 0.78);
  glossOval(ctx, 25, -15, 11, 5, 0.65, 0.65);

  // Woody stem
  ctx.beginPath();
  ctx.moveTo(-2, -38);
  ctx.quadraticCurveTo(2, -53, 8, -56);
  ctx.lineWidth = 10;
  ctx.strokeStyle = "#4d2312";
  ctx.stroke();
  ctx.lineWidth = 5;
  ctx.strokeStyle = "#9b5533";
  ctx.stroke();

  // Green leaf on left of stem
  ctx.save();
  ctx.translate(-18, -46);
  ctx.rotate(-0.25);
  const lg = ctx.createLinearGradient(-18, -8, 18, 8);
  lg.addColorStop(0, "#b6f453");
  lg.addColorStop(1, "#52b31f");
  ctx.beginPath();
  ctx.moveTo(16, 2);
  ctx.bezierCurveTo(6, -13, -12, -12, -22, 0);
  ctx.bezierCurveTo(-10, 12, 6, 11, 16, 2);
  ctx.closePath();
  strokeAndFill(ctx, lg, "#2c6810", 4.5);
  ctx.restore();

  ctx.restore();
}

/* 2. 蓝莓 Blueberry — plump violet-blue sphere, 5-lobed dark navy crown with golden center ring */
function paintBlueberry(ctx) {
  ctx.save();
  const g = ctx.createRadialGradient(-16, -18, 8, 0, 6, 58);
  g.addColorStop(0, "#a8cdfc");
  g.addColorStop(0.45, "#6892eb");
  g.addColorStop(0.82, "#4b64c7");
  g.addColorStop(1, "#374396");

  ctx.beginPath();
  ctx.ellipse(0, 4, 50, 47, 0, 0, Math.PI * 2);
  strokeAndFill(ctx, g, "#293275", 6.2);

  // Subtle berry texture spots
  ctx.fillStyle = "rgba(42, 52, 130, 0.35)";
  [[-26, 18, 3.5], [-10, 28, 3], [18, 25, 4], [32, 10, 3], [-32, -2, 2.5]].forEach(([x, y, r]) => {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  });

  glossOval(ctx, -22, -12, 14, 7, -0.55, 0.55);

  // Top 5-lobed crown
  ctx.save();
  ctx.translate(0, -18);
  ctx.scale(1, 0.72);
  ctx.beginPath();
  for (let i = 0; i < 5; i++) {
    const a1 = (i * Math.PI * 2) / 5 - Math.PI / 2;
    const a2 = ((i + 0.5) * Math.PI * 2) / 5 - Math.PI / 2;
    const a3 = ((i + 1) * Math.PI * 2) / 5 - Math.PI / 2;
    if (i === 0) ctx.moveTo(Math.cos(a1) * 23, Math.sin(a1) * 23);
    ctx.quadraticCurveTo(Math.cos(a2) * 11, Math.sin(a2) * 11, Math.cos(a3) * 23, Math.sin(a3) * 23);
  }
  ctx.closePath();
  strokeAndFill(ctx, "#32499d", "#18235c", 5.5);

  // Inner dark pit + golden ring
  ctx.beginPath();
  ctx.arc(0, 0, 9, 0, Math.PI * 2);
  ctx.fillStyle = "#18235c";
  ctx.fill();
  ctx.lineWidth = 3.2;
  ctx.strokeStyle = "#d99b26";
  ctx.stroke();
  ctx.restore();

  ctx.restore();
}

/* 3. 山竹 Mangosteen — rich magenta-purple round body with 4 thick rounded green calyx petals + stem */
function paintMangosteen(ctx) {
  ctx.save();
  ctx.rotate(-0.2);

  const g = ctx.createRadialGradient(-12, -4, 6, 0, 10, 56);
  g.addColorStop(0, "#f57eb6");
  g.addColorStop(0.4, "#c93179");
  g.addColorStop(0.82, "#8e174e");
  g.addColorStop(1, "#630d33");

  ctx.beginPath();
  ctx.ellipse(0, 10, 48, 44, 0, 0, Math.PI * 2);
  strokeAndFill(ctx, g, "#4a0926", 6.2);

  // Bottom pale magenta rim reflection
  ctx.strokeStyle = "rgba(255, 175, 215, 0.55)";
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.ellipse(0, 10, 42, 38, 0, 0.35, Math.PI - 0.35);
  ctx.stroke();

  glossOval(ctx, -18, 2, 11, 6.5, -0.45, 0.72);

  // Stem on top
  ctx.beginPath();
  ctx.roundRect(-6, -54, 12, 20, 5);
  strokeAndFill(ctx, "#68bd28", "#27580c", 4.8);

  // 4 rounded green calyx petals
  const petals = [
    [-22, -27, -0.55, 17, 11],
    [22, -27, 0.55, 17, 11],
    [-9, -24, -0.2, 16, 13],
    [9, -24, 0.2, 16, 13],
  ];
  petals.forEach(([px, py, rot, rx, ry]) => {
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(rot);
    const pg = ctx.createLinearGradient(0, -ry, 0, ry);
    pg.addColorStop(0, "#a8ef45");
    pg.addColorStop(1, "#4aa41b");
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    strokeAndFill(ctx, pg, "#27580c", 4.8);
    ctx.restore();
  });

  ctx.restore();
}

/* 4. 橘子 Orange — vibrant tangerine sphere with warm gradient, pores, green star stem at top-right */
function paintOrange(ctx) {
  ctx.save();
  const g = ctx.createRadialGradient(-16, -18, 8, 4, 8, 58);
  g.addColorStop(0, "#ffe047");
  g.addColorStop(0.45, "#ff981a");
  g.addColorStop(0.85, "#ea5a0b");
  g.addColorStop(1, "#c43d05");

  ctx.beginPath();
  ctx.arc(0, 2, 49, 0, Math.PI * 2);
  strokeAndFill(ctx, g, "#6e2806", 6.2);

  // Rim highlight
  ctx.strokeStyle = "rgba(255, 220, 140, 0.55)";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(0, 2, 43, 0.5, 2.8);
  ctx.stroke();

  glossOval(ctx, -18, -18, 13, 6.5, -0.55, 0.65);

  // Small green calyx & stubby stem at top-right (matching reference)
  ctx.save();
  ctx.translate(18, -26);
  ctx.rotate(0.55);
  ctx.beginPath();
  for (let i = 0; i < 5; i++) {
    const a = (i * Math.PI * 2) / 5;
    ctx.lineTo(Math.cos(a) * 12, Math.sin(a) * 8);
    const a2 = ((i + 0.5) * Math.PI * 2) / 5;
    ctx.lineTo(Math.cos(a2) * 5, Math.sin(a2) * 4);
  }
  ctx.closePath();
  strokeAndFill(ctx, "#5ec221", "#225709", 4);

  ctx.beginPath();
  ctx.roundRect(-4, -14, 8, 13, 3.5);
  strokeAndFill(ctx, "#7ee032", "#225709", 4);
  ctx.restore();

  ctx.restore();
}

/* 5. 柿子 Persimmon — glossy orange-red squat body, big 4-leaf green square calyx on top-left */
function paintPersimmon(ctx) {
  ctx.save();
  ctx.rotate(-0.35);

  const g = ctx.createRadialGradient(-10, -10, 8, 0, 8, 56);
  g.addColorStop(0, "#ffd438");
  g.addColorStop(0.48, "#ff8717");
  g.addColorStop(0.88, "#e6480c");
  g.addColorStop(1, "#bd2f06");

  ctx.beginPath();
  ctx.ellipse(0, 6, 50, 44, 0, 0, Math.PI * 2);
  strokeAndFill(ctx, g, "#6e2508", 6.2);

  // White lower rim reflection
  ctx.strokeStyle = "rgba(255, 235, 190, 0.7)";
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.ellipse(0, 6, 44, 38, 0, 0.25, Math.PI - 0.25);
  ctx.stroke();

  // Large 4-lobed green calyx on top
  ctx.save();
  ctx.translate(0, -16);
  const cg = ctx.createRadialGradient(-4, -4, 3, 0, 0, 28);
  cg.addColorStop(0, "#9be836");
  cg.addColorStop(1, "#3f9614");
  ctx.beginPath();
  ctx.moveTo(0, -22);
  ctx.quadraticCurveTo(14, -22, 26, -6);
  ctx.quadraticCurveTo(18, 10, 0, 18);
  ctx.quadraticCurveTo(-18, 10, -26, -6);
  ctx.quadraticCurveTo(-14, -22, 0, -22);
  ctx.closePath();
  strokeAndFill(ctx, cg, "#205208", 4.8);

  // Center woody button
  ctx.beginPath();
  ctx.ellipse(0, -2, 7, 5, 0, 0, Math.PI * 2);
  strokeAndFill(ctx, "#a76526", "#4b2808", 3.5);
  ctx.restore();

  ctx.restore();
}

/* 6. 西瓜 Watermelon — bright green sphere with dark-green wavy stripes & glossy highlight */
function paintWatermelon(ctx) {
  ctx.save();
  ctx.rotate(0.32);

  const g = ctx.createRadialGradient(-16, -18, 8, 4, 8, 58);
  g.addColorStop(0, "#a8f752");
  g.addColorStop(0.5, "#4ec925");
  g.addColorStop(0.88, "#228c14");
  g.addColorStop(1, "#14630b");

  ctx.beginPath();
  ctx.arc(0, 0, 49, 0, Math.PI * 2);
  strokeAndFill(ctx, g, "#124c0c", 6.2);

  // Clip inside sphere for dark green jagged/wavy stripes
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, 46, 0, Math.PI * 2);
  ctx.clip();

  ctx.strokeStyle = "#166812";
  ctx.lineWidth = 10;
  ctx.lineCap = "round";
  [-30, -10, 10, 30].forEach((offset, idx) => {
    ctx.beginPath();
    for (let y = -52; y <= 52; y += 8) {
      const wave = Math.sin(y * 0.14 + idx) * 4.5 + (offset * (1 - (y * y) / 4200));
      if (y === -52) ctx.moveTo(wave, y);
      else ctx.lineTo(wave, y);
    }
    ctx.stroke();
  });
  ctx.restore();

  glossOval(ctx, -18, -20, 12, 6, -0.6, 0.62);
  ctx.restore();
}

/* 7. 梨 Pear — distinct gourd/pear silhouette, bright yellow-green, speckles, brown top stem */
function paintPear(ctx) {
  ctx.save();
  ctx.rotate(0.15);

  ctx.beginPath();
  ctx.moveTo(0, -48);
  ctx.bezierCurveTo(18, -48, 24, -30, 28, -14);
  ctx.bezierCurveTo(34, 4, 48, 16, 44, 34);
  ctx.bezierCurveTo(40, 52, 20, 58, 0, 58);
  ctx.bezierCurveTo(-20, 58, -40, 52, -44, 34);
  ctx.bezierCurveTo(-48, 16, -34, 4, -28, -14);
  ctx.bezierCurveTo(-24, -30, -18, -48, 0, -48);
  ctx.closePath();

  const g = ctx.createRadialGradient(-12, -10, 8, 4, 14, 62);
  g.addColorStop(0, "#f9ff78");
  g.addColorStop(0.55, "#d8e835");
  g.addColorStop(0.88, "#9cb818");
  g.addColorStop(1, "#748c0e");
  strokeAndFill(ctx, g, "#4c5e09", 6.2);

  // Subtle speckles
  ctx.fillStyle = "rgba(105, 122, 12, 0.55)";
  [[14, 26, 2.5], [22, 34, 2], [8, 38, 2.2], [-18, 32, 2]].forEach(([x, y, r]) => {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  });

  glossOval(ctx, -16, 12, 11, 18, -0.25, 0.55);

  // Stem
  ctx.beginPath();
  ctx.moveTo(0, -47);
  ctx.quadraticCurveTo(4, -59, 10, -61);
  ctx.lineWidth = 8.5;
  ctx.strokeStyle = "#4d260c";
  ctx.stroke();
  ctx.lineWidth = 4;
  ctx.strokeStyle = "#8c4a1d";
  ctx.stroke();

  ctx.restore();
}

/* 8. 香蕉 Banana — plump 3-finger golden banana bunch with green crown cap */
function paintBanana(ctx) {
  ctx.save();
  ctx.rotate(-0.12);

  const fingers = [
    { rot: -0.32, tx: 10, ty: -6, scale: 0.92 },
    { rot: -0.05, tx: 2, ty: 2, scale: 0.97 },
    { rot: 0.22, tx: -8, ty: 8, scale: 1.0 },
  ];

  fingers.forEach(({ rot, tx, ty, scale }) => {
    ctx.save();
    ctx.translate(tx, ty);
    ctx.rotate(rot);
    ctx.scale(scale, scale);

    ctx.beginPath();
    ctx.moveTo(-22, -44);
    ctx.bezierCurveTo(-36, -10, -24, 34, 18, 44);
    ctx.bezierCurveTo(32, 46, 38, 36, 30, 26);
    ctx.bezierCurveTo(2, 14, -8, -14, -8, -44);
    ctx.closePath();

    const g = ctx.createLinearGradient(-28, -30, 28, 40);
    g.addColorStop(0, "#fff566");
    g.addColorStop(0.55, "#ffd41c");
    g.addColorStop(1, "#e09608");
    strokeAndFill(ctx, g, "#6e4704", 5.8);

    // Dark tip
    ctx.fillStyle = "#5c3806";
    ctx.beginPath();
    ctx.arc(28, 34, 4.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  });

  // Green bunch crown at top-left
  ctx.save();
  ctx.translate(-14, -42);
  ctx.rotate(-0.15);
  ctx.beginPath();
  ctx.roundRect(-13, -10, 26, 18, 7);
  strokeAndFill(ctx, "#8ce232", "#38660a", 5.2);
  ctx.restore();

  ctx.restore();
}

/* 9. 火龙果 Dragonfruit — vibrant magenta body with lime-green flame scales & green tip crown */
function paintDragonfruit(ctx) {
  ctx.save();
  ctx.rotate(0.06);

  // Top green leafy crown tips
  const topFlames = [
    [-16, -42, -0.35],
    [0, -47, 0],
    [16, -42, 0.35],
  ];
  topFlames.forEach(([fx, fy, rot]) => {
    ctx.save();
    ctx.translate(fx, fy);
    ctx.rotate(rot);
    ctx.beginPath();
    ctx.moveTo(-10, 14);
    ctx.quadraticCurveTo(0, -18, 0, -18);
    ctx.quadraticCurveTo(10, 14, 10, 14);
    ctx.closePath();
    strokeAndFill(ctx, "#99e834", "#3b6e0c", 5);
    ctx.restore();
  });

  // Main magenta oval body
  const g = ctx.createRadialGradient(-12, -6, 8, 0, 8, 56);
  g.addColorStop(0, "#ff87c8");
  g.addColorStop(0.5, "#f22c8a");
  g.addColorStop(0.88, "#bf1162");
  g.addColorStop(1, "#8f0946");

  ctx.beginPath();
  ctx.ellipse(0, 8, 45, 44, 0, 0, Math.PI * 2);
  strokeAndFill(ctx, g, "#690a35", 6);

  // Side & surface green-tipped scales matching reference-level2.jpg
  const scales = [
    [-42, 2, -0.7], [42, 2, 0.7],
    [-38, 24, -0.85], [38, 24, 0.85],
    [-18, 6, -0.2], [18, 6, 0.2],
    [0, 22, 0], [-20, 30, -0.3], [20, 30, 0.3],
  ];
  scales.forEach(([sx, sy, rot]) => {
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(rot);
    ctx.beginPath();
    ctx.moveTo(-8, 8);
    ctx.quadraticCurveTo(0, -12, 0, -12);
    ctx.quadraticCurveTo(8, 8, 8, 8);
    ctx.closePath();
    strokeAndFill(ctx, "#a8ef3d", "#42780e", 3.8);
    ctx.restore();
  });

  glossOval(ctx, -14, -10, 10, 5.5, -0.45, 0.58);
  ctx.restore();
}

/* 10. 哈密瓜 Melon — round green cantaloupe with raised cream-green lattice netting & T-stem */
function paintMelon(ctx) {
  ctx.save();
  ctx.rotate(-0.35);

  const g = ctx.createRadialGradient(-14, -14, 8, 0, 6, 56);
  g.addColorStop(0, "#a8f054");
  g.addColorStop(0.55, "#5cc227");
  g.addColorStop(1, "#277812");

  ctx.beginPath();
  ctx.arc(0, 4, 47, 0, Math.PI * 2);
  strokeAndFill(ctx, g, "#1d5c0d", 6.2);

  // Raised cream-green lattice mesh inside sphere
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 4, 44, 0, Math.PI * 2);
  ctx.clip();

  ctx.strokeStyle = "#dcfab4";
  ctx.lineWidth = 6.5;
  [-26, -8, 10, 28].forEach((offset) => {
    ctx.beginPath();
    ctx.moveTo(offset - 18, -46);
    ctx.quadraticCurveTo(offset + 12, 4, offset - 14, 54);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(-46, offset - 10);
    ctx.quadraticCurveTo(0, offset + 16, 46, offset - 10);
    ctx.stroke();
  });
  ctx.restore();

  // Re-stroke outer border cleanly
  ctx.beginPath();
  ctx.arc(0, 4, 47, 0, Math.PI * 2);
  ctx.lineWidth = 6.2;
  ctx.strokeStyle = "#1d5c0d";
  ctx.stroke();

  // T-shaped green stem at top
  ctx.save();
  ctx.translate(0, -45);
  ctx.beginPath();
  ctx.roundRect(-5, -10, 10, 16, 4);
  strokeAndFill(ctx, "#6ed127", "#1d5c0d", 4.5);
  ctx.beginPath();
  ctx.roundRect(-16, -14, 32, 9, 4.5);
  strokeAndFill(ctx, "#86e638", "#1d5c0d", 4.5);
  ctx.restore();

  ctx.restore();
}

/* 11. 莲雾 Wax Apple — glossy bell-shaped pink-red fruit with 4 scalloped bottom lobes & green top dimple */
function paintWaxapple(ctx) {
  ctx.save();
  ctx.rotate(-0.08);

  ctx.beginPath();
  ctx.moveTo(0, -46);
  ctx.bezierCurveTo(22, -46, 30, -24, 38, -2);
  ctx.bezierCurveTo(48, 22, 50, 38, 34, 46);
  ctx.quadraticCurveTo(22, 52, 14, 42);
  ctx.quadraticCurveTo(0, 54, -14, 42);
  ctx.quadraticCurveTo(-22, 52, -34, 46);
  ctx.bezierCurveTo(-50, 38, -48, 22, -38, -2);
  ctx.bezierCurveTo(-30, -24, -22, -46, 0, -46);
  ctx.closePath();

  const g = ctx.createLinearGradient(0, -46, 0, 50);
  g.addColorStop(0, "#e2f7a6");
  g.addColorStop(0.22, "#ffb3b8");
  g.addColorStop(0.65, "#ff4d58");
  g.addColorStop(1, "#d91624");
  strokeAndFill(ctx, g, "#7a1118", 6.2);

  // Subtle vertical lobe creases
  ctx.strokeStyle = "rgba(180, 20, 35, 0.35)";
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.moveTo(-12, 8);
  ctx.quadraticCurveTo(-15, 28, -14, 42);
  ctx.moveTo(12, 8);
  ctx.quadraticCurveTo(15, 28, 14, 42);
  ctx.stroke();

  // Gloss streaks
  glossOval(ctx, 18, 14, 6, 16, -0.18, 0.72);
  glossOval(ctx, 14, -22, 7, 5, 0.4, 0.72);

  // Short green stem in top dimple
  ctx.beginPath();
  ctx.roundRect(-4.5, -56, 9, 16, 4);
  strokeAndFill(ctx, "#8ee635", "#2d630b", 4.5);

  ctx.restore();
}

/* 12. 石榴 Pomegranate — glossy ruby-red sphere with flared 4-point crown & golden inner stamens */
function paintPomegranate(ctx) {
  ctx.save();
  ctx.rotate(-0.42);

  // Crown at top
  ctx.beginPath();
  ctx.moveTo(-22, -32);
  ctx.lineTo(-26, -54);
  ctx.lineTo(-10, -42);
  ctx.lineTo(0, -58);
  ctx.lineTo(10, -42);
  ctx.lineTo(26, -54);
  ctx.lineTo(22, -32);
  ctx.closePath();
  strokeAndFill(ctx, "#e83838", "#6e1111", 5.5);

  // Golden inner crown tips
  ctx.fillStyle = "#ffd23b";
  [[-16, -44], [0, -48], [16, -44]].forEach(([x, y]) => {
    ctx.beginPath();
    ctx.arc(x, y, 3.5, 0, Math.PI * 2);
    ctx.fill();
  });

  // Main ruby body
  const g = ctx.createRadialGradient(-16, -8, 8, 4, 12, 56);
  g.addColorStop(0, "#ff9aa2");
  g.addColorStop(0.45, "#e82c38");
  g.addColorStop(0.85, "#b3121d");
  g.addColorStop(1, "#820912");

  ctx.beginPath();
  ctx.ellipse(0, 8, 48, 45, 0, 0, Math.PI * 2);
  strokeAndFill(ctx, g, "#6e1111", 6.2);

  glossOval(ctx, -18, -4, 13, 7, -0.5, 0.68);
  ctx.restore();
}

/* 13. 猕猴桃 Kiwi — plump golden-brown oval with subtle dimples & top/bottom Rim highlight */
function paintKiwi(ctx) {
  ctx.save();
  ctx.rotate(0.15);

  ctx.beginPath();
  ctx.moveTo(0, -48);
  ctx.bezierCurveTo(34, -48, 46, -22, 44, 10);
  ctx.bezierCurveTo(46, 38, 28, 52, 0, 52);
  ctx.bezierCurveTo(-28, 52, -46, 38, -44, 10);
  ctx.bezierCurveTo(-46, -22, -34, -48, 0, -48);
  ctx.closePath();

  const g = ctx.createRadialGradient(-14, -16, 8, 4, 8, 60);
  g.addColorStop(0, "#e6c373");
  g.addColorStop(0.55, "#c49648");
  g.addColorStop(0.88, "#9c6e27");
  g.addColorStop(1, "#7a5218");
  strokeAndFill(ctx, g, "#52350d", 6.2);

  // Soft pore dimples
  ctx.fillStyle = "rgba(88, 56, 14, 0.38)";
  [[-16, -20, 4, 2.5], [16, -12, 3.5, 2], [-20, 8, 4, 2.5], [8, 16, 4.5, 2.8], [-8, 30, 3.5, 2], [22, 26, 3.5, 2]].forEach(([x, y, rx, ry]) => {
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, -0.2, 0, Math.PI * 2);
    ctx.fill();
  });

  // Rim highlight along right/bottom edge
  ctx.strokeStyle = "rgba(255, 238, 195, 0.65)";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(0, 4, 39, -0.4, 1.3);
  ctx.stroke();

  ctx.restore();
}

function buildFruitSprites() {
  return FRUITS.map((fruit) => {
    const item = {
      ...fruit,
      canvas: sprite(fruit.paint),
      image: null,
      ready: false,
    };
    // In Web/MiniGame, optional external PNG override if placed in assets/images/
    const img = createPlatformImage();
    if (img) {
      img.onload = () => {
        item.ready = true;
        if (img.dataset) img.dataset.ready = "1";
      };
      img.onerror = () => { item.ready = false; };
      img.src = "assets/images/" + fruit.id + ".png";
      item.image = img;
    }
    return item;
  });
}

const _fruitRoot = typeof GameGlobal !== "undefined" ? GameGlobal : typeof globalThis !== "undefined" ? globalThis : typeof window !== "undefined" ? window : {};
_fruitRoot.FRUITS = FRUITS;
_fruitRoot.buildFruitSprites = buildFruitSprites;
_fruitRoot.ensureRoundRect = ensureRoundRect;
if (typeof module !== "undefined" && module.exports) {
  module.exports = { FRUITS, buildFruitSprites, ensureRoundRect };
}
