# Separate Workers

The repository root still builds the existing portal. For the two new services, connect the same GitHub repository twice in Cloudflare Workers Builds with these settings.

| Worker name | Root directory | Runtime secret | Build command | Deploy command |
| --- | --- | --- | --- | --- |
| eagle-client | client-worker | CLIENT_API_KEY | npm run check | npm run deploy |
| eagle-ops | ops-worker | OPS_API_KEY | npm run check | npm run deploy |

Use distinct random secret values. Set them as encrypted Worker secrets, never in public assets or build logs. For local use, put each secret in the corresponding project's ignored .dev.vars file. The Orders screen sends X-Client-Key for account 1. It fails closed when the secret is absent. Keep this key restricted to authorized billing readers. The Dispatch and Ledger screens use X-Ops-Key. Protect the entire internal hostname with Cloudflare Access, including any alternate routes.

Both projects use the existing eagle-ops-db database and require the same private eagle-ops-pods R2 bucket in that account. Verify R2 is enabled and create the bucket if absent before deploying. Leave public bucket access off. Both services use the root schema.sql database layout. Existing approved D1 images remain readable with the original bare AWB marker. No migration or remote writes are performed by the local tests.

Do not retire the original service until both new URLs, authentication, booking, tracking and PODs have been verified. During the transition, the original portal can only read D1 images. It will not display new R2-only uploads. The original booking API still accepts caller-supplied prices. Validate rates and client identity before accepting commercial bookings.

## Local checks

With Node 24, curl and jq installed, run from the repository root:

```sh
npm ci
npm --prefix client-worker run check
npm --prefix ops-worker run check
bash split-tests/workers.sh
```

The script uses temporary local storage on ports 8871 and 8872. It uses synthetic keys, independent of production secrets. For standalone builds, run npm ci inside each service directory. Check production CPU time in Workers Metrics with realistic traffic, especially for legacy D1 BLOB reads.
