#!/usr/bin/env bash
# Run from the project root with LOCAL_DEV=true in .dev.vars.
set -euo pipefail
state=$(mktemp -d)
for sql in schema.sql seed.sql; do
  node_modules/.bin/wrangler d1 execute DB --local --persist-to "$state" --file="$sql" --json >"$state/$sql.json"
done
node_modules/.bin/wrangler dev --local --ip 127.0.0.1 --port 8794 --persist-to "$state" >"$state/server.log" 2>&1 &
pid=$!
trap 'kill "$pid" 2>/dev/null || true' EXIT
base=http://127.0.0.1:8794/api
curl -fs --retry 10 --retry-connrefused --retry-delay 1 "$base/health" >/dev/null || { cat "$state/server.log"; exit 1; }
request() {
  local expected=$1 path=$2 code
  shift 2
  code=$(curl -sS -o "$state/body" -w '%{http_code}' "$base/$path" "$@")
  echo "$code $path"
  if [[ $code != "$expected" ]]; then cat "$state/body"; exit 1; fi
}
check() { jq -e "$@" "$state/body" >/dev/null || { cat "$state/body"; exit 1; }; }
for path in / /ops/dispatch.html /ops/ledger.html /ops/ledger.js /ops/ledger.css /ops/settlement.js /client/book.html /client/book.css /client/book.js; do
  curl -fsSL "${base%/api}$path" -o "$state/static"
  case "$path" in
    /ops/*.html) grep -q 'href="/ops/ledger.html"' "$state/static" ;;
    /client/book.html) grep -q 'class="thermal-label"' "$state/static" ;;
  esac
done
key=(-H 'X-Ops-Key: dev-ops-key')
request 401 ops/shipments
request 401 ops/status --json '{}'
request 401 ops/map-vendor --json '{}'
request 401 ops/shipments -H 'X-Ops-Key: wrong'
request 404 public/track/UNKNOWN
request 400 client/book --json '{}'
request 201 client/book --json '{"client_id":1,"origin_pin":"400001","dest_pin":"110001","weight_kg":1,"selling_price":100}'
check 'keys == ["branded_status","house_awb","id"] and (.house_awb|test("^EAG-[A-Z0-9]{6}$")) and .branded_status=="Booked at Origin"'
id=$(jq .id "$state/body")
awb=$(jq -r .house_awb "$state/body")
for cost in 82 90; do
  request 200 ops/map-vendor "${key[@]}" --json "{\"shipment_id\":$id,\"vendor_name\":\"PRIVATE\",\"vendor_awb\":\"SECRET\",\"buying_cost\":$cost}"
  check --argjson cost "$cost" '.margin_pct == (100-$cost) and .margin_alert == ($cost>82)'
done
request 200 ops/status "${key[@]}" --json "{\"shipment_id\":$id,\"raw_event\":\"PRIVATE UNDELIVERED\",\"city\":\"Delhi\"}"
check '.branded_event=="Delivery Attempted — Action Required" and .raw_event=="PRIVATE UNDELIVERED"'
request 200 ops/shipments "${key[@]}"
check --argjson id "$id" '[.[]|select(.id==$id)] | length==1 and .[0].margin_alert and .[0].margin_amount==10 and .[0].raw_status=="PRIVATE UNDELIVERED"'
request 200 "public/track/$awb"
check 'keys==["events","shipment"] and
 (.shipment|keys)==["approved_pod_key","branded_status","created_at","dest_pin","house_awb","origin_pin","weight_kg"] and
 (.events|length)==2 and all(.events[]; keys==["branded_event","city","event_time"]) and
 .events[0].branded_event==.shipment.branded_status and .events[1].branded_event=="Booked at Origin" and
 (tostring|test("PRIVATE|SECRET|UNDELIVERED")|not)'
echo "API checks passed"

# Tiny image fixture. Confirm that only approved bytes and public headers come back.
echo '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAMCAgICAgMCAgIDAwMDBAYEBAQEBAgGBgUGCQgKCgkICQkKDA8MCgsOCwkJDRENDg8QEBEQCgwSExIQEw8QEBD/wAALCAAEAAQBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AVN//2Q==' | base64 -d > "$state/tiny.jpg"
jpeg=(-H 'Content-Type: image/jpeg' --data-binary "@$state/tiny.jpg")
request 404 "public/pod/$awb"
request 401 "ops/pod/$id" "${jpeg[@]}"
request 415 "ops/pod/$id" "${key[@]}" -H 'Content-Type: image/jpeg' --data-binary 'invalid'
request 415 "ops/pod/$id" "${key[@]}" -H 'Content-Type: image/png' --data-binary "@$state/tiny.jpg"
truncate -s 512001 "$state/large"
request 413 "ops/pod/$id" "${key[@]}" -H 'Content-Type: image/jpeg' --data-binary "@$state/large"
request 200 "ops/pod/$id" "${key[@]}" "${jpeg[@]}" -H 'X-Vendor-Name: PRIVATE'
check --arg path "$awb" '.ok and .approved_pod_key==$path'
request 200 "public/track/$awb"
check --arg path "$awb" '.shipment.approved_pod_key==$path and .shipment.branded_status=="Delivered"'
request 200 "public/pod/$awb" -D "$state/headers"
cmp "$state/tiny.jpg" "$state/body"
cat "$state/headers"
grep -iq '^content-type: image/jpeg' "$state/headers"
grep -iq '^cache-control: public, max-age=86400' "$state/headers"
if grep -Eiq 'vendor|PRIVATE|SECRET|filename|x-amz-meta' "$state/headers"; then exit 1; fi
# Exercise replacement across the JSON body limit and at the JPEG size limit.
cp "$state/tiny.jpg" "$state/full.jpg"
truncate -s 512000 "$state/full.jpg"
request 200 "ops/pod/$id" "${key[@]}" -H 'Content-Type: image/jpeg' --data-binary "@$state/full.jpg"
request 200 "public/pod/$awb"
cmp "$state/full.jpg" "$state/body"
echo 'POD checks passed'
