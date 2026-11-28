# POS CENTER Portal

<div align="center">
  <strong>Point of Sale · Retail Operations · Reporting</strong><br />
  Internal web client for Biti's POS Center platform
</div>

<br />

<div align="center">
  <a href="https://react.dev/"><img alt="React 19" src="https://img.shields.io/badge/React-19-149eca?logo=react&logoColor=white"></a>
  <a href="https://www.typescriptlang.org/"><img alt="TypeScript 7" src="https://img.shields.io/badge/TypeScript-7-3178c6?logo=typescript&logoColor=white"></a>
  <a href="https://vite.dev/"><img alt="Vite 8" src="https://img.shields.io/badge/Vite-8-646cff?logo=vite&logoColor=white"></a>
  <a href="https://ant.design/"><img alt="Ant Design 6" src="https://img.shields.io/badge/Ant_Design-6-1677ff?logo=antdesign&logoColor=white"></a>
  <img alt="pnpm 10" src="https://img.shields.io/badge/pnpm-10-f69220?logo=pnpm&logoColor=white">
</div>

---

## 📌 Overview

POS CENTER Portal is a responsive React client for authenticated store and back-office workflows. It connects to POS Center and related services through a shared API layer, uses the identity provider for sign-in, and receives authorization codes and function titles from the backend.

The application also contains a separate public VAT registration entry. The authenticated portal and the public VAT page build as separate HTML entries so public users do not download the full administration interface.

### Product areas

| Area | Purpose |
| --- | --- |
| Sales | Search and review orders; manage product and stock views |
| Reports | Run reports and configure scheduled delivery workflows |
| System | Access control, audit logs, email configuration, app configuration |
| VAT | Public registration and authenticated VAT configuration |
| Shared shell | Navigation, preferences, inbox, printer setup, session and error handling |

Some routes are intentionally presented as **Coming Soon**. Route availability and visible navigation are driven by the current app route setup and backend permission tree.

## 🧭 User interface

- Responsive layouts for desktop, tablet, and mobile.
- Vietnamese and English translations in `src/i18n.ts`; the public VAT entry has its own translation setup.
- Light, dark, and system theme preferences. The authenticated app applies Ant Design tokens and shared dark styles.
- Function names and page titles are resolved from the backend function tree where available.
- Shared tables, filters, skeletons, drawers, and modals live under `src/components/`.

## 🏛️ Architecture

```mermaid
flowchart LR
  UI[Pages and components] --> S[Feature services]
  S --> E[API endpoint groups]
  E --> C[Shared API clients]
  C --> H[HTTP client and interceptors]
  H --> P[POS Center / related APIs]
  H --> X[Same-origin Express proxy when configured]
  X --> P
  UI --> L[Local browser cache]
  I[OIDC provider] --> A[Authenticated app]
  B[Backend function tree and grants] --> A
```

### Request path

1. A page or component calls a feature service.
2. The service calls a typed endpoint group from `src/api/endpoints.ts`.
3. The endpoint uses the configured `ApiClient` from `src/api/apiClient.ts`.
4. The shared HTTP layer handles transport configuration, authentication headers, CSRF behavior, and response envelopes.
5. Results are normalized into DTOs before they reach UI state.

Keep each layer focused: pages render and coordinate interaction; services own client-side orchestration; endpoint groups own URL and DTO mapping; `ApiClient` owns HTTP transport.

## 📂 Source map

```text
src/
├── api/                 # API host/timeouts, endpoint groups, shared HTTP client
├── components/          # Shared UI and feature-specific components
│   ├── access-control/
│   ├── audit/
│   ├── orders/
│   ├── products/
│   ├── reports/
│   └── skeletons/
├── constants/           # Function codes, storage keys, shared constants
├── dtos/                # API request/response DTOs
├── hooks/               # Reusable React hooks
├── layouts/             # Authenticated application shell
├── pages/               # Route-level screens
├── services/            # Feature services and local cache coordination
├── utils/               # Formatters, permissions, logging, helpers
├── vat-invoice-portal/          # Separate public VAT application entry
├── workers/             # Background audit-log worker
├── App.tsx              # Providers, authentication, routing, app startup
├── i18n.ts              # Main app translations
└── main.tsx             # Authenticated application entry
```

