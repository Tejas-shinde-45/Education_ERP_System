import { displayPeriods, divisionPeriods, divisionWeek, durationOf, lessonsForDivision, timetableThemes } from './timetableData.js'
import { wadiaName } from './wadiaBrand.js'
import { loadWadiaCrest } from './wadiaPdf.js'

export async function createTimetablePdf(board, allLessons, theme = 'wadia-blue', { division } = {}) {
  const schedule = division ? lessonsForDivision(allLessons, division) : allLessons
  const [{ jsPDF }, tableModule, crest] = await Promise.all([
    import('jspdf'), import('jspdf-autotable'), loadWadiaCrest(),
  ])
  const autoTable = typeof tableModule.default === 'function' ? tableModule.default : tableModule.default.default
  const doc = new jsPDF({ orientation: 'landscape', format: 'a3', putOnlyUsedFonts: true })
  const faculty = [...new Set(schedule.map(item => item.instructor))].sort()
  const codes = new Map(faculty.map((name, index) => [name, 'F' + String(index + 1).padStart(2, '0')]))
  const center = doc.internal.pageSize.getWidth() / 2
  const margin = 10
  const bodyTop = 36
  const bottom = doc.internal.pageSize.getHeight() - 12
  const signatureHeight = 24
  const margins = { top: bodyTop, left: margin, right: margin, bottom: 12 }
  const { navy, ink, accent, selection, border, wash, alternate } = timetableThemes[theme] || timetableThemes.classic
  const style = { font: 'helvetica', fontSize: 9, cellPadding: 1, lineWidth: 0.16, lineColor: border,
    textColor: ink, halign: 'center', valign: 'middle' }
  const headerStyle = { fillColor: navy, textColor: '#ffffff', fontStyle: 'bold' }
  const accentStyle = { fillColor: wash, textColor: navy, fontStyle: 'bold' }
  const crestSize = doc.getImageProperties(crest)
  const crestHeight = 21
  const crestWidth = crestHeight * crestSize.width / crestSize.height
  function heading() {
    doc.addImage(crest, 'PNG', margin, 7, crestWidth, crestHeight, 'wadia-crest')
    doc.setTextColor(navy).setFont('helvetica', 'bold').setFontSize(17)
    const maxWidth = center * 2 - 2 * (margin + crestWidth + 6)
    doc.text(wadiaName.join(' ').replace('’', "'"), center, 13, { align: 'center', maxWidth })
    doc.setFont('helvetica', 'normal').setFontSize(10)
    doc.text(board.department + '  |  ' + board.term, center, 20, { align: 'center', maxWidth })
    doc.setFont('helvetica', 'bold').setFontSize(12)
    doc.text(division ? board.name + ' | ' + division : board.name, center, 26, { align: 'center', maxWidth })
    doc.setDrawColor(selection).setLineWidth(0.55)
    doc.line(margin, 31, 2 * center - margin, 31)
  }
  let y = bodyTop
  if (division) {
    const rows = divisionWeek(board, schedule, division).map(({ period, slots }) => {
      const time = { content: period.start + '-' + period.end, styles: accentStyle }
      if (period.label) return [time, { content: period.label, colSpan: board.days.length, styles: { ...accentStyle, fillColor: alternate } }]
      return [time, ...slots.filter(Boolean).map(({ item, span }) => ({
        content: item ? [item.course, [codes.get(item.instructor), item.room].join(' | '),
          [item.kind || 'Lecture', durationOf(item) + ' min', item.scope === 'all' && 'All divisions'].filter(Boolean).join(' | ')].join('\n') : '',
        rowSpan: span, styles: item ? { fillColor: item.scope === 'all' ? selection : wash } : {},
      }))]
    })
    autoTable(doc, {
      startY: y, margin: margins, theme: 'grid', head: [['Lecture hours', ...board.days]],
      body: rows, styles: style, headStyles: headerStyle, rowPageBreak: 'avoid',
      columnStyles: {
        0: { cellWidth: 30 },
        ...Object.fromEntries(board.days.map((_, index) => [index + 1, { cellWidth: (center * 2 - margin * 2 - 30) / board.days.length }])),
      },
    })
    y = doc.lastAutoTable.finalY + 5
  }
  const visiblePeriods = displayPeriods(board.periods, schedule)
  const periodGroups = []
  for (let i = 0; i < visiblePeriods.length; i += 12) periodGroups.push(visiblePeriods.slice(i, i + 12))
  const dayTables = division ? [] : board.days.flatMap(day => periodGroups.map(periods => ({ day, periods })))
  for (const { day, periods } of dayTables) {
    const rows = []
    for (const [index, division] of board.divisions.entries()) {
      const cells = divisionPeriods(periods, schedule, day, division)
      for (const [detailIndex, detail] of ['Subject', 'Faculty', 'Room'].entries()) {
        const fillColor = index % 2 ? alternate : wash
        const row = []
        if (index === 0 && detailIndex === 0) {
          row.push({ content: day, rowSpan: board.divisions.length * 3, styles: accentStyle })
        }
        if (detailIndex === 0) row.push({ content: division, rowSpan: 3, styles: { fillColor, fontStyle: 'bold' } })
        row.push({ content: detail, styles: { fillColor, halign: 'left' } })
        for (const { period, item, span } of cells) {
          if (period.label) {
            if (index === 0 && detailIndex === 0) {
              row.push({ content: period.label, rowSpan: board.divisions.length * 3, styles: { ...accentStyle, fillColor: alternate } })
            }
          } else if (item?.scope === 'all') {
            if (index === 0 && detailIndex === 0) {
              row.push({
                content: [item.course, 'All divisions | ' + item.kind + ' | ' + durationOf(item) + ' min',
                  [codes.get(item.instructor), item.room].filter(Boolean).join(' | ')].join('\n'),
                colSpan: span, rowSpan: board.divisions.length * 3, styles: { ...accentStyle, fillColor: selection },
              })
            }
          } else {
            const subject = item?.kind === 'Practical' ? item.course + '\nPractical | ' + durationOf(item) + ' min' : item?.course
            const content = item ? [subject, codes.get(item.instructor), item.room][detailIndex] : ''
            row.push({ content, colSpan: span, styles: { fillColor: item ? fillColor : '#ffffff', fontStyle: detailIndex === 0 ? 'bold' : 'normal' } })
          }
        }
        rows.push(row)
      }
    }
    autoTable(doc, {
      startY: y, margin: margins, theme: 'grid',
      head: [['Day', 'Class', 'Detail', ...periods.map(period => period.start + '-' + period.end)]],
      body: rows, styles: style, headStyles: headerStyle, pageBreak: 'avoid', rowPageBreak: 'avoid',
      columnStyles: {
        0: { cellWidth: 26 }, 1: { cellWidth: 24 }, 2: { cellWidth: 17 },
        ...Object.fromEntries(periods.map((_, index) => [index + 3, { cellWidth: (center * 2 - margin * 2 - 67) / periods.length }])),
      },
    })
    y = doc.lastAutoTable.finalY + 5
  }
  if (faculty.length) {
    const legendRows = []
    for (let i = 0; i < faculty.length; i += 3) {
      const cells = faculty.slice(i, i + 3).flatMap(name => [codes.get(name), name])
      legendRows.push([...cells, ...Array(6 - cells.length).fill('')])
    }
    autoTable(doc, {
      startY: y, margin: { ...margins, bottom: margins.bottom + signatureHeight }, theme: 'grid',
      styles: { ...style, halign: 'left' }, headStyles: headerStyle, rowPageBreak: 'avoid',
      head: [['Code', 'Faculty name', 'Code', 'Faculty name', 'Code', 'Faculty name']], body: legendRows,
    })
    y = doc.lastAutoTable.finalY + 5
  }
  if (y + signatureHeight - 5 > bottom) {
    doc.addPage()
    y = bodyTop
  }
  const signatureTop = Math.min(y + 4, bottom - signatureHeight + 5)
  const signatureWidth = (2 * center - 2 * margin) / 3
  doc.setDrawColor(border).setFillColor(wash).setLineWidth(0.2)
  doc.roundedRect(margin, signatureTop, signatureWidth * 3, 19, 2, 2, 'FD')
  doc.setTextColor(navy).setDrawColor(accent).setFont('helvetica', 'bold').setFontSize(10)
  for (const [index, label] of ['Timetable Coordinator', 'Head of Department', 'Principal'].entries()) {
    const x = margin + (index + 0.5) * signatureWidth
    const lineWidth = Math.min(48, signatureWidth - 12)
    doc.line(x - lineWidth / 2, signatureTop + 9, x + lineWidth / 2, signatureTop + 9)
    doc.text(label, x, signatureTop + 14, { align: 'center' })
  }
  for (let page = 1; page <= doc.getNumberOfPages(); page++) {
    doc.setPage(page)
    heading()
    doc.setFont('helvetica', 'normal').setFontSize(8)
    doc.text(page + ' / ' + doc.getNumberOfPages(), center, bottom + 6, { align: 'center' })
  }
  return doc
}
