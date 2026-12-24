// GET /api/curve  The Treasury yield curve: each term's yield on the latest day, and a month and
// a year before it.
//
// Only from a live desk with a FRED key. Without one there is no curve (`available: false`), and
// beside sample quotes there is none either: a real curve next to made-up rates would not say
// which was which.
import type { CurveResponse } from '#shared/utils/curve'

export default defineEventHandler(async (event): Promise<CurveResponse> => {
  const now = Date.now()
  const { finnhubApiKey, fredApiKey } = useRuntimeConfig(event)
  if (!finnhubApiKey || !fredApiKey) return { curve: null, available: false, fetchedAt: now }

  const curve = await cachedCurve(now, () => fredCurve(fredApiKey, now))
  if (!curve) throw createError({ statusCode: 502, statusMessage: 'FRED did not answer' })

  // The same for every reader, and new once a day: a browser may hold it for ten minutes.
  setHeader(event, 'cache-control', 'public, max-age=600')
  return { curve, available: true, fetchedAt: now }
})
