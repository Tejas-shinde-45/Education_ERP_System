import { inflateRawSync } from 'node:zlib'
import XLSX from 'xlsx'

const { CFB } = XLSX

const maxSlideBytes = 512 * 1024

// Read only presentation metadata and slide XML. Never unpack the entire archive or write it to disk.
function zipEntries(bytes) {
  let end = bytes.length - 22
  while (end >= Math.max(0, bytes.length - 65557)) {
    if (bytes.readUInt32LE(end) === 0x06054b50 && end + 22 + bytes.readUInt16LE(end + 20) === bytes.length) break
    end--
  }
  if (end < Math.max(0, bytes.length - 65557)) throw new Error('Missing ZIP directory')
  const count = bytes.readUInt16LE(end + 10)
  let offset = bytes.readUInt32LE(end + 16)
  const entries = new Map()
  for (let i = 0; i < count; i++) {
    if (offset + 46 > end || bytes.readUInt32LE(offset) !== 0x02014b50) throw new Error('Invalid ZIP directory')
    const nameLength = bytes.readUInt16LE(offset + 28)
    const name = bytes.toString('utf8', offset + 46, offset + 46 + nameLength)
    entries.set(name, {
      algorithm: bytes.readUInt16LE(offset + 10),
      packed: bytes.readUInt32LE(offset + 20),
      size: bytes.readUInt32LE(offset + 24),
      offset: bytes.readUInt32LE(offset + 42),
    })
    offset += 46 + nameLength + bytes.readUInt16LE(offset + 30) + bytes.readUInt16LE(offset + 32)
  }
  return entries
}

function readEntry(bytes, entry) {
  if (
    !entry ||
    entry.size > maxSlideBytes ||
    entry.offset + 30 > bytes.length ||
    bytes.readUInt32LE(entry.offset) !== 0x04034b50
  )
    throw new Error('Invalid slide entry')
  const start = entry.offset + 30 + bytes.readUInt16LE(entry.offset + 26) + bytes.readUInt16LE(entry.offset + 28)
  if (start + entry.packed > bytes.length) throw new Error('Invalid slide size')
  const packed = bytes.subarray(start, start + entry.packed)
  const contents =
    entry.algorithm === 0
      ? packed
      : entry.algorithm === 8
        ? inflateRawSync(packed, { maxOutputLength: maxSlideBytes })
        : null
  if (!contents || contents.length !== entry.size) throw new Error('Invalid slide contents')
  return contents.toString('utf8')
}

export function presentation(bytes, type, preview = false) {
  if (type === 'PPTX') {
    const entries = zipEntries(bytes)
    const types = readEntry(bytes, entries.get('[Content_Types].xml'))
    if (
      !types.includes('application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml') ||
      !entries.has('ppt/presentation.xml')
    )
      throw new Error('Invalid PowerPoint package')
    if (!preview) return
    return [...entries.keys()]
      .filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name))
      .sort((a, b) => parseInt(a.split('slide').at(-1)) - parseInt(b.split('slide').at(-1)))
      .slice(0, 60)
      .map((name) => readEntry(bytes, entries.get(name)))
  }

  if (!bytes.subarray(0, 8).equals(Buffer.from([208, 207, 17, 224, 161, 177, 26, 225])))
    throw new Error('Invalid PowerPoint signature')
  const file = CFB.read(bytes, { type: 'buffer' })
  const stream = CFB.find(file, 'PowerPoint Document')?.content
  if (!stream?.length) throw new Error('Missing PowerPoint document stream')
  if (!preview) return
  const doc = Buffer.from(stream)
  const slides = []
  function scan(start, end, depth, strings) {
    for (let pos = start; pos + 8 <= end && slides.length < 60; ) {
      const kind = doc.readUInt16LE(pos + 2)
      const begin = pos + 8
      const stop = begin + doc.readUInt32LE(pos + 4)
      if (stop > end) break
      if (kind === 1006 && depth < 24) {
        const lines = []
        scan(begin, stop, depth + 1, lines)
        slides.push(lines)
      } else if ((doc[pos] & 15) === 15 && depth < 24) scan(begin, stop, depth + 1, strings)
      else if (strings && (kind === 4000 || kind === 4008) && strings.length < 80) {
        const text = doc.toString(kind === 4000 ? 'utf16le' : 'latin1', begin, Math.min(stop, begin + 8192)).trim()
        if (text) strings.push(text)
      }
      pos = stop
    }
  }
  scan(0, doc.length, 0, null)
  return slides
}
