// 击球流程层：摆球、碰撞、物理步进与一杆球的生命周期。
// 所有函数显式接收 state；UI 副作用通过 hooks = { showBanner, updateHud } 注入。
(function (root) {
  const M = root.LunarModel;
  const P = root.LunarPhysics;
  const Standard = root.LunarStandard;

  function makeBall(n, x, y, r) {
    return {
      n,
      x,
      y,
      vx: 0,
      vy: 0,
      r,
      m: P.massOf(r),
      z: 0,
      vz: 0,
      wx: 0,
      wy: 0,
      wz: 0,
      alive: true,
    };
  }

  function separateSpawn(state) {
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

  function resetBalls(state, table) {
    const cue = makeBall(0, table.cue.x, table.cue.y, M.tableBallRadius(state));
    cue.r = M.radiusForBall(state, cue);
    cue.m = P.massOf(cue.r);
    state.balls = [cue];
    for (const ball of table.balls) {
      const made = makeBall(ball.n, ball.x, ball.y, M.tableBallRadius(state));
      made.r = M.radiusForBall(state, made);
      made.m = P.massOf(made.r);
      state.balls.push(made);
    }
    separateSpawn(state);
  }

  function applyRadii(state) {
    for (const ball of state.balls) {
      ball.r = M.radiusForBall(state, ball);
      ball.m = P.massOf(ball.r);
    }
    if (state.balls.length) separateSpawn(state);
  }

  function livingObjects(state) {
    return state.balls.filter((b) => b.alive && !M.isCueBall(state, b));
  }

  function pocketCapture(state, ball) {
    for (const p of state.pockets) {
      const limit = Math.max(2.2, p.r - ball.r * 0.18);
      if (Math.hypot(ball.x - p.x, ball.y - p.y) <= limit) return p;
    }
    if (M.maskAt(state, ball.x, ball.y) === 2) {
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

  function pocketRim(state, x, y) {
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

  function collideWalls(state, ball) {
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
        if (pocketRim(state, px, py)) continue;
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
    return P.collideCushion(ball, nx, ny) ? railId(nx, ny) : false;
  }

  function collideBalls(a, b) {
    if (a.z > a.r * 0.7 || b.z > b.r * 0.7) return false;
    return P.collidePair(a, b);
  }

  function noteContact(state, shot, a, b) {
    const cue = M.isCueBall(state, a) ? a : M.isCueBall(state, b) ? b : null;
    const other = cue === a ? b : cue === b ? a : null;
    if (!cue || !other) return;
    shot.hitObject = true;
    shot.lastCueRail = null;
    if (!shot.firstHit) shot.firstHit = other;
    if (!shot.objectHits.includes(other.n)) {
      if (shot.objectHits.length === 1) shot.cushionsBeforeSecond = shot.cueCushions;
      shot.objectHits.push(other.n);
    }
  }

  // Snapshot before every fixed step so the renderer can draw at
  // prev + (cur - prev) * (acc / step) == "now minus one step", independent of
  // how many integer steps a given animation frame happened to run.
  function snapshotPrev(state) {
    for (const ball of state.balls) {
      ball.px = ball.x;
      ball.py = ball.y;
      ball.pz = ball.z;
    }
  }

  function freezePrev(state) {
    snapshotPrev(state);
    state.renderAlpha = 0;
  }

  function stepPhysics(state) {
    const shot = state.shot;
    const dt = M.simStep(state);
    for (const ball of state.balls) {
      if (!ball.alive) continue;
      P.integrate(ball, dt);
    }

    for (let i = 0; i < state.balls.length; i++) {
      for (let j = i + 1; j < state.balls.length; j++) {
        const a = state.balls[i];
        const b = state.balls[j];
        if (!a.alive || !b.alive) continue;
        if (collideBalls(a, b) && shot) noteContact(state, shot, a, b);
      }
    }

    for (const ball of state.balls) {
      if (!ball.alive) continue;
      // Drop first when the center is already in the hole. Checking the cushion
      // first lets a leftover pocket-rim pixel kick the ball back out.
      let pocket = state.rules === "carom" ? null : pocketCapture(state, ball);
      const rail = pocket ? false : collideWalls(state, ball);
      if (rail && shot) {
        shot.railAfterContact = shot.railAfterContact || shot.hitObject;
        if (M.isCueBall(state, ball)) {
          if (shot.lastCueRail !== rail) {
            shot.cueCushions += 1;
            shot.lastCueRail = rail;
            if (shot.objectHits.length < 2) shot.cushionsBeforeSecond = shot.cueCushions;
          }
        } else if (!shot.railedBalls.includes(ball.n)) {
          shot.railedBalls.push(ball.n);
        }
      }
      if (!pocket) pocket = state.rules === "carom" ? null : pocketCapture(state, ball);
      if (pocket) {
        ball.alive = false;
        ball.vx = 0;
        ball.vy = 0;
        if (M.isCueBall(state, ball)) shot.scratch = true;
        else {
          shot.potted.push(ball.n);
          shot.pottedBalls.push(ball);
          if (ball.n === 8) shot.eightPocket = pocket;
          if (state.rules === "lunar") state.scores[state.player] += ball.n;
        }
      } else if (M.maskAt(state, ball.x, ball.y) === 3) {
        shot.leftTable = true;
        if (state.rules === "carom") {
          ball.x = state.table.cue.x;
          ball.y = state.table.cue.y + (ball.n === 1 ? -16 : ball.n === 2 ? 0 : 16);
          ball.vx = 0;
          ball.vy = 0;
        } else {
          ball.alive = false;
          if (M.isCueBall(state, ball)) shot.scratch = true;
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

  function ballsMoving(state) {
    return state.balls.some((b) => b.alive && (Math.hypot(b.vx, b.vy) > 0.4 || b.z > 0));
  }

  function placeCue(state, preferred) {
    const cue = M.cueBall(state);
    const spot = M.findCueSpot(state, preferred || state.table.cue);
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
    cue.r = M.radiusForBall(state, cue);
    cue.m = P.massOf(cue.r);
  }

  function respotBall(state, ball) {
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
    if (!M.legalCueSpot(state, ball.x, ball.y, ball)) {
      const found = M.findCueSpot(state, spot, ball);
      ball.x = found.x;
      ball.y = found.y;
    }
  }

  function ruleStatusText(state) {
    if (state.rules === "lunar") {
      return "当前是复刻规则。关掉大母球模式和计算模式，并把仰角、杆头击点放回正中，就是复刻手感。";
    }
    if (state.rules === "snooker") {
      const on = Standard.snookerBallOn(state);
      const label =
        on === "over" ? "本局结束" : on === "red" ? "红球" : on === "color" ? "彩球" : ["", "", "黄", "绿", "棕", "蓝", "粉", "黑"][on] || "彩球";
      return "当前目标：" + label + "。红球剩余 " + Standard.redsLeft(state.balls) + "。";
    }
    if (state.rules === "eight") {
      const g = state.groups[state.player];
      const groupText = g === "solid" ? "全色" : g === "stripe" ? "花色" : "尚未分组";
      if (state.breakShot) return "球员 " + (state.player + 1) + "：开球。尚未分组。";
      return "球员 " + (state.player + 1) + "：" + groupText + (state.calledPocket ? "。已点袋。" : "。击球前请点袋。");
    }
    if (state.rules === "nine") {
      const low = Standard.lowestBall(state.balls);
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

  function finishShot(state, hooks) {
    const shot = state.shot;
    state.shot = null;
    shot.railsOnBreak = shot.railedBalls.length;

    if (state.rules === "lunar") {
      const remaining = livingObjects(state).length;
      if (remaining === 0) {
        state.phase = "clear";
        const winner =
          state.scores[0] === state.scores[1]
            ? "平局"
            : state.scores[0] > state.scores[1]
              ? "球员 1 领先"
              : "球员 2 领先";
        hooks.showBanner((shot.scratch ? "本台清空，白球同时落袋 · " : "本台清空 · ") + winner);
        hooks.updateHud();
        return;
      }
      const foul = shot.scratch || !shot.hitObject || shot.foul;
      if (foul) {
        state.player = 1 - state.player;
        state.ballInHand = true;
        placeCue(state, state.table.cue);
        state.phase = "aim";
        state.aimLocked = false;
        hooks.showBanner(shot.scratch ? "白球落袋，对方自由球" : "犯规，对方自由球");
      } else if (shot.potted.length) {
        state.phase = "aim";
        state.aimLocked = false;
        hooks.showBanner("打进 " + shot.potted.join("、") + "，继续击球");
      } else {
        state.player = 1 - state.player;
        state.phase = "aim";
        state.aimLocked = false;
        hooks.showBanner("未进球，换对方击球");
      }
      hooks.updateHud();
      return;
    }

    const result = Standard.resolve(state, shot);
    // resolve() is pure: all state patches it returns are applied here.
    if (result.groups) state.groups = result.groups;
    if (result.fouls) state.fouls = result.fouls;
    for (const ball of result.respot) respotBall(state, ball);
    if (result.scoreAdd) state.scores[state.player] += result.scoreAdd;
    if (result.oppAdd) state.scores[1 - state.player] += result.oppAdd;
    if (state.rules === "snooker") Standard.advanceSnooker(state, result);
    if (result.removePenalty) {
      const victim = livingObjects(state)[0];
      if (victim) victim.alive = false;
    }
    state.breakShot = false;
    state.calledPocket = null;
    state.aimLocked = false;
    state.phase = result.winner == null ? "aim" : "clear";
    if (result.winner != null) {
      hooks.showBanner(result.message);
      hooks.updateHud();
      return;
    }
    if (!result.continueTurn) state.player = 1 - state.player;
    if (state.rules === "carom") {
      state.cueNumber = state.player === 0 ? 0 : 1;
      applyRadii(state);
    }
    state.ballInHand = !!result.ballInHand;
    state.kitchenOnly = !!result.kitchen || (state.ballInHand && state.rules === "snooker");
    const russianCueScored = state.rules === "russian" && shot.scratch && shot.hitObject && !result.foul;
    const cue = M.cueBall(state);
    if ((shot.scratch || (cue && !cue.alive)) && !russianCueScored) placeCue(state, state.table.cue);
    if (state.rules === "russian") {
      state.needCuePick = true;
      state.cueNumber = -1;
    }
    hooks.showBanner(result.message);
    hooks.updateHud();
  }

  function shoot(state, hooks) {
    if (state.phase !== "aim" || state.ballInHand) return;
    if (state.needCuePick) {
      hooks.showBanner("请先点选母球");
      return;
    }
    if (state.rules === "eight" && !state.breakShot && state.calledPocket == null) {
      hooks.showBanner("请先点击袋口报袋");
      return;
    }
    const cue = M.cueBall(state);
    if (!cue || !cue.alive) return;
    P.strike(cue, M.aimAngle(state), state.power, state.elev, state.tipX, state.tipY);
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
      lowestAtStart: Standard.lowestBall(state.balls),
    };
    state.kitchenOnly = false;
    freezePrev(state);
    state.phase = "moving";
    state.settleTimer = 0;
    hooks.showBanner("");
    hooks.updateHud();
  }

  let stepAcc = 0;

  function tick(state, dt, hooks) {
    if (state.phase !== "moving") {
      stepAcc = 0;
      state.renderAlpha = 1;
      return;
    }
    // Fixed-step accumulator with a remainder: the old "while (acc > 0)" loop
    // rounded the step count up, so simulation speed tracked the refresh rate.
    const step = M.simStep(state);
    const maxSteps = state.calc ? Math.ceil(0.05 / step) + 12 : 12;
    stepAcc += dt;
    let steps = 0;
    while (stepAcc >= step && steps < maxSteps) {
      snapshotPrev(state);
      stepPhysics(state);
      stepAcc -= step;
      steps += 1;
    }
    // A frame that fell far behind drops the backlog instead of spiralling.
    if (steps === maxSteps) stepAcc = 0;
    // Fraction of the next step already elapsed; the renderer interpolates
    // between the last two simulated positions with it, so motion stays smooth
    // even when one frame runs 2 steps and the next runs 4.
    state.renderAlpha = stepAcc / step;
    if (!ballsMoving(state)) {
      state.settleTimer += dt;
      if (state.settleTimer > 0.18) finishShot(state, hooks);
    } else {
      state.settleTimer = 0;
    }
  }

  root.LunarFlow = {
    resetBalls,
    livingObjects,
    respotBall,
    ruleStatusText,
    finishShot,
    shoot,
    tick,
  };
})(typeof window !== "undefined" ? window : globalThis);
