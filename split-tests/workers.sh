#!/usr/bin/env bash
# Run after npm ci in the repository root. No remote resources are touched.
set -euo pipefail
cd "$(dirname "$0")/.."
export WRANGLER_HIDE_BANNER=true WRANGLER_SEND_METRICS=false
root=$PWD
state=$(mktemp -d)
wrangler="$root/node_modules/.bin/wrangler"
client=http://127.0.0.1:8871
ops=http://127.0.0.1:8872
pids=()
cleanup() {
  for pid in "${pids[@]}"; do kill "$pid" 2>/dev/null || true; done
}
trap cleanup EXIT
if grep -riInE '/ops/|OPS_API_KEY|X-Ops-Key|vendor|buying_cost|raw_(event|status|pod)|margin_alert' client-worker/{public,src,wrangler.toml}; then exit 1; fi
if grep -riInE '/client/|/api/public/|CLIENT_API_KEY' ops-worker/{public,src,wrangler.toml}; then exit 1; fi

for sql in schema.sql seed.sql; do
  "$wrangler" d1 execute DB --config client-worker/wrangler.toml --local --persist-to "$state" --file="$sql" --json >"$state/$sql.json"
done
echo '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAMCAgICAgMCAgIDAwMDBAYEBAQEBAgGBgUGCQgKCgkICQkKDA8MCgsOCwkJDRENDg8QEBEQCgwSExIQEw8QEBD/wAALCAAEAAQBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AVN//2Q==' | base64 -d > "$state/tiny.jpg"
hex=$(od -An -tx1 -v "$state/tiny.jpg" | tr -d ' \n')
"$wrangler" d1 execute DB --config client-worker/wrangler.toml --local --persist-to "$state" --json --command="
  INSERT INTO pods(house_awb,image_data) VALUES ('DEMO001',X'$hex'),('DEMO002',X'$hex');
  UPDATE shipments SET approved_pod_key = house_awb WHERE house_awb = 'DEMO001';" >"$state/fixtures.json"

start() {
  (cd "$1-worker" && exec "$wrangler" dev --local --ip 127.0.0.1 --port "$2" --persist-to "$state" --var "$3") >"$state/$1.log" 2>&1 &
  pids+=("$!")
  curl -fs --retry 12 --retry-delay 1 --retry-connrefused "http://127.0.0.1:$2/" >/dev/null || { cat "$state/$1.log"; exit 1; }
}
start client 8871 CLIENT_API_KEY:billing-test
start ops 8872 OPS_API_KEY:ops-test
request() {
  local want=$1 url=$2 status
  shift 2
  status=$(curl -sSL -D "$state/headers" -o "$state/body" -w '%{http_code}' "$url" "$@")
  echo "$status $url"
  if [[ "$status" != "$want" ]]; then head -c 500 "$state/body"; exit 1; fi
}
key=(-H 'X-Ops-Key: ops-test')
billing=(-H 'X-Client-Key: billing-test')
for page in book orders track; do request 200 "$client/client/$page.html"; done
for page in dispatch ledger; do request 200 "$ops/ops/$page.html"; done
request 200 "$ops/"
grep -q '/ops/dispatch.html' "$state/body"
request 404 "$client/ops/dispatch.html"
request 404 "$ops/client/book.html"
request 404 "$ops/api/client/book" --json '{}'
request 404 "$ops/api/client/shipments"
request 404 "$ops/api/public/track/DEMO001"
request 404 "$ops/api/public/pod/DEMO001"
request 404 "$client/api/ops/shipments" "${key[@]}"
request 401 "$ops/api/ops/shipments" "${billing[@]}"
for path in map-vendor event book-test pod/1; do
  request 404 "$client/api/ops/$path" --json '{}' "${key[@]}"
  request 401 "$ops/api/ops/$path" --json '{}'
done
request 401 "$client/api/client/shipments?client_id=1" "${key[@]}"
request 200 "$client/api/public/pod/DEMO001"
cmp "$state/tiny.jpg" "$state/body"
request 404 "$client/api/public/pod/DEMO002"
request 201 "$client/api/client/book" --json '{"client_id":1,"origin_pin":"400001","dest_pin":"110001","weight_kg":1,"selling_price":100}'
awb=$(jq -er .house_awb "$state/body")
id=$(jq -er .id "$state/body")
request 201 "$ops/api/ops/book-test" "${key[@]}" --json '{}'
request 200 "$ops/api/ops/map-vendor" "${key[@]}" --json "{\"shipment_id\":$id,\"vendor_name\":\"PRIVATE\",\"vendor_awb\":\"SECRET\",\"buying_cost\":90}"
jq -e '.margin_alert' "$state/body"
request 200 "$ops/api/ops/event" "${key[@]}" --json "{\"shipment_id\":$id,\"raw_event\":\"PRIVATE PICKUP\",\"city\":\"Delhi\"}"
request 200 "$ops/api/ops/shipments" "${key[@]}"
jq -e --arg awb "$awb" 'any(.[]; .house_awb==$awb and .vendor_awb=="SECRET" and .raw_status=="PRIVATE PICKUP")' "$state/body"
request 404 "$client/api/public/pod/$awb"
upload=("${key[@]}" -H 'Content-Type: image/jpeg')
request 415 "$ops/api/ops/pod/$id" "${upload[@]}" --data-binary 'not an image'
truncate -s 2097153 "$state/big"
request 413 "$ops/api/ops/pod/$id" "${upload[@]}" --data-binary "@$state/big"
cp "$state/tiny.jpg" "$state/full"
truncate -s 2097152 "$state/full"
for file in full tiny.jpg; do
  request 200 "$ops/api/ops/pod/$id" "${upload[@]}" --data-binary "@$state/$file"
  jq -e --arg path "approved/$awb.jpg" '.ok and .approved_pod_key==$path' "$state/body"
  request 200 "$client/api/public/pod/$awb"
  cmp "$state/$file" "$state/body"
  grep -iq '^content-type: image/jpeg' "$state/headers"
  grep -iq '^cache-control: public, max-age=86400' "$state/headers"
done
request 200 "$client/api/public/track/$awb"
jq -e '.shipment.branded_status=="Delivered" and .events[0].branded_event=="Dispatched from Origin Facility" and (tostring|test("PRIVATE|SECRET|raw_event|vendor|buying_cost")|not)' "$state/body"
request 200 "$client/api/client/shipments?client_id=1" "${billing[@]}"
jq -e 'length==4 and all(.[]; keys==["approved_pod_key","branded_status","client_gstin","client_name","created_at","dest_pin","house_awb","origin_pin","selling_price","weight_kg"]) and (tostring|test("PRIVATE|SECRET")|not)' "$state/body"
echo 'Split Worker isolation and storage checks passed'