Other root files:

- `server.ts`: Express development/production host, proxy routes, Bearer-authenticated printer endpoints, and public VAT entry routing.
- `vite.config.ts`: Vite setup, HTML metadata substitution, separate VAT entry, and production chunking.
- `metadata.json`: App title, description, logo paths, footer, and SEO keywords.
- `vat.html`: HTML entry for the public VAT application.

## ⚙️ Requirements

- Node.js compatible with Vite 8.
- pnpm 10 (the repository pins `pnpm@10.15.0`).
- Network access to the configured OIDC provider and backend APIs.
- Local TLS certificate files only when `HTTPS_ENABLED=true`.

Check installed versions:

```bash
node --version
pnpm --version
```

## 🚀 Run locally

Install dependencies and start the development host:

```bash
pnpm install
pnpm dev
```

Configure `.env.development` first. The current development profile uses `PORT=44374`; check the terminal output for the actual URL. For local HTTPS, provide the certificate referenced by `HTTPS_PFX_PATH` under `.certs/` and the passphrase through a private environment source.

### Environment variables

| Variable | Purpose |
| --- | --- |
| `PORT` | Express listen port for local/Node/Docker hosting |
| `VITE_DEVTOOLS_BLOCK_ENABLED` | `true`: block DevTools shortcuts and enable the detector/debugger/console clearing; `false`: allow debugging while retaining audit logs. Rebuild after changing it. |
| `APP_URL` | Canonical app URL used by the host |
| `HTTPS_ENABLED` | Enable HTTPS for the local Express server |
| `HTTPS_PFX_PATH` | Path to the local PFX certificate |
| `HTTPS_PFX_PASSPHRASE` | PFX passphrase; keep outside committed source/config |
| `VITE_POS_CENTER_API_URL` | POS Center API host; blank may use the same-origin proxy |
| `VITE_POS_CENTER_TIMEOUT` | POS Center request timeout in milliseconds |
| `VITE_AUTH_SERVICE_API_URL` | Optional auth service host |
| `VITE_CATALOG_SERVICE_API_URL` | Optional catalog service host |
| `VITE_SAP_GATEWAY_API_URL` | Optional SAP gateway host |
| `VITE_SF_API_URL` | Optional SF service host |
| `VITE_OIDC_AUTHORITY` | OIDC issuer/authority URL |
| `VITE_OIDC_CLIENT_ID` | Public OIDC client identifier; never place a client secret in `VITE_*` |
| `VITE_OIDC_SCOPE` | Requested OIDC scopes |
| `VITE_OIDC_REDIRECT_URI` | Sign-in callback URI; runtime origin is used when configured origin differs |
| `VITE_OIDC_POST_LOGOUT_REDIRECT_URI` | Sign-out callback URI |
| `VITE_OIDC_NAME_CLAIM` | Claim used for the display name |
| `VITE_OIDC_ROLE_CLAIM` | Claim used for role display/fallbacks |

Vite exposes `VITE_*` values to browser code. Treat them as public. Never put passwords, private keys, client secrets, or service credentials in `VITE_*` variables. Use a local ignored env file or deployment secret manager for secrets.

The full environment loading order is implemented in `vite.config.ts` and `server.ts`; inspect those files before changing how local env files are selected.

## 🧪 Development commands

```bash
pnpm dev       # Express host with Vite middleware
pnpm lint      # TypeScript check (tsc --noEmit)
pnpm build     # Vite client build plus bundled Express server
pnpm start     # Start the production server bundle
pnpm clean     # Remove generated build output
```

`predev` and `prebuild` generate `src/generated/version.ts` before the main command runs.

