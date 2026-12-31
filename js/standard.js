(function (root) {
  const NES_W = 256;
  const NES_H = 240;

  const RULES = {
    lunar: {
      id: "lunar",
      name: "复刻规则",
      text: "打进任意目标球可继续击球。空杆、未碰到球或白球落袋，换对方击球。按球号计分。",
    },
    snooker: {
      id: "snooker",
      name: "斯诺克",
      table: "snooker",
      text: "15 红加 6 彩。先打红球，再任选彩球；彩球进袋后复位。红球打完后按黄、绿、棕、蓝、粉、黑清台。犯规最少罚 4 分，给对方加分。",
    },
    eight: {
      id: "eight",
      name: "美式八球",
      table: "eight",
      text: "开球后先分全色 1–7 和花色 9–15。必须先碰到己方球，且碰撞后要有球进袋或碰到库边。清完己方球后打进 8 号获胜。犯规后对方自由球。击球前要点袋。",
    },
    nine: {
      id: "nine",
      name: "美式九球",
      table: "nine",
      text: "必须先碰到台面上号码最小的球。碰撞后要有球进袋或碰到库边。合法打进 9 号即获胜。犯规后对方自由球。连续三次犯规判负。",
    },
    russian: {
      id: "russian",
      name: "俄式金字塔",
      table: "russian",
      text: "自由金字塔。开球后每杆可任选一颗球当母球。经过撞击后，目标球或母球落袋都得分。犯规时对方得 1 分，并拿走一颗球。先到 8 分获胜。标准俄式台的袋口很窄，只比球略宽。",
    },
    carom: {
      id: "carom",
      name: "三库开伦",
      table: "carom",
      text: "无袋球台，三颗球。母球须碰到另外两颗球，并在碰到第二颗目标球之前至少碰库三次，得 1 分。得分后继续击球。先到 15 分获胜。",
    },
  };

  const PLAY_L = 220;
  const PLAY_W = 110;
  const TABLE_LEFT = (NES_W - PLAY_L) / 2;
  const TABLE_TOP = (NES_H - PLAY_W) / 2;
  const TABLE_RIGHT = TABLE_LEFT + PLAY_L;
  const TABLE_BOTTOM = TABLE_TOP + PLAY_W;
  const RAIL = 9;

  function pocketScale(options) {
    return options && options.big ? 1.5 : 1;
  }

  function frame() {
    return {
      left: TABLE_LEFT,
      top: TABLE_TOP,
      right: TABLE_RIGHT,
      bottom: TABLE_BOTTOM,
      midX: (TABLE_LEFT + TABLE_RIGHT) / 2,
      midY: (TABLE_TOP + TABLE_BOTTOM) / 2,
      rail: RAIL,
    };
  }

  function makeMouthPocket(mouthX, mouthY, ox, oy, mouth, pocketR, neck, scale) {
    const out = neck + pocketR * scale * 0.35;
    return {
      x: mouthX + ox * out,
      y: mouthY + oy * out,
      r: pocketR * scale,
      mouth: true,
      ox,
      oy,
      mouthX,
      mouthY,
      half: (mouth * scale) / 2,
      cutHalf: (mouth * scale) / 2 + 0.55,
      neck: neck + RAIL + 2,
    };
  }

  function sixMouthPockets(box, cornerMouth, sideMouth, cornerR, sideR, neck, scale) {
    const corner = Math.SQRT1_2;
    return [
      makeMouthPocket(box.left, box.top, -corner, -corner, cornerMouth, cornerR, neck, scale),
      makeMouthPocket(box.midX, box.top, 0, -1, sideMouth, sideR, neck, scale),
      makeMouthPocket(box.right, box.top, corner, -corner, cornerMouth, cornerR, neck, scale),
      makeMouthPocket(box.left, box.bottom, -corner, corner, cornerMouth, cornerR, neck, scale),
      makeMouthPocket(box.midX, box.bottom, 0, 1, sideMouth, sideR, neck, scale),
      makeMouthPocket(box.right, box.bottom, corner, corner, cornerMouth, cornerR, neck, scale),
    ];
  }

  function rackTriangle(apexX, apexY, rows, radius, numbers) {
    const balls = [];
    const gap = radius * 2.05;
    let i = 0;
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col <= row; col++) {
        const x = apexX + row * gap * Math.sqrt(3) * 0.5;
        const y = apexY + (col - row / 2) * gap;
        balls.push({ n: numbers[i], x, y });
        i += 1;
      }
    }
    return balls;
  }

  function buildSnooker(options) {
    const box = frame();
    const scale = pocketScale(options);
    const unit = PLAY_L / 3569;
    const r = 26.25 * unit;
    const pockets = sixMouthPockets(box, 87 * unit, 98 * unit, 46 * unit, 50 * unit, 8 * unit, scale);
    const baulkX = box.left + 737 * unit;
    const d = 292 * unit;
    const balls = [];
    for (let i = 0; i < 15; i++) balls.push({ n: 101 + i, x: 0, y: 0, kind: "red" });
    const pinkX = box.left + PLAY_L * 0.75;
    const rack = rackTriangle(pinkX + r * 2.2, box.midY, 5, r, balls.map((b) => b.n));
    const colors = [
      { n: 3, x: baulkX, y: box.midY - d, kind: "color", value: 3 },
      { n: 4, x: baulkX, y: box.midY, kind: "color", value: 4 },
      { n: 2, x: baulkX, y: box.midY + d, kind: "color", value: 2 },
      { n: 5, x: box.midX, y: box.midY, kind: "color", value: 5 },
      { n: 6, x: pinkX, y: box.midY, kind: "color", value: 6 },
      { n: 7, x: box.right - 324 * unit, y: box.midY, kind: "color", value: 7 },
    ];
    return {
      id: "snooker",
      name: "斯诺克球台",
      kind: "standard",
      rules: "snooker",
      cue: { x: baulkX - d * 0.45, y: box.midY + d * 0.35 },
      balls: rack.concat(colors),
      pockets,
      ballRadius: r,
      kitchen: { x0: box.left, x1: baulkX, y0: box.top, y1: box.bottom },
      d: { x: baulkX, y: box.midY, r: d },
      spots: Object.fromEntries(colors.map((c) => [c.n, { x: c.x, y: c.y }])),
    };
  }

  function buildPool(kind, options) {
    const box = frame();
    const scale = pocketScale(options);
    const unit = PLAY_L / 2540;
    const r = 28.575 * unit;
    const pockets = sixMouthPockets(box, 115.9 * unit, 128.6 * unit, 58 * unit, 64 * unit, 18 * unit, scale);
    const headX = box.left + PLAY_L * 0.25;
    const footX = box.left + PLAY_L * 0.75;
    let balls;
    if (kind === "nine") {
      const gap = r * 2.05;
      const dx = gap * Math.sqrt(3) * 0.5;
      balls = [
        { n: 1, x: footX - dx * 2, y: box.midY },
        { n: 2, x: footX - dx, y: box.midY - gap * 0.5 },
        { n: 3, x: footX - dx, y: box.midY + gap * 0.5 },
        { n: 4, x: footX, y: box.midY - gap },
        { n: 9, x: footX, y: box.midY },
        { n: 5, x: footX, y: box.midY + gap },
        { n: 6, x: footX + dx, y: box.midY - gap * 0.5 },
        { n: 7, x: footX + dx, y: box.midY + gap * 0.5 },
        { n: 8, x: footX + dx * 2, y: box.midY },
      ];
    } else {
      const numbers = [1, 9, 2, 10, 8, 3, 11, 4, 12, 5, 13, 6, 14, 7, 15];
      balls = rackTriangle(footX, box.midY, 5, r, numbers);
    }
    return {
      id: kind,
      name: kind === "nine" ? "美式九球球台" : "美式八球球台",
      kind: "standard",
      rules: kind,
      cue: { x: headX, y: box.midY },
      balls,
      pockets,
      ballRadius: r,
      kitchen: { x0: box.left, x1: headX, y0: box.top, y1: box.bottom },
    };
  }

  function buildRussian(options) {
    const box = frame();
    const scale = pocketScale(options);
    const unit = PLAY_L / 3550;
    const r = 34 * unit;
    const pockets = sixMouthPockets(box, 72.5 * unit, 82.5 * unit, 38 * unit, 43 * unit, 16 * unit, scale);
    const headX = box.left + PLAY_L * 0.25;
    const footX = box.left + PLAY_L * 0.75;
    const balls = rackTriangle(footX, box.midY, 5, r, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15]);
    return {
      id: "russian",
      name: "俄式金字塔球台",
      kind: "standard",
      rules: "russian",
      cue: { x: headX, y: box.midY },
      balls,
      pockets,
      ballRadius: r,
      kitchen: { x0: box.left, x1: headX, y0: box.top, y1: box.bottom },
    };
  }

  function buildCarom() {
    const box = frame();
    const unit = PLAY_L / 2840;
    const r = 30.75 * unit;
    return {
      id: "carom",
      name: "开伦球台",
      kind: "standard",
      rules: "carom",
      cue: { x: box.left + PLAY_L * 0.25, y: box.midY + PLAY_W * 0.18 },
      balls: [
        { n: 1, x: box.left + PLAY_L * 0.25, y: box.midY - PLAY_W * 0.18 },
        { n: 2, x: box.midX, y: box.midY },
      ],
      pockets: [],
      ballRadius: r,
    };
  }

  function build(id, options) {
    if (id === "snooker") return buildSnooker(options);
    if (id === "eight") return buildPool("eight", options);
    if (id === "nine") return buildPool("nine", options);
    if (id === "russian") return buildRussian(options);
    if (id === "carom") return buildCarom();
    return null;
  }

  function lowestBall(balls) {
    let best = null;
    for (const ball of balls) {
      if (!ball.alive || ball.n === 0) continue;
      if (!best || ball.n < best.n) best = ball;
    }
    return best;
  }

  function redsLeft(balls) {
    return balls.filter((b) => b.alive && b.n >= 101).length;
  }

  function snookerBallOn(state) {
    if (redsLeft(state.balls) > 0) return state.snookerPhase === "color" ? "color" : "red";
    return state.snookerClear;
  }

  function snookerValue(n) {
    if (n >= 101) return 1;
    if (n >= 2 && n <= 7) return n;
    return 4;
  }

  function groupOf(n) {
    if (n >= 1 && n <= 7) return "solid";
    if (n >= 9 && n <= 15) return "stripe";
    return null;
  }

  function groupCleared(balls, group) {
    return balls.every((b) => !b.alive || b.n === 0 || b.n === 8 || groupOf(b.n) !== group);
  }

  function resolve(state, shot) {
    const rules = state.rules;
    if (rules === "lunar") return null;

    const cue = state.balls.find((b) => b.n === state.cueNumber) || state.balls[0];
    const potted = shot.pottedBalls || [];
    const cuePotted = !cue.alive || shot.scratch;
    const first = shot.firstHit;
    const result = {
      foul: false,
      continueTurn: false,
      ballInHand: false,
      kitchen: false,
      message: "",
      winner: null,
      scoreAdd: 0,
      oppAdd: 0,
      respot: [],
      removePenalty: false,
      pickCue: false,
    };

    if (rules === "carom") {
      const hitBoth = shot.objectHits.length >= 2;
      const cushionsOk = shot.cushionsBeforeSecond >= 3;
      if (hitBoth && cushionsOk && !shot.leftTable) {
        result.scoreAdd = 1;
        result.continueTurn = true;
        result.message = "得分，继续击球";
      } else {
        result.message = "未得分，换对方击球";
      }
      if (state.scores[state.player] + result.scoreAdd >= 15) {
        result.winner = state.player;
        result.message = "三库开伦，球员 " + (state.player + 1) + " 获胜";
      }
      return result;
    }

    if (rules === "russian") {
      const anyContact = !!first;
      if (!anyContact) {
        result.foul = true;
        result.oppAdd = 1;
        result.removePenalty = true;
        result.ballInHand = true;
        result.message = "犯规，对方得 1 分并拿走一颗球";
      } else if (potted.length || cuePotted) {
        result.scoreAdd = potted.length + (cuePotted ? 1 : 0);
        result.continueTurn = true;
        result.pickCue = true;
        result.message = cuePotted
          ? "母球落袋，得 " + (potted.length + 1) + " 分"
          : "打进 " + potted.length + " 颗，得 " + potted.length + " 分";
      } else {
        result.pickCue = true;
        result.message = "未进球，换对方并另选母球";
      }
      const myScore = state.scores[state.player] + result.scoreAdd;
      const oppScore = state.scores[1 - state.player] + result.oppAdd;
      if (myScore >= 8) {
        result.winner = state.player;
        result.message = "俄式金字塔，球员 " + (state.player + 1) + " 获胜";
      } else if (oppScore >= 8) {
        result.winner = 1 - state.player;
        result.message = "俄式金字塔，球员 " + (2 - state.player) + " 获胜";
      }
      return result;
    }

    if (rules === "nine") {
      const lowest = shot.lowestAtStart;
      const legalFirst = first && lowest && first.n === lowest.n;
      const railOk = shot.potted.length > 0 || shot.railAfterContact;
      if (!legalFirst || cuePotted || !railOk || shot.leftTable) {
        result.foul = true;
        result.ballInHand = true;
        result.message = "犯规，对方自由球";
        state.fouls[state.player] += 1;
        if (state.fouls[state.player] >= 3) {
          result.winner = 1 - state.player;
          result.message = "连续三次犯规，球员 " + (2 - state.player) + " 获胜";
        }
      } else {
        state.fouls[state.player] = 0;
        const nineDown = potted.some((b) => b.n === 9);
        if (nineDown) {
          result.winner = state.player;
          result.scoreAdd = 1;
          result.message = "打进 9 号，球员 " + (state.player + 1) + " 获胜";
        } else if (potted.length) {
          result.continueTurn = true;
          result.scoreAdd = potted.length;
          result.message = "打进 " + potted.map((b) => b.n).join("、") + "，继续击球";
        } else {
          result.message = "未进球，换对方击球";
        }
      }
      if (result.foul) {
        for (const ball of potted) {
          if (ball.n === 9) result.respot.push(ball);
        }
      }
      return result;
    }

    if (rules === "eight") {
      const called = state.calledPocket;
      const railOk = shot.potted.length > 0 || shot.railAfterContact;
      let foul = cuePotted || !first || !railOk || shot.leftTable;
      if (!state.breakShot && state.groups[state.player] && first) {
        const group = state.groups[state.player];
        const cleared = groupCleared(state.balls, group);
        if (!cleared && groupOf(first.n) !== group) foul = true;
        if (cleared && first.n !== 8) foul = true;
      }
      if (state.breakShot) {
        foul = cuePotted || shot.railsOnBreak < 4 && shot.potted.length === 0;
      }
      const eight = potted.find((b) => b.n === 8);
      if (eight) {
        const group = state.groups[state.player];
        const cleared = group && groupCleared(state.balls, group);
        const calledOk = called && shot.eightPocket === called;
        if (!foul && cleared && calledOk && !state.breakShot) {
          result.winner = state.player;
          result.message = "打进 8 号，球员 " + (state.player + 1) + " 获胜";
          return result;
        }
        result.winner = 1 - state.player;
        result.message = "8 号落袋不合规则，球员 " + (2 - state.player) + " 获胜";
        return result;
      }
      if (foul) {
        result.foul = true;
        result.ballInHand = true;
        result.message = state.breakShot && !cuePotted ? "开球犯规，对方自由球" : "犯规，对方自由球";
      } else {
        if (!state.groups[0] && !state.breakShot) {
          const chosen = potted.find((b) => groupOf(b.n));
          if (chosen) {
            state.groups[state.player] = groupOf(chosen.n);
            state.groups[1 - state.player] = groupOf(chosen.n) === "solid" ? "stripe" : "solid";
          }
        }
        const mine = potted.filter((b) => !state.groups[state.player] || groupOf(b.n) === state.groups[state.player]);
        if (mine.length) {
          result.continueTurn = true;
          result.scoreAdd = mine.length;
          result.message = "打进 " + mine.map((b) => b.n).join("、") + "，继续击球";
        } else {
          result.message = "未进球，换对方击球";
        }
      }
      return result;
    }

    if (rules === "snooker") {
      const on = snookerBallOn(state);
      let foul = cuePotted || !first || shot.leftTable;
      if (first) {
        if (on === "red" && first.n < 101) foul = true;
        if (on === "color" && first.n >= 101) foul = true;
        if (typeof on === "number" && first.n !== on) foul = true;
      }
      let scored = 0;
      if (!foul) {
        if (on === "red") {
          scored = potted.filter((b) => b.n >= 101).length;
          if (potted.some((b) => b.n < 101)) foul = true;
        } else if (on === "color") {
          const colors = potted.filter((b) => b.n >= 2 && b.n <= 7);
          if (colors.length !== 1 || potted.some((b) => b.n >= 101)) foul = true;
          else scored = colors[0].n;
        } else if (typeof on === "number") {
          if (potted.length === 1 && potted[0].n === on) scored = on;
          else if (potted.length) foul = true;
        }
      }
      if (foul) {
        let penalty = 4;
        if (first) penalty = Math.max(penalty, snookerValue(first.n));
        if (typeof on === "number") penalty = Math.max(penalty, on);
        else if (on === "color") penalty = Math.max(penalty, 4);
        for (const ball of potted) penalty = Math.max(penalty, snookerValue(ball.n));
        result.foul = true;
        result.oppAdd = Math.min(7, penalty);
        result.message = "犯规，对方得 " + result.oppAdd + " 分";
        if (cuePotted) {
          result.ballInHand = true;
          result.kitchen = true;
        }
        for (const ball of potted) {
          if (ball.n >= 2 && ball.n <= 7) result.respot.push(ball);
        }
      } else if (scored) {
        result.scoreAdd = scored;
        result.continueTurn = true;
        result.message = "得分 " + scored + "，继续击球";
        if (on === "color") {
          for (const ball of potted) if (ball.n >= 2 && ball.n <= 7) result.respot.push(ball);
        }
      } else {
        result.message = "未得分，换对方击球";
      }
      return result;
    }

    return result;
  }

  root.LunarStandard = {
    RULES,
    build,
    resolve,
    lowestBall,
    redsLeft,
    snookerBallOn,
  };
})(typeof window !== "undefined" ? window : globalThis);
