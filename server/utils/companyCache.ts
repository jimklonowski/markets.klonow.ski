// A long memory of companies' facts: they change by the day, not the minute, and each costs
// three requests of the same allowance the quotes spend. Per Worker instance, like the quote
// cache; the browser holds an answer too (the route's cache-control).
import type { CompanyFacts } from '#shared/utils/company'
import type { CompanyAnswer } from './finnhubCompany'

interface Entry {
  answer: CompanyAnswer
  storedAt: number
}

/** A whole answer is good for the session. */
const TTL_MS = 6 * 60 * 60_000
/** One with a part missing (a request that failed, or could not be afforded) is asked for again
 *  soon, but not on every view. */
const PARTIAL_TTL_MS = 5 * 60_000
/** How long facts the feed can no longer refresh are still better than none. */
const STALE_MS = 48 * 60 * 60_000
const MAX_COMPANIES = 300

const companies = new Map<string, Entry>()

/** The symbol's facts: from memory while they are fresh, else from `load`; and when `load` has no
 *  answer (null), the last one it gave, if that is not too old. Null: nothing to show. */
export async function cachedCompany(symbol: string, now: number, load: () => Promise<CompanyAnswer | null>): Promise<CompanyFacts | null> {
  const entry = companies.get(symbol)
  if (entry && now - entry.storedAt < (entry.answer.complete ? TTL_MS : PARTIAL_TTL_MS)) return entry.answer.facts

  const answer = await load()
  // A partial answer does not replace a whole one that is still worth showing.
  if (answer && (answer.complete || !entry?.answer.complete || now - entry.storedAt >= STALE_MS)) {
    companies.delete(symbol)
    companies.set(symbol, { answer, storedAt: now })
    if (companies.size > MAX_COMPANIES) companies.delete(companies.keys().next().value!)
    return answer.facts
  }
  if (entry && now - entry.storedAt < STALE_MS) return entry.answer.facts
  companies.delete(symbol)
  return null
}