## 🔐 Authentication and access control

- Sign-in uses `react-oidc-context` and `oidc-client-ts`, configured in `src/services/oidcConfig.ts`.
- Authenticated routes are composed in `src/App.tsx`; public VAT routes use `vat.html` and `src/vat-invoice-portal/`.
- The backend authorization APIs supply function codes and the function tree. The client caches these for responsive navigation and resolves visible functions from the returned data.
- UI permission checks improve navigation and UX; they do not replace backend authorization. APIs must enforce their own permissions.
- The Express host provides same-origin proxy support and Bearer forwarding for configured flows. Printer requests are verified with the configured Identity Server userinfo endpoint; review `server.ts` and `server/printerAuthorization.ts` before changing authentication, TLS, or proxy behavior.

## ⚡ Data loading and caching

- Feature services are responsible for reading and refreshing their browser caches.
- Startup warms independent reference-data APIs concurrently after authorization becomes ready.
- Orders and Products render from their current URL/filter state; their search requests are page-owned and should not block unrelated screens.
- Reuse existing service refresh methods instead of issuing duplicate fetches directly from components.
- Do not cache authorization decisions as a security boundary; backend grants remain authoritative.

For a slow screen, use browser DevTools Network and Performance panels to distinguish API wait time, downloaded chunk size, and main-thread rendering. Record the endpoint, transfer time, response size, and route before optimizing.

## 🌐 Translations and page titles

- Add UI strings to both `en.translation` and `vi.translation` in `src/i18n.ts`.
- Use translation keys in components rather than inline user-facing copy.
- Use backend function titles for permission-controlled navigation and page titles. Keep `metadata.json` for the application-level title and metadata.
- The VAT public entry has a separate i18n module; add public VAT strings there when applicable.

## 🧩 Adding a feature

1. Define request/response DTOs under `src/dtos/`.
2. Add typed paths under the appropriate group in `src/api/endpoints.ts`.
3. Implement orchestration/cache handling in `src/services/`.
4. Build page-specific UI under `src/components/<feature>/` and `src/pages/`.
5. Add route configuration in `src/App.tsx` and permission codes from the backend function tree.
6. Add Vietnamese and English text; verify loading, empty, error, and permission states.
7. Run `pnpm lint` and `pnpm build` before submitting changes.

Prefer existing Ant Design, React, and browser APIs. Keep DTOs and URL state explicit. Avoid adding dependencies for small utilities.

## 📦 Production build

```bash
pnpm build
pnpm start
```

The application has one shared Express entry, `app.ts`, for environment loading, React deep links, the public VAT entry, OIDC/API proxy, health and browser audit context. `server.ts` starts HTTP/HTTPS; development additionally attaches Vite. There are no platform branches or separate copies of these routes.

The `build` command in `package.json` runs Vite and esbuild directly. Root `index.html` and `vat.html` are the only maintained HTML templates. Vite injects `metadata.json` and emits both entries with the browser assets into `public/`:

- `static/`: source fonts and images. Their public URLs remain `/fonts/...` and `/images/...`.
- `public/`: generated HTML, browser assets and the update worker. Express preserves the HTML routing, security and cache headers. There is no separate `views/` output or HTML copy step.
- `build/server.cjs`: the private Node executable. It is not a public browser asset.

Run `pnpm build` and `pnpm start`, or use the existing Dockerfile. A reverse proxy such as Nginx forwards the whole site to this Node application; it does not need per-page, VAT or OIDC routing rules.

