import { openService } from './service.mjs'
import { maxMaterialBytes } from './academics.mjs'

let service
function install(server) {
  server.middlewares.use('/education/erp/services', async (req, res) => {
    res.setHeader('Content-Type', 'application/json')
    res.setHeader('Cache-Control', 'no-store')
    try {
      const host = new URL('http://' + req.headers.host)
      const local = ['localhost', '127.0.0.1', '[::1]']
      if (
        !local.includes(host.hostname) ||
        !['::1', '127.0.0.1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress) ||
        (req.headers.origin && new URL(req.headers.origin).host !== host.host) ||
        req.headers['x-erp-demo'] !== '1'
      )
        throw Object.assign(new Error('Local Education ERP access required.'), { status: 403 })
      const path = new URL(req.url, 'http://localhost').pathname.slice(1)
      const studyUpload = req.method === 'POST' && /^academics\/subjects\/[^/]+\/materials$/.test(path)
      const limit = studyUpload ? Math.ceil(maxMaterialBytes / 3) * 4 + 16384 : 6 * 1024 * 1024
      let size = 0
      const chunks = []
      for await (const chunk of req) {
        size += chunk.length
        if (size > limit) throw Object.assign(new Error('Upload is too large.'), { status: 413 })
        chunks.push(chunk)
      }
      service ??= openService(process.env.EDUCATION_SERVICES_DB)
      const data = service.request(
        req.method,
        path,
        chunks.length ? JSON.parse(Buffer.concat(chunks)) : {},
        req.headers['x-demo-account'] || '',
      )
      if (data?.file?.bytes && (path.startsWith('academics/materials/') || path.startsWith('clubs/events/'))) {
        res.setHeader('Content-Type', data.file.mime)
        res.setHeader('X-Content-Type-Options', 'nosniff')
        res.end(data.file.bytes)
      } else {
        res.end(JSON.stringify(data))
      }
    } catch (error) {
      res.statusCode = error.status || 500
      res.end(
        JSON.stringify({
          error: error.status ? error.message : 'The local education service could not save or load this record.',
        }),
      )
      if (!error.status) console.error(error)
    }
  })
}
export default function educationServices() {
  return { name: 'local-education-services', configureServer: install, configurePreviewServer: install }
}
