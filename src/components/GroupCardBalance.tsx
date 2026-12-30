import { useEffect, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { formatBrlCents } from '../lib/expenses'
import type { GroupRecord } from '../lib/groups'
import { loadGroupCardBalance, type GroupCardResult } from '../lib/groupCardBalances'
import { createRecovery } from '../lib/notificationRecovery'
import './groupCardBalance.css'

export function useGroupCardBalances(client: SupabaseClient | null, userId: string, groups: GroupRecord[], showArchived: boolean, loading: boolean) {
  const [state, setState] = useState<{ owner: string; results: Map<string, GroupCardResult> }>(() => ({ owner: userId, results: new Map() }))

  useEffect(() => {
    setState({ owner: userId, results: new Map() })
    if (!client || loading) return
    let active = true
    const visible = groups.filter((group) => Boolean(group.archived_at) === showArchived)
    // Limit simultaneous group reads. One failed group must not hide the others.
    const recovery = createRecovery(async () => {
      for (let offset = 0; offset < visible.length && active; offset += 3) {
        await Promise.all(visible.slice(offset, offset + 3).map(async (group) => {
          let result: GroupCardResult
          try {
            result = { status: 'ready', summary: await loadGroupCardBalance(client, group.id, userId) }
          } catch {
            result = { status: 'unavailable' }
          }
          if (active) setState((current) => {
            const results = new Map(current.owner === userId ? current.results : undefined)
            results.set(group.id, result)
            return { owner: userId, results }
          })
        }))
      }
    })
    const refreshIfVisible = () => { if (document.visibilityState === 'visible') recovery.request() }
    window.addEventListener('focus', refreshIfVisible)
    document.addEventListener('visibilitychange', refreshIfVisible)
    window.addEventListener('online', refreshIfVisible)
    // No new Realtime publications: refresh while the list is open, not in background.
    const interval = window.setInterval(refreshIfVisible, 120_000)
    recovery.request()
    return () => {
      active = false
      recovery.dispose()
      window.clearInterval(interval)
      window.removeEventListener('focus', refreshIfVisible)
      document.removeEventListener('visibilitychange', refreshIfVisible)
      window.removeEventListener('online', refreshIfVisible)
    }
  }, [client, userId, groups, showArchived, loading])

  return !loading && state.owner === userId ? state.results : new Map<string, GroupCardResult>()
}

export function GroupCardBalance({ result }: { result?: GroupCardResult }) {
  if (!result) return <div className="group-card-balances group-card-balances-status" role="status">Carregando saldos…</div>
  if (result.status === 'unavailable') return <div className="group-card-balances group-card-balances-status" role="status">Saldos indisponíveis · tente atualizar</div>
  const { personalCents, outstandingCents } = result.summary
  return <div className="group-card-balances">
    <div>
      <span>{personalCents < 0 ? 'Você deve' : personalCents > 0 ? 'Você recebe' : 'Seu saldo · em dia'}</span>
      <strong className={personalCents < 0 ? 'balance-negative' : 'balance-positive'}>{formatBrlCents(Math.abs(personalCents))}</strong>
    </div>
    <div>
      <span>Total em aberto</span>
      <strong>{formatBrlCents(outstandingCents)}</strong>
    </div>
  </div>
}
