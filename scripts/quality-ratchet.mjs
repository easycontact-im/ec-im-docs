/**
 * Quality ratchet (EA-27, EA-30): until a repo is at zero findings, no change may add one.
 * The TypeScript twin of the Python repos' scripts/quality_ratchet.py.
 *
 *   node scripts/quality-ratchet.mjs check [eslint|tsc|english ...]
 *   node scripts/quality-ratchet.mjs lower   # write the baseline down to today's counts
 *   node scripts/quality-ratchet.mjs init    # first baseline; refused when one exists
 *
 * The baseline (scripts/quality-baseline.json) counts findings per file and rule, line numbers stripped. `check` fails
 * when any (file, rule) count is above its baseline, which includes every finding in a file or rule the baseline does
 * not list: new code is clean. `lower` only lowers a count or drops an entry, it never adds one. An empty section is a
 * plain zero-findings gate. eslint warnings count like errors (the target is `eslint --max-warnings 0`).
 *
 * This file is identical in every EasyAlert TypeScript repo; package.json "easyalertQuality" holds the repo settings:
 *   roots = paths the English check reads        tsc = the type-check command (argv)
 */
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { isAbsolute, join, relative } from 'node:path'
import { ROOT, findings as englishFindings, settings as englishSettings } from './check-english.mjs'

const BASELINE = join(ROOT, 'scripts', 'quality-baseline.json')
const TOOLS = ['eslint', 'tsc', 'english']
const TSC_LINE = /^(?<path>[^(\s][^(]*)\(\d+,\d+\): error (?<code>TS\d+):/

function settings() {
  return { tsc: ['npx', 'tsc', '-b', '--force', '--pretty', 'false'], ...englishSettings() }
}

const norm = (p) => (isAbsolute(p) ? relative(ROOT, p) : p).split('\\').join('/')

function run(argv) {
  const out = spawnSync(argv[0], argv.slice(1), { cwd: ROOT, encoding: 'utf8', shell: process.platform === 'win32', maxBuffer: 256 * 1024 * 1024 })
  return { code: out.status ?? 1, text: (out.stdout ?? '') + (out.stderr ?? '') }
}

function unreadable(tool, out, found) {
  // a tool that failed without a finding we can read (a crash, a missing plugin, a new format) is not clean
  if (out.code !== 0 && found.size === 0) {
    console.error(`${tool}: exit ${out.code} but no finding could be read:\n${out.text.slice(-2000)}`)
    process.exit(2)
  }
}

function add(found, key) {
  found.set(key, (found.get(key) ?? 0) + 1)
}

function collect(tool, cfg) {
  const found = new Map()
  if (tool === 'eslint') {
    const report = join(ROOT, 'node_modules', '.cache', 'eslint-ratchet.json')
    const out = run(['npx', 'eslint', '.', '-f', 'json', '-o', report])
    if (existsSync(report)) {
      for (const file of JSON.parse(readFileSync(report, 'utf8'))) {
        for (const m of file.messages) add(found, `${norm(file.filePath)}::${m.ruleId ?? (m.fatal ? 'fatal' : 'other')}`)
      }
    }
    unreadable(tool, out, found)
  } else if (tool === 'tsc') {
    const out = run(cfg.tsc)
    for (const line of out.text.split(/\r?\n/)) {
      const m = TSC_LINE.exec(line.trim())
      if (m) add(found, `${norm(m.groups.path)}::${m.groups.code}`)
    }
    unreadable(tool, out, found)
  } else if (tool === 'english') {
    for (const f of englishFindings(cfg.roots)) add(found, `${f.path}::non-english`)
  } else {
    console.error(`unknown tool ${tool}; one of ${TOOLS.join(', ')}`)
    process.exit(2)
  }
  return found
}

function load() {
  if (!existsSync(BASELINE)) return {}
  const data = JSON.parse(readFileSync(BASELINE, 'utf8'))
  return Object.fromEntries(Object.entries(data).filter(([k]) => !k.startsWith('_')))
}

function save(baseline) {
  const out = {
    _comment:
      'Findings per file::rule that existed before EA-26 reached zero. Only goes down: `node scripts/quality-ratchet.mjs lower`. Never edit a count up.',
  }
  for (const tool of TOOLS) out[tool] = Object.fromEntries(Object.entries(baseline[tool] ?? {}).sort(([a], [b]) => (a < b ? -1 : 1)))
  writeFileSync(BASELINE, JSON.stringify(out, null, 1) + '\n')
}

const sum = (obj) => [...(obj instanceof Map ? obj.values() : Object.values(obj))].reduce((a, b) => a + b, 0)

function check(tools) {
  const cfg = settings()
  const baseline = load()
  let failed = false
  for (const tool of tools) {
    const base = baseline[tool] ?? {}
    const now = collect(tool, cfg)
    const added = [...now].filter(([k, v]) => v > (base[k] ?? 0))
    const lower = Object.entries(base).filter(([k, v]) => (now.get(k) ?? 0) < v).length
    for (const [key, count] of added.sort()) {
      const [path, rule] = [key.slice(0, key.lastIndexOf('::')), key.slice(key.lastIndexOf('::') + 2)]
      console.log(`[NEW]   ${tool}: ${path} ${rule}: ${count} (baseline ${base[key] ?? 0})`)
    }
    if (lower) console.log(`[lower] ${tool}: ${lower} file/rule counts are below the baseline; run \`quality-ratchet.mjs lower\``)
    console.log(`${tool}: ${sum(now)} findings (baseline ${sum(base)})${added.length ? ' FAILED' : ''}`)
    failed ||= added.length > 0
  }
  return failed ? 1 : 0
}

function lowerBaseline() {
  const cfg = settings()
  const baseline = load()
  for (const tool of TOOLS) {
    const base = baseline[tool] ?? {}
    const now = collect(tool, cfg)
    baseline[tool] = Object.fromEntries(Object.entries(base).filter(([k]) => (now.get(k) ?? 0) > 0).map(([k, v]) => [k, Math.min(v, now.get(k))]))
    console.log(`${tool}: baseline ${sum(base)} -> ${sum(baseline[tool])}`)
  }
  save(baseline)
  return 0
}

function init() {
  if (existsSync(BASELINE)) {
    console.error('a baseline exists; it only goes down (`lower`)')
    return 2
  }
  const cfg = settings()
  const baseline = Object.fromEntries(TOOLS.map((t) => [t, Object.fromEntries(collect(t, cfg))]))
  save(baseline)
  for (const t of TOOLS) console.log(`${t}: ${sum(baseline[t])} findings in the baseline`)
  return 0
}

const [command = 'check', ...rest] = process.argv.slice(2)
if (command === 'check') process.exit(check(rest.length ? rest : TOOLS))
if (command === 'lower') process.exit(lowerBaseline())
if (command === 'init') process.exit(init())
console.error('usage: node scripts/quality-ratchet.mjs check|lower|init [eslint|tsc|english ...]')
process.exit(2)
