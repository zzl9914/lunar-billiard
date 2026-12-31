# 新关卡绘制指南（SVG 描摹协议）

本目录的 83 份 SVG 是球台的**唯一数据源**。`js/svg-decode.js` 在运行时把它们解码成碰撞掩码（mask）与渲染图（view canvas），`js/flow.js` 再据此建球、判袋、判库，`js/game.js` 负责编排与输入。它们不是给浏览器直接观赏的插画，而是**颜色编码的矢量描摹**；`assets/levels.json` 与 `assets/extras.json` 已在大修时移除。

| 类别 | 文件名 | 数量 | 球与规则来自 |
|---|---|---|---|
| 复刻关 | `stage01.svg` … `stage60.svg` | 60 | SVG 自身 |
| 附加台 | `fanmade`、`pentagon*`、`hexagon*`、`heptagon*`、`circle`、`arc-*`、`ellipse` | 18 | SVG 自身 |
| 标准台 | `snooker`、`eight`、`nine`、`russian`、`carom` | 5 | `js/standard.js` |

---

## 1. 画布与坐标

```xml
<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="4096" height="3840" viewBox="0 0 256 240">
<title>标准长台</title>
<rect width="256" height="240" fill="#ffffff"/>
```

- `viewBox` 必须是 `0 0 256 240`（NES 原机分辨率）。**所有** `cx` / `cy` / `r` / `x1` / `y1` 都用这套坐标。
- `width` / `height` 是 16 倍导出尺寸，只影响描摹工具画布；解码器按 `scale`（2 / 4 / 6）重采样到 `256*scale × 240*scale`。`stroke-width="1"` 在坐标空间即 1 像素。
- 必须有白底 `<rect width="256" height="240" fill="#ffffff"/>`。
- 颜色判定是启发式阈值（`isRed` / `isBlue` / `isMark` / `isCross`，见 `js/svg-decode.js`），所以必须用**精确纯色**；不要渐变、透明度或抗锯齿杂色。

## 2. 颜色协议

| 颜色 | 元素 | 解码含义 |
|---|---|---|
| `#ffffff` 白 | 背景 rect | 空白区 |
| `#ff0000` 红 | `<g stroke="#ff0000">` 内的 `<line>` | 库边 / 障碍轮廓。被膨胀成 `wall`，用于洪水填充分隔台内与台外 |
| `#0000FF` 蓝 | `<g stroke="#0000FF">` 内的 `<circle>` | 袋口。`cx`/`cy` 为袋心，`r` **就是落袋判定半径** |
| `#00ff00` 绿 | `<g stroke="#00ff00">` 内的 `<circle>` | 开球点。唯一 `fill="#00ff00"` 的是母球，其余 `data-n` 是目标球 |
| `#555555` / `#f4f1ea` | 细线、十字 | 台面装饰，只影响渲染 |
| `#000000` 黑 | 1×1 `<rect>` | NES 点阵文字 / 装饰，解码为 marks |

解码产出的 mask 是四值语义：`0` 台面、`1` 库边、`2` 袋、`3` 台外。`pocketCapture()` 只认 `2`，`collideWalls()` 只认 `1` / `3`。

## 3. 绿色球组细则

- **恰好 1 个母球圆**（`fill="#00ff00"`）。
- 其余每个目标球必须带 `data-n="正整数"`，同一台内不重复。球号决定颜色（`BALL_COLORS` 定义 1–7）与计分顺序；**允许跳号**（`stage29.svg` 只有 7 号球），不要求 1..N 连续。
- 所有绿圆的 `r` 应一致，它成为该台的 `ballRadius`。实测取值共 6 种：复刻关与标准台多为 `5.00`，附加台与部分复刻关为 `2.50` / `2.48` / `2.11` / `1.62`，`2.38` 仅 3 张台。
- 绿圆同时是洪水填充的 seed；请画在台面内，不要压在库边上。解码器会在 `3*scale` 像素内就近找未被墙占据的点作为兜底。
- **5 张标准台是例外**：球由 `js/standard.js` 定义，SVG 绿组只作 seed，因此不需要 `data-n`，也不需要 `<title>`。

## 4. 袋口与库边（最容易出错的部分）

- 蓝圆的 `r` 就是落袋半径；`pocketCapture()` 判定球心进入 `r` 才落袋。标准规则开启大母球模式时，解码器按 `pocketScale`（1.5）放大 `r`。
- 袋口开口 `mouth` **由 `mouthRadius()` 自动测量**：从袋心找最近库边，返回 `max(r + 1.2, near + 0.6)`，用于把封墙抹出一条通道。不要手工画开口，画好红线库边与蓝圈即可。
- 红线在袋口处要留出 jaw（断口），且整圈库边要闭合，否则洪水填充会外泄到画布边缘（历史 bug 出现在 `stage11` / `stage57`）。
- 蓝圈不要画得过大：`mouth − r` 就是「既不碰库、也不落袋」的死区。当前 83 张台该值平均 **1.82**、最大 **5.25**（`stage29` 的孤立袋周围本无库边，属合理）。过大会让斜角球穿过袋口边缘而不反弹。
- 无袋台（`carom.svg`）允许没有蓝色组。

## 5. 解码管线

