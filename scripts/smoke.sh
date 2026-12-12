#!/usr/bin/env bash
set -euo pipefail
API="${API_URL:-http://localhost:8787/api}"

echo "== health =="
curl -sf "$API/health" >/dev/null

echo "== cms =="
curl -sf "$API/cms/blocks" >/dev/null

login() {
  curl -sf -X POST "$API/auth/login" -H 'Content-Type: application/json' \
    -d "{\"email\":\"$1\",\"password\":\"Demo@12345\"}" | python3 -c 'import sys,json; print(json.load(sys.stdin)["token"])'
}

ADMIN=$(login admin@demo.sentricore.local)
GUARD=$(login guard@demo.sentricore.local)
SUP=$(login supervisor@demo.sentricore.local)
CLIENT=$(login client@demo.sentricore.local)

echo "== workflow A =="
# Deployment request requires login
curl -s -o /dev/null -w "anon_request:%{http_code}\n" -X POST "$API/deployment-requests" -H 'Content-Type: application/json' -d '{}' | grep 401 >/dev/null
DR=$(curl -sf -X POST "$API/deployment-requests" -H "Authorization: Bearer $CLIENT" -H 'Content-Type: application/json' -d '{
  "industryType":"Corporate Office","organizationName":"Smoke Co","contactName":"Client",
  "contactEmail":"client@demo.sentricore.local","contactPhone":"9000000000",
  "locationAddress":"Sector 62","city":"Noida","state":"UP","pincode":"201301",
  "guardsRequired":2,"supervisorsRequired":1,"genderPreference":"any","shiftDurationHours":8,
  "shiftType":"day","startDate":"2026-06-01","contractMonths":12,"additionalServices":[]
}')
DR_ID=$(echo "$DR" | python3 -c 'import sys,json; print(json.load(sys.stdin)["id"])')
QT_ID=$(curl -sf -X POST "$API/crm/quotations" -H "Authorization: Bearer $ADMIN" -H 'Content-Type: application/json' \
  -d "{\"deploymentRequestId\":\"$DR_ID\",\"amount\":90000,\"validUntil\":\"2026-06-20\",\"lineItems\":[{\"description\":\"Guards\",\"quantity\":2,\"unitPrice\":18000}]}" \
  | python3 -c 'import sys,json; print(json.load(sys.stdin)["id"])')
curl -sf -X POST "$API/crm/contracts/approve" -H "Authorization: Bearer $ADMIN" -H 'Content-Type: application/json' \
  -d "{\"quotationId\":\"$QT_ID\"}" >/dev/null

echo "== workflow B =="
SITE=$(curl -sf "$API/employees/me" -H "Authorization: Bearer $GUARD" | python3 -c 'import sys,json; print(json.load(sys.stdin)["deployment"]["site_id"])')
curl -sf -X POST "$API/attendance/check" -H "Authorization: Bearer $GUARD" -H 'Content-Type: application/json' \
  -d "{\"siteId\":\"$SITE\",\"type\":\"check_in\",\"latitude\":28.6271,\"longitude\":77.3649,\"accuracyMeters\":8,\"qrToken\":\"SITE-DEMO-QR-001\"}" >/dev/null || true

echo "== workflow C =="
LT=$(curl -sf "$API/leave/types" -H "Authorization: Bearer $GUARD" | python3 -c 'import sys,json; print(json.load(sys.stdin)["types"][0]["id"])')
START=$(date -u -d '+3 days' +%F 2>/dev/null || date -u -v+3d +%F)
LV=$(curl -sf -X POST "$API/leave" -H "Authorization: Bearer $GUARD" -H 'Content-Type: application/json' \
  -d "{\"leaveTypeId\":\"$LT\",\"startDate\":\"$START\",\"endDate\":\"$START\",\"reason\":\"Smoke leave request\"}")
LV_ID=$(echo "$LV" | python3 -c 'import sys,json; print(json.load(sys.stdin)["id"])')
curl -sf -X POST "$API/leave/$LV_ID/review" -H "Authorization: Bearer $SUP" -H 'Content-Type: application/json' \
  -d '{"status":"approved"}' >/dev/null

echo "== workflow E =="
curl -sf -X POST "$API/incidents" -H "Authorization: Bearer $GUARD" -H 'Content-Type: application/json' \
  -d "{\"siteId\":\"$SITE\",\"category\":\"Smoke\",\"severity\":\"high\",\"description\":\"Smoke incident for validation\",\"isEmergency\":false}" >/dev/null

echo "== workflow F =="
curl -sf -X POST "$API/payroll/run" -H "Authorization: Bearer $ADMIN" -H 'Content-Type: application/json' -d '{}' >/dev/null
curl -sf "$API/clients/dashboard" -H "Authorization: Bearer $CLIENT" >/dev/null
curl -sf "$API/reports/kpis" -H "Authorization: Bearer $ADMIN" >/dev/null

echo "SMOKE_OK"
