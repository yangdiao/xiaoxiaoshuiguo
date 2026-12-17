/* 冰谷水果消消
 * Cross-platform Funnel Slot Match (Web + WeChat Mini Game `wx` + Douyin Mini Game `tt`).
 * - Pure Canvas 2D UI & modals (zero DOM dependency in mini-game runtime).
 * - 4-Crate vertical stack + adjacent 2-fruit pair clear + chain reaction.
 * - Real downward drop-until-blocked physics (fruits stay where they land).
 */

// Support CommonJS require when launched directly by WeChat / Douyin Mini Game runtime
const _root = typeof GameGlobal !== "undefined" ? GameGlobal : typeof globalThis !== "undefined" ? globalThis : typeof window !== "undefined" ? window : {};
if (typeof FRUITS === "undefined" && typeof require === "function") {
  try {
    const _fruitMod = require("./fruits.js");
    if (_fruitMod) {
      _root.FRUITS = _fruitMod.FRUITS;
      _root.buildFruitSprites = _fruitMod.buildFruitSprites;
      _root.ensureRoundRect = _fruitMod.ensureRoundRect;
    }
  } catch (_) {}
}
var FRUITS = typeof FRUITS !== "undefined" ? FRUITS : _root.FRUITS;
var buildFruitSprites = typeof buildFruitSprites !== "undefined" ? buildFruitSprites : _root.buildFruitSprites;
var ensureRoundRect = typeof ensureRoundRect !== "undefined" ? ensureRoundRect : _root.ensureRoundRect;

function nowMs() {
  if (typeof performance !== "undefined" && typeof performance.now === "function") {
    return performance.now();
  }
  return Date.now();
}

const W = 720;
const H = 1280;
const SLOT_LIMIT = 4;
const CLEAR_COUNT = 2;
const COMBO_WINDOW = 2200;
const SAVE_KEY = "xiaoxiaoshuiguo-save-v1";
const TOOL_COST = 500;
const MAX_REVIVES_PER_LEVEL = 3;
const MAX_COIN_TOOLS_PER_LEVEL = 1;
const BOOK_REWARD = 30;

const IMAGE_NAMES = [
  "bg", "funnel", "slot", "title", "btn", "gear", "coin", "clear"
];

/**
 * Unified Platform Adapter for Browser, WeChat Mini Game (wx), and Douyin Mini Game (tt)
 */
const Platform = {
  api: typeof wx !== "undefined" ? wx : typeof tt !== "undefined" ? tt : null,
  name: typeof tt !== "undefined" ? "tt" : typeof wx !== "undefined" ? "wx" : "web",
  safeTop: 0,
  dpr: 1,
  viewScale: 1,
  offsetX: 0,
  offsetY: 0,
  winW: W,
  winH: H,
  sidebarClaimed: false,
  rewardedAd: null,

  initCanvas() {
    let c = null;
    const hasDom = typeof document !== "undefined" && typeof document.getElementById === "function";
    if (hasDom) {
      c = document.getElementById("game");
    }
    if (!c && this.api && typeof this.api.createCanvas === "function") {
      c = this.api.createCanvas();
    }
    if (!c && typeof canvas !== "undefined") {
      c = canvas;
    }

    if (this.api && typeof this.api.getSystemInfoSync === "function" && (!hasDom || !document.getElementById("game"))) {
      try {
        const sys = this.api.getSystemInfoSync();
        this.winW = (sys && sys.windowWidth) || 375;
        this.winH = (sys && sys.windowHeight) || 667;
        this.dpr = Math.min(3, Math.max(1, (sys && sys.pixelRatio) || 2));
        c.width = Math.round(this.winW * this.dpr);
        c.height = Math.round(this.winH * this.dpr);
        this.viewScale = Math.min(c.width / W, c.height / H);
        this.offsetX = (c.width - W * this.viewScale) / 2;
        this.offsetY = (c.height - H * this.viewScale) / 2;

        let clearTopCssPx = (sys && sys.safeArea && sys.safeArea.top) || 0;
        if (typeof this.api.getMenuButtonBoundingClientRect === "function") {
          try {
            const rect = this.api.getMenuButtonBoundingClientRect();
            if (rect && rect.bottom) {
              clearTopCssPx = Math.max(clearTopCssPx, rect.bottom + 8);
            }
          } catch (_) {}
        }
        const clearTopCanvasPx = clearTopCssPx * this.dpr;
        const logicalClearTop = (clearTopCanvasPx - this.offsetY) / this.viewScale;
        if (logicalClearTop > 92) {
          this.safeTop = Math.min(48, Math.round(logicalClearTop - 92));
        }
      } catch (_) {
        c.width = W;
        c.height = H;
      }
    } else {
      this.dpr = Math.min(2, Math.max(1, (typeof window !== "undefined" && window.devicePixelRatio) || 1));
      c.width = Math.round(W * this.dpr);
      c.height = Math.round(H * this.dpr);
      this.viewScale = this.dpr;
      this.offsetX = 0;
      this.offsetY = 0;
    }

    // Enable share menu in WeChat / Douyin
    if (this.api && typeof this.api.showShareMenu === "function") {
      try {
        this.api.showShareMenu({ withShareTicket: true, menus: ["shareAppMessage", "shareTimeline"] });
      } catch (_) {}
    }
    return c;
  },

  getStorage(key) {
    if (this.api && typeof this.api.getStorageSync === "function") {
      try {
        const v = this.api.getStorageSync(key);
        if (v) return typeof v === "string" ? JSON.parse(v) : v;
      } catch (_) {}
    }
    if (typeof localStorage !== "undefined") {
      try {
        return JSON.parse(localStorage.getItem(key) || "null");
      } catch (_) {}
    }
    return null;
  },

  setStorage(key, val) {
    const str = JSON.stringify(val);
    if (this.api && typeof this.api.setStorageSync === "function") {
      try { this.api.setStorageSync(key, str); } catch (_) {}
    }
    if (typeof localStorage !== "undefined") {
      try { localStorage.setItem(key, str); } catch (_) {}
    }
  },

  vibrate(type = "light") {
    if (Audio.muted) return;
    if (this.api) {
      if (type === "heavy" && typeof this.api.vibrateLong === "function") {
        try { this.api.vibrateLong(); return; } catch (_) {}
      }
      if (typeof this.api.vibrateShort === "function") {
        try { this.api.vibrateShort({ type }); return; } catch (_) {}
      }
    }
    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
      try { navigator.vibrate(type === "heavy" ? 35 : 12); } catch (_) {}
    }
  },

  bindTouch(canvasEl, handler) {
    // In WeChat/Douyin Mini Game without DOM, use wx.onTouchStart
    if (this.api && typeof this.api.onTouchStart === "function" && (typeof document === "undefined" || !document.getElementById || !document.getElementById("game"))) {
      this.api.onTouchStart((res) => {
        const touch = (res.touches && res.touches[0]) || (res.changedTouches && res.changedTouches[0]);
        if (!touch) return;
        const cx = touch.clientX * this.dpr;
        const cy = touch.clientY * this.dpr;
        handler({
          x: (cx - this.offsetX) / this.viewScale,
          y: (cy - this.offsetY) / this.viewScale,
        });
      });
      return;
    }
    // Browser pointerdown
    if (canvasEl && typeof canvasEl.addEventListener === "function") {
      canvasEl.addEventListener("pointerdown", (evt) => {
        const rect = canvasEl.getBoundingClientRect();
        handler({
          x: ((evt.clientX - rect.left) / rect.width) * W,
          y: ((evt.clientY - rect.top) / rect.height) * H,
        });
      });
    }
  },
};

function buildLevels() {
  const presets = [
    // Level 1: 12-fruit beginner tutorial (6 cols x 2 rows)
    { total: 12, kinds: 3, cols: 6, parSec: 25, tutorial: true },
  ];
  // Levels 2..100: strictly increasing row-multiples of 7 (98 -> 112 -> 126 -> ... -> 252)
  for (let i = 1; i < 100; i++) {
    const rows = Math.min(36, 12 + i * 2); // L2 = 14 rows (98), L3 = 16 rows (112), L4 = 18 rows (126), ..., L13+ = up to 36 rows (252)
    const cols = 7;
    const total = rows * cols; // Guaranteed even number (rows is always even: 14, 16, 18, ..., 36)
    const kinds = FRUITS.length; // All 14 fruit kinds active from Level 2 onward!
    const parSec = Math.round(total * 0.9);
    presets.push({ total, kinds, cols, parSec });
  }
  return presets;
}

const LEVELS = buildLevels();
const canvas = Platform.initCanvas();
const ctx = canvas.getContext("2d");
if (typeof ensureRoundRect === "function") ensureRoundRect(ctx);

// Hide legacy DOM overlay if present in index.html—all modals are now rendered on Canvas!
if (typeof document !== "undefined" && typeof document.getElementById === "function") {
  const domOv = document.getElementById("overlay");
  if (domOv) domOv.classList.add("hidden");
}

const sprites = buildFruitSprites();
const images = {};

function loadOptionalImages() {
  const entries = [
    ["bg_ice_valley", ["bg_ice_valley.jpg", "bg_ice_valley.png"]],
    ["chute_crate", ["chute_crate.png"]],
    ["woven_basket", ["woven_basket.png"]],
    ["ice_shell", ["ice_shell.png"]],
    ["logo_title", ["logo_title.png"]],
    ["modal_ribbon", ["modal_ribbon.png"]],
    ["icon_dynamite", ["icon_dynamite.png"]],
    ["icon_shake", ["icon_shake.png"]],
    ["icon_shuffle", ["icon_shuffle.png"]],
    ["icon_coin", ["icon_coin.png"]],
    ["icon_star", ["icon_star.png"]],
  ];
  const api = Platform.api;
  entries.forEach(([name, candidates]) => {
    const entry = { img: null, ready: false };
    images[name] = entry;
    const tryLoad = (idx) => {
      if (idx >= candidates.length) return;
      let img = null;
      if (api && typeof api.createImage === "function") {
        img = api.createImage();
      } else if (typeof Image !== "undefined") {
        img = new Image();
      }
      if (!img) return;
      img.onload = () => {
        entry.img = img;
        entry.ready = true;
      };
      img.onerror = () => {
        tryLoad(idx + 1);
      };
      img.src = "assets/images/" + candidates[idx];
    };
    tryLoad(0);
  });
}
loadOptionalImages();

function imgReady(name) {
  const entry = images[name];
  return entry && entry.ready ? entry.img : null;
}
function loadSave() {
  const raw = Platform.getStorage(SAVE_KEY);
  if (raw && typeof raw.unlocked === "number") {
    return {
      level: Math.max(0, Math.min(LEVELS.length - 1, raw.level || 0)),
      unlocked: Math.max(2, Math.min(LEVELS.length, raw.unlocked)),
      coins: typeof raw.coins === "number" ? raw.coins : 100,
      stars: raw.stars && typeof raw.stars === "object" ? raw.stars : {},
      fruitStats: raw.fruitStats && typeof raw.fruitStats === "object" ? raw.fruitStats : {},
      claimedFruits: raw.claimedFruits && typeof raw.claimedFruits === "object" ? raw.claimedFruits : {},
      lastSignDate: raw.lastSignDate || "",
      signDays: typeof raw.signDays === "number" ? raw.signDays : 0,
    };
  }
  // Default start on Level 1 (tutorial) with Level 1 & 2 both unlocked
  return {
    level: 0,
    unlocked: 2,
    coins: 100,
    stars: {},
    fruitStats: {},
    claimedFruits: {},
    lastSignDate: "",
    signDays: 0,
  };
}

function writeSave() {
  Platform.setStorage(SAVE_KEY, {
    level: save.level,
    unlocked: save.unlocked,
    coins: state.coins,
    stars: save.stars,
    fruitStats: save.fruitStats,
    claimedFruits: save.claimedFruits,
    lastSignDate: save.lastSignDate,
    signDays: save.signDays,
  });
}

const save = loadSave();

// Distinct juice splash & pulp colors for each of the 14 fruits
const FRUIT_JUICE_COLORS = [
  { main: "#ff3338", light: "#ff9aa2", pulp: "#ffd84d" }, // 0: 草莓
  { main: "#ff8578", light: "#ffd4cc", pulp: "#fff2ee" }, // 1: 桃子
  { main: "#5472e8", light: "#a8cdfc", pulp: "#d99b26" }, // 2: 蓝莓
  { main: "#b8256b", light: "#f58cc2", pulp: "#fff6fa" }, // 3: 山竹
  { main: "#ff8c14", light: "#ffe047", pulp: "#fff3b0" }, // 4: 橘子
  { main: "#f05a14", light: "#ffd438", pulp: "#ffab52" }, // 5: 柿子
  { main: "#ff3b4a", light: "#58d62b", pulp: "#2b1618" }, // 6: 西瓜 (red flesh + green rind!)
  { main: "#c8e028", light: "#f9ff85", pulp: "#ffffff" }, // 7: 梨
  { main: "#ffd21c", light: "#fff78c", pulp: "#fffdf0" }, // 8: 香蕉
  { main: "#f22c8a", light: "#a8ef3d", pulp: "#ffffff" }, // 9: 火龙果
  { main: "#72d630", light: "#dcfab4", pulp: "#ff9e3d" }, // 10: 哈密瓜
  { main: "#ff4754", light: "#ffb8bf", pulp: "#e2f7a6" }, // 11: 莲雾
  { main: "#d91c2b", light: "#ff949e", pulp: "#ffd23b" }, // 12: 石榴
  { main: "#8cd926", light: "#d6fa82", pulp: "#4a3210" }, // 13: 猕猴桃
];

const Audio = {
  ctx: null,
  muted: false,
  bgmMuted: false,
  bgm: null,
  bgmSource: null,
  files: {},
  rawBuffers: {},
  buffers: {},
  loadFiles() {
    const names = ["pick", "locked", "clear", "combo", "combo1", "combo2", "combo3", "combo4", "combo5", "win", "fail", "tool", "ice_break"];
    names.forEach((name) => {
      if (Platform.api && typeof Platform.api.createInnerAudioContext === "function") {
        try {
          const ia = Platform.api.createInnerAudioContext();
          ia.src = "assets/audio/" + name + ".wav";
          this.files[name] = { kind: "inner", instance: ia };
          return;
        } catch (_) {}
      }
      if (typeof fetch === "function") {
        fetch("assets/audio/" + name + ".wav")
          .then((r) => (r.ok ? r.arrayBuffer() : null))
          .then((buf) => {
            if (buf) {
              this.rawBuffers[name] = buf;
              if (this.ctx) this.decodeOne(name);
            }
          })
          .catch(() => {});
      }
      if (typeof window !== "undefined" && typeof window.Audio === "function") {
        try {
          const a = new window.Audio("assets/audio/" + name + ".wav");
          a.preload = "auto";
          a.addEventListener("canplaythrough", () => { a.dataset.ready = "1"; });
          this.files[name] = { kind: "html", instance: a };
        } catch (_) {}
      }
    });

    // Initialize looping background music (bgm.wav)
    if (Platform.api && typeof Platform.api.createInnerAudioContext === "function") {
      try {
        const b = Platform.api.createInnerAudioContext();
        b.src = "assets/audio/bgm.wav";
        b.loop = true;
        b.volume = 0.36;
        this.bgm = { kind: "inner", instance: b };
      } catch (_) {}
    } else {
      if (typeof window !== "undefined" && typeof window.Audio === "function") {
        try {
          const b = new window.Audio("assets/audio/bgm.wav");
          b.loop = true;
          b.volume = 0.36;
          b.preload = "auto";
          this.bgm = { kind: "html", instance: b };
        } catch (_) {}
      } else {
        this.bgm = { kind: "buffer" };
      }
      if (typeof fetch === "function") {
        fetch("assets/audio/bgm.wav")
          .then((r) => (r.ok ? r.arrayBuffer() : null))
          .then((buf) => {
            if (buf) {
              this.rawBuffers.bgm = buf;
              if (this.ctx) this.decodeOne("bgm");
            }
          })
          .catch(() => {});
      }
    }

    // Auto-pause/resume BGM on WeChat/Douyin Mini Game show/hide
    if (Platform.api) {
      if (typeof Platform.api.onHide === "function") {
        Platform.api.onHide(() => this.pauseBgm());
      }
      if (typeof Platform.api.onShow === "function") {
        Platform.api.onShow(() => this.startBgm());
      }
    }
  },
  decodeOne(name) {
    if (!this.ctx || this.buffers[name] || !this.rawBuffers[name]) return;
    const raw = this.rawBuffers[name];
    delete this.rawBuffers[name];
    try {
      this.ctx.decodeAudioData(
        raw.slice(0),
        (decoded) => {
          this.buffers[name] = decoded;
          if (name === "bgm" && !this.muted && !this.bgmMuted && !this.bgmSource) {
            this.startBgm();
          }
        },
        () => {}
      );
    } catch (_) {}
  },
  decodeAllPending() {
    if (!this.ctx) return;
    Object.keys(this.rawBuffers).forEach((k) => this.decodeOne(k));
  },
  startBgm() {
    const ac = this.ensure();
    if (this.muted || this.bgmMuted || !this.bgm) return;
    if (this.bgm.kind === "inner") {
      try {
        const p = this.bgm.instance.play();
        if (p && typeof p.catch === "function") p.catch(() => {});
      } catch (_) {}
      return;
    }
    if (ac && this.buffers.bgm) {
      if (this.bgmSource) return;
      try {
        const src = ac.createBufferSource();
        const gain = ac.createGain();
        src.buffer = this.buffers.bgm;
        src.loop = true;
        gain.gain.value = 0.36;
        src.connect(gain).connect(ac.destination);
        src.start(0);
        this.bgmSource = src;
        return;
      } catch (_) {}
    }
    try {
      const p = this.bgm.instance.play();
      if (p && typeof p.catch === "function") p.catch(() => {});
    } catch (_) {}
  },
  pauseBgm() {
    if (this.bgmSource) {
      try { this.bgmSource.stop(); } catch (_) {}
      this.bgmSource = null;
    }
    if (!this.bgm) return;
    try { this.bgm.instance.pause(); } catch (_) {}
  },
  ensure() {
    if (this.muted || typeof window === "undefined") return null;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    if (!this.ctx) {
      this.ctx = new Ctx();
      this.decodeAllPending();
    }
    if (this.ctx.state === "suspended") {
      try { this.ctx.resume(); } catch (_) {}
    }
    return this.ctx;
  },
  tone(freq, dur, type = "sine", gain = 0.08, delay = 0) {
    const ac = this.ensure();
    if (!ac) return;
    const t0 = ac.currentTime + delay;
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    g.gain.setValueAtTime(gain, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(ac.destination);
    osc.start(t0);
    osc.stop(t0 + dur);
  },
  play(name) {
    if (this.muted) return;
    const entry = this.files[name];
    if (entry && entry.kind === "inner") {
      try {
        entry.instance.stop();
        entry.instance.seek(0);
        entry.instance.play();
        return;
      } catch (_) {}
    }
    const ac = this.ensure();
    if (ac && this.buffers[name]) {
      try {
        const src = ac.createBufferSource();
        src.buffer = this.buffers[name];
        src.connect(ac.destination);
        src.start(0);
        return;
      } catch (_) {}
    }
    if (entry && entry.kind === "html" && entry.instance.dataset.ready === "1") {
      try {
        entry.instance.currentTime = 0;
        entry.instance.play();
        return;
      } catch (_) {}
    }
    // Web Audio fallback (covers all sound keys including combo1..5 and ice_break)
    if (name === "pick") {
      this.tone(540, 0.07, "sine", 0.08);
      this.tone(760, 0.08, "triangle", 0.06, 0.04);
    } else if (name === "locked") {
      this.tone(190, 0.06, "sawtooth", 0.06);
      this.tone(145, 0.08, "square", 0.05, 0.05);
    } else if (name === "ice_break") {
      [1200, 1680, 980, 1920].forEach((f, i) => this.tone(f, 0.06, "triangle", 0.09, i * 0.025));
    } else if (name === "clear") {
      [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.14, "triangle", 0.09, i * 0.045));
    } else if (name && name.indexOf("combo") === 0) {
      const step = parseInt(name.replace("combo", ""), 10) || 1;
      const mult = 1 + (step - 1) * 0.08;
      [659, 784, 988, 1318].forEach((f, i) => this.tone(f * mult, 0.14, "triangle", 0.1, i * 0.04));
    } else if (name === "tool") {
      [440, 587, 740].forEach((f, i) => this.tone(f, 0.1, "sine", 0.07, i * 0.045));
    } else if (name === "win") {
      [523, 659, 784, 1046, 1318].forEach((f, i) => this.tone(f, 0.18, "triangle", 0.1, i * 0.07));
    } else if (name === "fail") {
      [392, 349, 311, 261].forEach((f, i) => this.tone(f, 0.2, "sawtooth", 0.06, i * 0.09));
    }
  },
};
Audio.loadFiles();

