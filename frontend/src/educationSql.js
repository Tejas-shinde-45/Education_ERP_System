const schema = [
  'CREATE TABLE IF NOT EXISTS education_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)',
  'CREATE TABLE IF NOT EXISTS education_records (collection TEXT NOT NULL, id TEXT NOT NULL, ordinal INTEGER NOT NULL, payload TEXT NOT NULL CHECK(json_valid(payload)), PRIMARY KEY(collection, id))',
  'CREATE INDEX IF NOT EXISTS education_records_order ON education_records(collection, ordinal)',
].join(';')

function collections(data) {
  return new Map([
    ['evidence', data.evidence],
    ...Object.entries(data.registers).map(([key, rows]) => ['register/' + key, rows]),
    ...Object.entries(data.campus).map(([key, rows]) => ['campus/' + key, rows]),
    ...Object.entries(data.operations).map(([key, rows]) => ['operations/' + key, rows]),
  ])
}

export function createEducationRepository(db) {
  db.run(schema)
  let current = null
  function load() {
    const metadata = db.exec('SELECT value FROM education_meta WHERE key = ?', ['snapshot'])[0]
    if (!metadata) return null
    const { version, names } = JSON.parse(metadata.values[0][0])
    const data = { version, registers: {}, campus: {}, operations: {}, evidence: [] }
    for (const name of names) {
      const [group, key] = name.split('/')
      if (key) data[group === 'register' ? 'registers' : group][key] = []
    }
    const records = db.exec('SELECT collection, payload FROM education_records ORDER BY collection, ordinal')[0]?.values || []
    for (const [collection, payload] of records) {
      const [group, key] = collection.split('/')
      const list = key ? data[group === 'register' ? 'registers' : group][key] : data.evidence
      list.push(JSON.parse(payload))
    }
    current = data
    return data
  }
  function save(data) {
    if (data === current) return false
    const previous = current ? collections(current) : new Map()
    const next = collections(data)
    const removed = db.prepare('DELETE FROM education_records WHERE collection = ?')
    const insert = db.prepare('INSERT INTO education_records (collection, id, ordinal, payload) VALUES (?, ?, ?, ?)')
    db.run('BEGIN')
    try {
      for (const key of previous.keys()) if (!next.has(key)) removed.run([key])
      for (const [key, rows] of next) {
        if (previous.get(key) === rows) continue
        removed.run([key])
        rows.forEach((row, index) => insert.run([key, row.id, index, JSON.stringify(row)]))
      }
      db.run('INSERT OR REPLACE INTO education_meta (key, value) VALUES (?, ?)', ['snapshot', JSON.stringify({ version: data.version, names: [...next.keys()] })])
      db.run('COMMIT')
      current = data
      return true
    } catch (error) {
      db.run('ROLLBACK')
      throw error
    } finally {
      insert.free()
      removed.free()
    }
  }
  return { load, save }
}

const identifier = 'askshree-education-sql-v1'
function openPersistence() {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(identifier, 1)
    open.onupgradeneeded = () => open.result.createObjectStore('database')
    open.onerror = () => reject(open.error)
    open.onsuccess = () => resolve(open.result)
  })
}

function transfer(db, mode, bytes) {
  return new Promise((resolve, reject) => {
    const transaction = db.transaction('database', mode)
    const store = transaction.objectStore('database')
    const request = mode === 'readonly' ? store.get('main') : store.put(bytes, 'main')
    transaction.oncomplete = () => resolve(request.result)
    transaction.onabort = () => reject(transaction.error)
    transaction.onerror = () => reject(transaction.error)
  })
}

export async function openEducationSql(fallback, migrate) {
  const [{ default: initSql }, { default: wasmUrl }, storage] = await Promise.all([
    import('sql.js'), import('sql.js/dist/sql-wasm.wasm?url'), openPersistence(),
  ])
  const [SQL, bytes] = await Promise.all([initSql({ locateFile: () => wasmUrl }), transfer(storage, 'readonly')])
  const db = bytes ? new SQL.Database(bytes) : new SQL.Database()
  const repository = createEducationRepository(db)
  const initial = migrate(repository.load() || fallback())
  if (repository.save(initial)) await transfer(storage, 'readwrite', db.export())
  return { initial: repository.load(), label: 'Local SQLite', async save(data) {
    if (repository.save(data)) await transfer(storage, 'readwrite', db.export())
  } }
}
