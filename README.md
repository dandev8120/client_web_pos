# POS CENTER

**POS CENTER Portal** is the Bitis point-of-sale web client for order and inventory workflows, access control, reporting, email, audit monitoring, and VAT configuration.

[![React](https://img.shields.io/badge/React-19-149eca?logo=react&logoColor=white)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-7-3178c6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Vite](https://img.shields.io/badge/Vite-8-646cff?logo=vite&logoColor=white)](https://vite.dev/)
[![Ant Design](https://img.shields.io/badge/Ant_Design-6-1677ff?logo=antdesign&logoColor=white)](https://ant.design/)

## Requirements

- Node.js version supported by Vite 8
- pnpm 10
- Access to the configured POS Center APIs and OIDC provider

## Quick start

```bash
pnpm install
pnpm dev
```

Configure the existing `.env.development`, `.env.production`, or `.env.local` for your environment. The development server URL and TLS settings depend on local certificates and `PORT`, `APP_URL`, and `HTTPS_ENABLED`.

## Environment configuration

Set API endpoints and OIDC values in `.env.local`. Never commit client secrets, certificates, passwords, or production credentials. Browser-visible `VITE_*` values are public configuration and must not contain secrets.

Common settings include:

| Variable | Purpose |
| --- | --- |
| `VITE_API_BASE_URL` | POS Center API base URL |
| `VITE_OIDC_AUTHORITY` | OIDC authority URL |
| `VITE_OIDC_CLIENT_ID` | Public OIDC client ID |
| `VITE_OIDC_SCOPE` | Requested OIDC scopes |
| `VITE_OIDC_REDIRECT_URI` | Sign-in callback URL |
| `PORT` | Local web server port |
| `HTTPS_ENABLED` | Enable local HTTPS when configured |

Refer to `src/api/config.ts`, `src/services/oidcConfig.ts`, and the environment-specific files for the current variable list.

## Commands

```bash
pnpm dev       # Development server
pnpm lint      # TypeScript check
pnpm build     # Client and server production build
pnpm start     # Run production build
pnpm clean     # Remove generated build output
```

## Project map

```text
src/
├── api/           # HTTP client, API configuration, endpoint definitions
├── components/    # Shared UI and feature components
├── constants/     # Function codes, storage keys, shared constants
├── dtos/          # Request and response DTOs
├── layouts/       # Authenticated application shell
├── pages/         # Route-level screens
├── services/      # API and application services
├── utils/         # Shared helpers
└── i18n.ts        # Vietnamese and English translations
```

The client uses React Router, Ant Design, and OIDC. Function labels and access grants are loaded from the backend function tree and authorization APIs. Local storage is used for selected client caches; it is not an authorization boundary.

## Development notes

- Add user-facing text to both locales in `src/i18n.ts`.
- Keep API contracts in DTOs and endpoint definitions; keep request logic in services.
- Keep authorization decisions backed by backend grants. Hiding a control in the client does not secure an API.
- Avoid committing generated output, local environment files, secrets, or certificates.
