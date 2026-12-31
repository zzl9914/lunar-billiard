(function (root) {
  const G = 980;
  const SLIDE_MU = 0.2;
  const ROLL_MU = 0.052;
  const SPIN_MU = 0.044;
  const BALL_E = 0.94;
  const BALL_MU = 0.06;
  const CUSHION_E = 0.78;
  const CUSHION_MU = 0.2;
  const CUSHION_HEIGHT = 0.4;
  const TABLE_E = 0.42;
  const BASE_R = 5;

  function massOf(radius) {
    const scale = radius / BASE_R;
    return scale * scale * scale;
  }

  function inertiaOf(ball) {
    return 0.4 * ball.m * ball.r * ball.r;
  }

  function speedOf(ball) {
    return Math.hypot(ball.vx, ball.vy);
  }

  function slipOf(ball) {
    return {
      x: ball.vx - ball.r * ball.wy,
      y: ball.vy + ball.r * ball.wx,
    };
  }

  function stopIfSlow(ball) {
    const slip = slipOf(ball);
    if (
      ball.z === 0 &&
      speedOf(ball) < 2.4 &&
      Math.hypot(slip.x, slip.y) < 2.4 &&
      Math.abs(ball.wz) < 1.2
    ) {
      ball.vx = 0;
      ball.vy = 0;
      ball.wx = 0;
      ball.wy = 0;
      ball.wz = 0;
    }
  }

  function applyCloth(ball, dt) {
    if (ball.z > 0) return;
    const slip = slipOf(ball);
    const slipSpeed = Math.hypot(slip.x, slip.y);
    const invI = 1 / inertiaOf(ball);
    if (slipSpeed > 1.5) {
      const ax = (-SLIDE_MU * G * slip.x) / slipSpeed;
      const ay = (-SLIDE_MU * G * slip.y) / slipSpeed;
      ball.vx += ax * dt;
      ball.vy += ay * dt;
      // Friction at the cloth contact changes horizontal spin toward rolling.
      ball.wx += ball.r * ball.m * ay * invI * dt;
      ball.wy -= ball.r * ball.m * ax * invI * dt;
    } else {
      const speed = speedOf(ball);
      if (speed > 0) {
        const decel = Math.min(speed, ROLL_MU * G * dt);
        ball.vx -= (ball.vx / speed) * decel;
        ball.vy -= (ball.vy / speed) * decel;
      }
      ball.wx = -ball.vy / ball.r;
      ball.wy = ball.vx / ball.r;
    }
    if (ball.wz !== 0) {
      const decay = SPIN_MU * G * dt / ball.r;
      if (Math.abs(ball.wz) <= decay) ball.wz = 0;
      else ball.wz -= Math.sign(ball.wz) * decay;
    }
  }

  function integrate(ball, dt) {
    if (ball.z > 0 || ball.vz !== 0) {
      ball.vz -= G * dt;
      ball.z += ball.vz * dt;
      if (ball.z <= 0) {
        ball.z = 0;
        if (ball.vz < -28) ball.vz = -ball.vz * TABLE_E;
        else ball.vz = 0;
      }
    }
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;
    applyCloth(ball, dt);
    stopIfSlow(ball);
  }

  function strike(ball, ang, power, elevDeg, tipX, tipY) {
    const speed = 78 + power * 2.55;
    const elev = (elevDeg * Math.PI) / 180;
    const dirX = Math.cos(ang);
    const dirY = Math.sin(ang);
    const sideX = -dirY;
    const sideY = dirX;
    const cueX = dirX * Math.cos(elev);
    const cueY = dirY * Math.cos(elev);
    const cueZ = Math.sin(elev);
    // Small squirt: the cue ball leaves slightly opposite the side hit.
    const squirt = tipX * 0.035;
    const shotX = dirX * Math.cos(squirt) + sideX * Math.sin(squirt);
    const shotY = dirY * Math.cos(squirt) + sideY * Math.sin(squirt);
    ball.m = massOf(ball.r);
    ball.vx = shotX * speed * Math.cos(elev);
    ball.vy = shotY * speed * Math.cos(elev);
    ball.vz = speed * Math.sin(elev) * 0.92;
    ball.z = ball.vz > 0 ? 0.05 : 0;

    const maxOff = 0.92;
    const ox = Math.max(-maxOff, Math.min(maxOff, tipX));
    const oy = Math.max(-maxOff, Math.min(maxOff, tipY));
    // Contact point on the ball, then torque = contact × impulse.
    const upX = -dirX * Math.sin(elev);
    const upY = -dirY * Math.sin(elev);
    const upZ = Math.cos(elev);
    const cx = (-cueX + sideX * ox + upX * oy) * ball.r;
    const cy = (-cueY + sideY * ox + upY * oy) * ball.r;
    const cz = (-cueZ + upZ * oy) * ball.r;
    const jx = ball.m * ball.vx;
    const jy = ball.m * ball.vy;
    const jz = ball.m * ball.vz;
    const I = inertiaOf(ball);
    ball.wx = (cy * jz - cz * jy) / I;
    ball.wy = (cz * jx - cx * jz) / I;
    ball.wz = (cx * jy - cy * jx) / I;
  }

  function collidePair(a, b) {
    if (a.z > 3.4 || b.z > 3.4) return false;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const dist = Math.hypot(dx, dy);
    const min = a.r + b.r;
    if (dist <= 0 || dist >= min) return false;
    const nx = dx / dist;
    const ny = dy / dist;
    const overlap = min - dist;
    const invA = 1 / a.m;
    const invB = 1 / b.m;
    const invSum = invA + invB;
    a.x -= nx * overlap * (invA / invSum);
    a.y -= ny * overlap * (invA / invSum);
    b.x += nx * overlap * (invB / invSum);
    b.y += ny * overlap * (invB / invSum);

    const rvx = b.vx - a.vx;
    const rvy = b.vy - a.vy;
    const velN = rvx * nx + rvy * ny;
    if (velN > 0) return true;

    const jn = (-(1 + BALL_E) * velN) / invSum;
    a.vx -= jn * nx * invA;
    a.vy -= jn * ny * invA;
    b.vx += jn * nx * invB;
    b.vy += jn * ny * invB;

    const tx = -ny;
    const ty = nx;
    // Surface velocity at the contact includes both balls' spin.
    const aSurf = (a.vx - a.r * a.wy) * tx + (a.vy + a.r * a.wx) * ty + a.wz * a.r;
    const bSurf = (b.vx - b.r * b.wy) * tx + (b.vy + b.r * b.wx) * ty + b.wz * b.r;
    const relT = bSurf - aSurf;
    let jt = -relT / invSum;
    const maxT = BALL_MU * jn;
    if (jt > maxT) jt = maxT;
    if (jt < -maxT) jt = -maxT;
    a.vx -= jt * tx * invA;
    a.vy -= jt * ty * invA;
    b.vx += jt * tx * invB;
    b.vy += jt * ty * invB;
    const ia = inertiaOf(a);
    const ib = inertiaOf(b);
    a.wz -= (jt * a.r) / ia;
    b.wz += (jt * b.r) / ib;
    a.wx += (jt * ty * a.r) / ia;
    a.wy -= (jt * tx * a.r) / ia;
    b.wx -= (jt * ty * b.r) / ib;
    b.wy += (jt * tx * b.r) / ib;
    return true;
  }

  function collideCushion(ball, nx, ny) {
    const vn = ball.vx * nx + ball.vy * ny;
    if (vn >= 0) return false;
    const jn = -(1 + CUSHION_E) * vn * ball.m;
    ball.vx += (jn * nx) / ball.m;
    ball.vy += (jn * ny) / ball.m;

    const tx = -ny;
    const ty = nx;
    const slip = slipOf(ball);
    const vt = ball.vx * tx + ball.vy * ty + ball.wz * ball.r;
    let jt = -vt * ball.m;
    const maxT = CUSHION_MU * jn;
    if (jt > maxT) jt = maxT;
    if (jt < -maxT) jt = -maxT;
    ball.vx += (jt * tx) / ball.m;
    ball.vy += (jt * ty) / ball.m;
    const I = inertiaOf(ball);
    ball.wz -= (jt * ball.r) / I;

    // Cushion nose hits above the centre. The impulse points away from the rail,
    // so the torque reverses the running spin instead of adding to it.
    const h = CUSHION_HEIGHT * ball.r;
    ball.wx -= (jn * ny * h) / I;
    ball.wy += (jn * nx * h) / I;
    ball.vx *= 0.995;
    ball.vy *= 0.995;
    return true;
  }

  root.LunarPhysics = {
    G,
    massOf,
    inertiaOf,
    slipOf,
    speedOf,
    integrate,
    strike,
    collidePair,
    collideCushion,
  };
})(typeof window !== "undefined" ? window : globalThis);
