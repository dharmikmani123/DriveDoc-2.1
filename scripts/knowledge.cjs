// Keep the graph usable from file:// with no local server or network access.
const fs = require('node:fs')
const assert = require('node:assert/strict')
const data = JSON.parse(fs.readFileSync('docs/knowledge-graph.json', 'utf8'))
const { nodes, edges } = data
assert.equal(data.version, require('../package.json').version)
const ids = new Set(nodes.map((n) => n.id))
assert.equal(ids.size, nodes.length)
for (const n of nodes) {
  assert.match(n.id, /^[a-z0-9_-]+$/)
  for (const p of n.paths) assert.ok(fs.existsSync(p), p)
}
const reached = new Set(['app'])
for (const id of reached) {
  for (const edge of edges) {
    assert.ok(ids.has(edge.from) && ids.has(edge.to) && edge.relation)
    if (edge.from === id) reached.add(edge.to)
    if (edge.to === id) reached.add(edge.from)
  }
}
assert.deepEqual(reached, ids)
const file = 'docs/knowledge-graph.html'
const source = fs.readFileSync(file, 'utf8')
const pattern = /(<script id="data" type="application\/json">)[\s\S]*?(<\/script>)/
assert.match(source, pattern)
const next = source.replace(
  pattern,
  (_, start, end) => start + JSON.stringify(data).replaceAll('<', '\\u003c') + end,
)
if (process.argv.includes('--write')) fs.writeFileSync(file, next)
else assert.ok(next === source, 'Refresh with node scripts/knowledge.cjs --write')
console.log(nodes.length + ' nodes, ' + edges.length + ' edges. All source paths exist.')
