// Zero-dependency regression tests for the physics and rule modules.
// Run with: node tests/run.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
for (const file of ["js/physics.js", "js/standard.js", "js/model.js", "js/flow.js"]) {
  vm.runInThisContext(fs.readFileSync(path.join(root, file), "utf8"), { filename: file });
}
const P = globalThis.LunarPhysics;
const S = globalThis.LunarStandard;
const M = globalThis.LunarModel;
const F = globalThis.LunarFlow;

let passed = 0;
let failed = 0;
function test(name, fn) {
  try {
    fn();
    passed += 1;
    console.log("ok   " + name);
  } catch (err) {
    failed += 1;
    console.error("FAIL " + name + "\n     " + (err && err.message ? err.message : err));
  }
}

// --- helpers -----------------------------------------------------------
function ball(n, x, y, r = 5) {
  return { n, x, y, vx: 0, vy: 0, r, m: P.massOf(r), z: 0, vz: 0, wx: 0, wy: 0, wz: 0, alive: true };
}
function mkShot(over) {
  return Object.assign(
    {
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
      railAfterContact: true,
      railedBalls: [],
      eightPocket: null,
      railsOnBreak: 0,
      lowestAtStart: null,
    },
    over
  );
}
function makeState(rules, id) {
  const table = S.build(id, {});
  const balls = [ball(0, table.cue.x, table.cue.y), ...table.balls.map((b) => ball(b.n, b.x, b.y))];
  const state = {
    rules,
    table,
    cueNumber: 0,
    calledPocket: null,
    groups: [null, null],
    breakShot: rules !== "lunar",
    snookerPhase: "red",
    snookerClear: 2,
    fouls: [0, 0],
    player: 0,
    scores: [0, 0],
    balls,
    ballInHand: false,
    kitchenOnly: false,
    needCuePick: false,
    mask: new Uint8Array(M.NES_W * M.NES_H),
    maskW: M.NES_W,
    maskH: M.NES_H,
    maskScale: 1,
    pockets: table.pockets.map((p) => ({ ...p })),
    settleTimer: 0,
    shot: null,
    aim: 0,
    fine: 0,
    power: 50,
    elev: 0,
    tipX: 0,
    tipY: 0,
  };
  return { state, table };
}
const hooks = { showBanner() {}, updateHud() {} };
function movingState() {
  const st = {
    rules: "lunar",
    phase: "moving",
    calc: false,
    big: false,
    cueNumber: 0,
    table: { cue: { x: 40, y: 120 }, balls: [], ballRadius: 5 },
    balls: [ball(0, 20, 120, 5)],
    mask: new Uint8Array(M.NES_W * M.NES_H),
    maskW: M.NES_W,
    maskH: M.NES_H,
    maskScale: 1,
    pockets: [],
    scores: [0, 0],
    player: 0,
    settleTimer: 0,
    ballInHand: false,
    shot: mkShot({}),
  };
  st.balls[0].vx = 200;
  return st;
}
// Mirrors finishShot in game.js closely enough to drive resolve()/advanceSnooker().
function playShot(state, pottedBalls, opts = {}) {
  for (const b of pottedBalls) b.alive = false;
  const shot = mkShot(
    Object.assign(
      {
        pottedBalls,
        potted: pottedBalls.map((b) => b.n),
        firstHit: pottedBalls[0] || opts.firstHit || null,
      },
      opts
    )
  );
  if (opts.firstHit === null) shot.firstHit = null;
  const result = S.resolve(state, shot);
  if (result === null) return null;
  if (result.groups) state.groups = result.groups;
  if (result.fouls) state.fouls = result.fouls;
  for (const b of result.respot) b.alive = true;
  if (result.scoreAdd) state.scores[state.player] += result.scoreAdd;
  if (result.oppAdd) state.scores[1 - state.player] += result.oppAdd;
  if (state.rules === "snooker") S.advanceSnooker(state, result);
  if (result.winner == null && !result.continueTurn) state.player = 1 - state.player;
  return result;
}
const alive = (state, n) => state.balls.find((b) => b.n === n);

