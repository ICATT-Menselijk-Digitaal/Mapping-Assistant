# frontend

This template should help get you started developing with Vue 3 in Vite.

## Recommended IDE Setup

[VS Code](https://code.visualstudio.com/) + [Vue (Official)](https://marketplace.visualstudio.com/items?itemName=Vue.volar) (and disable Vetur).

## Recommended Browser Setup

- Chromium-based browsers (Chrome, Edge, Brave, etc.):
  - [Vue.js devtools](https://chromewebstore.google.com/detail/vuejs-devtools/nhdogjmejiglipccpnnnanhbledajbpd)
  - [Turn on Custom Object Formatter in Chrome DevTools](http://bit.ly/object-formatters)
- Firefox:
  - [Vue.js devtools](https://addons.mozilla.org/en-US/firefox/addon/vue-js-devtools/)
  - [Turn on Custom Object Formatter in Firefox DevTools](https://fxdx.dev/firefox-devtools-custom-object-formatters/)

## Type Support for `.vue` Imports in TS

TypeScript cannot handle type information for `.vue` imports by default, so we replace the `tsc` CLI with `vue-tsc` for type checking. In editors, we need [Volar](https://marketplace.visualstudio.com/items?itemName=Vue.volar) to make the TypeScript language service aware of `.vue` types.

## Customize configuration

See [Vite Configuration Reference](https://vite.dev/config/).

## Project Setup

```sh
npm install
```

### Environment Variables

AI-assisted mapping/transformation suggestions call OpenRouter directly from the browser and need an API key. Create `frontend/.env.local` (git-ignored, never commit it) with:

```
VITE_OPENROUTER_API_KEY=your-openrouter-key-here
```

This key is only used by `npm run dev`. Production builds ignore it, because anything in a Vite build ends up in public JavaScript; there, each user enters their own key in the app.

Get a key from [openrouter.ai/keys](https://openrouter.ai/keys). Without this file, the rest of the app works, but AI suggestion features will fail. Vite only reads `.env.local` on startup, so restart `npm run dev` after creating or editing it.

`npm run dev` also prefills the source and target URL fields, using `VITE_DEFAULT_SOURCE_URL` and `VITE_DEFAULT_TARGET_URL` from the committed `.env.development`. To use other URLs, set them in `frontend/.env.development.local` (`.env.local` doesn't override them). In production builds the fields are empty.

### Debug logging

The app writes nothing to the browser console by default. Open it with `?debug=1` to log AI prompts and responses. In code, use `debugLog()` from `src/utils/debugLog.ts`; the linter rejects a direct `console.*` call.

### Compile and Hot-Reload for Development

```sh
npm run dev
```

### Type-Check, Compile and Minify for Production

```sh
npm run build
```

### Run Unit Tests with [Vitest](https://vitest.dev/)

```sh
npm run test:unit
```

### Run End-to-End Tests with [Playwright](https://playwright.dev)

```sh
# Install browsers for the first run
npx playwright install

# When testing on CI, must build the project first
npm run build

# Runs the end-to-end tests
npm run test:e2e
# Runs the tests only on Chromium
npm run test:e2e -- --project=chromium
# Runs the tests of a specific file
npm run test:e2e -- tests/example.spec.ts
# Runs the tests in debug mode
npm run test:e2e -- --debug
```

### Lint with [ESLint](https://eslint.org/)

```sh
npm run lint
```
