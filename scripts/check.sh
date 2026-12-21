#!/usr/bin/env bash
# Todo lo que corre CI, en local (PRD 12.2).
set -euo pipefail
cd "$(dirname "$0")/.."

instalar() { # npm ci si falta node_modules o cambió el lock
    if [ ! -d node_modules ] || [ package-lock.json -nt node_modules/.package-lock.json ]; then
        npm ci --no-audit --no-fund
    fi
}

echo "== lector"
(cd lector && instalar && node --test)

echo "== scripts"
node --test scripts/filtraciones.test.js

echo "== backend"
dotnet restore backend/Controlalo.slnx
dotnet build backend/Controlalo.slnx --no-restore
dotnet test backend/Controlalo.slnx --no-build --filter "Category!=Integration"

echo "== app"
(cd app && instalar && npx tsc --noEmit && npx eslint . --max-warnings 0 && npx jest --ci --passWithNoTests)

echo "== filtraciones"
scripts/verificar-filtraciones.sh

echo "check.sh: todo en verde"
