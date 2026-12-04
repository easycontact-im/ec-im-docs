// Sets data-theme before the page paints (EA-262): the saved choice, else the system's. Loaded without defer, first in
// <head>; app.js switches it.
try {
  let theme = localStorage.getItem('theme')
  if (theme !== 'light' && theme !== 'dark') theme = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  document.documentElement.dataset.theme = theme
} catch {
  document.documentElement.dataset.theme = 'light'
}
