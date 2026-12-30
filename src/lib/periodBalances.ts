import { calculateBalances, type ExpenseRecord, type GroupBalance, type SettlementRecord } from './expenses.ts'

type Lot = { id: string; month: string; cents: bigint }
const abs = (value: bigint) => value < 0n ? -value : value
const compare = (a: Lot, b: Lot) => a.month.localeCompare(b.month) || a.id.localeCompare(b.id)

// First reconcile each schedule with its original expense. Use the same
// rounding and share validation as cards, previews and the full ledger.
function expenseLots(expenses: ExpenseRecord[], ids: string[]) {
  const lots: Lot[] = []
  for (const expense of expenses) {
    const remaining = new Map(calculateBalances([expense], ids).map(row => [row.user_id, BigInt(row.balance_cents)]))
    let total = 0n
    const seen = new Set<number>()
    for (const part of expense.installments) {
      const n = part.installment_number
      const month = part.due_date.slice(0, 7)
      if (!Number.isInteger(n) || n < 1 || n > expense.installments.length || seen.has(n)
        || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new Error('Cronograma inválido.')
      seen.add(n)
      const rows = calculateBalances([{
        ...expense, amount_cents: part.amount_cents, shares: part.shares,
        rounding_remainder_cents: n === expense.installments.length ? expense.rounding_remainder_cents : 0,
      }], ids)
      total += BigInt(part.amount_cents)
      for (const { user_id: id, balance_cents } of rows) {
        if (!balance_cents) continue
        const cents = BigInt(balance_cents)
        remaining.set(id, remaining.get(id)! - cents)
        lots.push({ id, month, cents })
      }
    }
    if (total !== BigInt(expense.amount_cents) || [...remaining.values()].some(v => v !== 0n))
      throw new Error('Parcelas incompatíveis com a despesa.')
  }
  return lots
}

// FIFO leaves the newest amounts open. Only expense-backed positions
// retain a month. A reversal caused by excess payment is unassigned.
export function reconcilePeriods(expenses: ExpenseRecord[], ids: string[], settlements: SettlementRecord[], month: string) {
  const original = calculateBalances(expenses, ids)
  const accumulated = calculateBalances(expenses, ids, undefined, settlements)
  const lots = expenseLots(expenses, ids).sort(compare)
  const debts: Lot[] = []
  const credits: Lot[] = []
  for (const [i, row] of accumulated.entries()) {
    const id = row.user_id
    const net = BigInt(row.balance_cents)
    const before = BigInt(original[i].balance_cents)
    const queue = net < 0n ? debts : credits
    let left = abs(net)
    let backed = before * net > 0n ? abs(before) : 0n
    for (let j = lots.length - 1; j >= 0 && left && backed; j--) {
      const lot = lots[j]
      if (lot.id !== id || lot.cents * net <= 0n) continue
      const limit = left < backed ? left : backed
      const cents = abs(lot.cents) < limit ? abs(lot.cents) : limit
      queue.push({ id, month: lot.month, cents })
      left -= cents
      backed -= cents
    }
    if (left) queue.push({ id, month: '', cents: left })
  }

  // Match oldest residual positions first, advances last. Both sides
  // enter the same bucket, even when the original dates differ.
  const order = (a: Lot, b: Lot) => Number(!a.month) - Number(!b.month) || compare(a, b)
  debts.sort(order)
  credits.sort(order)
  const buckets = new Map<string, Map<string, bigint>>()
  let d = 0, c = 0
  while (d < debts.length && c < credits.length) {
    const debt = debts[d], credit = credits[c]
    const key = debt.month > credit.month ? debt.month : credit.month
    const amount = debt.cents < credit.cents ? debt.cents : credit.cents
    const bucket = buckets.get(key) ?? new Map<string, bigint>()
    bucket.set(debt.id, (bucket.get(debt.id) ?? 0n) - amount)
    bucket.set(credit.id, (bucket.get(credit.id) ?? 0n) + amount)
    buckets.set(key, bucket)
    debt.cents -= amount
    credit.cents -= amount
    if (!debt.cents) d++
    if (!credit.cents) c++
  }
  if (d !== debts.length || c !== credits.length) throw new Error('Compensação incompleta.')
  // Each member has only one sign, so each subtotal fits the safe net.
  const rows = (key: string): GroupBalance[] => accumulated.map(({ user_id }) => ({
    user_id, balance_cents: Number(buckets.get(key)?.get(user_id) ?? 0n),
  }))
  const periods = [...buckets.keys()].filter(Boolean).sort().map(key => ({ month: key, balances: rows(key) }))
  return {
    accumulated, periods, current: rows(month), advances: rows(''),
    competence: calculateBalances(expenses, ids, month),
    payments: calculateBalances([], ids, month, settlements),
  }
}
