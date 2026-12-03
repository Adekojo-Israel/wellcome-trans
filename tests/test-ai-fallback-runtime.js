const fs = require('fs');
const vm = require('vm');
const source = fs.readFileSync(require('path').join(__dirname, '../scripts/app.js'), 'utf8');
const start = source.indexOf('function manualAssistantFallback(question) {');
const end = source.indexOf('\nasync function askWellcomeAI(question) {', start);
if (start < 0 || end < 0) throw new Error('Could not locate fallback function');
const fn = source.slice(start, end);
const context = {
  state: {
    orders: [
      { id:'o1', customer:'Ada', description:'Website', amount:50000, status:'partially_paid', transactionDate:'2026-11-05', createdAt:'2026-11-05' },
      { id:'o2', customer:'Bola', description:'Branding', amount:30000, status:'pending', transactionDate:'2026-10-12', createdAt:'2026-10-12' },
    ],
    payments: [
      { id:'p1', orderId:'o1', customer:'Ada', amount:20000, method:'Bank transfer', status:'recorded', transactionDate:'2026-11-06', createdAt:'2026-11-06' },
      { id:'p2', customer:'Unknown', amount:10000, method:'Cash', status:'recorded', transactionDate:'2026-11-07', createdAt:'2026-11-07' },
    ],
    expenses: [{ title:'Transport', category:'Transport', amount:5000, transactionDate:'2026-11-08', createdAt:'2026-11-08' }],
    customers: [{name:'Ada'},{name:'Bola'}], evidence: []
  },
  money: value => `₦${Number(value||0).toLocaleString('en-NG')}`,
  isFinancialPayment: p => p.status !== 'reversed' && !p.isSplitParent,
  outstandingForOrder: o => Math.max(0, Number(o.amount||0) - (o.id==='o1'?20000:0)),
  receivedForOrder: id => id==='o1'?20000:0,
  evidenceLinkLabel: () => 'Unlinked document'
};
vm.createContext(context);
vm.runInContext(`${fn}; this.fallback = manualAssistantFallback;`, context);
const assert = (condition, message) => { if (!condition) throw new Error(message); };
const owed = context.fallback('Who owes me money?');
assert(owed.includes('Ada') && owed.includes('₦30,000'), 'Outstanding balance calculation failed');
const expenses = context.fallback('How much did I spend?');
assert(expenses.includes('₦5,000.00') || expenses.includes('₦5,000') && expenses.includes('Transport'), 'Expense summary failed');
const payments = context.fallback('Show payments not matched to orders');
assert(payments.includes('₦10,000') && payments.includes('Unknown'), 'Unlinked payment report failed');
const stock = context.fallback('How much stock do I have?');
assert(stock.toLowerCase().includes('inventory or stock ledger'), 'Inventory limitation disclosure failed');
const unclear = context.fallback('Please analyse this for me');
assert(unclear.includes('Are you asking about'), 'Clarifying question failed');
console.log('PASS: local fallback runtime tests — balances, expenses, unlinked payments, inventory disclosure and clarification');
