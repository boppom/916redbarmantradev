import { fetchRecentTradingDays1m } from '../src/engine/historicalFetcher';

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
    const rawDays = Array.isArray(q.days) ? q.days[0] : q.days;
    const numDays = Math.max(1, Math.min(10, Number(rawDays) || 5));
    const days = await fetchRecentTradingDays1m(numDays);

    res.setHeader('Cache-Control', 's-maxage=60, stale-while-revalidate=180');
    res.status(200).json({ ok: true, days });
  } catch (err) {
    res.status(502).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Unable to fetch last 5 trading days',
    });
  }
}
