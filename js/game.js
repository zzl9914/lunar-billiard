(() => {
  const NES_W = 256;
  const NES_H = 240;
  const SCALE = 3;
  const BALL_R = 5.0;
  const STEP = 1 / 180;
  const STAGE_COUNT = 60;
  // Injected by asset-version.py; 1 is the first version of the counter.
  const ASSET_V = Number(document.documentElement.dataset.assetV) || 1;
  const MAG_SIZE = 210;
  const MAG_SCALE = 24;
  const MAG_PAD = 12;
  const EXTRA_ORDER = [
    "fanmade",
    "pentagon",
    "pentagon-flat",
    "pentagon-notch",
    "hexagon",
    "hexagon-flat",
    "hexagon-notch",
    "heptagon",
    "heptagon-flat",
    "heptagon-notch",
    "circle",
    "arc-60",
    "arc-90",
    "arc-120",
    "arc-180",
    "arc-240",
    "arc-270",
    "ellipse",
  ];

  // Only these ids may reach the SVG URL builder. Menu buttons and keyboard
  // shortcuts are internal, but the whitelist keeps a malformed id from ever
  // turning into an arbitrary path.
  const ALLOWED_TABLE_IDS = new Set([
    ...Object.keys(LunarStandard.RULES).map((key) => LunarStandard.RULES[key].table).filter(Boolean),
    ...EXTRA_ORDER,
    ...Array.from({ length: STAGE_COUNT }, (_, i) => String(i + 1)),
  ]);

  const BALL_COLORS = {
    1: "#3d7cff",
    2: "#e6d24a",
    3: "#3cb44a",
    4: "#f2a0c0",
    5: "#e23b4a",
    6: "#f08a24",
    7: "#c4843a",
  };

  const canvas = document.getElementById("table");
  const ctx = canvas.getContext("2d");
  const tipCanvas = document.getElementById("tip");
  const tipCtx = tipCanvas.getContext("2d");
  const cover = document.getElementById("cover");
  const coverCanvas = document.getElementById("coverCanvas");
  const coverCtx = coverCanvas.getContext("2d");
  let coverOpen = true;
  let bootReady = false;
  let enterRequested = false;

  const ui = {
    menu: document.getElementById("menu"),
    menuBtn: document.getElementById("menuBtn"),
    menuCloseBtn: document.getElementById("menuCloseBtn"),
    stageGrid: document.getElementById("stageGrid"),
    power: document.getElementById("power"),
    powerVal: document.getElementById("powerVal"),
    elev: document.getElementById("elev"),
    elevVal: document.getElementById("elevVal"),
    shootBtn: document.getElementById("shootBtn"),
    resetTipBtn: document.getElementById("resetTipBtn"),
    restartBtn: document.getElementById("restartBtn"),
    nextBtn: document.getElementById("nextBtn"),
    p1Box: document.getElementById("p1Box"),
    p2Box: document.getElementById("p2Box"),
    p1Score: document.getElementById("p1Score"),
    p2Score: document.getElementById("p2Score"),
    turnText: document.getElementById("turnText"),
    stageInfo: document.getElementById("stageInfo"),
    modeInfo: document.getElementById("modeInfo"),
    topMeta: document.getElementById("topMeta"),
    banner: document.getElementById("banner"),
    modeNote: document.getElementById("modeNote"),
    standardRuleText: document.getElementById("standardRuleText"),
    ruleStatus: document.getElementById("ruleStatus"),
    ruleText: document.getElementById("ruleText"),
  };

  const state = {
    big: false,
    calc: false,
    rules: "lunar",
    cueNumber: 0,
    calledPocket: null,
    groups: [null, null],
    breakShot: true,
    snookerPhase: "red",
    snookerClear: 2,
    lastSnookerOn: "red",
    fouls: [0, 0],
    needCuePick: false,
    kitchenOnly: false,
    tableId: null,
    table: null,
    mask: null,
    maskW: NES_W,
    maskH: NES_H,
    maskScale: 1,
    decodeScale: 4,
    tableImage: null,
    moonBg: null,
    balls: [],
    pockets: [],
    aim: -Math.PI / 2,
    fine: 0,
    aimLocked: false,
    power: 62,
    elev: 0,
    tipX: 0,
    tipY: 0,
    player: 0,
    scores: [0, 0],
    phase: "menu",
    ballInHand: false,
    draggingCue: false,
    draggingTip: false,
    shot: null,
    settleTimer: 0,
    pointerX: 128,
    pointerY: 148,
    pointerInside: false,
  };

  function sizeScale() {
    return state.calc ? 0.1 : 1;
  }

  function tableBallRadius() {
    if (state.table && state.table.ballRadius) return state.table.ballRadius;
    return BALL_R;
  }

  function isEnlargedCue(ball) {
    if (!state.big || !ball) return false;
    if (state.rules === "carom") return ball.n === 0 || ball.n === 1;
    return ball.n === 0;
  }

  function radiusForBall(ball) {
    const base = tableBallRadius();
    const sized = isEnlargedCue(ball) ? base * 1.5 : base;
    return sized * sizeScale();
  }

  function objectRadius() {
    return tableBallRadius() * sizeScale();
  }

  function cueRadius() {
    const base = tableBallRadius();
    return (state.big ? base * 1.5 : base) * sizeScale();
  }

  function simStep() {
    return state.calc ? STEP / 12 : STEP;
  }

  function radiusText(radius) {
    return state.calc ? radius.toFixed(2) : radius.toFixed(1);
  }

  function modeLabel() {
    const parts = [];
    if (state.big) parts.push("大母球模式");
    if (state.calc) parts.push("计算模式");
    return parts.join(" · ");
  }

  function modeNoteText() {
    if (state.calc && state.big) {
      return "大母球模式叠计算模式：母球半径是初始的 15%，目标球半径是初始的 10%。球会发光，鼠标附近会放大显示在框内。";
    }
    if (state.calc) {
      return "计算模式：所有球的半径缩小到原先的 10%。球会发光，鼠标附近会放大显示在框内。";
    }
    if (state.big) {
      return "大母球模式：母球半径增大 50%。标准球台的袋口和袋洞也放大 50%，球台本身仍是标准尺寸。三库开伦中，双方母球都增大 50%。";
    }
    return "大母球模式中，母球半径增大 50%，标准球台的袋口和袋洞也放大 50%。计算模式中，所有球的半径缩小到原先的 10%，球会发光，鼠标附近会放大显示在框内。";
  }

  function applyRadii() {
    for (const ball of state.balls) {
      ball.r = radiusForBall(ball);
      ball.m = LunarPhysics.massOf(ball.r);
    }
    if (state.balls.length) separateSpawn();
  }

  let coverError = "";

  function showBanner(text) {
    ui.banner.textContent = text;
    ui.banner.classList.toggle("hidden", !text);
    ui.banner.classList.remove("error-banner");
  }

  // Every async entry point funnels failures here: visible on the banner, in
  // the top bar and (while the cover is up) on the cover canvas itself.
  function reportError(context, err) {
    const detail = err && err.message ? err.message : String(err);
    const message = context + "：" + detail;
    ui.topMeta.textContent = message;
    showBanner(message);
    ui.banner.classList.add("error-banner");
    if (coverOpen) coverError = message;
    console.error("[" + context + "]", err);
  }

  function chooseDecodeScale() {
    // deviceMemory is non-standard (Chromium only); guard the type so a spoofed
    // or partial implementation cannot change the branch accidentally.
    const mem = typeof navigator.deviceMemory === "number" ? navigator.deviceMemory : 4;
    const cores = typeof navigator.hardwareConcurrency === "number" ? navigator.hardwareConcurrency : 4;
    if (mem <= 2 || cores <= 2) return 2;
    if (cores >= 8 && mem >= 8) return 6;
    return 4;
  }

  function isAllowedTableId(id) {
    return ALLOWED_TABLE_IDS.has(String(id));
  }

  function svgUrl(table) {
    if (table.kind === "lunar") return "assets/svg/stage" + String(table.id).padStart(2, "0") + ".svg";
    if (!isAllowedTableId(table.id)) throw new Error("未知球台 id：" + String(table.id));
    return "assets/svg/" + table.id + ".svg";
  }

  function maskAt(x, y) {
    const scale = state.maskScale || 1;
    const ix = Math.floor(x * scale);
    const iy = Math.floor(y * scale);
    if (ix < 0 || iy < 0 || ix >= state.maskW || iy >= state.maskH) return 3;
    return state.mask[iy * state.maskW + ix];
  }

  function clearStartDisks(table) {
    const spots = [table.cue, ...table.balls];
    const scale = state.maskScale || 1;
    for (const spot of spots) {
      const r = 7.2;
      const x0 = Math.max(0, Math.floor((spot.x - r) * scale));
      const y0 = Math.max(0, Math.floor((spot.y - r) * scale));
      const x1 = Math.min(state.maskW - 1, Math.ceil((spot.x + r) * scale));
      const y1 = Math.min(state.maskH - 1, Math.ceil((spot.y + r) * scale));
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          const dx = (x + 0.5) / scale - spot.x;
          const dy = (y + 0.5) / scale - spot.y;
          const i = y * state.maskW + x;
          if (dx * dx + dy * dy <= r * r && state.mask[i] !== 2) state.mask[i] = 0;
        }
      }
    }
  }

  function makeBall(n, x, y, r) {
    return {
      n,
      x,
      y,
      vx: 0,
      vy: 0,
      r,
      m: LunarPhysics.massOf(r),
      z: 0,
      vz: 0,
      wx: 0,
      wy: 0,
      wz: 0,
      alive: true,
    };
  }

  function resetBalls(table) {
    const cue = makeBall(0, table.cue.x, table.cue.y, tableBallRadius());
    cue.r = radiusForBall(cue);
    cue.m = LunarPhysics.massOf(cue.r);
    state.balls = [cue];
    for (const ball of table.balls) {
      const made = makeBall(ball.n, ball.x, ball.y, tableBallRadius());
      made.r = radiusForBall(made);
      made.m = LunarPhysics.massOf(made.r);
      state.balls.push(made);
    }
    separateSpawn();
  }

  function separateSpawn() {
    for (let iter = 0; iter < 8; iter++) {
      for (let i = 0; i < state.balls.length; i++) {
        for (let j = i + 1; j < state.balls.length; j++) {
          const a = state.balls[i];
          const b = state.balls[j];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const dist = Math.hypot(dx, dy) || 0.001;
          const min = a.r + b.r + 0.2;
          if (dist < min) {
            const push = (min - dist) / 2;
            const nx = dx / dist;
            const ny = dy / dist;
            a.x -= nx * push;
            a.y -= ny * push;
            b.x += nx * push;
            b.y += ny * push;
          }
        }
      }
    }
  }

  function livingObjects() {
    return state.balls.filter((b) => b.alive && !isCueBall(b));
  }

  function cueBall() {
    return state.balls.find((ball) => ball.n === state.cueNumber) || state.balls[0];
  }

  function isCueBall(ball) {
    return ball && ball.n === state.cueNumber;
  }

  function updateHud() {
    ui.p1Score.textContent = String(state.scores[0]);
    ui.p2Score.textContent = String(state.scores[1]);
    ui.p1Box.classList.toggle("active", state.player === 0);
    ui.p2Box.classList.toggle("active", state.player === 1);
    const who = "球员 " + (state.player + 1);
    if (state.phase === "menu") ui.turnText.textContent = "等待开球";
    else if (state.phase === "aim") {
      ui.turnText.textContent = state.ballInHand
        ? who + " 自由球，先放置白球"
        : state.aimLocked
          ? who + " 击球 · 方向已定住"
          : who + " 击球";
    } else if (state.phase === "moving") ui.turnText.textContent = "球在滚动";
    else if (state.phase === "clear") ui.turnText.textContent = "本台结束";
    if (state.table) {
      const label = state.table.kind === "lunar" ? "第 " + state.table.id + " 关 · " + state.table.name : state.table.name;
      ui.stageInfo.textContent = label + " · 剩余 " + livingObjects().length + " 颗";
      if (ui.ruleStatus) ui.ruleStatus.textContent = ruleStatusText();
      ui.topMeta.textContent = label;
    }
    const modeText = modeLabel();
    ui.modeInfo.textContent =
      (modeText ? modeText + " · " : "") +
      "白球半径 " +
      radiusText(cueBall() && cueBall().alive ? cueBall().r : cueRadius()) +
      (state.calc ? " · 目标球半径 " + radiusText(objectRadius()) : "");
    ui.powerVal.textContent = String(state.power);
    ui.elevVal.textContent = state.elev + "°";
  }

  function drawTip() {
    const w = tipCanvas.width;
    const h = tipCanvas.height;
    tipCtx.clearRect(0, 0, w, h);
    tipCtx.fillStyle = "#f4f1e8";
    tipCtx.beginPath();
    tipCtx.arc(w / 2, h / 2, 52, 0, Math.PI * 2);
    tipCtx.fill();
    tipCtx.strokeStyle = "#8d89a8";
    tipCtx.stroke();
    tipCtx.strokeStyle = "rgba(40,40,60,0.35)";
    tipCtx.beginPath();
    tipCtx.moveTo(w / 2, 14);
    tipCtx.lineTo(w / 2, h - 14);
    tipCtx.moveTo(14, h / 2);
    tipCtx.lineTo(w - 14, h / 2);
    tipCtx.stroke();
    const px = w / 2 + state.tipX * 46;
    const py = h / 2 - state.tipY * 46;
    tipCtx.fillStyle = "#d23b4a";
    tipCtx.beginPath();
    tipCtx.arc(px, py, 7, 0, Math.PI * 2);
    tipCtx.fill();
  }

  function worldFromEvent(ev) {
    const rect = canvas.getBoundingClientRect();
    const x = ((ev.clientX - rect.left) / rect.width) * NES_W;
    const y = ((ev.clientY - rect.top) / rect.height) * NES_H;
    return { x, y };
  }

  function aimAngle() {
    return state.aim + state.fine;
  }

  function predictAim() {
    const cue = cueBall();
    if (!cue || !cue.alive) return null;
    const ang = aimAngle();
    const dx = Math.cos(ang);
    const dy = Math.sin(ang);
    let x = cue.x;
    let y = cue.y;
    for (let i = 0; i < 280; i++) {
      x += dx * 1.1;
      y += dy * 1.1;
      const m = maskAt(x, y);
      if (m === 1 || m === 3 || m === 2) return { x, y, hit: null };
      for (const ball of state.balls) {
        if (!ball.alive || isCueBall(ball)) continue;
        if (Math.hypot(ball.x - x, ball.y - y) <= ball.r + cue.r) {
          return { x, y, hit: ball };
        }
      }
    }
    return { x, y, hit: null };
  }

  function ballFill(ball) {
    if (state.rules === "russian") return ball.n === 0 ? "#f0d24a" : "#f7f4ea";
    if (state.rules === "carom") {
      if (ball.n === 0) return "#f7f4ea";
      if (ball.n === 1) return "#f0d24a";
      return "#e23b4a";
    }
    if (ball.n === 0) return "#f7f4ea";
    if (ball.n >= 101) return "#c81e1e";
    if (state.rules === "snooker") {
      return { 2: "#f0d24a", 3: "#2f9e44", 4: "#8d5a2b", 5: "#2f6fed", 6: "#e58aa8", 7: "#1b1b1b" }[ball.n] || "#ddd";
    }
    if (ball.n === 8) return "#1b1b1b";
    if (ball.n >= 9) return BALL_COLORS[ball.n - 8] || "#ddd";
    return BALL_COLORS[ball.n] || "#f4f1ea";
  }

  function ballRgb(ball) {
    const hex = ballFill(ball).replace("#", "");
    const value = parseInt(hex, 16);
    return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
  }

  function drawBall(ball, targetCtx, scale, ox, oy) {
    const x = (ball.x - ox) * scale;
    const y = (ball.y - oy) * scale;
    const lift = ball.z * 0.8 * (scale / SCALE);
    const r = ball.r * scale * (1 + ball.z * 0.03);
    const cy = y + lift;
    if (state.calc) {
      const glowR = scale === SCALE ? Math.max(12, r + 10) : r + 6;
      const rgb = ballRgb(ball);
      const glow = targetCtx.createRadialGradient(x, cy, Math.max(0.4, r * 0.2), x, cy, glowR);
      glow.addColorStop(0, "rgba(" + rgb[0] + "," + rgb[1] + "," + rgb[2] + ",0.95)");
      glow.addColorStop(0.28, "rgba(" + rgb[0] + "," + rgb[1] + "," + rgb[2] + ",0.55)");
      glow.addColorStop(1, "rgba(" + rgb[0] + "," + rgb[1] + "," + rgb[2] + ",0)");
      targetCtx.fillStyle = glow;
      targetCtx.beginPath();
      targetCtx.arc(x, cy, glowR, 0, Math.PI * 2);
      targetCtx.fill();
      targetCtx.strokeStyle = "rgba(255,255,255,0.9)";
      targetCtx.lineWidth = scale === SCALE ? 1.2 : 1.6;
      targetCtx.beginPath();
      targetCtx.arc(x, cy, Math.max(r + 1.4, scale === SCALE ? 3.2 : r + 1.4), 0, Math.PI * 2);
      targetCtx.stroke();
    }
    targetCtx.beginPath();
    targetCtx.arc(x, cy, Math.max(r, scale === SCALE && state.calc ? 1.6 : r), 0, Math.PI * 2);
    targetCtx.fillStyle = ballFill(ball);
    targetCtx.fill();
    targetCtx.lineWidth = Math.min(1.5, Math.max(0.6, r * 0.28));
    targetCtx.strokeStyle = "rgba(0,0,0,0.35)";
    targetCtx.stroke();
    if (ball.n >= 9 && ball.n <= 15 && state.rules === "eight") {
      targetCtx.fillStyle = ballFill(ball);
      targetCtx.fillRect(x - r, cy - r * 0.38, r * 2, r * 0.76);
    }
    if (ball.n !== 0 && ball.n < 100 && r >= 5) {
      const darkNumber =
        state.rules === "russian" ||
        ball.n === 2 ||
        ball.n === 4 ||
        (state.rules === "carom" && ball.n === 1);
      targetCtx.fillStyle = darkNumber ? "#1a1a1a" : "#fff";
      targetCtx.font = "bold " + Math.round(r * 1.15) + "px sans-serif";
      targetCtx.textAlign = "center";
      targetCtx.textBaseline = "middle";
      targetCtx.fillText(String(ball.n), x, cy + 0.5);
    } else if (isCueBall(ball) && r >= 3) {
      targetCtx.fillStyle = "rgba(255,255,255,0.7)";
      targetCtx.beginPath();
      targetCtx.arc(x - r * 0.28, cy - r * 0.28, r * 0.22, 0, Math.PI * 2);
      targetCtx.fill();
    }
  }

  function drawScene(targetCtx, scale, ox, oy) {
    if (state.moonBg) {
      targetCtx.imageSmoothingEnabled = true;
      targetCtx.drawImage(state.moonBg, -ox * scale, -oy * scale, NES_W * scale, NES_H * scale);
    }
    targetCtx.imageSmoothingEnabled = true;
    targetCtx.drawImage(state.tableImage, -ox * scale, -oy * scale, NES_W * scale, NES_H * scale);

    if (state.phase === "aim" && cueBall().alive && !state.ballInHand) {
      const cue = cueBall();
      const pred = predictAim();
      const ang = aimAngle();
      targetCtx.strokeStyle = state.aimLocked ? "rgba(255,255,255,0.95)" : "rgba(255,255,255,0.8)";
      if (state.aimLocked) targetCtx.setLineDash([]);
      else targetCtx.setLineDash([6 * (scale / SCALE), 5 * (scale / SCALE)]);
      targetCtx.lineWidth = Math.max(1, scale / SCALE);
      targetCtx.beginPath();
      targetCtx.moveTo((cue.x - ox) * scale, (cue.y - oy) * scale);
      if (pred) targetCtx.lineTo((pred.x - ox) * scale, (pred.y - oy) * scale);
      targetCtx.stroke();
      targetCtx.setLineDash([]);
      if (pred && pred.hit) {
        targetCtx.strokeStyle = "rgba(94,224,255,0.9)";
        targetCtx.beginPath();
        targetCtx.arc(
          (pred.hit.x - ox) * scale,
          (pred.hit.y - oy) * scale,
          (pred.hit.r + 2) * scale,
          0,
          Math.PI * 2
        );
        targetCtx.stroke();
      }
      const back = 18 + state.power * 0.22;
      const cx = (cue.x - Math.cos(ang) * (cue.r + 4) - ox) * scale;
      const cy = (cue.y - Math.sin(ang) * (cue.r + 4) - oy) * scale;
      targetCtx.strokeStyle = "#d8b07a";
      targetCtx.lineWidth = 4 * (scale / SCALE);
      targetCtx.beginPath();
      targetCtx.moveTo(cx, cy);
      targetCtx.lineTo(cx - Math.cos(ang) * back * scale, cy - Math.sin(ang) * back * scale);
      targetCtx.stroke();
      targetCtx.lineWidth = 1;
    }

    for (const ball of state.balls) {
      if (ball.alive) drawBall(ball, targetCtx, scale, ox, oy);
    }

    if (state.ballInHand && state.phase === "aim") {
      const cue = cueBall();
      targetCtx.strokeStyle = "#5ee0ff";
      targetCtx.setLineDash([4 * (scale / SCALE), 4 * (scale / SCALE)]);
      targetCtx.beginPath();
      targetCtx.arc((cue.x - ox) * scale, (cue.y - oy) * scale, (cue.r + 3) * scale, 0, Math.PI * 2);
      targetCtx.stroke();
      targetCtx.setLineDash([]);
    }
  }

  function loupeOrigin() {
    const px = state.pointerX * SCALE;
    const py = state.pointerY * SCALE;
    const corners = [
      { x: MAG_PAD, y: MAG_PAD },
      { x: canvas.width - MAG_SIZE - MAG_PAD, y: MAG_PAD },
      { x: MAG_PAD, y: canvas.height - MAG_SIZE - MAG_PAD },
      { x: canvas.width - MAG_SIZE - MAG_PAD, y: canvas.height - MAG_SIZE - MAG_PAD },
    ];
    let best = corners[0];
    let bestD = -1;
    for (const corner of corners) {
      const d = Math.hypot(corner.x + MAG_SIZE / 2 - px, corner.y + MAG_SIZE / 2 - py);
      if (d > bestD) {
        bestD = d;
        best = corner;
      }
    }
    return best;
  }

  function drawMagnifier() {
    const half = MAG_SIZE / (2 * MAG_SCALE);
    const ox = state.pointerX - half;
    const oy = state.pointerY - half;
    const box = loupeOrigin();

    ctx.save();
    ctx.strokeStyle = "rgba(94,224,255,0.95)";
    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 4]);
    ctx.strokeRect((state.pointerX - half) * SCALE, (state.pointerY - half) * SCALE, half * 2 * SCALE, half * 2 * SCALE);
    ctx.setLineDash([]);
    ctx.restore();

    ctx.save();
    ctx.beginPath();
    ctx.rect(box.x, box.y, MAG_SIZE, MAG_SIZE);
    ctx.clip();
    ctx.translate(box.x, box.y);
    ctx.fillStyle = "#070612";
    ctx.fillRect(0, 0, MAG_SIZE, MAG_SIZE);
    drawScene(ctx, MAG_SCALE, ox, oy);
    ctx.strokeStyle = "rgba(255,255,255,0.85)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(MAG_SIZE / 2 - 10, MAG_SIZE / 2);
    ctx.lineTo(MAG_SIZE / 2 + 10, MAG_SIZE / 2);
    ctx.moveTo(MAG_SIZE / 2, MAG_SIZE / 2 - 10);
    ctx.lineTo(MAG_SIZE / 2, MAG_SIZE / 2 + 10);
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.strokeStyle = "#5ee0ff";
    ctx.lineWidth = 3;
    ctx.strokeRect(box.x, box.y, MAG_SIZE, MAG_SIZE);
    ctx.fillStyle = "rgba(8,8,20,0.82)";
    ctx.fillRect(box.x, box.y, 52, 20);
    ctx.fillStyle = "#f4f1ff";
    ctx.font = "12px sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText("放大", box.x + 8, box.y + 11);
    ctx.restore();
  }

  function draw() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (!state.tableImage) {
      if (state.moonBg) ctx.drawImage(state.moonBg, 0, 0, canvas.width, canvas.height);
      else {
        ctx.fillStyle = "#0b0916";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
      return;
    }
    drawScene(ctx, SCALE, 0, 0);
    if (state.calc) drawMagnifier();
  }

  function legalCueSpot(x, y) {
    const cue = cueBall();
    if (maskAt(x, y) !== 0) return false;
    if (state.kitchenOnly && state.table && state.table.kitchen) {
      const k = state.table.kitchen;
      if (x < k.x0 || x > k.x1 || y < k.y0 || y > k.y1) return false;
    }
    if (state.kitchenOnly && state.table && state.table.d) {
      const d = state.table.d;
      if (x > d.x || Math.hypot(x - d.x, y - d.y) > d.r) return false;
    }
    for (let a = 0; a < 12; a++) {
      const ang = (a / 12) * Math.PI * 2;
      if (maskAt(x + Math.cos(ang) * cue.r, y + Math.sin(ang) * cue.r) !== 0) return false;
    }
    for (const ball of state.balls) {
      if (!ball.alive || isCueBall(ball)) continue;
      if (Math.hypot(ball.x - x, ball.y - y) < ball.r + cue.r + 0.4) return false;
    }
    for (const p of state.pockets) {
      if (Math.hypot(p.x - x, p.y - y) < p.r + cue.r * 0.4) return false;
    }
    return true;
  }

  function findCueSpot(preferred) {
    if (legalCueSpot(preferred.x, preferred.y)) return preferred;
    for (let rad = 2; rad < 80; rad += 2) {
      for (let a = 0; a < 24; a++) {
        const ang = (a / 24) * Math.PI * 2;
        const x = preferred.x + Math.cos(ang) * rad;
        const y = preferred.y + Math.sin(ang) * rad;
        if (legalCueSpot(x, y)) return { x, y };
      }
    }
    return preferred;
  }

  function pocketCapture(ball) {
    for (const p of state.pockets) {
      const limit = Math.max(2.2, p.r - ball.r * 0.18);
      if (Math.hypot(ball.x - p.x, ball.y - p.y) <= limit) return p;
    }
    if (maskAt(ball.x, ball.y) === 2) {
      let best = null;
      let bestD = 99;
      for (const p of state.pockets) {
        const d = Math.hypot(ball.x - p.x, ball.y - p.y);
        if (d < bestD) {
          bestD = d;
          best = p;
        }
      }
      if (best && bestD < best.r + 2.5) return best;
    }
    return null;
  }

  function pocketRim(x, y) {
    for (const pocket of state.pockets) {
      const reach = typeof pocket.mouth === "number" ? pocket.mouth + 0.45 : pocket.r + 1.7;
      if (Math.hypot(x - pocket.x, y - pocket.y) <= reach) return true;
    }
    return false;
  }

  function railId(nx, ny) {
    if (Math.abs(nx) > Math.abs(ny)) return nx > 0 ? "left" : "right";
    return ny > 0 ? "top" : "bottom";
  }

  function collideWalls(ball) {
    if (ball.z > ball.r * 0.9) return false;
    const r = ball.r;
    // Wait until the ball is a little deeper in the cushion, then average a wider
    // set of rail pixels so a curved rail gets a stabler normal.
    const delay = r * 0.16;
    const reach = r + Math.max(1.4, r * 0.75);
    let nx = 0;
    let ny = 0;
    let hits = 0;
    let closest = Infinity;
    const scale = state.maskScale || 1;
    const span = (reach + 1) * scale;
    const x0 = Math.max(0, Math.floor(ball.x * scale - span));
    const y0 = Math.max(0, Math.floor(ball.y * scale - span));
    const x1 = Math.min(state.maskW - 1, Math.ceil(ball.x * scale + span));
    const y1 = Math.min(state.maskH - 1, Math.ceil(ball.y * scale + span));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const m = state.mask[y * state.maskW + x];
        if (m !== 1 && m !== 3) continue;
        const px = (x + 0.5) / scale;
        const py = (y + 0.5) / scale;
        if (pocketRim(px, py)) continue;
        const dx = ball.x - px;
        const dy = ball.y - py;
        const dist = Math.hypot(dx, dy);
        if (dist < closest) closest = dist;
        if (dist < reach && dist > 0.0001) {
          nx += dx / dist;
          ny += dy / dist;
          hits += 1;
        }
      }
    }
    if (!hits || closest >= r - delay) return false;
    const len = Math.hypot(nx, ny) || 1;
    nx /= len;
    ny /= len;
    const push = Math.max(0.55, r - closest + 0.2);
    ball.x += nx * push;
    ball.y += ny * push;
    return LunarPhysics.collideCushion(ball, nx, ny) ? railId(nx, ny) : false;
  }

  function collideBalls(a, b) {
    if (a.z > a.r * 0.7 || b.z > b.r * 0.7) return false;
    return LunarPhysics.collidePair(a, b);
  }

  function noteContact(shot, a, b) {
    const cue = isCueBall(a) ? a : isCueBall(b) ? b : null;
    const other = cue === a ? b : cue === b ? a : null;
    if (!cue || !other) return;
    shot.hitObject = true;
    shot.lastCueRail = null;
    if (!shot.firstHit) shot.firstHit = other;
    if (!shot.objectHits.includes(other.n)) {
      if (shot.objectHits.length === 1) shot.cushionsBeforeSecond = shot.cueCushions;
      shot.objectHits.push(other.n);
    }
    shot.railAfterContact = shot.railAfterContact || false;
  }

  function stepPhysics() {
    const shot = state.shot;
    const dt = simStep();
    for (const ball of state.balls) {
      if (!ball.alive) continue;
      LunarPhysics.integrate(ball, dt);
    }

    for (let i = 0; i < state.balls.length; i++) {
      for (let j = i + 1; j < state.balls.length; j++) {
        const a = state.balls[i];
        const b = state.balls[j];
        if (!a.alive || !b.alive) continue;
        if (collideBalls(a, b) && shot) noteContact(shot, a, b);
      }
    }

    for (const ball of state.balls) {
      if (!ball.alive) continue;
      // Drop first when the center is already in the hole. Checking the cushion
      // first lets a leftover pocket-rim pixel kick the ball back out.
      let pocket = state.rules === "carom" ? null : pocketCapture(ball);
      const rail = pocket ? false : collideWalls(ball);
      if (rail && shot) {
        shot.railAfterContact = shot.railAfterContact || shot.hitObject;
        if (isCueBall(ball)) {
          if (shot.lastCueRail !== rail) {
            shot.cueCushions += 1;
            shot.lastCueRail = rail;
            if (shot.objectHits.length < 2) shot.cushionsBeforeSecond = shot.cueCushions;
          }
        } else if (!shot.railedBalls.includes(ball.n)) {
          shot.railedBalls.push(ball.n);
        }
      }
      if (!pocket) pocket = state.rules === "carom" ? null : pocketCapture(ball);
      if (pocket) {
        ball.alive = false;
        ball.vx = 0;
        ball.vy = 0;
        if (isCueBall(ball)) shot.scratch = true;
        else {
          shot.potted.push(ball.n);
          shot.pottedBalls.push(ball);
          if (ball.n === 8) shot.eightPocket = pocket;
          if (state.rules === "lunar") state.scores[state.player] += ball.n;
        }
      } else if (maskAt(ball.x, ball.y) === 3) {
        shot.leftTable = true;
        if (state.rules === "carom") {
          ball.x = state.table.cue.x;
          ball.y = state.table.cue.y + (ball.n === 1 ? -16 : ball.n === 2 ? 0 : 16);
          ball.vx = 0;
          ball.vy = 0;
        } else {
          ball.alive = false;
          if (isCueBall(ball)) shot.scratch = true;
          else {
            shot.potted.push(ball.n);
            shot.pottedBalls.push(ball);
            shot.foul = true;
            if (state.rules === "lunar") state.scores[state.player] += ball.n;
          }
        }
      }
    }
  }

  function ballsMoving() {
    return state.balls.some((b) => b.alive && (Math.hypot(b.vx, b.vy) > 0.4 || b.z > 0));
  }

  function placeCue(preferred) {
    const cue = cueBall();
    const spot = findCueSpot(preferred || state.table.cue);
    cue.alive = true;
    cue.x = spot.x;
    cue.y = spot.y;
    cue.vx = 0;
    cue.vy = 0;
    cue.vz = 0;
    cue.z = 0;
    cue.wx = 0;
    cue.wy = 0;
    cue.wz = 0;
    cue.r = radiusForBall(cue);
    cue.m = LunarPhysics.massOf(cue.r);
  }

  function respotBall(ball) {
    const spot = (state.table.spots && state.table.spots[ball.n]) || state.table.cue;
    ball.alive = true;
    ball.x = spot.x;
    ball.y = spot.y;
    ball.vx = 0;
    ball.vy = 0;
    ball.z = 0;
    ball.vz = 0;
    ball.wx = 0;
    ball.wy = 0;
    ball.wz = 0;
    if (!legalCueSpot(ball.x, ball.y)) {
      const found = findCueSpot(spot);
      ball.x = found.x;
      ball.y = found.y;
    }
  }

  function updateSnookerPhase(result) {
    const reds = LunarStandard.redsLeft(state.balls);
    if (result.foul || !result.continueTurn) {
      state.snookerPhase = reds > 0 ? "red" : "clear";
      if (reds === 0 && state.snookerClear < 2) state.snookerClear = 2;
      return;
    }
    if (reds > 0) {
      state.snookerPhase = state.lastSnookerOn === "red" ? "color" : "red";
    } else if (state.snookerPhase !== "clear") {
      state.snookerPhase = "clear";
      state.snookerClear = 2;
    } else if (result.scoreAdd > 0) {
      state.snookerClear += 1;
    }
  }

  function ruleStatusText() {
    if (state.rules === "lunar") {
      return "当前是复刻规则。关掉大母球模式和计算模式，并把仰角、杆头击点放回正中，就是复刻手感。";
    }
    if (state.rules === "snooker") {
      const on = LunarStandard.snookerBallOn(state);
      const label = on === "red" ? "红球" : on === "color" ? "彩球" : ["", "", "黄", "绿", "棕", "蓝", "粉", "黑"][on];
      return "当前目标：" + label + "。红球剩余 " + LunarStandard.redsLeft(state.balls) + "。";
    }
    if (state.rules === "eight") {
      const g = state.groups[state.player];
      const groupText = g === "solid" ? "全色" : g === "stripe" ? "花色" : "尚未分组";
      if (state.breakShot) return "球员 " + (state.player + 1) + "：开球。尚未分组。";
      return "球员 " + (state.player + 1) + "：" + groupText + (state.calledPocket ? "。已点袋。" : "。击球前请点袋。");
    }
    if (state.rules === "nine") {
      const low = LunarStandard.lowestBall(state.balls);
      return "当前必须先打 " + (low ? low.n : "-") + " 号。连续犯规：" + state.fouls[state.player] + "。";
    }
    if (state.rules === "russian") {
      return state.needCuePick ? "请点选一颗球作为母球。" : "当前母球：" + (state.cueNumber === 0 ? "黄球" : state.cueNumber + " 号") + "。先到 8 分。";
    }
    if (state.rules === "carom") {
      return "球员 " + (state.player + 1) + " 使用" + (state.player === 0 ? "白球" : "黄球") + "。先到 15 分。";
    }
    return "";
  }

  function finishShot() {
    const shot = state.shot;
    state.shot = null;
    shot.railsOnBreak = shot.railedBalls.length;

    if (state.rules === "lunar") {
      const remaining = livingObjects().length;
      if (remaining === 0) {
        state.phase = "clear";
        const winner =
          state.scores[0] === state.scores[1]
            ? "平局"
            : state.scores[0] > state.scores[1]
              ? "球员 1 领先"
              : "球员 2 领先";
        showBanner((shot.scratch ? "本台清空，白球同时落袋 · " : "本台清空 · ") + winner);
        updateHud();
        return;
      }
      const foul = shot.scratch || !shot.hitObject || shot.foul;
      if (foul) {
        state.player = 1 - state.player;
        state.ballInHand = true;
        placeCue(state.table.cue);
        state.phase = "aim";
        state.aimLocked = false;
        showBanner(shot.scratch ? "白球落袋，对方自由球" : "犯规，对方自由球");
      } else if (shot.potted.length) {
        state.phase = "aim";
        state.aimLocked = false;
        showBanner("打进 " + shot.potted.join("、") + "，继续击球");
      } else {
        state.player = 1 - state.player;
        state.phase = "aim";
        state.aimLocked = false;
        showBanner("未进球，换对方击球");
      }
      updateHud();
      return;
    }

    state.lastSnookerOn = LunarStandard.snookerBallOn(state);
    const result = LunarStandard.resolve(state, shot);
    for (const ball of result.respot) respotBall(ball);
    if (result.scoreAdd) state.scores[state.player] += result.scoreAdd;
    if (result.oppAdd) state.scores[1 - state.player] += result.oppAdd;
    if (state.rules === "snooker") updateSnookerPhase(result);
    if (result.removePenalty) {
      const victim = livingObjects()[0];
      if (victim) victim.alive = false;
    }
    state.breakShot = false;
    state.calledPocket = null;
    state.aimLocked = false;
    state.phase = result.winner == null ? "aim" : "clear";
    if (result.winner != null) {
      showBanner(result.message);
      updateHud();
      return;
    }
    if (!result.continueTurn) state.player = 1 - state.player;
    if (state.rules === "carom") {
      state.cueNumber = state.player === 0 ? 0 : 1;
      applyRadii();
    }
    state.ballInHand = !!result.ballInHand;
    state.kitchenOnly = !!result.kitchen || (state.ballInHand && state.rules === "snooker");
    const russianCueScored = state.rules === "russian" && shot.scratch && shot.hitObject && !result.foul;
    if ((shot.scratch || (cueBall() && !cueBall().alive)) && !russianCueScored) placeCue(state.table.cue);
    if (state.rules === "russian") {
      state.needCuePick = true;
      state.cueNumber = -1;
    }
    showBanner(result.message);
    updateHud();
  }

  function shoot() {
    if (state.phase !== "aim" || state.ballInHand) return;
    if (state.needCuePick) {
      showBanner("请先点选母球");
      return;
    }
    if (state.rules === "eight" && !state.breakShot && state.calledPocket == null) {
      showBanner("请先点击袋口报袋");
      return;
    }
    const cue = cueBall();
    if (!cue || !cue.alive) return;
    LunarPhysics.strike(cue, aimAngle(), state.power, state.elev, state.tipX, state.tipY);
    state.shot = {
      hitObject: false,
      scratch: false,
      foul: false,
      leftTable: false,
      potted: [],
      pottedBalls: [],
      firstHit: null,
      objectHits: [],
      cueCushions: 0,
      cushionsBeforeSecond: 0,
      lastCueRail: null,
      railAfterContact: false,
      railedBalls: [],
      eightPocket: null,
      lowestAtStart: LunarStandard.lowestBall(state.balls),
    };
    state.kitchenOnly = false;
    state.phase = "moving";
    state.settleTimer = 0;
    showBanner("");
    updateHud();
  }

  function tick(dt) {
    if (state.phase !== "moving") return;
    let acc = dt;
    while (acc > 0) {
      stepPhysics();
      acc -= simStep();
    }
    if (!ballsMoving()) {
      state.settleTimer += dt;
      if (state.settleTimer > 0.18) finishShot();
    } else {
      state.settleTimer = 0;
    }
  }

  let tableLoad = 0;

  async function startTable(tableId, options) {
    if (!isAllowedTableId(tableId)) {
      reportError("球台选择", new Error("未知球台 id：" + String(tableId)));
      return;
    }
    try {
      await loadTable(tableId, options);
    } catch (err) {
      reportError("载入球台 " + tableId, err);
    }
  }

  async function loadTable(tableId, options) {
    const loadId = ++tableLoad;
    let table;
    const standard = LunarStandard.build(tableId, { big: state.big });
    if (standard) table = standard;
    else {
      const lunar = typeof tableId === "number" || /^\d+$/.test(String(tableId));
      const id = lunar ? Number(tableId) : tableId;
      const url = (lunar ? "assets/svg/stage" + String(id).padStart(2, "0") : "assets/svg/" + id) + ".svg?v=" + ASSET_V;
      const setup = LunarSvg.parseSetup(await LunarSvg.fetchText(url), url);
      table = {
        id,
        name: setup.name,
        kind: lunar ? "lunar" : "extra",
        cue: setup.cue,
        balls: setup.balls,
        ballRadius: setup.ballRadius,
        pockets: setup.pockets,
      };
    }

    state.tableId = tableId;
    state.table = table;
    state.rules = table.rules || "lunar";
    state.cueNumber = 0;
    state.calledPocket = null;
    state.groups = [null, null];
    state.breakShot = state.rules !== "lunar";
    state.snookerPhase = "red";
    state.snookerClear = 2;
    state.lastSnookerOn = "red";
    state.fouls = [0, 0];
    state.needCuePick = false;
    state.kitchenOnly = false;
    const decoded = await LunarSvg.decode(svgUrl(table) + "?v=" + ASSET_V, {
      scale: state.decodeScale,
      seeds: [table.cue, ...table.balls],
      pocketScale: table.kind === "standard" ? LunarStandard.pocketScale({ big: state.big }) : 1,
    });
    if (loadId !== tableLoad) return;
    state.mask = decoded.mask;
    state.maskW = decoded.width;
    state.maskH = decoded.height;
    state.maskScale = decoded.scale;
    state.pockets = decoded.pockets.length ? decoded.pockets : table.pockets.map((p) => ({ ...p }));
    clearStartDisks(table);
    state.tableImage = decoded.view;
    document.querySelectorAll(".rule-btn").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.rules === state.rules);
    });
    document.querySelectorAll(".stage-btn").forEach((btn) => {
      btn.classList.toggle("active", state.rules === "lunar" && String(btn.dataset.stage) === String(state.tableId));
    });
    document.querySelectorAll(".table-btn").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.table === state.tableId);
    });
    if (ui.standardRuleText) ui.standardRuleText.textContent = LunarStandard.RULES[state.rules].text;
    if (ui.ruleText) ui.ruleText.textContent = LunarStandard.RULES[state.rules].text;
    resetBalls(table);
    const cue = cueBall();
    if (!legalCueSpot(cue.x, cue.y)) {
      const spot = findCueSpot(table.cue);
      cue.x = spot.x;
      cue.y = spot.y;
    }
    state.pointerX = cue.x;
    state.pointerY = cue.y;
    state.pointerInside = false;
    state.player = 0;
    state.scores = [0, 0];
    state.phase = "aim";
    state.ballInHand = state.rules === "eight" || state.rules === "nine" || state.rules === "russian" || state.rules === "snooker";
    state.kitchenOnly = state.ballInHand;
    state.aimLocked = false;
    state.fine = 0;
    state.aim = Math.atan2(
      (table.balls[0] ? table.balls[0].y : table.cue.y) - table.cue.y,
      (table.balls[0] ? table.balls[0].x : table.cue.x + 20) - table.cue.x
    );
    state.shot = null;
    if (!options || options.closeMenu !== false) ui.menu.classList.add("hidden");
    showBanner("球员 1 开球");
    updateHud();
  }

  function nextTable() {
    const extraIndex = EXTRA_ORDER.indexOf(state.tableId);
    if (extraIndex >= 0) {
      return startTable(extraIndex + 1 < EXTRA_ORDER.length ? EXTRA_ORDER[extraIndex + 1] : 1);
    }
    if (LunarStandard.build(state.tableId)) return startTable(state.tableId);
    const id = Number(state.tableId) || 1;
    return startTable(id >= STAGE_COUNT ? EXTRA_ORDER[0] : id + 1);
  }

  function bindTip() {
    const setFromEvent = (ev) => {
      const rect = tipCanvas.getBoundingClientRect();
      const x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      const y = 1 - ((ev.clientY - rect.top) / rect.height) * 2;
      const len = Math.hypot(x, y);
      const scale = len > 0.92 ? 0.92 / len : 1;
      state.tipX = x * scale;
      state.tipY = y * scale;
      drawTip();
    };
    tipCanvas.addEventListener("pointerdown", (ev) => {
      state.draggingTip = true;
      tipCanvas.setPointerCapture(ev.pointerId);
      setFromEvent(ev);
    });
    tipCanvas.addEventListener("pointermove", (ev) => {
      if (state.draggingTip) setFromEvent(ev);
    });
    tipCanvas.addEventListener("pointerup", () => {
      state.draggingTip = false;
    });
  }

  function bindCanvas() {
    canvas.addEventListener("pointermove", (ev) => {
      if (!state.table) return;
      const p = worldFromEvent(ev);
      state.pointerX = p.x;
      state.pointerY = p.y;
      state.pointerInside = true;
      if (state.phase !== "aim") return;
      if (state.ballInHand && state.draggingCue) {
        if (legalCueSpot(p.x, p.y)) {
          cueBall().x = p.x;
          cueBall().y = p.y;
        }
        return;
      }
      if (state.aimLocked || state.ballInHand) return;
      const cue = cueBall();
      state.aim = Math.atan2(p.y - cue.y, p.x - cue.x);
      state.fine = 0;
    });
    canvas.addEventListener("pointerleave", () => {
      state.pointerInside = false;
    });
    canvas.addEventListener("pointerdown", (ev) => {
      if (state.phase !== "aim") return;
      const p = worldFromEvent(ev);
      state.pointerX = p.x;
      state.pointerY = p.y;
      state.pointerInside = true;
      if (state.needCuePick) {
        let best = null;
        let bestD = 8;
        for (const ball of state.balls) {
          if (!ball.alive) continue;
          const d = Math.hypot(ball.x - p.x, ball.y - p.y);
          if (d < bestD) {
            bestD = d;
            best = ball;
          }
        }
        if (best) {
          state.cueNumber = best.n;
          state.needCuePick = false;
          state.aimLocked = false;
          showBanner("已选 " + (best.n === 0 ? "黄球" : best.n + " 号") + " 为母球");
          updateHud();
        }
        return;
      }
      if (state.rules === "eight" && !state.breakShot) {
        for (let i = 0; i < state.pockets.length; i++) {
          const pocket = state.pockets[i];
          if (Math.hypot(pocket.x - p.x, pocket.y - p.y) <= pocket.r + 3) {
            state.calledPocket = pocket;
            showBanner("已点袋");
            updateHud();
            return;
          }
        }
      }
      if (state.ballInHand) {
        state.draggingCue = true;
        if (legalCueSpot(p.x, p.y)) {
          cueBall().x = p.x;
          cueBall().y = p.y;
        }
        return;
      }
      const cue = cueBall();
      if (!cue || !cue.alive) return;
      state.aim = Math.atan2(p.y - cue.y, p.x - cue.x);
      state.fine = 0;
      state.aimLocked = true;
      showBanner("方向已定住，可调击球点。再点屏幕换方向。");
      updateHud();
    });
    canvas.addEventListener("pointerup", () => {
      if (state.ballInHand && state.draggingCue) {
        state.draggingCue = false;
        if (legalCueSpot(cueBall().x, cueBall().y)) {
          state.ballInHand = false;
          state.aimLocked = false;
          showBanner("白球已放置，可以击球");
        } else {
          showBanner("这里不能放白球");
        }
        updateHud();
      }
    });
    canvas.addEventListener(
      "wheel",
      (ev) => {
        if (state.phase !== "aim") return;
        ev.preventDefault();
        state.fine += ev.deltaY > 0 ? 0.004 : -0.004;
      },
      { passive: false }
    );
  }

  function bindUi() {
    ui.menuBtn.addEventListener("click", () => ui.menu.classList.remove("hidden"));
    ui.menuCloseBtn.addEventListener("click", () => ui.menu.classList.add("hidden"));
    ui.power.addEventListener("input", () => {
      state.power = Number(ui.power.value);
      updateHud();
    });
    ui.elev.addEventListener("input", () => {
      state.elev = Number(ui.elev.value);
      updateHud();
    });
    ui.shootBtn.addEventListener("click", shoot);
    ui.resetTipBtn.addEventListener("click", () => {
      state.tipX = 0;
      state.tipY = 0;
      drawTip();
    });
    ui.restartBtn.addEventListener("click", () => {
      if (state.tableId != null) startTable(state.tableId);
    });
    ui.nextBtn.addEventListener("click", () => {
      if (state.tableId != null) nextTable();
    });
    document.querySelectorAll(".mode-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (btn.dataset.calc) {
          state.calc = !state.calc;
          btn.classList.toggle("active", state.calc);
        } else if (btn.dataset.big) {
          state.big = !state.big;
          btn.classList.toggle("active", state.big);
        }
        ui.modeNote.textContent = modeNoteText();
        if (state.tableId != null) startTable(state.tableId, { closeMenu: false });
        else updateHud();
      });
    });
    document.querySelectorAll(".table-btn").forEach((btn) => {
      btn.addEventListener("click", () => startTable(btn.dataset.table));
    });
    document.querySelectorAll(".rule-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const rules = btn.dataset.rules;
        const spec = LunarStandard.RULES[rules];
        if (ui.standardRuleText) ui.standardRuleText.textContent = spec.text;
        startTable(spec.table);
      });
    });
    window.addEventListener("keydown", (ev) => {
      if (coverOpen || coverConsumed) {
        ev.preventDefault();
        if (coverOpen) enterFromCover();
        return;
      }
      if (ev.code === "Space") {
        ev.preventDefault();
        shoot();
      } else if (ev.key === "q" || ev.key === "Q") state.fine -= 0.006;
      else if (ev.key === "e" || ev.key === "E") state.fine += 0.006;
    });
  }

  async function buildMenu() {
    ui.stageGrid.replaceChildren();
    let failed = 0;
    const stages = await Promise.all(
      Array.from({ length: STAGE_COUNT }, async (_, index) => {
        const id = index + 1;
        const url = "assets/svg/stage" + String(id).padStart(2, "0") + ".svg?v=" + ASSET_V;
        try {
          const setup = LunarSvg.parseSetup(await LunarSvg.fetchText(url), url);
          return { id, name: setup.name || "第 " + id + " 关" };
        } catch (err) {
          // One missing name must not blank out all 60 buttons.
          failed++;
          console.error("[关卡目录]", url, err);
          return { id, name: "名称暂不可用" };
        }
      })
    );
    for (const stage of stages) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "stage-btn";
      btn.dataset.stage = String(stage.id);
      btn.append(document.createTextNode("第 " + stage.id + " 关"));
      const small = document.createElement("small");
      small.textContent = stage.name;
      btn.appendChild(small);
      btn.addEventListener("click", () => startTable(stage.id));
      ui.stageGrid.appendChild(btn);
    }
    if (failed) reportError("关卡目录", new Error(failed + " 关名称读取失败，仍可点击进入"));
  }

  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (coverOpen) drawCover();
    tick(dt);
    draw();
    requestAnimationFrame(frame);
  }

  async function boot() {
    state.decodeScale = chooseDecodeScale();
    try {
      state.moonBg = await LunarSvg.loadImage("assets/moon-bg.jpg?v=" + ASSET_V);
    } catch (err) {
      // CSS background remains as the fallback; drawScene guards on moonBg.
      console.error("[背景图]", err);
    }
    await buildMenu();
    bindUi();
    bindCanvas();
    bindTip();
    drawTip();
    drawCover();
    updateHud();
    bootReady = true;
    if (enterRequested) enterFromCover();
    requestAnimationFrame(frame);
  }

  const COVER_TITLE = {
    L: ["###.......", "###.......", "###.......", "###.......", "###.......", "###.......", "###.......", "###.......", "###.......", "###.......", "###.......", "###.......", "###.......", "###.......", "###.......", "###.......", "##########", "##########", "##########", "##########"],
    u: ["..........", "..........", "..........", "..........", "..........", "..........", "###....###", "###....###", "###....###", "###....###", "###....###", "###....###", "###....###", "###....###", "###....###", "###....###", ".#########", ".#########", "..#######.", "...#####.."],
    n: ["..........", "..........", "..........", "..........", "..........", "..........", "###..####.", "##########", "####...###", "###....###", "###....###", "###....###", "###....###", "###....###", "###....###", "###....###", "###....###", "###....###", "###....###", "###....###"],
    a: ["..........", "..........", "..........", "..........", "..........", "..........", ".########.", "##########", "###....###", ".......###", "...#######", ".#########", "###....###", "###....###", "###....###", "###....###", ".#########", ".#########", "..#######.", ".........."],
    r: ["........", "........", "........", "........", "........", "........", "###.###.", "########", "####....", "###.....", "###.....", "###.....", "###.....", "###.....", "###.....", "###.....", "###.....", "###.....", "###.....", "###....."],
    B: ["########..", "#########.", "###....###", "###....###", "###....###", "###....###", "###....###", "#########.", "########..", "###....###", "###....###", "###....###", "###....###", "###....###", "###....###", "###....###", "#########.", "########..", "..........", ".........."],
    i: [".###.", ".###.", ".###.", ".....", ".....", ".....", ".###.", ".###.", ".###.", ".###.", ".###.", ".###.", ".###.", ".###.", ".###.", ".###.", ".###.", ".###.", ".###.", ".###."],
    l: ["###.", "###.", "###.", "###.", "###.", "###.", "###.", "###.", "###.", "###.", "###.", "###.", "###.", "###.", "###.", "###.", "###.", "###.", "###.", "###."],
    d: ["......###", "......###", "......###", "......###", "......###", "......###", ".########", "#########", "###...###", "###...###", "###...###", "###...###", "###...###", "###...###", "###...###", "###...###", ".########", ".########", "..######.", "........."],
    " ": [".....", ".....", ".....", ".....", ".....", ".....", ".....", ".....", ".....", ".....", ".....", ".....", ".....", ".....", ".....", ".....", ".....", ".....", ".....", "....."],
  };

  const COVER_PROMPT = {
    A: [".###.", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
    E: ["#####", "#....", "#....", "####.", "#....", "#....", "#####"],
    K: ["#...#", "#..#.", "#.#..", "##...", "#.#..", "#..#.", "#...#"],
    N: ["#...#", "##..#", "#.#.#", "#..##", "#...#", "#...#", "#...#"],
    O: [".###.", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."],
    P: ["####.", "#...#", "#...#", "####.", "#....", "#....", "#...."],
    R: ["####.", "#...#", "#...#", "####.", "#.#..", "#..#.", "#...#"],
    S: [".####", "#....", "#....", ".###.", "....#", "....#", "####."],
    T: ["#####", "..#..", "..#..", "..#..", "..#..", "..#..", "..#.."],
    Y: ["#...#", "#...#", ".#.#.", "..#..", "..#..", "..#..", "..#.."],
    " ": ["...", "...", "...", "...", "...", "...", "..."],
  };

  let coverConsumed = false;

  function enterFromCover() {
    if (!coverOpen) return;
    if (!bootReady) {
      enterRequested = true;
      return;
    }
    coverOpen = false;
    coverConsumed = true;
    cover.classList.add("hidden");
    startTable(1);
  }

  function drawCover() {
    coverCtx.fillStyle = "#000";
    coverCtx.fillRect(0, 0, 256, 240);
    drawCoverTitle("Lunar Biliard", 52);
    if (Math.floor(performance.now() / 480) % 2 === 0) {
      drawCoverPrompt("PRESS ANY KEY TO ENTER", 96);
    }
    if (coverError) {
      coverCtx.fillStyle = "#ff8a8a";
      coverCtx.font = "8px monospace";
      coverCtx.textAlign = "center";
      coverCtx.fillText(coverError.slice(0, 64), 128, 208);
      coverCtx.textAlign = "left";
    }
  }

  function drawCoverTitle(text, top) {
    const glyphs = COVER_TITLE;
    let width = 0;
    for (const ch of text) width += (glyphs[ch] ? glyphs[ch][0].length : 6) + 2;
    let x = Math.floor((256 - width) / 2);
    for (const ch of text) {
      const glyph = glyphs[ch];
      if (!glyph) {
        x += 8;
        continue;
      }
      for (let row = 0; row < glyph.length; row++) {
        for (let col = 0; col < glyph[row].length; col++) {
          if (glyph[row][col] !== "#") continue;
          coverCtx.fillStyle = "#93faff";
          coverCtx.fillRect(x + col, top + row, 1, 1);
        }
      }
      x += glyph[0].length + 2;
    }
  }

  function drawCoverPrompt(text, top) {
    const glyphs = COVER_PROMPT;
    let width = 0;
    for (const ch of text) width += (glyphs[ch] ? glyphs[ch][0].length : 4) + 1;
    let x = Math.floor((256 - width) / 2);
    coverCtx.fillStyle = "#d2b48c";
    for (const ch of text) {
      const glyph = glyphs[ch];
      if (!glyph) {
        x += 5;
        continue;
      }
      for (let row = 0; row < glyph.length; row++) {
        for (let col = 0; col < glyph[row].length; col++) {
          if (glyph[row][col] === "#") coverCtx.fillRect(x + col, top + row, 1, 1);
        }
      }
      x += glyph[0].length + 1;
    }
  }

  window.addEventListener(
    "keydown",
    (ev) => {
      if (!coverOpen && !coverConsumed) return;
      ev.preventDefault();
      ev.stopPropagation();
      if (coverOpen) enterFromCover();
    },
    true
  );
  window.addEventListener("keyup", () => {
    coverConsumed = false;
  });

  drawCover();

  boot().catch((err) => reportError("初始化", err));
})();
