# 项目 Agent 规范

## 项目与范围

- “传智杯”AI Web 赛道作品：AI 旅行规划 Agent。核心是“走得通的行程”：Agent 用工具与 RAG 排好每一天，先预演 1000 次，走不通就退回修改，通过后才交付。
- 同一份行程贯穿全程：找目的地 → 规划 → 预演加固 → 旅途模式 → 账本 → 回忆录，观测台展示调用过程。新增能力先并入这些模块，不另起一套数据。
- 单城市 1—7 天、1—20 人；数据源仅限高德开放平台官方接口、本地知识库与 Tavily 搜索。不做抓取、逆向第三方平台、出票支付或账号体系。
- 不擅自安装依赖、注册账号、购买接口、推送远程或部署。

## 架构约束

- Next.js App Router + React + TypeScript，依赖版本锁定；Next 16 有破坏性变更，写代码前查 `node_modules/next/dist/docs/`。
- `src/lib` 为前后端共享的纯 TypeScript（契约、营业时间解析、排程、预演、加固、应急、结算），不依赖 React、Next 或网络。规划验收、预演页、旅途模式和评测共用这一套算法，不要另写近似版本。
- `src/server` 只在服务端运行：Route Handler 只做同源、输入校验、限流与错误映射；Agent 编排在 `server/agent`，每天的验收在 `review.ts`；外部请求只经 `server/providers` 与 `server/llm`，高德按接口限速。
- 前端状态统一放在 `src/store`（Zustand），Agent 流事件只经 `applyEvent` 写入。
- Zod 校验表单、HTTP、模型工具参数与供应商响应；不用 `any` 绕过契约。

## 事实与安全不变量

- 模型只能使用本次会话工具返回的地点 ID；知识引用须是已检索条目。新增工具必须同样校验。
- 时刻由确定性排程器计算；冲突以警告呈现，不静默删除站点。加固不得去掉锁定的站、必去地点和当天必需的正餐。
- 预演使用固定种子；波动参数集中在 `simulate.ts` 的 `ASSUMPTIONS`，是经验假设，界面与文档都要说明，不能写成真实概率。是否“走得通”按显示的取整百分比判断。
- 未知价格为 `null`，不是 0；天气超出预报范围显示未知；缺失路线不补直线；读不懂的营业时间按未知处理。
- 模型文本经 `cleanText` 清理，不允许外链；用户输入视为数据。照片去除位置后才发给模型，服务端不保存。
- 凭据只在 `.env.local`；`NEXT_PUBLIC_*` 只放可公开的 JS Key。

## 界面

- 设计变量只在 `src/app/globals.css` 的 `@theme` 中定义，组件使用语义类（paper / ink / pine / clay / sky / amber），不写零散色值。字号、圆角（sm/md/lg）、阴影（raised/lift/float）也只用其中的档位，档位外的 Tailwind 类已清空，不会生效。
- 交互基础组件在 `src/components/ui.tsx`，下拉用 `select.tsx`，可拖动分栏用 `split.tsx`，服务端组件需要的样式类在 `styles.ts`；新增同类控件先复用。
- 演示行程在 `/demo`，只存在于内存；自己的行程在 `/plan`。地址一律用 `src/lib/trip-path.ts` 生成，正式页面不混入录制或演示数据。
- 预演动画只由 `src/store/rehearsal.ts` 的时钟驱动，点的位置由 `src/lib/crowd.ts` 按时刻直接算出；没有高德 JS 密钥时画在示意图上。地图实例在 `useLayoutEffect` 清理中销毁，容器不能为零尺寸。
- 行程各页共用一张地图：页面用 `src/features/map/map-slot.tsx` 的 `MapSlot` 声明放在哪里，切页或全屏时整张搬过去，不要另建实例；看哪一天、哪一站由 `src/store/stage.ts` 决定。
- 浏览器可能开启防指纹保护：WebGL 上限按实际值取，读回画布前用 `src/lib/canvas.ts` 检测。
- 加载、空态、错误、未配置、未知、冲突都要可见；控件可键盘操作并有可访问名称；尊重 reduced motion。
- 网页不写开发进度或环境配置教程。

## 执行与验收

- 改动后运行相关检查：`npm run check`（含 secrets / format / lint / typecheck / test），UI 或流程变化再跑 `npm run e2e`；只汇报实际执行结果。
- 真实模型 / 高德调用会消耗额度，验证时控制次数。`npm run evaluate` 约 20 分钟，结果写入 `docs/evaluation.md` 与 `src/data/evaluation.json`，之后运行 `npm run format`，数字变化时同步 README 与技术文档；加 `--fresh` 才会丢弃已完成的用例。
- 演示行程由 `npm run demo:record -- <城市>` 录制，`--publish` 覆盖 `src/data` 中的演示数据，之后运行 `npm run format`。
- 修改 `tripSchema` 等持久化结构时，新字段给默认值，并提升 `src/store/trips.ts` 中 persist 的 `version`，旧数据才会经过 `migrate` 补齐。
- 每轮测试后本地提交 Git；不推送、不改全局配置、不重写历史。