```
fetch 文本 → parseSetup（title / 绿组 / 蓝组）
          → 颜色分类 → 膨胀 → 两次洪水填充 → 距离场测库宽
          → 封墙 → 开口 → 生成 view canvas
```

解码结果按 `(url, scale, pocketScale, seeds)` 做 LRU 缓存（最多 3 项），命中时不再抓取或重采样；因此 `decode()` 返回的 `mask` 与 `view` 视为**只读共享**，调用方（`game.js` 的 `loadTable`）在 `clearStartDisks` 前先 `mask.slice()` 出一份私有副本。

## 6. 新增复刻关

1. 复制 `stage01.svg` 作模板，另存为 `stageNN.svg`（两位补零）。
2. 改 `<title>`——菜单「第 N 关」下方的小字与「本台」信息都取自它，复刻关必填。
3. 画红线库边、蓝色袋口圈、绿色开球组；保持白底与 `viewBox`。
4. 若关卡总数增加，修改 `js/model.js` 的 `STAGE_COUNT`（菜单按钮数量与球台 id 白名单都由它派生）。
5. 运行 `node assets/svg/check.mjs`。
6. 运行 `python asset-version.py` 自动更新资源版本（双击 `启动游戏.bat` 时也会先执行）。
   版本号按内容变化从 1 开始自增，会自动改写 `index.html` 的 `data-asset-v` 与各资源的 `?v=`，**不要手工编辑**。
7. 用 `启动游戏.bat` 启动本地服务，进菜单点新关，确认开球点、袋口进球与库边反弹。

## 7. 新增附加台

1. 文件名即 id，仅用小写字母、数字与连字符（如 `arc-45.svg`）。
2. 在 `js/model.js` 的 `EXTRA_ORDER` 中加入该 id——它决定「下一台」顺序，也进入球台 id 白名单。
3. 在 `index.html` 的 `.extra-tables` 中加 `<button type="button" class="table-btn" data-table="arc-45">45° 弧</button>`。
4. 运行校验脚本；它会从 `EXTRA_ORDER` 与 HTML 按钮双向反查，遗漏任一侧都会报错。条目数从源码与 HTML 派生，不需要改 `check.mjs`。

## 8. 常见错误与症状

| 症状 | 原因 |
|---|---|
| 球序混乱 / 出现 `NaN` 号球 | 绿组目标球缺 `data-n` 或重复（运行时会修复为自动序号并在 console 警告，但应先修文件） |
| 台面全黑、球立即消失 | 红线未闭合导致洪水外泄；或绿组缺母球圆导致无 seed |
| 球到袋口不进也不反弹 | 蓝圈 `r` 与最近库边距离过大，死区过宽 |
| 菜单里关卡名为空 | 缺 `<title>` |
| 切台后仍是旧图 | `?v=` 未随 `data-asset-v` 同步 |
| 启动白屏 / 某台打不开 | 看红色 banner 与顶栏错误提示，以及 console 的具体 URL |

## 9. 校验与安全约定

```bash
node assets/svg/check.mjs
```

零依赖，检查文件清单、`viewBox`、白底、颜色组、`data-n`、`<title>`、菜单按钮、标准规则按钮与资源版本一致性；任一项不符即以退出码 1 结束。此外还核对：

- `index.html` 中每个本地 `<script>` / `<link>` 都带 `?v=` 且等于 `data-asset-v`（数量从标签派生，不写死）；
- 5 张标准台的蓝圈与 `js/standard.js` 算出的袋口逐一对齐（容差 0.05）；
- 通过 Python 调用 `asset-version.py --check` 确认资源指纹未过期（未安装 Python 时跳过并提示）。新增或修改描摹文件后请务必执行。

安全约定：`index.html` 的 CSP 只允许同源脚本/样式/图片，禁止内联脚本与 `object`/`base` 注入；描摹文件不得含 `<script>`、`<foreignObject>` 或 `on*` 事件属性；球台 id 在 `js/model.js` 中经白名单后才用于拼接 URL。SVG 均属本地同源静态文件，故不使用 SRI（SRI 适用于 CDN 上的 `<script>` / `<link>`）。

## 10. 资源版本自动化

版本计数器**从 1 开始**，由根目录 `asset-version.py` 自动生成，不需要人工维护：

- 计算 `js/*.js`、`css/*.css`、`assets/svg/*.svg`、`assets/*.json`、`assets/*.jpg` 的字节，
  加上把版本标记规范化后的 `index.html`，取 SHA-256 作为内容指纹。
- 指纹变化时版本号 +1，并改写 `index.html` 的 `data-asset-v` 与各资源的 `?v=` 标记；
  状态（当前版本 + 指纹）存于 `.asset-version.json`，随仓库提交。
- `js/game.js` 的 `ASSET_V` 从 `data-asset-v` 读取，兜底值为 1。
- `启动游戏.bat` 在启动本地服务前自动执行该脚本；手动可用
  `python asset-version.py`（必要时重生成）或 `python asset-version.py --check`（只校验，过期返回 1）。
- `assets/svg/check.mjs` 会核对状态文件、HTML 标记与兜底值，并调用 `asset-version.py --check` 确认指纹未过期（未安装 Python 时跳过）。

因此新增描摹文件后不必（也不应）手工改 `?v=`，跑一次生成器即可。

