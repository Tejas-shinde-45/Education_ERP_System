const WIDTH = 330
const HEADER = 62
const ROW = 24
const MARGIN = 40

export const domains = {
  'Student SIS': ['#dceefe', '#174d80'], 'Faculty & NBA/NIRF': ['#ede8ff', '#493181'],
  'Academics & Timetable': ['#d8f4eb', '#17604d'], 'Forms & Surveys': ['#fff0cd', '#684708'],
  'Activities & Events': ['#ffe6df', '#813921'], 'Governance & Audit': ['#e1e8f2', '#30496d'],
  Uncategorized: ['#f0edf1', '#53445b'],
}

export function graphLayout(tables, relations, detailed) {
  const remaining = new Set(tables.map(table => table.name))
  const parents = new Map(tables.map(table => [table.name, new Set()]))
  const targets = new Map(tables.map(table => [table.name, new Set()]))
  for (const edge of relations) {
    if (edge.sourceTable === edge.targetTable) continue
    parents.get(edge.sourceTable).add(edge.targetTable)
    targets.get(edge.targetTable).add(edge.targetColumn)
    edge.targetColumns?.forEach(column => targets.get(edge.targetTable).add(column))
  }
  const order = [...tables].sort((left, right) => left.domain.localeCompare(right.domain) || left.name.localeCompare(right.name))
  const nodes = new Map()
  let column = 0
  let height = 0
  while (remaining.size) {
    const pending = order.filter(table => remaining.has(table.name))
    const available = pending.filter(table => [...parents.get(table.name)].every(parent => !remaining.has(parent)))
    const level = available.length ? available : [pending[0]]
    for (let start = 0; start < level.length; start += 7) {
      let y = MARGIN
      for (const table of level.slice(start, start + 7)) {
        const rows = table.columns.filter(item => detailed || item.isPrimaryKey || item.isForeignKey || targets.get(table.name).has(item.name))
        const node = { ...table, rows, x: MARGIN + column * (WIDTH + 135), y, width: WIDTH, height: HEADER + Math.max(rows.length, 1) * ROW + 10 }
        nodes.set(table.name, node)
        y += node.height + MARGIN
        height = Math.max(height, y)
        remaining.delete(table.name)
      }
      column++
    }
  }
  return { nodes, width: Math.max(760, MARGIN * 2 + (column - 1) * (WIDTH + 135) + WIDTH), height: Math.max(450, height) }
}

export function edgePath(edge, nodes) {
  const source = nodes.get(edge.sourceTable)
  const target = nodes.get(edge.targetTable)
  const rowY = (node, column) => node.y + HEADER + (Math.max(0, node.rows.findIndex(row => row.name === column)) + 0.52) * ROW
  const y1 = rowY(source, edge.sourceColumn)
  const y2 = rowY(target, edge.targetColumn)
  const right = target.x >= source.x
  const x1 = source.x + (right ? WIDTH : 0)
  const x2 = target.x + (right ? 0 : WIDTH)
  if (source.x === target.x) {
    const x = source.x + WIDTH
    const outer = x + 45
    return { path: `M ${x} ${y1} C ${outer} ${y1}, ${outer} ${y2}, ${x} ${y2}`, x: outer - 10, y: (y1 + y2) / 2 }
  }
  const mid = (x1 + x2) / 2
  return { path: `M ${x1} ${y1} C ${mid} ${y1}, ${mid} ${y2}, ${x2} ${y2}`, x: mid, y: (y1 + y2) / 2 }
}

export function saveDownload(name, content, type) {
  const blob = content instanceof Blob ? content : new Blob([content], { type })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function toMermaid(schema) {
  const safe = value => String(value).replace(/[^a-zA-Z0-9_]/g, '_') || 'item'
  const names = new Map(schema.tables.map((table, index) => [table.name, `t${index}_${safe(table.name)}`]))
  return ['erDiagram', ...schema.tables.flatMap(table => [
    `  ${names.get(table.name)}["${table.name.replace(/["\r\n]/g, '')}"] {`,
    ...table.columns.map(column => {
      const keys = [column.isPrimaryKey && 'PK', column.isForeignKey && 'FK', column.isUnique && 'UK'].filter(Boolean)
      return `    ${safe(column.type)} ${safe(column.name)}${keys.length ? ' ' + keys.join(',') : ''}`
    }), '  }',
  ]), ...schema.relationships.map(edge => {
    const marker = { '1:1': '||--o|', '1:N': '||--o{', 'M:N': '}o--o{' }[edge.cardinality]
    return `  ${names.get(edge.targetTable)} ${marker} ${names.get(edge.sourceTable)} : "${safe(edge.throughTable || edge.sourceColumn)}"`
  }), ''].join('\n')
}

export async function exportGraph(svg, layout, format) {
  const clone = svg.cloneNode(true)
  clone.removeAttribute('class')
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
  clone.setAttribute('viewBox', `0 0 ${layout.width} ${layout.height}`)
  clone.setAttribute('width', layout.width)
  clone.setAttribute('height', layout.height)
  for (const node of clone.querySelectorAll('[opacity]')) node.setAttribute('opacity', '1')
  const content = new XMLSerializer().serializeToString(clone)
  const imageBlob = new Blob([content], { type: 'image/svg+xml;charset=utf-8' })
  if (format === 'svg') return saveDownload('erp-schema.svg', imageBlob)
  const url = URL.createObjectURL(imageBlob)
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    const scale = Math.min(2, 7000 / Math.max(layout.width, layout.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.ceil(layout.width * scale)
    canvas.height = Math.ceil(layout.height * scale)
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height)
    const png = await new Promise(resolve => canvas.toBlob(resolve))
    if (!png) throw new Error('The diagram could not be exported as a PNG.')
    saveDownload('erp-schema.png', png)
  } finally {
    URL.revokeObjectURL(url)
  }
}