// --- physics -----------------------------------------------------------
test("physics: centre strike gives forward roll with no spin", () => {
  const cue = ball(0, 128, 120, 5);
  P.strike(cue, 0, 50, 0, 0, 0);
  assert.ok(Math.abs(cue.vx - 205.5) < 1e-6);
  assert.ok(Math.abs(cue.vy) < 1e-9);
  assert.ok(Math.abs(cue.wx) < 1e-9 && Math.abs(cue.wy) < 1e-9 && Math.abs(cue.wz) < 1e-9);
});

test("physics: cloth integration is step-size invariant", () => {
  const run = (dt) => {
    const b = ball(0, 100, 100, 5);
    b.vx = 200;
    const steps = Math.round(1 / dt);
    for (let i = 0; i < steps; i++) P.integrate(b, dt);
    return b;
  };
  const coarse = run(1 / 180);
  const fine = run(1 / 2160);
  const coarseSpeed = Math.hypot(coarse.vx, coarse.vy);
  const fineSpeed = Math.hypot(fine.vx, fine.vy);
  assert.ok(Math.abs(coarseSpeed - fineSpeed) / coarseSpeed < 0.01, "speed drift " + coarseSpeed + " vs " + fineSpeed);
  assert.ok(Math.abs(coarse.x - fine.x) < 0.1, "position drift " + (coarse.x - fine.x));
  assert.ok(Math.abs(coarse.wy - fine.wy) < 0.5, "spin drift " + (coarse.wy - fine.wy));
});

test("physics: cushion reverses normal velocity with restitution", () => {
  const b = ball(0, 0, 0, 5);
  b.vx = 100;
  assert.equal(P.collideCushion(b, -1, 0), true);
  assert.ok(Math.abs(b.vx + 84) < 1e-9, "vx=" + b.vx);
  assert.ok(Math.abs(b.wy) > 1, "cushion should leave running spin");
  assert.equal(P.collideCushion(b, -1, 0), false);
});

test("physics: equal-ball collision conserves momentum", () => {
  const a = ball(0, 0, 0, 5);
  const b = ball(1, 9.9, 0, 5);
  a.vx = 100;
  assert.equal(P.collidePair(a, b), true);
  assert.ok(Math.abs(a.vx + b.vx - 100) < 1e-6);
  assert.ok(Math.abs(a.vx - 3) < 1e-6 && Math.abs(b.vx - 97) < 1e-6);
});

// --- table builders ----------------------------------------------------
test("tables: standard builders expose expected racks and spots", () => {
  const snooker = S.build("snooker", {});
  assert.equal(snooker.balls.length, 21);
  assert.equal(snooker.balls.filter((b) => b.n >= 101).length, 15);
  for (const n of [2, 3, 4, 5, 6, 7]) assert.ok(snooker.spots[n], "snooker spot " + n);
  const eight = S.build("eight", {});
  assert.equal(eight.balls.length, 15);
  assert.ok(eight.spots[8], "eight ball needs a foot-spot respot target");
  const nine = S.build("nine", {});
  assert.equal(nine.balls.length, 9);
  assert.ok(nine.spots[9], "nine needs a foot-spot respot target");
  assert.ok(nine.spots[9].x > nine.cue.x + 50, "foot spot must be at the foot end, not at the cue spot");
  assert.equal(S.build("russian", {}).balls.length, 15);
  const carom = S.build("carom", {});
  assert.equal(carom.balls.length, 2);
  assert.equal(carom.pockets.length, 0);
  // Every builder must expose the id/name that loadTable and the HUD rely on,
  // and every standard rule must point at an existing table.
  for (const id of M.STANDARD_ORDER) {
    const built = S.build(id, {});
    assert.equal(built.id, id);
    assert.ok(built.name && built.name.length > 0, id + " needs a name");
    assert.equal(S.RULES[id].table, id);
    assert.ok(S.RULES[id].text.length > 0);
  }
});

