// What things cost: reads an amount as a person types it, and adds up a project. Nothing here needs the rest of the app.
// A wrong total is worse than none, so what cannot be read for certain is handed back with the reason, never guessed.
export type Cost = {
  amount: number; /** The other end of a range */ to?: number
  /** A currency such as EUR, or days */ unit: string
  /** month, year, once, or what it is paid for, such as order */ per: string
  estimate?: boolean
}
/** What a cost note keeps besides its text. Without an amount it is not in any total. `out` means the person left it out. */
export type Costed = Partial<Cost> & { date?: string; out?: boolean }
export type Uses = Record<string, number>
/** `cost` only when all of it is certain. `got` is what was found so far, and `either` the two things an amount may mean. */
export type Reading = { cost?: Cost; got: Partial<Cost>; either?: [number, number]; why?: string }

const MOST = 1e9, SCALE = 1e6
const okAmount = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= MOST && Math.abs(+n.toFixed(6) - n) < 1e-12 * Math.max(1, n)

// ---- Units
const signs: Record<string, string> = { EUR: '€', USD: '$', GBP: '£', INR: '₹', AUD: 'A$', CAD: 'C$', '¥': '¥' }
const named: Record<string, string> = { '€': 'EUR', $: 'USD', '£': 'GBP', '₹': 'INR', '¥': '¥', A$: 'AUD', AU$: 'AUD', C$: 'CAD', CA$: 'CAD', US$: 'USD', eur: 'EUR', euro: 'EUR', euros: 'EUR', usd: 'USD', dollar: 'USD', dollars: 'USD', gbp: 'GBP', pound: 'GBP', pounds: 'GBP', chf: 'CHF', zł: 'PLN', kr: 'kr', day: 'days', days: 'days' }
const codes = new Set(Intl.supportedValuesOf('currency'))
/** Small letters only for the best known ones: “all” and “top” are currencies too. */
export const unitOf = (t: string): string | undefined => { const x = t.trim(); return codes.has(x) ? x : [x, x.toLowerCase()].filter((k) => Object.hasOwn(named, k)).map((k) => named[k])[0] }

