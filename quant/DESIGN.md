# Shutter Study — 8 位灰阶量化码分配与验收设计

分支任务 `gsb_solo_395_10`。观测目标：**从同一块移动试片产出一张亮度可比较的 8 位灰阶交付图**，
并按合同指定的码差与原曝光排序完成验收；两块标尺区域一块为必须达标（critical），
另一块允许报告降级（degradable）；原件时钟与线性亮度证据全部保留；
白参考区域或码差要求一旦改变，旧调色表不得再用于签本次图。

本目录是可复现的量化工作台，直接 import 仓库自带引擎（`src/scene.mjs`、`src/timing.mjs`、
`src/aperture.mjs`、`src/frame.mjs`），不重新实现成像模型。

---

## 1. 源帧：同一块试片、一次成帧、三类必备特征

试片沿用工作台出厂练习件的同一组场景参数（`src/session.mjs` 的 `practice`）：

| 场景参数 | 值 |
| --- | --- |
| 条带左缘 `left` | 20 px |
| 有符号速度 `speed` | +1.5 px/ms（向右移动） |
| 条带宽度 `barWidth` | 4 px |

为在**同一张图**里同时满足任务点名的三个探针，只调整相机读出时序（时钟证据逐行保留）：

| 相机参数 | 值 | 理由 |
| --- | --- | --- |
| `mode` | `up`（自下而上滚动） | 第 0 行最晚开窗（order=47），其时间窗为 70.5–74.5 ms |
| `exposure` | 4 ms | 运动模糊使条带峰值线性曝光 ≈ W/(v·E)=4/(1.5·4)=**0.6667**，白参考标定有真实增益（朴素 `round(255e)` 只会把白芯写到码 170） |
| `stride` | 1.5 ms | 48 行时间跨度覆盖条带退出传感器（约 50.7 ms）之后的时段 |
| `start` | 0 ms | — |

生成结果（`node quant/studio.mjs build` 可复现，源字段 SHA-256 见 `deliverables/manifest.json`）：

- **至少一暗行**：第 0–13 行共 **14 行全黑**（源 e≡0，导出码≡0），第 0 行同时作为黑参考锚；
- **狭亮条**：第 15–47 行各有一条随滚动斜移的窄亮条；取中间的 **row 24** 标尺 transect
  （窗 34.5–38.5 ms），条带支撑约 x70–82（11 px），峰值 e=0.666667 位于 x76；
- **相邻近码的亮边**：row 24  crest 相邻像素 x76=0.666667 与 x77=0.661458，
  原曝光差仅 **Δe=0.005208**。统一线性标定只能给 Δ码≈2（朴素导出 Δ码=1），
  这正是需要重新分配码密度的位置。

源字段全图只有 **21 个互不相同的线性曝光等级**（解析积分 + 有理几何的产物），
这使“码分配”可以被严格审计：每个原生等级是否都拿到有序、可区分的码。

## 2. 量化码分配方案

### 2.1 约束与选型

交付设备只收 8 位灰阶码 `c∈[0,255]`。可选路线：

1. **朴素直出**（工作台下载 PNG 的现有行为 `raster.gray`）：`c=round(255·e)`。
   不做白参考标定：本帧白芯 e=2/3 只得到码 170，全图只用 0–170 码段，浪费约 1/3 码空间；
   近码亮边 Δ码=1。
2. **全图统一标定**：以黑参考（暗行 e_B=0→0）和指定白参考 ROI 的统计量
   （`whiteReference.statistic='max'`，e_W=0.666667→255）做单一线性映射
   `c=round(255·(e−e_B)/(e_W−e_B))`。全图严格可比，但 crest 近邻对只分到 Δ码=2，
   不满足 R2 的 8 码要求。
3. **本文采用：全局单一单调的对比感知码分配**（`contrast-allocated-monotone-pl-v1`）。
   仍是**一个对全图生效的单调函数** `Q(e)`，不存在按区域切换的重映射——
   因此“场景不同区仍可比较”由构造保证：相同曝光在任何行/区域都得到相同码；
   同时把 256 个码槽按曝光段预算重新分配，给承载标尺合同的窄曝光区间更高码密度，
   从而保住近码亮边的局部对比。未被合同点名的宽缓斜坡段仍接近均匀标定，画面自然。

