# 接羔助手（lambing-app）

草原合作社冬春产羔季使用的离线优先移动应用。接羔员在没有信号的棚圈里用手机登记产羔、
管理初乳/补饲/寄养，回到有信号的地方一键同步到合作社后台。

- **技术栈**：React Native + Expo SDK 58 + Expo Router（文件路由在 `src/app/`）
- **本地存储**：`expo-sqlite`（原生用系统 SQLite，浏览器用 wa-sqlite/WASM + OPFS）
- **后台**：本地模拟服务（`src/server/mockServer.ts`），localStorage 持久化，可切换联网状态
- **浏览器预览**：`npm run web`，同一套代码在手机和浏览器运行

## 快速开始

```bash
npm install
npm run web            # 浏览器开发预览（自动启动在 http://localhost:8090 或下一个可用端口）
npm run android        # 安卓真机/模拟器（需 Expo Go 或开发构建）
npm run ios            # iOS（需 macOS）

npm test               # 18 项领域/服务端单元测试（Node 内置 test runner）
npm run test:e2e       # 29 项 Playwright 端到端测试（需先启动 web 服务）
npm run seed:stats     # 打印种子数据规模与规则自检结果
npm run typecheck      # TypeScript 严格模式检查
npx expo-doctor        # 依赖体检

npm run export:web     # 生产构建到 dist/
node scripts/serve-dist.mjs   # 带跨源隔离头预览生产构建
```

## 业务规则（阈值集中在 `src/domain/rules.ts`，可由合作社调整）

| 规则 | 默认值 | 实现位置 |
| --- | --- | --- |
| 出生体重低于阈值自动进补饲名单 | 5.0 斤 | `autoFeedingSelection` |
| 三羔胎中体重最弱一只自动进补饲 | — | `autoFeedingSelection` |
| 初乳红线：出生后须登记吃上初乳 | 2 小时 | `isColostrumOverdue` |
| 寄养母羊产羔日期窗口 | 前后各 1 天 | `isWithinFosterDateWindow` |
| 寄养母羊奶水量（同时哺乳上限） | 2 只 | `fosterEligibility` |
| 公羔断尾日龄 | 7 天 | `isDockingDue` |
| 公羔去势日龄 | 10 天 | `isCastrationDue` |
| 补饲跟进提醒间隔 | 6 小时 | `isFeedingFollowDue` |

其他硬性约束：

- **耳标号全社唯一**：母羊与羔羊共用查重（`repo.tagExists` 跨两张表），
  录入时即时校验；模拟后台推送时再次全量校验，冲突记录逐条拒收并进入同步页的问题清单。
- **胎数一致性**：登记页按胎数动态生成羔羊行，`validateLitterCount` 在保存前拦截数量不符。
- **留种标记仅母羔可打**：公羔按钮禁用，服务层 `toggleBreedingMark` 二次拦截。
- **寄养全程留痕**：每次换羊写一条 `foster_records`（from→to、目标母羊产羔时间、原因），
  羔羊详情页展示完整流转链。

## 数据规模（确定性种子）

`src/domain/seed.ts` 用 mulberry32 确定性随机生成一个完整接羔季：

- **3000 只母羊**、约 2770 条产羔记录、**4800+ 只羔羊**、70+ 条寄养流转
- 耳标号 `M00001…`（母羊）/ `G00001…`（羔羊），全局无重复
- 自动覆盖全部业务场景：低体重群、三羔最弱、初乳超时、留种母羔、待断尾/去势公羔、
  寄养羔、15% 的离线脏数据
- 同一种子（默认 `20261204`）每次生成结果完全一致，测试可复现

## 离线与同步模型

```
棚圈（无信号）                         合作社（有信号）
┌─────────────────────┐               ┌──────────────────────┐
│ 表单录入 → SQLite    │  dirty 标记   │  mockServer          │
│ 规则全部本地生效     │ ─── push ───▶ │  · 耳标唯一性校验     │
│（查重/补饲/寄养资格）│ ◀── pull ──── │  · LWW 最后写入胜出   │
└─────────────────────┘   批量合并     │  · 冲突明细逐条返回   │
                                      └──────────────────────┘
```

- 所有写操作落 SQLite 并标 `sync_state='dirty'`，断网不影响任何登记。
- 同步页可手动切换"有信号/无信号"，离线时同步按钮禁用。
- 推送采用批量读 + 单事务写，避免几千条记录把 wa-sqlite 的 Worker 消息队列打满。
- 冲突记录保持 `dirty` 并写入 `sync_issues`，修正耳标后下次同步自动重推。

## 目录结构

```
src/
├── app/                    # Expo Router 路由（页面）
│   ├── (tabs)/             # 底部 Tab：提醒 / 登记 / 羔羊 / 同步
│   ├── lamb/[id].tsx       # 羔羊档案（初乳、补饲、留种、断尾去势、寄养入口）
│   ├── lambing/[id].tsx    # 产羔记录（胎数核对、同胎羔羊）
│   └── foster/[id].tsx     # 寄养登记（资格实时校验）
├── domain/                 # 纯函数业务规则（无 RN/SQLite 依赖，可单测）
│   ├── rules.ts            # 阈值配置
│   ├── engine.ts           # 规则引擎
│   ├── types.ts            # 领域模型
│   └── seed.ts             # 种子数据生成器
├── db/                     # SQLite 连接、表结构、行映射、仓储
├── server/                 # 模拟后台 + 同步引擎
├── state/                  # DataProvider 引导层、应用服务（事务编排）
└── components/             # 主题与通用组件
tests/
├── engine.test.ts          # 规则引擎单测（12 项）
├── mockServer.test.ts      # 模拟后台单测（6 项）
├── e2e.smoke.mjs           # 冒烟 E2E（15 项）
├── e2e.flow.mjs            # 离线登记→寄养→上线推送闭环（14 项）
└── ts-loader.mjs           # Node 跑 TS 测试用的 ESM loader
```

## 浏览器环境的两个必要配置

wa-sqlite 的 Worker 依赖 `SharedArrayBuffer`，要求页面处于**跨源隔离**状态：

1. `metro.config.js` 注册 `wasm` 资源扩展名；
2. 开发服务器与生产主机都必须返回以下响应头（已在 `metro.config.js` 和
   `scripts/serve-dist.mjs` 中配置；Expo Router 的根 HTML 走独立中间件，
   因此通过包装 `http.createServer` 统一注入）：

```
Cross-Origin-Embedder-Policy: credentialless
Cross-Origin-Opener-Policy: same-origin
```

部署到 nginx 等平台时需在主机侧配置同样的头。
