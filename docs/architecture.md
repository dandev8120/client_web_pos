# Frontend architecture

The portal is organized by feature. React, Ant Design, OIDC, request paths, payloads, persisted storage keys and FunctionCodes remain the existing system contracts.

## Where code belongs

```text
src/
  app/
    App.tsx                         application composition
    providers/                     OIDC, theme and preferences
    bootstrap/                     authenticated session initialization
    auth/                          loading and authentication guards
    routes/                        lazy pages and route composition
    errors/                        error page presentation
    layouts/                       navigation and shell utilities
    notifications/                 application lifecycle notifications
    workers/                       update service worker
  modules/<feature>/
    domain/                        pure types, mapping and rules
    application/                   use cases and the ports they require
    infrastructure/
      api/                         feature HTTP routes and wire contracts
                                   API/cache/browser service implementations
    presentation/                  pages, components and hooks
  shared/
    auth/                          session storage and OIDC configuration
    authorization/                 stable FunctionCode constants
    browser/                       shared clipboard behavior
    contracts/                     pure contracts shared by independent entries
    hooks/                         generic UI hooks
    http/                          clients, headers and transport errors
    i18n/locales/                  English and Vietnamese resources
    lib/                           pure reusable utilities
    notifications/                 shared toast integration
    routing/                       safe return URLs and error route builders
    security/                      existing DevTools/keyboard behavior
    storage/                       storage key contracts
    styles/                        existing common styles
    ui/                            generic components, documents and SmartTable
  vat-invoice-portal/               independent public entry and HTTP client
  generated/                       generated version information
```

Create a layer only when it has a responsibility. Do not add empty folders, generic repositories, service wrappers with no behavior, dependency injection containers or barrel files for every directory.

Existing integration services intentionally live in `infrastructure`: they perform HTTP, storage, cache or browser work. Pure business functions and new use cases must not acquire those dependencies. For example, `modules/orders/application/refreshReceiptRow.ts` accepts a small `ReceiptRefreshGateway`; `OrderService` supplies the API implementation and performs its existing permission check.

## Dependency direction

- `app` composes the application and may import feature modules and shared code.
- `shared` must not import `app` or a feature module.
- Feature `domain` and `application` code must not import presentation, infrastructure, React, Ant Design or Axios.
- Feature infrastructure must not import presentation or application composition.
- Presentation calls an integration service or a use case. It must not call files in `infrastructure/api` directly.
- Domain/application code must not import browser, auth, security or HTTP infrastructure from shared. Presentation must not call the shared HTTP clients directly. The Node host must not import browser application code.
- Static import cycles are rejected, including cycles through type imports.
- Public VAT may import its own code and pure shared contracts/utilities/styles. It must not import admin modules, authenticated clients, the audit queue or application providers.

Use `@/` for imports from another feature or shared code. It points to `src/`. Use relative imports inside a feature. Server ESM imports use emitted `.js` extensions; do not use the browser alias in Node host files. Worker `new URL(..., import.meta.url)` paths remain relative.

## Naming and ownership

- Pages use `PascalCasePage.tsx`; reusable React components use PascalCase.
- Hooks start with `use` and belong beside the feature they coordinate.
- Pure types, contracts, mapping and rules use descriptive camelCase filenames.
- Prefer a business name such as `OrderSummaryRow` over `DataType`.
- An API adapter owns its route, request and wire response type. It uses the shared `ApiClient` and headers; it does not create another Axios instance or read a token to put in a URL.
- Repeated API base paths are private named constants in their adapter. Reuse `WILDCARD_GRANT` for full function permission; router catch-all patterns and data-scope wildcard values have separate meanings.
- Reuse functions and typed contracts by composition. Do not add class inheritance or a global constants file solely to move literals elsewhere. Extract values that represent a repeated contract or meaningful policy; keep their owner and unit clear.
- Generic search results use `shared/contracts/pagination.ts`. Query encoding uses `shared/http/queryParams.ts`, preserving repeated array keys and existing null handling.
- File downloads use `shared/browser/fileDownload.ts`; retain each feature's file bytes, MIME type, filename and URL-release delay. Image/PDF preview URL ownership stays with the preview lifecycle. SmartTable retains its CSV escaping and formula protection before downloading.
- Keep DTO/wire field names, FunctionCode values and persisted keys unchanged when reorganizing files.
- Keep pagination, filters, selection and single-row refresh behavior with their feature. SmartTable owns generic table behavior, not business API actions.
- Shared VAT contracts and mapping contain no React, auth, cache or HTTP imports. Public VAT keeps its separate bootstrap and transport.