### 2.2 算法（`quant/allocate.mjs`）

1. 从 `study-spec.json` 读取黑/白参考 ROI、两块标尺的低/高探针区、近边像素对；
   用引擎源字段计算各探针的统计曝光（区均值/中值/最大值或单点值），得到控制能级；
2. 以全部控制能级为结点把 `[e_B,e_W]` 切成若干曝光段，每段有曝光宽度 Δe_i；
3. **初始码预算**按曝光宽度比例分配 255 个码间隔（最大余数法整数化），
   并对每条合同跨度按 `需要码差 D` 施加密度提升权重；
4. **合同下限 + 反馈修复**：累计预算构成分段线性映射 `F(e)`（结点码为整数、单调、
   端点恰为 0/255），`Q(e)=clamp(round(F(e)))`；实际量化整帧后，用**导出 PNG 的真实码**
   测量各标尺均值码差与像素对码差；未达标的合同按缺口给对应段追加预算，
   并从临界跨度之外的最肥段回收等量码，总额恒为 255；最多 24 轮；
5. 由结点反解每个码 c 的精确决策阈值 `thresholds[c]`
   （满足 `round(F(e))≥c` 的最小 e，即 `F(e)=c−0.5` 的反解），
   任何检查方无需运行本仓库代码，仅凭 `palette.json` 的 `thresholds` 即可复算每像素码；
6. 自检：阈值反算码与结点映射在全部 4608 像素上零不一致（`thresholdSelfMismatches=0`）。

### 2.3 实际分配结果（本次合同指纹 `122b86b5…5a76`）

结点表（`palette.json.knots`）：

| 曝光结点 e | 分配码 c | 说明 |
| ---: | ---: | --- |
| 0.000000 | 0 | 黑参考（14 暗行） |
| 0.002604 | 1 | R1 低探针区（x70–71）均值 |
| 0.661458 | 245 | R2 低探针 / 近边 x77 |
| 0.664062 | 250 | R1 高探针区（x76–77）均值 |
| 0.666667 | 255 | 白参考 ROI max / crest x76 |

两段 crest 小区间（各宽 0.002604）各得 5 个码预算，码密度 ≈1920 码/单位曝光
（主斜坡段 ≈370，均匀标定为 382.5）；因此近邻对 x76→x77 得到 **255→245（Δ码=10）**。

21 个原生等级的完整分配（全部严格有序、无一合并）：

| e | c | 样本数 | | e | c | 样本数 |
| ---: | ---: | ---: | | ---: | ---: | ---: |
| 0.000000 | 0 | 4264 | | 0.333333 | 123 | 16 |
| 0.005208 | 2 | 16 | | 0.375000 | 139 | 15 |
| 0.020833 | 8 | 15 | | 0.416667 | 154 | 17 |
| 0.046875 | 17 | 16 | | 0.458333 | 170 | 16 |
| 0.083333 | 31 | 17 | | 0.500000 | 185 | 16 |
| 0.125000 | 46 | 16 | | 0.541667 | 201 | 15 |
| 0.166667 | 62 | 15 | | 0.583333 | 216 | 17 |
| 0.208333 | 77 | 16 | | 0.619792 | 230 | 16 |
| 0.250000 | 93 | 17 | | 0.645833 | 239 | 16 |
| 0.291667 | 108 | 16 | | 0.661458 | 245 | 16 |
| | | | | 0.666667 | 255 | 40 |

## 3. 实际导出与验收结果

主交付图 `deliverables/shutter-study-gray8.png`：标准 8 位灰度 PNG（color type 0，
96×48，PIL/浏览器可直接打开），由上述 LUT 逐像素导出；自有 PNG 编解码器见
`quant/png.mjs`（零依赖，含 CRC 与全部反滤波）。

`node quant/studio.mjs verify`（退出码 0）与 `test/quant.test.mjs`（39/39 通过）确认：

