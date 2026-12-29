# IP 查询页

一个纯静态的 IP 情报查询页面：输入 IPv4 / IPv6 / 域名 / ASN，浏览器直接调用
[ipx.al](https://ipx.al) 的公开 API，把健康分、原生性、网络类型、风险维度、多源定位、
DNSBL、暴露面、路由历史画成可读的图表。

> 原部署站点已下线，本仓库作为静态前端源码归档保留。

- 无构建步骤：`site/` 是可直接部署的静态文件
- 运行时资源全部本地自带（ECharts 6.1.0、Lucide 图标、SVG 国旗），不依赖外部 CDN
- 无后端：查询请求由浏览器直发 `https://ipx.al`，源站只托管静态文件
- 无追踪：页面不加载分析脚本；最近查询只写浏览器 localStorage

## 目录

```
site/                      部署到站点根目录的内容
  index.html
  favicon.svg
  assets/app.js            全部逻辑（渲染、图表、交互）
  assets/style.css         设计令牌 + 组件样式 + 响应式
  assets/theme.js          首屏前应用深浅色，避免闪白
  assets/fonts/            JetBrains Mono（OFL-1.1，附许可证）
deploy/
  ip-query.conf            nginx server 块示例
  headers.inc              安全响应头（被每个 location include）
deploy.sh                  把 site/ 同步到源站并 reload nginx
```

## 部署

```bash
# 按需用环境变量覆盖 SITE_DIR / CONF_DIR / NGINX_RELOAD / NGINX_TEST
./deploy.sh
```

默认值见 `deploy.sh`。`deploy/ip-query.conf` 中的 `server_name`、证书路径、日志路径
以及 `headers.inc` 路径需要按实际环境调整；启用 HTTPS 的示例写在配置文件注释里。

## 改完静态资源必须做的事

`index.html` 里的资源都带 `?v=N`。若部署在 CDN 后且对 `/assets/` 设置了长缓存，
**每次改 `app.js` / `style.css` / `theme.js` / `viz.js` 都要把 `v` 加一**，否则线上仍会拿到旧文件：

```bash
sed -i 's/?v=38/?v=39/g' site/index.html
```

## 数据源与字段

| 接口 | 用途 |
| --- | --- |
| `GET /api/report/{ip\|domain\|self}` | 主报告：健康分、类型、原生性、风险、定位、DNSBL、暴露面 |
| `GET /api/asn/{n}` | ASN 概览：前缀数、上下游、人类流量、风险库 |
| `GET /api/neighbors/{ipv4}` | 同 /24 采样反向解析（IPv6 返回 `supported:false`） |

`/api/report/self` 是 `no-store`，其余报告在边缘缓存约 10 分钟。
`/api/report/AS13335` 这种写法**不可用**（返回 404），ASN 必须走 `/api/asn/`。

## 可视化清单

| 图表 | 数据来源 | 说明 |
| --- | --- | --- |
| 健康分圆环 | `health.score` / `health.ceiling` | 分档配色，A+ ≥85 / A ≥70 / B ≥50 / C ≥30 |
| 扣分瀑布 | `health.items` 的负数项 | 类型上限 → 每笔扣分 → 最终分；悬停高亮对应明细行 |
| 风险点阵 | `categories[].checks[]` | 每个维度一圈，命中红 / 干净绿 / 未检测虚线；点击高亮下方卡片 |
| 人类流量量尺 | `network.humanPct` | 0–100 刻度，带 Cloudflare Radar 日期 |
| 多源定位一致性 | `sources[].country` | 与使用国逐条比对，✓ / ≠ |
| DNSBL 矩阵 | `dnsbl.list[]` | 13 格：命中 / 干净 / 查询失败 |
| 路由时间线 | `routing.originHistory[]` | 按真实起止日期定位，最多画最近 18 段 |
| 端口面板 | `exposure.ports[]` | 常见端口标注服务名 |
| 同网段邻居点阵 | `/api/neighbors/{ip}` | 每格一个采样地址，有 PTR 或类型判定才上色 |


## 图标 / 国旗 / 图表库

| 目录 | 内容 | 许可 |
| --- | --- | --- |
| `assets/flags/` | flag-icons 4x3 SVG 国旗（278 面，Windows 上 emoji 国旗不渲染，所以自托管 SVG） | MIT |
| `assets/icons/` | Lucide 图标 47 个 + `sprite.svg`（雪碧图，`<use href="#i-name">`） | ISC |
| `assets/vendor/echarts.min.js` | Apache ECharts 6.1.0，交互图表（雷达/仪表/环形/时间线/关系图） | Apache-2.0 |
| `assets/viz.js` | 图表层：统一主题取色、统一 tooltip、主题切换重绘 | 本仓库 MIT |


## 视觉层（v38 · Signal Console）

- 健康分决定 `--grade` 主色：圆环、标题强调、圆环辉光、吸附条、KPI 顶部色条全跟着变
- 首屏：网格底纹 + 顶部光晕、命令条式搜索框、`查我的 IP` 与示例查询同一行
- 结果区：顶部吸附摘要条（滚动时始终可见 IP/类型/分数）+ 6 个 KPI 磁贴 + 图表卡片
- 卡片入场 340ms `cubic-bezier(.23,1,.32,1)` 错峰浮现，`prefers-reduced-motion` 下关闭
- 页脚免责声明、首屏说明与所有 ipx.al 外链已移除

## 交互与可访问性

- 输入框回车提交；`?q=...` 可分享、可刷新复现；非法输入就地报错并可重新查询
- 所有折叠块用原生 `<details>`，键盘可达
- 复制 IP、复制 JSON；深浅色跟随系统，可手动覆盖并记忆
- 颜色之外始终有文字（命中/未命中/未检测），不单靠颜色传达状态
- `prefers-reduced-motion` 下关掉动画与滚动过渡
- 窄屏（≤640px）表格转为逐行卡片，避免横向滚动

## 字体

`assets/fonts/` 是 JetBrains Mono 的 Regular / Medium / SemiBold / Bold，
许可证见 `assets/fonts/JetBrainsMono-OFL.txt`（SIL Open Font License 1.1）。
正文使用系统字体栈，不额外加载中文字体。

## 许可

页面代码以 MIT 许可发布；ipx.al 的数据与评分口径归其作者所有，页面只做展示，
评分方法与数据源见 <https://ipx.al/about>。
