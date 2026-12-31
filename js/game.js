// 编排层：state、DOM/HUD、球台加载、输入绑定与启动循环。
// 纯派生在 LunarModel，击球流程在 LunarFlow，画布绘制在 LunarRender，封面在 LunarCover。
(() => {
  const M = LunarModel;
  const Flow = LunarFlow;
  const Render = LunarRender;
  const Std = LunarStandard;
  const Svg = LunarSvg;
  const Cover = LunarCover;
  // Injected by asset-version.py; 1 is the first version of the counter.
  const ASSET_V = Number(document.documentElement.dataset.assetV) || 1;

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
    fouls: [0, 0],
    needCuePick: false,
    kitchenOnly: false,
    tableId: null,
    table: null,
    mask: null,
    maskW: M.NES_W,
    maskH: M.NES_H,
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
    renderAlpha: 1,
    pointerX: 128,
    pointerY: 148,
  };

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

  function svgUrl(table) {
    if (table.kind === "lunar") return "assets/svg/stage" + String(table.id).padStart(2, "0") + ".svg";
    if (!M.isAllowedTableId(table.id)) throw new Error("未知球台 id：" + String(table.id));
    return "assets/svg/" + table.id + ".svg";
  }

  // clearStartDisks works on state.mask, which is now a private copy of the
  // decoded mask (the decoder caches and shares its arrays read-only).
  function clearStartDisks(table, ballRadius) {
    const spots = [table.cue, ...table.balls];
    const scale = state.maskScale || 1;
    // Never clear wider than the ball footprint: a start spot sits at least one
    // ball radius inside the cushion, so this cannot bite into the rail.
    const r = Math.max(0.5, ballRadius);
    for (const spot of spots) {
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
      ui.stageInfo.textContent = label + " · 剩余 " + Flow.livingObjects(state).length + " 颗";
      if (ui.ruleStatus) ui.ruleStatus.textContent = Flow.ruleStatusText(state);
      ui.topMeta.textContent = label;
    }
    const modeText = M.modeLabel(state);
    const cue = M.cueBall(state);
    ui.modeInfo.textContent =
      (modeText ? modeText + " · " : "") +
      "白球半径 " +
      M.radiusText(state, cue && cue.alive ? cue.r : M.cueRadius(state)) +
      (state.calc ? " · 目标球半径 " + M.radiusText(state, M.objectRadius(state)) : "");
    ui.powerVal.textContent = String(state.power);
    ui.elevVal.textContent = state.elev + "°";
  }

  const uiHooks = { showBanner, updateHud };

  function worldFromEvent(ev) {
    const rect = canvas.getBoundingClientRect();
    const x = ((ev.clientX - rect.left) / rect.width) * M.NES_W;
    const y = ((ev.clientY - rect.top) / rect.height) * M.NES_H;
    return { x, y };
  }

  function drawTip() {
    Render.drawTip(state, tipCtx, tipCanvas);
  }

  function drawCover() {
    Cover.draw(coverCtx, coverError, performance.now());
  }

  let tableLoad = 0;

  async function startTable(tableId, options) {
    if (!M.isAllowedTableId(tableId)) {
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
    const standard = Std.build(tableId, { big: state.big });
    if (standard) table = standard;
    else {
      const lunar = typeof tableId === "number" || /^\d+$/.test(String(tableId));
      const id = lunar ? Number(tableId) : tableId;
      const url = (lunar ? "assets/svg/stage" + String(id).padStart(2, "0") : "assets/svg/" + id) + ".svg?v=" + ASSET_V;
      const setup = Svg.parseSetup(await Svg.fetchText(url), url);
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
    const rules = table.rules || "lunar";

    // Decode first and touch `state` only after the newest-load check: a slow
    // load can then never leave the previous table's balls under a new mask.
    const decoded = await Svg.decode(svgUrl(table) + "?v=" + ASSET_V, {
      scale: state.decodeScale,
      seeds: [table.cue, ...table.balls],
      pocketScale: table.kind === "standard" ? Std.pocketScale({ big: state.big }) : 1,
      seedOnly: table.kind === "standard",
    });
    if (loadId !== tableLoad) return;

    state.tableId = tableId;
    state.table = table;
    state.rules = rules;
    state.cueNumber = 0;
    state.calledPocket = null;
    state.groups = [null, null];
    state.breakShot = state.rules !== "lunar";
    state.snookerPhase = "red";
    state.snookerClear = 2;
    state.fouls = [0, 0];
    state.needCuePick = false;
    state.kitchenOnly = false;
    state.mask = decoded.mask.slice();
    state.maskW = decoded.width;
    state.maskH = decoded.height;
    state.maskScale = decoded.scale;
    state.pockets = decoded.pockets.length ? decoded.pockets : table.pockets.map((p) => ({ ...p }));
    clearStartDisks(table, table.ballRadius || M.BALL_R);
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
    if (ui.standardRuleText) ui.standardRuleText.textContent = Std.RULES[state.rules].text;
    if (ui.ruleText) ui.ruleText.textContent = Std.RULES[state.rules].text;
    Flow.resetBalls(state, table);
    const cue = M.cueBall(state);
    if (!M.legalCueSpot(state, cue.x, cue.y)) {
      const spot = M.findCueSpot(state, table.cue);
      cue.x = spot.x;
      cue.y = spot.y;
    }
    state.pointerX = cue.x;
    state.pointerY = cue.y;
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
    const extraIndex = M.EXTRA_ORDER.indexOf(state.tableId);
    if (extraIndex >= 0) {
      return startTable(extraIndex + 1 < M.EXTRA_ORDER.length ? M.EXTRA_ORDER[extraIndex + 1] : 1);
    }
    const standardIndex = M.STANDARD_ORDER.indexOf(state.tableId);
    if (standardIndex >= 0) {
      return startTable(standardIndex + 1 < M.STANDARD_ORDER.length ? M.STANDARD_ORDER[standardIndex + 1] : 1);
    }
    const id = Number(state.tableId) || 1;
    return startTable(id >= M.STAGE_COUNT ? M.EXTRA_ORDER[0] : id + 1);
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
      if (state.phase !== "aim") return;
      if (state.ballInHand && state.draggingCue) {
        const cue = M.cueBall(state);
        if (M.legalCueSpot(state, p.x, p.y)) {
          cue.x = p.x;
          cue.y = p.y;
        }
        return;
      }
      if (state.aimLocked || state.ballInHand) return;
      const cue = M.cueBall(state);
      state.aim = Math.atan2(p.y - cue.y, p.x - cue.x);
      state.fine = 0;
    });
    canvas.addEventListener("pointerdown", (ev) => {
      if (state.phase !== "aim") return;
      const p = worldFromEvent(ev);
      state.pointerX = p.x;
      state.pointerY = p.y;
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
        const cue = M.cueBall(state);
        if (M.legalCueSpot(state, p.x, p.y)) {
          cue.x = p.x;
          cue.y = p.y;
        }
        return;
      }
      const cue = M.cueBall(state);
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
        const cue = M.cueBall(state);
        if (M.legalCueSpot(state, cue.x, cue.y)) {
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

  function menuOpen() {
    return !ui.menu.classList.contains("hidden");
  }

  function openMenu() {
    ui.menu.classList.remove("hidden");
    // Drop focus so Space cannot re-activate the button that opened the menu.
    if (document.activeElement && typeof document.activeElement.blur === "function") document.activeElement.blur();
  }

  function closeMenu() {
    ui.menu.classList.add("hidden");
  }

  function shoot() {
    if (menuOpen()) return;
    Flow.shoot(state, uiHooks);
  }

  function bindUi() {
    ui.menuBtn.addEventListener("click", openMenu);
    ui.menuCloseBtn.addEventListener("click", closeMenu);
    cover.addEventListener("pointerdown", enterFromCover);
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
        ui.modeNote.textContent = M.modeNoteText(state);
        // Toggling a mode always restarts the current table: a mode switch must
        // never hand a player a way to disturb the balls mid-frame.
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
        const spec = Std.RULES[rules];
        if (ui.standardRuleText) ui.standardRuleText.textContent = spec.text;
        startTable(spec.table);
      });
    });
    window.addEventListener("keydown", (ev) => {
      // Cover keys are swallowed by the capture handler at the bottom of this
      // file; the menu is an overlay, not a state change, so game keys must be
      // filtered here; otherwise Space shoots straight through the menu.
      if (menuOpen()) {
        if (ev.key === "Escape") closeMenu();
        else if (ev.code === "Space") ev.preventDefault();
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
      Array.from({ length: M.STAGE_COUNT }, async (_, index) => {
        const id = index + 1;
        const url = "assets/svg/stage" + String(id).padStart(2, "0") + ".svg?v=" + ASSET_V;
        try {
          const setup = Svg.parseSetup(await Svg.fetchText(url), url);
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
    Flow.tick(state, dt, uiHooks);
    Render.draw(state, ctx, canvas);
    requestAnimationFrame(frame);
  }

  async function boot() {
    state.decodeScale = chooseDecodeScale();
    try {
      state.moonBg = await Svg.loadImage("assets/moon-bg.jpg?v=" + ASSET_V);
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