| 验收项 | 合同要求 | 实测 | 状态 |
| --- | --- | --- | --- |
| R1 `R1-strip-contrast`（critical，狭亮条 vs 暗侧翼） | Δ码 ≥ 128 | **249**（低区均码 1 / 高区均码 250，Δe=0.6615） | **pass（硬门）** |
| R2 `R2-near-code-edge`（degradable，相邻近码亮边） | Δ码 ≥ 8 | **10**（x77=245 / x76=255） | **pass**（余量 2） |
| 近码亮边特征探针 | 排序保持且 Δ码 ≥ 6 | Δ码=10，顺序保持 | pass |
| 狭亮条特征 | 峰值 e≥0.6、核心码≥200、核心宽 ≤16 px | e=0.6667、核心码 255、核心宽 4 px | pass |
| 暗行特征 | ≥1 行全暗且码为 0 | 14 行（r0–13） | pass |
| 原曝光排序审计（全部 9072 个水平/垂直相邻对） | 逆序 0 | **逆序 0**；同码 8297（主要为暗背景） | pass |
| 21 个原生等级排序 | 码不逆序、不意外合并 | 21/21 严格有序且各自唯一码 | pass |
| PNG↔LUT↔源证据一致性 | 逐像素 | 0 不一致；f64 SHA-256 与 meta/palette 一致 | pass |
| 跨区可比性 | 单一全局 LUT | `thresholds` 复算 0 偏差，无区域重映射 | pass |

**基线对照（同一源、同一要求，写在 `acceptance.json.baselineComparison`）**：

- 均匀标定线性 LUT：R1 Δ码=253（过），但 R2 Δ码=**2 < 8**、近边探针 Δ码=2 < 6 →
  软标尺在该分配下会**降级**；
- 工作台朴素直出 `round(255e)`：白芯仅到码 170，R1 Δ码=169（过 128 但白参考未标定），
  R2 Δ码=**1**、近边 Δ码=1 → 降级更严重。

即：若采用“全图统一标定”，任务允许报告降级的 R2 恰好降级；本设计用全局单调的
码密度再分配把 R2 救回达标，同时不破坏任何跨区可比性与排序。验收策略在
`deriveVerdict()` 中固定：任一硬检查失败 → `rejected`；仅 degradable 标尺未达 →
`accepted-with-degradation` 并在报告中给出实测/要求/余量；全过 → `accepted`。
本次合同结论为 **accepted**。

## 4. 证据清单（`deliverables/`）

| 文件 | 内容 |
| --- | --- |
| `shutter-study-gray8.png` | **主交付：8 位灰度 96×48 成图**（SHA-256 见 manifest） |
| `shutter-study-uniform8.png` | 均匀标定基线导出（白参考→255 的单一线性 LUT），供对照 |
| `shutter-study-native8.png` | 工作台原生直出导出（`raster.gray` 的 `round(255e)`，即浏览器 Download PNG 对本帧的行为），作为原件 8 位亮度证据 |
| `source-linear.f64` | 引擎产出的原始 Float64LE 逐行线性曝光场（4608×8 B，36864 B） |
| `source-meta.json` | 场形状/dtype/SHA-256/捕获配置/所用引擎模块 |
| `clock.json` / `clock.csv` | 全部 48 行的开/关窗时间（ms）、readout order、mode、曝光时长——**原件时钟证据** |
| `palette.json` | 调色表：合同指纹、源/PNG 哈希、黑白锚、`knots`、256 个 `thresholds`、分段预算、实测约束 |
| `acceptance.json` | 完整验收报告：逐检查项、两标尺明细、特征探针、排序审计、21 级映射、基线对照、verdict |
| `SIGNOFF.md` | 人读签认书（含码分配表与绑定规则） |
| `manifest.json` | 全部产物字节数与 SHA-256、指纹、结论、重绑规则 |
| `rebind-demo.json` + `rebind-alt/` | 改参重绑演示的证据与新合同产物 |

## 5. 改白参考区域 / 改码差后，旧调色表为何不能签本次图

