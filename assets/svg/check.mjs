#!/usr/bin/env node
// Offline contract check for the SVG tracing protocol.
// Usage: node assets/svg/check.mjs
// Zero dependencies; exits non-zero when any table or integration point drifts.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const svgDir = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(svgDir, "../..");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");
const errors = [];
const warn = (file, message) => errors.push(file + ": " + message);

const gameSrc = read("js/game.js");
const standardSrc = read("js/standard.js");
const html = read("index.html");

const stageCount = Number((gameSrc.match(/const STAGE_COUNT = (\d+);/) || [])[1]);
const extraBlock = (gameSrc.match(/const EXTRA_ORDER = \[([\s\S]*?)\];/) || [])[1] || "";
const extraIds = [...extraBlock.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
const standardIds = [...standardSrc.matchAll(/table: "([^"]+)"/g)].map((m) => m[1]);

if (!Number.isInteger(stageCount) || stageCount < 1) warn("js/game.js", "STAGE_COUNT 缺失或非法");
if (extraIds.length !== 18) warn("js/game.js", "EXTRA_ORDER 条目数异常：" + extraIds.length);
if (standardIds.length !== 5) warn("js/standard.js", "标准台 id 数异常：" + standardIds.length);

const stageIds = Array.from({ length: stageCount }, (_, i) => "stage" + String(i + 1).padStart(2, "0"));
const expected = new Set([...stageIds, ...extraIds, ...standardIds]);
const actual = fs.readdirSync(svgDir).filter((f) => f.endsWith(".svg")).map((f) => f.replace(/\.svg$/, ""));
const actualSet = new Set(actual);
for (const id of expected) if (!actualSet.has(id)) warn(id + ".svg", "缺少描摹文件");
for (const id of actual) if (!expected.has(id)) warn(id + ".svg", "描摹文件没有对应的关卡/球台 id");

// --- integration points -------------------------------------------------
const declared = Number((html.match(/data-asset-v="(\d+)"/) || [])[1]);
if (!Number.isInteger(declared) || declared < 1) warn("index.html", "缺少 <html data-asset-v=\"...\">（由 asset-version.py 生成）");
const htmlVersions = [...html.matchAll(/\?v=(\d+)/g)].map((m) => Number(m[1]));
if (htmlVersions.length !== 5) warn("index.html", "预期 5 处 ?v= 资源标记，实际 " + htmlVersions.length);
if (declared && htmlVersions.some((v) => v !== declared)) {
  warn("index.html", "?v= 与 data-asset-v 不一致：" + [...new Set(htmlVersions)].join(",") + " vs " + declared);
}
const fallback = Number((gameSrc.match(/dataset\.assetV\)\s*\|\|\s*(\d+);/) || [])[1]);
if (fallback !== 1) warn("js/game.js", "ASSET_V 兜底值应为 1（计数起点），实际 " + fallback);
const versionState = path.join(root, ".asset-version.json");
if (!fs.existsSync(versionState)) {
  warn(".asset-version.json", "缺少版本状态文件，运行 python asset-version.py");
} else {
  try {
    const state = JSON.parse(fs.readFileSync(versionState, "utf8"));
    if (state.version !== declared) warn(".asset-version.json", "记录版本 " + state.version + " 与 index.html 的 " + declared + " 不一致");
    if (typeof state.fingerprint !== "string" || state.fingerprint.length !== 64) warn(".asset-version.json", "fingerprint 无效");
  } catch (err) {
    warn(".asset-version.json", "解析失败：" + err.message);
  }
}

const menuTables = [...html.matchAll(/data-table="([^"]+)"/g)].map((m) => m[1]);
for (const id of extraIds) if (!menuTables.includes(id)) warn("index.html", "附加台 " + id + " 没有菜单按钮");
for (const id of menuTables) if (!extraIds.includes(id)) warn("index.html", "菜单按钮 " + id + " 不在 EXTRA_ORDER 中");
const menuRules = [...html.matchAll(/data-rules="([^"]+)"/g)].map((m) => m[1]);
for (const id of standardIds) if (!menuRules.includes(id)) warn("index.html", "标准规则 " + id + " 没有菜单按钮");
for (const id of menuRules) if (!standardIds.includes(id)) warn("index.html", "菜单规则 " + id + " 没有对应的标准台");

// --- per-table protocol -------------------------------------------------
const attr = (tag, name) => {
  const m = tag.match(new RegExp(name + '="([^"]*)"'));
  return m ? m[1] : "";
};
const num = (tag, name) => Number(attr(tag, name));

