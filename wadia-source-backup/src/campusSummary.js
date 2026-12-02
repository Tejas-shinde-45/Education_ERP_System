import { billBalance } from './studentOperations.js'

export function campusSummary({ campus, operations }) {
  const students = campus.accounts.filter(item => item.active && item.role === 'Student')
  const staff = campus.accounts.filter(item => item.active && item.role === 'Faculty')
  const byYear = new Map(), gender = new Map(), days = new Map(), byStudent = new Map()
  const total = { attended: 0, records: 0 }
  const recentTerm = 'Fall 2025'
  const by_department = [...new Set(staff.map(person => person.department))].map(name => {
    const faculty_count = staff.filter(person => person.department === name).length
    const hours = operations.schedule.filter(row => row.department === name && row.term === recentTerm).reduce((sum, row) => {
      const minutes = text => Number(text.split(':')[0]) * 60 + Number(text.split(':')[1])
      return sum + (minutes(row.end) - minutes(row.start)) / 60
    }, 0)
    return { name, faculty_count, student_count: students.filter(person => person.department === name).length,
      average_weekly_hours: Math.round(hours * 10 / faculty_count) / 10 }
  })
  for (const applicant of operations.applicants) {
    const year = applicant.term.split(' ').at(-1)
    const item = byYear.get(year) || { year, enrolled: 0, target: 0 }
    if (applicant.status === 'Admitted') item.enrolled += 1
    item.target += 1
    byYear.set(year, item)
  }
  for (const person of students) gender.set(person.gender || 'Undisclosed', (gender.get(person.gender || 'Undisclosed') || 0) + 1)
  for (const session of campus.attendance.filter(item => item.year === '2025–26')) {
    const day = days.get(session.date) || { day: session.date, attended: 0, records: 0 }
    for (const [id, status] of Object.entries(session.entries)) {
      if (status === 'Excused') continue
      const count = ['Present', 'Late'].includes(status) ? 1 : 0
      const student = byStudent.get(id) || { attended: 0, records: 0 }
      for (const item of [total, day, student]) { item.attended += count; item.records += 1 }
      byStudent.set(id, student)
    }
    if (day.records) days.set(session.date, day)
  }
  const pct = ({ attended, records }) => records ? Math.round(attended * 1000 / records) / 10 : 0
  const finance = { collected: 0, invoiced: 0, outstanding: 0 }
  for (const bill of operations.bills) {
    const balance = billBalance(operations, bill)
    finance.collected += balance.collected / 100
    finance.invoiced += bill.amount / 100
    finance.outstanding += balance.outstanding / 100
  }
  return { local: true, students: { active: students.length, admissions_by_year: [...byYear.values()].sort((a, b) => a.year.localeCompare(b.year)),
    gender_distribution: [...gender].map(([gender, count]) => ({ gender, count })) },
    faculty: { active: staff.length, by_department },
    attendance: { rate: pct(total), records: total.records, daily: [...days.values()].sort((a, b) => a.day.localeCompare(b.day)).map(day => ({ day: day.day, rate: pct(day) })),
      below75: [...byStudent.values()].filter(item => pct(item) < 75).length },
    finance,
    schedule: operations.schedule.filter(item => item.term === recentTerm && item.day === 'Tuesday').slice(0, 6).map(item => ({
      time: item.start + ' – ' + item.end, course: item.course, faculty: item.instructor, room: item.room, status: 'Scheduled',
    })),
  }
}
