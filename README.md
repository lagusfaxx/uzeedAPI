# UZEED Members MVP (Next.js + Express + Postgres 17 + Prisma + Khipu)

> **Importante seguridad:** NO subas a GitHub tu `KHIPU_API_KEY` ni tu `merchant secret`. Configúralos como variables de entorno en Coolify.

## Dominios recomendados
- Web: `uzeed.cl`
- API: `api.uzeed.cl`

## Local (dev)
```bash
cd infra
docker compose -f docker-compose.dev.yml up --build
```
- Web: http://localhost:3000
- API: http://localhost:3001

## Producción con Coolify (resumen)
1. Crear Project `uzeed-members`.
2. Crear Resource **Postgres 17** en el mismo server `Uzeed` (NO localhost).
3. Crear App `api` desde repo:
   - Build Pack: Dockerfile
   - Base Directory: `apps/api`
   - Exposed port: `3001`
   - Dominio: `api.uzeed.cl` (SSL ON)
4. Crear App `web` desde repo:
   - Base Directory: `apps/web`
   - Exposed port: `3000`
   - Dominio: `uzeed.cl` (SSL ON)
5. Variables de entorno:
   - API: `DATABASE_URL`, `SESSION_SECRET`, `CORS_ORIGIN=https://uzeed.cl`, `COOKIE_SECURE=true`, `PRISMA_DB_PUSH=true`, `KHIPU_*`.
   - WEB: `NEXT_PUBLIC_API_URL=https://api.uzeed.cl`, `NEXT_PUBLIC_SITE_URL=https://uzeed.cl`.

## Khipu (Instant Payments v3)
- Crear pago: `POST /v3/payments` (Api-Key) citeturn0search3
- Webhook: `notify_url` + `notify_api_version: "3.0"` citeturn1view0
- Verificación firma webhook: header `x-khipu-signature` (HMAC SHA256, base64) usando `merchant secret` citeturn1view0
