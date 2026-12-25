# Conectar Claude a Controlalo (servidor MCP)

Con esto Claude puede responder preguntas como "¿cuánto me queda este mes?" o "¿en qué gasté más que en febrero?". Solo lee: no puede crear, cambiar ni borrar nada (PRD 9.5).

Lo que Claude consulta se envía a Anthropic. Las respuestas nunca incluyen tarjetas, IDs de Gmail, notas ni configuración.

## Antes de empezar

1. Genera la clave de análisis: 32 bytes aleatorios o más, distinta de la de ingesta. En Git Bash o Linux:

   ```sh
   openssl rand -base64 32
   ```

2. Guárdala en la Function App como el ajuste `MCP_KEY`. Sin ese ajuste, el servidor MCP responde 401 a todo.
3. La dirección del servidor es `https://<tu-function-app>.azurewebsites.net/api/mcp` (transporte Streamable HTTP).

La clave viaja **solo** en la cabecera `Authorization: Bearer <clave>`. No la pongas en la URL ni la guardes en el repo.

## Claude web y Desktop

El conector se guarda en tu cuenta: al agregarlo en la web también aparece en Claude Desktop.

1. En [claude.ai](https://claude.ai), abre la configuración de conectores y elige agregar un conector personalizado.
2. Nombre: `Controlalo`. URL: la del paso 3 de arriba.
3. En la autenticación por cabecera, según lo que muestre tu pantalla:
   - Si el método de inicio de sesión es **Clave de API** (Claude lo detecta solo), pega solo la clave y en **Enviar como** elige `Authorization: Bearer`. No agregues encabezados adicionales. Así se probó el 2026-12-24 en una cuenta Pro.
   - Si aparece **Send as**, elige `Authorization: Bearer` y pega solo la clave.
   - Si aparece **Request headers**, agrega la cabecera `Authorization` con el valor `Bearer <clave>` (con la palabra `Bearer` y el espacio).
4. Guarda y, en una conversación, activa el conector. Prueba con "¿cuánto me queda por gastar este mes?".

Los nombres de los menús cambian con el tiempo, y la autenticación por cabecera puede no estar disponible en todas las cuentas: consulta la [guía de conectores de Claude](https://claude.com/docs/connectors/custom/remote-mcp).

## Claude Code

Con la clave en la variable de entorno `MCP_KEY`:

```sh
claude mcp add --transport http controlalo https://<tu-function-app>.azurewebsites.net/api/mcp \
  --header "Authorization: Bearer $MCP_KEY"
```

Claude Code guarda la cabecera en su configuración local. No uses `--scope project`: escribiría la clave en `.mcp.json`, dentro del repo.

## Herramientas

| Herramienta | Parámetros | Devuelve |
|---|---|---|
| `resumen_mes` | `mes` | Presupuesto, gastado, restante, porcentaje, promedio diario y proyección |
| `gasto_por_categoria` | `mes` | Total y porcentaje por categoría |
| `comparar_meses` | `mesA`, `mesB` | Diferencia (B − A) total y por categoría |
| `top_comercios` | `mes`, o `desde` y `hasta`; `limite` (máx. 20) | Comercios con más gasto |
| `buscar_movimientos` | `texto`, `desde`, `hasta`, `categoria`, `limite` (máx. 50) | Fecha, comercio, monto, moneda, categoría y tipo |
| `gastos_recurrentes` | `meses` (2 a 12) | Comercios con gasto en cada uno de los últimos meses completos y su monto mensual típico |

Los meses van como `AAAA-MM` y las fechas como `AAAA-MM-DD`, en hora de Panamá. Ningún rango pasa de 12 meses.

## Límites y problemas

- **401:** falta la cabecera, la clave no coincide o `MCP_KEY` no está configurada.
- **429:** más de 60 peticiones en un minuto. Espera un minuto.
- **La primera respuesta tarda:** la base estaba en pausa. Conectar y listar las herramientas no la despierta; ejecutar una sí.

## Cambiar la clave

Genera otra, actualiza `MCP_KEY` en la Function App, y quita y vuelve a agregar el conector en Claude (en Claude Code, `claude mcp remove controlalo` y de nuevo `claude mcp add`).

## Probar en local

Con la API local en marcha (`func start`, con `MCP_KEY` en `local.settings.json`):

```sh
npx -y @modelcontextprotocol/inspector@2.20.0 --cli http://localhost:7071/api/mcp --transport http \
  --header "Authorization: Bearer $MCP_KEY" --method tools/list
```
