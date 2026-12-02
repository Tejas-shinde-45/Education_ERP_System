import { sarMarks, sarTables } from './sarTemplates.js'
import { drawWadiaLetterhead, loadWadiaCrest, wadiaPdfBodyTop as top } from './wadiaPdf.js'

const navy = [18, 59, 104]
const blue = [23, 111, 193]
const ink = [25, 43, 67]
const paleBlue = [234, 243, 250]
const border = [193, 210, 226]
const chartColors = [[21, 111, 80], [29, 99, 169], [170, 83, 23]]
const margin = 16
const bottom = 19
const text = value => String(value ?? '').replaceAll('₹', 'INR ').replaceAll('→', ' to ')
const weight = code => sarMarks[code] ? ' (' + sarMarks[code] + ' marks)' : ''

export async function createCriterionPdf(report, tableRecords = {}) {
  const [{ jsPDF }, { applyPlugin }, crest] = await Promise.all([
    import('jspdf'), import('jspdf-autotable'), loadWadiaCrest(),
  ])
  applyPlugin(jsPDF)
  const doc = new jsPDF({ format: 'a4', putOnlyUsedFonts: true })
  const width = () => doc.internal.pageSize.getWidth()
  const height = () => doc.internal.pageSize.getHeight()
  const innerWidth = () => width() - margin * 2
  const scope = [report.scope.year || 'All academic years', report.scope.department || 'All departments'].join(' / ')
  const title = 'Criterion ' + report.criterion + ' | ' + report.title
  doc.setProperties({ title: 'NBA Self-Assessment Report - ' + title + (report.subcriterion ? ' - ' + report.subcriterion : '') })
  let y = top

  function page(orientation = 'portrait') {
    doc.addPage('a4', orientation)
    y = top
  }

  function setText(size, color, bold) {
    doc.setFont('helvetica', bold ? 'bold' : 'normal')
    doc.setFontSize(size)
    doc.setTextColor(...color)
  }

  function write(label, { size = 10.5, color = ink, bold = false, indent = 0, spacing = 2 } = {}) {
    setText(size, color, bold)
    const lines = doc.splitTextToSize(text(label), innerWidth() - indent)
    const lineHeight = size * 0.43
    for (const line of lines) {
      if (y + lineHeight > height() - bottom) {
        page(width() > height() ? 'landscape' : 'portrait')
        setText(size, color, bold)
      }
      doc.text(line, margin + indent, y + size * 0.35)
      y += lineHeight
    }
    y += spacing
  }

  function keepSpace(amount) {
    if (y + amount > height() - bottom) page(width() > height() ? 'landscape' : 'portrait')
  }

  function table(headers, body, options = {}) {
    const { firstColumn = headers[0] === 'No.' ? 0.062 : undefined, fontSize = 9.5, groups = [] } = options
    const columnStyles = Object.fromEntries(headers.map((_, i) => {
      const available = innerWidth()
      const fraction = !firstColumn ? 1 / headers.length : i === 0 ? firstColumn : (1 - firstColumn) / (headers.length - 1)
      return [i, { cellWidth: fraction * available }]
    }))
    const merged = groups.length ? [headers.flatMap((_, i) => {
      const match = groups.find(([, start, count]) => i >= start && i < start + count)
      return match ? (i === match[1] ? [{ content: match[0], colSpan: match[2] }] : []) : [{ content: headers[i], rowSpan: 2 }]
    }), groups.flatMap(([, start, count]) => headers.slice(start, start + count))] : [headers]
    doc.autoTable({
      startY: y, margin: { top, right: margin, bottom, left: margin }, theme: 'grid',
      showHead: 'everyPage', rowPageBreak: 'avoid',
      head: merged, body,
      headStyles: { fillColor: paleBlue, textColor: navy, lineColor: border, lineWidth: 0.25 },
      styles: { fontSize, overflow: 'linebreak', cellPadding: fontSize < 9 ? 1.2 : 2,
        lineColor: border, lineWidth: 0.25, textColor: ink, valign: 'middle' },
      columnStyles,
    })
    y = doc.lastAutoTable.finalY + 5
  }

  function band(label, columns) {
    return [{ content: label, colSpan: columns, styles: { fillColor: paleBlue, textColor: navy, fontStyle: 'bold' } }]
  }

  function schedule(config, sectionHeading) {
    if (Boolean(config.landscape) !== (width() > height())) {
      page(config.landscape ? 'landscape' : 'portrait')
      write(sectionHeading, { size: 13, color: navy, bold: true })
    }
    keepSpace(config.headers.length >= 8 ? 58 : 45)
    write('Table No. ' + config.number + ' | ' + config.title, { size: 11, color: navy, bold: true })
    const source = tableRecords[config.source]
    const hasSource = source?.length > 0
    write(hasSource ? 'Populated from verified club activity in the selected ERP scope. Blank cells need source data.'
      : config.number === '4.1.2' ? 'Reference scoring scale.' : 'Blank cells are reserved for source data.', { size: 9.5, color: blue })
    const count = config.headers.length
    const blank = config.headers.map((label, index) => index === 0 && label === 'S.N.' ? '1' : '')
    const filled = rows => rows.map(row => config.headers.map((_, i) => text(row[i])))
    const total = label => {
      const valueColumn = config.valueColumn ?? count - 1
      return [{ content: label, colSpan: valueColumn, styles: { fontStyle: 'bold' } }, ...Array(count - valueColumn).fill('')]
    }
    const body = config.periods
      ? [...config.periods.flatMap(period => [band(period, count), blank, ...(config.subtotal ? [total(config.subtotal)] : [])]),
        ...(config.total ? [total(config.total)] : []),
        ...(source || []).flatMap(group => [band('ERP academic year ' + group.period, count), ...filled(group.rows)])]
      : filled(hasSource ? source : config.rows || [blank, blank.map(() => '')])
    table(config.headers.map(header => header === 'S.N.' ? 'No.' : header), body, {
      firstColumn: config.firstColumn, fontSize: count >= 13 ? 8 : count >= 8 ? 9 : 9.5,
      groups: config.groups || (config.group ? [config.group] : []),
    })
    if (config.note) write(config.note, { size: 9.5, color: blue })
  }

  function section(entry, group) {
    const root = entry.code === report.criterion
    const nested = entry.code !== group.code
    const label = root ? 'Criterion-wide schedules' : entry.code + ' ' + entry.title + weight(entry.code)
    const schedules = sarTables.filter(config => config.section === entry.code)
    const guidance = group.entries.filter(item => item.code.startsWith(entry.code + '-R'))
    if (root && !schedules.length && !guidance.length) return
    if (Boolean(schedules[0]?.landscape) !== (width() > height())) {
      page(schedules[0]?.landscape ? 'landscape' : 'portrait')
    }
    keepSpace(schedules.length ? 68 : 32)
    write(label, { size: nested ? 12 : 15, color: navy, bold: true, indent: nested ? 3 : 0 })
    for (const item of guidance) {
      write(item.title, { color: blue, size: 10, indent: nested ? 7 : 4, spacing: 1 })
    }
    if (nested && !guidance.length && entry.description && !entry.description.startsWith('Numbered SAR')) {
      write(entry.description, { color: blue, size: 10, indent: 7 })
    }
    if (!schedules.length && !root) {
      const notes = group.rows.filter(row => row[1] === entry.code && row[8])
      write(notes.length ? 'Recorded evidence notes' : 'Institution response', { size: 9.5, bold: true, indent: 4, spacing: 1 })
      if (notes.length) {
        for (const row of notes) write(row[8] + ' [' + row[3] + ' / ' + row[4] + ']', { indent: 4 })
      } else {
        keepSpace(13)
        doc.setDrawColor(...border)
        doc.line(margin + 4, y + 4, width() - margin, y + 4)
        doc.line(margin + 4, y + 11, width() - margin, y + 11)
        y += 15
      }
    }
    for (const config of schedules) schedule(config, label)
    y += 2
  }

  function appendix() {
    page()
    write('Appendix | Evidence and requirements', { size: 17, color: navy, bold: true })
    write('Evidence coverage by requirement', { size: 11, color: navy, bold: true })
    const summary = report.groups.reduce((sum, group) => ({
      requirements: sum.requirements + group.summary.requirements,
      verified: sum.verified + group.summary.verified,
      covered: sum.covered + group.summary.covered,
      missing: sum.missing + group.summary.missing,
    }), { requirements: 0, verified: 0, covered: 0, missing: 0 })
    const labels = ['Verified', 'Present, unverified', 'Evidence missing']
    const values = [summary.verified, summary.covered - summary.verified, summary.missing]
    labels.forEach((label, i) => {
      setText(10, ink)
      doc.text(label, margin, y + 3.4)
      doc.setFillColor(...paleBlue)
      doc.rect(margin + 46, y, 90, 4.5, 'F')
      if (values[i]) {
        doc.setFillColor(...chartColors[i])
        doc.rect(margin + 46, y, 90 * values[i] / summary.requirements, 4.5, 'F')
      }
      doc.text(values[i] + ' / ' + summary.requirements, margin + 142, y + 3.4)
      y += 7
    })
    y += 4
    for (const group of report.groups) {
      keepSpace(30)
      write(group.code + ' ' + group.title, { size: 12, color: navy, bold: true })
      const body = group.rows.map(([, code, requirement, year, department, evidence, status, link, notes]) =>
        [code, requirement, [status, evidence, evidence && [year, department].filter(Boolean).join(' / '), notes, link].filter(Boolean).join('\n')].map(text))
      doc.autoTable({
        startY: y, margin: { top, right: margin, bottom, left: margin }, showHead: 'everyPage', rowPageBreak: 'avoid',
        head: [['Code', 'Requirement', 'Evidence, status and source']], body,
        headStyles: { fillColor: paleBlue, textColor: navy },
        styles: { fontSize: 9.5, textColor: ink, cellPadding: 2, overflow: 'linebreak' },
        columnStyles: { 0: { cellWidth: 24 }, 1: { cellWidth: 79 }, 2: { cellWidth: 'auto' } },
      })
      y = doc.lastAutoTable.finalY + 6
    }
  }

  write('Self-Assessment Report (SAR)', { size: 21, color: navy, bold: true })
  write('Undergraduate Engineering | Tier-I | GAPC v4.0', { color: blue, bold: true })
  write(title + weight(report.criterion), { size: 15, color: navy, bold: true })
  write(scope + ' / Fictional demo data', { size: 10 })
  y += 4

  for (const group of report.groups) {
    for (const entry of group.entries) {
      if (!entry.code.includes('-')) section(entry, group)
    }
  }
  appendix()

  const pages = doc.getNumberOfPages()
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i)
    drawWadiaLetterhead(doc, crest, margin)
    doc.setDrawColor(...border)
    doc.line(margin, height() - 14, width() - margin, height() - 14)
    setText(8.5, navy)
    doc.text('NBA SAR | ' + (report.subcriterion || report.criterion) + ' | Fictional demo data', margin, height() - 8)
    doc.text('Page ' + i + ' of ' + pages, width() - margin, height() - 8, { align: 'right' })
  }
  return doc
}

export async function exportCriterionPdf(report, tableRecords) {
  const pdf = await createCriterionPdf(report, tableRecords)
  const code = report.subcriterion || report.criterion
  pdf.save('nba-criterion-' + code + (report.subcriterion ? '-sub-criterion' : '') + '.pdf')
}
