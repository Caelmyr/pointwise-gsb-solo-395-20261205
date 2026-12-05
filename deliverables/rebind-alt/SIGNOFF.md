# Shutter Study — 8-bit 量化导出验收签认

- 结论（verdict）：**accepted**
- 合同指纹 specFingerprint：`3590fc4ac6e2754715751b10784e2541d1b0b9d4793f2c7a3c050dbc555207d1`
- 调色表指纹 paletteFingerprint：`3590fc4ac6e2754715751b10784e2541d1b0b9d4793f2c7a3c050dbc555207d1`
- 线性源证据 SHA-256：`4c907124437bfaf4610bbcd3bf3e1e8292abaedeeb530b599e74d28e0d0634cf`
- 交付 PNG SHA-256：`1b18c7b07c5bd1065dd27fda88455f586b64c084ea29840ea8dfcd9e94557ab7`

## 标尺码差验收（按指定码差）

| 标尺 | 策略 | 要求码差 | 实测码差 | 余量 | 状态 |
| --- | --- | ---: | ---: | ---: | --- |
| R1-strip-contrast | critical | 128 | 247 (246.5) | 118.5 | pass |
| R2-near-code-edge | degradable | 14 | 15 (15) | 1 | pass |

## 同试片特征探针（原曝光排序）

- 狭亮条：row 24，峰值线性曝光 0.666667，核心最高码 255，核心宽度 3 px → **pass**
- 暗行：14 行全暗（rows 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13）→ **pass**
- 相邻近码亮边 near-code-bright-edge-r24x76-77-tighter：e 0.666667→0.661458（Δe=0.005208），码 255→240（Δ码=15，要求 ≥10），排序保持=true → **pass**

- 全图相邻像素原曝光排序审计：9072 对，逆序 0 处，同码 8297 对。

## 量化码分配结果（源帧全部 21 个线性曝光等级 → 8 位码）

| 原曝光 e（线性） | 分配码 c | 样本数 |
| ---: | ---: | ---: |
| 0.000000 | 0 | 4264 |
| 0.005208 | 2 | 16 |
| 0.020833 | 8 | 15 |
| 0.046875 | 17 | 16 |
| 0.083333 | 30 | 17 |
| 0.125000 | 45 | 16 |
| 0.166667 | 61 | 15 |
| 0.208333 | 76 | 16 |
| 0.250000 | 91 | 17 |
| 0.291667 | 106 | 16 |
| 0.333333 | 121 | 16 |
| 0.375000 | 136 | 15 |
| 0.416667 | 151 | 17 |
| 0.458333 | 166 | 16 |
| 0.500000 | 181 | 16 |
| 0.541667 | 197 | 15 |
| 0.583333 | 212 | 17 |
| 0.619792 | 225 | 16 |
| 0.645833 | 234 | 16 |
| 0.661458 | 240 | 16 |
| 0.666667 | 255 | 40 |

分配表的连续决策阈值见 `palette.json` 的 `thresholds[0..255]` 与 `knots`；
映射为单一全局单调函数，不做任何区域局部重映射，因此不同场景区域的同曝光值始终同码、可比较。

## 基线对照（同一源、同一码差要求）

- **uniform-calibrated-linear**：R1-strip-contrast Δc=253/128 pass；R2-near-code-edge Δc=2/14 degrade/fail；near-code-bright-edge-r24x76-77-tighter Δc=2/10 degrade/fail
- **native-app-round-255e**：R1-strip-contrast Δc=169/128 pass；R2-near-code-edge Δc=1/14 degrade/fail；near-code-bright-edge-r24x76-77-tighter Δc=1/10 degrade/fail

## 签认绑定规则

本签认仅对上述 specFingerprint、sourceSha256、pngSha256 与 palette 生效。
改动白参考区域或任一码差要求后，合同指纹改变，旧 palette.json 无法通过 `quant/studio.mjs verify`，
必须用新 spec 重新 `build` 并重新验收，旧调色表不得用于签本次图。