// ---- Numbers
/** “1,200” is 1200, since the app is in English and nobody writes a price with three decimals. “1.200” is 1200 to some and 1.2 to others, so it is asked. */
export function readNumber(t: string): number | [number, number] | undefined {
  const x = t.replace(/['’\u00a0\u202f]/g, ' '), whole = (s: string) => +s.replace(/[., ]/g, '')
  const decimals = (s: string) => s.length <= 6
  if (/^\d+$/.test(x)) return +x
  if (/^\d{1,3}( \d{3})+$/.test(x)) return whole(x)
  let m = /^(\d{1,3}(?: \d{3})+)[.,](\d{1,2})$/.exec(x) ?? /^(\d{1,3}(?:,\d{3})+)\.(\d{1,2})$/.exec(x) ?? /^(\d{1,3}(?:\.\d{3})+),(\d{1,2})$/.exec(x)
  if (m) return +`${whole(m[1])}.${m[2]}`
  if (/^[1-9]\d{0,2}(,\d{3})+$/.test(x) || /^[1-9]\d{0,2}(\.\d{3}){2,}$/.test(x)) return whole(x)
  if (/^[1-9]\d{0,2}\.\d{3}$/.test(x)) return [whole(x), +x]
  m = /^(\d+)[.,](\d+)$/.exec(x)
  return m && decimals(m[2]) && (m[2].length !== 3 || m[1] === '0') ? +`${m[1]}.${m[2]}` : undefined
}

// ---- What it is paid for
const same: Record<string, string> = { month: 'month', months: 'month', monthly: 'month', mo: 'month', mth: 'month', year: 'year', years: 'year', yearly: 'year', annually: 'year', annual: 'year', annum: 'year', yr: 'year', once: 'once', upfront: 'once' }
const odd = new Set(['week', 'weeks', 'fortnight', 'quarter', 'decade', 'weekly', 'daily', 'hourly', 'quarterly', 'biweekly'])
const single = (w: string) => (/[^aeiou]ies$/.test(w) ? w.replace(/ies$/, 'y') : /(s|x|ch|sh)es$/.test(w) ? w.slice(0, -2) : /[^su]s$/.test(w) ? w.slice(0, -1) : w)
/** “order” becomes “orders”: the name under which the number a month is kept. */
export const many = (w: string) => (/[^aeiou]y$/.test(w) ? w.replace(/y$/, 'ies') : /(s|x|ch|sh)$/.test(w) ? `${w}es` : `${w}s`)
const isUse = (per: string) => per !== 'month' && per !== 'year' && per !== 'once'
/** Reads how often on its own: “month”, “monthly”, “per order”, “orders”. */
export function perOf(t: string): string | undefined {
  const x = t.trim().toLowerCase().replace(/\s+/g, ' ').replace(/^(for )?(per|each|every|an?|\/) ?/, '')
  if (/^one[- ](time|off)$/.test(x)) return 'once'
  if (Object.hasOwn(same, x)) return same[x]
  return /^\p{L}[\p{L}\p{N} -]{0,23}$/u.test(x) && !odd.has(x) && !odd.has(single(x)) ? single(x) : undefined
}

// ---- Reading a line of text
const guess = new Set(['about', 'around', 'approx', 'approximately', 'roughly', 'circa', 'ca', 'est', 'estimate', 'estimated', 'guess', 'maybe', 'perhaps', 'probably', 'likely', '~', '≈', '?'])
/** Words that change what an amount means. */
const turns = new Set(['plus', 'free', 'no', 'not', 'without', 'off', 'discount', 'save', 'saves', 'saved', 'saving', 'less', 'cheaper', 'instead', 'was', 'were', 'from', 'up', 'over', 'under', 'above', 'below', 'least', 'most', 'min', 'max', 'minimum', 'maximum', 'more', 'extra', 'twice', 'half', 'double', 'times', 'hundred', 'thousand', 'million', 'billion', 'm', 'mio', 'mln', 'bn', 'percent', 'then', 'until', 'first', 'other', 'second', 'starting', 'starts', 'between', 'or', 'minus', 'refund', 'refunds', 'deducted', 'back', 'earns', 'income', 'lower', 'higher', 'if', 'unless', 'next', 'last', '%', '+', '*', '×', 'x', '-', '–', '—', '−', '<', '>'])
const sums = new Set(['total', 'totals', 'altogether', 'overall', 'sum', 'combined'])
const stops = new Set(['on', 'in', 'for', 'with', 'via', 'at', 'by', 'and', 'incl', 'excl', 'including', 'excluding', 'when', 'if', 'to', 'after', 'the', 'only', 'a', 'an', 'per', 'each', 'every', 'of', 'as'])
/** After “a” or “an” only these are read as something paid for: “€2 a call”, but not “€2 a bargain”. */
const things = new Set(['order', 'sale', 'call', 'request', 'user', 'customer', 'person', 'seat', 'message', 'email', 'payment', 'delivery', 'hour', 'day', 'visit', 'item', 'page', 'document', 'question'])
const more = 'There is more than one number. Write each cost as a note of its own.', unsure = 'It is not certain what this comes to.'

/** Where in the text the amount, how often and the words for a guess stand. */
type Spans = { clean: string; amount?: [number, number]; per: [number, number][]; guess: [number, number][] }
export function readCost(text: string, spans?: Spans): Reading {
  const clean = text.replace(/\b(EUR|USD|GBP|CHF)(?=\d)/g, '$1 ').replace(/\bp\.\s?m\.?(?!\p{L})|\bpm\b/gu, ' monthly ').replace(/\bp\.\s?a\.?(?!\p{L})/gu, ' yearly ').replace(/\bone[- ](time|off)\b/gi, ' once ').replace(/\bonce (?=(an?|per|each|every) (month|year)\b)/gi, '').replace(/\bor so\b/gi, ' about ').replace(/\b(working|work|person|man|full)[- ](?=days?\b)/gi, '')
  const found = [...clean.matchAll(/\d(?:[\d.,'’\u00a0\u202f]*\d)?|(?:US|AU?|CA?)?\$|\p{L}[\p{L}\p{N}]*|[^\s\p{L}\p{N},;:!().'"’“”]/gu)], t = found.map((m) => m[0]), low = t.map((x) => x.toLowerCase())
  const isNum = (i: number) => /^\d/.test(t[i] ?? ''), unit = (i: number) => (i >= 0 && i < t.length && !isNum(i) ? unitOf(t[i]) : undefined), used = new Set<number>()
  const span = (a: number, b: number): [number, number] => [found[a].index, found[b].index + t[b].length]
  if (spans) spans.clean = clean
  const got: Partial<Cost> = {}, no = (why: string): Reading => ({ got, why })
  /** An amount with its unit before or after it. */
  const at = (i: number) => {
    let a = i, b = i, n = readNumber(t[i]), u = unit(i - 1); const before = u && u !== 'days' && !used.has(i - 1)
    if (before) a--; else u = undefined
    if (low[i + 1] === 'k') { b++; n = typeof n === 'number' ? Math.round(n * 1000 * SCALE) / SCALE : undefined }
    const after = unit(b + 1)
    if (after && !u) { u = after; b++ }
    for (let k = a; k <= b; k++) used.add(k)
    return { n, u, b, a }
  }
  const nums = t.flatMap((_, i) => (isNum(i) ? [i] : []))
  if (!nums.length) return no('There is no amount in it.')
  // “€3M” or “24h”: letters that belong to the number, and are neither a unit nor a k.
  // “.50” and “2½” hold more than the digits say.
  if (nums.some((i) => /[.,]/.test(clean[found[i].index - 1] ?? '')) || /(?!\d)\p{N}/u.test(clean)) return no(unsure)
  if (nums.some((i) => found[i + 1]?.index === found[i].index + t[i].length && /^\p{L}/u.test(t[i + 1]) && low[i + 1] !== 'k' && !unit(i + 1))) return no(unsure)
  const one = at(nums[0]); let last = one, either: [number, number] | undefined, why: string | undefined, range = false
  if (nums.length > 1 && !(nums.length === 2)) return no(more)
  if (nums.length === 2) {
    const j = one.b + 1, joins = ['to', '-', '–', '—'].includes(low[j]) || (low[j] === 'and' && low[one.a - 1] === 'between')
    if (!joins || !(nums[1] === j + 1 || (nums[1] === j + 2 && unit(j + 1) && unit(j + 1) !== 'days'))) return no(more)
    used.add(j); last = at(nums[1]); range = true
    if (one.u && last.u && one.u !== last.u) return no('Its two amounts are not in the same currency.')
    if (low[one.a - 1] === 'between' || low[one.a - 1] === 'from') used.add(one.a - 1)
    // “€2 to 3k” may start at 2 or at 2,000.
    if (low[last.b] === 'k' && low[one.b] !== 'k' && t[nums[0] + 1]?.toLowerCase() !== 'k') return no(unsure)
  }
  got.unit = one.u ?? last.u
  if (spans) spans.amount = span(range && ['between', 'from'].includes(low[one.a - 1]) ? one.a - 1 : one.a, last.b)
  if (Array.isArray(one.n) && !range) either = one.n
  else if (!okAmount(one.n) || (range && !okAmount(last.n))) return no('The number can be read in more than one way.')
  else { got.amount = one.n; if (range) { if ((last.n as number) < one.n) { delete got.amount; return no('The second amount is lower than the first.') } if (last.n !== one.n) got.to = last.n as number } }

  const pers = new Set<string>()
  for (let i = 0; i < t.length; i++) {
    if (used.has(i)) continue
    const w = low[i], next = low[i + 1], free = next !== undefined && !used.has(i + 1)
    if (guess.has(w)) { got.estimate = true; used.add(i); spans?.guess.push(span(i, i)) }
    else if (sums.has(w) || (w === 'in' && next === 'all')) why ??= 'This looks like a total. The parts would then count twice.'
    else if (['monthly', 'yearly', 'annually', 'once', 'upfront'].includes(w)) { pers.add(same[w]); used.add(i); spans?.per.push(span(i, i)) }
    else if (odd.has(w)) why ??= 'Costs can be each month, each year, once, or for each use.'
    else if (['per', 'each', 'every', 'a', 'an', '/'].includes(w)) {
      const exact = w !== 'a' && w !== 'an', x = free ? next : undefined
      if (x && Object.hasOwn(same, x)) { pers.add(same[x]); used.add(i).add(i + 1); spans?.per.push(span(i, i + 1)) }
      else if (x && odd.has(x)) { why ??= 'Costs can be each month, each year, once, or for each use.'; used.add(i + 1) }
      else if (x && /^\p{L}/u.test(x) && !turns.has(x) && !stops.has(x) && !guess.has(x) && (exact || things.has(single(x)))) {
        // “per card payment”: two words, when nothing else follows.
        const y = low[i + 2], two = exact && y !== undefined && i + 3 >= t.length && /^\p{L}/u.test(y) && !stops.has(y) && !turns.has(y) && !guess.has(y) && !Object.hasOwn(same, y) && !sums.has(y)
        const per = perOf(two ? `${x} ${y}` : x); if (per) pers.add(per); else why ??= unsure
        used.add(i).add(i + 1); if (two) used.add(i + 2)
        spans?.per.push(span(i, two ? i + 2 : i + 1))
      } else if (exact) why ??= unsure
    }
    else if (turns.has(w)) why ??= unsure
  }
  const kinds = [...pers], uses = kinds.filter(isUse), times = kinds.filter((p) => !isUse(p))
  // “€12 per user a month” is paid for each user, every month.
  if (uses.length === 1 && (!times.length || (times.length === 1 && times[0] === 'month'))) got.per = uses[0]
  else if (kinds.length === 1) got.per = kinds[0]
  else if (kinds.length > 1) why ??= 'It says two things about how often it is paid.'
  if (!got.estimate) delete got.estimate
  if (!got.unit) { delete got.unit; why ??= 'Which currency is it? Write it like €40, or 40 CHF.' }
  if (either) return { got, either, why: why ?? 'The number can be read in more than one way.' }
  why ??= got.per ? undefined : 'How often is it paid?'
  return why ? { got, why } : { cost: got as Cost, got }
}
/** Only an amount, as in the field where it is corrected: “€15 to €30”. Without a currency, it keeps the one it had. */
export function readAmount(text: string, unit?: string): Pick<Cost, 'amount' | 'to' | 'unit'> | undefined {
  const r = readCost(text), u = r.got.unit ?? unit
  return r.got.amount === undefined || !u || r.got.per || !(!r.why || r.why.startsWith('How often') || r.why.startsWith('Which currency')) ? undefined : { amount: r.got.amount, ...(r.got.to === undefined ? {} : { to: r.got.to }), unit: u }
}
export const sameCost = (a?: Partial<Cost>, b?: Partial<Cost>) => !!a === !!b && a?.amount === b?.amount && a?.to === b?.to && a?.unit === b?.unit && a?.per === b?.per && !!a?.estimate === !!b?.estimate

/** The cost that a note counts with, if it does. */
export const costOf = (p: Costed & { kind?: string }): Cost | undefined => ((p.kind === undefined || p.kind === 'cost') && !p.out && okAmount(p.amount) && p.unit && p.per ? { amount: p.amount, ...(p.to === undefined ? {} : { to: p.to }), unit: p.unit, per: p.per, ...(p.estimate ? { estimate: true } : {}) } : undefined)
/** Reads the cost fields of a saved note. A broken one is left out whole, so the note is shown but not added. */
export function readFields(p: any): Costed {
  if (p?.kind !== 'cost') return {}
  const out = p.out === true ? { out: true } : {}
  const unit = typeof p.unit === 'string' ? unitOf(p.unit) : undefined, per = typeof p.per === 'string' ? perOf(p.per) : undefined
  if (!okAmount(p.amount) || !unit || !per || (p.to !== undefined && (!okAmount(p.to) || p.to < p.amount))) return out
  return { ...out, amount: p.amount, ...(p.to === undefined || p.to === p.amount ? {} : { to: p.to }), unit, per, ...(p.estimate === true ? { estimate: true } : {}), ...(/^\d{4}-\d\d-\d\d$/.test(p.date) ? { date: p.date } : {}) }
}
/** A note without its cost, for when it is left out or stops being a cost. */
export const bare = <P extends Costed>(p: P): P => { const { amount: _a, to: _t, unit: _u, per: _p, estimate: _e, date: _d, out: _o, ...rest } = p; return rest as P }
export const withCost = <P extends Costed>(p: P, c: Cost, date = today()): P => ({ ...bare(p), ...c, date })
export const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
/** The text of a note was changed: it counts with what it says now. What was corrected by hand stays while the text says the same. */
export function retyped<P extends Costed & { text: string }>(was: P, text: string): P {
  const next = { ...was, text }
  if (was.amount === undefined) return next
  const old = readCost(was.text), now = readCost(text)
  if (sameCost(old.got, now.got) && old.why === now.why) return next
  return was.out ? { ...bare(next), out: true } : now.cost ? withCost(next, now.cost) : bare(next)
}

// ---- Writing amounts
const number = (n: number, money: boolean) => n.toLocaleString('en-US', Number.isInteger(n) ? {} : { minimumFractionDigits: money ? 2 : 0, maximumFractionDigits: 6 })
export const money = (n: number, unit: string) => (unit === 'days' ? `${number(n, false)} ${n === 1 ? 'day' : 'days'}` : signs[unit] ? signs[unit] + number(n, true) : `${unit} ${number(n, true)}`)
/** “€15 to €30”, or “8 days”. */
export const amountText = ({ amount, to, unit }: Pick<Cost, 'amount' | 'to' | 'unit'>) => (to === undefined ? money(amount, unit) : `${unit === 'days' ? number(amount, false) : money(amount, unit)} to ${money(to, unit)}`)
const perText = (per: string) => (per === 'once' ? ', once' : isUse(per) ? ` per ${per}` : ` a ${per}`)
export const costText = (c: Cost) => amountText(c) + perText(c.per)
/** The text of a cost note, with what was corrected put in the place of what was typed. Nothing when that cannot be done for certain. */
export function corrected(p: Costed & { text: string }): string | undefined {
  const c = costOf({ ...p, kind: 'cost', out: false }), spans: Spans = { clean: '', per: [], guess: [] }, r = readCost(p.text, spans), g = r.got
  if (!c) return p.text
  const guessed = !!c.estimate, right = !r.either && g.amount === c.amount && g.to === c.to && g.unit === c.unit && g.per === c.per
  if (right && !!g.estimate === guessed) return p.text
  let text = p.text
  if (!right || (g.estimate && !guessed)) {
    if (!spans.amount) return undefined
    const again = g.per !== c.per, cut = [...(guessed ? [] : spans.guess), ...(again ? spans.per : [])].map(([a, b]) => ({ a, b, to: '' }))
    text = spans.clean
    for (const x of [...cut, { a: spans.amount[0], b: spans.amount[1], to: amountText(c) + (again ? perText(c.per) : '') }].sort((x, y) => y.a - x.a)) text = text.slice(0, x.a) + x.to + text.slice(x.b)
    text = text.replace(/\(\s*\)/g, '').replace(/\s+/g, ' ').replace(/ (?=[,.;:)])/g, '').replace(/([,;:]) ?(?=[,;:.])/g, '').replace(/^[\s,;:.]+|[\s,;:]+$/g, '')
    if (/^\p{Lu}/u.test(p.text)) text = text[0].toUpperCase() + text.slice(1)
  }
  if (guessed && !readCost(text).got.estimate) text += ' (estimate)'
  // Read again: it must say what counts.
  return right || sameCost(readCost(text).cost, c) ? text : undefined
}
/** What stands on the board: always the amount that counts, and an estimate says so. What cannot be put right in the text stands behind the amount. */
export const shownText = (p: Costed & { text: string }) => { const c = p as Cost, all = (t = costText(c)) => (c.estimate ? `About ${t}` : t); return corrected(p) ?? (p.text.includes(all()) ? p.text : `${all()} (${p.text})`) }

// ---- Adding up
type Node = { id: string; type?: string; parentId?: string; data: { kind: string; label: string; status?: string; pins?: (Costed & { id: string; kind: string; text: string })[] } }
type Where = { on: string; name: string; note: string; text: string }
/** One cost in a total: `amount` is what it comes to there, and `times` how many uses a month it was multiplied by. */
export type Line = Where & { cost: Cost; times?: number; amount: number; to?: number; date?: string }
/** A total for one unit, each month or once. Never both together, and never two units. */
export type Sum = { unit: string; per: 'month' | 'once'; amount: number; to?: number; estimate: boolean; /** Has a yearly cost in it */ yearly: boolean; rounded: boolean; lines: Line[] }
export type Missed = Where & { why: string; /** Can be read, and only needs a yes */ ready?: Cost; /** The number a month that is missing */ uses?: string; /** Left out on purpose */ out?: boolean }
export type Total = {
  sums: Sum[]
  /** Parts that count, and how many of them have a cost in the total */
  parts: number; priced: number; unpriced: { id: string; name: string }[]
  missed: Missed[]
  /** Marked Drop, with a cost that is therefore left out */
  dropped: { id: string; name: string }[]
}
// Whole numbers all the way: millionths of an amount, times millionths of a use, times twelve months.
const D = 12n * 1_000_000_000_000n, whole = (n: number) => BigInt(n.toFixed(6).replace('.', ''))
const share = (n: number, per: string, times: number) => whole(n) * (per === 'year' ? 1_000_000n : 12n * (isUse(per) ? whole(times) : 1_000_000n))
const rounded = (v: bigint, k: bigint) => Number((v * k + D / 2n) / D) / Number(k)
const back = (v: bigint) => (v === 0n ? 0 : rounded(v, 100n) || rounded(v, 1_000_000n) || 0.000001)

/** The totals of one project, and how they were made. `aside` names the kinds that never cost anything, such as people. */
export function addUp(nodes: readonly Node[], project: string, uses: Uses = {}, aside: (kind: string) => boolean = () => false): Total {
  const by = new Map(nodes.map((n) => [n.id, n])), sums = new Map<string, Sum & { low: bigint; high: bigint }>(), out: Total = { sums: [], parts: 0, priced: 0, unpriced: [], missed: [], dropped: [] }
  for (const n of nodes) {
    let up: Node | undefined = n, gone = false
    for (let i = 0; up && up.id !== project && i < 50; i++) { gone ||= up.data.status === 'drop'; up = by.get(up.parentId ?? '') }
    if (up?.id !== project) continue
    const name = n.data.label, costs = (n.data.pins ?? []).filter((p) => p.kind === 'cost')
    if (gone) { if (costs.length) out.dropped.push({ id: n.id, name }); continue }
    let has = false
    for (const p of costs) {
      const cost = costOf(p), where = { on: n.id, name, note: p.id, text: shownText(p) }
      if (!cost) { const r = p.out ? undefined : readCost(p.text); out.missed.push({ ...where, ...(p.out ? { why: 'Left out by you.', out: true } : r!.cost ? { why: 'Not confirmed yet.', ready: r!.cost } : { why: r!.why! }) }); continue }
      const key = many(cost.per), times = isUse(cost.per) ? (Object.hasOwn(uses, key) && okAmount(uses[key]) ? uses[key] : undefined) : 1
      if (times === undefined) { out.missed.push({ ...where, why: `How many ${key} a month is not known.`, uses: key }); continue }
      const per = cost.per === 'once' ? 'once' : 'month', low = share(cost.amount, cost.per, times), high = share(cost.to ?? cost.amount, cost.per, times), id = `${per} ${cost.unit}`
      const s = sums.get(id) ?? { unit: cost.unit, per, amount: 0, estimate: false, yearly: false, rounded: false, lines: [], low: 0n, high: 0n }
      sums.set(id, s); has = true
      s.low += low; s.high += high; s.estimate ||= !!cost.estimate; s.yearly ||= cost.per === 'year'; s.rounded ||= low * 100n % D !== 0n || high * 100n % D !== 0n
      s.lines.push({ ...where, cost, ...(isUse(cost.per) ? { times } : {}), amount: back(low), ...(high === low ? {} : { to: back(high) }), ...(p.date ? { date: p.date } : {}) })
    }
    if (n.type === 'part' && (costs.length || !aside(n.data.kind))) { out.parts++; if (has) out.priced++; else out.unpriced.push({ id: n.id, name }) }
  }
  // Each month before once, and money before days.
  out.sums = [...sums.values()].map(({ low, high, ...s }) => ({ ...s, amount: back(low), ...(back(high) === back(low) ? {} : { to: back(high) }) })).sort((a, b) => +(a.per === 'once') - +(b.per === 'once') || +(a.unit === 'days') - +(b.unit === 'days'))
  return out
}
const upper = (t: string) => t[0].toUpperCase() + t.slice(1)
/** The totals of one kind in words: “About €994 to €1,009 a month”, or “€300 and about 8 days, once”. Nothing when none is known. */
export function sumText(t: Total, per: Sum['per']): string | undefined {
  const all = t.sums.filter((s) => s.per === per).map((s) => (s.estimate ? 'about ' : '') + amountText(s))
  return all.length ? upper(all.join(' and ')) + (per === 'month' ? ' a month' : ', once') : undefined
}
export const totalTexts = (t: Total) => (['month', 'once'] as const).flatMap((p) => sumText(t, p) ?? [])
export const partsText = (t: Total) => `${t.priced} of ${t.parts} ${t.parts === 1 ? 'part has' : 'parts have'} a cost`
/** What a line comes to, step by step: “€0.30 per order × 3,000”. */
export const howText = (l: Line) => costText(l.cost) + (l.times !== undefined ? ` × ${number(l.times, false)}` : l.cost.per === 'year' ? ' ÷ 12' : '')
