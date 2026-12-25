# Controlalo

**¿Cuánto me queda por gastar este mes?** Controlalo responde esa pregunta sin que tengas que anotar nada.

Lee los avisos de compra que el banco envía a tu Gmail, los clasifica solo y te muestra cuánto te queda del presupuesto, en el teléfono y en la web. También puedes preguntarle a Claude por tus gastos.

<p align="center">
  <img src="docs/capturas/movil-inicio.png" width="250" alt="Inicio en el teléfono: cuánto queda del presupuesto, avisos y gasto por categoría">
  &nbsp;
  <img src="docs/capturas/movil-movimientos.png" width="250" alt="Movimientos en el teléfono, agrupados por día">
  &nbsp;
  <img src="docs/capturas/movil-presupuestos.png" width="250" alt="Presupuesto del mes y límites por categoría">
</p>

<p align="center"><img src="docs/capturas/web-inicio.png" width="820" alt="Inicio en la web, con la comparación de los últimos seis meses"></p>

> Las capturas usan el modo simulado: todos los comercios y montos son inventados.

## Qué hace

- **Captura automática.** Un Apps Script revisa Gmail cada 5 minutos y envía los avisos nuevos del banco. Una compra aparece en la app en unos minutos.
- **Te queda / promedio / proyección.** El inicio dice cuánto queda del presupuesto, cuánto gastas por día y cómo terminarías el mes a ese ritmo.
- **Clasificación por reglas.** "Si el comercio contiene UBER, es Transporte". Puedes corregir un movimiento a mano y tu corrección siempre gana. Las recargas de saldo, los canjes y las monedas extranjeras quedan fuera del gasto.
- **Límites por categoría** con alertas al 80% y al 100%.
- **Nada se pierde en silencio.** Si un aviso no se puede leer, la app te lo dice. Los pendientes del banco quedan "por revisar".
- **Gastos manuales**, búsqueda, filtros, edición por lotes y exportación a CSV o JSON (en la web).
- **Pregúntale a Claude.** Un conector MCP de solo lectura: "¿en qué gasté más este mes?".

<p align="center"><img src="docs/capturas/web-movimientos.png" width="820" alt="Tabla de movimientos en la web con filtros y estados"></p>

## Cómo funciona

```
Gmail ──(Apps Script, cada 5 min)──► API (Azure Functions, C#) ──► búfer Table Storage ──► Azure SQL
                                         ▲
             App Android + web (un solo código Expo) ─┤
             Claude (conector MCP, solo lectura) ─► servidor MCP
```

- La ingesta escribe solo en Table Storage. Así la base de datos no despierta cada 5 minutos. El búfer pasa a SQL cuando abres la app o una vez al día.
- Un mismo aviso nunca entra dos veces: la clave es el ID del mensaje de Gmail.
- Los meses se calculan en hora de Panamá. Todos los cálculos viven en `Controlalo.Core`; la app, la web y el MCP solo los muestran.

| Parte | Tecnología | Carpeta |
|---|---|---|
| Lector de Gmail | Google Apps Script (JS), pruebas con `node:test` | [`lector/`](lector/) |
| API y MCP | Azure Functions .NET 10 aislado (Flex Consumption), EF Core | [`backend/`](backend/) |
| App y web | Expo + TypeScript, Expo Router, React Native Paper, TanStack Query | [`app/`](app/) |
| Infraestructura | Bicep | [`infra/`](infra/) |

## Pruébalo en 2 minutos (sin Azure ni Google)

Necesitas Node 22.

```bash
cd app
npm ci
EXPO_PUBLIC_MODO_SIMULADO=1 npx expo start --web
```

Se abre con datos de ejemplo y sin iniciar sesión. Es lo que muestran las capturas.

## Instálalo para ti

Cada instalación es independiente: tu Gmail, tu Azure y tu cuenta de Google. La guía paso a paso está en **[docs/instalacion.md](docs/instalacion.md)**. Cubre Google Cloud, Azure, el lector, la web, el APK de Android y el conector de Claude.

Hoy el lector entiende los avisos del **BAC Credomatic (Panamá)**. La guía explica cómo agregar otro banco.

**Costo:** en Azure for Students sale en unos **USD 5 al mes**, por la base SQL Basic. La Function y el Storage quedan en el nivel gratuito. Si tu región acepta la base SQL gratuita, baja casi a cero.

## Privacidad y seguridad

- Tres credenciales, cada una solo para lo suyo:
  - **Inicio de sesión con Google:** solo las cuentas que tú autorizas.
  - **Clave de ingesta:** solo puede crear movimientos.
  - **Clave del MCP:** solo puede leer.
- La app no pide acceso a tu Gmail: el lector corre en tu propia cuenta de Google.
- El lector nunca envía ni guarda el cuerpo de los correos.
- Las respuestas a Claude no incluyen tarjetas, IDs de Gmail ni notas.
- Ningún secreto va en el código ni en el build.
- Cada push pasa una verificación de filtraciones (gitleaks y una lista privada de patrones) sobre todo el historial.

## Desarrollo

Requisitos: .NET SDK 10, Node 22 y gitleaks. En Git Bash o Linux, desde la raíz:

```bash
git config core.hooksPath .githooks   # activa los hooks de pre-push y de mensaje de commit
scripts/check.sh                      # todo lo que corre CI: pruebas, lint, build y filtraciones
```

| Qué | Comando |
|---|---|
| Lector | `cd lector && node --test` |
| Backend | `dotnet test backend/Controlalo.slnx --filter "Category!=Integration"` |
| App | `cd app && npx tsc --noEmit && npx eslint . && npx jest` |
| Infra | `az bicep build --file infra/main.bicep` |

Las pruebas de integración (`Category=Integration`) necesitan SQL Server 2022 y Azurite en Docker.

La verificación de filtraciones busca además en una lista privada de patrones (`~/.controlalo/patrones.txt`), como las terminaciones de tus tarjetas. Créala a partir de [`docs/patrones.example.txt`](docs/patrones.example.txt).