for (const id of actual) {
  const file = id + ".svg";
  if (!expected.has(id)) continue;
  const text = fs.readFileSync(path.join(svgDir, file), "utf8");
  const isStage = stageIds.includes(id);
  const isExtra = extraIds.includes(id);
  const isStandard = standardIds.includes(id);

  if (!/<svg\b[^>]*viewBox="0 0 256 240"/.test(text)) warn(file, "viewBox 必须是 \"0 0 256 240\"");
  if (!/<rect\b[^>]*fill="#ffffff"/i.test(text)) warn(file, "缺少白底 <rect fill=\"#ffffff\">");
  if (/<script\b|<foreignObject\b|\son[a-z]+\s*=/i.test(text)) warn(file, "描摹文件不得包含脚本或事件属性");

  const red = text.match(/<g[^>]*stroke="#ff0000"[^>]*>([\s\S]*?)<\/g>/i);
  if (!red || !/<line\b|<path\b/.test(red[1])) warn(file, "红色库边组缺失或没有线段");

  const blue = text.match(/<g[^>]*stroke="#0000FF"[^>]*>([\s\S]*?)<\/g>/i);
  if (!blue && !isStandard) warn(file, "缺少蓝色袋口组（carom 之外的台必须有）");
  if (blue) {
    const circles = blue[1].match(/<circle\b[^>]*>/g) || [];
    if (!circles.length && !isStandard) warn(file, "蓝色袋口组为空");
    for (const tag of circles) {
      const x = num(tag, "cx"), y = num(tag, "cy"), r = num(tag, "r");
      if (![x, y, r].every(Number.isFinite) || r <= 0 || x < 0 || y < 0 || x > 256 || y > 240) {
        warn(file, "袋口圆 cx/cy/r 无效：" + tag.slice(0, 90));
      }
    }
  }

  const green = text.match(/<g[^>]*stroke="#00ff00"[^>]*>([\s\S]*?)<\/g>/i);
  if (!green) {
    warn(file, "缺少绿色开球组");
    continue;
  }
  const circles = green[1].match(/<circle\b[^>]*>/g) || [];
  const cue = circles.filter((t) => attr(t, "fill").toLowerCase() === "#00ff00");
  if (cue.length !== 1) warn(file, "母球绿圆（fill=\"#00ff00\"）必须恰好 1 个，实际 " + cue.length);
  const radii = new Set();
  for (const tag of circles) {
    const x = num(tag, "cx"), y = num(tag, "cy"), r = num(tag, "r");
    if (![x, y, r].every(Number.isFinite) || r <= 0 || x < 0 || y < 0 || x > 256 || y > 240) {
      warn(file, "开球圆 cx/cy/r 无效：" + tag.slice(0, 90));
    } else radii.add(r);
  }
  if (radii.size > 1) warn(file, "绿组圆半径不一致：" + [...radii].join(","));

  // Standard tables get their ball list from standard.js, so their green
  // circles only serve as flood-fill seeds and need no data-n / title.
  if (!isStandard) {
    if (!/<title>[^<]+<\/title>/.test(text)) warn(file, "缺少非空 <title>（菜单/本台信息依赖它）");
    const seen = new Set();
    for (const tag of circles) {
      if (attr(tag, "fill").toLowerCase() === "#00ff00") continue;
      const raw = attr(tag, "data-n");
      const n = Number(raw);
      if (!raw || !Number.isInteger(n) || n < 1) {
        warn(file, "目标球缺少有效 data-n：" + tag.slice(0, 90));
      } else if (seen.has(n)) {
        warn(file, "data-n 重复：" + n);
      } else seen.add(n);
    }
    if (!seen.size) warn(file, "没有目标球");
  }

  if (!isStage && !isExtra && !isStandard) warn(file, "文件类别未识别");
}

// --- report -------------------------------------------------------------
const files = actual.length;
if (errors.length) {
  console.error("描摹协议校验失败：" + errors.length + " 项（共 " + files + " 张台）\n");
  for (const line of errors) console.error("  - " + line);
  process.exitCode = 1;
} else {
  console.log("描摹协议校验通过：" + files + " 张台 / " + stageCount + " 复刻关 / " +
    extraIds.length + " 附加台 / " + standardIds.length + " 标准台，自动生成资源版本 v" + declared);
  console.log("规则菜单 " + menuRules.length + " 项，附加台按钮 " + menuTables.length + " 项，版本标记 " + htmlVersions.length + " 处");
}
