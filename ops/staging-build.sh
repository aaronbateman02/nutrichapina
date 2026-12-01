#!/bin/bash
set -u
STAGE=/opt/nutrichapina-staging
NET=nutrichapina-staging-net
echo "=== build site image ==="
cd $STAGE
docker build -t nutrichapina-site:staging . 2>&1 | tail -3
echo "=== build api image ==="
cd $STAGE/api
docker build -t nutrichapina-api:staging . 2>&1 | tail -3
echo "=== migrate staging DB (new image, one-off) ==="
docker run --rm --network $NET --env-file $STAGE/api.env nutrichapina-api:staging node dist/migrate.js 2>&1 | tail -5
echo "=== verify 017 applied ==="
docker exec nutrichapina-postgres psql -U nutri -d nutrichapina -c "SELECT version FROM schema_migrations WHERE version LIKE '%017%';" 2>&1
