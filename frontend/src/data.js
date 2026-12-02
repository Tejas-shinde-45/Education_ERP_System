export const admissionTrend = [
  { year: '2020', enrolled: 2180, target: 2400 }, { year: '2021', enrolled: 2460, target: 2500 },
  { year: '2022', enrolled: 2710, target: 2700 }, { year: '2023', enrolled: 2890, target: 2900 },
  { year: '2024', enrolled: 3180, target: 3100 }, { year: '2025', enrolled: 3460, target: 3400 },
]

export const genderMix = [{ name: 'Women', value: 54 }, { name: 'Men', value: 44 }, { name: 'Non-binary / undisclosed', value: 2 }]

export const departments = [
  { name: 'Computer Science', students: 2480, faculty: 86, hours: 18.4, target: 20 },
  { name: 'Engineering', students: 1920, faculty: 74, hours: 17.2, target: 19 },
  { name: 'Business', students: 1640, faculty: 68, hours: 16.8, target: 18 },
  { name: 'Life Sciences', students: 1380, faculty: 63, hours: 15.6, target: 18 },
  { name: 'Arts & Humanities', students: 1120, faculty: 58, hours: 14.9, target: 17 },
]

export const attendanceTrend = Array.from({ length: 30 }, (_, i) => ({
  day: `${String(i + 1).padStart(2, '0')}`,
  rate: Math.round(86 + Math.sin(i * 0.62) * 4 + (i % 7 === 5 || i % 7 === 6 ? -5 : 0)),
}))

export const feeCollection = [
  { name: 'Computer Science', collected: 4.8, pending: 1.2 }, { name: 'Engineering', collected: 3.9, pending: 1.4 },
  { name: 'Business', collected: 3.1, pending: 0.8 }, { name: 'Life Sciences', collected: 2.7, pending: 0.9 },
  { name: 'Arts & Humanities', collected: 2.1, pending: 0.6 },
]

export const gradeDistribution = [
  { score: '4.0', count: 42 }, { score: '3.7', count: 96 }, { score: '3.3', count: 188 },
  { score: '3.0', count: 276 }, { score: '2.7', count: 348 }, { score: '2.3', count: 326 },
  { score: '2.0', count: 208 }, { score: '1.7', count: 104 }, { score: '<1.7', count: 48 },
]

export const semesterResults = [
  { semester: 'Sem 1', pass: 91, fail: 9 }, { semester: 'Sem 2', pass: 88, fail: 12 },
  { semester: 'Sem 3', pass: 93, fail: 7 }, { semester: 'Sem 4', pass: 90, fail: 10 },
]

export const students = [
  { id: 'NSU-25-08421', name: 'Aarav Mehta', program: 'B.Tech Computer Science', year: 'Year 2', status: 'Active', attendance: 92 },
  { id: 'NSU-25-08420', name: 'Mira Kapoor', program: 'BBA Finance', year: 'Year 3', status: 'Active', attendance: 88 },
  { id: 'NSU-25-08419', name: 'Ishaan Nair', program: 'B.Sc Life Sciences', year: 'Year 1', status: 'At risk', attendance: 68 },
  { id: 'NSU-25-08418', name: 'Zoya Khan', program: 'B.Tech Engineering', year: 'Year 4', status: 'Active', attendance: 95 },
  { id: 'NSU-25-08417', name: 'Kabir Rao', program: 'BA Economics', year: 'Year 2', status: 'Active', attendance: 81 },
]

export const invoices = [
  { id: 'INV-2025-01842', student: 'Aarav Mehta', department: 'Computer Science', amount: '₹ 84,500', due: '18 Nov 2025', status: 'Overdue' },
  { id: 'INV-2025-01841', student: 'Mira Kapoor', department: 'Business', amount: '₹ 62,000', due: '22 Nov 2025', status: 'Pending' },
  { id: 'INV-2025-01840', student: 'Zoya Khan', department: 'Engineering', amount: '₹ 91,200', due: '24 Nov 2025', status: 'Paid' },
]

export const sessions = [
  { time: '09:00 – 10:30', course: 'CS301 · Distributed Systems', faculty: 'Dr. Ananya Bose', room: 'Block C · 204', status: 'In progress' },
  { time: '10:45 – 12:15', course: 'MA204 · Linear Algebra', faculty: 'Prof. Karan Shah', room: 'Block A · 112', status: 'Upcoming' },
  { time: '13:00 – 14:30', course: 'EC210 · Signals & Systems', faculty: 'Dr. Neel Iyer', room: 'Block D · 018', status: 'Upcoming' },
]