const Rewards = {
  adUnitId: "adunit-93fb0ac762467f38",
  grant(reason, onGranted, onCancel) {
    if (Platform.api && this.adUnitId && typeof Platform.api.createRewardedVideoAd === "function") {
      try {
        if (!Platform.rewardedAd) {
          Platform.rewardedAd = Platform.api.createRewardedVideoAd({ adUnitId: this.adUnitId });
        }
        const ad = Platform.rewardedAd;
        if (ad.offClose && this._closeHandler) ad.offClose(this._closeHandler);
        if (ad.offError && this._errorHandler) ad.offError(this._errorHandler);
        let settled = false;
        const detach = () => {
          if (ad.offClose) ad.offClose(closeHandler);
          if (ad.offError) ad.offError(errorHandler);
        };
        const finish = (granted) => {
          if (settled) return;
          settled = true;
          detach();
          if (granted) onGranted();
          else if (onCancel) onCancel();
        };
        const closeHandler = (res) => {
          if (res && res.isEnded === false) {
            finish(false);
            state.texts.push({
              x: W / 2,
              y: 460,
              text: "广告未看完，奖励未发放",
              color: "#fff5f5",
              stroke: "#a8130d",
              life: 48,
            });
            return;
          }
          finish(true);
        };
        const failOpen = () => {
          if (settled) return;
          settled = true;
          detach();
          this.showRetryModal(onCancel);
        };
        const errorHandler = () => failOpen();
        this._closeHandler = closeHandler;
        this._errorHandler = errorHandler;
        ad.onClose(closeHandler);
        if (ad.onError) ad.onError(errorHandler);
        const showAd = () => ad.show().catch(() => failOpen());
        if (typeof ad.load === "function") ad.load().then(showAd).catch(showAd);
        else showAd();
        return;
      } catch (_) {}
    }
    this.showRetryModal(onCancel);
  },
  showRetryModal(onCancel) {
    const wasRunning = state.running;
    showOverlay("广告未就绪", "广告暂时拉不到，请稍等几秒后再试。", [
      {
        label: "知道了",
        action: () => {
          hideOverlay();
          state.running = wasRunning;
          if (onCancel) onCancel();
          if (!state.running && state.slot.length >= SLOT_LIMIT && state.falling.length === 0) {
            setTimeout(showFailOverlay, 0);
          }
        },
      },
    ]);
  },
};

// Decorative background snowflakes matching reference-level2.jpg
const SNOWFLAKES = [
  { x: 64, y: 885, r: 28, rot: 0.2 },
  { x: 145, y: 1125, r: 34, rot: 0.5 },
  { x: 585, y: 905, r: 30, rot: -0.2 },
  { x: 655, y: 1185, r: 32, rot: 0.35 },
  { x: 245, y: 1015, r: 22, rot: 0.1 },
  { x: 470, y: 1040, r: 24, rot: -0.4 },
];
const AMBIENT_SNOW = Array.from({ length: 26 }, (_, i) => ({
  x: (i * 137) % W,
  y: (i * 89) % 920,
  kind: i % 3 === 0 ? "flake" : i % 3 === 1 ? "sparkle" : "orb",
  r: i % 3 === 0 ? 7.5 + (i % 4) * 2.2 : i % 3 === 1 ? 6 + (i % 3) * 2 : 2.6 + (i % 3) * 1.1,
  vy: 0.38 + (i % 4) * 0.18,
  rot: (i * 0.8) % (Math.PI * 2),
  vrot: (i % 2 === 0 ? 1 : -1) * (0.012 + (i % 3) * 0.005),
  phase: i * 0.7,
}));

const state = {
  level: save.level,
  coins: save.coins,
  total: 0,
  cleared: 0,
  combo: 0,
  lastClearAt: 0,
  startedAt: 0,
  reviveCount: 0,
  coinToolsUsed: 0,
  tools: { remove: 0, shake: 0, shuffle: 0 },
  tiles: [],
  slot: [],
  falling: [],
  mergingPairs: [],
  shockwaves: [],
  confetti: [],
  sparks: [],
  stains: [],
  texts: [],
  blockArcs: [],
  boardShake: 0,
  comboFlash: 0,
  comboBanner: null,
  pileSettling: 0,
  maxVisibleRow: 6,
  lastFrameAt: 0,
  dt: 1,
  running: false,
  modal: null,
  homeMenu: null,
  bookPage: 0,
};

