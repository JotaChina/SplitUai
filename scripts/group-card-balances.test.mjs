import assert from 'node:assert/strict'
import test from 'node:test'
import vm from 'node:vm'
import { readFileSync } from 'node:fs'
import ts from 'typescript'

function load(path, dependencies = {}) {
  const source = readFileSync(path, 'utf8')
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
  const exports = {}
  vm.runInNewContext(code, { exports, require: name => dependencies[name] }, { filename: path })
  return exports
}

const expenses = load('src/lib/expenses.ts')
const ledger = (expenseRows, settlementRows, members = [
  { user_id: 'a', active: true }, { user_id: 'b', active: true }, { user_id: 'c', active: false },
]) => {
  let reads = 0
  const api = load('src/lib/groupCardBalances.ts', {
    './expenses': { ...expenses, listGroupExpenses: async () => { reads++; return expenseRows }, listGroupSettlements: async () => settlementRows },
    './groups': { getGroupMembers: async () => members },
  })
  return { ...api, reads: () => reads }
}
const market = {
  amount_cents: 30000, paid_by: 'b', rounding_remainder_cents: 0,
  shares: ['a','b','c'].map(user_id => ({ user_id, amount_cents: 10000 })), installments: [],
}
const payment = { paid_by: 'a', received_by: 'b', amount_cents: 4000, status: 'paid' }
const normalized = value => JSON.parse(JSON.stringify(value))

test('current group debt is counted once; inactive historical members remain included', async () => {
  const api = ledger([market], [])
  assert.deepEqual(normalized(await api.loadGroupCardBalance({}, 'g', 'a')), { personalCents: -10000, outstandingCents: 20000 })
  assert.deepEqual(normalized(await api.loadGroupCardBalance({}, 'g', 'b')), { personalCents: 20000, outstandingCents: 20000 })
})
test('paid settlements reduce the open total; pending payments do not', async () => {
  const api = ledger([market], [payment, { ...payment, amount_cents: 6000, status: 'pending' }])
  assert.deepEqual(normalized(await api.loadGroupCardBalance({}, 'g', 'a')), { personalCents: -6000, outstandingCents: 16000 })
})
test('empty active ledger (including archived-only movements) is zero', async () => {
  const api = ledger([], [])
  assert.deepEqual(normalized(await api.loadGroupCardBalance({}, 'g', 'a')), { personalCents: 0, outstandingCents: 0 })
})
test('missing or inactive viewer is rejected before loading the ledger', async () => {
  const api = ledger([market], [])
  await assert.rejects(api.loadGroupCardBalance({}, 'g', 'c'))
  await assert.rejects(api.loadGroupCardBalance({}, 'g', 'other'))
  assert.equal(api.reads(), 0)
})
test('malformed shares do not become a false zero balance', async () => {
  const api = ledger([{ ...market, shares: [] }], [])
  await assert.rejects(api.loadGroupCardBalance({}, 'g', 'a'))
})
test('open debt is the same negative-side sum used by group detail', () => {
  const api = ledger([], [])
  assert.equal(api.totalOutstandingCents([{ user_id: 'a', balance_cents: -150 }, { user_id: 'b', balance_cents: 100 }, { user_id: 'c', balance_cents: 50 }]), 150)
})
