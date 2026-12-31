(function (root) {
  const G = 980;
  const SLIDE_MU = 0.2;
  const ROLL_MU = 0.052;
  const SPIN_MU = 0.044;
  const BALL_E = 0.94;
  const BALL_MU = 0.06;
  const CUSHION_E = 0.84;
  const CUSHION_MU = 0.1;
  const CUSHION_HEIGHT = 0.4;
  const TABLE_E = 0.42;
  const BASE_R = 5;
  // The rolling pull was tuned per 1/180 s step; expressing it as a rate keeps
  // it identical at the normal step and step-invariant in 计算模式 (dt/12).
  const ROLL_REF_HZ = 180;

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

  function slideWeight(slipSpeed) {
    // Two-way softmax between rolling and sliding. Small slip stays mostly rolling.
    const rolling = Math.exp(-(slipSpeed - 2) / 0.4);
    return 1 / (1 + rolling);
  }

  function applyCloth(ball, dt) {
    if (ball.z > 0) return;
    const slip = slipOf(ball);
    const slipSpeed = Math.hypot(slip.x, slip.y);
    const invI = 1 / inertiaOf(ball);
    const slideW = slipSpeed > 1e-6 ? slideWeight(slipSpeed) : 0;
    const rollW = 1 - slideW;
    if (slideW > 0 && slipSpeed > 1e-6) {
      const ax = (-SLIDE_MU * G * slip.x) / slipSpeed;
      const ay = (-SLIDE_MU * G * slip.y) / slipSpeed;
      ball.vx += ax * slideW * dt;
      ball.vy += ay * slideW * dt;
      // Friction at the cloth contact changes horizontal spin toward rolling.
      ball.wx += ball.r * ball.m * ay * invI * slideW * dt;
      ball.wy -= ball.r * ball.m * ax * invI * slideW * dt;
    }
    if (rollW > 0) {
      const speed = speedOf(ball);
      if (speed > 0) {
        const decel = Math.min(speed, ROLL_MU * G * rollW * dt);
        ball.vx -= (ball.vx / speed) * decel;
        ball.vy -= (ball.vy / speed) * decel;
      }
      const rollWx = -ball.vy / ball.r;
      const rollWy = ball.vx / ball.r;
      const k = 1 - Math.pow(1 - rollW, dt * ROLL_REF_HZ);
      ball.wx += (rollWx - ball.wx) * k;
      ball.wy += (rollWy - ball.wy) * k;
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

  function cross(ax, ay, az, bx, by, bz) {
    return { x: ay * bz - az * by, y: az * bx - ax * bz, z: ax * by - ay * bx };
  }

  function contactVelocity(ball, rx, ry, rz) {
    const spin = cross(ball.wx, ball.wy, ball.wz, rx, ry, rz);
    return {
      x: ball.vx + spin.x,
      y: ball.vy + spin.y,
      z: (ball.vz || 0) + spin.z,
    };
  }

  function applyImpulse(ball, jx, jy, jz, rx, ry, rz) {
    ball.vx += jx / ball.m;
    ball.vy += jy / ball.m;
    ball.vz = (ball.vz || 0) + jz / ball.m;
    const torque = cross(rx, ry, rz, jx, jy, jz);
    const invI = 1 / inertiaOf(ball);
    ball.wx += torque.x * invI;
    ball.wy += torque.y * invI;
    ball.wz += torque.z * invI;
  }

  function tangentSlip(rel, nx, ny, nz) {
    const normal = rel.x * nx + rel.y * ny + rel.z * nz;
    return {
      x: rel.x - nx * normal,
      y: rel.y - ny * normal,
      z: rel.z - nz * normal,
    };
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

    // Contact slip uses the velocity of each ball at the touching point, including spin.
    const rax = nx * a.r;
    const ray = ny * a.r;
    const rbx = -nx * b.r;
    const rby = -ny * b.r;
    const aContact = contactVelocity(a, rax, ray, 0);
    const bContact = contactVelocity(b, rbx, rby, 0);
    const slip = tangentSlip(
      {
        x: aContact.x - bContact.x,
        y: aContact.y - bContact.y,
        z: aContact.z - bContact.z,
      },
      nx,
      ny,
      0
    );
    const slipSpeed = Math.hypot(slip.x, slip.y, slip.z);
    if (slipSpeed > 1e-6) {
      const ux = slip.x / slipSpeed;
      const uy = slip.y / slipSpeed;
      const uz = slip.z / slipSpeed;
      // Unit friction impulse on A, opposite the slip. Spin change is included,
      // so the impulse that stops sliding is smaller than a linear-only estimate.
      const aDelta = contactDelta(a, -ux, -uy, -uz, rax, ray, 0);
      const bDelta = contactDelta(b, ux, uy, uz, rbx, rby, 0);
      const resist = (aDelta.x - bDelta.x) * -ux + (aDelta.y - bDelta.y) * -uy + (aDelta.z - bDelta.z) * -uz;
      let jt = resist > 1e-8 ? slipSpeed / resist : 0;
      const maxT = BALL_MU * jn;
      if (jt > maxT) jt = maxT;
      applyImpulse(a, -ux * jt, -uy * jt, -uz * jt, rax, ray, 0);
      applyImpulse(b, ux * jt, uy * jt, uz * jt, rbx, rby, 0);
    }
    return true;
  }

  function contactDelta(ball, jx, jy, jz, rx, ry, rz) {
    const invM = 1 / ball.m;
    const torque = cross(rx, ry, rz, jx, jy, jz);
    const invI = 1 / inertiaOf(ball);
    const dw = { x: torque.x * invI, y: torque.y * invI, z: torque.z * invI };
    const spin = cross(dw.x, dw.y, dw.z, rx, ry, rz);
    return {
      x: jx * invM + spin.x,
      y: jy * invM + spin.y,
      z: jz * invM + spin.z,
    };
  }

  function collideCushion(ball, nx, ny) {
    const vn = ball.vx * nx + ball.vy * ny;
    if (vn >= 0) return false;
    const jn = -(1 + CUSHION_E) * vn * ball.m;
    ball.vx += (jn * nx) / ball.m;
    ball.vy += (jn * ny) / ball.m;

    // Cushion nose hits above the centre. The impulse points away from the rail,
    // so the torque reverses the running spin instead of adding to it.
    const h = CUSHION_HEIGHT * ball.r;
    const horiz = Math.sqrt(Math.max(0, ball.r * ball.r - h * h));
    const rx = -nx * horiz;
    const ry = -ny * horiz;
    const I = inertiaOf(ball);
    ball.wx -= (jn * ny * h) / I;
    ball.wy += (jn * nx * h) / I;

    const contact = contactVelocity(ball, rx, ry, h);
    const slip = tangentSlip(contact, nx, ny, 0);
    const slipSpeed = Math.hypot(slip.x, slip.y, slip.z);
    if (slipSpeed > 1e-6) {
      const ux = slip.x / slipSpeed;
      const uy = slip.y / slipSpeed;
      const uz = slip.z / slipSpeed;
      const delta = contactDelta(ball, -ux, -uy, -uz, rx, ry, h);
      const resist = delta.x * -ux + delta.y * -uy + delta.z * -uz;
      let jt = resist > 1e-8 ? slipSpeed / resist : 0;
      const maxT = CUSHION_MU * jn;
      if (jt > maxT) jt = maxT;
      applyImpulse(ball, -ux * jt, -uy * jt, -uz * jt, rx, ry, h);
    }
    return true;
  }

  root.LunarPhysics = {
    massOf,
    integrate,
    strike,
    collidePair,
    collideCushion,
  };
})(typeof window !== "undefined" ? window : globalThis);
