import type { SupabaseClient } from '@supabase/supabase-js'
import { calculateBalances, listGroupExpenses, listGroupSettlements, type GroupBalance } from './expenses'
import { getGroupMembers } from './groups'

export type GroupCardSummary = { personalCents: number; outstandingCents: number }
export type GroupCardResult = { status: 'ready'; summary: GroupCardSummary } | { status: 'unavailable' }

// Sum the debtor side only. Receivables represent the same money.
export function totalOutstandingCents(balances: GroupBalance[]): number {
  return balances.reduce((total, row) => total + Math.max(0, -row.balance_cents), 0)
}

export function summarizeGroupBalances(balances: GroupBalance[], userId: string): GroupCardSummary {
  const personal = balances.find((row) => row.user_id === userId)
  if (!personal) throw new Error('Participante não encontrado.')
  return { personalCents: personal.balance_cents, outstandingCents: totalOutstandingCents(balances) }
}

export async function loadGroupCardBalance(client: SupabaseClient, groupId: string, userId: string): Promise<GroupCardSummary> {
  // Match the detail page, including inactive participants with historical debts.
  // Use the authenticated client and require active membership before loading.
  const members = await getGroupMembers(client, groupId)
  if (!members.some((member) => member.user_id === userId && member.active)) throw new Error('Grupo indisponível.')
  const [expenses, settlements] = await Promise.all([
    listGroupExpenses(client, groupId),
    listGroupSettlements(client, groupId),
  ])
  return summarizeGroupBalances(calculateBalances(expenses, members.map((member) => member.user_id), undefined, settlements), userId)
}
