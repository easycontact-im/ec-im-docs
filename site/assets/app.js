// docs.easyalert.io's page script (EA-262): theme, tabs, copy buttons, the mobile menu, search. The page reads without
// it (every tab panel shows, accordions are <details>); search ranks with site/search.ts, built to /assets/search.js.
import { rank } from '/assets/search.js'

const root = document.documentElement

// theme: the saved choice, else the system's (set before paint by the page's head)
document.querySelector('[data-theme-toggle]')?.addEventListener('click', () => {
  const next = root.dataset.theme === 'dark' ? 'light' : 'dark'
  root.dataset.theme = next
  try { localStorage.setItem('theme', next) } catch { /* storage blocked: this page only */ }
})

// tabs (WAI-ARIA tabs pattern: arrow keys move between tabs, https://www.w3.org/WAI/ARIA/apg/patterns/tabs/)
for (const group of document.querySelectorAll('[data-tabs]')) {
  const tabs = [...group.querySelectorAll(':scope > [role="tablist"] > [role="tab"]')]
  const select = (tab, focus) => {
    for (const t of tabs) {
      const on = t === tab
      t.setAttribute('aria-selected', String(on))
      t.tabIndex = on ? 0 : -1
      document.getElementById(t.getAttribute('aria-controls')).hidden = !on
    }
    if (focus) tab.focus()
  }
  tabs.forEach((tab, i) => {
    tab.addEventListener('click', () => select(tab, false))
    tab.addEventListener('keydown', (event) => {
      const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key]
      if (step) select(tabs[(i + step + tabs.length) % tabs.length], true)
      if (event.key === 'Home') select(tabs[0], true)
      if (event.key === 'End') select(tabs[tabs.length - 1], true)
    })
  })
  group.classList.add('ready')
}

// copy buttons
for (const button of document.querySelectorAll('[data-copy]')) {
  button.addEventListener('click', async () => {
    const code = button.parentElement.querySelector('pre')?.innerText ?? ''
    try {
      await navigator.clipboard.writeText(code.replace(/\n$/, ''))
      button.dataset.copied = ''
      button.querySelector('span').textContent = 'Copied'
      setTimeout(() => {
        delete button.dataset.copied
        button.querySelector('span').textContent = 'Copy'
      }, 1500)
    } catch { /* clipboard refused: nothing to do */ }
  })
}

// mobile menu
const menu = document.querySelector('.menu')
const sidebar = document.getElementById('sidebar')
menu?.addEventListener('click', () => {
  const open = sidebar.classList.toggle('open')
  menu.setAttribute('aria-expanded', String(open))
})

// table of contents: the section in view
const tocLinks = new Map([...document.querySelectorAll('.toc a')].map((a) => [a.getAttribute('href').slice(1), a]))
if (tocLinks.size && 'IntersectionObserver' in window) {
  const observer = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue
      for (const a of tocLinks.values()) a.removeAttribute('aria-current')
      tocLinks.get(entry.target.id)?.setAttribute('aria-current', 'true')
    }
  }, { rootMargin: '-70px 0px -70% 0px' })
  for (const id of tocLinks.keys()) {
    const heading = document.getElementById(id)
    if (heading) observer.observe(heading)
  }
}

// search
const dialog = document.querySelector('dialog.search')
const input = dialog?.querySelector('input')
const list = dialog?.querySelector('.results')
const empty = dialog?.querySelector('.search-empty')
let index = null
let selected = -1

async function loadIndex() {
  if (!index) index = await (await fetch('/search-index.json')).json()
  return index
}

function escape(text) {
  return text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
}

function show(results, query) {
  selected = results.length ? 0 : -1
  list.innerHTML = results
    .map((r, i) => `<li role="option" aria-selected="${i === 0}"><a href="${escape(r.u)}"><div class="r-path">${escape(r.t)}</div><div class="r-title">${escape(r.h || r.t)}</div><div class="r-text">${escape(r.x)}</div></a></li>`)
    .join('')
  empty.hidden = Boolean(results.length) || !query.trim()
}

function move(step) {
  const items = [...list.children]
  if (!items.length) return
  selected = (selected + step + items.length) % items.length
  items.forEach((item, i) => item.setAttribute('aria-selected', String(i === selected)))
  items[selected].scrollIntoView({ block: 'nearest' })
}

function openSearch() {
  if (!dialog || dialog.open) return
  dialog.showModal()
  input.select()
  loadIndex()
}

document.querySelector('[data-search-open]')?.addEventListener('click', openSearch)
// the shortcut as the keyboard writes it: Ctrl K, ⌘K on a Mac
const shortcut = document.querySelector('[data-shortcut]')
if (shortcut && /Mac|iPhone|iPad/.test(navigator.platform)) shortcut.textContent = '⌘K'
document.addEventListener('keydown', (event) => {
  const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName ?? '')
  if ((event.key === '/' && !typing) || (event.key.toLowerCase() === 'k' && (event.metaKey || event.ctrlKey))) {
    event.preventDefault()
    openSearch()
  }
})
input?.addEventListener('input', async () => show(rank(await loadIndex(), input.value), input.value))
input?.addEventListener('keydown', (event) => {
  if (event.key === 'ArrowDown') { event.preventDefault(); move(1) }
  if (event.key === 'ArrowUp') { event.preventDefault(); move(-1) }
  if (event.key === 'Enter') {
    event.preventDefault()
    const link = list.children[selected]?.querySelector('a')
    if (link) { dialog.close(); location.href = link.href }
  }
})
dialog?.addEventListener('click', (event) => { if (event.target === dialog) dialog.close() })
list?.addEventListener('click', () => dialog.close())