function mulberry32(seed) {
  return function () {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function getSlopeY(x) {
  // Left slope: (0, 772) -> (304, 962)
  // Right slope: (720, 772) -> (416, 962)
  if (x < 304) return 772 + (x / 304) * 190;
  if (x > 416) return 772 + ((720 - x) / 304) * 190;
  return 962;
}

function getFruitPhysR(kind) {
  const f = FRUITS && FRUITS[kind % FRUITS.length];
  return (f && f.physR) || 31;
}

/**
 * Invisible V-trough floor supporting waiting fruits on the board:
 * Sits high above the V-funnel ice slope (y = 668..768) so there is a wide, airy ice runway
 * (~190px in the center, ~140px on the sides) above the chute mouth, and ~7 rows on screen instead of a crammed wall.
 */
function getPileFloorY(x, physR = 31) {
  const clampedX = Math.max(48, Math.min(W - 48, x));
  if (clampedX < 280) return 668 + (clampedX / 280) * 96 - physR;
  if (clampedX > 440) return 668 + ((720 - clampedX) / 280) * 96 - physR;
  const norm = (clampedX - 360) / 80;
  return 768 - (1 - norm * norm) * 6 - physR;
}

function buildPileLayout(levelIndex) {
  const cfg = LEVELS[levelIndex];
  // Hand-crafted Level 1 (index 0): 12 fruits (3 kinds x 4), arranged in 2 neat rows
  // Bottom row (6 unblocked fruits) has immediate matching pairs, Top row (6 obstructed fruits) sits above them!
  if (levelIndex === 0) {
    const tutorialRows = [
      // Bottom row (row 0 — resting right on the V-slope, unblocked, ready to pick)
      { col: 0, row: 0, x: 112, kind: 0 }, // Strawberry
      { col: 1, row: 0, x: 210, kind: 0 }, // Strawberry (pair right next to it!)
      { col: 2, row: 0, x: 310, kind: 4 }, // Orange
      { col: 3, row: 0, x: 410, kind: 2 }, // Blueberry
      { col: 4, row: 0, x: 510, kind: 4 }, // Orange
      { col: 5, row: 0, x: 608, kind: 2 }, // Blueberry
      // Upper row (row 1 — resting directly on top of bottom row; drops smoothly when bottom clears!)
      { col: 0, row: 1, x: 112, kind: 1 }, // Peach
      { col: 1, row: 1, x: 210, kind: 1 }, // Peach
      { col: 2, row: 1, x: 310, kind: 0 }, // Strawberry
      { col: 3, row: 1, x: 410, kind: 0 }, // Strawberry
      { col: 4, row: 1, x: 510, kind: 2 }, // Blueberry
      { col: 5, row: 1, x: 608, kind: 2 }, // Blueberry
    ];
    return tutorialRows.map((item, idx) => {
      const r = 42;
      const physR = getFruitPhysR(item.kind);
      const floorY = Math.round(getPileFloorY(item.x, physR));
      const restY = item.row === 0 ? floorY : Math.round(floorY - physR * 2.15);
      return {
        id: idx,
        kind: item.kind,
        col: item.col,
        row: item.row,
        x: item.x,
        y: restY - 48 - item.row * 18,
        targetX: item.x,
        targetY: restY,
        vx: 0,
        vy: 0,
        rot: 0,
        r,
        physR,
        frozen: 0,
        removed: false,
        falling: false,
        shake: 0,
        bumpX: 0,
        bumpY: 0,
        bumpT: 0,
        scale: 1,
        scaleX: 1,
        scaleY: 1,
      };
    });
  }
  const rand = mulberry32((levelIndex + 1) * 98765 + (Date.now() & 0xffff));

  // 3-Phase Flow & Monetization Shuffling ("先甜 -> 中盘博弈 -> 决胜高压逼道具/复活"):
  // - Phase 1 (Bottom 25% of pile, cleared first): tight 2-row pair bands + 6 kinds for fast, addictive early combos!
  // - Phase 2 (Middle 35% of pile): 5-row vertical pair separation where 1st fruit of each pair sits in lower rows
  //   and its partner is buried 2-4 rows above it (requires 4-crate LIFO stack planning & free tool usage!).
  // - Phase 3 (Top 40% of pile, final 65%..100% endgame): 7-row vertical pair separation across all `cfg.kinds`
  //   so the two halves of each pair are separated across layers, creating high-tension pinch points around 75-85% progress!
  const cols = cfg.cols || 7;
  const totalPairs = Math.floor(cfg.total / CLEAR_COUNT);
  const bag = [];
  let pairIdx = 0;
  while (pairIdx < totalPairs) {
    const progress = pairIdx / totalPairs;
    if (progress < 0.58) {
      const bandPairs = cols; // First ~60% of level: 2-row local pairs for smooth, addictive early combos!
      const activeKinds = Math.max(8, Math.min(cfg.kinds, cfg.kinds - 3));
      const chunkCount = Math.min(bandPairs, totalPairs - pairIdx);
      const chunk = [];
      for (let p = 0; p < chunkCount; p++) {
        const kind = (pairIdx + p) % activeKinds;
        chunk.push(kind, kind);
      }
      for (let i = chunk.length - 1; i > 0; i--) {
        const j = Math.floor(rand() * (i + 1));
        [chunk[i], chunk[j]] = [chunk[j], chunk[i]];
      }
      bag.push(...chunk);
      pairIdx += chunkCount;
    } else {
      // Mid & Endgame: split each batch into a `lowerHalf` (exposed first) and `upperHalf` (buried 2-3 rows higher)
      // where `chunkCount` is strictly <= `activeKinds` so every fruit in `lowerHalf` is a DIFFERENT kind!
      // That means clearing a row requires strategic 4-crate stack ordering or spending a tool/revive!
      const activeKinds = cfg.kinds;
      const spanPairs = Math.min(activeKinds, 13);
      const chunkCount = Math.min(spanPairs, totalPairs - pairIdx);
      const lowerHalf = [];
      const upperHalf = [];
      const kindOffset = Math.floor(rand() * activeKinds);
      for (let p = 0; p < chunkCount; p++) {
        const kind = (kindOffset + p) % activeKinds;
        lowerHalf.push(kind);
        upperHalf.push(kind);
      }
      for (let i = lowerHalf.length - 1; i > 0; i--) {
        const j = Math.floor(rand() * (i + 1));
        [lowerHalf[i], lowerHalf[j]] = [lowerHalf[j], lowerHalf[i]];
      }
      for (let i = upperHalf.length - 1; i > 0; i--) {
        const j = Math.floor(rand() * (i + 1));
        [upperHalf[i], upperHalf[j]] = [upperHalf[j], upperHalf[i]];
      }
      bag.push(...lowerHalf, ...upperHalf);
      pairIdx += chunkCount;
    }
  }
  // Generate an authentic 2D physics-packed fruit pile above the V-funnel slope:
  // Upper fruits nestle directly into the valleys between lower fruits in true physical contact.
  const radius = 40;
  const colMinX = 64;
  const colMaxX = W - 64;
  const colStep = (colMaxX - colMinX) / (cols - 1);

  const placed = [];
  const tiles = [];

  for (let idx = 0; idx < bag.length; idx++) {
    const row = Math.floor(idx / cols);
    const c = idx % cols;
    const stagger = (row % 2 === 1 ? 0.44 : -0.16) * colStep;
    const jitterX = (rand() - 0.5) * 22;
    let x = Math.max(56, Math.min(W - 56, Math.round(colMinX + c * colStep + stagger + jitterX)));

    const kind = bag[idx];
    const physR = getFruitPhysR(kind);
    let restY = getPileFloorY(x, physR);
    for (const p of placed) {
      const minDist = physR + (p.physR || 31) + 14;
      const dx = Math.abs(x - p.x);
      if (dx < minDist) {
        const dy = Math.sqrt(minDist * minDist - dx * dx) + 12;
        const candidateY = p.targetY - dy;
        if (candidateY < restY) {
          restY = candidateY;
        }
      }
    }
    const targetY = Math.round(restY);
    // Ice-encased fruits appear from row 2 all the way to the top of the level (more frequent in mid/late rows)
    const canFreeze = levelIndex >= 1 && row >= 2;
    const baseModulo = Math.max(4, 10 - Math.floor(levelIndex / 2));
    const freezeModulo = row >= 7 ? Math.max(4, baseModulo - 2) : baseModulo;
    const isFrozen = canFreeze && ((idx + row) % freezeModulo === 3);

    const t = {
      id: idx,
      kind,
      col: c,
      row,
      x,
      y: targetY - 42 - Math.min(row, 6) * 6,
      targetX: x,
      targetY,
      vx: 0,
      vy: 0,
      rot: 0,
      r: radius,
      physR,
      frozen: isFrozen ? 1 : 0,
      removed: false,
      falling: false,
      shake: 0,
      bumpX: 0,
      bumpY: 0,
      bumpT: 0,
      scale: 1,
      scaleX: 1,
      scaleY: 1,
    };
    placed.push(t);
    tiles.push(t);
  }

  // Release the first 7 rows (row 0..6, ~49 fruits) onto the screen initially:
  // fills the board richly up to y ≈ 215 while still leaving a clean ~70px breathing gap
  // below the top header so every row-clear cascade is clearly visible from top to bottom!
  state.maxVisibleRow = 6;
  const initialScreenTiles = tiles.filter((t) => t.row <= state.maxVisibleRow);
  solvePileEquilibrium(initialScreenTiles, levelIndex);
  for (const t of tiles) {
    if (t.row <= state.maxVisibleRow) {
      t.x = t.targetX;
      t.y = t.targetY - 40; // crisp entry drop-in on level start
    } else {
      t.targetY = 60 - (t.row - state.maxVisibleRow) * 76;
      t.y = t.targetY;
    }
    t.vx = 0;
    t.vy = 0;
    t.rot = 0;
  }
  return tiles;
}

function aliveTiles() {
  return state.tiles.filter((t) => !t.removed && !t.falling);
}

function visibleAliveTiles() {
  // Only tiles within the visible playfield below the top header (y >= 140)
  return state.tiles.filter((t) => !t.removed && !t.falling && t.y >= 140);
}

/**
 * Settles a single fruit from `startX` by alternating vertical gravity drop and
 * single-shoulder arc sliding until it rests on the V-trough floor or in a stable 2-point V-valley.
 */
function settleOneFruit(startX, physR, placed) {
  const minX = 52;
  const maxX = W - 52;
  let x = Math.max(minX, Math.min(maxX, startX));

  for (let step = 0; step < 3; step++) {
    // 1. Drop straight down at current x until hitting V-trough floor or highest lower fruit (with airy 12px breathing room)
    let y = getPileFloorY(x, physR);
    let primary = null;
    for (let i = 0; i < placed.length; i++) {
      const p = placed[i];
      const minDist = physR + (p.physR || 31) + 14;
      const dx = Math.abs(x - p.targetX);
      if (dx < minDist) {
        const dy = Math.sqrt(minDist * minDist - dx * dx) + 12;
        const candY = p.targetY - dy;
        if (candY < y) {
          y = candY;
          primary = p;
        }
      }
    }

    if (!primary) return { x: Math.round(x), y: Math.round(y) };

    // 2. Check all fruits supporting at (x, y)
    let leftSup = null;
    let rightSup = null;
    for (let i = 0; i < placed.length; i++) {
      const p = placed[i];
      const minDist = physR + (p.physR || 31) + 14;
      const dx = x - p.targetX;
      const absDx = Math.abs(dx);
      if (absDx < minDist) {
        const dy = Math.sqrt(minDist * minDist - absDx * absDx) + 12;
        if (Math.abs(y - (p.targetY - dy)) <= 3) {
          if (dx > 9) leftSup = p;
          else if (dx < -9) rightSup = p;
          else {
            leftSup = p;
            rightSup = p;
          }
        }
      }
    }

    if (leftSup && rightSup) {
      return { x: Math.round(x), y: Math.round(y) };
    }

    // 3. Perched on a single shoulder: roll gently into the adjacent valley
    const slideDir = leftSup ? 1 : -1;
    let rolledX = x;
    let rolledY = y;
    let hitSecondSupport = false;

    for (let s = 4; s <= 48; s += 4) {
      const nx = Math.max(minX, Math.min(maxX, x + slideDir * s));
      if (nx === rolledX) break;

      let reqY = getPileFloorY(nx, physR);
      for (let i = 0; i < placed.length; i++) {
        const p = placed[i];
        const minDist = physR + (p.physR || 31) + 14;
        const dx = Math.abs(nx - p.targetX);
        if (dx < minDist) {
          const dy = Math.sqrt(minDist * minDist - dx * dx) + 12;
          const candY = p.targetY - dy;
          if (candY < reqY) reqY = candY;
        }
      }

      if (reqY > rolledY + 0.5) {
        rolledX = nx;
        rolledY = reqY;
      } else {
        hitSecondSupport = true;
        break;
      }
    }

    if (rolledY - y >= 10) {
      x = rolledX;
      if (hitSecondSupport) {
        return { x: Math.round(rolledX), y: Math.round(rolledY) };
      }
    } else {
      return { x: Math.round(x), y: Math.round(y) };
    }
  }
  return { x: Math.round(x), y: Math.round(getPileFloorY(x, physR)) };
}

function solvePileEquilibrium(tileList, levelIndex = state.level) {
  const n = tileList.length;
  if (n === 0) return;

  if (levelIndex === 0) {
    const sorted = tileList.slice().sort((a, b) => b.targetY - a.targetY);
    const placed = [];
    for (const t of sorted) {
      const physR = t.physR || getFruitPhysR(t.kind);
      let restY = Math.round(getPileFloorY(t.targetX, physR));
      for (const p of placed) {
        if (Math.abs(t.targetX - p.targetX) < 30) {
          restY = Math.min(restY, Math.round(p.targetY - physR * 2.25));
        }
      }
      t.targetY = restY;
      placed.push(t);
    }
    return;
  }

  const sorted = tileList.slice().sort((a, b) => b.targetY - a.targetY || a.id - b.id);
  const placed = [];
  for (const t of sorted) {
    const pos = settleOneFruit(t.targetX || t.x, t.physR || getFruitPhysR(t.kind), placed);
    t.targetX = pos.x;
    t.targetY = pos.y;
    placed.push(t);
  }
}

/**
 * Simulates a complete single-tap Pachinko / pegboard drop from `tile`'s current position:
 * - The fruit falls under gravity and deflects/rolls around single-shoulder obstacles below it.
 * - Outcome A (`escaped: true`): It finds a continuous physical path around obstacles all the way
 *   down to the V-slope floor -> launches into the crate chute in ONE click!
 * - Outcome B (`escaped: false`): It gets wedged in a genuine 2-fruit V-pocket (or dead-end against wall)
 *   -> settles into that exact pocket `(finalX, finalY)` and is 100% locked (0 movement on repeat clicks!).
 */
function simulatePachinkoDrop(tile, pool) {
  const r1 = tile.physR || getFruitPhysR(tile.kind);
  const minX = 48;
  const maxX = W - 48;
  let x = Math.max(minX, Math.min(maxX, tile.targetX || tile.x));
  let y = tile.targetY || tile.y;

  const others = (pool || state.tiles).filter(
    (o) => o.id !== tile.id && !o.removed && !o.falling && o.row <= state.maxVisibleRow
  );

  if (state.level === 0) {
    // Level 1 tutorial uses simple vertical column check
    const blockers = [];
    for (const o of others) {
      const oy = o.targetY || o.y;
      const ox = o.targetX || o.x;
      if (oy > y + 10 && Math.abs(ox - x) < 42) {
        blockers.push(o);
      }
    }
    return {
      escaped: blockers.length === 0,
      finalX: Math.round(x),
      finalY: Math.round(y),
      droppedDist: 0,
      blockers,
    };
  }

  const touchedBlockers = [];

  for (let step = 0; step < 8; step++) {
    const floorY = getPileFloorY(x, r1);
    if (y >= floorY - 5) {
      return { escaped: true, finalX: Math.round(x), finalY: Math.round(y), droppedDist: Math.round(y - (tile.targetY || tile.y)), blockers: touchedBlockers };
    }

    // 1. Drop straight down at current `x` until hitting the V-slope floor or the highest lower fruit
    let stopY = floorY;
    let hitFruit = null;
    for (let i = 0; i < others.length; i++) {
      const p = others[i];
      const px = p.targetX || p.x;
      const py = p.targetY || p.y;
      if (py <= y + 2) continue;
      const minDist = (r1 + (p.physR || 31)) * 0.96;
      const dx = Math.abs(x - px);
      if (dx < minDist) {
        const dy = Math.sqrt(minDist * minDist - dx * dx);
        const candY = py - dy;
        if (candY < stopY) {
          stopY = candY;
          hitFruit = p;
        }
      }
    }

    y = Math.max(y, stopY);
    if (!hitFruit || y >= floorY - 5) {
      return { escaped: true, finalX: Math.round(x), finalY: Math.round(y), droppedDist: Math.round(y - (tile.targetY || tile.y)), blockers: touchedBlockers };
    }

    if (!touchedBlockers.includes(hitFruit)) touchedBlockers.push(hitFruit);

    // 2. Check all fruits in contact at `(x, y)` to see if wedged in a 2-sided V-pocket or on a single shoulder
    let leftSup = null;
    let rightSup = null;
    for (let i = 0; i < others.length; i++) {
      const p = others[i];
      const px = p.targetX || p.x;
      const py = p.targetY || p.y;
      if (py <= y) continue;
      const minDist = (r1 + (p.physR || 31)) * 0.96;
      const dx = x - px; // positive = tile is to the RIGHT of supporter p
      const absDx = Math.abs(dx);
      if (absDx < minDist) {
        const dy = Math.sqrt(minDist * minDist - absDx * absDx);
        if (Math.abs(y - (py - dy)) <= 3.5) {
          if (!touchedBlockers.includes(p)) touchedBlockers.push(p);
          if (dx > 5) leftSup = p;
          else if (dx < -5) rightSup = p;
          else {
            leftSup = p;
            rightSup = p;
          }
        }
      }
    }

    // Wedged in a 2-fruit V-pocket (or balanced dead-center within ±5px on top of a blocker) -> cannot pass!
    if (leftSup && rightSup) {
      break;
    }

    // 3. Single shoulder contact! Roll/deflect along the curved shoulder toward the open side
    const slideDir = leftSup ? 1 : -1;
    let rolledX = x;
    let rolledY = y;
    let clearedShoulder = false;

    for (let s = 4; s <= 72; s += 4) {
      const nx = Math.max(minX, Math.min(maxX, x + slideDir * s));
      if (nx === rolledX) break; // hit left/right board wall

      const nFloorY = getPileFloorY(nx, r1);
      let reqY = nFloorY;
      let nextHit = null;
      for (let i = 0; i < others.length; i++) {
        const p = others[i];
        const px = p.targetX || p.x;
        const py = p.targetY || p.y;
        if (py <= y - 6) continue;
        const minDist = (r1 + (p.physR || 31)) * 0.96;
        const dx = Math.abs(nx - px);
        if (dx < minDist) {
          const dy = Math.sqrt(minDist * minDist - dx * dx);
          const candY = py - dy;
          if (candY < reqY) {
            reqY = candY;
            nextHit = p;
          }
        }
      }

      // Keep rolling as long as gravity pulls it downward (reqY increases)
      if (reqY > rolledY + 0.4) {
        rolledX = nx;
        rolledY = reqY;
        const primarySup = leftSup || rightSup;
        const supMinDist = (r1 + (primarySup.physR || 31)) * 0.96;
        if (Math.abs(nx - (primarySup.targetX || primarySup.x)) >= supMinDist) {
          // Completely cleared the shoulder horizontally! Continue free-fall in next step
          clearedShoulder = true;
          break;
        }
      } else {
        if (nextHit && !touchedBlockers.includes(nextHit)) touchedBlockers.push(nextHit);
        break;
      }
    }

    if (rolledY - y >= 4) {
      x = rolledX;
      y = rolledY;
      if (!clearedShoulder) {
        // Hit an opposing shoulder at the bottom of the valley -> settled in pocket!
        break;
      }
    } else {
      break;
    }
  }

  const startX = tile.targetX || tile.x;
  const startY = tile.targetY || tile.y;
  const droppedDist = Math.round(Math.hypot(x - startX, y - startY));
  return {
    escaped: false,
    finalX: Math.round(x),
    finalY: Math.round(y),
    droppedDist,
    blockers: touchedBlockers,
  };
}

function isUnblockedAtEquilibrium(tile, pool) {
  if (tile.frozen > 0) return false;
  return simulatePachinkoDrop(tile, pool).escaped;
}

function hasUnblockedPairOnScreen() {
  const pool = aliveTiles().filter((t) => t.row <= state.maxVisibleRow);
  const unblocked = pool.filter((t) => isUnblockedAtEquilibrium(t, pool));
  const pendingKinds = [...state.slot, ...state.falling.map((f) => f.kind)];
  if (pendingKinds.length > 0) {
    const topKind = pendingKinds[pendingKinds.length - 1];
    if (unblocked.some((t) => t.kind === topKind)) return true;
  }
  if (pendingKinds.length <= SLOT_LIMIT - 2) {
    const seen = new Set();
    for (const t of unblocked) {
      if (seen.has(t.kind)) return true;
      seen.add(t.kind);
    }
  }
  return false;
}

/**
 * Smoothly animates any fruit whose current (x, y) is above/away from its static equilibrium
 * (targetX, targetY), and sleeps completely (zero movement, zero squash) once settled!
 */
function stepPilePhysics(tileList) {
  if (state.pileSettling <= 0) return;
  const dt = state.dt || 1;
  let anyMoving = false;

  for (let i = 0; i < tileList.length; i++) {
    const t = tileList[i];
    const dx = t.targetX - t.x;
    const dy = t.targetY - t.y;

    if (Math.abs(dx) > 0.35 || Math.abs(dy) > 0.35 || Math.abs(t.vx) > 0.15 || Math.abs(t.vy) > 0.15) {
      anyMoving = true;

      // Smooth lateral roll toward valley pocket
      const lerpX = 1 - Math.pow(1 - 0.22, dt);
      t.vx = dx * lerpX;
      t.x += t.vx;
      if (Math.abs(dx) > 1.2) {
        t.rot = Math.max(-0.42, Math.min(0.42, (t.rot || 0) + (t.vx / t.r) * 0.65));
      } else {
        t.rot = (t.rot || 0) * Math.pow(0.85, dt);
      }

      // Gravity acceleration downward toward targetY (snappy 60Hz baseline scaled by dt)
      if (dy > 0) {
        t.vy = Math.min(16, (t.vy || 0) + 1.25 * dt);
        t.y += t.vy * dt;
        if (t.y >= t.targetY) {
          const impactSpeed = t.vy;
          t.y = t.targetY;
          if (impactSpeed > 5.5) {
            const squash = Math.min(0.11, impactSpeed * 0.009);
            t.scaleX = 1 + squash;
            t.scaleY = 1 - squash;
          }
          t.vy = -impactSpeed * 0.18;
          if (Math.abs(t.vy) < 1.2) t.vy = 0;
        }
      } else {
        t.y += dy * (1 - Math.pow(1 - 0.35, dt));
        t.vy = 0;
      }
    } else {
      t.x = t.targetX;
      t.y = t.targetY;
      t.vx = 0;
      t.vy = 0;
      t.rot = (t.rot || 0) * Math.pow(0.85, dt);
      if (Math.abs(t.rot) < 0.01) t.rot = 0;
    }
  }

  if (anyMoving) {
    state.pileSettling = Math.max(state.pileSettling - dt, 2);
  } else {
    state.pileSettling = 0;
  }
}

/**
 * Checks if `tile` is physically blocked from dropping onto the V-slope:
 * Prioritizes fruits in direct physical contact underneath (`dist < r * 2.15`) so blocked indicators
 * always highlight the actual supporting fruit holding it up, or fruits directly in its vertical fall path.
 */
function findBlockingTiles(tile) {
  const res = simulatePachinkoDrop(tile);
  if (res.escaped) return [];
  if (res.blockers.length > 0) return res.blockers;

  // Fallback: closest lower fruit
  const r1 = tile.physR || getFruitPhysR(tile.kind);
  const tx = tile.targetX || tile.x;
  const ty = tile.targetY || tile.y;
  const list = [];
  for (const other of state.tiles) {
    if (other.id === tile.id || other.removed || other.falling || other.row > state.maxVisibleRow) continue;
    const dy = (other.targetY || other.y) - ty;
    if (dy <= 6) continue;
    const dist = Math.hypot((other.targetX || other.x) - tx, dy);
    list.push({ tile: other, dist });
  }
  list.sort((a, b) => a.dist - b.dist);
  return list.map((b) => b.tile);
}

function findBlockingTile(tile) {
  const list = findBlockingTiles(tile);
  return list.length ? list[0] : null;
}

function blocked(tile) {
  return !simulatePachinkoDrop(tile).escaped;
}

/**
 * Row-by-row gravity progression ("消完第一排，整体下滑一排"):
 * - While the current bottom row on the V-trough floor still has fruits, upper fruits stay stably
 *   in place and the game NEVER auto-drops reserve rows just to hand out free pairs!
 * - Players must use the 4 wooden crates strategically to dig out deeper fruits, or spend tools/revive.
 * - Only when the bottom floor row is completely cleared (0 left on floor), or on-screen fruits drop
 *   below 2 rows (< 14 fruits), or `forceAll` is triggered by a tool, does the pile cascade down a row!
 */
function settleColumns(forceAll = false) {
  const active = aliveTiles();
  if (!active.length) return;

  if (state.level === 0) {
    solvePileEquilibrium(active, state.level);
    state.pileSettling = 45;
    return;
  }

  const cols = LEVELS[state.level].cols || 7;
  const released = active.filter((t) => t.row <= state.maxVisibleRow);
  const remainingOnFloor = released.filter((t) => {
    const r1 = t.physR || getFruitPhysR(t.kind);
    return t.targetY >= getPileFloorY(t.targetX, r1) - 18;
  });

  const needCascade =
    forceAll ||
    remainingOnFloor.length === 0 ||
    released.length <= cols * 2;

  if (!needCascade) {
    return;
  }

  // Release 1 reserve row (or up to 2 if screen is very sparse after bomb/revive)
  let addedRows = 0;
  while (
    addedRows < 2 &&
    active.some((t) => t.row > state.maxVisibleRow) &&
    (addedRows === 0 || active.filter((t) => t.row <= state.maxVisibleRow).length < cols * 5)
  ) {
    state.maxVisibleRow++;
    addedRows++;
    for (const t of active) {
      if (t.row === state.maxVisibleRow && t.y < 130) {
        t.y = 128 - (addedRows - 1) * 45;
      }
    }
    const pool = active.filter((t) => t.row <= state.maxVisibleRow);
    solvePileEquilibrium(pool, state.level);
  }

  if (addedRows === 0) {
    const pool = active.filter((t) => t.row <= state.maxVisibleRow);
    solvePileEquilibrium(pool, state.level);
  }

  state.pileSettling = 48;
}

function startLevel(index) {
  state.level = Math.max(0, Math.min(LEVELS.length - 1, index));
  save.level = state.level;
  const cfg = LEVELS[state.level];
  state.total = cfg.total;
  state.cleared = 0;
  state.combo = 0;
  state.lastClearAt = 0;
  state.startedAt = nowMs();
  state.reviveCount = 0;
  state.coinToolsUsed = 0;
  state.tools = state.level === 0
    ? { remove: 1, shake: 1, shuffle: 1 }
    : { remove: 0, shake: 0, shuffle: 0 };
  state.tiles = buildPileLayout(state.level);
  state.slot = [];
  state.falling = [];
  state.mergingPairs = [];
  state.shockwaves = [];
  state.confetti = [];
  state.sparks = [];
  state.texts = [];
  state.blockArcs = [];
  state.comboBanner = null;
  state.boardShake = 0;
  state.pileSettling = 36;
  state.running = true;
  writeSave();
  hideOverlay();
}

function slotAnchor(index) {
  // 4-slot vertical wooden crate chute (x = 360)
  // Slot 0..3 align 1:1 with the 4 wooden crates stacked above the woven basket!
  return {
    x: W / 2,
    y: 1138 - index * 50,
  };
}

function shatterIceShell(tile) {
  tile.frozen = 0;
  tile.shake = 18;
  tile.scale = 1.2;
  Audio.play("ice_break");
  Platform.vibrate("medium");
  // Spawn icy crystal shards
  for (let i = 0; i < 18; i++) {
    const a = (Math.PI * 2 * i) / 18 + (Math.random() - 0.5) * 0.25;
    const speed = 3.5 + Math.random() * 5.5;
    state.sparks.push({
      x: tile.x,
      y: tile.y,
      vx: Math.cos(a) * speed,
      vy: Math.sin(a) * speed - 2.5,
      r: 4 + Math.random() * 4.5,
      color: i % 2 === 0 ? "#d6f8ff" : "#7ce0ff",
      isWedge: true,
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 0.3,
      life: 24 + Math.floor(Math.random() * 10),
    });
  }
  state.texts.push({
    x: tile.x,
    y: Math.max(155, tile.y - 40),
    text: "破冰解封!",
    color: "#e6fcff",
    stroke: "#165284",
    life: 32,
  });
}

function pickTile(tile) {
  if (!state.running) return;
  if (state.slot.length + state.falling.length >= SLOT_LIMIT) {
    Audio.play("locked");
    return;
  }

  // Ice-encased fruits CANNOT be tapped open for free!
  // They are shattered by clearing a pair (shockwave cracks the lowest frozen fruit) or by using the "震动" tool!
  if (tile.frozen > 0) {
    Audio.play("locked");
    Platform.vibrate("medium");
    tile.shake = 16;
    tile.scaleX = 1.1;
    tile.scaleY = 0.9;
    state.texts.push({
      x: tile.x,
      y: Math.max(155, tile.y - 42),
      text: "冰封中! 消除配对或用震动破冰",
      color: "#e6fcff",
      stroke: "#165284",
      life: 34,
    });
    return;
  }

  const sim = simulatePachinkoDrop(tile);
  if (!sim.escaped) {
    Audio.play("locked");
    Platform.vibrate("medium");

    // If there was room to slide/drop into a deeper dead-end valley, move it there once and lock!
    if (sim.droppedDist >= 8 && (sim.finalY - tile.targetY >= 6)) {
      tile.targetX = sim.finalX;
      tile.targetY = sim.finalY;
      state.pileSettling = Math.max(state.pileSettling, 28);
    }

    const blockers = sim.blockers.length ? sim.blockers : findBlockingTiles(tile);
    const blocker = blockers[0];

    if (blocker) {
      const dx = blocker.x - tile.targetX;
      const dy = blocker.y - tile.targetY;
      const dist = Math.max(1, Math.hypot(dx, dy));
      tile.bumpX = (dx / dist) * 10;
      tile.bumpY = (dy / dist) * 10;
      tile.bumpT = 12;
      tile.shake = 14;
      tile.scaleX = 1.1;
      tile.scaleY = 0.9;

      blockers.slice(0, 3).forEach((b, idx) => {
        b.shake = Math.max(b.shake, 14 - idx * 4);
        b.scaleX = 1.08 - idx * 0.02;
        b.scaleY = 0.92 + idx * 0.02;
      });

      state.blockArcs.push({
        x1: tile.targetX,
        y1: tile.targetY,
        x2: blocker.x,
        y2: blocker.y,
        cx: (tile.targetX + blocker.x) / 2,
        cy: (tile.targetY + blocker.y) / 2,
        life: 26,
        maxLife: 26,
      });
    }

    state.texts.push({
      x: tile.targetX,
      y: Math.max(155, tile.targetY - 42),
      text: sim.droppedDist >= 8 ? "滑落卡住!" : "被下方挡住!",
      color: "#fff5f5",
      stroke: "#a8130d",
      life: 30,
    });
    return;
  }

  // Escaped! Launch fruit with real Pachinko pinball deflection around board fruits + V-slope rolling + chute
  tile.falling = true;
  Audio.play("pick");
  Platform.vibrate("light");
  const destIdx = state.slot.length + state.falling.length;
  const dest = slotAnchor(destIdx);
  const inCenterThroat = Math.abs(tile.x - W / 2) <= 46 && tile.y >= 700;

  state.falling.push({
    tile,
    kind: tile.kind,
    x: tile.x,
    y: tile.y,
    vx: inCenterThroat ? (W / 2 - tile.x) * 0.14 : 0,
    vy: 3.4,
    speed: 7.5,
    r: 35,
    physR: tile.physR || getFruitPhysR(tile.kind),
    phase: inCenterThroat ? "chute" : "dropToSlope",
    tx: dest.x,
    ty: dest.y,
    rot: tile.rot || 0,
    vrot: (tile.x < W / 2 ? 1 : -1) * 0.1,
    scaleX: 0.94,
    scaleY: 1.06,
  });

  settleColumns();
}

function updateFalling() {
  if (!state.falling.length) return;
  const dt = state.dt || 1;
  let entered = false;

  // Tangent unit vector of the V-slope: dx = 304, dy = 190 -> length = 358.5
  const slopeCos = 0.848;
  const boardObstacles = state.tiles.filter((o) => !o.removed && !o.falling && o.row <= state.maxVisibleRow);

  for (let i = state.falling.length - 1; i >= 0; i--) {
    const f = state.falling[i];
    const targetIdx = Math.min(SLOT_LIMIT - 1, state.slot.length + (state.falling.length - 1 - i));
    const dest = slotAnchor(targetIdx);
    f.tx = dest.x;
    f.ty = dest.y;

    // Recover elastic squash/stretch toward 1
    const recover = 1 - Math.pow(1 - 0.28, dt);
    f.scaleX += (1 - (f.scaleX || 1)) * recover;
    f.scaleY += (1 - (f.scaleY || 1)) * recover;

    if (f.phase === "dropToSlope") {
      // Phase 1: Free-fall with real-time Pachinko circle-circle bounce/deflection off lower fruits!
      f.vy = Math.min(19, f.vy + 1.35 * dt);
      f.vx *= Math.pow(0.92, dt);
      f.x += f.vx * dt;
      f.y += f.vy * dt;

      const r1 = f.physR || 31;
      for (let k = 0; k < boardObstacles.length; k++) {
        const ob = boardObstacles[k];
        const r2 = ob.physR || 31;
        const minDist = (r1 + r2) * 0.94;
        const dx = f.x - ob.x;
        const dy = f.y - ob.y;
        if (Math.abs(dx) >= minDist || Math.abs(dy) >= minDist) continue;
        const dist = Math.hypot(dx, dy) || 0.01;
        if (dist < minDist) {
          // Push falling fruit out along collision normal and impart lateral bounce velocity!
          let nx = dx / dist;
          const ny = dy / dist;
          if (Math.abs(nx) < 0.08) nx = f.x < W / 2 ? 0.25 : -0.25;
          const overlap = minDist - dist;
          f.x += nx * overlap;
          f.y += Math.max(0, ny * overlap * 0.5);
          f.vx = nx * Math.max(4.5, f.vy * 0.55);
          f.vrot = nx * 0.16;
          // Jostle the obstacle fruit it brushed against for tactile feedback!
          if (!ob.shake) {
            ob.shake = 8;
            ob.scaleX = 1.06;
            ob.scaleY = 0.94;
          }
        }
      }

      f.x = Math.max(48, Math.min(W - 48, f.x));
      f.rot += f.vrot * 0.65 * dt;

      const slopeSurfaceY = getSlopeY(f.x) - f.r * 0.92;
      if (Math.abs(f.x - W / 2) <= 46 && f.y >= 880) {
        f.phase = "chute";
        f.speed = Math.max(9, f.vy);
      } else if (f.y >= slopeSurfaceY) {
        f.y = slopeSurfaceY;
        f.phase = "slideSlope";
        f.speed = Math.max(8.2, Math.hypot(f.vx, f.vy) * 0.8);
        f.scaleX = 1.12;
        f.scaleY = 0.88;
      }
    } else if (f.phase === "slideSlope") {
      // Phase 2: Roll smoothly along the V-funnel ice slope toward the center throat (x = 360)
      const dir = f.x < W / 2 ? 1 : -1;
      f.speed = Math.min(20, f.speed + 0.95 * dt);
      const stepDist = f.speed * dt;
      f.x += dir * stepDist * slopeCos;
      f.y = getSlopeY(f.x) - f.r * 0.92;
      f.rot += (dir * stepDist) / f.r;

      if ((dir === 1 && f.x >= 322) || (dir === -1 && f.x <= 398)) {
        f.phase = "chute";
        f.vy = Math.max(10, f.speed * 0.78);
        f.vrot = dir * 0.16;
      }
    } else {
      // Phase 3: Curve smoothly into the vertical chute (x = 360) and accelerate into the target crate
      f.x += (W / 2 - f.x) * (1 - Math.pow(1 - 0.36, dt));
      f.vy = Math.min(22, (f.vy || 10) + 1.45 * dt);
      f.y += f.vy * dt;
      f.rot += f.vrot * 0.75 * dt;
      if (f.vy > 14 && f.y < f.ty - 30) {
        f.scaleX = 0.93;
        f.scaleY = 1.07;
      }

      if (f.y >= f.ty) {
        f.y = f.ty;
        f.tile.removed = true;
        f.tile.falling = false;
        state.falling.splice(i, 1);

        state.slot.push(f.kind);
        state.slotBounce = state.slotBounce || [];
        state.slotBounce[state.slot.length - 1] = 1;
        entered = true;
      }
    }
  }
  if (entered || state.slot.length >= SLOT_LIMIT) resolveSlot();
}

function resolveSlot() {
  // Check for any two adjacent identical fruits in the vertical stack (top-down priority)
  let matchIdx = -1;
  for (let i = state.slot.length - 2; i >= 0; i--) {
    if (state.slot[i] === state.slot[i + 1]) {
      matchIdx = i;
      break;
    }
  }

  if (matchIdx !== -1) {
    const clearedKind = state.slot[matchIdx];
    const p1 = slotAnchor(matchIdx);
    const p2 = slotAnchor(matchIdx + 1);
    state.slot.splice(matchIdx, 2);

    state.cleared += CLEAR_COUNT;
    // Record cleared fruit in fruit collection stats
    save.fruitStats[clearedKind] = (save.fruitStats[clearedKind] || 0) + CLEAR_COUNT;

    const now = nowMs();
    state.combo = now - state.lastClearAt <= COMBO_WINDOW ? state.combo + 1 : 1;
    state.lastClearAt = now;

    const reward = 3 * state.combo;
    state.coins += reward;
    save.coins = state.coins;
    writeSave();

    const burstX = W / 2;
    const burstY = (p1.y + p2.y) / 2;
    const theme = FRUIT_JUICE_COLORS[clearedKind % FRUIT_JUICE_COLORS.length] || FRUIT_JUICE_COLORS[0];

    // 1. Add pair-merge collision animation (2 fruits magnet-snap together, flash white-gold, then burst!)
    state.mergingPairs.push({
      kind: clearedKind,
      x: burstX,
      y1: p1.y,
      y2: p2.y,
      midY: burstY,
      t: 0,
      maxT: 11,
      color: theme.main,
    });

    // 2. Add expanding shockwave ring + juice sparks
    state.shockwaves.push({
      x: burstX,
      y: burstY,
      r: 16,
      maxR: 135 + Math.min(60, state.combo * 14),
      color: state.combo >= 2 ? "#ffe84d" : theme.light,
      lineWidth: 9,
      life: 20,
      maxLife: 20,
    });
    spawnSparks(burstX, burstY, clearedKind);
    state.boardShake = Math.min(18, 6 + state.combo * 2);
    if (state.combo >= 2) {
      state.comboFlash = 28;
      state.comboBanner = {
        combo: state.combo,
        life: 44,
        maxLife: 44,
      };
      Platform.vibrate("medium");
    }

    // Pair-clear shockwave automatically shatters the lowest visible ice-encased fruit on the board!
    const frozenOnScreen = visibleAliveTiles()
      .filter((t) => t.frozen > 0)
      .sort((a, b) => b.y - a.y);
    if (frozenOnScreen.length > 0) {
      const fz = frozenOnScreen[0];
      state.shockwaves.push({
        x: fz.x,
        y: fz.y,
        r: 12,
        maxR: 92,
        color: "#7ce8ff",
        lineWidth: 6,
        life: 16,
        maxLife: 16,
      });
      shatterIceShell(fz);
    }
    const fruitName = FRUITS[clearedKind % FRUITS.length].name;
    state.texts.push({
      x: W / 2,
      y: burstY - 36,
      text: state.combo > 1 ? `连消 x${state.combo}  ${fruitName}+${reward}` : `${fruitName}消除! +${reward}`,
      color: state.combo > 2 ? "#ffe838" : "#fffef0",
      stroke: "#4a5d13",
      life: 46,
    });

    if (state.combo > 1) {
      const stepIdx = Math.min(5, state.combo);
      Audio.play("combo" + stepIdx);
    } else {
      Audio.play("clear");
    }

    // Check if splicing exposed another adjacent pair in the stack (Chain Reaction!)
    for (let i = state.slot.length - 2; i >= 0; i--) {
      if (state.slot[i] === state.slot[i + 1]) {
        setTimeout(() => resolveSlot(), 180);
        return;
      }
    }

    if (state.cleared >= state.total) {
      state.running = false;
      const elapsedSec = (now - state.startedAt) / 1000;
      const par = LEVELS[state.level].parSec;
      const stars = elapsedSec <= par ? 3 : elapsedSec <= par * 1.45 ? 2 : 1;
      const bonus = stars * 10;
      state.coins += bonus;
      save.coins = state.coins;
      const clearedLevel = state.level;
      const nextLevel = (clearedLevel + 1) % LEVELS.length;
      save.stars[clearedLevel] = Math.max(stars, save.stars[clearedLevel] || 0);
      save.unlocked = Math.max(save.unlocked, Math.min(LEVELS.length, clearedLevel + 2));
      save.level = nextLevel;
      writeSave();
      Audio.play("win");
      Platform.vibrate("heavy");
      spawnVictoryConfetti();
      const beatPct = Math.min(99, Math.max(72, Math.round(99 - (elapsedSec / par) * 8)));
      setTimeout(() => {
        showOverlay(
          `第 ${clearedLevel + 1} 关通关！`,
          `用时 ${elapsedSec.toFixed(1)} 秒 · 击败全国 ${beatPct}% 玩家！\n通关星级奖励 +${bonus} 金币（当前金币：${state.coins}）`,
          [
            { label: "炫耀战绩", style: "secondary", action: () => shareVictory(clearedLevel + 1, elapsedSec, beatPct, nextLevel) },
            { label: "鲜果图鉴", style: "secondary", action: openFruitBook },
            { label: "返回主页", action: openHomeScreen },
            { label: "下一关", action: () => startLevel(nextLevel) },
          ],
          { kind: "victory", stars, createdAt: nowMs() }
        );
      }, 280);
    }
  }

  maybeFailFullSlot();
}

function maybeFailFullSlot() {
  if (!state.running || state.modal || state.homeMenu) return;
  if (state.slot.length < SLOT_LIMIT || state.falling.length > 0) return;
  state.running = false;
  Audio.play("fail");
  showFailOverlay();
}

function pushToolNotice(text) {
  Audio.play("locked");
  Platform.vibrate("medium");
  state.texts.push({
    x: W / 2,
    y: 470,
    text,
    color: "#fffef0",
    stroke: "#4a2806",
    life: 42,
  });
}

function clickableTiles() {
  const pool = aliveTiles().filter((t) => t.row <= state.maxVisibleRow);
  return pool
    .filter((t) => t.frozen <= 0 && t.y >= 150)
    .sort((a, b) => b.y - a.y);
}

function swapTileKind(a, b) {
  if (!a || !b || a === b) return;
  const kind = a.kind;
  a.kind = b.kind;
  b.kind = kind;
  a.physR = getFruitPhysR(a.kind);
  b.physR = getFruitPhysR(b.kind);
}

function placeKindOnTile(tile, kind, reserved) {
  if (!tile || tile.kind === kind) return true;
  const donor = aliveTiles().find((t) => t !== tile && !reserved.has(t) && t.kind === kind);
  if (!donor) return false;
  swapTileKind(tile, donor);
  return true;
}

function guaranteePlayablePair(options = {}) {
  const preferred = (options.preferred || []).filter((t) => t && !t.removed && !t.falling && t.frozen <= 0);
  const clickable = preferred.length ? preferred : clickableTiles();
  if (clickable.length < 2 && !(options.slotKind != null && clickable.length >= 1)) return false;
  const reserved = new Set();
  if (options.slotKind != null && clickable.length >= 1) {
    if (!placeKindOnTile(clickable[0], options.slotKind, reserved)) return false;
    reserved.add(clickable[0]);
  }
  const open = clickable.filter((t) => !reserved.has(t));
  if (open.length < 2) return options.slotKind != null;
  const partner = aliveTiles().find((t) => t !== open[0] && !reserved.has(t) && t.kind === open[0].kind);
  if (!partner) return false;
  if (partner !== open[1]) swapTileKind(open[1], partner);
  return true;
}

function showFailOverlay() {
  const actions = [
    { label: "选关", action: openMap },
    { label: "重玩本关", action: () => startLevel(state.level) },
  ];
  if ((state.reviveCount || 0) < MAX_REVIVES_PER_LEVEL) {
    const left = MAX_REVIVES_PER_LEVEL - (state.reviveCount || 0);
    actions.push({
      label: `看视频复活(${left})`,
      action: () => Rewards.grant("复活并移出顶部 3 个水果", () => {
        hideOverlay();
        revive();
        state.texts.push({
          x: W / 2,
          y: 430,
          text: "复活成功",
          color: "#fffef0",
          stroke: "#235c0b",
          life: 42,
        });
      }),
    });
  }
  showOverlay("木箱槽已满", "4 个木箱已装满且相邻水果未配对消除。", actions);
}

function revive() {
  state.reviveCount = (state.reviveCount || 0) + 1;
  state.running = true;
  const returned = returnSlotFruitsToBoard(3);
  const keptKind = state.slot.length ? state.slot[state.slot.length - 1] : null;
  if (state.level > 0) {
    guaranteePlayablePair({
      slotKind: keptKind,
      preferred: returned.filter((t) => t.y >= 150),
    });
  }
  Audio.play("tool");
}

function returnSlotFruitsToBoard(count) {
  const num = Math.min(count, state.slot.length);
  const taken = state.slot.splice(state.slot.length - num, num);
  const cols = LEVELS[state.level].cols || 7;
  const colMinX = 72;
  const colMaxX = W - 72;
  const colStep = (colMaxX - colMinX) / (cols - 1);
  const returned = [];

  taken.forEach((kind, i) => {
    const c = (i * 2 + 1) % cols;
    const x = colMinX + c * colStep;
    const y = 560 - i * 36;
    const tile = {
      id: state.tiles.length + i + 1000,
      kind,
      col: c,
      row: 0,
      x,
      y,
      targetX: x,
      targetY: y,
      vx: (i % 2 === 0 ? -1 : 1) * 2.5,
      vy: -4,
      rot: 0,
      r: 40,
      physR: getFruitPhysR(kind),
      frozen: 0,
      removed: false,
      falling: false,
      shake: 10,
      bumpX: 0,
      bumpY: 0,
      bumpT: 0,
      scale: 1.15,
      scaleX: 1.15,
      scaleY: 0.88,
    };
    state.tiles.push(tile);
    returned.push(tile);
  });
  settleColumns(true);
  return returned;
}

function toolBlockReason() {
  if (state.modal || !state.running) return "当前不能使用道具";
  if (state.falling.length > 0) return "水果下落中";
  if (state.slot.length >= SLOT_LIMIT) return "木箱已满，请先复活";
  return "";
}

function spendOrGrant(toolKey, label, effect) {
  const blockedReason = toolBlockReason();
  if (blockedReason) {
    pushToolNotice(blockedReason);
    return;
  }
  if (state.tools[toolKey] > 0) {
    state.tools[toolKey]--;
    effect();
    return;
  }
  if ((state.coinToolsUsed || 0) < MAX_COIN_TOOLS_PER_LEVEL && state.coins >= TOOL_COST) {
    state.coins -= TOOL_COST;
    state.coinToolsUsed = (state.coinToolsUsed || 0) + 1;
    save.coins = state.coins;
    writeSave();
    effect();
    return;
  }
  state.running = false;
  Rewards.grant(label, () => {
    state.running = true;
    effect();
  }, () => {
    state.running = true;
  });
}

function useEliminate() {
  const reason = toolBlockReason();
  if (reason) {
    pushToolNotice(reason);
    return;
  }
  const active = aliveTiles();
  if (active.length === 0 && state.slot.length === 0) {
    pushToolNotice("没有可消除的水果");
    return;
  }
  spendOrGrant("remove", "炸弹消除一对水果", () => {
    const targetKind = state.slot.length > 0 ? state.slot[state.slot.length - 1] : active[0].kind;
    let need = CLEAR_COUNT;

    for (let i = state.slot.length - 1; i >= 0 && need > 0; i--) {
      if (state.slot[i] === targetKind) {
        const p = slotAnchor(i);
        spawnSparks(p.x, p.y, targetKind);
        state.shockwaves.push({
          x: p.x,
          y: p.y,
          r: 14,
          maxR: 130,
          color: "#ff6830",
          lineWidth: 9,
          life: 20,
          maxLife: 20,
        });
        state.slot.splice(i, 1);
        need--;
      }
    }

    const matchingBoard = active
      .filter((t) => t.kind === targetKind)
      .sort((a, b) => b.y - a.y);

    for (const t of matchingBoard) {
      if (need <= 0) break;
      t.removed = true;
      spawnSparks(t.x, t.y, t.kind);
      state.shockwaves.push({
        x: t.x,
        y: t.y,
        r: 14,
        maxR: 130,
        color: "#ff6830",
        lineWidth: 9,
        life: 20,
        maxLife: 20,
      });
      need--;
    }

    state.boardShake = 16;
    state.cleared += CLEAR_COUNT - need;
    settleColumns(true);
    state.texts.push({
      x: W / 2,
      y: 680,
      text: "炸弹消一对!",
      color: "#fffef0",
      stroke: "#7a1c08",
      life: 42,
    });
    Audio.play("clear");
    resolveSlot();
  });
}

function useShake() {
  const reason = toolBlockReason();
  if (reason) {
    pushToolNotice(reason);
    return;
  }
  const list = aliveTiles();
  if (list.length < 2) {
    pushToolNotice("水果太少");
    return;
  }
  spendOrGrant("shake", "震动打散水果", () => {
    state.boardShake = 22;
    Platform.vibrate("heavy");
    let crackedCount = 0;
    list.forEach((t, idx) => {
      if (t.frozen > 0) {
        shatterIceShell(t);
        crackedCount++;
      }
      t.shake = 20;
      t.y -= 18 + (idx % 3) * 8;
      t.targetX = Math.max(56, Math.min(W - 56, t.targetX + ((idx % 2 === 0 ? 1 : -1) * 18)));
      t.scaleX = 1.14;
      t.scaleY = 0.86;
    });
    if (state.level > 0) guaranteePlayablePair();
    [0, 1].forEach((ringIdx) => {
      state.shockwaves.push({
        x: W / 2,
        y: 520,
        r: 24 + ringIdx * 40,
        maxR: 340,
        color: "#7ce8ff",
        lineWidth: 10 - ringIdx * 3,
        life: 24,
        maxLife: 24,
      });
    });
    settleColumns(true);
    state.texts.push({
      x: W / 2,
      y: 520,
      text: crackedCount > 0 ? `震动破冰 x${crackedCount}!` : "震出一对!",
      color: "#fffef0",
      stroke: "#235c0b",
      life: 38,
    });
    Audio.play("tool");
  });
}

function useShuffle() {
  const reason = toolBlockReason();
  if (reason) {
    pushToolNotice(reason);
    return;
  }
  const list = aliveTiles();
  if (list.length < 2) {
    pushToolNotice("水果太少");
    return;
  }
  spendOrGrant("shuffle", "整理重排水果", () => {
    const kinds = list.map((t) => t.kind);
    for (let i = kinds.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [kinds[i], kinds[j]] = [kinds[j], kinds[i]];
    }
    list.forEach((t, i) => {
      t.kind = kinds[i];
      t.physR = getFruitPhysR(t.kind);
    });
    const slotKind = state.slot.length ? state.slot[state.slot.length - 1] : null;
    if (state.level > 0) guaranteePlayablePair({ slotKind });
    list.forEach((t) => {
      if (t.row <= state.maxVisibleRow) {
        t.x = t.targetX + (W / 2 - t.targetX) * 0.28;
        t.y = t.targetY + (520 - t.targetY) * 0.28;
      }
      t.scale = 1.26;
      t.shake = 12;
    });
    state.pileSettling = 32;
    state.shockwaves.push({
      x: W / 2,
      y: 520,
      r: 20,
      maxR: 280,
      color: "#ffe14d",
      lineWidth: 8,
      life: 22,
      maxLife: 22,
    });
    state.texts.push({
      x: W / 2,
      y: 520,
      text: "整理出一对!",
      color: "#fffef0",
      stroke: "#235c0b",
      life: 38,
    });
    Audio.play("tool");
  });
}

function spawnSparks(x, y, kind = 0) {
  const theme = FRUIT_JUICE_COLORS[kind % FRUIT_JUICE_COLORS.length] || FRUIT_JUICE_COLORS[0];
  const palette = [theme.main, theme.light, theme.pulp, "#ffffff"];

  // Add a translucent juice splash ring on the ice
  state.stains.push({
    x,
    y,
    r: 18,
    maxR: 62 + Math.random() * 18,
    color: theme.main,
    life: 26,
    maxLife: 26,
  });

  // Spawn flying juice droplets + fruit pulp wedges
  for (let i = 0; i < 28; i++) {
    const a = (Math.PI * 2 * i) / 28 + (Math.random() - 0.5) * 0.25;
    const speed = 3.5 + Math.random() * 7.5;
    state.sparks.push({
      x,
      y,
      vx: Math.cos(a) * speed,
      vy: Math.sin(a) * speed - 3.0,
      r: 4.5 + Math.random() * 6,
      color: palette[i % palette.length],
      isWedge: i % 4 === 0,
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 0.25,
      life: 30 + Math.floor(Math.random() * 14),
    });
  }
}

function spawnVictoryConfetti() {
  const colors = ["#ff3b4a", "#ffe135", "#58d62b", "#36a9ff", "#ff8c14", "#f22c8a"];
  for (let i = 0; i < 64; i++) {
    state.confetti.push({
      x: W * (0.1 + Math.random() * 0.8),
      y: 120 + Math.random() * 240,
      vx: (Math.random() - 0.5) * 9,
      vy: -6 - Math.random() * 7,
      w: 10 + Math.random() * 8,
      h: 6 + Math.random() * 5,
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 0.28,
      color: colors[i % colors.length],
      life: 95 + Math.floor(Math.random() * 45),
    });
  }
}

function shareVictory(levelNum, elapsedSec, beatPct, nextLevel) {
  if (Platform.api && typeof Platform.api.shareAppMessage === "function") {
    try {
      Platform.api.shareAppMessage({
        title: `我在《冰谷水果消消》${elapsedSec.toFixed(1)}秒通关第${levelNum}关，击败全国${beatPct}%玩家！`,
      });
    } catch (_) {}
  }
  state.coins += 30;
  save.coins = state.coins;
  writeSave();
  Audio.play("tool");
  showOverlay(
    "分享成功 +30金币",
    `战绩卡片已生成：「第${levelNum}关 · ${elapsedSec.toFixed(1)}秒 · 超越全国 ${beatPct}% 玩家」\n获得分享奖励 +30 金币！`,
    [
      { label: "继续下一关", action: () => startLevel(nextLevel) },
    ]
  );
}

function getTodayKey() {
  const d = new Date();
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

function openDailyCheckin() {
  state.running = false;
  state.homeMenu = null;
  const today = getTodayKey();
  const signedToday = save.lastSignDate === today;
  const dayNum = (save.signDays % 7) + (signedToday ? 0 : 1);
  const rewardCoins = 15 + dayNum * 5;

  const actions = [];
  if (!signedToday) {
    actions.push({
      label: `签到领 +${rewardCoins}币`,
      action: () => {
        save.lastSignDate = today;
        save.signDays = (save.signDays || 0) + 1;
        state.coins += rewardCoins;
        save.coins = state.coins;

        writeSave();
        Audio.play("win");
        Platform.vibrate("medium");
        openDailyCheckin();
      },
    });
  }
  actions.push({
    label: "返回主页",
    style: "secondary",
    action: openHomeScreen,
  });
  actions.push({
    label: "进入游戏",
    action: () => { hideOverlay(); state.running = true; },
  });

  showOverlay(
    "每日签到有礼",
    signedToday
      ? `今日已签到（累计签到 ${save.signDays} 天）！\n已领取签到金币，明天再来可领更多奖励。`
      : `连续签到第 ${dayNum} 天奖励：+${rewardCoins} 金币。\n每日登录均可免费领取，助力通关。`,
    actions
  );
}

function openFruitBook() {
  state.running = false;
  state.homeMenu = null;
  const totalKinds = FRUITS.length;
  let unlockedKinds = 0;
  let claimableKind = -1;

  for (let i = 0; i < totalKinds; i++) {
    const count = save.fruitStats[i] || 0;
    if (count > 0) unlockedKinds++;
    if (count >= 6 && !save.claimedFruits[i] && claimableKind === -1) {
      claimableKind = i;
    }
  }

  const actions = [];
  if (claimableKind !== -1) {
    const fname = FRUITS[claimableKind].name;
    actions.push({
      label: `领${fname}+${BOOK_REWARD}币`,
      action: () => {
        save.claimedFruits[claimableKind] = true;
        state.coins += BOOK_REWARD;
        save.coins = state.coins;
        writeSave();
        Audio.play("win");
        Platform.vibrate("medium");
        openFruitBook();
      },
    });
  }
  actions.push({
    label: "返回主页",
    style: "secondary",
    action: openHomeScreen,
  });
  actions.push({
    label: "继续闯关",
    action: () => {
      hideOverlay();
      state.running = true;
    },
  });

  showOverlay(
    `鲜果图鉴 (${unlockedKinds}/${totalKinds})`,
    `累计消除满 6 颗同款鲜果，即可点亮金卡领取 +${BOOK_REWARD} 金币大奖！`,
    actions,
    { kind: "fruitBook" }
  );
}

function openHomeScreen() {
  state.running = false;
  hideOverlay();
  state.homeMenu = { hitBoxes: [] };
}

function openSettings() {
  state.running = false;
  state.homeMenu = null;
  const actions = [
    {
      label: Audio.muted ? "音效：已静音" : "音效：已开启",
      action: () => {
        Audio.muted = !Audio.muted;
        if (Audio.muted) Audio.pauseBgm();
        else Audio.startBgm();
        openSettings();
      },
    },
    {
      label: Audio.bgmMuted ? "背景音乐：关" : "背景音乐：开",
      action: () => {
        Audio.bgmMuted = !Audio.bgmMuted;
        if (Audio.bgmMuted) Audio.pauseBgm();
        else Audio.startBgm();
        openSettings();
      },
    },
    { label: "返回主页", style: "secondary", action: openHomeScreen },
    { label: "选关地图", action: openMap },
    { label: "重玩本关", action: () => startLevel(state.level) },
  ];
  if (!Platform.sidebarClaimed) {
    actions.push({
      label: "入口有礼 +100币",
      action: () => {
        if (Platform.api && typeof Platform.api.navigateToScene === "function") {
          try { Platform.api.navigateToScene({ scene: "sidebar" }); } catch (_) {}
        }
        Platform.sidebarClaimed = true;
        state.coins += 100;
        save.coins = state.coins;
        writeSave();
        Audio.play("win");
        openSettings();
      },
    });
  }
  actions.push({
    label: "继续游戏",
    action: () => { state.running = true; hideOverlay(); },
  });
  showOverlay(
    "游戏设置",
    `当前金币：${state.coins}   |   已解锁：${save.unlocked}/${LEVELS.length} 关\n抵制不良游戏，拒绝盗版游戏。注意自我保护，谨防受骗上当。\n适度游戏益脑，沉迷游戏伤身。合理安排时间，享受健康生活。`,
    actions
  );
}

function openAgeNotice() {
  state.running = false;
  showOverlay(
    "适龄提示（8+）",
    "（1）本游戏是一款休闲益智类游戏，适用于年满8周岁及以上的用户，建议未成年人在家长监护下使用游戏产品。\n（2）本游戏基于幻想虚构故事背景，画面采用卡通风格，色彩明快，配乐欢快，无基于历史和现实事件的改编内容。\n（3）本游戏没有设置用户实名认证系统和付费系统。\n（4）本游戏以趣味水果消除为游戏主题。游戏有助于用户锻炼手眼协调能力、空间观察力与逻辑思维能力，调动用户的积极情绪，培养抗挫与规划意识。",
    [
      { label: "我知道了", action: () => { state.running = true; hideOverlay(); } },
    ]
  );
}

function openMap() {
  state.running = false;
  const actions = [];
  const maxShow = Math.min(LEVELS.length, Math.max(save.unlocked + 2, 8));
  for (let i = 0; i < maxShow; i++) {
    const stars = save.stars[i] ? " " + "★".repeat(save.stars[i]) : "";
    const locked = i + 1 > save.unlocked;
    actions.push({
      label: locked ? `[未解锁] 第${i + 1}关` : `第${i + 1}关${stars}`,
      style: locked ? "locked" : i === state.level ? "active" : "primary",
      action: () => {
        if (!locked) startLevel(i);
      },
    });
  }
  actions.push({
    label: "返回游戏",
    style: "secondary",
    action: () => { state.running = true; hideOverlay(); },
  });
  showOverlay("选择关卡", `已解锁 ${save.unlocked} / ${LEVELS.length} 关（第1关教学 · 逐关递增挑战）`, actions);
}

function showOverlay(title, text, actions, extra = null) {
  state.modal = {
    title,
    text,
    actions: actions || [],
    hitBoxes: [],
    extra,
  };
}

function hideOverlay() {
  state.modal = null;
}
function roundRect(c, x, y, w, h, r) {
  c.beginPath();
  c.roundRect(x, y, w, h, r);
}

function drawOutlinedText(text, x, y, font, fill, stroke, strokeWidth = 8, align = "center") {
  ctx.save();
  ctx.font = font;
  ctx.textAlign = align;
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  // Soft drop shadow
  ctx.fillStyle = "rgba(18, 42, 72, 0.28)";
  ctx.fillText(text, x, y + 3);
  ctx.lineWidth = strokeWidth;
  ctx.strokeStyle = stroke;
  ctx.strokeText(text, x, y);
  ctx.fillStyle = fill;
  ctx.fillText(text, x, y);
  ctx.restore();
}

function drawSnowflake(x, y, r, rot) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.strokeStyle = "rgba(145, 212, 255, 0.42)";
  ctx.lineWidth = 4.5;
  ctx.lineCap = "round";
  for (let i = 0; i < 6; i++) {
    ctx.save();
    ctx.rotate((i * Math.PI) / 3);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -r);
    ctx.moveTo(0, -r * 0.55);
    ctx.lineTo(-r * 0.24, -r * 0.76);
    ctx.moveTo(0, -r * 0.55);
    ctx.lineTo(r * 0.24, -r * 0.76);
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}

function drawCrystalFlake(x, y, r, rot, alpha) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = Math.max(1.6, r * 0.22);
  ctx.lineCap = "round";
  for (let i = 0; i < 6; i++) {
    ctx.save();
    ctx.rotate((i * Math.PI) / 3);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -r);
    ctx.moveTo(0, -r * 0.52);
    ctx.lineTo(-r * 0.28, -r * 0.78);
    ctx.moveTo(0, -r * 0.52);
    ctx.lineTo(r * 0.28, -r * 0.78);
    ctx.stroke();
    ctx.restore();
  }
  ctx.fillStyle = "#e6fcff";
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.22, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawFourPointSparkle(x, y, r, rot, alpha) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x, y);
  ctx.rotate(rot * 0.35);
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    const rad = i % 2 === 0 ? r : r * 0.24;
    const px = Math.cos(a) * rad;
    const py = Math.sin(a) * rad;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawStarShape(cx, cy, outerR, innerR, fillStyle, strokeStyle, lineWidth = 4) {
  const starImg = imgReady("icon_star");
  if (starImg) {
    const sz = outerR * 2.15;
    ctx.drawImage(starImg, cx - sz / 2, cy - sz / 2, sz, sz);
    return;
  }
  ctx.save();
  ctx.translate(cx, cy);
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const r = i % 2 === 0 ? outerR : innerR;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fillStyle = fillStyle;
  ctx.fill();
  if (strokeStyle) {
    ctx.lineWidth = lineWidth;
    ctx.strokeStyle = strokeStyle;
    ctx.stroke();
  }
  ctx.restore();
}

