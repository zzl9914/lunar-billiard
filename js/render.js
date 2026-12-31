// 渲染层：球台画布、球、瞄准线、计算模式放大框与杆头击点，只读 state。
(function (root) {
  const M = root.LunarModel;

  function ballRgb(state, ball) {
    const hex = M.ballFill(state, ball).replace("#", "");
    const value = parseInt(hex, 16);
    return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
  }

  // While balls are rolling, draw between the last two fixed steps so the
  // on-screen displacement follows real dt regardless of the integer step count
  // taken by each animation frame ("now minus one step").
  function renderPos(state, ball) {
    if (state.phase === "moving" && typeof ball.px === "number") {
      const a = typeof state.renderAlpha === "number" ? state.renderAlpha : 1;
      return {
        x: ball.px + (ball.x - ball.px) * a,
        y: ball.py + (ball.y - ball.py) * a,
        z: ball.pz + (ball.z - ball.pz) * a,
      };
    }
    return { x: ball.x, y: ball.y, z: ball.z };
  }

  function drawBall(state, ball, targetCtx, scale, ox, oy) {
    const pos = renderPos(state, ball);
    const x = (pos.x - ox) * scale;
    const y = (pos.y - oy) * scale;
    const lift = pos.z * 0.8 * (scale / M.SCALE);
    const r = ball.r * scale * (1 + pos.z * 0.03);
    const cy = y + lift;
    if (state.calc) {
      const glowR = scale === M.SCALE ? Math.max(12, r + 10) : r + 6;
      const rgb = ballRgb(state, ball);
      const glow = targetCtx.createRadialGradient(x, cy, Math.max(0.4, r * 0.2), x, cy, glowR);
      glow.addColorStop(0, "rgba(" + rgb[0] + "," + rgb[1] + "," + rgb[2] + ",0.95)");
      glow.addColorStop(0.28, "rgba(" + rgb[0] + "," + rgb[1] + "," + rgb[2] + ",0.55)");
      glow.addColorStop(1, "rgba(" + rgb[0] + "," + rgb[1] + "," + rgb[2] + ",0)");
      targetCtx.fillStyle = glow;
      targetCtx.beginPath();
      targetCtx.arc(x, cy, glowR, 0, Math.PI * 2);
      targetCtx.fill();
      targetCtx.strokeStyle = "rgba(255,255,255,0.9)";
      targetCtx.lineWidth = scale === M.SCALE ? 1.2 : 1.6;
      targetCtx.beginPath();
      targetCtx.arc(x, cy, Math.max(r + 1.4, scale === M.SCALE ? 3.2 : r + 1.4), 0, Math.PI * 2);
      targetCtx.stroke();
    }
    targetCtx.beginPath();
    targetCtx.arc(x, cy, Math.max(r, scale === M.SCALE && state.calc ? 1.6 : r), 0, Math.PI * 2);
    targetCtx.fillStyle = M.ballFill(state, ball);
    targetCtx.fill();
    targetCtx.lineWidth = Math.min(1.5, Math.max(0.6, r * 0.28));
    targetCtx.strokeStyle = "rgba(0,0,0,0.35)";
    targetCtx.stroke();
    if (ball.n >= 9 && ball.n <= 15 && state.rules === "eight") {
      targetCtx.fillStyle = M.ballFill(state, ball);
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
    } else if (M.isCueBall(state, ball) && r >= 3) {
      targetCtx.fillStyle = "rgba(255,255,255,0.7)";
      targetCtx.beginPath();
      targetCtx.arc(x - r * 0.28, cy - r * 0.28, r * 0.22, 0, Math.PI * 2);
      targetCtx.fill();
    }
  }

  function drawScene(state, targetCtx, scale, ox, oy) {
    if (state.moonBg) {
      targetCtx.imageSmoothingEnabled = true;
      targetCtx.drawImage(state.moonBg, -ox * scale, -oy * scale, M.NES_W * scale, M.NES_H * scale);
    }
    targetCtx.imageSmoothingEnabled = true;
    targetCtx.drawImage(state.tableImage, -ox * scale, -oy * scale, M.NES_W * scale, M.NES_H * scale);

    const cue = M.cueBall(state);
    if (state.phase === "aim" && cue.alive && !state.ballInHand) {
      const pred = M.predictAim(state);
      const ang = M.aimAngle(state);
      targetCtx.strokeStyle = state.aimLocked ? "rgba(255,255,255,0.95)" : "rgba(255,255,255,0.8)";
      if (state.aimLocked) targetCtx.setLineDash([]);
      else targetCtx.setLineDash([6 * (scale / M.SCALE), 5 * (scale / M.SCALE)]);
      targetCtx.lineWidth = Math.max(1, scale / M.SCALE);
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
      targetCtx.lineWidth = 4 * (scale / M.SCALE);
      targetCtx.beginPath();
      targetCtx.moveTo(cx, cy);
      targetCtx.lineTo(cx - Math.cos(ang) * back * scale, cy - Math.sin(ang) * back * scale);
      targetCtx.stroke();
      targetCtx.lineWidth = 1;
    }

    for (const ball of state.balls) {
      if (ball.alive) drawBall(state, ball, targetCtx, scale, ox, oy);
    }

    if (state.ballInHand && state.phase === "aim") {
      targetCtx.strokeStyle = "#5ee0ff";
      targetCtx.setLineDash([4 * (scale / M.SCALE), 4 * (scale / M.SCALE)]);
      targetCtx.beginPath();
      targetCtx.arc((cue.x - ox) * scale, (cue.y - oy) * scale, (cue.r + 3) * scale, 0, Math.PI * 2);
      targetCtx.stroke();
      targetCtx.setLineDash([]);
    }
  }

  function loupeOrigin(state, canvas) {
    const px = state.pointerX * M.SCALE;
    const py = state.pointerY * M.SCALE;
    const corners = [
      { x: M.MAG_PAD, y: M.MAG_PAD },
      { x: canvas.width - M.MAG_SIZE - M.MAG_PAD, y: M.MAG_PAD },
      { x: M.MAG_PAD, y: canvas.height - M.MAG_SIZE - M.MAG_PAD },
      { x: canvas.width - M.MAG_SIZE - M.MAG_PAD, y: canvas.height - M.MAG_SIZE - M.MAG_PAD },
    ];
    let best = corners[0];
    let bestD = -1;
    for (const corner of corners) {
      const d = Math.hypot(corner.x + M.MAG_SIZE / 2 - px, corner.y + M.MAG_SIZE / 2 - py);
      if (d > bestD) {
        bestD = d;
        best = corner;
      }
    }
    return best;
  }

  function drawMagnifier(state, ctx, canvas) {
    const half = M.MAG_SIZE / (2 * M.MAG_SCALE);
    const ox = state.pointerX - half;
    const oy = state.pointerY - half;
    const box = loupeOrigin(state, canvas);

    ctx.save();
    ctx.strokeStyle = "rgba(94,224,255,0.95)";
    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 4]);
    ctx.strokeRect(
      (state.pointerX - half) * M.SCALE,
      (state.pointerY - half) * M.SCALE,
      half * 2 * M.SCALE,
      half * 2 * M.SCALE
    );
    ctx.setLineDash([]);
    ctx.restore();

    ctx.save();
    ctx.beginPath();
    ctx.rect(box.x, box.y, M.MAG_SIZE, M.MAG_SIZE);
    ctx.clip();
    ctx.translate(box.x, box.y);
    ctx.fillStyle = "#070612";
    ctx.fillRect(0, 0, M.MAG_SIZE, M.MAG_SIZE);
    drawScene(state, ctx, M.MAG_SCALE, ox, oy);
    ctx.strokeStyle = "rgba(255,255,255,0.85)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(M.MAG_SIZE / 2 - 10, M.MAG_SIZE / 2);
    ctx.lineTo(M.MAG_SIZE / 2 + 10, M.MAG_SIZE / 2);
    ctx.moveTo(M.MAG_SIZE / 2, M.MAG_SIZE / 2 - 10);
    ctx.lineTo(M.MAG_SIZE / 2, M.MAG_SIZE / 2 + 10);
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.strokeStyle = "#5ee0ff";
    ctx.lineWidth = 3;
    ctx.strokeRect(box.x, box.y, M.MAG_SIZE, M.MAG_SIZE);
    ctx.fillStyle = "rgba(8,8,20,0.82)";
    ctx.fillRect(box.x, box.y, 52, 20);
    ctx.fillStyle = "#f4f1ff";
    ctx.font = "12px sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText("放大", box.x + 8, box.y + 11);
    ctx.restore();
  }

  function draw(state, ctx, canvas) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (!state.tableImage) {
      if (state.moonBg) ctx.drawImage(state.moonBg, 0, 0, canvas.width, canvas.height);
      else {
        ctx.fillStyle = "#0b0916";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
      return;
    }
    drawScene(state, ctx, M.SCALE, 0, 0);
    if (state.calc) drawMagnifier(state, ctx, canvas);
  }

  function drawTip(state, tipCtx, tipCanvas) {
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

  root.LunarRender = { draw, drawTip };
})(typeof window !== "undefined" ? window : globalThis);
