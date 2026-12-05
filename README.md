# ec-im-docs

EasyAlert's documentation, published at <https://docs.easyalert.io>. The site is built by our own static site
generator in `site/` (EA-262): no docs framework, no hosted service, nothing loaded from another host.

## Commands

```bash
npm install
npm run build          # docs.json + the .mdx pages -> dist/
npm run serve          # dist/ on http://127.0.0.1:4321 (PORT=… to change it)
npm run check          # eslint, tsc, English check (ratchet at 0), unit tests with coverage
```

The build stops, listing every problem, when a page is not in `docs.json` (or `docs.json` lists a missing page), a page
has no `title`, a tag is not a known component, an icon is not mapped, or an internal link reaches no page or heading.

## Writing a page

A page is an `.mdx` file: frontmatter (`title`, `description`), then Markdown. Its address is its path without `.mdx`
(`guides/management/teams.mdx` is `/guides/management/teams`); add it to `docs.json` under its tab and group.
Internal links start with `/` and may end with a heading's `#id` (a heading's id is its text in lower case, spaces as
hyphens).

Components are tags at the start of a line, their content indented:

| Component | Use |
|---|---|
| `<Note>`, `<Info>`, `<Tip>`, `<Warning>` | a callout |
| `<Steps>` with `<Step title="…">` | numbered steps |
| `<CardGroup cols={2..4}>` with `<Card title="…" icon="…" href="/…">` | cards, a link when `href` is set |
| `<AccordionGroup>` with `<Accordion title="…" icon="…">` | collapsible sections |
| `<Tabs>` with `<Tab title="…">` | tabs (every panel shows without JavaScript) |

`icon` takes a Font Awesome name; `site/icons.ts` maps it to a Lucide icon. A new name needs a line there. A single
letter (`icon="z"`) is drawn as that letter.

Code blocks take a language and an optional title: ` ```json config.json `.

## API reference

`api-reference/openapi.json` is the part of ec-im-api's OpenAPI snapshot a customer calls (the alert ingest and the
workflow webhook). Never edit it: `node scripts/sync-openapi.mjs` copies it from `../ec-im-api/tests/fixtures/openapi.json`,
and a unit test fails when the copy is stale. Each operation becomes a page under *API Reference*.

## Deploy

`Dockerfile.Prod` (and the identical `Dockerfile.Dev`) build the site and serve it with nginx as an unprivileged user on
port 8080 (`nginx.conf`: `/path` from `path.html`, a trailing slash redirected, `404.html`, a Content-Security-Policy
allowing this site only, `/health`).

Kodeshift (the `kodeshift` branch, the same layout as ec-im-status) builds and deploys it: a push to `dev` goes to
`dev-docs.easyalert.io`, a merge into `prod` to `docs.easyalert.io`. The project's `DOCKERFILE` variable picks the
Dockerfile; the site has no other setting.

## Tests

`site/*.test.ts` (vitest): the parser, rendering, navigation, the link check, search, icons, the API reference, a whole
build in a temporary folder and the server. The live group `docs-site` (ec-im-ui `e2e/live`) opens every page in a
browser, searches, and follows the docs links of the landing page and the app.
