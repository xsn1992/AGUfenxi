# A股收盘量化复盘引擎（GitHub Actions 免费每日推送）

基于同花顺扶摇 Financial-API 的 A股收盘后量化分析与钉钉自动推送系统。每个工作日 **北京时间 18:00（UTC 10:00）** 自动完成：

1. 拉取八大核心指数、同花顺行业板块、涨跌停/炸板/连板天梯与龙虎榜实时数据
2. 渲染两张 1200px 高清 PNG 图表（`收盘总览图` + `市场综合情绪拆解图`）并提交至 `daily-charts/`
3. 生成 500 字精炼复盘报告（配置 `GEMINI_API_KEY` 时启用 AI 深度润色，未配置时自动使用量化规则引擎）
4. 通过钉钉机器人 Webhook 推送带双图与关键词 `收评` 的 Markdown 日报（无需加签）

## 四步启用（完全免费，无需服务器）

1. **同步到 GitHub 公开仓库**（公开库才能让 `raw.githubusercontent.com` 图片链接被钉钉直接加载，且 GitHub Actions 无限免费）。
2. **配置 Secrets**：打开仓库 `Settings` → `Secrets and variables` → `Actions` → `New repository secret`，添加：
   - `FUYAO_API_KEY`（必填）：你的扶摇 Financial-API 密钥
   - `DINGTALK_WEBHOOK_URL`（必填）：钉钉自定义机器人完整 Webhook 地址
   - `GEMINI_API_KEY`（选填）：填入后启用 AI 深度复盘润色
   - `DINGTALK_KEYWORD`（选填）：默认 `收评`
3. **开启写权限**：打开 `Settings` → `Actions` → `General` → `Workflow permissions`，勾选 **Read and write permissions** 并保存（用于自动提交每天更新的双图）。
4. **首次测试**：打开顶部 `Actions` 标签页 → 选中 `Daily A-Share Post-Market Push (18:00 CST)` → 点击右侧 **Run workflow** 手动触发一次，确认钉钉群收到双图与复盘文章。

> 之后每个工作日北京时间 18:00 左右将自动运行（GitHub 定时任务偶有几分钟排队延迟属于正常现象）。
> 安全提示：`.data/` 与 `.env` 已加入 `.gitignore`，切勿把真实密钥写进代码文件。
