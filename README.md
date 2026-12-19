# Portal Worker

Use Node.js 24 and run `npm ci`, then `npm run dev`. Wrangler emulates D1 locally.
Visit /client/ for booking, /client/track for public tracking, and /ops/dispatch for the Control Tower.
Client booking history, preferences and pickup drafts use tab storage. Pickup drafts must be shared with dispatch separately. The staff-only /client/orders.html page uses the existing Ops key for client 1 until client sign-in is available. Do not distribute the key to clients. Locking Orders also locks Ops in this tab. The browser fetches 100 shipments per request, following the last booking timestamp and AWB while X-Has-More is set. Apply the index in schema.sql to existing databases for efficient paging.

Monthly GST previews use all shipments booked in the selected IST month. Selling prices are treated as taxable amounts before 9% CGST and 9% SGST. These are draft statements without an issued invoice number or supplier tax information.
Ops profitability uses mapped costs only for margin. The POD queue filters shipments without approved proof.
GET /api/health returns {"ok":true} and checks liveness only.

Run `npm run check` for TypeScript and a Wrangler deployment dry run.

## Production setup

1. Run `npx wrangler login` and confirm the configured eagle-ops-db database belongs to the intended account.
2. Apply `npx wrangler d1 execute DB --remote --file=schema.sql`. Approved JPEGs up to 500 KB are stored in the pods table by House AWB. Existing externally stored files require reapproval or a separate import.
3. The static pages are public. Protect /ops and /ops/* with Cloudflare Access before adding internal content. Cover every hostname or disable alternate routes. Authorize sensitive API requests independently.
4. Run `npm run deploy` when ready.

Static assets are served directly by Cloudflare. The Free plan supplies the 10 ms CPU limit automatically.
Keep handlers bounded, stream large objects and check CPU time in Workers Metrics under representative traffic.
Local timings cannot guarantee production CPU usage.

## Local API checks

For Wrangler development only, put `LOCAL_DEV=true` in the ignored `.dev.vars` file.
This enables `X-Ops-Key: dev-ops-key` when OPS_API_KEY is absent. Never set LOCAL_DEV
on a deployed Worker. Configure the deployed secret with `npx wrangler secret put OPS_API_KEY`.

With Wrangler stopped, run `bash tests/api.sh` from this directory. It uses curl and jq,
port 8794 and a temporary D1 database initialized from schema.sql and seed.sql.
For a fresh local database, first run:

```sh
npx wrangler d1 execute DB --local --file=schema.sql
npx wrangler d1 execute DB --local --file=seed.sql
```

Public tracking returns `{ shipment, events }`. Only supply public city names in status
updates. Booking accepts client IDs and prices from the caller. Authenticate clients
and validate prices against trusted rates before exposing booking to the internet.

## Quick booking and thermal labels

Open `/client/book.html`. Quick booking uses client ID 1. The illustrative rates are ₹68 per started 0.5 kg for Standard Surface and ₹136 for Express Air. Replace these estimates with approved tariffs and validate them server-side before accepting commercial orders.

Only the pickup and delivery PINs, actual weight, estimated price and client ID go to the booking API. The label details, payment choice and compliance fields remain in tab storage. Use Shipments → View label to reprint in the same tab. Select 4 × 6 inch paper at actual size with browser headers and footers disabled.

## Settlement ledger

Open `/ops/ledger.html` in the same tab as Dispatch to reuse the Ops key. Filters and CSV export use the current shipment snapshot. Refresh to fetch new data. Day windows include today in IST. Gross billing covers all filtered shipments. Payable and margin use known costs only, with mapped sales as the percentage denominator. Missing mappings, zero sales and margins strictly below 18% require review. Run `node tests/settlement.test.js` for the calculation and export checks.