// --- snooker -----------------------------------------------------------
test("snooker: last red is followed by a free colour, then clearance ends the frame", () => {
  const { state } = makeState("snooker", "snooker");
  for (let i = 0; i < 15; i++) {
    assert.equal(S.snookerBallOn(state), "red");
    const red = state.balls.find((b) => b.n >= 101 && b.alive);
    const r1 = playShot(state, [red]);
    assert.equal(r1.foul, false);
    assert.equal(r1.scoreAdd, 1);
    assert.equal(S.snookerBallOn(state), "color");
    const r2 = playShot(state, [alive(state, 2)]);
    assert.equal(r2.foul, false);
    assert.equal(r2.scoreAdd, 2);
    assert.equal(alive(state, 2).alive, true, "colour is re-spotted");
    assert.equal(S.snookerBallOn(state), i < 14 ? "red" : 2);
  }
  for (const n of [2, 3, 4, 5, 6, 7]) {
    assert.equal(S.snookerBallOn(state), n);
    const r = playShot(state, [alive(state, n)]);
    assert.equal(r.foul, false);
    assert.equal(r.scoreAdd, n);
  }
  assert.equal(state.scores[0], 15 + 15 * 2 + 2 + 3 + 4 + 5 + 6 + 7);
  assert.equal(state.snookerPhase, "over");
  assert.equal(S.snookerBallOn(state), "over");
});

test("snooker: black decides the frame, tie re-spots it", () => {
  const { state } = makeState("snooker", "snooker");
  for (const b of state.balls) {
    if (b.n >= 101) b.alive = false;
    else if (b.n >= 2 && b.n <= 6) b.alive = false;
  }
  state.snookerPhase = "clear";
  state.snookerClear = 7;
  state.scores = [40, 47];
  const black = alive(state, 7);
  const r1 = playShot(state, [black]);
  assert.equal(r1.winner, null);
  assert.match(r1.message, /平分/);
  assert.equal(black.alive, true);
  assert.equal(S.snookerBallOn(state), 7);
  const r2 = playShot(state, [black]);
  assert.equal(r2.winner, 0);
  assert.equal(S.snookerBallOn(state), "over");
});

test("snooker: foul during clearance keeps the same colour on", () => {
  const { state } = makeState("snooker", "snooker");
  for (const b of state.balls) {
    if (b.n >= 101) b.alive = false;
  }
  state.snookerPhase = "clear";
  state.snookerClear = 3;
  const yellow = alive(state, 2);
  const r = playShot(state, [], { firstHit: yellow });
  assert.equal(r.foul, true);
  assert.equal(r.oppAdd, 4);
  assert.equal(S.snookerBallOn(state), 3);
});

test("snooker: phase flags only live in standard.js", () => {
  const src = fs.readFileSync(path.join(root, "js/game.js"), "utf8");
  assert.ok(!/snookerClear\s*\+=/.test(src), "game.js must not advance snookerClear itself");
  assert.ok(!/lastSnookerOn/.test(src), "stale duplicate snooker flag");
});

// --- eight ball --------------------------------------------------------
test("eight: 8 on the break is re-spotted, not a loss", () => {
  const { state, table } = makeState("eight", "eight");
  const eight = alive(state, 8);
  const r = playShot(state, [eight], { firstHit: alive(state, 1), railsOnBreak: 5 });
  assert.equal(r.winner, null);
  assert.equal(r.foul, false);
  assert.ok(r.respot.includes(eight));
  assert.equal(state.groups[0], null);
  assert.ok(table.spots[8].x > table.cue.x + 50);
});

test("eight: 8 on the break with scratch is a foul, still no winner", () => {
  const { state } = makeState("eight", "eight");
  const eight = alive(state, 8);
  const cue = alive(state, 0);
  cue.alive = false;
  const r = playShot(state, [eight], { firstHit: alive(state, 1), scratch: true, railsOnBreak: 2 });
  assert.equal(r.winner, null);
  assert.equal(r.foul, true);
  assert.ok(r.respot.includes(eight));
});

