#!/usr/bin/env bash
# Verificación de filtraciones (PRD 10.6). Con CI=true solo se omite la lista privada.
set -euo pipefail
cd "$(dirname "$0")/.."

command -v gitleaks >/dev/null || { echo "ERROR: falta gitleaks." >&2; exit 1; }

echo "== gitleaks (historial)"
# Sin autor ni contenido de la línea: podrían mostrar datos de la lista privada.
gitleaks git --redact --verbose --no-banner --no-color --log-opts=--all . | sed -E '/^(Finding|Secret|Author|Email):/d'

echo "== build web"
[ -d app/node_modules ] || (cd app && npm ci --no-audit --no-fund)
rm -rf app/dist
(cd app && npx expo export -p web)

echo "== lista privada, Luhn y prefijos (archivos, historial y build web)"
node scripts/filtraciones.js
