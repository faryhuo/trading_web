# A 股市场热力图

Next.js App Router 版本，包含 server API routes 和 React UI。前端不再直接请求第三方接口，统一通过本项目 `/api/*` 调用服务端接口，避免浏览器 CORS 和第三方接口细节泄漏。

## 功能

- 市场筛选：A 股全图、上证 A 股、深证 A 股、沪深 300、中证 A500、创业板、科创板。
- 指标筛选：当日、昨日、近一周、近一月、今年来、近一年涨跌幅。
- 热力图：面积代表流通市值，颜色代表涨跌幅，红涨绿跌。
- 交互：悬停详情、双击跳转雪球 K 线、复盘时间点、左右方向键切换复盘、全屏、截图下载。
- 服务端接口：`/api/overview` 聚合行业结构、行情、市场统计；`/api/treemap`、`/api/stocklist`、`/api/realtime`、`/api/market-stats`、`/api/health` 提供单独接口。

## 数据来源

- 行业市值结构、历史指标、复盘快照：`https://52etf.site/api/*`
- 当日实时行情：`https://gateway.jrj.com/quot-dpyt/hq`
- 涨跌家数和成交额：`https://dq.10jqka.com.cn/fuyao/*`
- 当 JRJ 实时行情失败时，server 自动降级到 52ETF stocklist；不会切换到演示数据。

## 开发

```bash
npm install
npm run dev
```

## 构建和运行

```bash
npm run build
npm run start
```

## Docker

构建镜像：

```bash
docker build -t trading-web .
```

运行容器：

```bash
docker run --rm -p 3000:3000 trading-web
```

也可以使用 Docker Compose：

```bash
docker compose up --build
```

启动后访问 `http://localhost:3000`。

## 接口检查

```bash
npm run check:api
```

该命令会检查 52ETF 行业结构、52ETF stocklist、JRJ 实时行情、同花顺市场统计接口。
