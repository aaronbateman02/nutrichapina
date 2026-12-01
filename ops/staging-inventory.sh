#!/bin/bash
# read-only staging inventory
for c in nutrichapina-api nutrichapina-staging; do
  echo "=== $c ==="
  docker inspect "$c" | python3 -c "
import json,sys
d = json.load(sys.stdin)[0]
print('image:', d['Config']['Image'])
print('networks:', list(d['NetworkSettings']['Networks'].keys()))
hc = d['HostConfig']
print('memory:', hc['Memory'], 'cpus:', hc['NanoCpus'])
print('restart:', hc['RestartPolicy'])
print('binds:', hc['Binds'])
print('ports:', hc['PortBindings'])
print('envfile:', hc.get('Env'))
"
done
echo "=== postgres roles/dbs ==="
docker exec nutrichapina-postgres psql -U nutri -d postgres -c '\l' 2>&1 | head -12 || \
docker exec nutrichapina-postgres psql -U nutrichapina -d postgres -c '\l' 2>&1 | head -12
echo "=== api_src ==="
ls /opt/nutrichapina-staging/api_src/apps 2>/dev/null
echo "=== site build test ==="
ls /opt/nutrichapina-staging/site/dashboard /opt/nutrichapina-staging/site/manage