`quant/spec.mjs` 的 `contractFingerprint(spec)` 对**合同本体**做规范化 JSON
（键排序）后取 SHA-256，覆盖：`capture`、`whiteReference`（含区域坐标与统计量）、
`blackReference`、两块 `rulers`（含 `minCodeDelta` 与探针区）、`featureProbes`
（含近边码差）、`quantization` 与 `acceptance` 策略。`palette.json` 记录其所绑定的
`specFingerprint`；`studio verify` 第一步就重算当前 spec 指纹并比对：

- 一致才继续重建源、解码 PNG、逐像素核对与验收；
- 不一致直接以退出码 **3** 拒绝：`STALE PALETTE / CONTRACT MISMATCH`，
  提示必须用新 spec 重新 build。

已用 `quant/rebind-demo.mjs` 实证（记录在 `deliverables/rebind-demo.json`）：

1. 把白参考 ROI 从 row24 x76–77 改到 x75–76，并把 R2 码差 8→14、近边码差 6→10，
   新指纹 `3590fc4a…207d1` ≠ 旧指纹 `122b86b5…5a76`；
2. 用**旧** `deliverables/palette.json` 对**新** spec 执行 verify →
   `fingerprint-mismatch`（退出码 3），旧调色表被拒签；
3. 用新 spec 重新 build 到 `deliverables/rebind-alt/` 后 verify 通过
   （新指纹一致；R2 实测 Δ码=15 ≥14；近边 Δ码=15 ≥10）。

`test/quant.test.mjs` 中 “a changed white region or delta makes the old palette
fail verification” 以临时目录重复同一流程，纳入 `node --test` 常规运行。

## 6. 复现与自定义合同

```bash
# 全量测试（工作台原有 30 项 + 量化交付 9 项，共 39 项）
node --test --test-reporter=tap

# 按 canonical 合同构建并签认（写入 deliverables/）
node quant/studio.mjs build --spec quant/study-spec.json --out deliverables
# 独立复验（指纹 + 源哈希 + PNG↔LUT + 全部验收）
node quant/studio.mjs verify --spec quant/study-spec.json --dir deliverables
# 改参重绑演示
node quant/rebind-demo.mjs
# 或 npm run build:delivery / verify:delivery / rebind-demo / test

# 不依赖 Node 流水线的独立复验（PIL/numpy 直接读 PNG 与 f64，
# 并按同一规范化规则重算合同指纹；同样以退出码 3 报告旧调色表失配）
python3 quant/verify_artifacts.py --spec quant/study-spec.json --dir deliverables
python3 quant/verify_artifacts.py --spec quant/study-spec.rebind-demo.json --dir deliverables/rebind-alt
```

换用观测员自己的区域/码差时，复制 `quant/study-spec.json` 修改后传给 `--spec` 即可：
区域用 `{x0,y0,x1,y1}`（闭区间，x∈0..95，y∈0..47）；每块标尺给
`policy:"critical"|"degradable"`、`minCodeDelta`（1..255）与 low/high 探针区；
`whiteReference.statistic` 可取 `max|median|mean`。构建器会自动按合同分配码、
导出 PNG、保留 f64 与时钟证据并产出验收报告；新合同拥有新指纹，与旧调色表天然隔离。

## 7. 设计取舍的诚实声明

- 非均匀分配会在 crest 窄带制造略强于原始曝光比例的码梯度（这是码预算再分配的本意），
  但映射始终单调、全局唯一、阈值表公开，任何码都可经 `palette.thresholds/knots`
  反查到曝光区间；排序审计保证不产生任何曝光序倒置。
- 本次 canonical 合同下两块标尺均达标，因此 `manifest.degradableRulers=[]`；
  “允许降级”的策略路径由 `deriveVerdict` 单测、基线对照（均匀/朴素 LUT 下 R2 降级）
  以及收紧码差的重绑演示共同覆盖；当软标尺实测不足时报告将给出
  `status:"degraded"` 与实测/要求/余量，结论为 `accepted-with-degradation` 而非静默通过。
