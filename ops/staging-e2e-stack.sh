#!/bin/bash
# Isolated e2e stack on the staging host (Finding 4).
# Dedicated test app + dedicated test database (nutrichapina_test).
# Staging + production are never touched. Fails closed on any error.
# Usage: bash staging-e2e-stack.sh [up|down]
# After `up`, run: bash staging-e2e-run.sh
set -euo pipefail
NET=nutrichapina-staging-net
EDIR=/opt/nutrichapina-e2e
STAGE=/opt/nutrichapina-staging
SITE_PORT=8093
API_PORT=8094

up() {
  mkdir -p "$EDIR"
  PASS=$(cat $STAGE/dbpass.txt)
  JWT="e2e-$(head -c 16 /dev/urandom | od -An -tx1 | tr -d ' \n')"
  cat > "$EDIR/api.env" <<EOF
PORT=8080
NODE_ENV=test
COOKIE_SECURE=false
ALLOW_DEBUG_OUTBOX=true
DATABASE_URL=postgres://nutri:${PASS}@nutrichapina-postgres:5432/nutrichapina_test
JWT_SECRET=${JWT}
# TEST-ONLY: a full 3-project browser run outlasts the 15-minute production
# access-token lifetime, and fixture storage states are captured once at
# setup. This extends lifetime in the isolated test stack only; prod and
# staging keep the 15-minute default (auth checks unchanged).
ACCESS_TOKEN_TTL=300m
UPLOAD_DIR=/tmp/e2e-uploads
AI_PROVIDER=none
AI_MODEL=none
AI_API_KEY=none
ALLOW_MOCK_BILLING=true
AUTH_REGISTER_RATE_MAX=1000
AUTH_LOGIN_RATE_MAX=1000
EOF
  chmod 600 "$EDIR/api.env"
  cat > "$EDIR/nginx.conf" <<'EOF'
server {
  listen 80;
  location /api/ {
    proxy_pass http://nutrichapina-api-e2e:8080;
    proxy_http_version 1.1;
    # Preserve the original host INCLUDING port: the API's same-origin
    # CSRF check compares Origin.host to this header ($host drops the port).
    proxy_set_header Host $http_host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
  }
  location / {
    root /usr/share/nginx/html;
    index index.html;
    try_files $uri $uri/ /index.html;
  }
}
EOF
  echo "=== migrate test db (new image, one-off) ==="
  docker run --rm --network "$NET" --env-file "$EDIR/api.env" \
    nutrichapina-api:staging node dist/migrate.js
  for c in nutrichapina-api-e2e nutrichapina-site-e2e; do
    docker stop "$c" 2>/dev/null || true
    docker rm "$c" 2>/dev/null || true
  done
  echo "=== start isolated e2e app (test db only) ==="
  docker run -d --name nutrichapina-api-e2e --network "$NET" --restart no \
    --memory=512m --cpus=0.5 -p 127.0.0.1:${API_PORT}:8080 \
    -v nutrichapina-uploads-e2e:/tmp/e2e-uploads \
    --env-file "$EDIR/api.env" nutrichapina-api:staging
  docker run -d --name nutrichapina-site-e2e --network "$NET" --restart no \
    --memory=256m --cpus=0.5 -p 127.0.0.1:${SITE_PORT}:80 \
    -v "$EDIR/nginx.conf:/etc/nginx/conf.d/default.conf:ro" \
    nutrichapina-site:staging
  sleep 8
  echo "=== health gates (loopback only) ==="
  code=$(curl -s -o /dev/null -w "%{http_code}" http://127.0.0.1:${API_PORT}/api/v1/me || true)
  [ "$code" = "401" ] || { echo "api-e2e unhealthy: $code"; down; exit 1; }
  code=$(curl -s -o /dev/null -w "%{http_code}" http://127.0.0.1:${SITE_PORT}/ || true)
  [ "$code" = "200" ] || { echo "site-e2e unhealthy: $code"; down; exit 1; }
  echo "E2E STACK UP: base=http://127.0.0.1:${SITE_PORT}"
}

down() {
  docker stop nutrichapina-api-e2e nutrichapina-site-e2e 2>/dev/null || true
  docker rm nutrichapina-api-e2e nutrichapina-site-e2e 2>/dev/null || true
  rm -f "$EDIR/api.env"
  echo "E2E STACK DOWN"
}

case "${1:-up}" in
  up) up ;;
  down) down ;;
  *) echo "usage: $0 [up|down]"; exit 1 ;;
esac
