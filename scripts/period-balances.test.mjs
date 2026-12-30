import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import ts from 'typescript'
import { reconcilePeriods } from '../src/lib/periodBalances.ts'
import { calculateBalances, previewHistory } from '../src/lib/expenses.ts'

// Load the same card functions without a browser or Supabase connection.
const cards = {}
const code = ts.transpileModule(readFileSync('src/lib/groupCardBalances.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText
vm.runInNewContext(code, { exports: cards, require: () => ({}) })
const ids = ['a','b','c','d']
const nov = '2026-11', dec = '2026-12', jan = '2027-01'
const share = (user_id, amount_cents) => ({ user_id, amount_cents })
function bill(month = dec, amount = 10000, debtor = 'a', payer = 'b', id = month) {
  const shares = [share(debtor, amount)]
  return { id, amount_cents: amount, paid_by: payer, rounding_remainder_cents: 0, shares,
    expense_date: month + '-01', installments: [
      { installment_number: 1, due_date: month + '-01', shares, amount_cents: amount },
    ] }
}
function pay(amount_cents, paid_by = 'a', received_by = 'b', month = dec) {
  return { id: 'p', amount_cents, paid_by, received_by, status: 'paid', settlement_date: month + '-02' }
}
const market = bill(dec, 30000)
market.shares = market.installments[0].shares = ['a','b','c'].map(id => share(id,10000))
const values = rows => rows.map(r => r.balance_cents)
const result = (expenses = [], payments = []) => reconcilePeriods(expenses, ids, payments, dec)
const open = (...args) => values(result(...args).current)
const summary = r => r.periods.map(p => [p.month, cards.totalOutstandingCents(p.balances)])
const zero = [0,0,0,0], full = [-10000,10000,0,0]
const two = [bill(nov),bill(dec,15000)]
const refunded = (expenses, payments) => {
  const { refunds } = previewHistory(expenses,payments,ids,null,['p'])
  return payments.filter(p => !refunds.includes(p))
}
test('01 vazio', () => assert.deepEqual(open(),zero))
test('02 duas pessoas', () => assert.deepEqual(open([bill()]),full))
test('03 mercado em três partes', () => {
  const r = result([market])
  assert.deepEqual(values(r.current),[-10000,20000,-10000,0])
  assert.deepEqual(summary(r),[[dec,20000]])
})
test('04 crédito apenas no mês', () => {
  const r = result([market])
  assert.deepEqual(r.current,r.accumulated)
  assert.deepEqual(values(r.advances),zero)
})
test('05 dívida anterior', () => {
  assert.deepEqual(open([bill(nov)]),zero)
  assert.deepEqual(summary(result([bill(nov)])),[[nov,10000]])
})
test('06 quitação', () => assert.deepEqual(result([bill()],[pay(10000)]).periods,[]))
test('07 parcial', () => assert.deepEqual(open([bill()],[pay(6000)]),[-4000,4000,0,0]))
test('08 excesso', () => {
  const r = result([bill()],[pay(12000)])
  assert.deepEqual(values(r.advances),[2000,-2000,0,0])
  assert.deepEqual(values(r.current),zero)
})
test('09 pendente', () => assert.deepEqual(open([bill()],[{...pay(10000),status:'pending'}]),full))
test('10 reembolso sai da leitura ativa', () => assert.deepEqual(open([bill()],refunded([bill()],[pay(9000)])),full))
test('11 exclusão mantém acerto válido', () => {
  const r = result([],[pay(10000)])
  assert.deepEqual(values(r.advances),[10000,-10000,0,0])
  assert.deepEqual(r.accumulated,previewHistory([market],[pay(10000)],ids,market,[]).balances)
})
test('12 exclusão com devolução', () => assert.deepEqual(values(result([],refunded([],[pay(10000)])).accumulated),zero))
test('13 FIFO novembro e dezembro', () => {
  const r = result(two,[pay(15000)])
  assert.deepEqual(summary(r),[[dec,10000]])
  assert.deepEqual(values(r.competence),[-15000,15000,0,0])
  assert.deepEqual(values(r.payments),[15000,-15000,0,0])
})
test('14 FIFO em três meses', () => assert.deepEqual(summary(result([...two,bill(jan)],[pay(11000)])),[[dec,14000],[jan,10000]]))
test('15 dois credores e dois devedores', () => assert.deepEqual(open([bill(),bill(dec,700,'c','d')]),[-10000,10000,-700,700]))
test('16 troca de posição', () => assert.deepEqual(open([bill(nov),bill(dec,12000,'b','a')]),[2000,-2000,0,0]))
const schedule = bill(nov,10001)
schedule.installments = [bill(dec,5000).installments[0],{...bill(jan,5001).installments[0], installment_number:2}]
test('17 parcela futura sem duplicação', () => assert.deepEqual(summary(result([schedule])),[[dec,5000],[jan,5001]]))
test('18 centavo residual na última parcela', () => {
  const e = structuredClone(schedule)
  e.shares[0].amount_cents--
  e.installments[1].shares[0].amount_cents--
  e.rounding_remainder_cents = 1
  assert.deepEqual(summary(result([e])),[[dec,5000],[jan,5000]])
})
test('19 recorrência materializada', () => assert.deepEqual(summary(result(two.map(e=>({...e,recurring_series_id:'r'})))),[[nov,10000],[dec,15000]]))
test('20 inativo com histórico', () => {
  const members = ids.map(user_id=>({user_id,active:user_id!=='d'}))
  const r = reconcilePeriods([bill(nov,99,'d')],members.map(m=>m.user_id),[],dec)
  assert.equal(r.periods[0].balances[3].balance_cents,-99)
})
test('21 retroativa muda prioridade', () => assert.deepEqual(summary(result([...two,bill('2026-10')],[pay(15000)])),[[nov,5000],[dec,15000]]))
test('22 mesma data', () => assert.deepEqual(summary(result([bill(),bill(dec,12,'a','b','x')])),[[dec,10012]]))
test('23 ordem de parcelas', () => assert.deepEqual(result([schedule]),result([{...schedule,installments:[...schedule.installments].reverse()}])))
test('24 acerto importado Splitwise', () => assert.deepEqual(open([bill()],[{...pay(10000),payment_method:'splitwise'}]),zero))
test('25 compensação indireta usa o mês mais recente', () => {
  const r = result([bill(nov),bill(dec,10000,'b','c')])
  assert.deepEqual(values(r.current),[-10000,0,10000,0])
  assert.deepEqual(r.current,r.accumulated)
})
test('26 card e grupo', () => {
  const r = result(two,[pay(15000)])
  const card = cards.summarizeGroupBalances(calculateBalances(two,ids,undefined,[pay(15000)]),'b')
  assert.equal(card.personalCents,r.accumulated[1].balance_cents)
  assert.equal(card.outstandingCents,cards.totalOutstandingCents(r.current))
})
test('antecipação abate parcela futura', () => assert.deepEqual(summary(result([bill(jan)],[pay(4000)])),[[jan,6000]]))
test('cronograma incompleto e total inseguro são recusados', () => {
  assert.throws(()=>result([{...bill(),installments:[]}]))
  assert.throws(()=>cards.totalOutstandingCents([{balance_cents:-Number.MAX_SAFE_INTEGER},{balance_cents:-1}]))
})
test('500 carteiras sintéticas reproduzíveis', () => {
  let seed = 30122026
  const random = n => (seed = (Math.imul(1664525,seed) + 1013904223) >>> 0) % n
  for (let k=0;k<500;k++) {
    const expenses=[], payments=[]
    for (let i=0;i<20;i++) {
      const a=random(4), b=(a+1+random(3))%4, amount=1+random(50000), month=[nov,dec,jan][random(3)]
      if (random(5)<2) payments.push({...pay(amount,ids[a],ids[b],month),id:String(i)})
      else expenses.push(bill(month,amount,ids[a],ids[b],String(i)))
    }
    const r=result(expenses,payments)
    assert.deepEqual(r.accumulated,calculateBalances(expenses,ids,undefined,payments))
    assert.deepEqual(r,result([...expenses].reverse(),[...payments].reverse()))
    const parts=[r.advances,...r.periods.map(p=>p.balances)]
    for (const rows of parts) assert.equal(values(rows).reduce((a,b)=>a+b,0),0)
    for (const i of ids.keys()) assert.equal(parts.reduce((n,rows)=>n+rows[i].balance_cents,0),r.accumulated[i].balance_cents)
    assert.equal(parts.reduce((n,rows)=>n+cards.totalOutstandingCents(rows),0),cards.totalOutstandingCents(r.accumulated))
  }
})
test('datas distintas e inversão da ordem de membros preservam as posições', () => {
  const expenses = [bill(nov,8000),bill(dec,5000,'b','c'),bill(jan,2000,'d','a')]
  const a = result(expenses)
  const b = reconcilePeriods(expenses,[...ids].reverse(),[],dec)
  assert.deepEqual(summary(a),[[nov,3000],[dec,3000],[jan,2000]])
  assert.deepEqual(a.periods,b.periods.map(p=>({...p,balances:p.balances.reverse()})))
})