test("eight: 8 potted early loses, legal clearance wins only when called", () => {
  let { state } = makeState("eight", "eight");
  state.breakShot = false;
  let r = playShot(state, [alive(state, 8)], { firstHit: alive(state, 8) });
  assert.equal(r.winner, 1);

  ({ state } = makeState("eight", "eight"));
  state.breakShot = false;
  state.groups = ["solid", "stripe"];
  for (const n of [1, 2, 3, 4, 5, 6, 7]) alive(state, n).alive = false;
  const pocket = { x: 1, y: 1 };
  state.calledPocket = pocket;
  const eight = alive(state, 8);
  r = playShot(state, [eight], { firstHit: eight, eightPocket: pocket });
  assert.equal(r.winner, 0);

  ({ state } = makeState("eight", "eight"));
  state.breakShot = false;
  state.groups = ["solid", "stripe"];
  for (const n of [1, 2, 3, 4, 5, 6, 7]) alive(state, n).alive = false;
  const uncalled = alive(state, 8);
  state.calledPocket = { x: 9, y: 9 };
  r = playShot(state, [uncalled], { firstHit: uncalled, eightPocket: pocket });
  assert.equal(r.winner, 1);
});

test("eight: group assignment is returned as a patch, not written into state", () => {
  let { state } = makeState("eight", "eight");
  state.breakShot = false;
  const one = alive(state, 1);
  const r = playShot(state, [one], { firstHit: one });
  assert.equal(r.foul, false);
  assert.deepEqual(r.groups, ["solid", "stripe"]);
  // playShot applies patches the way game.js does; resolve() itself must not.
  ({ state } = makeState("eight", "eight"));
  state.breakShot = false;
  assert.equal(S.resolve(state, mkShot({ pottedBalls: [one], potted: [1], firstHit: one })).groups.length, 2);
  assert.deepEqual(state.groups, [null, null]);
});

// --- nine ball ---------------------------------------------------------
test("nine: fouling the 9 re-spots it on the foot spot and patches fouls", () => {
  const { state, table } = makeState("nine", "nine");
  const nine = alive(state, 9);
  const lowest = alive(state, 1);
  const ball2 = alive(state, 2);
  const r = playShot(state, [nine], { firstHit: ball2, lowestAtStart: lowest });
  assert.equal(r.foul, true);
  assert.ok(r.respot.includes(nine));
  assert.deepEqual(r.fouls, [1, 0]);
  assert.ok(table.spots[9].x > 50);
  const before = makeState("nine", "nine").state;
  S.resolve(before, mkShot({ pottedBalls: [nine], potted: [9], firstHit: ball2, lowestAtStart: lowest }));
  assert.deepEqual(before.fouls, [0, 0], "resolve must not mutate state.fouls");
});

test("nine: three consecutive fouls lose, a legal pot resets the count", () => {
  const { state } = makeState("nine", "nine");
  const lowest = alive(state, 1);
  const ball2 = alive(state, 2);
  const foulShot = () => mkShot({ firstHit: ball2, lowestAtStart: lowest });
  for (let i = 0; i < 3; i++) {
    state.player = 0;
    const r = S.resolve(state, foulShot());
    state.fouls = r.fouls;
    if (i < 2) assert.equal(r.winner, null);
    else {
      assert.equal(r.winner, 1);
      assert.match(r.message, /连续三次/);
    }
  }
  state.player = 0;
  state.fouls = [2, 0];
  const one = alive(state, 1);
  const legal = playShot(state, [one], { firstHit: one, lowestAtStart: one });
  assert.equal(legal.foul, false);
  assert.deepEqual(state.fouls, [0, 0]);
});

// --- russian pyramid ---------------------------------------------------
test("russian: ball driven off the table is a foul, not a pot", () => {
  const { state } = makeState("russian", "russian");
  const obj = alive(state, 5);
  const first = alive(state, 2);
  const r = playShot(state, [obj], { firstHit: first, leftTable: true });
  assert.equal(r.foul, true);
  assert.equal(r.scoreAdd, 0);
  assert.equal(r.oppAdd, 1);
  assert.equal(r.removePenalty, true);
  assert.equal(r.winner, null);
});

test("russian: legal pot scores and keeps the turn", () => {
  const { state } = makeState("russian", "russian");
  const obj = alive(state, 5);
  const r = playShot(state, [obj], { firstHit: obj });
  assert.equal(r.foul, false);
  assert.equal(r.scoreAdd, 1);
  assert.equal(r.continueTurn, true);
});

