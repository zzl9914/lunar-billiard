// 模型层：常量、球台白名单与只读派生函数（不含 DOM / 画布 / 物理写入）。
// 所有函数第一个参数都是游戏 state，便于在 Node 测试里直接驱动。
(function (root) {
  const NES_W = 256;
  const NES_H = 240;
  const SCALE = 3;
  const BALL_R = 5.0;
  const STEP = 1 / 180;
  const STAGE_COUNT = 60;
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
  // Order used by the "下一台" button when cycling through the standard rules.
  const STANDARD_ORDER = ["snooker", "eight", "nine", "russian", "carom"];

  // Only these ids may reach the SVG URL builder. Menu buttons and keyboard
  // shortcuts are internal, but the whitelist keeps a malformed id from ever
  // turning into an arbitrary path.
  const ALLOWED_TABLE_IDS = new Set([
    ...Object.keys(root.LunarStandard.RULES)
      .map((key) => root.LunarStandard.RULES[key].table)
      .filter(Boolean),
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

  function isAllowedTableId(id) {
    return ALLOWED_TABLE_IDS.has(String(id));
  }

  function sizeScale(state) {
    return state.calc ? 0.1 : 1;
  }

  function tableBallRadius(state) {
    if (state.table && state.table.ballRadius) return state.table.ballRadius;
    return BALL_R;
  }

  function isEnlargedCue(state, ball) {
    if (!state.big || !ball) return false;
    if (state.rules === "carom") return ball.n === 0 || ball.n === 1;
    return ball.n === 0;
  }

  function radiusForBall(state, ball) {
    const base = tableBallRadius(state);
    const sized = isEnlargedCue(state, ball) ? base * 1.5 : base;
    return sized * sizeScale(state);
  }

  function objectRadius(state) {
    return tableBallRadius(state) * sizeScale(state);
  }

  function cueRadius(state) {
    const base = tableBallRadius(state);
    return (state.big ? base * 1.5 : base) * sizeScale(state);
  }

  function simStep(state) {
    return state.calc ? STEP / 12 : STEP;
  }

  function radiusText(state, radius) {
    return state.calc ? radius.toFixed(2) : radius.toFixed(1);
  }

  function modeLabel(state) {
    const parts = [];
    if (state.big) parts.push("大母球模式");
    if (state.calc) parts.push("计算模式");
    return parts.join(" · ");
  }

  function modeNoteText(state) {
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

  function isCueBall(state, ball) {
    return ball && ball.n === state.cueNumber;
  }

  function cueBall(state) {
    return state.balls.find((ball) => ball.n === state.cueNumber) || state.balls[0];
  }

  function aimAngle(state) {
    return state.aim + state.fine;
  }

  function maskAt(state, x, y) {
    const scale = state.maskScale || 1;
    const ix = Math.floor(x * scale);
    const iy = Math.floor(y * scale);
    if (ix < 0 || iy < 0 || ix >= state.maskW || iy >= state.maskH) return 3;
    return state.mask[iy * state.maskW + ix];
  }

  function predictAim(state) {
    const cue = cueBall(state);
    if (!cue || !cue.alive) return null;
    const ang = aimAngle(state);
    const dx = Math.cos(ang);
    const dy = Math.sin(ang);
    let x = cue.x;
    let y = cue.y;
    for (let i = 0; i < 280; i++) {
      x += dx * 1.1;
      y += dy * 1.1;
      const m = maskAt(state, x, y);
      if (m === 1 || m === 3 || m === 2) return { x, y, hit: null };
      for (const ball of state.balls) {
        if (!ball.alive || isCueBall(state, ball)) continue;
        if (Math.hypot(ball.x - x, ball.y - y) <= ball.r + cue.r) {
          return { x, y, hit: ball };
        }
      }
    }
    return { x, y, hit: null };
  }

  // `ignore` lets respotBall check a ball's own target spot without the ball
  // blocking itself (it already sits at that position when checked).
  function legalCueSpot(state, x, y, ignore) {
    const cue = cueBall(state);
    if (maskAt(state, x, y) !== 0) return false;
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
      if (maskAt(state, x + Math.cos(ang) * cue.r, y + Math.sin(ang) * cue.r) !== 0) return false;
    }
    for (const ball of state.balls) {
      if (!ball.alive || isCueBall(state, ball) || ball === ignore) continue;
      if (Math.hypot(ball.x - x, ball.y - y) < ball.r + cue.r + 0.4) return false;
    }
    for (const p of state.pockets) {
      if (Math.hypot(p.x - x, p.y - y) < p.r + cue.r * 0.4) return false;
    }
    return true;
  }

  function findCueSpot(state, preferred, ignore) {
    if (legalCueSpot(state, preferred.x, preferred.y, ignore)) return preferred;
    for (let rad = 2; rad < 80; rad += 2) {
      for (let a = 0; a < 24; a++) {
        const ang = (a / 24) * Math.PI * 2;
        const x = preferred.x + Math.cos(ang) * rad;
        const y = preferred.y + Math.sin(ang) * rad;
        if (legalCueSpot(state, x, y, ignore)) return { x, y };
      }
    }
    return preferred;
  }

  function ballFill(state, ball) {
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

  root.LunarModel = {
    NES_W,
    NES_H,
    SCALE,
    BALL_R,
    STAGE_COUNT,
    MAG_SIZE,
    MAG_SCALE,
    MAG_PAD,
    EXTRA_ORDER,
    STANDARD_ORDER,
    isAllowedTableId,
    tableBallRadius,
    radiusForBall,
    objectRadius,
    cueRadius,
    simStep,
    radiusText,
    modeLabel,
    modeNoteText,
    isCueBall,
    cueBall,
    aimAngle,
    maskAt,
    predictAim,
    legalCueSpot,
    findCueSpot,
    ballFill,
  };
})(typeof window !== "undefined" ? window : globalThis);
