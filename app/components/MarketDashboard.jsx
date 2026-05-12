'use client';

import { forwardRef, memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as d3 from 'd3';

const REFRESH_INTERVAL = 30000;

const markets = [
  { name: 'A股全图', value: 'all', code: 'ALL' },
  { name: '上证A股', value: 'sse', code: 'SSE' },
  { name: '深证A股', value: 'szse', code: 'SZSE' },
  { name: '沪深300', value: 'hs300', code: '300' },
  { name: '中证A500', value: 'zza500', code: 'A500' },
  { name: '创业板', value: 'cyb', code: 'CYB' },
  { name: '科创板', value: 'kcb', code: 'STAR' },
];

const metrics = [
  { name: '当日涨跌幅', value: '1' },
  { name: '昨日涨跌幅', value: '2' },
  { name: '近一周涨跌', value: '3' },
  { name: '近一月涨跌', value: '4' },
  { name: '今年来涨跌', value: '6' },
  { name: '近一年涨跌', value: '5' },
];

const reviewTimes = ['09:30', '10:00', '10:30', '11:00', '11:30', '13:30', '14:00', '14:30', '15:00'];
const legend = [-4, -3, -2, -1, 0, 1, 2, 3, 4].map((value) => ({
  label: value > 0 ? `+${value}%` : `${value}%`,
  color: colorForRate(value),
}));

const fallbackIndexes = [
  { name: '上证指数', price: 0, rate: 0 },
  { name: '深证成指', price: 0, rate: 0 },
  { name: '创业板指', price: 0, rate: 0 },
  { name: '中证全指', price: 0, rate: 0 },
  { name: '上证50', price: 0, rate: 0 },
  { name: '沪深300', price: 0, rate: 0 },
  { name: '中证500', price: 0, rate: 0 },
];

export default function MarketDashboard() {
  const [market, setMarket] = useState('all');
  const [metric, setMetric] = useState('1');
  const [reviewTime, setReviewTime] = useState('');
  const [selectedSectors, setSelectedSectors] = useState([]);
  const [payload, setPayload] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [clock, setClock] = useState('');
  const [dimensions, setDimensions] = useState({ width: 1200, height: 720 });
  const [tooltip, setTooltip] = useState({ visible: false, x: 0, y: 0, node: null });
  const [fullscreen, setFullscreen] = useState(false);
  const dashboardRef = useRef(null);
  const chartWrapRef = useRef(null);
  const svgRef = useRef(null);
  const latestPayloadRef = useRef(null);

  const activeMarket = markets.find((item) => item.value === market);
  const activeMetric = metrics.find((item) => item.value === metric);
  const realtimeMode = metric === '1' && !reviewTime;

  useEffect(() => {
    const syncClock = () => {
      setClock(
        new Intl.DateTimeFormat('zh-CN', {
          month: '2-digit',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hour12: false,
        }).format(new Date()),
      );
    };

    syncClock();
    const timer = window.setInterval(syncClock, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const measureDashboard = useCallback(() => {
    const element = chartWrapRef.current;
    if (!element) return;

    const rect = element.getBoundingClientRect();
    const next = {
      width: Math.max(360, Math.floor(rect.width)),
      height: Math.max(320, Math.floor(rect.height)),
    };

    setDimensions((current) => (current.width === next.width && current.height === next.height ? current : next));
  }, []);

  useEffect(() => {
    measureDashboard();
    const observer = new ResizeObserver(resize);
    if (dashboardRef.current) observer.observe(dashboardRef.current);
    if (chartWrapRef.current) observer.observe(chartWrapRef.current);

    let frame = 0;
    function resize() {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(measureDashboard);
    }

    window.addEventListener('resize', resize, { passive: true });
    window.addEventListener('orientationchange', resize, { passive: true });

    return () => {
      window.cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener('resize', resize);
      window.removeEventListener('orientationchange', resize);
    };
  }, [measureDashboard]);

  useEffect(() => {
    const frame = window.requestAnimationFrame(measureDashboard);
    return () => window.cancelAnimationFrame(frame);
  }, [selectedSectors, market, metric, reviewTime, payload, fullscreen, measureDashboard]);

  useEffect(() => {
    if (metric !== '1' && reviewTime) setReviewTime('');
  }, [metric, reviewTime]);

  useEffect(() => {
    const onFullscreenChange = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, []);

  useEffect(() => {
    const onKeydown = (event) => {
      if (metric !== '1' || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
      const current = reviewTime ? reviewTimes.indexOf(reviewTime) : reviewTimes.length - 1;
      const next = event.key === 'ArrowLeft' ? Math.max(0, current - 1) : Math.min(reviewTimes.length - 1, current + 1);
      setReviewTime(reviewTimes[next]);
    };

    window.addEventListener('keydown', onKeydown);
    return () => window.removeEventListener('keydown', onKeydown);
  }, [metric, reviewTime]);

  useEffect(() => {
    const controller = new AbortController();
    let refreshTimer;

    async function load() {
      if (document.hidden && latestPayloadRef.current) return;
      setLoading(true);
      setError('');

      const params = new URLSearchParams({ market, selectStr: metric });
      if (metric === '1' && reviewTime) params.set('time', reviewTime.replace(':', ''));

      try {
        const response = await fetch(`/api/overview?${params.toString()}`, {
          signal: controller.signal,
          cache: 'no-store',
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data?.error || `HTTP ${response.status}`);

        latestPayloadRef.current = data;
        setPayload(data);
      } catch (err) {
        if (err.name === 'AbortError') return;
        setError(`真实数据接口请求失败：${err.message}`);
        if (latestPayloadRef.current) setPayload(latestPayloadRef.current);
      } finally {
        setLoading(false);
        if (metric === '1' && !reviewTime) {
          refreshTimer = window.setTimeout(load, REFRESH_INTERVAL);
        }
      }
    }

    load();
    return () => {
      controller.abort();
      window.clearTimeout(refreshTimer);
    };
  }, [market, metric, reviewTime]);

  const treeData = useMemo(() => {
    if (!payload?.tree) return { name: 'A 股市场', children: [] };
    return {
      name: activeMarket?.name || 'A 股市场',
      children: enhanceTree(parseTree(payload.tree), payload.quotes || {}),
    };
  }, [payload, activeMarket]);

  const sectorOptions = useMemo(
    () =>
      (treeData.children || [])
        .map((item) => ({
          code: item.code,
          name: item.name,
          value: sumLeafScale(item),
        }))
        .sort((a, b) => b.value - a.value),
    [treeData],
  );

  useEffect(() => {
    setSelectedSectors((current) => current.filter((code) => sectorOptions.some((item) => item.code === code)));
  }, [sectorOptions]);

  const filteredTreeData = useMemo(() => {
    if (!selectedSectors.length) return treeData;
    const selected = new Set(selectedSectors);
    return {
      ...treeData,
      children: (treeData.children || []).filter((item) => selected.has(item.code)),
    };
  }, [treeData, selectedSectors]);

  const nodes = useMemo(() => {
    const hierarchy = d3
      .hierarchy(filteredTreeData)
      .sum((node) => {
        if (node.children?.length) return 0;
        const scale = Number(node.scale) || 1;
        return Math.pow(scale, 0.82);
      })
      .sort((a, b) => b.value - a.value);

    return d3
      .treemap()
      .size([dimensions.width, dimensions.height])
      .paddingOuter(3)
      .paddingInner((node) => (node.depth >= 2 ? 1.5 : 3))
      .paddingTop((node) => {
        if (node.depth === 1) return 21;
        if (node.depth === 2) return 17;
        return 0;
      })
      .round(true)(hierarchy)
      .descendants()
      .filter((node) => node.depth > 0 && node.x1 > node.x0 && node.y1 > node.y0)
      .map((node, index) => ({ ...node, id: `${node.data.code || node.data.name}-${index}` }));
  }, [filteredTreeData, dimensions]);

  const groupNodes = useMemo(
    () =>
      nodes.filter((node) => {
        if (!node.children) return false;
        const width = node.x1 - node.x0;
        const height = node.y1 - node.y0;
        if (node.depth === 1) return width > 90 && height > 34;
        if (node.depth === 2) return width > 66 && height > 42;
        return false;
      }),
    [nodes],
  );
  const leafNodes = useMemo(() => nodes.filter((node) => !node.children), [nodes]);

  const computedStats = useMemo(() => {
    const leaves = leafNodes.map((node) => node.data);
    const up = leaves.filter((item) => item.rate > 0).length;
    const down = leaves.filter((item) => item.rate < 0).length;
    const flat = leaves.length - up - down;
    return { up, down, flat };
  }, [leafNodes]);

  const zoomResetKey = `${market}|${metric}|${reviewTime}|${selectedSectors.join(',')}`;

  const displayStats = {
    up: payload?.stats?.up ?? computedStats.up,
    down: payload?.stats?.down ?? computedStats.down,
    flat: payload?.stats?.flat ?? computedStats.flat,
    turnover: payload?.stats?.turnover ?? 0,
    turnoverChange: payload?.stats?.turnoverChange ?? 0,
  };

  const showTooltip = useCallback((event, node) => {
    const rect = chartWrapRef.current.getBoundingClientRect();
    const localX = Number.isFinite(event.clientX) ? event.clientX - rect.left : (node.x0 + node.x1) / 2;
    const localY = Number.isFinite(event.clientY) ? event.clientY - rect.top : (node.y0 + node.y1) / 2;
    const panelWidth = node.children ? 350 : 260;
    const panelHeight = node.children ? 600 : 132;

    setTooltip({
      visible: true,
      node,
      x: Math.min(Math.max(12, rect.width - panelWidth - 12), Math.max(12, localX + 14)),
      y: Math.min(Math.max(12, rect.height - panelHeight - 12), Math.max(12, localY + 14)),
    });
  }, []);

  const hideTooltip = useCallback(() => {
    setTooltip((value) => (value.visible ? { ...value, visible: false } : value));
  }, []);

  const openKline = useCallback((node) => {
    const [num, exchange] = String(node.data.code || '').split('.');
    if (!num || !exchange) return;
    window.open(`https://xueqiu.com/S/${exchange}${num}`, '_blank', 'noopener,noreferrer');
  }, []);

  const toggleSector = useCallback((code) => {
    setSelectedSectors((current) => (current.includes(code) ? current.filter((item) => item !== code) : [...current, code]));
  }, []);

  async function toggleFullscreen() {
    if (!document.fullscreenElement) {
      await document.documentElement.requestFullscreen?.();
    } else {
      await document.exitFullscreen?.();
    }
  }

  function downloadSnapshot() {
    if (!svgRef.current) return;
    const svg = svgRef.current.cloneNode(true);
    svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    svg.setAttribute('width', dimensions.width);
    svg.setAttribute('height', dimensions.height);

    const style = document.createElementNS('http://www.w3.org/2000/svg', 'style');
    style.textContent = '.stock-node text{fill:#fff;font:700 13px sans-serif}.rate-label{font:600 12px sans-serif}.group-node text{fill:#d8e2ef;font:700 13px sans-serif}.group-node rect{fill:rgba(15,23,42,.22);stroke:rgba(226,232,240,.18)}.group-boundary{fill:none;stroke:#111;stroke-width:1.4}.group-boundary.depth-1{stroke:#f4d61f;stroke-width:2.2}';
    svg.insertBefore(style, svg.firstChild);

    const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml;charset=utf-8' }));
    const image = new Image();
    image.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = dimensions.width;
      canvas.height = dimensions.height;
      const context = canvas.getContext('2d');
      context.fillStyle = '#0b1020';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0);
      URL.revokeObjectURL(url);

      const link = document.createElement('a');
      link.download = `A股热力图-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.png`;
      link.href = canvas.toDataURL('image/png');
      link.click();
    };
    image.onerror = () => URL.revokeObjectURL(url);
    image.src = url;
  }

  return (
    <main ref={dashboardRef} className={`app-shell ${fullscreen ? 'fullscreen' : ''}`}>
      <aside className="side-panel">
        <section className="brand-card">
          <div>
            <p className="eyebrow">Next Market Cloud</p>
            <h1>A 股热力图</h1>
          </div>
          <button className="icon-button" type="button" onClick={toggleFullscreen}>
            {fullscreen ? '退出' : '全屏'}
          </button>
        </section>

        <section className="panel-section">
          <h2>市场范围</h2>
          {markets.map((item) => (
            <button
              key={item.value}
              className={`market-button ${market === item.value ? 'active' : ''}`}
              type="button"
              onClick={() => {
                setMarket(item.value);
                setSelectedSectors([]);
              }}
            >
              <span>{item.name}</span>
              <small>{item.code}</small>
            </button>
          ))}
        </section>

        <section className="panel-section">
          <div className="section-title-row">
            <h2>板块筛选</h2>
            <button type="button" onClick={() => setSelectedSectors([])} disabled={!selectedSectors.length}>
              清空
            </button>
          </div>
          <div className="sector-list">
            <button
              className={`sector-button ${selectedSectors.length === 0 ? 'active' : ''}`}
              type="button"
              onClick={() => setSelectedSectors([])}
            >
              <span>全部板块</span>
              <small>{sectorOptions.length}</small>
            </button>
            {sectorOptions.map((item) => (
              <button
                key={item.code}
                className={`sector-button ${selectedSectors.includes(item.code) ? 'active' : ''}`}
                type="button"
                onClick={() => toggleSector(item.code)}
              >
                <span>{item.name}</span>
                <small>{formatScale(item.value)}</small>
              </button>
            ))}
          </div>
        </section>

        <section className="panel-section">
          <h2>指标</h2>
          <select className="metric-select" value={metric} onChange={(event) => setMetric(event.target.value)}>
            {metrics.map((item) => (
              <option key={item.value} value={item.value}>
                {item.name}
              </option>
            ))}
          </select>
        </section>

        <section className="stats-card">
          <Stat label="上涨" value={displayStats.up} tone="rise" />
          <Stat label="平盘" value={displayStats.flat} />
          <Stat label="下跌" value={displayStats.down} tone="fall" />
          <Stat label="成交额" value={formatMoney(displayStats.turnover)} />
          <Stat label="较昨日" value={formatSignedMoney(displayStats.turnoverChange)} tone={displayStats.turnoverChange > 0 ? 'rise' : displayStats.turnoverChange < 0 ? 'fall' : ''} />
        </section>

        <section className="panel-section actions">
          <button className="primary-button" type="button" onClick={downloadSnapshot}>
            截图下载
          </button>
          <button className="ghost-button" type="button" onClick={() => window.location.reload()}>
            刷新页面
          </button>
        </section>

        <section className="hint-card">
          <strong>服务端接口</strong>
          <p>UI 只请求本项目 `/api/overview`，第三方行情由 Next.js server 代理。</p>
          <p>JRJ 实时失败时自动降级到 52ETF stocklist，不再切演示数据。</p>
          <p>双击色块打开雪球 K 线，左右方向键切换复盘。</p>
        </section>
      </aside>

      <section className="workspace">
        <header className="topbar">
          <div className="topbar-title">
            <span className="topbar-label">实时概览</span>
            <h2>
              {activeMarket?.name} · {activeMetric?.name}
              {selectedSectors.length ? <span className="title-filter">已选 {selectedSectors.length} 个板块</span> : null}
            </h2>
          </div>
          <div className="topbar-meta">
            <span className={`status-dot ${loading ? 'busy' : 'live'}`} />
            <span>{loading ? '更新中' : '已同步'}</span>
            <span>{payload?.source || (realtimeMode ? '服务端实时接口' : '服务端历史接口')}</span>
            <time>{clock}</time>
          </div>
        </header>

        <IndexStrip indexes={payload?.indexes?.length ? payload.indexes : fallbackIndexes} />

        <section className="chart-wrap" onMouseLeave={() => setTooltip((value) => ({ ...value, visible: false }))}>
          <div ref={chartWrapRef} className="heatmap-pane">
            {(error || payload?.notice || payload?.statsError || payload?.indexesError) && (
              <div className={`notice ${error ? '' : 'soft'}`}>
                {error || payload?.notice || (payload?.statsError ? `市场统计接口暂不可用：${payload.statsError}` : `指数接口暂不可用：${payload?.indexesError}`)}
              </div>
            )}

            <TreemapSvg
              ref={svgRef}
              dimensions={dimensions}
              groupNodes={groupNodes}
              leafNodes={leafNodes}
              onShowTooltip={showTooltip}
              onHideTooltip={hideTooltip}
              onOpenKline={openKline}
              resetZoomKey={zoomResetKey}
            />

            {tooltip.visible && tooltip.node && (
              <TooltipPanel tooltip={tooltip} />
            )}
          </div>
        </section>

        <footer className="review-bar">
          <div className="timeline">
            <span>当日复盘</span>
            {reviewTimes.map((time) => (
              <button
                key={time}
                type="button"
                className={reviewTime === time ? 'active' : ''}
                disabled={metric !== '1'}
                onClick={() => setReviewTime((value) => (value === time ? '' : time))}
              >
                {time}
              </button>
            ))}
          </div>
          <div className="legend" aria-label="涨跌颜色图例">
            {legend.map((item) => (
              <span key={item.label} style={{ background: item.color }}>
                {item.label}
              </span>
            ))}
          </div>
        </footer>
      </section>
    </main>
  );
}

const TreemapSvg = memo(forwardRef(function TreemapSvg({ dimensions, groupNodes, leafNodes, onShowTooltip, onHideTooltip, onOpenKline, resetZoomKey }, ref) {
  const svgElementRef = useRef(null);
  const zoomLayerRef = useRef(null);
  const zoomBehaviorRef = useRef(null);

  const setSvgRefs = useCallback(
    (node) => {
      svgElementRef.current = node;
      if (typeof ref === 'function') {
        ref(node);
      } else if (ref) {
        ref.current = node;
      }
    },
    [ref],
  );

  useEffect(() => {
    if (!svgElementRef.current || !zoomLayerRef.current) return undefined;

    const svg = d3.select(svgElementRef.current);
    const zoomLayer = d3.select(zoomLayerRef.current);
    const zoomBehavior = d3
      .zoom()
      .scaleExtent([1, 8])
      .extent([
        [0, 0],
        [dimensions.width, dimensions.height],
      ])
      .translateExtent([
        [0, 0],
        [dimensions.width, dimensions.height],
      ])
      .filter((event) => {
        if (event.type === 'dblclick') return false;
        if (event.type === 'mousedown') return event.button === 0 && !event.ctrlKey;
        return !event.ctrlKey || event.type === 'wheel';
      })
      .on('start', () => {
        svg.classed('is-zooming', true);
        onHideTooltip();
      })
      .on('zoom', (event) => {
        zoomLayer.attr('transform', event.transform.toString());
        svg.classed('is-zoomed', event.transform.k > 1.01);
      })
      .on('end', () => {
        svg.classed('is-zooming', false);
      });

    zoomBehaviorRef.current = zoomBehavior;
    svg.call(zoomBehavior).on('dblclick.zoom', null);

    return () => {
      svg.on('.zoom', null);
      zoomBehaviorRef.current = null;
    };
  }, [dimensions, onHideTooltip]);

  useEffect(() => {
    if (!svgElementRef.current || !zoomBehaviorRef.current) return;
    d3.select(svgElementRef.current).call(zoomBehaviorRef.current.transform, d3.zoomIdentity);
  }, [resetZoomKey]);

  return (
    <svg ref={setSvgRefs} className="treemap" viewBox={`0 0 ${dimensions.width} ${dimensions.height}`} role="img" aria-label="A 股热力图">
      <g ref={zoomLayerRef} className="treemap-zoom-layer">
        {groupNodes.map((node) => (
          <g
            key={node.id}
            className="group-node"
            tabIndex="0"
            onMouseEnter={(event) => onShowTooltip(event, node)}
            onFocus={(event) => onShowTooltip(event, node)}
          >
            <rect
              x={node.x0}
              y={node.y0}
              width={node.x1 - node.x0}
              height={node.y1 - node.y0}
              rx="0"
              fill="#050505"
              stroke="#141414"
              strokeOpacity={1}
            />
          </g>
        ))}

        {leafNodes.map((node) => {
          const width = node.x1 - node.x0;
          const height = node.y1 - node.y0;
          const label = textPlan(node.data.name, width, height);

          return (
            <g
              key={node.id}
              className="stock-node"
              tabIndex="0"
              onMouseEnter={(event) => onShowTooltip(event, node)}
              onFocus={(event) => onShowTooltip(event, node)}
              onDoubleClick={() => onOpenKline(node)}
            >
              <rect x={node.x0} y={node.y0} width={Math.max(0, width)} height={Math.max(0, height)} fill={node.data.color} />
              {label.name && (
                <text className={`name-label ${label.size}`} x={(node.x0 + node.x1) / 2} y={(node.y0 + node.y1) / 2 + label.nameY} textAnchor="middle">
                  {label.name}
                </text>
              )}
              {label.showRate && (
                <text className="rate-label" x={(node.x0 + node.x1) / 2} y={(node.y0 + node.y1) / 2 + label.rateY} textAnchor="middle">
                  {formatRate(node.data.rate)}
                </text>
              )}
              {label.showPrice && (
                <text className="price-label" x={(node.x0 + node.x1) / 2} y={(node.y0 + node.y1) / 2 + label.priceY} textAnchor="middle">
                  {formatPrice(node.data.price)}
                </text>
              )}
            </g>
          );
        })}

        {groupNodes.map((node) => {
          const width = node.x1 - node.x0;
          const headerHeight = node.depth === 1 ? 18 : 15;
          const y = node.y0 + (node.depth === 1 ? 14 : 12);

          return (
            <g key={`header-${node.id}`} className={`group-header depth-${node.depth}`}>
              <rect className="group-title-bar" x={node.x0} y={node.y0} width={width} height={headerHeight} fill={node.data.color} />
              {width > 42 && (
                <text className="group-name" x={node.x0 + 5} y={y}>
                  {shortName(node.data.name, width)}
                </text>
              )}
              {width > 96 && (
                <text className="group-rate" x={node.x1 - 8} y={y} textAnchor="end">
                  {formatRate(node.data.rate)}
                </text>
              )}
            </g>
          );
        })}

        {[...groupNodes]
          .sort((a, b) => b.depth - a.depth)
          .map((node) => (
            <rect
              key={`boundary-${node.id}`}
              className={`group-boundary depth-${node.depth}`}
              x={node.x0}
              y={node.y0}
              width={node.x1 - node.x0}
              height={node.y1 - node.y0}
              fill="none"
            />
          ))}

        {groupNodes.map((node) => (
          <rect
            key={`hit-${node.id}`}
            className="group-hit-node"
            x={node.x0}
            y={node.y0}
            width={node.x1 - node.x0}
            height={node.depth === 1 ? 22 : 18}
            fill="transparent"
            tabIndex="0"
            onMouseEnter={(event) => onShowTooltip(event, node)}
            onFocus={(event) => onShowTooltip(event, node)}
          />
        ))}
      </g>
    </svg>
  );
}));

function TooltipPanel({ tooltip }) {
  const node = tooltip.node;
  const stocks = useMemo(() => flattenLeaves([node.data]).sort((a, b) => Math.abs(b.rate) - Math.abs(a.rate)).slice(0, 18), [node]);

  if (!node.children) {
    return (
      <div className="tooltip stock-tooltip" style={{ left: tooltip.x, top: tooltip.y }}>
        <strong>{node.data.name}</strong>
        <span>{node.data.code}</span>
        <div>
          <b className={rateClass(node.data.rate)}>{formatRate(node.data.rate)}</b>
          <em>{node.data.price ? `${node.data.price} 元` : '暂无价格'}</em>
        </div>
        <small>双击打开雪球行情</small>
      </div>
    );
  }

  return (
    <div className="tooltip sector-tooltip" style={{ left: tooltip.x, top: tooltip.y }}>
      <div className="sector-tooltip-head" style={{ background: node.data.color }}>
        <div>
          <strong>{node.data.name}</strong>
          <span>{node.parent?.data?.name || 'A 股市场'}</span>
        </div>
        <b>{formatRate(node.data.rate)}</b>
      </div>
      <div className="sector-tooltip-list">
        {stocks.map((stock) => (
          <div key={stock.code} className="sector-tooltip-row">
            <span className="stock-name">{stock.name}</span>
            <Sparkline code={stock.code} rate={stock.rate} />
            <span className="stock-price">{formatPrice(stock.price) || '-'}</span>
            <span className={rateClass(stock.rate)}>{formatRate(stock.rate)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function IndexStrip({ indexes }) {
  return (
    <section className="index-strip" aria-label="指数行情">
      {indexes.map((item) => (
        <div key={item.code || item.name} className="index-item">
          <strong>{item.name}</strong>
          <span className={rateClass(item.rate)}>{formatIndexPrice(item.price)}</span>
          <em className={rateClass(item.rate)}>{formatRate(item.rate)}</em>
        </div>
      ))}
    </section>
  );
}

function Sparkline({ code, rate }) {
  const points = useMemo(() => sparklinePoints(code, rate), [code, rate]);
  return (
    <svg className="sparkline" viewBox="0 0 88 26" preserveAspectRatio="none" aria-hidden="true">
      <polyline points={points} fill="none" stroke={rate >= 0 ? '#d90000' : '#0c8f34'} strokeWidth="1.3" />
    </svg>
  );
}

function Stat({ label, value, tone = '' }) {
  return (
    <div>
      <small>{label}</small>
      <strong className={tone}>{value}</strong>
    </div>
  );
}

function textPlan(name, width, height) {
  if (width > 150 && height > 88) return { name: shortName(name, width), showRate: true, showPrice: false, nameY: -10, rateY: 22, priceY: 0, size: 'large' };
  if (width > 104 && height > 58) return { name: shortName(name, width), showRate: true, showPrice: false, nameY: -4, rateY: 17, priceY: 0, size: 'medium' };
  if (width > 56 && height > 24) return { name: shortName(name, width), showRate: false, showPrice: false, nameY: 5, rateY: 0, priceY: 0, size: 'small' };
  if (width > 30 && height > 17) return { name: shortName(name, width), showRate: false, showPrice: false, nameY: 4, rateY: 0, priceY: 0, size: 'tiny' };
  return { name: '', showRate: false, showPrice: false, nameY: 0, rateY: 0, priceY: 0, size: '' };
}

function parseTree(items) {
  return (items || []).map((item) => {
    const [code, name, scale, children] = item;
    return {
      code,
      name,
      scale,
      children: Array.isArray(children) ? parseTree(children) : undefined,
    };
  });
}

function enhanceTree(nodes, quotes) {
  return nodes.map((node) => {
    if (node.children?.length) {
      const children = enhanceTree(node.children, quotes);
      const leaves = flattenLeaves(children);
      const weighted = d3.sum(leaves, (item) => item.rate * (Number(item.scale) || 1));
      const totalWeight = d3.sum(leaves, (item) => Number(item.scale) || 1) || 1;
      const rate = weighted / totalWeight;
      return { ...node, children, rate, color: colorForRate(rate) };
    }

    const [price = '', rateText = '0'] = String(quotes[node.code] || '').split('|');
    const rate = Number(rateText) || 0;
    return { ...node, price, rate, color: colorForRate(rate) };
  });
}

function flattenLeaves(nodes) {
  return nodes.flatMap((node) => (node.children?.length ? flattenLeaves(node.children) : node));
}

function sumLeafScale(node) {
  if (!node.children?.length) return Number(node.scale) || 0;
  return d3.sum(node.children, sumLeafScale);
}

function colorForRate(rate) {
  const value = Math.max(-4, Math.min(4, Number(rate) || 0));
  if (value > 0) return d3.interpolateRgb('#743636', '#ff1717')(value / 4);
  if (value < 0) return d3.interpolateRgb('#2b6d36', '#16903d')(Math.abs(value) / 4);
  return '#5f7f27';
}

function formatRate(rate) {
  const value = Number(rate) || 0;
  return `${value > 0 ? '+' : ''}${value.toFixed(2)}%`;
}

function formatPrice(price) {
  const value = Number(price);
  if (!Number.isFinite(value) || value <= 0) return '';
  return `${value.toFixed(value >= 100 ? 1 : 2)}元`;
}

function formatIndexPrice(price) {
  const value = Number(price);
  if (!Number.isFinite(value) || value <= 0) return '--';
  return value.toFixed(2);
}

function rateClass(rate) {
  if (rate > 0) return 'rise';
  if (rate < 0) return 'fall';
  return '';
}

function shortName(name, width) {
  if (width > 128) return name;
  if (width > 86) return name.slice(0, 5);
  if (width > 54) return name.slice(0, 3);
  return name.slice(0, 2);
}

function formatMoney(value) {
  const amount = Math.abs(Number(value) || 0);
  if (amount >= 1e12) return `${(amount / 1e12).toFixed(2)}万亿`;
  if (amount >= 1e8) return `${(amount / 1e8).toFixed(0)}亿`;
  return `${(amount / 1e4).toFixed(0)}万`;
}

function formatSignedMoney(value) {
  const amount = Number(value) || 0;
  if (amount === 0) return '0';
  return `${amount > 0 ? '+' : '-'}${formatMoney(amount)}`;
}

function formatScale(value) {
  const amount = Number(value) || 0;
  if (amount >= 10000) return `${(amount / 10000).toFixed(1)}万`;
  return `${Math.round(amount)}`;
}

function sparklinePoints(code, rate) {
  let seed = 0;
  for (let index = 0; index < String(code).length; index += 1) {
    seed = (seed * 31 + String(code).charCodeAt(index)) % 9973;
  }

  const points = [];
  let value = 13 - Math.max(-8, Math.min(8, Number(rate) || 0));
  for (let index = 0; index < 24; index += 1) {
    seed = (seed * 9301 + 49297) % 233280;
    const noise = seed / 233280 - 0.5;
    value = Math.max(3, Math.min(23, value + noise * 5 + (Number(rate) || 0) * 0.03));
    points.push(`${(index / 23) * 88},${value}`);
  }
  return points.join(' ');
}