function drawScene() {
  const bgImg = imgReady("bg_ice_valley");
  if (bgImg) {
    ctx.drawImage(bgImg, 0, 0, W, H);
  } else {
    // 1. Upper Ice Field Background (matching reference-level2.jpg sky-ice gradient)
    const sky = ctx.createLinearGradient(0, 0, 0, 980);
    sky.addColorStop(0, "#7ec6f6");
    sky.addColorStop(0.5, "#9fe6f9");
    sky.addColorStop(1, "#8ddcf2");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);

    // Subtle diagonal ice sheen polygons on upper field
    ctx.fillStyle = "rgba(255, 255, 255, 0.14)";
    ctx.beginPath();
    ctx.moveTo(0, 560);
    ctx.lineTo(W, 340);
    ctx.lineTo(W, 520);
    ctx.lineTo(0, 740);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "rgba(110, 198, 232, 0.22)";
    ctx.beginPath();
    ctx.moveTo(180, 760);
    ctx.lineTo(W, 590);
    ctx.lineTo(W, 820);
    ctx.lineTo(180, 920);
    ctx.closePath();
    ctx.fill();
  }

  // Rotating 6-branch crystal snowflakes + twinkling 4-point sunlight star sparkles + soft glowing ice orbs
  const dt = state.dt || 1;
  const now = nowMs();
  ctx.save();
  for (let i = 0; i < AMBIENT_SNOW.length; i++) {
    const sp = AMBIENT_SNOW[i];
    sp.y += sp.vy * dt;
    sp.x += Math.sin(now * 0.0014 + sp.phase) * 0.42 * dt;
    sp.rot += sp.vrot * dt;
    if (sp.y > 920) sp.y = 135;
    if (sp.x < 0) sp.x += W;
    if (sp.x > W) sp.x -= W;

    const twinkle = 0.5 + 0.5 * Math.sin(now * 0.004 + sp.phase);
    if (sp.kind === "flake") {
      drawCrystalFlake(sp.x, sp.y, sp.r, sp.rot, 0.38 + twinkle * 0.42);
    } else if (sp.kind === "sparkle") {
      const sc = 0.65 + twinkle * 0.55;
      drawFourPointSparkle(sp.x, sp.y, sp.r * sc, sp.rot, 0.35 + twinkle * 0.55);
    } else {
      ctx.globalAlpha = 0.32 + twinkle * 0.4;
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, sp.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();

  // 2. Lower Ice Wall Left & Right of the V-Funnel and Vertical Chute
  ctx.save();

  if (!bgImg) {
    const wallGrad = ctx.createLinearGradient(0, 780, 0, H);
    wallGrad.addColorStop(0, "#75ace4");
    wallGrad.addColorStop(0.3, "#679fdc");
    wallGrad.addColorStop(1, "#5c94d4");

    ctx.fillStyle = wallGrad;
    ctx.beginPath();
    ctx.moveTo(-10, 766);
    ctx.lineTo(290, 954);
    ctx.quadraticCurveTo(306, 965, 306, 986);
    ctx.lineTo(306, H + 10);
    ctx.lineTo(-10, H + 10);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(W + 10, 766);
    ctx.lineTo(430, 954);
    ctx.quadraticCurveTo(414, 965, 414, 986);
    ctx.lineTo(414, H + 10);
    ctx.lineTo(W + 10, H + 10);
    ctx.closePath();
    ctx.fill();

    SNOWFLAKES.forEach((s) => drawSnowflake(s.x, s.y, s.r, s.rot));
  }

  // Thick glossy cyan-white ice ledge along the V-slopes and vertical chute walls
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  ctx.strokeStyle = "#b8f6ff";
  ctx.lineWidth = 22;
  ctx.beginPath();
  ctx.moveTo(-8, 774);
  ctx.lineTo(286, 958);
  ctx.quadraticCurveTo(302, 970, 302, 992);
  ctx.lineTo(302, 1218);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(W + 8, 774);
  ctx.lineTo(434, 958);
  ctx.quadraticCurveTo(418, 970, 418, 992);
  ctx.lineTo(418, 1218);
  ctx.stroke();

  ctx.strokeStyle = "#1d4294";
  ctx.lineWidth = 6.5;
  ctx.beginPath();
  ctx.moveTo(-8, 764);
  ctx.lineTo(292, 952);
  ctx.quadraticCurveTo(307, 964, 307, 986);
  ctx.lineTo(307, 1218);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(W + 8, 764);
  ctx.lineTo(428, 952);
  ctx.quadraticCurveTo(413, 964, 413, 986);
  ctx.lineTo(413, 1218);
  ctx.stroke();

  // Animated Neon Energy Flow Trail along the V-Funnel Ice Slopes (glows brighter when fruits slide or on Combo!)
  const activeSlide = state.falling.length > 0 || state.comboFlash > 0;
  const trailAlpha = activeSlide ? 0.85 : 0.42 + 0.18 * Math.sin(now * 0.004);
  ctx.save();
  ctx.globalAlpha = trailAlpha;
  ctx.strokeStyle = state.combo >= 2 ? "#ffe84d" : "#e8ffff";
  ctx.lineWidth = activeSlide ? 8 : 5;
  ctx.setLineDash([28, 36]);
  ctx.lineDashOffset = -(now * 0.14) % 64;
  ctx.beginPath();
  ctx.moveTo(0, 770);
  ctx.lineTo(290, 956);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(W, 770);
  ctx.lineTo(430, 956);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();
  // 3. Center Vertical Wooden Crate Column + Translucent Ice Backing
  const chuteX = 310;
  const chuteY = 892;
  const chuteW = 100;
  const chuteH = 290;

  const chuteGrad = ctx.createLinearGradient(chuteX, chuteY, chuteX + chuteW, chuteY);
  chuteGrad.addColorStop(0, "rgba(165, 236, 252, 0.78)");
  chuteGrad.addColorStop(0.5, "rgba(210, 248, 255, 0.88)");
  chuteGrad.addColorStop(1, "rgba(155, 228, 248, 0.78)");
  ctx.fillStyle = chuteGrad;
  roundRect(ctx, chuteX, chuteY, chuteW, chuteH, 14);
  ctx.fill();

  // 4 Wooden crates stacked in the lower chute (1 crate = 1 fruit slot, SLOT_LIMIT = 4)
  const dangerPulse = state.slot.length >= SLOT_LIMIT - 1 ? 0.5 + 0.5 * Math.sin(now * 0.012) : 0;
  const crateImg = imgReady("chute_crate");

  // Draw back rim & inner cavity of the woven basket BEHIND the crates so the 4 crates sit INSIDE the basket mouth!
  const basketBackImg = imgReady("woven_basket");
  if (basketBackImg) {
    const bW = 128;
    const bH = 74;
    const bX = (W - bW) / 2;
    const bY = 1154;
    ctx.save();
    ctx.beginPath();
    ctx.rect(bX - 4, bY, bW + 8, 22);
    ctx.clip();
    ctx.drawImage(basketBackImg, bX, bY, bW, bH);
    ctx.restore();
  }

  for (let i = 0; i < SLOT_LIMIT; i++) {
    const boxH = 46;
    const boxY = 1138 - i * 50 - boxH / 2;
    const boxX = 316;
    const boxW = 88;

    if (crateImg) {
      ctx.drawImage(crateImg, boxX - 2, boxY - 2, boxW + 4, boxH + 4);
      if (i === SLOT_LIMIT - 1 && dangerPulse > 0) {
        ctx.strokeStyle = `rgba(255, 42, 32, ${0.55 + dangerPulse * 0.45})`;
        ctx.lineWidth = 4;
        roundRect(ctx, boxX - 2, boxY - 2, boxW + 4, boxH + 4, 6);
        ctx.stroke();
      }
      continue;
    }

    // Warm Honey-Amber 3D Candy Crate with Golden Corner Studs
    const woodGrad = ctx.createLinearGradient(boxX, boxY, boxX, boxY + boxH);
    woodGrad.addColorStop(0, "#ffdfa0");
    woodGrad.addColorStop(0.55, "#f0ae54");
    woodGrad.addColorStop(1, "#c97a28");
    ctx.fillStyle = woodGrad;
    ctx.strokeStyle = i === SLOT_LIMIT - 1 && dangerPulse > 0 ? `rgba(255, 42, 32, ${0.55 + dangerPulse * 0.45})` : "#703c0c";
    ctx.lineWidth = i === SLOT_LIMIT - 1 && dangerPulse > 0 ? 4.5 : 3;
    roundRect(ctx, boxX, boxY, boxW, boxH, 8);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = i === SLOT_LIMIT - 1 && dangerPulse > 0 ? `rgba(255, 210, 205, ${0.65 + dangerPulse * 0.3})` : "#fff0cc";
    roundRect(ctx, boxX + 6, boxY + 5, boxW - 12, boxH - 10, 4);
    ctx.fill();

    ctx.strokeStyle = "#d98d3a";
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(boxX + 9, boxY + 7);
    ctx.lineTo(boxX + boxW - 9, boxY + boxH - 7);
    ctx.moveTo(boxX + boxW - 9, boxY + 7);
    ctx.lineTo(boxX + 9, boxY + boxH - 7);
    ctx.stroke();

    // 4 Golden corner rivets
    ctx.fillStyle = "#ffe14d";
    [
      [boxX + 6, boxY + 6],
      [boxX + boxW - 6, boxY + 6],
      [boxX + 6, boxY + boxH - 6],
      [boxX + boxW - 6, boxY + boxH - 6],
    ].forEach(([rx, ry]) => {
      ctx.beginPath();
      ctx.arc(rx, ry, 2.3, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  if (dangerPulse > 0 && state.running) {
    ctx.save();
    ctx.globalAlpha = 0.65 + dangerPulse * 0.35;
    drawOutlinedText(
      "仅剩1格!",
      W / 2,
      936,
      "900 22px 'PingFang SC', 'Microsoft YaHei', sans-serif",
      "#ffe84d",
      "#a8130d",
      6
    );
    ctx.restore();
  }

  ctx.restore();
}

function drawWovenBasket() {
  const bx = 304;
  const by = 1188;
  const bw = 112;
  const bh = 58;

  const basketImg = imgReady("woven_basket");
  if (basketImg) {
    // Draw ONLY the front lip, golden crest, and woven body (y >= 18px of the sprite) IN FRONT of the bottom crate
    // while the back rim (y < 18px) was already drawn behind the crate — creating a true 3D "crates sitting inside basket" look!
    const drawW = 128;
    const drawH = 74;
    const drawX = (W - drawW) / 2;
    const drawY = 1154;
    ctx.save();
    ctx.beginPath();
    ctx.rect(drawX - 4, drawY + 17, drawW + 8, drawH);
    ctx.clip();
    ctx.drawImage(basketImg, drawX, drawY, drawW, drawH);
    ctx.restore();
    return;
  }

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(bx + 4, by);
  ctx.lineTo(bx + bw - 4, by);
  ctx.quadraticCurveTo(bx + bw, by + bh, bx + bw - 18, by + bh);
  ctx.lineTo(bx + 18, by + bh);
  ctx.quadraticCurveTo(bx, by + bh, bx + 4, by);
  ctx.closePath();

  const bGrad = ctx.createLinearGradient(bx, by, bx + bw, by + bh);
  bGrad.addColorStop(0, "#a8443e");
  bGrad.addColorStop(0.5, "#8f332e");
  bGrad.addColorStop(1, "#6b201c");
  ctx.fillStyle = bGrad;
  ctx.fill();
  ctx.lineWidth = 4.5;
  ctx.strokeStyle = "#3d1210";
  ctx.stroke();

  ctx.save();
  ctx.clip();
  ctx.strokeStyle = "rgba(214, 108, 98, 0.55)";
  ctx.lineWidth = 4;
  for (let x = bx - 20; x < bx + bw + 20; x += 18) {
    ctx.beginPath();
    ctx.moveTo(x, by);
    ctx.lineTo(x + 24, by + bh);
    ctx.moveTo(x + 24, by);
    ctx.lineTo(x, by + bh);
    ctx.stroke();
  }
  ctx.restore();

  ctx.beginPath();
  ctx.roundRect(bx - 2, by - 6, bw + 4, 15, 7.5);
  const rimGrad = ctx.createLinearGradient(bx, by - 6, bx, by + 9);
  rimGrad.addColorStop(0, "#c75b52");
  rimGrad.addColorStop(1, "#7d2822");
  ctx.fillStyle = rimGrad;
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = "#3d1210";
  ctx.stroke();

  ctx.restore();
}

function drawFruit(kind, x, y, r, dimmed, shakeOffset = 0, scale = 1, rot = 0, scaleX = 1, scaleY = 1) {
  const f = sprites[kind % sprites.length];
  const size = r * 2.38 * scale;
  ctx.save();
  ctx.translate(x + shakeOffset, y);
  if (scaleX !== 1 || scaleY !== 1) ctx.scale(scaleX, scaleY);

  ctx.fillStyle = "rgba(16, 58, 96, 0.22)";
  ctx.beginPath();
  ctx.ellipse(2, r * 0.26, r * 0.86 * scale, r * 0.72 * scale, 0, 0, Math.PI * 2);
  ctx.fill();

  if (rot) ctx.rotate(rot);
  const source = f.image && (f.ready || (f.image.dataset && f.image.dataset.ready === "1")) ? f.image : f.canvas;
  if (dimmed) ctx.globalAlpha = 0.28;
  ctx.drawImage(source, -size / 2, -size / 2, size, size);
  ctx.restore();
}

function drawIceShell(x, y, r) {
  const size = r * 2.15;
  const half = size / 2;
  const iceImg = imgReady("ice_shell");
  if (iceImg) {
    ctx.save();
    // Subtle frosty cyan inner glaze so the fruit inside looks truly frozen inside the crystal frame
    ctx.fillStyle = "rgba(180, 238, 255, 0.24)";
    roundRect(ctx, x - half + 4, y - half + 4, size - 8, size - 8, 16);
    ctx.fill();
    ctx.drawImage(iceImg, x - half - 4, y - half - 4, size + 8, size + 8);
    ctx.restore();
    return;
  }

  ctx.save();
  ctx.translate(x, y);

  const ig = ctx.createLinearGradient(-half, -half, half, half);
  ig.addColorStop(0, "rgba(215, 250, 255, 0.72)");
  ig.addColorStop(0.5, "rgba(130, 224, 255, 0.42)");
  ig.addColorStop(1, "rgba(70, 175, 235, 0.68)");
  ctx.fillStyle = ig;
  ctx.strokeStyle = "rgba(255, 255, 255, 0.92)";
  ctx.lineWidth = 3.5;
  roundRect(ctx, -half, -half, size, size, 18);
  ctx.fill();
  ctx.stroke();

  ctx.strokeStyle = "rgba(28, 108, 178, 0.75)";
  ctx.lineWidth = 2;
  roundRect(ctx, -half - 1.5, -half - 1.5, size + 3, size + 3, 19);
  ctx.stroke();

  ctx.strokeStyle = "rgba(255, 255, 255, 0.85)";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-half + 12, -half + 24);
  ctx.lineTo(-half + 26, -half + 10);
  ctx.moveTo(half - 24, half - 10);
  ctx.lineTo(half - 10, half - 24);
  ctx.stroke();

  ctx.restore();
}

function drawBoard() {
  const shakeX = state.boardShake > 0 ? Math.sin(state.boardShake * 1.7) * 5 : 0;
  if (state.boardShake > 0) state.boardShake--;

  // Advance continuous 2D circle physics for all active waiting fruits on the board
  const activeList = aliveTiles();
  stepPilePhysics(activeList, state.level, false);

  // Clip fruit pile cleanly to the upper ice field (y >= 148) so reserve rows wait unseen above header
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 148, W, 830);
  ctx.clip();

  // Render top-to-bottom so lower foreground fruits naturally overlap the bottom edge of upper fruits
  const allActive = activeList.slice().sort((a, b) => a.y - b.y);
  for (const t of allActive) {
    // Spring-back decay for blocked lunge (bumpX / bumpY)
    if (t.bumpT > 0) {
      t.bumpT--;
      const phase = Math.sin((t.bumpT / 12) * Math.PI);
      t.renderBumpX = t.bumpX * phase;
      t.renderBumpY = t.bumpY * phase;
    } else {
      t.bumpX *= 0.7;
      t.bumpY *= 0.7;
      t.renderBumpX = t.bumpX;
      t.renderBumpY = t.bumpY;
    }
    t.scale += (1 - (t.scale || 1)) * 0.22;
    t.scaleX = (t.scaleX || 1) + (1 - (t.scaleX || 1)) * 0.24;
    t.scaleY = (t.scaleY || 1) + (1 - (t.scaleY || 1)) * 0.24;

    const shake = t.shake > 0 ? Math.sin(t.shake * 1.9) * 6.5 : 0;
    if (t.shake > 0) t.shake--;

    const fx = t.x + (t.renderBumpX || 0) + shakeX;
    const fy = t.y + (t.renderBumpY || 0);
    drawFruit(
      t.kind,
      fx,
      fy,
      t.r,
      false,
      shake,
      t.scale,
      t.rot || 0,
      t.scaleX,
      t.scaleY
    );
    if (t.frozen > 0) {
      drawIceShell(fx + shake, fy, t.r * t.scale);
    }
  }
  ctx.restore();

  // Draw blocked collision trajectory & impact ring when user taps an obstructed fruit
  for (let i = state.blockArcs.length - 1; i >= 0; i--) {
    const arc = state.blockArcs[i];
    const alpha = arc.life / arc.maxLife;
    ctx.save();

    // Glowing dashed path arrow from clicked fruit to blocking fruit
    ctx.strokeStyle = `rgba(255, 68, 58, ${alpha * 0.92})`;
    ctx.lineWidth = 6;
    ctx.setLineDash([10, 6]);
    ctx.beginPath();
    ctx.moveTo(arc.x1, arc.y1);
    ctx.lineTo(arc.x2, arc.y2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Highlight ring around blocking fruit
    ctx.strokeStyle = `rgba(255, 215, 48, ${alpha * 0.95})`;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(arc.x2, arc.y2, 44, 0, Math.PI * 2);
    ctx.stroke();

    // Red collision badge at contact point
    const mx = arc.cx || (arc.x1 + arc.x2) / 2;
    const my = arc.cy || (arc.y1 + arc.y2) / 2;
    ctx.fillStyle = `rgba(235, 38, 32, ${alpha})`;
    ctx.strokeStyle = `rgba(255, 255, 255, ${alpha})`;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(mx, my, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(mx - 6, my - 6);
    ctx.lineTo(mx + 6, my + 6);
    ctx.moveTo(mx + 6, my - 6);
    ctx.lineTo(mx - 6, my + 6);
    ctx.stroke();
    ctx.restore();

    arc.life--;
    if (arc.life <= 0) state.blockArcs.splice(i, 1);
  }

  // Draw falling fruits sliding down the ice slope into the chute
  for (const f of state.falling) {
    drawFruit(f.kind, f.x, f.y, f.r || 35, false, 0, 1, f.rot, f.scaleX || 1, f.scaleY || 1);
  }

  // Draw fruits stacked inside the 4 wooden crates (with elastic landing bounce)
  state.slotBounce = state.slotBounce || [];
  state.slot.forEach((kind, i) => {
    const p = slotAnchor(i);
    const b = state.slotBounce[i] || 0;
    let sx = 1;
    let sy = 1;
    if (b > 0.01) {
      const wave = Math.sin(b * Math.PI);
      sx = 1 + wave * 0.16;
      sy = 1 - wave * 0.14;
      state.slotBounce[i] = b * 0.72;
    }
    drawFruit(kind, p.x, p.y, 27, false, 0, 1, 0, sx, sy);
  });

  // Draw pair-merge magnet collision & flash animation inside the crate chute!
  const dt = state.dt || 1;
  for (let i = state.mergingPairs.length - 1; i >= 0; i--) {
    const mp = state.mergingPairs[i];
    mp.t += dt;
    const prog = Math.min(1, mp.t / mp.maxT);
    const curY1 = mp.y1 + (mp.midY - mp.y1) * prog;
    const curY2 = mp.y2 + (mp.midY - mp.y2) * prog;
    const sc = 1 + Math.sin(prog * Math.PI) * 0.32;

    drawFruit(mp.kind, mp.x, curY1, 27, false, 0, sc, 0, 1.12, 0.88);
    drawFruit(mp.kind, mp.x, curY2, 27, false, 0, sc, 0, 1.12, 0.88);

    // Bright white-gold collision flash core as the two fruits fuse
    ctx.save();
    ctx.globalAlpha = Math.sin(prog * Math.PI) * 0.88;
    const fg = ctx.createRadialGradient(mp.x, mp.midY, 4, mp.x, mp.midY, 48 * sc);
    fg.addColorStop(0, "#ffffff");
    fg.addColorStop(0.55, "#fff275");
    fg.addColorStop(1, "rgba(255, 220, 40, 0)");
    ctx.fillStyle = fg;
    ctx.beginPath();
    ctx.arc(mp.x, mp.midY, 48 * sc, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    if (mp.t >= mp.maxT) {
      state.mergingPairs.splice(i, 1);
    }
  }

  // Draw the woven basket in front of the bottom slot fruit
  drawWovenBasket();
}

function drawGearButton(cx, cy) {
  ctx.save();
  ctx.translate(cx, cy);
  const teeth = 8;
  const outerR = 26;
  const innerR = 20;
  ctx.beginPath();
  for (let i = 0; i < teeth * 2; i++) {
    const a = (i * Math.PI) / teeth;
    const r = i % 2 === 0 ? outerR : innerR;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ctx.lineWidth = 4.5;
  ctx.strokeStyle = "#1b2838";
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(0, 0, 8.5, 0, Math.PI * 2);
  ctx.fillStyle = "#7cc5f2";
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = "#1b2838";
  ctx.stroke();
  ctx.restore();
}

function drawAgeBadge(x, y) {
  // Official CADPA T/CADPA 31-2020 "8+ CADPA 适龄提示" standard badge:
  // White rounded outer frame + Green rounded inner box ("8+") + Black "CADPA" + Black "适龄提示"
  ctx.save();
  const w = 54;
  const h = 68;
  const left = x - w / 2;
  const top = y - h / 2;

  // Outer white rounded card with dark border
  ctx.fillStyle = "#ffffff";
  ctx.strokeStyle = "#1a1a1a";
  ctx.lineWidth = 2;
  roundRect(ctx, left, top, w, h, 8);
  ctx.fill();
  ctx.stroke();

  // Inner green rounded square at top (46x36)
  const gw = 46;
  const gh = 36;
  const gx = x - gw / 2;
  const gy = top + 4;
  ctx.fillStyle = "#53b736";
  roundRect(ctx, gx, gy, gw, gh, 6);
  ctx.fill();

  // White "8+" inside green square
  ctx.fillStyle = "#ffffff";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "900 22px 'Arial Black', 'PingFang SC', sans-serif";
  ctx.fillText("8+", x + 1, gy + gh / 2 + 1);

  // Black "CADPA" in middle band
  ctx.fillStyle = "#111111";
  ctx.font = "900 10px 'Arial Black', 'Helvetica Neue', sans-serif";
  ctx.fillText("CADPA", x, top + 47);

  // Black "适龄提示" at bottom band
  ctx.font = "800 10px 'PingFang SC', 'Microsoft YaHei', sans-serif";
  ctx.fillText("适龄提示", x, top + 59);
  ctx.restore();
}

function drawCoinPill(x, y) {
  ctx.save();
  const pw = 148;
  const ph = 46;
  ctx.fillStyle = "rgba(255, 255, 255, 0.88)";
  ctx.strokeStyle = "#2b5209";
  ctx.lineWidth = 3.5;
  roundRect(ctx, x - pw / 2, y - ph / 2, pw, ph, 23);
  ctx.fill();
  ctx.stroke();

  // Glossy gold coin icon (uses icon_coin.png if present)
  const cx = x - pw / 2 + 25;
  const cy = y;
  const coinImg = imgReady("icon_coin");
  if (coinImg) {
    ctx.drawImage(coinImg, cx - 17, cy - 17, 34, 34);
  } else {
    const cg = ctx.createRadialGradient(cx - 4, cy - 4, 2, cx, cy, 16);
    cg.addColorStop(0, "#fff68f");
    cg.addColorStop(0.6, "#ffc81c");
    cg.addColorStop(1, "#cc7a00");
    ctx.fillStyle = cg;
    ctx.strokeStyle = "#6e3b00";
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.arc(cx, cy, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  drawOutlinedText(
    `${state.coins}`,
    x + 14,
    y + 1,
    "900 23px 'PingFang SC', 'Microsoft YaHei', sans-serif",
    "#ffe038",
    "#5c3204",
    5.5
  );
  ctx.restore();
}

function drawHud() {
  const topY = 118 + Platform.safeTop;
  // 1. Top-Left White Gear Icon + CADPA 8+ Badge
  drawGearButton(64, topY);
  drawAgeBadge(132, topY);

  // 2. Top-Center Level Title: "第2关" with white fill & olive-green thick outline
  drawOutlinedText(
    `第${state.level + 1}关`,
    W / 2,
    topY,
    "900 42px 'PingFang SC', 'Microsoft YaHei', sans-serif",
    "#ffffff",
    "#4a5d13",
    9
  );

  // 2b. Top-Right Coin Pill (tap to open Daily Checkin / Fruit Book)
  drawCoinPill(616, topY);
  // 3. Left & Right Slope Stats: "进度 / 0%" and "剩余 / 174"
  const remain = Math.max(0, state.total - state.cleared);
  const pct = state.total ? Math.floor((state.cleared / state.total) * 100) : 0;

  drawOutlinedText(
    "进度",
    82,
    882,
    "900 34px 'PingFang SC', 'Microsoft YaHei', sans-serif",
    "#ffe14d",
    "#4e5811",
    8
  );
  drawOutlinedText(
    `${pct}%`,
    82,
    928,
    "900 36px 'PingFang SC', 'Microsoft YaHei', sans-serif",
    "#ffffff",
    "#4e5811",
    8
  );

  drawOutlinedText(
    "剩余",
    638,
    882,
    "900 34px 'PingFang SC', 'Microsoft YaHei', sans-serif",
    "#ffe14d",
    "#4e5811",
    8
  );
  drawOutlinedText(
    `${remain}`,
    638,
    928,
    "900 36px 'PingFang SC', 'Microsoft YaHei', sans-serif",
    "#ffffff",
    "#4e5811",
    8
  );

  // 4. Three Green 3D Pill Tool Buttons with Floating Icons (Eliminate, Shake, Organize)
  const toolsLocked = !!toolBlockReason();
  drawGreenToolButton(132, 1138, "消除", "dynamite", state.tools.remove, toolsLocked);
  drawGreenToolButton(588, 1026, "震动", "phone", state.tools.shake, toolsLocked);
  drawGreenToolButton(588, 1188, "整理", "arrows", state.tools.shuffle, toolsLocked);
  if (state.level === 0 && state.running) {
    drawTutorialGuide();
  }
}
function getTutorialStep() {
  const unblocked = visibleAliveTiles().filter((t) => !blocked(t));
  if (state.cleared === 0 && state.slot.length === 0 && state.falling.length === 0) {
    const target = unblocked.find((t) => t.kind === 0) || unblocked[0];
    return {
      banner: "新手教学 ①：点击下方无遮挡的水果落入木箱",
      sub: "先点一颗草莓，让它顺着冰道滑进第1个木箱",
      target,
    };
  }
  if (state.cleared === 0 && state.slot.length > 0 && state.falling.length === 0) {
    const topKind = state.slot[state.slot.length - 1];
    const matchTarget = unblocked.find((t) => t.kind === topKind);
    if (matchTarget) {
      return {
        banner: "新手教学 ②：再点一颗同款水果，相邻2个即刻消除！",
        sub: "木箱里上下相邻2颗相同水果会自动对撞消除",
        target: matchTarget,
      };
    }
  }
  if (state.cleared >= 2 && state.cleared < 6) {
    const topKind = state.slot.length > 0 ? state.slot[state.slot.length - 1] : -1;
    const target = (topKind !== -1 && unblocked.find((t) => t.kind === topKind)) || unblocked[0];
    return {
      banner: "新手教学 ③：上方水果会自动滑落补位，清空全部过关！",
      sub: "注意木箱最多存4颗，优先挑能成对消除的水果",
      target,
    };
  }
  return {
    banner: "太棒了！消除剩余水果即可进入第2关（难度飙升！）",
    sub: "点击顶部「第1关」也可随时在选关地图切换关卡",
    target: null,
  };
}

function drawTutorialGuide() {
  const step = getTutorialStep();
  if (!step) return;

  const now = nowMs();
  const pulse = Math.sin(now * 0.007);

  // 1. Top instruction card in the upper ice sky (y = 215..325)
  ctx.save();
  const cardW = 636;
  const cardH = 104;
  const cardX = (W - cardW) / 2;
  const cardY = 210;

  ctx.fillStyle = "rgba(20, 62, 108, 0.22)";
  roundRect(ctx, cardX, cardY + 6, cardW, cardH, 24);
  ctx.fill();

  const cg = ctx.createLinearGradient(cardX, cardY, cardX, cardY + cardH);
  cg.addColorStop(0, "rgba(255, 254, 242, 0.95)");
  cg.addColorStop(1, "rgba(235, 250, 210, 0.95)");
  ctx.fillStyle = cg;
  ctx.strokeStyle = "#3c6210";
  ctx.lineWidth = 4.5;
  roundRect(ctx, cardX, cardY, cardW, cardH, 24);
  ctx.fill();
  ctx.stroke();

  drawOutlinedText(
    step.banner,
    W / 2,
    cardY + 38,
    "900 24px 'PingFang SC', 'Microsoft YaHei', sans-serif",
    "#fffef0",
    "#3b540d",
    6
  );
  ctx.font = "700 19px 'PingFang SC', 'Microsoft YaHei', sans-serif";
  ctx.fillStyle = "#2b4c66";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(step.sub, W / 2, cardY + 76);

  // 2. Pulsing target halo + bouncing pointer finger on recommended fruit
  if (step.target) {
    const tx = step.target.x;
    const ty = step.target.y;
    const ringR = 48 + pulse * 6;

    ctx.strokeStyle = "#ffe135";
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(tx, ty, ringR, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = "rgba(255, 255, 255, 0.85)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(tx, ty, ringR + 7, 0, Math.PI * 2);
    ctx.stroke();

    // Bouncing upward vector pointer + "点这里" badge below target fruit
    const ay = ty + 62 + pulse * 6;
    ctx.fillStyle = "#ffe84d";
    ctx.strokeStyle = "#4a2806";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(tx, ty + 44 + pulse * 6);
    ctx.lineTo(tx - 14, ay + 4);
    ctx.lineTo(tx + 14, ay + 4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    drawOutlinedText(
      "点这里",
      tx,
      ay + 26,
      "900 24px 'PingFang SC', 'Microsoft YaHei', sans-serif",
      "#ffe84d",
      "#4a2806",
      7
    );
  }
  ctx.restore();
}

function drawGreenToolButton(cx, cy, label, iconType, freeCount, locked) {
  const bw = 154;
  const bh = 88;
  const bx = cx - bw / 2;
  const by = cy - bh / 2;

  ctx.save();
  if (locked) ctx.globalAlpha = 0.42;

  // Outer dark-green pill base & shadow
  ctx.fillStyle = "rgba(18, 48, 88, 0.28)";
  roundRect(ctx, bx, by + 6, bw, bh, 24);
  ctx.fill();

  // Main lime-green 3D pill body
  const g = ctx.createLinearGradient(bx, by, bx, by + bh);
  g.addColorStop(0, locked ? "#9aa7b4" : "#a8e62e");
  g.addColorStop(0.75, locked ? "#7f8c99" : "#92d11e");
  g.addColorStop(1, locked ? "#667481" : "#6ea812");
  ctx.fillStyle = g;
  ctx.strokeStyle = locked ? "#31404d" : "#194709";
  roundRect(ctx, bx, by, bw, bh, 24);
  ctx.fill();
  ctx.stroke();

  // Bottom inner darker green lip
  ctx.fillStyle = locked ? "#667481" : "#6ca614";
  roundRect(ctx, bx + 4, by + bh - 16, bw - 8, 13, 18);
  ctx.fill();
  // Juicy Jelly Crescent Top Highlight Band
  ctx.fillStyle = "rgba(255, 255, 255, 0.42)";
  roundRect(ctx, bx + 10, by + 5, bw - 20, 22, 11);
  ctx.fill();
  // Floating 3D Icon overlapping top of button (uses custom PNG icon if present in assets/images/)
  if (iconType === "dynamite") {
    const customIcon = imgReady("icon_dynamite");
    if (customIcon) ctx.drawImage(customIcon, cx - 42, by - 52, 84, 84);
    else drawDynamiteIcon(cx + 4, by - 6);
  } else if (iconType === "phone") {
    const customIcon = imgReady("icon_shake");
    if (customIcon) ctx.drawImage(customIcon, cx - 44, by - 52, 88, 88);
    else drawVibratingPhoneIcon(cx, by - 10);
  } else if (iconType === "arrows") {
    const customIcon = imgReady("icon_shuffle");
    if (customIcon) ctx.drawImage(customIcon, cx - 40, by - 48, 80, 80);
    else drawShuffleArrowsIcon(cx, by - 6);
  }

  // Button label ("消除" / "震动" / "整理")
  drawOutlinedText(
    label,
    cx,
    by + 54,
    "900 34px 'PingFang SC', 'Microsoft YaHei', sans-serif",
    "#ffffff",
    locked ? "#24303a" : "#143d06",
    8
  );

  // Free count or coin cost badge on top-right corner of the tool pill
  const badgeX = bx + bw - 14;
  const badgeY = by + 8;
  ctx.fillStyle = freeCount > 0 ? "#ff3b30" : "#ffc82e";
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 3;
  roundRect(ctx, badgeX - 28, badgeY - 14, 56, 26, 13);
  ctx.fill();
  ctx.stroke();
  drawOutlinedText(
    freeCount > 0 ? `免费` : ((state.coinToolsUsed || 0) < MAX_COIN_TOOLS_PER_LEVEL ? `${TOOL_COST}币` : `视频`),
    badgeX,
    badgeY - 1,
    "900 15px 'PingFang SC', 'Microsoft YaHei', sans-serif",
    "#ffffff",
    freeCount > 0 ? "#7a0e08" : "#5c3204",
    4
  );

  ctx.restore();
}

function drawDynamiteIcon(x, y) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(0.58);

  // 3 red dynamite sticks bundled together
  [-13, 0, 13].forEach((ox, idx) => {
    const sg = ctx.createLinearGradient(ox - 8, -28, ox + 8, 28);
    sg.addColorStop(0, "#ff7b3d");
    sg.addColorStop(0.5, "#e83417");
    sg.addColorStop(1, "#a61708");
    ctx.fillStyle = sg;
    ctx.strokeStyle = "#420c04";
    ctx.lineWidth = 3.5;
    roundRect(ctx, ox - 9, -28 + (idx === 1 ? -4 : 0), 18, 54, 6);
    ctx.fill();
    ctx.stroke();

    // Yellow top end cap
    ctx.fillStyle = "#ffd24c";
    ctx.beginPath();
    ctx.ellipse(ox, -25 + (idx === 1 ? -4 : 0), 6, 3, 0, 0, Math.PI * 2);
    ctx.fill();
  });

  // White X binding tape
  ctx.strokeStyle = "#eef6ff";
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.moveTo(-20, -10);
  ctx.lineTo(20, 12);
  ctx.moveTo(20, -10);
  ctx.lineTo(-20, 12);
  ctx.stroke();

  // Golden fuse + glowing spark star
  ctx.strokeStyle = "#ffc83b";
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(0, -32);
  ctx.quadraticCurveTo(-12, -48, -28, -36);
  ctx.stroke();

  // Spark star at (-28, -36)
  ctx.save();
  ctx.translate(-28, -36);
  ctx.fillStyle = "#fff8b8";
  ctx.strokeStyle = "#5c2006";
  ctx.lineWidth = 3;
  ctx.beginPath();
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6;
    const r = i % 2 === 0 ? 13 : 5.5;
    if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  ctx.restore();
}

function drawVibratingPhoneIcon(x, y) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-0.22);

  // White smartphone body
  ctx.fillStyle = "#f2f5fa";
  ctx.strokeStyle = "#3b4654";
  ctx.lineWidth = 3.5;
  roundRect(ctx, -23, -34, 46, 68, 8);
  ctx.fill();
  ctx.stroke();

  // Light cyan screen
  ctx.fillStyle = "#a8eefc";
  roundRect(ctx, -18, -24, 36, 46, 4);
  ctx.fill();

  // Tiny cute fruit icons inside phone screen
  [
    [-7, 6, "#ff8c1a"],
    [4, -6, "#ff9aa2"],
    [8, 10, "#c93179"],
  ].forEach(([fx, fy, col]) => {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(fx, fy, 6.5, 0, Math.PI * 2);
    ctx.fill();
  });

  // Home button & speaker
  ctx.fillStyle = "#b8c2cc";
  ctx.beginPath();
  ctx.arc(0, 28, 3.2, 0, Math.PI * 2);
  ctx.fill();

  // Vibration wave arcs on top-left and bottom-right
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 4.5;
  ctx.lineCap = "round";
  [
    [-28, -26, Math.PI * 0.9, Math.PI * 1.45],
    [-34, -31, Math.PI * 0.9, Math.PI * 1.45],
    [28, 22, -Math.PI * 0.1, Math.PI * 0.45],
    [34, 27, -Math.PI * 0.1, Math.PI * 0.45],
  ].forEach(([wx, wy, a1, a2]) => {
    ctx.beginPath();
    ctx.arc(wx, wy, 10, a1, a2);
    ctx.stroke();
  });

  ctx.restore();
}

function drawShuffleArrowsIcon(x, y) {
  ctx.save();
  ctx.translate(x, y);

  // Upper Blue Curved Arrow pointing left-up
  ctx.save();
  ctx.translate(-6, -12);
  ctx.fillStyle = "#36a9ff";
  ctx.strokeStyle = "#102e4a";
  ctx.lineWidth = 3.8;
  ctx.beginPath();
  ctx.moveTo(-26, 2);
  ctx.quadraticCurveTo(-18, -20, 4, -22);
  ctx.lineTo(4, -10);
  ctx.quadraticCurveTo(22, -12, 28, 6);
  ctx.quadraticCurveTo(10, -2, -4, 6);
  ctx.lineTo(-4, 14);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // Lower Yellow Curved Arrow pointing right-down
  ctx.save();
  ctx.translate(6, 10);
  ctx.fillStyle = "#ffc82e";
  ctx.strokeStyle = "#4a2e08";
  ctx.lineWidth = 3.8;
  ctx.beginPath();
  ctx.moveTo(26, -2);
  ctx.quadraticCurveTo(18, 20, -4, 22);
  ctx.lineTo(-4, 10);
  ctx.quadraticCurveTo(-22, 12, -28, -6);
  ctx.quadraticCurveTo(-10, 2, 4, -6);
  ctx.lineTo(4, -14);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  ctx.restore();
}

function drawEffects() {
  const dt = state.dt || 1;

  // 1. Combo ambient screen border glow
  if (state.comboFlash > 0) {
    state.comboFlash = Math.max(0, state.comboFlash - dt);
    ctx.save();
    ctx.strokeStyle = `rgba(255, 232, 64, ${(state.comboFlash / 28) * 0.65})`;
    ctx.lineWidth = 18;
    ctx.strokeRect(0, 0, W, H);
    ctx.restore();
  }

  // 2. Expanding shockwave rings (from pair clears, ice shatters, and tool activations!)
  for (let i = state.shockwaves.length - 1; i >= 0; i--) {
    const sw = state.shockwaves[i];
    sw.life -= dt;
    const prog = 1 - Math.max(0, sw.life / sw.maxLife);
    const curR = sw.r + (sw.maxR - sw.r) * (1 - Math.pow(1 - prog, 2));
    ctx.save();
    ctx.globalAlpha = Math.max(0, (1 - prog) * 0.85);
    ctx.strokeStyle = sw.color || "#ffffff";
    ctx.lineWidth = Math.max(1.5, (sw.lineWidth || 8) * (1 - prog * 0.7));
    ctx.beginPath();
    ctx.arc(sw.x, sw.y, curR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    if (sw.life <= 0) state.shockwaves.splice(i, 1);
  }

  // 3. Expanding juice splash rings on the ice
  for (let i = state.stains.length - 1; i >= 0; i--) {
    const st = state.stains[i];
    st.r += (st.maxR - st.r) * 0.22 * dt;
    st.life -= dt;
    ctx.save();
    ctx.globalAlpha = Math.max(0, (st.life / st.maxLife) * 0.48);
    ctx.fillStyle = st.color;
    ctx.beginPath();
    ctx.arc(st.x, st.y, st.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    if (st.life <= 0) state.stains.splice(i, 1);
  }

  // 4. Flying juice droplets & fruit pulp wedges
  for (let i = state.sparks.length - 1; i >= 0; i--) {
    const s = state.sparks[i];
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    s.vy += 0.26 * dt;
    s.rot = (s.rot || 0) + (s.vrot || 0) * dt;
    s.life -= dt;

    ctx.save();
    ctx.globalAlpha = Math.max(0, s.life / 34);
    ctx.translate(s.x, s.y);
    ctx.rotate(s.rot);
    ctx.fillStyle = s.color;
    if (s.isWedge) {
      ctx.beginPath();
      ctx.arc(0, 0, s.r * 1.45, 0, Math.PI);
      ctx.closePath();
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = "#ffffff";
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.ellipse(0, 0, s.r * 1.15, s.r * 0.85, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    if (s.life <= 0) state.sparks.splice(i, 1);
  }

  // 5. Animated Combo Badge Banner at top of playfield
  if (state.comboBanner && state.comboBanner.life > 0) {
    const cb = state.comboBanner;
    cb.life -= dt;
    const age = cb.maxLife - cb.life;
    const popScale = age < 7 ? 0.65 + (age / 7) * 0.5 : 1 + Math.sin(age * 0.25) * 0.05;
    const alpha = Math.min(1, cb.life / 12);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(W / 2, 182 + Platform.safeTop);
    ctx.scale(popScale, popScale);
    drawOutlinedText(
      `COMBO x${cb.combo}!`,
      0,
      0,
      "900 38px 'PingFang SC', 'Microsoft YaHei', sans-serif",
      "#ffe838",
      "#7a1c08",
      9
    );
    ctx.restore();
    if (cb.life <= 0) state.comboBanner = null;
  }

  // 6. Floating outlined texts
  for (let i = state.texts.length - 1; i >= 0; i--) {
    const t = state.texts[i];
    t.y -= 1.3 * dt;
    t.life -= dt;
    ctx.save();
    ctx.globalAlpha = Math.min(1, t.life / 18);
    const clampedX = Math.max(115, Math.min(W - 115, t.x));
    drawOutlinedText(
      t.text,
      clampedX,
      t.y,
      "900 32px 'PingFang SC', 'Microsoft YaHei', sans-serif",
      t.color || "#ffffff",
      t.stroke || "#4a5d13",
      7.5
    );
    ctx.restore();
    if (t.life <= 0) state.texts.splice(i, 1);
  }

  // 7. Victory Confetti Ribbons
  for (let i = state.confetti.length - 1; i >= 0; i--) {
    const c = state.confetti[i];
    c.x += c.vx * dt;
    c.y += c.vy * dt;
    c.vy = Math.min(9, c.vy + 0.22 * dt);
    c.vx *= Math.pow(0.985, dt);
    c.rot += c.vrot * dt;
    c.life -= dt;
    ctx.save();
    ctx.globalAlpha = Math.min(1, Math.max(0, c.life / 24));
    ctx.translate(c.x, c.y);
    ctx.rotate(c.rot);
    ctx.fillStyle = c.color;
    ctx.fillRect(-c.w / 2, -c.h / 2, c.w, c.h);
    ctx.restore();
    if (c.life <= 0) state.confetti.splice(i, 1);
  }
}

function drawHomeScreen() {
  const hm = state.homeMenu;
  if (!hm) return;

  const now = nowMs();
  ctx.save();

  // Translucent icy backdrop over the live fruit board
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, "rgba(22, 74, 128, 0.82)");
  bg.addColorStop(0.6, "rgba(18, 58, 106, 0.86)");
  bg.addColorStop(1, "rgba(12, 38, 76, 0.92)");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  const topY = 118 + Platform.safeTop;
  drawGearButton(64, topY);
  drawAgeBadge(132, topY);
  drawCoinPill(616, topY);

  const logoImg = imgReady("logo_title");
  if (logoImg) {
    // Subtle floating showcase fruits tucked cleanly at the 4 corners around the 620x252 3D Logo
    const cornerFruits = [
      { kind: 2, x: 96, y: 214, r: 34, phase: 0 },
      { kind: 4, x: 624, y: 214, r: 34, phase: 1.5 },
      { kind: 6, x: 108, y: 454, r: 34, phase: 3.0 },
      { kind: 9, x: 612, y: 454, r: 34, phase: 4.5 },
    ];
    cornerFruits.forEach((hf) => {
      const dy = Math.sin(now * 0.004 + hf.phase) * 8;
      drawFruit(hf.kind, hf.x, hf.y + dy, hf.r, false, 0, 1);
    });

    const pulse = 1 + Math.sin(now * 0.0035) * 0.022;
    const lw = 620 * pulse;
    const lh = 252 * pulse;
    ctx.drawImage(logoImg, (W - lw) / 2, 206 + (252 - lh) / 2, lw, lh);
    drawOutlinedText(
      "冰爽漏斗 · 鲜果对对消",
      W / 2,
      458,
      "900 28px 'PingFang SC', 'Microsoft YaHei', sans-serif",
      "#ffe44d",
      "#4a3208",
      7.5
    );
  } else {
    const heroFruits = [
      { kind: 0, x: 130, y: 270, r: 44, phase: 0 },
      { kind: 4, x: 590, y: 265, r: 44, phase: 1.2 },
      { kind: 6, x: 155, y: 465, r: 42, phase: 2.4 },
      { kind: 9, x: 565, y: 460, r: 42, phase: 3.6 },
      { kind: 3, x: 360, y: 215, r: 46, phase: 4.8 },
    ];
    heroFruits.forEach((hf) => {
      const dy = Math.sin(now * 0.004 + hf.phase) * 10;
      drawFruit(hf.kind, hf.x, hf.y + dy, hf.r, false, 0, 1.05);
    });
    drawOutlinedText(
      "冰谷水果消消",
      W / 2,
      348,
      "900 76px 'PingFang SC', 'Microsoft YaHei', sans-serif",
      "#fffef2",
      "#2c5808",
      16
    );
    drawOutlinedText(
      "冰爽漏斗 · 鲜果对对消",
      W / 2,
      428,
      "900 30px 'PingFang SC', 'Microsoft YaHei', sans-serif",
      "#ffe44d",
      "#4a3208",
      8
    );
  }
  // Center Showcase Card
  const cardW = 540;
  const cardH = 390;
  const cardX = (W - cardW) / 2;
  const cardY = 515;

  ctx.fillStyle = "rgba(255, 254, 245, 0.94)";
  ctx.strokeStyle = "#a6e22e";
  ctx.lineWidth = 7;
  roundRect(ctx, cardX, cardY, cardW, cardH, 34);
  ctx.fill();
  ctx.stroke();

  const totalStars = Object.values(save.stars).reduce((a, b) => a + b, 0);
  const unlockedFruits = Object.keys(save.fruitStats).filter((k) => save.fruitStats[k] > 0).length;
  drawOutlinedText(
    `当前进度：第 ${save.level + 1} 关`,
    W / 2,
    cardY + 62,
    "900 34px 'PingFang SC', 'Microsoft YaHei', sans-serif",
    "#fffef0",
    "#3b5c0c",
    7
  );
  ctx.font = "700 22px 'PingFang SC', 'Microsoft YaHei', sans-serif";
  ctx.fillStyle = "#2d4c66";
  ctx.textAlign = "center";
  ctx.fillText(`已获星级：★ ${totalStars}    |    已收集鲜果：${unlockedFruits}/${FRUITS.length} 种`, W / 2, cardY + 112);

  hm.hitBoxes = [];

  // Primary Big "开始第N关" Button
  const mainBtnW = 420;
  const mainBtnH = 84;
  const mainBtnX = (W - mainBtnW) / 2;
  const mainBtnY = cardY + 150;

  ctx.fillStyle = "#1b4508";
  roundRect(ctx, mainBtnX, mainBtnY + 6, mainBtnW, mainBtnH, 26);
  ctx.fill();
  const mg = ctx.createLinearGradient(mainBtnX, mainBtnY, mainBtnX, mainBtnY + mainBtnH);
  mg.addColorStop(0, "#c8ff47");
  mg.addColorStop(0.65, "#8ee01e");
  mg.addColorStop(1, "#62a60c");
  ctx.fillStyle = mg;
  ctx.strokeStyle = "#1b4508";
  ctx.lineWidth = 5;
  roundRect(ctx, mainBtnX, mainBtnY, mainBtnW, mainBtnH, 26);
  ctx.fill();
  ctx.stroke();

  // Glossy top crescent highlight on main button
  ctx.fillStyle = "rgba(255, 255, 255, 0.45)";
  roundRect(ctx, mainBtnX + 14, mainBtnY + 6, mainBtnW - 28, 26, 13);
  ctx.fill();
  drawOutlinedText(
    `开始第 ${save.level + 1} 关`,
    W / 2,
    mainBtnY + mainBtnH / 2,
    "900 36px 'PingFang SC', 'Microsoft YaHei', sans-serif",
    "#ffffff",
    "#1b4508",
    8
  );
  hm.hitBoxes.push({
    x: mainBtnX,
    y: mainBtnY,
    w: mainBtnW,
    h: mainBtnH,
    action: () => {
      state.homeMenu = null;
      startLevel(save.level || 0);
    },
  });

  // 3 Sub-buttons row: 每日签到 / 鲜果图鉴 / 选关地图
  const subButtons = [
    { label: "每日签到", action: openDailyCheckin, badge: save.lastSignDate !== getTodayKey() },
    { label: "鲜果图鉴", action: openFruitBook, badge: false },
    { label: "选关地图", action: () => { state.homeMenu = null; openMap(); }, badge: false },
  ];
  const subW = 144;
  const subH = 64;
  const subGap = 18;
  const subStartX = (W - (subW * 3 + subGap * 2)) / 2;
  const subY = cardY + 272;

  subButtons.forEach((sb, idx) => {
    const bx = subStartX + idx * (subW + subGap);
    ctx.fillStyle = "#6e3d06";
    roundRect(ctx, bx, subY + 5, subW, subH, 18);
    ctx.fill();

    const sg = ctx.createLinearGradient(bx, subY, bx, subY + subH);
    sg.addColorStop(0, "#ffd84d");
    sg.addColorStop(1, "#f09418");
    ctx.fillStyle = sg;
    ctx.strokeStyle = "#6e3d06";
    ctx.lineWidth = 4;
    roundRect(ctx, bx, subY, subW, subH, 18);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "rgba(255, 255, 255, 0.42)";
    roundRect(ctx, bx + 10, subY + 5, subW - 20, 18, 9);
    ctx.fill();
    drawOutlinedText(
      sb.label,
      bx + subW / 2,
      subY + subH / 2,
      "900 23px 'PingFang SC', 'Microsoft YaHei', sans-serif",
      "#ffffff",
      "#5c3004",
      5.5
    );

    if (sb.badge) {
      ctx.fillStyle = "#ff2c24";
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(bx + subW - 8, subY + 8, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    hm.hitBoxes.push({ x: bx, y: subY, w: subW, h: subH, action: sb.action });
  });

  // Mandatory Healthy Gaming Counsel at bottom of Home Screen (standard 48-char full text with dark translucent backing)
  ctx.fillStyle = "rgba(8, 26, 54, 0.58)";
  roundRect(ctx, 76, 1118, W - 152, 102, 18);
  ctx.fill();
  ctx.font = "800 18px 'PingFang SC', 'Microsoft YaHei', sans-serif";
  ctx.fillStyle = "#ffffff";
  ctx.textAlign = "center";
  ctx.fillText("健康游戏忠告", W / 2, 1142);
  ctx.font = "700 17px 'PingFang SC', 'Microsoft YaHei', sans-serif";
  ctx.fillStyle = "rgba(240, 248, 255, 0.96)";
  ctx.fillText("抵制不良游戏，拒绝盗版游戏。注意自我保护，谨防受骗上当。", W / 2, 1172);
  ctx.fillText("适度游戏益脑，沉迷游戏伤身。合理安排时间，享受健康生活。", W / 2, 1200);
  ctx.restore();
}
function wrapLines(text, maxWidth, font) {
  ctx.save();
  ctx.font = font;
  const paragraphs = String(text || "").split("\n");
  const lines = [];
  for (const para of paragraphs) {
    let cur = "";
    for (const ch of para) {
      const next = cur + ch;
      if (ctx.measureText(next).width > maxWidth && cur.length > 0) {
        lines.push(cur);
        cur = ch;
      } else {
        cur = next;
      }
    }
    if (cur) lines.push(cur);
  }
  ctx.restore();
  return lines;
}

function drawCanvasModal() {
  const m = state.modal;
  if (!m) return;

  ctx.save();
  // Dimmed backdrop
  ctx.fillStyle = "rgba(10, 32, 62, 0.65)";
  ctx.fillRect(0, 0, W, H);

  const extra = m.extra || null;
  const isFruitBook = extra && extra.kind === "fruitBook";
  const isVictory = extra && extra.kind === "victory";

  const cardW = isFruitBook ? 636 : 580;
  const textFont = "700 21px 'PingFang SC', 'Microsoft YaHei', sans-serif";
  const lines = wrapLines(m.text, cardW - 68, textFont);

  // Layout action buttons in 2 columns if > 3 buttons, else 1 or 2 per row
  const actions = m.actions || [];
  const cols = actions.length > 3 ? 2 : actions.length >= 2 ? 2 : 1;
  const btnRows = Math.ceil(actions.length / cols);
  const btnH = 64;
  const btnGapY = 16;

  const extraContentH = isFruitBook ? 530 : isVictory ? 112 : 0;
  const cardH = Math.min(
    H - 80,
    168 + lines.length * 32 + extraContentH + btnRows * (btnH + btnGapY) + 28
  );
  const cardX = (W - cardW) / 2;
  const cardY = (H - cardH) / 2;

  // Outer lime-green rim + dark olive border matching game UI
  ctx.fillStyle = "rgba(6, 22, 44, 0.45)";
  roundRect(ctx, cardX, cardY + 12, cardW, cardH, 36);
  ctx.fill();

  ctx.fillStyle = "#a6e22e";
  ctx.strokeStyle = "#2b5209";
  ctx.lineWidth = 6;
  roundRect(ctx, cardX - 6, cardY - 6, cardW + 12, cardH + 12, 40);
  ctx.fill();
  ctx.stroke();

  const bgGrad = ctx.createLinearGradient(cardX, cardY, cardX, cardY + cardH);
  bgGrad.addColorStop(0, "#fffef8");
  bgGrad.addColorStop(1, "#fff1d0");
  ctx.fillStyle = bgGrad;
  ctx.strokeStyle = "#3c6210";
  ctx.lineWidth = 6;
  roundRect(ctx, cardX, cardY, cardW, cardH, 34);
  ctx.fill();
  ctx.stroke();

  // Optional modal ribbon banner image if provided in assets/images/modal_ribbon.png
  const ribbonImg = imgReady("modal_ribbon");
  if (ribbonImg) {
    ctx.drawImage(ribbonImg, (W - 500) / 2, cardY - 36, 500, 125);
  }

  // Modal Title (centered inside the green arch plate of modal_ribbon when present)
  drawOutlinedText(
    m.title,
    W / 2,
    ribbonImg ? cardY + 18 : cardY + 54,
    "900 36px 'PingFang SC', 'Microsoft YaHei', sans-serif",
    "#fffef2",
    "#285206",
    8.5
  );

  let cursorY = cardY + 108;

  // If Victory modal: draw 3 animated 3D stars stamping in!
  if (isVictory) {
    const elapsedMs = Math.max(0, nowMs() - (extra.createdAt || 0));
    const earned = extra.stars || 3;
    for (let s = 0; s < 3; s++) {
      const starDelay = s * 160;
      const t = Math.max(0, Math.min(1, (elapsedMs - starDelay) / 240));
      const bounce = t < 1 ? 1.5 - 0.5 * t : 1 + Math.sin((elapsedMs - starDelay) * 0.008) * 0.05;
      const sx = W / 2 + (s - 1) * 116;
      const sy = cursorY + 34 + (s === 1 ? -10 : 4);
      ctx.save();
      ctx.translate(sx, sy);
      const sc = t > 0 ? bounce : 0.01;
      ctx.scale(sc, sc);
      if (s < earned) {
        drawStarShape(0, 0, 38, 17, "#ffd83b", "#6e3b00", 5);
      } else {
        drawStarShape(0, 0, 36, 16, "#d0d7de", "#637282", 4);
      }
      ctx.restore();
    }
    cursorY += 108;
  }

  // Modal Body Lines
  ctx.font = textFont;
  ctx.fillStyle = "#2c465e";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  lines.forEach((line, idx) => {
    ctx.fillText(line, W / 2, cursorY + idx * 32);
  });
  cursorY += lines.length * 32 + 16;

  m.hitBoxes = [];

  // If Fruit Book modal: render a rich 4-column visual 3D fruit card grid (14 fruits)!
  if (isFruitBook) {
    const gCols = 4;
    const cellW = 134;
    const cellH = 118;
    const gapX = 14;
    const gapY = 12;
    const gridW = gCols * cellW + (gCols - 1) * gapX;
    const startX = (W - gridW) / 2;

    FRUITS.forEach((fr, idx) => {
      const r = Math.floor(idx / gCols);
      const c = idx % gCols;
      const itemsInRow = Math.min(gCols, FRUITS.length - r * gCols);
      const rowW = itemsInRow * cellW + (itemsInRow - 1) * gapX;
      const rx = (W - rowW) / 2 + c * (cellW + gapX);
      const ry = cursorY + r * (cellH + gapY);

      const count = save.fruitStats[idx] || 0;
      const claimed = !!save.claimedFruits[idx];
      const canClaim = count >= 6 && !claimed;

      // Card background
      ctx.fillStyle = canClaim ? "#fff6b8" : count > 0 ? "#ffffff" : "#eef3f7";
      ctx.strokeStyle = canClaim ? "#f09418" : count > 0 ? "#8ad11f" : "#b8c6d4";
      ctx.lineWidth = canClaim ? 4 : 3;
      roundRect(ctx, rx, ry, cellW, cellH, 16);
      ctx.fill();
      ctx.stroke();

      // Fruit sprite (dimmed silhouette if count === 0)
      drawFruit(idx, rx + cellW / 2, ry + 42, 24, count === 0);

      // Fruit name + progress badge
      ctx.font = "800 16px 'PingFang SC', 'Microsoft YaHei', sans-serif";
      ctx.fillStyle = count > 0 ? "#244058" : "#7c8d9e";
      ctx.textAlign = "center";
      ctx.fillText(count > 0 ? fr.name : "???", rx + cellW / 2, ry + 82);

      const statusText = claimed ? "已领奖" : canClaim ? `点击领${BOOK_REWARD}币` : `${Math.min(6, count)}/6`;
      ctx.font = "700 13px 'PingFang SC', 'Microsoft YaHei', sans-serif";
      ctx.fillStyle = claimed ? "#529e14" : canClaim ? "#d95008" : "#6c7f92";
      ctx.fillText(statusText, rx + cellW / 2, ry + 102);

      if (canClaim) {
        m.hitBoxes.push({
          x: rx,
          y: ry,
          w: cellW,
          h: cellH,
          action: () => {
            save.claimedFruits[idx] = true;
            state.coins += BOOK_REWARD;
            save.coins = state.coins;
            writeSave();
            Audio.play("win");
            Platform.vibrate("medium");
            openFruitBook();
          },
        });
      }
    });
    cursorY += 4 * (cellH + gapY) + 8;
  }

  const startY = cursorY;
  const btnW = cols === 2 ? 236 : 340;
  const gapX = 24;

  actions.forEach((act, idx) => {
    const r = Math.floor(idx / cols);
    const c = idx % cols;
    const itemsInRow = Math.min(cols, actions.length - r * cols);
    const totalRowW = itemsInRow * btnW + (itemsInRow - 1) * gapX;
    const bx = (W - totalRowW) / 2 + c * (btnW + gapX);
    const by = startY + r * (btnH + btnGapY);

    // Button shadow
    ctx.fillStyle = "#1b4508";
    roundRect(ctx, bx, by + 5, btnW, btnH, 20);
    ctx.fill();

    const btnGrad = ctx.createLinearGradient(bx, by, bx, by + btnH);
    if (act.style === "locked") {
      btnGrad.addColorStop(0, "#b8c4cc");
      btnGrad.addColorStop(1, "#8c9aa6");
    } else if (act.style === "secondary") {
      btnGrad.addColorStop(0, "#ffd452");
      btnGrad.addColorStop(1, "#f09819");
    } else {
      btnGrad.addColorStop(0, "#b5ea3f");
      btnGrad.addColorStop(0.7, "#8ed124");
      btnGrad.addColorStop(1, "#6fb314");
    }
    ctx.fillStyle = btnGrad;
    ctx.strokeStyle = act.style === "locked" ? "#4a5864" : "#1e4b09";
    ctx.lineWidth = 4.5;
    roundRect(ctx, bx, by, btnW, btnH, 20);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "rgba(255, 255, 255, 0.4)";
    roundRect(ctx, bx + 12, by + 5, btnW - 24, 18, 9);
    ctx.fill();
    const fontSize = act.label.length > 7 ? 21 : 25;
    drawOutlinedText(
      act.label,
      bx + btnW / 2,
      by + btnH / 2,
      `900 ${fontSize}px 'PingFang SC', 'Microsoft YaHei', sans-serif`,
      "#ffffff",
      act.style === "locked" ? "#3b4854" : "#184207",
      6
    );

    m.hitBoxes.push({ x: bx, y: by, w: btnW, h: btnH, action: act.action });
  });

  ctx.restore();
}

function scheduleNextFrame(cb) {
  if (typeof requestAnimationFrame === "function") {
    requestAnimationFrame(cb);
  } else if (canvas && typeof canvas.requestAnimationFrame === "function") {
    canvas.requestAnimationFrame(cb);
  } else {
    setTimeout(cb, 16);
  }
}

function frame() {
  const now = nowMs();
  if (state.lastFrameAt > 0) {
    const elapsed = now - state.lastFrameAt;
    // Normalize to 60fps baseline (16.667ms = 1.0); clamp to [0.35, 2.5] to guard against background tab pauses
    state.dt = Math.max(0.35, Math.min(2.5, elapsed / 16.667));
  } else {
    state.dt = 1;
  }
  state.lastFrameAt = now;

  updateFalling();
  ctx.save();
  if (canvas.width !== W || canvas.height !== H) {
    const fullSky = ctx.createLinearGradient(0, 0, 0, canvas.height);
    fullSky.addColorStop(0, "#7ec6f6");
    fullSky.addColorStop(0.55, "#8ddcf2");
    fullSky.addColorStop(1, "#5c94d4");
    ctx.fillStyle = fullSky;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.translate(Platform.offsetX, Platform.offsetY);
    ctx.scale(Platform.viewScale, Platform.viewScale);
  }

  drawScene();
  drawBoard();
  drawHud();
  drawEffects();
  drawHomeScreen();
  drawCanvasModal();
  ctx.restore();

  scheduleNextFrame(frame);
}

function handlePointerDown(p) {
  // Start looping BGM on first user touch
  Audio.startBgm();
  // 1. If a Canvas Modal is open, route clicks exclusively to modal buttons
  if (state.modal) {
    const boxes = state.modal.hitBoxes || [];
    for (const box of boxes) {
      if (p.x >= box.x && p.x <= box.x + box.w && p.y >= box.y && p.y <= box.y + box.h) {
        Audio.play("pick");
        Platform.vibrate("light");
        box.action();
        return;
      }
    }
    return;
  }

  // 2. If Home Screen is open, route clicks to home screen buttons + age badge
  if (state.homeMenu) {
    const topY = 118 + Platform.safeTop;
    if (Math.hypot(p.x - 64, p.y - topY) <= 36) {
      openSettings();
      return;
    }
    if (Math.abs(p.x - 132) <= 32 && Math.abs(p.y - topY) <= 32) {
      openAgeNotice();
      return;
    }
    if (Math.abs(p.x - 616) <= 78 && Math.abs(p.y - topY) <= 28) {
      openDailyCheckin();
      return;
    }
    const boxes = state.homeMenu.hitBoxes || [];
    for (const box of boxes) {
      if (p.x >= box.x && p.x <= box.x + box.w && p.y >= box.y && p.y <= box.y + box.h) {
        Audio.play("pick");
        Platform.vibrate("light");
        box.action();
        return;
      }
    }
    return;
  }

  const topY = 118 + Platform.safeTop;
  // Top-left gear button
  if (Math.hypot(p.x - 64, p.y - topY) <= 36) {
    openSettings();
    return;
  }
  // Top-left CADPA 8+ Age Badge
  if (Math.abs(p.x - 132) <= 30 && Math.abs(p.y - topY) <= 32) {
    openAgeNotice();
    return;
  }
  // Top-right Coin Pill (tap to open Daily Checkin / Fruit Book)
  if (Math.abs(p.x - 616) <= 78 && Math.abs(p.y - topY) <= 28) {
    openDailyCheckin();
    return;
  }
  // Top-center level title (tap to switch level quickly)
  if (p.x >= 260 && p.x <= 460 && p.y >= topY - 38 && p.y <= topY + 38) {
    openMap();
    return;
  }
  // Tool buttons stay tappable while paused so they can explain why they do not work.
  const toolButtons = [
    { x: 132, y: 1138, use: useEliminate },
    { x: 588, y: 1026, use: useShake },
    { x: 588, y: 1188, use: useShuffle },
  ];
  for (const button of toolButtons) {
    if (Math.abs(p.x - button.x) <= 84 && Math.abs(p.y - button.y) <= 56) {
      button.use();
      return;
    }
  }
  if (!state.running) return;

  // Hit-test visible fruits
  const candidates = visibleAliveTiles()
    .map((t) => ({ tile: t, dist: Math.hypot(p.x - t.x, p.y - t.y) }))
    .filter((item) => item.dist <= item.tile.r * 1.12)
    .sort((a, b) => a.dist - b.dist);

  if (candidates.length) {
    pickTile(candidates[0].tile);
  }
}

Platform.bindTouch(canvas, handlePointerDown);

// Prepare saved level in background and show the 3D Home Screen with Healthy Gaming Counsel on boot
startLevel(save.level || 0);
openHomeScreen();
scheduleNextFrame(frame);
