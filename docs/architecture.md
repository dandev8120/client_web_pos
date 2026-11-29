# React frontend structure

The portal is organized around React features and reusable frontend code. API contracts, FunctionCodes, storage keys, OIDC/session behavior and the current UI remain stable when moving files.

## Where code belongs

```text
src/
  api/
    apiClient.ts, httpClient.ts     shared transport, headers and errors
    endpoints.ts                   named exports of the API groups
    groups/                        routes and HTTP methods grouped by feature
  app/
    App.tsx                        the single application composition
    providers/                     OIDC, theme, preferences and session bootstrap
    routes/                        lazy pages and error views
    guards/                        authentication and error boundaries
  components/
    common/                        reusable layout and small controls
    tables/                        SmartTable, sizing and export helpers
    forms/                         reusable form controls
    dialogs/                       reusable dialogs
    feedback/                      loading, skeletons, toast and lifecycle notices
  features/<feature>/
    pages/                         routed screens
    components/                    feature UI
    hooks/                         feature state/interaction hooks
  services/                        named API orchestration, caches and browser services
  seed/                            existing seed JSON files, named by feature
  layouts/                         application shell/navigation
  hooks/                           generic hooks
  constants/                       FunctionCodes and storage keys
  types/                           request/response DTOs, models and shared contracts
  utils/                           named mapping, rules, browser, routing and auth helpers
  workers/                         audit worker/client and update service worker
  i18n/                            shared language resources
  vat-invoice-portal/
    pages/                         independent public VAT screen
    components/                    independent public feedback
    main.tsx                       public entry
  index.css                        current styles and Tailwind source detection
  main.tsx                         admin entry
```

Create only folders that contain actual code. A feature owns its UI pages, components and hooks; a feature does not need every subfolder. App-config is the `system` feature. Services, seed JSON, DTOs/models and helpers live directly in src/services, src/seed, src/types and src/utils. Do not repeat services/data/types/utils inside features or add utility subfolders without a concrete need. Use descriptive filenames to keep this shallow structure searchable. The public VAT entry uses the independently imported vatInvoicePortalApi.ts and vatInvoicePortalService.ts; it does not share the admin transport. Keep one `app/App.tsx`; do not add a second wrapper at src/App.tsx. Add contexts only when the app owns a real React context. There are no backend-style domain/infrastructure/presentation/application folders and no custom architecture-check script.

## Imports, names and reuse

Use `@/` for imports between directories and relative imports within the same directory or feature. Pages end in `Page.tsx`, components use PascalCase and hooks start with `use`. Prefer business names such as OrderSummaryRow over DataType. Request/response DTOs, model types and shared contracts live in src/types; mapping functions and runtime helpers live in src/utils. TypeScript interfaces/type aliases describe data and are not runtime classes. Keep existing runtime mappers and validation behavior when moving their files.

The normal flow is page/component → src/services/<namedService> → api/endpoints → API group → ApiClient/httpClient. Groups own request routes, payloads and wire responses. endpoints.ts exports the groups; it contains no copied implementation. Keep repeated route bases as private constants in their group. Components must not create a separate transport/token flow.

Share functions and typed contracts by composition. Put meaningful repeated constants with their owner instead of creating a global constants dump. Reuse WILDCARD_GRANT for full function rights; route and data-scope wildcards have their own meaning. Preserve DTO fields, API paths and persisted values.

Reuse utils/clipboard.ts and utils/fileDownload.ts. Keep exported bytes, MIME type, filename and URL-release delay. Image/PDF preview URLs keep their preview lifecycle. SmartTable owns generic table behavior; each page owns its business actions and API payloads. Preserve CSV escaping/formula protection.

The authenticated shell uses WorkspaceTabs for Portal modules. Home (including /home) and Dashboard render directly without creating tabs; existing cached entries for them are removed on load. A tab is identified by pathname; query/hash updates remain in that tab's saved URL. AppRoutes owns the route declarations once and renders them through Routes with each tab's location. React Activity keeps visited pages' state and pauses their effects while hidden. Unvisited restored tabs mount only when selected. Closing the last tab returns Home. Callback/login/error/public VAT pages are not persisted as workspace tabs.

workspaceTabs storage is one entry containing the authenticated sub, tab URLs and selected key. Reload restores the current deep link and tab list; opening the root displays Home. Another sub cannot restore that state, logout removes it and current server-derived permissions filter restored/inactive tabs before rendering. Storage contains navigation state, not permission grants or page payloads. Draft component state stays during tab switches; after reload the tab list and URL-based filters are restored.

Order detail invoice references use receiptInfo.uuid for invoiceNumber and receiptInfo.originalUuid for originalInvoiceId. parseInvoiceReference keeps the site before the first hyphen and joins the remaining receipt parts without hyphens, preserving leading zeros. downloadVatByReference delegates to the same downLoadVAT/API group as the order table. The detail VAT button and both invoice links open PdfPreviewModal; downloading is an explicit action inside the preview. Detail uses SALES_ORDERS_DETAIL_VAT_DOWNLOAD; the table retains SALES_ORDERS_TABLE_VAT_DOWNLOAD. The API group's INVOICE_REPRESENTATION_PATH defaults to /api/v2/invoice/getinvoicerepresentation. The same decoder accepts its JSON {errorCode:200,fileToBytes,fileName,description,paymentStatus} or a direct PDF from getinvoicerepresentationtofile, retaining binary Content-Disposition filenames. Changing that path does not require changing the service/UI decoder. downLoadVAT appends _siteNo_receiptNo before the .pdf extension of the API-provided filename. Downloads reuse fileDownload.

## HTML and production output

Root index.html and vat.html are the only maintained templates. Vite transforms them, injects metadata.json values and writes HTML plus hashed JS/CSS into public. static contains source assets; public is generated output excluded from Git. There is no views folder or post-build HTML relocation step. Source templates and compiled deploy output have different roles; edit only the templates.

app.ts remains the common Express factory/export. It serves generated public/index.html for admin/OIDC routes and public/vat.html for public VAT. server.ts starts local HTTP/HTTPS and development Vite. Node ESM imports use emitted .js extensions. Docker copies public and the generated build/server.cjs host. Keep /service-worker.js stable and retain the existing cache/security/proxy behavior.

Only .env.development and .env.production are maintained. Local work is development. The Node host loads the matching file with deployment variables taking precedence. Public VAT keeps its own bootstrap/client and does not import admin authentication, audit queues or API groups.

Tailwind paths are relative to src/index.css: source("./") scans src, and explicit sources ../index.html and ../vat.html point to root templates. After any move, verify those paths, generated utility selectors and computed browser styles at desktop/mobile in light/dark. Keep the existing styling rules.

## Verification and cleanup

pnpm lint / pnpm typecheck run strict TypeScript and unused checks. Build with pnpm build when changing imports, workers, CSS or hosting. Run Sonar when requested; it complements compiler and behavior checks. Existing generated/sample data and Coming Soon exclusions remain in the Sonar configuration.

Refactors need meaningful before/after checks of imports/worker paths, runtime/JSX/type behavior, API methods/URLs/payloads/query/response mapping, permissions/cache, 401/403/500 recovery, returnUrl and public VAT isolation as applicable. A successful build alone does not prove UI parity. Validate generated HTML metadata/assets and the real computed styles as well.

Delete temporary scripts, probes and browser fixtures after verification. Preserve changed originals and their source mapping in the parent workspace .codex/backups/pending until the user confirms TEST OK. Do not create permanent test/architecture scripts unless requested.
