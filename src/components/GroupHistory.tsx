import { useState } from 'react'
import { formatBrlCents, previewHistory, type ExpenseRecord, type SettlementRecord, type HistoryEntry } from '../lib/expenses'

const date = (value: string) => new Date(value.length === 10 ? value + 'T12:00:00' : value).toLocaleDateString('pt-BR')

export function HistoryList({ entries, label }: { entries: HistoryEntry[], label: (id: string) => string }) {
  if (!entries.length) return null
  return <details className="settlement-panel settlement-history">
    <summary>Despesas excluídas e acertos reembolsados ({entries.length})</summary>
    <p>Esses registros ficam fora do saldo e das sugestões de pagamento.</p>
    {entries.map(({ kind, source_id, recorded_at, recorded_by, snapshot: s }) =>
      <div className="balance-row" key={kind + source_id} id={'notification-record-' + source_id}>
        <span><strong>{kind === 'expense' ? s.description + ' · Excluída' : 'Reembolsado · ' + s.description}</strong>
          <small>{label(s.paid_by)} {s.received_by && '→ ' + label(s.received_by)} · {date(s.expense_date ?? s.settlement_date!)}</small>
          <small>Registro no histórico por {label(recorded_by)} em {date(recorded_at)}</small>
        </span><strong>{formatBrlCents(s.amount_cents)}</strong>
      </div>)}
  </details>
}

type ReviewProps = {
  expense: ExpenseRecord | null
  expenses: ExpenseRecord[]
  settlements: SettlementRecord[]
  members: string[]
  label: (id: string) => string
  cancel: () => void
  save: (ids: string[]) => Promise<void>
}

export function HistoryReview({ expense, expenses, settlements, members, label, cancel, save }: ReviewProps) {
  const [ids, select] = useState<string[]>([])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const { balances, refunds } = previewHistory(expenses, settlements, members, expense, ids)
  const total = refunds.reduce((sum, item) => sum + item.amount_cents, 0)
  async function confirm() {
    if (!window.confirm([expense && 'Excluir “' + expense.description + '” e guardar no histórico?',
      ids.length > 0 && 'Confirmo que os ' + ids.length + ' acertos (' + formatBrlCents(total) + ') já foram integralmente devolvidos fora do aplicativo.',
      'O saldo de todos mudará. Esta operação não pode ser desfeita pela tela.'].filter(Boolean).join('\n'))) return
    setSaving(true)
    try { await save(ids) }
    catch { setError('Não foi possível confirmar o resultado. Reabra o grupo e confira o histórico antes de repetir.') }
    finally { setSaving(false) }
  }
  return <dialog className="history-review" ref={el => { if (el && !el.open) el.showModal() }}
    aria-labelledby="history-title" onCancel={e => { e.preventDefault(); if (!saving) cancel() }}>
    <h3 id="history-title">{expense ? 'Excluir ' + expense.description + ' · ' + formatBrlCents(expense.amount_cents) : 'Registrar reembolsos'}</h3>
    <p>Marque apenas acertos já devolvidos integralmente. O SplitUai guarda o histórico e não transfere dinheiro.</p>
    {expense && <p>Sem seleção, apenas a despesa sai do saldo. Os acertos continuam valendo.</p>}
    <fieldset disabled={saving}><legend>Pagamentos originais</legend>
      {settlements.filter(s => s.status === 'paid').map(s =>
        <label key={s.id}><input type="checkbox" checked={ids.includes(s.id)}
          disabled={ids.length >= 100 && !ids.includes(s.id)}
          onChange={e => select(e.target.checked ? [...ids, s.id] : ids.filter(id => id !== s.id))}/>
          <span>{label(s.paid_by)} → {label(s.received_by)} · {formatBrlCents(s.amount_cents)}
          <small>{date(s.settlement_date)} · {s.description}</small></span>
        </label>)}
    </fieldset>
    <p>{ids.length} selecionado(s) · {formatBrlCents(total)}</p>
    <strong>Saldo previsto após a confirmação</strong>
    {balances.map(b => <div className="balance-row" key={b.user_id}>{label(b.user_id)}
      <span>{b.balance_cents < 0 ? 'Deve ' : b.balance_cents > 0 ? 'Recebe ' : ''}{formatBrlCents(Math.abs(b.balance_cents))}</span></div>)}
    {error && <p role="alert">{error}</p>}
    <div className="form-actions"><button className="button button-light" disabled={saving} onClick={cancel}>Cancelar</button>
      <button className="button button-dark" disabled={saving || (!expense && !ids.length) || !!error} onClick={confirm}>
        {saving ? 'Salvando…' : expense ? 'Confirmar exclusão' : 'Confirmar reembolsos'}</button></div>
  </dialog>
}