Vercel uses its native Express support with the root `app.ts` entry; there is no separate Vercel configuration file. Root Directory must point to the directory containing `package.json`. Remove any saved Vite/`dist` override in Project Settings and select Express with automatic output detection. The application serves the generated `public/` output. See the [official Express deployment documentation](https://vercel.com/docs/frameworks/backend/express).

Dependency lifecycle permissions live in `pnpm-workspace.yaml`: only `esbuild` may run its install script; `core-js` is explicitly ignored because its postinstall only displays a support banner. Both Docker installation stages copy this configuration before installing dependencies. The PWA integration replaces the deprecated worker-build option with Vite 8's `codeSplitting: false`, preserving a single service-worker bundle.

Use the same environment variables for every runtime: `VITE_OIDC_AUTHORITY`, the existing OIDC client/scope/callback values, and `VITE_POS_CENTER_API_URL` (or `VITE_API_POS_HOST` / `VITE_API_BASE_URL`). `POS_CENTER_API_URL` supplies the server-side upstream when the FE uses relative `/api/...` URLs. API base URLs do not include the `/api` suffix. Browser `VITE_*` values are selected at build time; server upstream values are read at process startup.

Express reads `process.env` after dotenv loads the existing environment files once at application startup. Only development and production are supported; local work uses development. Existing process variables take priority over the matching `.env.development` or `.env.production` file. Configure the same public service URLs for the frontend build and the running Express application; deployments without env files must supply runtime environment variables. No generated environment JSON is used. DevTools shortcut/context-menu attempts are audited in every environment. VITE_DEVTOOLS_BLOCK_ENABLED controls shortcut blocking and the detector/debugger/console clearing independently of development or production. It defaults to false in .env.development and true in .env.production; change the matching file or build environment and rebuild to apply it. Native context menus, selection, copy and paste remain available in both environments. When blocking is enabled, the app loads disable-devtool 0.3.9 with console-object/debugging-library detectors and clearLog=true. A scoped one-second timer also clears the console and executes a literal debugger statement; Vite output minification keeps that statement (dropDebugger:false). No about:blank redirect. State changes are deduplicated across detectors and debugger timing as SECURITY_DEVTOOLS_OPEN/CLOSE. When blocking is disabled, either environment keeps viewport audit without starting the library or debugger timer. Shortcut attempts retain their own audit event. Audit page tabs are fixed English labels: 1 Audit logs, 2 Application logs, 3 System monitoring. This is best-effort UI deterrence, not an authorization boundary.

Upstream services must be reachable from the running host; `localhost` refers to that host. Register the deployed origin's OIDC callback URLs with Identity Server. A static-only host cannot execute the server-side proxy, and a cloud host cannot automatically access LAN printers. Start a fresh sign-in after redeploy rather than reusing an old callback URL containing `code` and `state`.

## 🛠️ Troubleshooting

| Symptom | Check |
| --- | --- |
| OIDC redirect mismatch | Authority/client callback registration, current origin, and redirect URI env values |
| API request fails or times out | API host, same-origin proxy routing, service health, timeout, and browser Network timing |
| HTTPS server will not start | PFX file path, passphrase source, certificate validity, and port availability |
| Page/menu missing | Backend function tree, granted function codes, active route, and user role |
| Translation key shown verbatim | Key exists in both main locales or the separate VAT locale |
| Dark colors appear inconsistent | Inline colors or feature CSS may bypass shared theme tokens; inspect the component styles |

## 🔒 Security notes

- Do not commit `.env.local`, production credentials, PFX files, signing keys, or private certificates.
- Rotate any credential that was committed or shared outside an approved secret store.
- `VITE_*` values are public after build.
- Never trust client-side permission checks or local browser cache for API authorization.
- Do not log access tokens, passwords, or sensitive personal data.

Production browser bundles use explicit sourcemap:false, Oxc minification and hash-only asset/chunk names. A build-only, lazily imported javascript-obfuscator pass applies to chunks containing keyboard/auditLogger; vendor chunks are excluded. It uses browser-no-eval and disables control-flow flattening, dead-code injection, global renaming and self-defending transformations. No public source maps are emitted; private Node build/server.cjs.map remains for diagnostics. These measures increase inspection effort, not confidentiality or authorization. Local development bypasses this pass. Sidebar tree connectors are per-row segments, with Ant selection transforms neutralized, and are shared by desktop and mobile drawer navigation.
