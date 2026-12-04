import { useState } from 'react'
import { overviewChoice } from './moduleDirectory'
import { Panel, Select } from './AcademicWorkspace'
import { Action, dateTime, Field, OperationForm, OperationTable, today } from './OperationsUI'
import { aidTypes, billBalance, financeAction, money, parseMoney, paymentModes, refundable } from './studentOperations'
import { years } from './academicData'
import { exportReport } from './academicExports'

const views = ['Invoices', 'Payments & reconciliation', 'Refunds', 'Scholarships & financial aid']
const formTitles = {
  payment: 'Record payment', reconcile: 'Reconcile payment', refund: 'Request refund',
  'process-refund': 'Process refund', 'reject-refund': 'Reject refund', award: 'Create award',
}
const dateLabel = {
  payment: 'Payment date', reconcile: 'Statement date', refund: 'Request date', award: 'Award date',
}

function FinanceForm({ editor, data, close, onSave }) {
  const { action, id } = editor
  const [invoiceId, setInvoiceId] = useState(id || data.bills[0]?.id || '')
  const bill = data.bills.find(item => item.id === invoiceId)
  const payment = data.payments.find(item => item.id === id)
  const billChoices = data.bills.filter(item => billBalance(data, item).outstanding > 0)
    .map(item => [item.id, item.id + ' · ' + item.student])
  const amount = action === 'reconcile' && payment ? (payment.amount / 100).toFixed(2) : undefined
  const hasAmount = ['payment', 'reconcile', 'refund', 'award'].includes(action)
  return <Panel title={formTitles[action]} subtitle={payment
    ? payment.reference + ' · ' + money(payment.amount)
    : action === 'payment' || action === 'award'
      ? 'Demo ledger entry. No funds are transferred.'
      : 'Record a decision in the demo ledger.'}>
    <OperationForm close={close} submit={formTitles[action]} onSave={fields => onSave(action, {
      ...fields, id, invoiceId, paymentId: id,
    })}>
      {(action === 'payment' || action === 'award') && <>
        <Field label="Invoice" name="invoiceId" choices={billChoices} value={invoiceId}
          onChange={event => setInvoiceId(event.target.value)}/>
        {bill && <p className="academic-message">Outstanding · {money(billBalance(data, bill).outstanding)}</p>}
      </>}
      {hasAmount && <Field label={action === 'reconcile' ? 'Statement amount (₹)' : 'Amount (₹)'} name="amount"
        type="number" min="0.01" max="99999999.99" step="0.01" defaultValue={amount}/>}
      {dateLabel[action] && <Field label={dateLabel[action]} name="date" type="date" defaultValue={today()}
        min={action === 'reconcile' ? payment?.date : action === 'refund' ? payment?.statement?.date : undefined} max={today()}/>}
      {action === 'payment' && <Field label="Payment method" name="mode" choices={paymentModes}/>}
      {['payment', 'reconcile', 'process-refund'].includes(action) && <Field name="reference" maxLength={80}
        label={action === 'reconcile' ? 'Bank statement reference' : action === 'process-refund' ? 'Refund transaction reference' : 'Payment reference'}/>}
      {['refund', 'reject-refund'].includes(action) && <Field label="Reason" name="reason" maxLength={240}/>}
      {action === 'award' && <>
        <Field label="Award type" name="type" choices={aidTypes}/>
        <Field label="Award name" name="title" maxLength={100}/>
      </>}
    </OperationForm>
  </Panel>
}

