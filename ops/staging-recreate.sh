#!/bin/bash
set -u
STAGE=/opt/nutrichapina-staging
NET=nutrichapina-staging-net
docker stop nutrichapina-api nutrichapina-staging
docker rm nutrichapina-api nutrichapina-staging
docker run -d --name nutrichapina-api --network $NET --restart unless-stopped \
  -p 127.0.0.1:8084:8080 -v nutrichapina-uploads:/srv/uploads \
  --env-file $STAGE/api.env nutrichapina-api:staging
docker run -d --name nutrichapina-staging --network $NET --restart unless-stopped \
  -p 127.0.0.1:8083:80 nutrichapina-site:staging
sleep 8
docker ps --format '{{.Names}} {{.Image}} {{.Status}}' | grep nutrichapina
echo "=== direct smoke ==="
curl -s -o /dev/null -w "site-local:%{http_code}\n" http://127.0.0.1:8083/
curl -s -o /dev/null -w "api-local:%{http_code}\n" http://127.0.0.1:8084/api/v1/me
