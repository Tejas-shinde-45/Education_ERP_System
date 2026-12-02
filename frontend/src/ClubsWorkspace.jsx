import { useState } from 'react'
import { ExportButtons, Panel, RecordsTable } from './AcademicWorkspace'
import { Action, Field, OperationForm } from './OperationsUI'
import { activityRegister, displayPerson, has, isAdmin, uid } from './campusData'
import { approvalState, deliveryState } from './activityOperations'

export default function Clubs({ data, account, save, openActivities }) {
  const [creating, setCreating] = useState(false)
  const [selected, setSelected] = useState('')
  const clubs = data.campus.clubs || []
  const canCreate = account.role === 'Student'
  const visible = clubs.filter(item => isAdmin(account) || item.ownerId === account.id || has(account, 'HOD') && item.department === account.department)
  const current = visible.find(item => item.id === selected) || visible[0]
  const records = (data.registers[activityRegister] || []).filter(item => item.clubId === current?.id && current)
  const headers = ['Activity', 'Date', 'Approval', 'Delivery', 'Report']
  const rows = records.map(item => ({ id: item.id, cells: [item.title, item.date, approvalState(item), deliveryState(item), item.completion?.status || 'Pending'] }))
  return <div className="academic-workspace campus-stack">
    <Panel title={canCreate ? 'My clubs' : 'Student clubs'} subtitle="View club activity proposals and completion reports.">
      {canCreate && <Action onClick={() => setCreating(true)}>Create club</Action>}
      {creating && canCreate && <OperationForm close={() => setCreating(false)} submit="Create demo club" onSave={fields => {
        const name = fields.name.trim()
        const focus = fields.focus.trim()
        if (!name || !focus || !account.department) throw new Error('Enter a club name and focus. A department is required.')
        if (clubs.some(item => item.department === account.department && item.name.toLowerCase() === name.toLowerCase())) {
          throw new Error('A club with this name already exists in your department.')
        }
        const club = { id: uid(), name, focus, ownerId: account.id, department: account.department }
        save('clubs', [...clubs, club], 'Created student club', club.id, null, club)
        setSelected(club.id)
        setCreating(false)
      }}>
        <Field name="name" label="Club name" maxLength={100}/>
        <Field name="focus" label="Club focus" maxLength={200}/>
      </OperationForm>}
      <RecordsTable headers={['Club', 'Department', 'Student owner', 'Focus']}
        rows={visible.map(item => ({ id: item.id, cells: [item.name, item.department, displayPerson(data.campus, item.ownerId), item.focus] }))}
        actions={id => <Action onClick={() => setSelected(id)}>Open club</Action>}/>
    </Panel>
    {current && <Panel title={current.name} subtitle={current.focus}>
      <div className="campus-actions">
        {current.ownerId === account.id && <Action onClick={() => openActivities({ clubId: current.id, create: true })}>Propose a club activity</Action>}
        <ExportButtons title={current.name + ' · activity reports'} headers={headers} rows={rows.map(item => item.cells)}/>
      </div>
      <RecordsTable headers={headers} rows={rows} actions={id => <Action onClick={() => openActivities({ clubId: current.id, activityId: id })}>Open report and activity</Action>}/>
    </Panel>}
  </div>
}
