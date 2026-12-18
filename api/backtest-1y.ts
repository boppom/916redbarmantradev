import { runOneYearBacktest } from '../src/engine/backtestEngine.js';
import { fetchOneYearHistoricalDatasets } from '../src/engine/historicalFetcher.js';

interface VercelReq {
  method?: string;
  query?: Record<string, string | string[] | undefined>;
}

interface VercelRes {
  status: (code: number) => VercelRes;
  json: (body: unknown) => void;
  setHeader: (name: string, value: string) => void;
}

export default async function handler(req: VercelReq, res: VercelRes) {
  if (req.method && req.method !== 'GET') {
    res.status(405).json({ ok: false, error: 'Method not allowed' });
    return;
  }

  try {
    const q = req.query ?? {};
    const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
    const lots = Math.max(1, Math.min(50, Number(first(q.lots)) || 3));
    const lotSize = Math.max(1, Math.min(500, Number(first(q.lotSize)) || 65));
    const maxRiskPts = Math.max(5, Math.min(50, Number(first(q.maxRiskPts)) || 15));
    const enable2xFlip = first(q.enable2xFlip) === 'true';
    const enableLastLotTsl = first(q.enableLastLotTsl) !== 'false';

    const maxTradesRaw = first(q.maxTradesPerDay);
    const maxTradesPerDay =
      maxTradesRaw !== undefined ? Math.max(0, Number(maxTradesRaw) || 0) : 2;

    const btParams = {
      lots,
      lotSize,
      maxRiskPts,
      enable2xFlip,
      enableLastLotTsl,
      maxTradesPerDay,
    };
    const { days1m, days5m } = await fetchOneYearHistoricalDatasets();
    const summary1m = runOneYearBacktest(days1m, btParams);
    const summary5m = runOneYearBacktest(days5m, btParams);

    res.setHeader('Cache-Control', 's-maxage=300, stale-while-revalidate=600');
    res.status(200).json({ ok: true, summary1m, summary5m, summary: summary1m });
  } catch (err) {
    res.status(502).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Unable to compute 1-year backtest',
    });
  }
}
