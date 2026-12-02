const gradeBands = [[90, 'O', 10], [80, 'A+', 9], [70, 'A', 8], [60, 'B+', 7], [50, 'B', 6], [45, 'C', 5], [40, 'P', 4], [0, 'F', 0]]
export const demoGrading = 'Demo scale: O ≥90, A+ ≥80, A ≥70, B+ ≥60, B ≥50, C ≥45, P ≥40, F below 40. GPA is credit-weighted. CGPA counts the latest published attempt per course.'

export function gradeAttempt(fields, courseId, attemptNumber, id) {
  const withLab = fields.withLab === 'Yes'
  const marks = [
    ['internal', 30], ['external', withLab ? 50 : 70], ...(withLab ? [['lab', 20]] : []),
  ].map(([key, max]) => {
    const value = Number(fields[key])
    if (String(fields[key] ?? '').trim() === '' || !Number.isFinite(value) || value < 0 || value > max) {
      throw new Error(key[0].toUpperCase() + key.slice(1) + ' marks must be between 0 and ' + max + '.')
    }
    return value
  })
  const credits = Number(fields.credits)
  if (!Number.isInteger(credits) || credits < 1 || credits > 20) throw new Error('Credits must be a whole number between 1 and 20.')
  const total = Math.round(marks.reduce((sum, value) => sum + value, 0) * 100) / 100
  const [, grade, points] = gradeBands.find(([minimum]) => total >= minimum)
  return { id, courseId, attemptNumber, credits, total, grade, points, internal: marks[0], external: marks[1], lab: marks[2] ?? null }
}

export function gradeStats(attempts) {
  const credits = attempts.reduce((sum, item) => sum + item.credits, 0)
  const earned = attempts.filter(item => item.points > 0).reduce((sum, item) => sum + item.credits, 0)
  return { credits, earned, gpa: credits ? (attempts.reduce((sum, item) => sum + item.points * item.credits, 0) / credits).toFixed(2) : '—' }
}

export function resultHistory(results, studentId) {
  const published = results.filter(result => result.studentId === studentId && result.status === 'Published')
    .sort((a, b) => a.year.localeCompare(b.year) || Number(a.semester) - Number(b.semester))
  const latest = new Map()
  for (const result of published) {
    for (const attempt of result.attempts) {
      if (!latest.has(attempt.courseId) || latest.get(attempt.courseId).attemptNumber <= attempt.attemptNumber) latest.set(attempt.courseId, attempt)
    }
  }
  const attempts = [...latest.values()]
  return { published, cumulative: gradeStats(attempts), backlogs: attempts.filter(item => !item.points) }
}

export function publishResult(results, result, account, timestamp) {
  if (result.status !== 'Draft' || !result.attempts.length) throw new Error('Add at least one course attempt before publishing.')
  const previous = results.find(item => item.studentId === result.studentId && item.year === result.year && item.semester === result.semester && item.status === 'Published')
  if (result.replacesId !== previous?.id) throw new Error('This result has changed since the draft was opened.')
  const published = { ...result, status: 'Published', publishedAt: timestamp, publishedBy: account.name }
  return {
    published, previous, results: results.map(item => item.id === result.id ? published :
      item.id === previous?.id ? { ...item, status: 'Superseded', supersededBy: result.id } : item),
  }
}
