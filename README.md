# Lunar Billiard

《Lunar Ball》的现代复刻。双击 `启动游戏.bat` 即可开始。

也可以手动启动本地服务器（只绑定本机回环地址，避免暴露给局域网）：

```bash
python -m http.server 8765 --bind 127.0.0.1
```

然后打开 http://127.0.0.1:8765/ 。

包含复刻规则 60 关、五种标准规则（斯诺克、美式八球、美式九球、俄式金字塔、三库开伦），以及 18 张附加球台。

## 操作

- 移动鼠标瞄准，点击球台定住方向；定住后用滚轮或 Q / E 微调，再点球台换方向。
- 空格或「击球」按钮出杆；右侧可调力度、仰角与杆头击点（上下为高杆 / 低杆，左右为侧旋）。
- 自由球时按住白球拖到合法位置再松手；八球开球后需先点击袋口报袋。
- 球台菜单打开时不会响应击球键，`Esc` 可关闭菜单。
- 切换「大母球模式 / 计算模式」会**重开当前球台**（比分与球位清零），避免中途切模式扰动已摆好的球局。

## 代码结构

无构建、无依赖，`index.html` 按以下顺序加载经典脚本（共享 `window` 上的命名空间）：

| 文件 | 职责 |
|---|---|
| `js/physics.js` | 3D 冲量、摩擦、自旋与库边碰撞（`LunarPhysics`） |
| `js/standard.js` | 五种标准规则：建台、`resolve()` 纯函数判罚、斯诺克状态机（`LunarStandard`） |
| `js/svg-decode.js` | SVG 描摹解码为 mask / view canvas，按 `(url, scale, pocketScale, seeds)` 做 3 项 LRU 缓存（`LunarSvg`） |
| `js/model.js` | 常量、球台白名单、只读派生函数（半径、瞄准预测、合法摆球点、球色）（`LunarModel`） |
| `js/flow.js` | 摆球、碰撞、物理步进、`shoot` / `finishShot` / `tick` 一杆球生命周期（`LunarFlow`；固定步长 1/180 s + 余数累加器，并输出 `renderAlpha` 供插值） |
| `js/render.js` | 球台画布、球、瞄准线、计算模式放大框、杆头击点（`LunarRender`；滚动阶段按 `renderAlpha` 在最近两步之间插值绘制，使每帧位移与真实 dt 一致） |
| `js/cover.js` | 封面 NES 点阵标题与提示（`LunarCover`） |
| `js/game.js` | `state`、HUD、球台加载、输入绑定与启动循环（编排层） |

## 新增关卡

`assets/svg/` 是球台的唯一数据源，其 `README.md` 记载 SVG 描摹协议与新关卡绘制指南。
修改或新增描摹文件后，依次运行：

```bash
node assets/svg/check.mjs
python asset-version.py
node tests/run.mjs
```

资源版本由 `asset-version.py` 按内容变化自增（从 1 开始），`启动游戏.bat` 启动前会自动执行。
`check.mjs` 会调用 `asset-version.py --check` 核对指纹是否过期；未安装 Python 时跳过并给出提示。
附加台与标准台的数量不写死在脚本里：`EXTRA_ORDER`、菜单按钮、标准台定义与 SVG 文件之间双向反查。

## 测试

`node tests/run.mjs` 运行零依赖的 Node 回归测试，覆盖物理步长不变性与各规则的关键分支
（斯诺克清台与平分黑球、八球开球进 8、九球犯规复位与三犯、俄式出台、开伦三库等）。