## Host and build

`app.ts` remains the common Express factory/default export required by local hosting and deployment. Its helpers are separated into `server/config`, `server/middleware`, `server/proxy` and `server/printing`. `server.ts` starts the local server and attaches development Vite.

There are still two browser entries: `index.html` and `vat.html`. Vite owns bundling and service worker generation. Keep `/service-worker.js`, private HTML views, protected image requests, the existing CSP/proxy flow and the production guard settings. Do not introduce a per-platform runtime config generator or another custom build packager.

The root HTML files are the only maintained templates. `index.html` boots the admin app; `vat.html` boots the independent public VAT app. The HTML plugin injects `metadata.json` values at dev/build time. `views/index.html` and `views/vat.html` are generated production output with hashed asset references, excluded from Git and regenerated by the build; do not edit them as a second source. Express serves these private views while `public` contains browser assets.

Only `.env.development` and `.env.production` are maintained. Local work uses development. The Node host loads the matching file, preserving deployment environment variable precedence; it does not load `.env.local` or other fallback files. Vite uses its standard mode-based loading with those two files. Production does not inherit development's self-signed local API setting.

Tailwind source paths are relative to `src/shared/styles/global.css`: `source("../../")` scans all `src`, and explicit HTML sources point three levels up to the root templates. When relocating CSS, update these paths and check emitted utility selectors and browser computed styles. An unchanged stylesheet body does not prove that generated CSS is unchanged.

## Errors, permissions and data

Permission data is authoritative only after it is loaded from the server for the current session. Browser storage must not grant access. Preserve login/logout account-switch invalidation and request-generation checks.

Confirmed denial is 403; authentication failure is 401. Failed authorization bootstrap caused by an unavailable server, invalid response or other server error displays the 500 error page. Error views bypass business permission checks and keep a safe internal `returnUrl`.

Validate a wire response at the adapter boundary before mapping it. Do not let an invalid successful response become a raw `TypeError` in presentation. Keep protocol failures and empty successful results distinct. Do not silently change the existing envelope convention across unrelated services.

## Checks and handoff

```shell
pnpm run typecheck
pnpm run check:architecture
pnpm run lint
pnpm run build
pnpm run sonar
```

`lint` runs strict TypeScript, unused declaration/parameter checks and the import-boundary check. It is not an ESLint run. The architecture check uses Babel to read imports; it writes no build output and does not execute application code.

Run Sonar when requested or at an agreed review milestone. Generated files, seed data and the existing Coming Soon pages remain excluded from that scan. Do not remove CSS overrides, introduce parallel queue operations or replace compatibility fallbacks just to clear a warning. Record justified exceptions and verify the behavior affected by a proposed change.

Refactors require checks of the contracts they touch: session/permissions and 401/403/500 recovery, cache ownership, row refresh payload/key, public VAT isolation, language resources and the host routes. Test scripts, probes and isolated browser/build fixtures must be deleted after verification. Preserve the exact changed originals until the user confirms TEST OK.

The original-to-current source mapping for the November 28 standardization is kept with the pending originals in `.codex/backups/pending/fe-clean-architecture-20261128/restore-map.json` at the parent workspace, rather than duplicating source in the repository.
