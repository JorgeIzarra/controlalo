# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Estado actual

La v1 está completa (T1–T11) y desplegada en Azure. La especificación es `docs/PRD.md`, y las decisiones están en `docs/decisiones.md` y el estado en `docs/pendientes.md`. Estos tres archivos son **privados**: existen solo en la copia local (git los ignora, con respaldo en `~/.controlalo/docs/`), así que nunca los agregues al repo. Si faltan, pídeselos al usuario. Ante cualquier duda, el PRD manda; cítalo (p. ej. "9.6", "RF-14") en el chat y en los comentarios del código, pero no en los README públicos. La documentación pública es `README.md`, `docs/instalacion.md`, `docs/mcp.md` y los README de cada carpeta.

La interfaz, los nombres del dominio (`Movimientos`, `Reglas`, `PorRevisar`...) y los textos para el usuario están en español. Mantén ese idioma.

## Qué es

App personal de control de gastos. Pregunta central: **¿cuánto me queda por gastar este mes?**

```
Gmail ──(Apps Script, cada 5 min)──► API (Azure Functions, C#) ──► búfer Table Storage ──► Azure SQL
                                         ▲
             App Android + web (un solo código Expo) ─┤
             Claude (conector MCP, solo lectura) ─► servidor MCP
```

Estructura (PRD 9.2):

- `lector/`: Google Apps Script en JS. `lector-bac.js` (parser puro `leerAvisoBac(texto)` → campos o `null`), `envio.js` (lotes, marca y reintento), `principal.js` (disparador, `importarDesde`, `instalar`, `capturarEjemplo`). Pruebas con `node:test`; ejemplos en `lector/fixtures/bac/` (Apéndice A del PRD).
- `backend/src/Controlalo.Core/`: normalización, clasificación y cálculos del inicio. **Sin dependencias de EF ni de Azure.** Todos los cálculos viven aquí; la app solo los muestra. La API y el MCP lo reutilizan.
- `backend/src/Controlalo.Api/`: Azure Functions .NET 10 aislado (Flex Consumption), EF Core con migraciones, autenticación.
- `backend/src/Controlalo.Mcp/`: protocolo MCP, límite por minuto y contratos. Las herramientas de solo lectura viven en `Controlalo.Api/Mcp/` y se sirven en `/api/mcp`, dentro de la misma Function App (opción C, D-17). Guía de conexión: `docs/mcp.md`.
- `backend/tests/Controlalo.Tests/`: xUnit; las de integración llevan `Category=Integration`.
- `app/`: Expo + TypeScript, Expo Router, React Native Paper 5, TanStack Query.
- `infra/main.bicep`: todos los recursos de Azure.
- `scripts/check.sh`, `scripts/verificar-filtraciones.sh`, `.githooks/pre-push`.

## Comandos

En Git Bash (Windows) o Ubuntu, desde la raíz. Hacen falta .NET SDK 10, Node 22 y gitleaks.

- Todo lo que corre CI localmente: `scripts/check.sh` (instala lo que falte con `npm ci` / `dotnet restore`). Es el criterio de terminado de cualquier tarea.
- Activar los hooks (`pre-push` y `commit-msg`): `git config core.hooksPath .githooks`
- Lector: `cd lector && node --test` (una sola prueba: `node --test --test-name-pattern "<nombre>"`)
- Backend: `dotnet build backend/Controlalo.slnx`; pruebas unitarias `dotnet test backend/Controlalo.slnx --filter "Category!=Integration"`; una sola: `dotnet test backend/Controlalo.slnx --filter "FullyQualifiedName~<Nombre>"`. Las de integración (`Category=Integration`) necesitan SQL Server en Docker.
- App (dentro de `app/`): `npx tsc --noEmit`, `npx eslint .`, `npx jest`, `npx expo start`; build web `npx expo export -p web`.
- Filtraciones: `scripts/verificar-filtraciones.sh`; falsas alarmas revisadas en `scripts/filtraciones-permitidas.txt`. Pruebas del verificador: `node --test scripts/filtraciones.test.js`.
- API local: `func start` dentro de `backend/src/Controlalo.Api`, con `local.settings.json` copiado de `local.settings.example.json`. Infra: `az bicep build --file infra/main.bicep`; los despliegues los hace el usuario (`docs/instalacion.md`).

## Reglas que exigen leer varias partes del PRD

