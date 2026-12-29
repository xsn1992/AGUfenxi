# A股收盘量化复盘引擎（GitHub Actions 免费每日推送）

基于同花顺扶摇 Financial-API 的 A股收盘后量化分析与钉钉自动推送系统。每个工作日 **北京时间 18:00（UTC 10:00）** 自动完成：

1. 拉取八大核心指数、同花顺行业板块、热点概念题材指数、涨跌停/炸板明细/连板天梯、个股异动原因与龙虎榜实时数据
2. 渲染五张 2400px 超清 PNG 图表并提交至 `daily-charts/`（图中个股名称后两位自动脱敏打码 `**`）：
   - 图 1：`收盘总览图`（情绪表盘 + 成交涨跌停 + 8 大指数走势 + 领涨/回避板块）
   - 图 2：`市场综合情绪拆解与近 8 个交易日连板天梯`（五维情绪 + 连板高度堆叠计数 + 炸板回落风险 + 明日三情景）
   - 图 3：`行业板块五维量化评分`（TOP 10 五维构成条形图 + 脱敏关注个股锚点 + 弱势回避 TOP 4）
   - 图 4：`概念题材热度与炸板大面监控`（同花顺概念 TOP 8 + 炸板池与“大面率”预警 + 异动催化热词 TOP 6）
   - 图 5：`顶底量化定位与阶梯仓位分布`（上证通道锚点 + 5 档买卖仓位图 + 八大指数顶底矩阵）
3. 自动通过国内友好的 **jsDelivr 多线路 CDN**（`cdn.jsdelivr.net` → `fastly.jsdelivr.net` → `gcore.jsdelivr.net`）预热缓存后嵌入钉钉消息，避免 `raw.githubusercontent.com` 在国内加载转圈
4. 生成 500 字精炼复盘报告并推送钉钉机器人（默认关键词 `收评`，无需加签）

## 四步启用（完全免费，无需服务器）

1. **同步到 GitHub 公开仓库（Public）**（公开库才能让 jsDelivr CDN 直接加速图片供钉钉加载）。
2. **配置 Secrets**：打开仓库 `Settings` → `Secrets and variables` → `Actions` → `New repository secret`，添加：
   - `FUYAO_API_KEY`（必填）：你的扶摇 Financial-API 密钥
   - `DINGTALK_WEBHOOK_URL`（必填）：钉钉自定义机器人完整 Webhook 地址
   - `GEMINI_API_KEY`（选填）：填入后启用 AI 深度复盘润色
   - `DINGTALK_KEYWORD`（选填）：默认 `收评`
   - `IMAGE_CDN_HOST`（选填）：自定义 jsDelivr 镜像域名，例如 `fastly.jsdelivr.net`
   - `CUSTOM_IMAGE_BASE_URL`（选填）：如你有自己的国内图床/OSS/COS HTTPS 前缀，可在此填入以获得极速加载
3. **开启写权限**：打开 `Settings` → `Actions` → `General` → `Workflow permissions`，勾选 **Read and write permissions** 并保存。
4. **首次测试**：打开顶部 `Actions` 标签页 → 选中 `Daily A-Share Post-Market Push (18:00 CST)` → 点击右侧 **Run workflow** 手动触发一次，确认钉钉群收到五张清晰图片与复盘文章。

> 安全提示：`.data/` 与 `.env` 已加入 `.gitignore`，切勿把真实密钥写进代码文件。
