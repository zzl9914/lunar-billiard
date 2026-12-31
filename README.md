# Lunar Biliard

《Lunar Ball》的现代复刻。双击 `启动游戏.bat` 即可开始。

也可以手动启动本地服务器：

```bash
python -m http.server 8765
```

然后打开 http://127.0.0.1:8765/ 。

包含复刻规则 60 关、五种标准规则，以及附加球台。

## 新增关卡

`assets/svg/` 是球台的唯一数据源，其 `README.md` 记载 SVG 描摹协议与新关卡绘制指南。
修改或新增描摹文件后，先运行离线协议校验：

```bash
node assets/svg/check.mjs
python asset-version.py
```

资源版本由 `asset-version.py` 按内容变化自增（从 1 开始），`启动游戏.bat` 启动前会自动执行。
