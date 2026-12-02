import { invoices, sessions, students } from './data.js'

export const terms = ['Fall 2025', 'Spring 2026', 'Fall 2026']
export const weekdays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
export const cohorts = ['Year 1 · A', 'Year 1 · B', 'Year 2 · A', 'Year 2 · B', 'Year 3 · A', 'Year 4 · A']
export const departments = ['Computer Science', 'Engineering', 'Business', 'Life Sciences', 'Arts & Humanities']
export const paymentModes = ['UPI', 'Bank transfer', 'Card', 'Cash', 'Cheque']
export const decisions = ['Under review', 'Admitted', 'Waitlisted', 'Rejected']
export const aidTypes = ['Scholarship', 'Financial aid']
const applicantStates = ['Under review', 'Submitted', 'Waitlisted', 'Admitted', 'Rejected']

export function seedStudentOperations() {
  const schedule = sessions.map((session, index) => {
    const [start, end] = session.time.split(' – ')
    return {
      id: 'class-' + index, course: session.course, instructor: session.faculty,
      room: session.room, day: 'Tuesday', term: terms[0], start, end,
      department: departments[index === 2 ? 1 : 0], cohort: cohorts[2],
    }
  })
  const bills = invoices.map(invoice => ({
    id: invoice.id, student: invoice.student, department: invoice.department, due: invoice.due,
    amount: Number(invoice.amount.replace(/\D/g, '')) * 100, year: '2025–26',
  }))
  const payments = bills.filter(bill => invoices.find(invoice => invoice.id === bill.id).status === 'Paid').map(bill => ({
    id: 'payment-' + bill.id, invoiceId: bill.id, amount: bill.amount,
    mode: 'Bank transfer', reference: 'DEMO-TRANSFER-01', date: '2025-11-17',
    statement: { reference: 'DEMO-STATEMENT-01', date: '2025-11-17' },
  }))
  const applicants = ['Tanvi Rao', 'Reyansh Kulkarni', 'Aisha Menon', 'Arjun Iyer', 'Anika Shah'].map((name, index) => ({
    id: 'APP-2026-00' + (index + 1), name, department: departments[index], term: terms[2],
    programme: students[index].program, status: applicantStates[index],
    history: index === 1 ? [] : [{
      status: applicantStates[index], reason: 'Illustrative registrar decision.',
      author: 'Admissions admin', date: '2025-11-18T09:30:00Z',
    }],
  }))
  return { schedule, applicants, bills, payments, refunds: [], awards: [] }
}

const canonical = value => value.trim().replace(/\s+/g, ' ').toLowerCase()
const same = (left, right) => canonical(left) === canonical(right)

export function timetableConflicts(candidate, schedule) {
  if (!candidate.start || !candidate.end || candidate.end <= candidate.start) return []
  return schedule.flatMap(item => {
    if (item.id === candidate.id || item.term !== candidate.term || item.day !== candidate.day ||
      candidate.start >= item.end || candidate.end <= item.start) return []
    const reasons = []
    if (same(item.instructor, candidate.instructor)) reasons.push('Faculty')
    if (same(item.room, candidate.room)) reasons.push('Room')
    const candidateCohorts = candidate.cohorts || [candidate.cohort]
    const itemCohorts = item.cohorts || [item.cohort]
    if (item.department === candidate.department && candidateCohorts.some(cohort => itemCohorts.includes(cohort))) reasons.push('Cohort')
    return reasons.length ? [{ item, reasons }] : []
  })
}

export function parseMoney(value) {
  const text = String(value).trim()
  if (!/^\d{1,8}(?:\.\d{1,2})?$/.test(text)) throw new Error('Enter a valid rupee amount with up to two decimal places.')
  const amount = Math.round(Number(text) * 100)
  if (amount <= 0) throw new Error('Enter an amount greater than zero.')
  return amount
}

const moneyFormat = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' })
export const money = paise => moneyFormat.format(paise / 100)
const sum = rows => rows.reduce((total, row) => total + row.amount, 0)

export function billBalance(data, bill) {
  const payments = data.payments.filter(payment => payment.invoiceId === bill.id)
  const paymentIds = new Set(payments.map(payment => payment.id))
  const refunded = sum(data.refunds.filter(refund => paymentIds.has(refund.paymentId) && refund.status === 'Processed'))
  const applied = sum(data.awards.filter(award => award.invoiceId === bill.id && award.status === 'Applied'))
  const collected = sum(payments) - refunded
  return { applied, refunded, collected, outstanding: bill.amount - collected - applied }
}

export function refundable(data, payment) {
  return payment.amount - sum(data.refunds.filter(refund => refund.paymentId === payment.id && refund.status !== 'Rejected'))
}

