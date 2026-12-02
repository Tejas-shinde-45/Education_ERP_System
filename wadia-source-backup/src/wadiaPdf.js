import { wadiaAccreditation, wadiaCrest, wadiaName } from './wadiaBrand.js'

export const wadiaPdfBodyTop = 39

export async function loadWadiaCrest() {
  if (typeof window === 'undefined') {
    const nodeFs = 'node:fs/promises'
    const { readFile } = await import(/* @vite-ignore */ nodeFs)
    return readFile(wadiaCrest)
  }
  const response = await fetch(wadiaCrest)
  if (!response.ok) throw new Error('Could not load the Wadia College crest.')
  return new Uint8Array(await response.arrayBuffer())
}

export function drawWadiaLetterhead(doc, crest, margin) {
  const width = doc.internal.pageSize.getWidth()
  const middle = width / 2
  const crestHeight = 25
  const crestSize = doc.getImageProperties(crest)
  const crestWidth = crestHeight * crestSize.width / crestSize.height
  const safeWidth = width - 2 * (margin + crestWidth + 4)
  doc.addImage(crest, 'PNG', margin, 6, crestWidth, crestHeight, 'wadia-crest')
  doc.setTextColor(25, 43, 67)
  const centered = (line, y, size, style = 'normal') => {
    doc.setFont('times', style)
    doc.setFontSize(size)
    const lineWidth = doc.getTextWidth(line)
    if (lineWidth > safeWidth) doc.setFontSize(size * safeWidth / lineWidth)
    doc.text(line, middle, y, { align: 'center' })
  }
  centered(wadiaName[0], 11, 12)
  centered(wadiaName[1], 20, 21, 'bold')
  centered(wadiaAccreditation, 28, 9.5)
  doc.setDrawColor(78, 178, 253)
  doc.setLineWidth(0.45)
  doc.line(margin, 34, width - margin, 34)
  doc.setLineWidth(0.2)
}