// --- carom -------------------------------------------------------------
test("carom: three cushions before the second object ball scores", () => {
  const { state } = makeState("carom", "carom");
  let r = S.resolve(state, mkShot({ objectHits: [1, 2], cushionsBeforeSecond: 3 }));
  assert.equal(r.scoreAdd, 1);
  assert.equal(r.continueTurn, true);
  r = S.resolve(state, mkShot({ objectHits: [1, 2], cushionsBeforeSecond: 2 }));
  assert.equal(r.scoreAdd, 0);
  assert.equal(r.continueTurn, false);
  r = S.resolve(state, mkShot({ objectHits: [1, 2], cushionsBeforeSecond: 3, leftTable: true }));
  assert.equal(r.scoreAdd, 0);
  state.scores = [14, 0];
  r = S.resolve(state, mkShot({ objectHits: [1, 2], cushionsBeforeSecond: 3 }));
  assert.equal(r.winner, 0);
});

test("lunar: resolve() is a no-op passthrough", () => {
  assert.equal(S.resolve({ rules: "lunar" }, mkShot({})), null);
});

// --- model helpers -----------------------------------------------------
test("model: derived radii and step follow the current modes", () => {
  assert.equal(M.simStep({ calc: false }), 1 / 180);
  assert.equal(M.simStep({ calc: true }), 1 / 180 / 12);
  assert.ok(Math.abs(M.aimAngle({ aim: 1, fine: 0.5 }) - 1.5) < 1e-12);
  assert.equal(M.isAllowedTableId("60"), true);
  assert.equal(M.isAllowedTableId("snooker"), true);
  assert.equal(M.isAllowedTableId("61"), false);
  assert.equal(M.isAllowedTableId("nope"), false);
  const st = { rules: "eight", big: false, calc: false, table: { ballRadius: 5 } };
  assert.equal(M.radiusForBall(st, { n: 0 }), 5);
  st.big = true;
  assert.equal(M.radiusForBall(st, { n: 0 }), 7.5);
  assert.equal(M.radiusForBall(st, { n: 1 }), 5);
  st.calc = true;
  assert.ok(Math.abs(M.radiusForBall(st, { n: 1 }) - 0.5) < 1e-12);
  assert.equal(M.ballFill({ rules: "snooker" }, { n: 101 }), "#c81e1e");
  assert.equal(M.ballFill({ rules: "eight" }, { n: 8 }), "#1b1b1b");
  assert.equal(M.ballFill({ rules: "carom" }, { n: 2 }), "#e23b4a");
});

test("model: predictAim stops on the first object ball", () => {
  const st = makeState("lunar", "snooker").state;
  st.balls = [ball(0, 20, 120, 5), ball(1, 60, 120, 5)];
  st.table.ballRadius = 5;
  st.aim = 0;
  const pred = M.predictAim(st);
  assert.ok(pred && pred.hit && pred.hit.n === 1);
  assert.ok(pred.x < 56 && pred.x > 45, "aim line should stop at the object ball, got " + pred.x);
});

// --- flow: timing, shot lifecycle, respots -----------------------------
test("flow: tick speed is independent of frame rate", () => {
  const run = (hz) => {
    const st = movingState();
    const frames = Math.round(hz * 1);
    for (let i = 0; i < frames; i++) F.tick(st, 1 / hz, hooks);
    return st;
  };
  const a = run(60);
  const b = run(144);
  const c = run(165);
  assert.equal(a.phase, "moving");
  assert.ok(a.balls[0].x > 150, "ball should travel, got " + a.balls[0].x);
  assert.ok(Math.abs(a.balls[0].x - b.balls[0].x) < 2.5, "60Hz vs 144Hz x: " + a.balls[0].x + " vs " + b.balls[0].x);
  assert.ok(Math.abs(a.balls[0].x - c.balls[0].x) < 2.5, "60Hz vs 165Hz x: " + a.balls[0].x + " vs " + c.balls[0].x);
});