function requireRecord(rows, id, label) {
  const record = rows.find(item => item.id === id)
  if (!record) throw new Error(label + ' could not be found.')
  return record
}

export function financeAction(data, action, fields) {
  const id = () => crypto.randomUUID()
  const transactionDate = () => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fields.date || '')) throw new Error('Enter a transaction date.')
    const date = new Date(fields.date + 'T00:00:00Z')
    if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== fields.date) {
      throw new Error('Enter a valid transaction date.')
    }
    return fields.date
  }
  const ref = () => {
    const reference = fields.reference?.trim()
    if (!reference) throw new Error('Enter a transaction reference.')
    return reference
  }
  if (action === 'payment' || action === 'award') {
    const bill = requireRecord(data.bills, fields.invoiceId, 'Invoice')
    const amount = parseMoney(fields.amount)
    const { outstanding } = billBalance(data, bill)
    if (action === 'award') {
      const reserved = sum(data.awards.filter(award => award.invoiceId === bill.id && award.status === 'Awarded'))
      if (!aidTypes.includes(fields.type) || !fields.title?.trim()) throw new Error('Choose an award type and enter its name.')
      if (amount > outstanding - reserved) throw new Error('This award exceeds the unallocated invoice balance.')
      return { ...data, awards: [...data.awards, {
        id: id(), invoiceId: bill.id, amount, title: fields.title.trim(), type: fields.type,
        status: 'Awarded', date: transactionDate(),
      }] }
    }
    const reference = ref()
    if (amount > outstanding) throw new Error('The payment exceeds the outstanding invoice balance.')
    if (!paymentModes.includes(fields.mode)) throw new Error('Choose a valid payment method.')
    if (data.payments.some(payment => same(payment.reference, reference))) throw new Error('This payment reference is already recorded.')
    return { ...data, payments: [...data.payments, {
      id: id(), invoiceId: bill.id, amount, mode: fields.mode, reference, date: transactionDate(), statement: null,
    }] }
  }
  if (action === 'reconcile' || action === 'refund') {
    const payment = requireRecord(data.payments, fields.paymentId, 'Payment')
    const amount = parseMoney(fields.amount)
    const date = transactionDate()
    if (action === 'reconcile') {
      const reference = ref()
      if (payment.statement) throw new Error('This payment has already been reconciled.')
      if (amount !== payment.amount) throw new Error('The statement amount must match the recorded payment.')
      if (date < payment.date) throw new Error('The statement date cannot be before the payment date.')
      if (data.payments.some(item => item.statement && same(item.statement.reference, reference))) {
        throw new Error('This statement reference is already matched to a payment.')
      }
      return { ...data, payments: data.payments.map(item => item.id === payment.id
        ? { ...item, statement: { reference, date } } : item) }
    }
    if (!payment.statement) throw new Error('Reconcile the payment before requesting a refund.')
    if (date < payment.statement.date) throw new Error('The request date cannot be before reconciliation.')
    if (amount > refundable(data, payment)) throw new Error('This amount exceeds the refundable balance.')
    if (!fields.reason?.trim()) throw new Error('Enter a refund reason.')
    return { ...data, refunds: [...data.refunds, {
      id: id(), paymentId: payment.id, amount, reason: fields.reason.trim(),
      status: 'Requested', date,
    }] }
  }
  if (action === 'process-refund' || action === 'reject-refund') {
    const refund = requireRecord(data.refunds, fields.id, 'Refund')
    if (refund.status !== 'Requested') throw new Error('Only requested refunds can be updated.')
    const processing = action === 'process-refund'
    const reference = processing ? ref() : ''
    if (processing && data.refunds.some(item => item.reference && same(item.reference, reference))) {
      throw new Error('This refund reference is already recorded.')
    }
    if (!processing && !fields.reason?.trim()) throw new Error('Enter a rejection reason.')
    return { ...data, refunds: data.refunds.map(item => item.id === refund.id ? {
      ...item, status: processing ? 'Processed' : 'Rejected', reference,
      decisionNote: fields.reason?.trim() || '', decidedAt: new Date().toISOString(),
    } : item) }
  }
  if (action === 'apply-award' || action === 'cancel-award') {
    const award = requireRecord(data.awards, fields.id, 'Award')
    if (award.status !== 'Awarded') throw new Error('Only pending awards can be updated.')
    if (action === 'apply-award') {
      const bill = requireRecord(data.bills, award.invoiceId, 'Invoice')
      if (award.amount > billBalance(data, bill).outstanding) throw new Error('The invoice balance is now below this award. Cancel and reissue it to apply a smaller amount.')
    }
    return { ...data, awards: data.awards.map(item => item.id === award.id
      ? { ...item, status: action === 'apply-award' ? 'Applied' : 'Cancelled' } : item) }
  }
  throw new Error('Unknown finance action.')
}
