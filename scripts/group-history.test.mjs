import test from 'node:test'
import assert from 'node:assert/strict'
import { previewHistory, suggestSettlements } from '../src/lib/expenses.ts'
const members = ['A','B','C','D']
const market = {id:'market', amount_cents:38282, rounding_remainder_cents:2, paid_by:'B',
  shares:members.map(user_id=>({user_id,amount_cents:9570}))}
const payments = [[1,15863],[2,7930],[0,3966],[0,3966],[1,3966],[2,3965],[1,3966],[0,3966]]
  .map(([i,amount_cents],j)=>({id:String(j),paid_by:members[i],received_by:'D',amount_cents,status:'paid'}))
const ids=payments.map(s=>s.id)
const values = preview => preview.balances.map(b=>b.balance_cents)
test('original ledger and refunded payments',()=>{
  assert.deepEqual(values(previewHistory([market], payments,members,null,[])),[2328,52505,2325,-57158])
  const result=previewHistory([market], payments,members,null,ids)
  assert.deepEqual(values(result),[-9570,28710,-9570,-9570])
  assert.deepEqual(suggestSettlements(result.balances), ['A','C','D'].map(from_user_id=>({from_user_id,to_user_id:'B',amount_cents:9570})))
  assert.deepEqual(values(previewHistory([],payments,members,null,ids)),[0,0,0,0])
})
test('unrelated payment stays active and pending never counts',()=>{
  const other={id:'other',paid_by:'A',received_by:'B',amount_cents:100,status:'paid'}
  const rows=[...payments,other,{...other,id:'pending',status:'pending'}]
  assert.deepEqual(values(previewHistory([market],rows,members,null,ids)),[-9470,28610,-9570,-9570])
  for(const invalid of [['pending'],['missing'],['0','0']]) assert.throws(()=>previewHistory([],rows,members,null,invalid))
})
test('deletion alone preserves payments, combined review excludes chosen ids',()=>{
  assert.deepEqual(values(previewHistory([market],payments,members,market,[])),[11898,23795,11895,-47588])
  assert.deepEqual(values(previewHistory([market],payments,members,market,ids.slice(1))),[0,15863,0,-15863])
})
