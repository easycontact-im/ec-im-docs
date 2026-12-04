/**
 * Source text is English (EA-27): code, comments, UI copy and test data.
 *
 * Flags a line with Turkish letters, or with Turkish words spelled in ASCII that are not English words. A line that
 * must keep non-English text (a Turkish translation, Unicode test data) carries the marker `allow-non-english` and
 * the reason. Same rules as the Python repos' scripts/check_english.py; ported from ShiftLabs ui/scripts/check-english.mjs
 * (the Turkish part only). The Desk, commits to the owner and chat stay Turkish; this check is about the code.
 *
 * This file is identical in every EasyAlert TypeScript repo; roots come from package.json "easyalertQuality".
 *
 *   node scripts/check-english.mjs            the repo's roots
 *   node scripts/check-english.mjs some/dir   other paths
 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { extname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const ROOT = resolve(fileURLToPath(import.meta.url), '../..')

const LETTERS = /[çğıöşüÇĞİÖŞÜ]/ // allow-non-english: the Turkish letters this check looks for
// Turkish words written without Turkish letters that do not occur in English text or code
const ASCII_WORDS = new RegExp(
  '\\b(olarak|degil|icin|eger|sadece|zaten|yoksa|varsa|gelen|dondur|donduruyor|kullanilir|' + // allow-non-english: patterns
    'burada|simdi|hepsi|ayarlar|basarili|kayit|yapilir|opsiyonel|hedeflerini|kullanim|' + // allow-non-english: patterns
    'calisir|calistir|olusturur|olustur|eklenir|silinir|bulunamadi|gerekli|veriler|degeri)\\b', // allow-non-english: patterns
  'i',
)
const MARKER = 'allow-non-english'
const EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.css', '.html', '.md', '.json', '.yaml', '.yml'])
const SKIP = new Set(['node_modules', 'dist', 'coverage', 'test-results', 'playwright-report', '.git', '.expo', 'android', 'ios'])

export function settings() {
  const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'))
  return { roots: ['src', 'scripts'], ...(pkg.easyalertQuality ?? {}) }
}

function* files(path) {
  const stat = statSync(path, { throwIfNoEntry: false })
  if (!stat) return
  if (stat.isFile()) {
    if (EXTENSIONS.has(extname(path)) && !path.endsWith('package-lock.json')) yield path
    return
  }
  for (const entry of readdirSync(path).sort()) {
    if (!SKIP.has(entry)) yield* files(join(path, entry))
  }
}

/** Every non-English line under the roots as { path (relative, /), line, text }. */
export function findings(roots = settings().roots) {
  const found = []
  for (const root of roots) {
    for (const path of files(resolve(ROOT, root))) {
      readFileSync(path, 'utf8')
        .split(/\r?\n/)
        .forEach((text, index) => {
          if (!text.includes(MARKER) && (LETTERS.test(text) || ASCII_WORDS.test(text))) {
            found.push({ path: relative(ROOT, path).split('\\').join('/'), line: index + 1, text: text.trim().slice(0, 120) })
          }
        })
    }
  }
  return found
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2)
  const found = findings(args.length ? args : undefined)
  for (const f of found) console.log(`${f.path}:${f.line}: ${f.text}`)
  console.log(`non-English lines: ${found.length}`)
  process.exit(found.length ? 1 : 0)
}
