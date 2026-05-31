#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────────
# API Gateway — Test Script
# Runs a series of curl tests against the running gateway.
# Start the gateway first: npm run dev
# ─────────────────────────────────────────────────────────────────────────────

GATEWAY="http://localhost:3000"
PASS=0
FAIL=0

# ─── Helpers ──────────────────────────────────────────────────────────────────

green="\033[32m"
red="\033[31m"
yellow="\033[33m"
cyan="\033[36m"
bold="\033[1m"
reset="\033[0m"

assert() {
  local label="$1"
  local expected="$2"
  local actual="$3"

  if echo "$actual" | grep -q "$expected"; then
    echo -e "  ${green}✔${reset} $label"
    ((PASS++))
  else
    echo -e "  ${red}✘${reset} $label"
    echo -e "    ${yellow}Expected to find: ${expected}${reset}"
    echo -e "    ${yellow}Got:              ${actual:0:200}${reset}"
    ((FAIL++))
  fi
}

hr() { echo -e "${cyan}────────────────────────────────────────${reset}"; }

echo -e "\n${bold}${cyan} API Gateway Test Suite${reset}"
hr

# ─── 1. Health Check ──────────────────────────────────────────────────────────
echo -e "\n${bold}1. Health Check${reset}"
HEALTH=$(curl -s "$GATEWAY/health")
assert "Status is ok"       '"status":"ok"'     "$HEALTH"
assert "Has uptime field"   '"uptime"'          "$HEALTH"
assert "Has routes array"   '"routes"'          "$HEALTH"

# ─── 2. Get JWT Token ─────────────────────────────────────────────────────────
echo -e "\n${bold}2. Token Issuance${reset}"
TOKEN_RESP=$(curl -s -X POST "$GATEWAY/auth/token" \
  -H "Content-Type: application/json" \
  -d '{"username":"alice","role":"admin"}')
TOKEN=$(echo "$TOKEN_RESP" | grep -o '"token":"[^"]*"' | cut -d'"' -f4)

assert "Token response has token field" '"token"'   "$TOKEN_RESP"
assert "Token is non-empty"             '.'         "$TOKEN"

echo -e "  ${cyan}Token: ${TOKEN:0:40}...${reset}"

# ─── 3. Public Route — No Auth Required ───────────────────────────────────────
echo -e "\n${bold}3. Public Route (/api/products — no auth)${reset}"
PRODUCTS=$(curl -s "$GATEWAY/api/products")
assert "Products returns data"       '"data"'           "$PRODUCTS"
assert "Served by Products Service"  'Products Service' "$PRODUCTS"

# ─── 4. Protected Route — No Token → 401 ─────────────────────────────────────
echo -e "\n${bold}4. Protected Route without token → 401${reset}"
NO_AUTH=$(curl -s "$GATEWAY/api/users")
assert "Returns 401 error"   '"Unauthorized"'          "$NO_AUTH"
assert "Has helpful message" '"Missing Bearer token"'  "$NO_AUTH"

# ─── 5. Protected Route — Invalid Token → 401 ────────────────────────────────
echo -e "\n${bold}5. Protected Route with invalid token → 401${reset}"
BAD_TOKEN=$(curl -s "$GATEWAY/api/users" -H "Authorization: Bearer invalid.token.here")
assert "Returns Unauthorized"     '"Unauthorized"' "$BAD_TOKEN"

# ─── 6. Protected Route — Valid Token → 200 ──────────────────────────────────
echo -e "\n${bold}6. Protected Route with valid token → 200${reset}"
USERS=$(curl -s "$GATEWAY/api/users" -H "Authorization: Bearer $TOKEN")
assert "Users returns data"       '"data"'         "$USERS"
assert "Served by Users Service"  'Users Service'  "$USERS"
assert "Has X-User-ID header"     '"x-user-id"'    "$USERS"

# ─── 7. Protected Orders ─────────────────────────────────────────────────────
echo -e "\n${bold}7. Orders route (auth: true)${reset}"
ORDERS=$(curl -s "$GATEWAY/api/orders" -H "Authorization: Bearer $TOKEN")
assert "Orders returns data"      '"data"'         "$ORDERS"
assert "Served by Orders Service" 'Orders Service' "$ORDERS"

# ─── 8. Rate Limiting ─────────────────────────────────────────────────────────
echo -e "\n${bold}8. Rate Limiting (hammer /api/products with 5 rapid requests)${reset}"
echo -e "  ${yellow}Note: limit is 200/min so this won't trigger — just checks headers${reset}"
RATE_RESP=$(curl -si "$GATEWAY/api/products" | head -20)
assert "X-RateLimit-Limit header present"     'X-RateLimit-Limit'     "$RATE_RESP"
assert "X-RateLimit-Remaining header present" 'X-RateLimit-Remaining' "$RATE_RESP"
assert "X-RateLimit-Reset header present"     'X-RateLimit-Reset'     "$RATE_RESP"

# ─── 9. 404 for unknown routes ────────────────────────────────────────────────
echo -e "\n${bold}9. Unknown route → 404${reset}"
NOT_FOUND=$(curl -s "$GATEWAY/api/nonexistent")
assert "Returns 404 Not Found" '"Not Found"' "$NOT_FOUND"

# ─── 10. X-Request-ID header ─────────────────────────────────────────────────
echo -e "\n${bold}10. X-Request-ID tracing header${reset}"
REQ_HEADERS=$(curl -si "$GATEWAY/health" | head -20)
assert "X-Request-ID header in response" 'X-Request-ID' "$REQ_HEADERS"

# ─── Results ──────────────────────────────────────────────────────────────────
hr
echo -e "\n${bold}Results: ${green}${PASS} passed${reset} / ${red}${FAIL} failed${reset}\n"
if [ $FAIL -eq 0 ]; then
  echo -e "${green}${bold}  ✔ All tests passed!${reset}\n"
else
  echo -e "${red}${bold}  ✘ ${FAIL} test(s) failed.${reset}\n"
  exit 1
fi