test("flow: shoot strikes the cue ball and finishShot resolves a lunar pot", () => {
  const { state } = makeState("lunar", "snooker");
  state.balls = [ball(0, 40, 120, 5), ball(1, 100, 120, 5), ball(2, 160, 120, 5)];
  state.balls.forEach((b) => {
    b.r = 5;
    b.m = P.massOf(5);
  });
  state.phase = "aim";
  state.aim = 0;
  state.aimLocked = false;
  const banners = [];
  const h = { showBanner: (t) => banners.push(t), updateHud() {} };
  F.shoot(state, h);
  assert.equal(state.phase, "moving");
  assert.ok(state.shot, "shot record created");
  assert.ok(state.balls[0].vx > 200, "cue ball struck, vx=" + state.balls[0].vx);

  state.scores[0] = 1; // stepPhysics books lunar points when the ball drops
  state.balls[1].alive = false;
  state.shot = mkShot({ hitObject: true, potted: [1], pottedBalls: [state.balls[1]], firstHit: state.balls[1], objectHits: [1] });
  F.finishShot(state, h);
  assert.equal(state.phase, "aim");
  assert.equal(state.player, 0, "potting keeps the turn");
  assert.equal(state.scores[0], 1);
  assert.match(banners[banners.length - 1], /打进 1/);
});

test("flow: respotBall lands exactly on the foot spot", () => {
  const { state, table } = makeState("nine", "nine");
  for (const b of state.balls) if (b.n !== 9) b.alive = false;
  const nine = alive(state, 9);
  nine.alive = false;
  F.respotBall(state, nine);
  assert.equal(nine.alive, true);
  assert.ok(Math.abs(nine.x - table.spots[9].x) < 1e-9, "x=" + nine.x + " vs spot " + table.spots[9].x);
  assert.ok(Math.abs(nine.y - table.spots[9].y) < 1e-9);
  assert.ok(Math.abs(nine.x - table.cue.x) > 40);
});

test("flow: respotBall steps aside when the foot spot is occupied", () => {
  const { state, table } = makeState("nine", "nine");
  const nine = alive(state, 9);
  nine.alive = false;
  // Keep the 1-ball (rack apex, i.e. the foot spot) on the table.
  for (const b of state.balls) if (b.n !== 1 && b.n !== 9) b.alive = false;
  F.respotBall(state, nine);
  assert.ok(nine.alive);
  assert.ok(Math.hypot(nine.x - table.spots[9].x, nine.y - table.spots[9].y) > 0, "must move off the occupied spot");
  assert.ok(Math.hypot(nine.x - table.cue.x, nine.y - table.cue.y) > 40, "must stay at the foot end");
});

test("flow: renderAlpha interpolation keeps per-frame speed smooth under jittery dt", () => {
  const st = movingState();
  const dts = [0.02, 0.013333, 0.02, 0.013333, 0.02, 0.013333];
  const raw = [];
  const smooth = [];
  let prevR = null;
  let prevC = null;
  for (let i = 0; i < 36; i++) {
    const dt = dts[i % dts.length];
    F.tick(st, dt, hooks);
    const b = st.balls[0];
    const rp = b.px + (b.x - b.px) * st.renderAlpha;
    if (prevR !== null) {
      raw.push((b.x - prevC) / dt);
      smooth.push((rp - prevR) / dt);
    }
    prevR = rp;
    prevC = b.x;
  }
  const maxJump = (arr) => {
    let m = 0;
    for (let i = 1; i < arr.length; i++) m = Math.max(m, Math.abs(arr[i] - arr[i - 1]) / arr[i - 1]);
    return m;
  };
  assert.ok(maxJump(raw) > 0.15, "raw step quantisation should show large jumps, got " + maxJump(raw).toFixed(3));
  assert.ok(maxJump(smooth) < 0.03, "interpolated speed should be smooth, got " + maxJump(smooth).toFixed(3));
  assert.ok(smooth[smooth.length - 1] < smooth[0], "ball decelerates monotonically");
});

// --- summary -----------------------------------------------------------
console.log("\n" + passed + " passed, " + failed + " failed");
if (failed) process.exitCode = 1;
