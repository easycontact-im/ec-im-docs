// eslint 10 flat config (https://eslint.org/docs/latest/use/configure/configuration-files) with typescript-eslint
// (https://typescript-eslint.io/getting-started): the site generator, its browser script and the repo's scripts.
import js from '@eslint/js'
import globals from 'globals'
import tseslint from 'typescript-eslint'

export default tseslint.config(
  { ignores: ['dist/**', 'coverage/**', 'node_modules/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  { files: ['site/**/*.ts', 'scripts/**/*.mjs', '*.ts', '*.js'], languageOptions: { globals: globals.node } },
  { files: ['site/assets/**/*.js'], languageOptions: { globals: globals.browser } },
)