export default function StudentFinance({ data, update, students = [] }) {
  const [view, setView] = useState(() => overviewChoice(views, views[0]))
  const [editor, setEditor] = useState(null)
  const [invoiceFilter, setInvoiceFilter] = useState('')
  const [notice, setNotice] = useState('')
  const [newInvoice, setNewInvoice] = useState(false)
  const bills = new Map(data.bills.map(bill => [bill.id, bill]))
  const payments = new Map(data.payments.map(payment => [payment.id, payment]))
  const inScope = id => !invoiceFilter || id === invoiceFilter
  const open = (action, id) => { setNotice(''); setEditor({ action, id }) }

  function perform(action, fields) {
    const updated = financeAction(data, action, fields)
    update(updated)
    setEditor(null)
    setNotice({
      payment: 'Payment recorded. It is ready for reconciliation.',
      reconcile: 'Payment reconciled with the statement.',
      refund: 'Refund requested.',
      'process-refund': 'Refund processed and the invoice balance updated.',
      'reject-refund': 'Refund rejected.',
      award: 'Award recorded. Apply it to credit the invoice.',
      'apply-award': 'Award applied to the invoice.',
      'cancel-award': 'Award cancelled.',
    }[action])
    if (action === 'payment') setView(views[1])
    if (action === 'refund') setView(views[2])
    if (action === 'award') setView(views[3])
  }

  function apply(action, id) {
    try { perform(action, { id }) }
    catch (error) { setNotice(error.message) }
  }

  async function receipt(payment) {
    try {
      const bill = bills.get(payment.invoiceId)
      await exportReport('PDF', 'Demo payment receipt', ['Invoice', 'Student', 'Date', 'Method', 'Reference', 'Amount (INR)'],
        [[bill.id, bill.student, payment.date, payment.mode, payment.reference, payment.amount / 100]], ['Fictional transaction'])
    } catch { setNotice('The receipt could not be generated. Please try again.') }
  }

  let headers
  let rows
  let actions
  if (view === views[0]) {
    headers = ['Invoice', 'Student', 'Department', 'Due', 'Billed', 'Net collected', 'Applied aid', 'Outstanding', 'Status']
    rows = data.bills.filter(bill => inScope(bill.id)).map(bill => {
      const balance = billBalance(data, bill)
      const status = balance.outstanding ? (balance.collected || balance.applied ? 'Partially paid' : 'Outstanding') : 'Paid'
      return { id: bill.id, status: 8, cells: [
        bill.id, bill.student, bill.department, bill.due, money(bill.amount), money(balance.collected),
        money(balance.applied), money(balance.outstanding), status,
      ] }
    })
    actions = id => billBalance(data, bills.get(id)).outstanding > 0 ? <div className="academic-row-actions">
      <Action onClick={() => open('payment', id)}>Record payment</Action>
      <Action onClick={() => open('award', id)}>Create award</Action>
    </div> : null
  } else if (view === views[1]) {
    headers = ['Reference', 'Invoice', 'Student', 'Date', 'Method', 'Amount', 'Statement reference', 'Statement date', 'Status']
    rows = data.payments.filter(payment => inScope(payment.invoiceId)).map(payment => ({
      id: payment.id, status: 8, cells: [payment.reference, payment.invoiceId, bills.get(payment.invoiceId).student,
        payment.date, payment.mode, money(payment.amount), payment.statement?.reference || '—',
        payment.statement?.date || '—', payment.statement ? 'Reconciled' : 'Unreconciled'],
    }))
    actions = id => {
      const payment = payments.get(id)
      return <div className="academic-row-actions">
        {!payment.statement && <Action onClick={() => open('reconcile', id)}>Reconcile</Action>}
        {payment.statement && refundable(data, payment) > 0 && <Action onClick={() => open('refund', id)}>Request refund</Action>}
        <Action onClick={() => receipt(payment)}>Receipt</Action>
      </div>
    }
  } else if (view === views[2]) {
    headers = ['Payment reference', 'Invoice', 'Amount', 'Requested', 'Reason', 'Status', 'Refund reference', 'Decision date', 'Decision note']
    rows = data.refunds.filter(refund => inScope(payments.get(refund.paymentId).invoiceId)).map(refund => {
      const payment = payments.get(refund.paymentId)
      return { id: refund.id, status: 5, cells: [payment.reference, payment.invoiceId, money(refund.amount),
        refund.date, refund.reason, refund.status, refund.reference || '—',
        refund.decidedAt ? dateTime(refund.decidedAt) : '—', refund.decisionNote || '—'] }
    })
    actions = id => data.refunds.find(item => item.id === id).status === 'Requested' ? <div className="academic-row-actions">
      <Action onClick={() => open('process-refund', id)}>Process</Action>
      <Action onClick={() => open('reject-refund', id)}>Reject</Action>
    </div> : null
  } else {
    headers = ['Award', 'Type', 'Invoice', 'Student', 'Date', 'Amount', 'Status']
    rows = data.awards.filter(award => inScope(award.invoiceId)).map(award => ({
      id: award.id, status: 6, cells: [award.title, award.type, award.invoiceId, bills.get(award.invoiceId).student,
        award.date, money(award.amount), award.status],
    }))
    actions = id => data.awards.find(item => item.id === id).status === 'Awarded' ? <div className="academic-row-actions">
      <Action onClick={() => apply('apply-award', id)}>Apply to invoice</Action>
      <Action onClick={() => apply('cancel-award', id)}>Cancel award</Action>
    </div> : null
  }

  return <div className="workspace-content academic-workspace">
    <div className="workspace-controls academic-controls">
      <Select label="Finance workspace" value={view} onChange={value => { setView(value); setEditor(null) }} choices={views}/>
      <Select label="Invoice" value={invoiceFilter} onChange={value => { setInvoiceFilter(value); setEditor(null) }}
        choices={[[ '', 'All invoices' ], ...data.bills.map(bill => [bill.id, bill.id + ' · ' + bill.student])]}/>
      <p className="academic-message">Demo finance · No real transactions</p>
    </div>
    {view === views[0] && students.length > 0 && <Action onClick={() => setNewInvoice(true)}>Create student invoice</Action>}
    {view === views[0] && newInvoice && <Panel title="New student invoice" subtitle="Link this demo invoice to an enrolled student.">
      <OperationForm close={() => setNewInvoice(false)} submit="Create invoice" onSave={fields => {
        const student = students.find(item => item.id === fields.studentId)
        if (!student) throw new Error('Choose an enrolled student.')
        const id = 'INV-' + crypto.randomUUID().slice(0, 8).toUpperCase()
        const bill = { id, studentId: student.id, student: student.name, department: student.department,
          year: fields.year, amount: parseMoney(fields.amount), due: fields.due }
        update({ ...data, bills: [...data.bills, bill] })
        setInvoiceFilter('')
        setNewInvoice(false)
        setNotice('Invoice created for ' + student.name + '.')
      }}>
        <Field name="studentId" label="Student" choices={[[ '', 'Choose student' ], ...students.map(item => [item.id, item.name + ' · ' + (item.prn || item.id)])]}/>
        <Field name="year" label="Academic year" choices={years}/>
        <Field name="amount" label="Amount (INR)" type="number" min="0.01" max="99999999.99" step="0.01"/>
        <Field name="due" label="Due date" type="date"/>
      </OperationForm>
    </Panel>}
    {notice && <p role="status" className="academic-message">{notice}</p>}
    {editor && <FinanceForm key={editor.action + editor.id} editor={editor} data={data} close={() => setEditor(null)} onSave={perform}/>}
    <OperationTable key={view} title={view === views[0] ? 'Invoice register' : view} headers={headers} rows={rows}
      filters={[invoiceFilter || 'All invoices']} actions={actions}/>
  </div>
}
