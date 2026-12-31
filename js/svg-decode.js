(function (root) {
  const NES_W = 256;
  const NES_H = 240;

  function parsePockets(svgText) {
    const pockets = [];
    const group = svgText.match(/<g[^>]*stroke="#0000FF"[^>]*>([\s\S]*?)<\/g>/i);
    if (!group) return pockets;
    const re = /<circle\s+cx="([\d.]+)"\s+cy="([\d.]+)"\s+r="([\d.]+)"/g;
    let match;
    while ((match = re.exec(group[1]))) {
      pockets.push({ x: Number(match[1]), y: Number(match[2]), r: Number(match[3]) });
    }
    return pockets;
  }

  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("无法读取 " + src));
      img.src = src;
    });
  }

  function isRed(r, g, b) {
    return r > 150 && r > g + 50 && r > b + 50;
  }

  function isBlue(r, g, b) {
    return b > 150 && b > r + 50 && b > g + 50;
  }

  function isMark(r, g, b) {
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    return max < 210 && max - min < 18 && max > 40;
  }

  function isCross(r, g, b) {
    return r > 228 && g > 220 && b > 210 && Math.abs(r - g) < 12 && r - b < 24 && !(r > 250 && g > 250 && b > 250);
  }

  function dilate(src, w, h, radius) {
    if (radius <= 0) return src;
    const out = new Uint8Array(src.length);
    const r2 = radius * radius;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (!src[y * w + x]) continue;
        const y0 = Math.max(0, y - radius);
        const y1 = Math.min(h - 1, y + radius);
        const x0 = Math.max(0, x - radius);
        const x1 = Math.min(w - 1, x + radius);
        for (let yy = y0; yy <= y1; yy++) {
          for (let xx = x0; xx <= x1; xx++) {
            const dx = xx - x;
            const dy = yy - y;
            if (dx * dx + dy * dy <= r2) out[yy * w + xx] = 1;
          }
        }
      }
    }
    return out;
  }

  function flood(blocked, w, h, seeds) {
    const seen = new Uint8Array(w * h);
    const stack = [];
    for (const seed of seeds) {
      const x = Math.max(0, Math.min(w - 1, seed.x));
      const y = Math.max(0, Math.min(h - 1, seed.y));
      const i = y * w + x;
      if (blocked[i] || seen[i]) continue;
      seen[i] = 1;
      stack.push(i);
    }
    while (stack.length) {
      const i = stack.pop();
      const x = i % w;
      const y = (i - x) / w;
      const next = [i - 1, i + 1, i - w, i + w];
      const ok = [x > 0, x < w - 1, y > 0, y < h - 1];
      for (let k = 0; k < 4; k++) {
        if (!ok[k]) continue;
        const j = next[k];
        if (seen[j] || blocked[j]) continue;
        seen[j] = 1;
        stack.push(j);
      }
    }
    return seen;
  }

  function distanceFromFelt(mask, w, h) {
    const dist = new Float32Array(w * h);
    dist.fill(1e9);
    const queue = [];
    for (let i = 0; i < mask.length; i++) {
      if (mask[i] !== 0) continue;
      dist[i] = 0;
      queue.push(i);
    }
    for (let q = 0; q < queue.length; q++) {
      const i = queue[q];
      const x = i % w;
      const y = (i - x) / w;
      const base = dist[i];
      for (let oy = -1; oy <= 1; oy++) {
        for (let ox = -1; ox <= 1; ox++) {
          if (!ox && !oy) continue;
          const nx = x + ox;
          const ny = y + oy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const j = ny * w + nx;
          const nd = base + (ox && oy ? 1.414 : 1);
          if (nd + 0.001 < dist[j]) {
            dist[j] = nd;
            queue.push(j);
          }
        }
      }
    }
    return dist;
  }

  function measureRailWidth(red, felt, dist, scale) {
    const samples = [];
    for (let i = 0; i < red.length; i++) {
      if (!red[i] || felt[i]) continue;
      const d = dist[i] / scale;
      if (d >= 3 && d <= 16) samples.push(d);
    }
    if (samples.length < 12) return 8;
    samples.sort((a, b) => a - b);
    return samples[Math.floor(samples.length * 0.5)];
  }

  function stampDisk(mask, w, h, cx, cy, radius, value, only) {
    const r2 = radius * radius;
    const x0 = Math.max(0, Math.floor(cx - radius - 1));
    const y0 = Math.max(0, Math.floor(cy - radius - 1));
    const x1 = Math.min(w - 1, Math.ceil(cx + radius + 1));
    const y1 = Math.min(h - 1, Math.ceil(cy + radius + 1));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const dx = x + 0.5 - cx;
        const dy = y + 0.5 - cy;
        if (dx * dx + dy * dy > r2) continue;
        const i = y * w + x;
        if (only && only.indexOf(mask[i]) < 0) continue;
        mask[i] = value;
      }
    }
  }

  async function decode(url, options) {
    const scale = options.scale || 1;
    const pocketScale = options.pocketScale || 1;
    const railPad = options.railPad || 0;
    const w = NES_W * scale;
    const h = NES_H * scale;
    const svgText = await (await fetch(url)).text();
    const pockets = parsePockets(svgText).map((p) => ({
      x: p.x,
      y: p.y,
      r: p.r * pocketScale,
    }));
    const img = await loadImage(url);
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    const pixels = ctx.getImageData(0, 0, w, h).data;

    const red = new Uint8Array(w * h);
    const marks = [];
    for (let i = 0, p = 0; i < red.length; i++, p += 4) {
      const r = pixels[p];
      const g = pixels[p + 1];
      const b = pixels[p + 2];
      if (isRed(r, g, b) || isBlue(r, g, b)) red[i] = 1;
      else if (isMark(r, g, b) || isCross(r, g, b)) marks.push(i);
    }

    const wallPad = Math.max(1, Math.round(scale * 0.45));
    const wall = dilate(red, w, h, wallPad);
    for (const pocket of pockets) {
      stampDisk(wall, w, h, pocket.x * scale, pocket.y * scale, (pocket.r + 0.8) * scale, 1);
    }

    const seeds = [];
    for (const seed of options.seeds || []) {
      const sx = Math.round(seed.x * scale);
      const sy = Math.round(seed.y * scale);
      let placed = false;
      for (let rad = 0; rad <= scale * 3 && !placed; rad++) {
        for (let oy = -rad; oy <= rad && !placed; oy++) {
          for (let ox = -rad; ox <= rad && !placed; ox++) {
            const x = sx + ox;
            const y = sy + oy;
            if (x < 0 || y < 0 || x >= w || y >= h) continue;
            if (wall[y * w + x]) continue;
            seeds.push({ x, y });
            placed = true;
          }
        }
      }
    }
    const felt = flood(wall, w, h, seeds);

    const border = [];
    for (let x = 0; x < w; x++) {
      border.push({ x, y: 0 }, { x, y: h - 1 });
    }
    for (let y = 0; y < h; y++) {
      border.push({ x: 0, y }, { x: w - 1, y });
    }
    const outsideBlock = new Uint8Array(w * h);
    for (let i = 0; i < outsideBlock.length; i++) outsideBlock[i] = wall[i] || felt[i] ? 1 : 0;
    const outside = flood(outsideBlock, w, h, border);

    const mask = new Uint8Array(w * h);
    for (let i = 0; i < mask.length; i++) {
      if (felt[i]) mask[i] = 0;
      else if (outside[i]) mask[i] = 3;
      else mask[i] = 1;
    }

    const feltDist = distanceFromFelt(mask, w, h);
    const measured = measureRailWidth(red, felt, feltDist, scale);
    const pad = (railPad > 0 ? railPad : measured) * scale;
    for (let i = 0; i < mask.length; i++) {
      if (mask[i] === 3 && feltDist[i] <= pad) mask[i] = 1;
    }

    if (pocketScale > 1) {
      for (const pocket of pockets) {
        stampDisk(mask, w, h, pocket.x * scale, pocket.y * scale, pocket.r * scale + scale * 1.1, 0, [1]);
      }
    }

    // The blue pocket stroke and its dilation sit on the hole rim. Leaving that
    // ring as rail makes the ball bounce off the pocket wall instead of dropping in.
    const rim = 1.35 + wallPad / scale;
    for (const pocket of pockets) {
      stampDisk(mask, w, h, pocket.x * scale, pocket.y * scale, pocket.r * scale, 2);
      stampDisk(mask, w, h, pocket.x * scale, pocket.y * scale, (pocket.r + rim) * scale, 2, [1, 3]);
    }

    const view = document.createElement("canvas");
    view.width = w;
    view.height = h;
    const vctx = view.getContext("2d");
    const image = vctx.createImageData(w, h);
    for (let i = 0, p = 0; i < mask.length; i++, p += 4) {
      const v = mask[i];
      if (v === 0) {
        image.data[p] = 56;
        image.data[p + 1] = 105;
        image.data[p + 2] = 0;
        image.data[p + 3] = 255;
      } else if (v === 1) {
        image.data[p] = 124;
        image.data[p + 1] = 130;
        image.data[p + 2] = 120;
        image.data[p + 3] = 255;
      } else if (v === 2) {
        image.data[p] = 8;
        image.data[p + 1] = 8;
        image.data[p + 2] = 12;
        image.data[p + 3] = 255;
      } else {
        image.data[p + 3] = 0;
      }
    }
    for (const i of marks) {
      if (mask[i] !== 0 && mask[i] !== 1) continue;
      const p = i * 4;
      image.data[p] = 244;
      image.data[p + 1] = 241;
      image.data[p + 2] = 234;
      image.data[p + 3] = 255;
    }
    vctx.putImageData(image, 0, 0);
    vctx.strokeStyle = "#d6d8e0";
    vctx.lineWidth = Math.max(1.2, scale * 0.7);
    for (const pocket of pockets) {
      vctx.beginPath();
      vctx.arc(pocket.x * scale, pocket.y * scale, pocket.r * scale + scale * 0.55, 0, Math.PI * 2);
      vctx.stroke();
    }

    return { mask, view, pockets, scale, width: w, height: h };
  }

  root.LunarSvg = { decode, parsePockets };
})(typeof window !== "undefined" ? window : globalThis);
