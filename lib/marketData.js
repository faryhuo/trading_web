const ETF_API = 'https://52etf.site';
const JRJ_API = 'https://gateway.jrj.com/quot-dpyt/hq';
const THS_BREADTH_API = 'https://dq.10jqka.com.cn/fuyao/up_down_distribution/distribution/v2/realtime';
const THS_TURNOVER_API = 'https://dq.10jqka.com.cn/fuyao/market_analysis_api/chart/v1/get_chart_data?chart_key=turnover_minute';
const EASTMONEY_INDEX_API = 'https://push2.eastmoney.com/api/qt/ulist.np/get';
const MARKET_INDEX_SECIDS = [
  '1.000001',
  '0.399001',
  '0.399006',
  '1.000985',
  '1.000016',
  '1.000300',
  '1.000905',
];

export async function fetchJson(url, options = {}) {
  const timeout = options.timeout ?? 10000;
  const response = await fetch(url, {
    ...options,
    signal: AbortSignal.timeout(timeout),
    headers: {
      Accept: 'application/json',
      ...(options.headers || {}),
    },
  });

  if (!response.ok) {
    throw new Error(`${url} returned HTTP ${response.status}`);
  }

  return response.json();
}

export async function getTreemap(market = 'all') {
  const params = new URLSearchParams({ market, v: '1' });
  return fetchJson(`${ETF_API}/api/treemap?${params.toString()}`, {
    next: { revalidate: 300 },
  });
}

export async function getEtfStocklist(selectStr = '1', time = '') {
  const params = new URLSearchParams({ selectStr: String(selectStr) });
  if (time && String(selectStr) === '1') params.set('time', String(time).replace(':', ''));

  return fetchJson(`${ETF_API}/api/stocklist?${params.toString()}`, {
    next: { revalidate: String(selectStr) === '1' ? 30 : 600 },
  });
}

export async function getJrjRealtimeQuotes() {
  const payload = await fetchJson(JRJ_API, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ column: 'chg' }),
    next: { revalidate: 30 },
  });

  if (payload?.code !== 20000) {
    throw new Error(`JRJ returned code ${payload?.code ?? 'unknown'}`);
  }

  const quotes = normalizeJrjQuotes(payload?.data?.hqs || {});
  if (Object.keys(quotes).length < 1000) {
    throw new Error(`JRJ returned only ${Object.keys(quotes).length} quotes`);
  }

  return quotes;
}

export async function getQuotes({ selectStr = '1', time = '' } = {}) {
  const realtime = String(selectStr) === '1' && !time;
  if (!realtime) {
    return {
      source: time ? '52ETF 复盘快照' : '52ETF 历史指标',
      notice: '',
      quotes: await getEtfStocklist(selectStr, time),
    };
  }

  try {
    return {
      source: 'JRJ 实时行情',
      notice: '',
      quotes: await getJrjRealtimeQuotes(),
    };
  } catch (error) {
    return {
      source: '52ETF 实时行情',
      notice: `JRJ 实时行情不可用，已降级到 52ETF stocklist：${error.message}`,
      quotes: await getEtfStocklist('1', ''),
    };
  }
}

export async function getMarketStats() {
  const [breadth, turnover] = await Promise.all([
    fetchJson(THS_BREADTH_API, { next: { revalidate: 30 } }),
    fetchJson(THS_TURNOVER_API, { next: { revalidate: 30 } }),
  ]);

  const header = turnover?.data?.charts?.header || [];
  const turnoverMap = Object.fromEntries(header.map((item) => [item.key, Number(item.val) || 0]));

  return {
    up: Number(breadth?.data?.up) || 0,
    down: Number(breadth?.data?.down) || 0,
    flat: Number(breadth?.data?.flat) || 0,
    suspend: Number(breadth?.data?.suspend) || 0,
    limitUp: Number(breadth?.data?.limit_up) || 0,
    limitDown: Number(breadth?.data?.limit_down) || 0,
    turnover: turnoverMap.turnover || 0,
    turnoverPre: turnoverMap.turnover_pre || 0,
    turnoverChange: turnoverMap.turnover_change || 0,
    predictTurnover: turnoverMap.predict_turnover || 0,
    updatedAt: breadth?.data?.last_update_time || turnover?.data?.charts?.mtime || '',
  };
}

export async function getMarketIndexes() {
  const params = new URLSearchParams({
    fltt: '2',
    invt: '2',
    fields: 'f2,f3,f4,f12,f14',
    secids: MARKET_INDEX_SECIDS.join(','),
  });
  const payload = await fetchJson(`${EASTMONEY_INDEX_API}?${params.toString()}`, {
    next: { revalidate: 30 },
  });

  return (payload?.data?.diff || []).map((item) => ({
    code: item.f12,
    name: item.f14,
    price: Number(item.f2) || 0,
    change: Number(item.f4) || 0,
    rate: Number(item.f3) || 0,
  }));
}

export async function getOverview({ market = 'all', selectStr = '1', time = '' } = {}) {
  const [tree, quoteResult, statsResult, indexResult] = await Promise.allSettled([
    getTreemap(market),
    getQuotes({ selectStr, time }),
    getMarketStats(),
    getMarketIndexes(),
  ]);

  if (tree.status === 'rejected') throw tree.reason;
  if (quoteResult.status === 'rejected') throw quoteResult.reason;

  return {
    tree: tree.value,
    quotes: quoteResult.value.quotes,
    source: quoteResult.value.source,
    notice: quoteResult.value.notice,
    stats: statsResult.status === 'fulfilled' ? statsResult.value : null,
    statsError: statsResult.status === 'rejected' ? statsResult.reason.message : '',
    indexes: indexResult.status === 'fulfilled' ? indexResult.value : [],
    indexesError: indexResult.status === 'rejected' ? indexResult.reason.message : '',
    meta: {
      market,
      selectStr,
      time,
      generatedAt: new Date().toISOString(),
    },
  };
}

export async function getHealth() {
  const checks = [
    ['52ETF treemap', () => getTreemap('all')],
    ['52ETF stocklist', () => getEtfStocklist('1')],
    ['Realtime quotes with fallback', () => getQuotes({ selectStr: '1', time: '' })],
    ['THS market stats', () => getMarketStats()],
    ['Eastmoney indexes', () => getMarketIndexes()],
  ];

  const results = await Promise.all(
    checks.map(async ([name, run]) => {
      try {
        const data = await run();
        return { name, ok: true, summary: summarize(data) };
      } catch (error) {
        return { name, ok: false, error: error.message };
      }
    }),
  );

  return {
    ok: results.every((item) => item.ok),
    results,
    checkedAt: new Date().toISOString(),
  };
}

export function normalizeJrjQuotes(hqs) {
  const quotes = {};

  for (const [rawCode, quote] of Object.entries(hqs)) {
    const prefix = rawCode.slice(0, 1);
    const code = rawCode.slice(1);
    const market = prefix === '1' ? '.SH' : prefix === '0' || prefix === '2' ? '.SZ' : '';
    if (!market || !code) continue;

    const price = Number(quote?.np) || 0;
    const rate = (Number(quote?.var) || 0) * 100;
    quotes[`${code}${market}`] = `${price.toFixed(2)}|${rate.toFixed(2)}`;
  }

  return quotes;
}

function summarize(data) {
  if (Array.isArray(data)) return `items=${data.length}`;
  if (data?.quotes) return `quotes=${Object.keys(data.quotes).length}`;
  if (data?.up !== undefined && data?.turnover !== undefined) return `up=${data.up}, turnover=${data.turnover}`;
  if (data && typeof data === 'object') return `keys=${Object.keys(data).length}`;
  return '';
}