- **Cuota de SQL (9.6):** la base gratuita se agota si algo la despierta a menudo. Por eso `POST /ingest/*` escribe **solo en Table Storage** y nunca abre conexión a SQL (hay una prueba para eso). El búfer pasa a SQL al inicio de cualquier petición que ya use la base (app, web, MCP) y en un temporizador diario. Nada consulta la base de forma periódica: TanStack Query sin `refetchOnWindowFocus` ni intervalos. El lector no llama a la API si no hay IDs nuevos.
- **Duplicados (8.1):** clave única `(Fuente, IdExterno)`; para el BAC es el ID del **mensaje** de Gmail, no del hilo. Un reenvío no es error: el traslado a SQL lo descarta.
- **Clasificación (8.2):** `ClasificacionManual` gana siempre. Si no: estado ≠ `Aprobada` → Excluido; regla de exclusión; regla de categoría; "Sin categoría". Se compara el comercio normalizado (mayúsculas, sin acentos, espacios simples, entidades HTML decodificadas). `Exacto` gana a `Contiene`; entre `Contiene`, el patrón más largo. En `UBER *` el `*` es literal, no comodín. `PENDING` → gasto "por revisar". Moneda ≠ USD → Excluido "Moneda no soportada" + por revisar.
- **Fechas:** la fecha oficial es `internalDate` de Gmail (recepción); la hora del cuerpo del correo es solo texto de referencia. Los meses se calculan en `America/Panama` (UTC−5). Montos `decimal(12,2)`; se aceptan montos sin decimales.
- **Nada se pierde en silencio (RF-03):** aviso ilegible o elemento rechazado al validar → `AvisosNoLeidos` (solo ID, fecha y asunto; nunca el cuerpo).
- **Movimientos automáticos** no se borran (solo recategorizar, excluir o anotar); `DELETE` solo para manuales.

## Seguridad y privacidad (PRD 10)

- Tres credenciales, cada una solo para lo suyo: ID token de Google (usuarios, se valida `sub` contra `ALLOWED_GOOGLE_SUBS`, `aud` contra `GOOGLE_CLIENT_IDS`, que admite varios IDs por Android), `X-Ingest-Key` (solo crear, comparación de tiempo constante) y `Authorization: Bearer <MCP_KEY>` (solo lectura). Las pruebas de 10.4 son obligatorias.
- Las respuestas MCP nunca incluyen últimos 4 dígitos, IDs de Gmail, notas ni configuración.
- Los logs registran solo ruta, código y duración; los errores son `problem+json` sin trazas.
- Web: sesión en memoria o `sessionStorage`, nunca `localStorage`. App: `expo-secure-store`. Ningún secreto en el build.
- **Datos reales:** nunca copies al repo correos, montos, comercios, tarjetas ni capturas reales; inventa los ejemplos. No leas ni edites la lista privada (`$CONTROLALO_PATRONES`, por defecto `~/.controlalo/patrones.txt`); solo ejecuta la verificación que la usa.

## Flujo de trabajo (PRD 13, ejecución con Orca)

Skills del proyecto (`.claude/skills/`): `orquestar-controlalo` (líder), `entregar-tarea-controlalo` (programadores) y `revisar-pr-controlalo` (revisor). Las decisiones se registran en `docs/decisiones.md`.

- Cada tarea (T1–T11) edita **solo** sus rutas asignadas; cualquier otro cambio se pide al coordinador.
- Los workers solo hacen commits en su rama. El `push`, los PR y el merge (local, `--ff-only`) los hace el coordinador, y solo tras la aprobación del revisor y con `check.sh` en verde. Nadie despliega en Azure ni crea recursos en la nube.
- Commits con la identidad `noreply` de GitHub del usuario. Desde 2026-12-25 el usuario quiere dar crédito a Claude: cada commit lleva el pie `Co-Authored-By: Claude <noreply@anthropic.com>` (lo pone `.claude/settings.json`; a mano si el commit se hace por Bash). Nada de "Generated with" (el hook `commit-msg` lo rechaza). Los créditos del proyecto están en el README.
- Puerta de diseño: antes de programar pantallas, entregar maquetas de Inicio y Movimientos (móvil y web) y esperar la aprobación.
- Al terminar: reportar qué se entregó, la salida de `scripts/check.sh` y las dudas abiertas.
