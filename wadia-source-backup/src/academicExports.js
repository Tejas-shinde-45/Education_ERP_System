import { drawWadiaLetterhead, loadWadiaCrest, wadiaPdfBodyTop } from './wadiaPdf.js'

import { wadiaCollege } from './wadiaBrand.js'

function download(blob, filename) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export async function exportReport(format, title, headers, rows, filters, photos = []) {
  const filename = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/-$/, '')
  const note = [wadiaCollege + ' · Demo data', ...filters].join(' | ')
  if (format === 'CSV') {
    const quote = value => {
      const safe = typeof value === 'string' && /^[\s]*[=+\-@]/.test(value) ? "'" + value : value
      return '"' + String(safe ?? '').replaceAll('"', '""') + '"'
    }
    const csv = [headers, ...rows].map(row => row.map(quote).join(',')).join('\r\n')
    download(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' }), filename + '.csv')
  } else if (format === 'Excel') {
    const XLSX = await import('xlsx')
    const book = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([headers, ...rows]), 'Records')
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([[title], ...note.split(' | ').map(value => [value])]), 'Report details')
    XLSX.writeFile(book, filename + '.xlsx')
  } else if (format === 'Word') {
    const { Document, HeadingLevel, ImageRun, Packer, PageOrientation, Paragraph, Table, TableRow, TableCell, TextRun, WidthType } = await import('docx')
    const tableRows = [headers, ...rows].map((row, index) => new TableRow({
      tableHeader: index === 0,
      children: row.map(value => new TableCell({
        children: [new Paragraph({ children: [new TextRun({ text: String(value ?? ''), bold: index === 0 })] })],
      })),
    }))
    const doc = new Document({ sections: [{
      ...(headers.length >= 7 ? { properties: { page: { size: { orientation: PageOrientation.LANDSCAPE } } } } : {}),
      children: [
      new Paragraph({ text: title, heading: HeadingLevel.TITLE }),
      new Paragraph(note),
      new Table({ rows: tableRows, width: { size: 100, type: WidthType.PERCENTAGE } }),
      ...photos.flatMap(photo => [new Paragraph(photo.name), new Paragraph({ children: [
        new ImageRun({ data: photo.bytes, type: photo.type === 'image/png' ? 'png' : 'jpg', transformation: { width: 420, height: 260 } }),
      ] })]),
    ] }] })
    download(await Packer.toBlob(doc), filename + '.docx')
  } else {
    const doc = await createReportPdf(title, headers, rows, filters, photos)
    doc.save(filename + '.pdf')
  }
}

export async function createReportPdf(title, headers, rows, filters, photos = []) {
  const note = ['Fictional demo data', ...filters].join(' | ')
  const [{ jsPDF }, { applyPlugin }, crest] = await Promise.all([
    import('jspdf'), import('jspdf-autotable'), loadWadiaCrest(),
  ])
  applyPlugin(jsPDF)
  const doc = new jsPDF({ orientation: 'landscape', putOnlyUsedFonts: true })
  const width = doc.internal.pageSize.getWidth()
  const height = doc.internal.pageSize.getHeight()
  doc.setFontSize(17)
  const pdfText = value => String(value ?? '').replaceAll('₹', 'INR ').replaceAll('→', ' to ')
  const titleLines = doc.splitTextToSize(pdfText(title), width - 28)
  doc.text(titleLines, 14, wadiaPdfBodyTop + 5)
  doc.setFontSize(9)
  const lines = doc.splitTextToSize(note, width - 28)
  const isSar = headers[0] === 'Section' && headers[1] === 'Code' && headers.includes('Requirement')
  const noteY = wadiaPdfBodyTop + 5 + titleLines.length * 7
  doc.text(lines, 14, noteY)
  doc.autoTable({
    startY: noteY + lines.length * 4,
    head: [headers.map(pdfText)], body: rows.map(row => row.map(pdfText)),
    headStyles: { fillColor: [18, 59, 104], textColor: [255, 255, 255] },
    margin: { top: wadiaPdfBodyTop, right: 12, bottom: 15, left: 12 },
    showHead: 'everyPage',
    rowPageBreak: 'avoid',
    styles: { fontSize: isSar ? 9 : 8, overflow: 'linebreak', textColor: [25, 43, 67] },
    ...(isSar ? { columnStyles: {
      0: { cellWidth: 22 }, 1: { cellWidth: 20 }, 2: { cellWidth: 51 }, 3: { cellWidth: 18 },
      4: { cellWidth: 26 }, 5: { cellWidth: 44 }, 6: { cellWidth: 23 }, 7: { cellWidth: 25 }, 8: { cellWidth: 44 },
    } } : {}),
  })
  for (const photo of photos) {
    const imageFormat = photo.type === 'image/png' ? 'PNG' : 'JPEG'
    const size = doc.getImageProperties(photo.bytes)
    doc.addPage()
    doc.setFontSize(11)
    const caption = doc.splitTextToSize(pdfText(photo.name), width - 28)
    doc.text(caption, 14, wadiaPdfBodyTop + 5)
    const photoY = wadiaPdfBodyTop + 8 + caption.length * 5
    const scale = Math.min((width - 28) / size.width, (height - photoY - 16) / size.height)
    doc.addImage(photo.bytes, imageFormat, 14, photoY, size.width * scale, size.height * scale)
  }
  for (let page = 1; page <= doc.getNumberOfPages(); page++) {
    doc.setPage(page)
    drawWadiaLetterhead(doc, crest, 12)
    doc.setFontSize(8)
    doc.text('Fictional demo data', 12, height - 6)
    doc.text('Page ' + page + ' of ' + doc.getNumberOfPages(), width - 15, doc.internal.pageSize.getHeight() - 6, { align: 'right' })
  }
  return doc
}
