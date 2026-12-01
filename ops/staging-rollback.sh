#!/bin/bash
# M6.5 staging rollback to the :prev images tagged by staging-build.sh.
# Staging only. Never touches prod or postgres.
# Usage: bash staging-rollback.sh
set -euo pipefail
STAGE=/opt/nutrichapina-staging
NET=nutrichapina-staging-net
for spec in "nutrichapina-api nutrichapina-api:prev 127.0.0.1:8084:8080 512m 0.5" "nutrichapina-staging nutrichapina-site:prev 127.0.0.1:8083:80 256m 0.5"; do
  set -- $spec
  if ! docker image inspect "$2" >/dev/null 2>&1; then
    echo "rollback image $2 missing - cannot roll back $1"; exit 1
  fi
done
docker stop nutrichapina-api nutrichapina-staging || true
docker rm nutrichapina-api nutrichapina-staging || true
docker run -d --name nutrichapina-api --network "$NET" --restart unless-stopped \
  --memory=512m --cpus=0.5 -p 127.0.0.1:8084:8080 \
  -v nutrichapina-uploads:/srv/uploads --env-file "$STAGE/api.env" nutrichapina-api:prev
docker run -d --name nutrichapina-staging --network "$NET" --restart unless-stopped \
  --memory=256m --cpus=0.5 -p 127.0.0.1:8083:80 nutrichapina-site:prev
sleep 8
docker ps --format '{{.Names}} {{.Status}}' | grep nutrichapina || true
echo "ROLLBACK DONE - verify with staging-verify.sh"
