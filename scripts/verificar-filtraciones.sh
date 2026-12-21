#!/usr/bin/env bash
# Verificación de filtraciones (PRD 10.6). Con CI=true solo se omite la lista privada.
set -euo pipefail
cd "$(dirname "$0")/.."

command -v gitleaks >/dev/null || { echo "ERROR: falta gitleaks." >&2; exit 1; }

echo "== gitleaks (historial)"
# Solo pasan campos seguros: archivo, huella, autor y contenido podrían mostrar datos privados.
gitleaks git --redact --verbose --no-banner --no-color --log-opts=--all . 2>&1 |
    sed -nE '/^(RuleID: +[A-Za-z0-9_-]+|Line: +[0-9]+|Commit: +[0-9a-f]+)$/p; /^[0-9:]+[AP]M (INF|WRN) ([0-9]+ commits scanned\.|no leaks found|leaks found: [0-9]+)$/p' ||
    { echo "ERROR: gitleaks encontró secretos o no pudo terminar." >&2; exit 1; }

echo "== build web"
[ -d app/node_modules ] || (cd app && npm ci --no-audit --no-fund)
rm -rf app/dist
(cd app && npx expo export -p web >/dev/null) # lista rutas por nombre de archivo

echo "== lista privada, Luhn y prefijos (archivos, historial y build web)"
node scripts/filtraciones.js
