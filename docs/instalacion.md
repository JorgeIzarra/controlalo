# Guía de instalación

Esta guía instala tu propia copia de Controlalo, con tu Gmail, tu Azure y tu cuenta de Google. Nada se comparte con otras instalaciones. Sigue los pasos en orden: cada uno usa algo del anterior.

Los detalles de cada parte están en su README: [`infra/`](../infra/README.md), [`lector/`](../lector/README.md) y [`app/`](../app/README.md). Esta guía dice qué hacer y cuándo.

**Tiempo:** unas 2 horas la primera vez. **Costo:** unos USD 5 al mes en Azure for Students (ver el paso 3).

## 0. Requisitos

- Una cuenta de Gmail que reciba los avisos de compra del banco. Hoy el lector entiende los del BAC Credomatic Panamá; para otro banco, mira el [final de esta guía](#agregar-otro-banco).
- Una suscripción de Azure. Esta guía se probó con Azure for Students.
- Un proyecto en Google Cloud (gratis).
- En tu computadora:
  - [Azure CLI](https://learn.microsoft.com/cli/azure/install-azure-cli) con Bicep (`az bicep install`).
  - [Azure Functions Core Tools](https://learn.microsoft.com/azure/azure-functions/functions-run-local) v4.
  - .NET SDK 10, Node 22 y Git (en Windows, con Git Bash).
  - Para el APK: Android Studio (SDK y JDK 17).

Clona el repo y entra a su carpeta. Los comandos de esta guía se corren desde la raíz, salvo que se indique otra cosa.

## 1. Genera las claves

Necesitas dos claves aleatorias, distintas entre sí:

- **Clave de ingesta.** El lector la usa para enviar avisos y solo sirve para crear movimientos.
- **Clave del MCP.** Claude la usa para leer.

Guárdalas fuera del repo, por ejemplo en `~/.controlalo/`:

```bash
mkdir -p ~/.controlalo
openssl rand -hex 32 | tr -d '\n' > ~/.controlalo/ingest.key
openssl rand -hex 32 | tr -d '\n' > ~/.controlalo/mcp.key
```

Haz un respaldo cifrado de esa carpeta (por ejemplo un `.7z` con contraseña en tu nube). Si las pierdes, puedes generar otras, pero tendrás que actualizarlas en Azure, en el lector y en Claude.

## 2. Google Cloud: el inicio de sesión

La app y la web inician sesión con Google. La API solo deja entrar a las cuentas que tú autorices.

1. En [console.cloud.google.com](https://console.cloud.google.com) crea un proyecto (por ejemplo `Controlalo`) y **selecciónalo** en la barra superior.
2. Ve a **Google Auth Platform** (o "APIs y servicios" → "Pantalla de consentimiento de OAuth") y pulsa **Comenzar**. Si no aparece, revisa que el proyecto correcto esté seleccionado.
3. Llena el nombre de la app y tu correo. En **Público** elige **Externo**, y agrega tu cuenta como **usuario de prueba**. La app no pide permisos sensibles, así que no hace falta publicarla. Si un día la publicas, Google te pedirá la URL de una política de privacidad: usa `https://<tu-web>/privacidad` (ver [privacidad.md](privacidad.md)).
4. En **Clientes**, crea un cliente de tipo **Aplicación web**. En **Orígenes de JavaScript autorizados** agrega `http://localhost:8081` por ahora; la URL de la web la agregas en el paso 7.
5. Copia el **ID de cliente**: termina en `.apps.googleusercontent.com`. Es público y va en el build.

El cliente de Android se crea más adelante, en el paso 9, porque necesita la huella de la clave que firma el APK.

## 3. Azure: elige región y prepara la suscripción

```bash
az login
```

- **Registra los proveedores** una vez (es gratis). Están en [infra/README.md → Elegir región](../infra/README.md#elegir-región-azure-for-students).
- **Elige la región.** Azure for Students solo permite algunas. Busca una con Flex Consumption, que es el plan de la Function, y revisa si acepta la base SQL **gratuita**.
  - Si la acepta, usa `sqlGratis=true` y todo queda prácticamente gratis.
  - Si no, usa SQL Basic (`sqlGratis=false`, unos USD 5 al mes). Puede ir en otra región con `sqlLocation`.
  - Esta instalación usa la Function en `germanywestcentral` y SQL Basic en `spaincentral`.
- **Busca el ID de tu cuenta de Entra.** Será el administrador de SQL: `az ad signed-in-user show --query id -o tsv`.

## 4. Parámetros del despliegue

```bash
cp infra/main.parameters.example.json infra/main.parameters.json   # git lo ignora
```

Cambia **todos** los valores del archivo:

- **Nombres de los recursos.** Deben ser únicos en Azure. Las cuentas de Storage solo admiten minúsculas y números.
- **Administrador de SQL:** `sqlAdminObjectId` y `sqlAdminLogin` (tu correo de Entra).
- **`googleClientIds`:** el ID del cliente web del paso 2.
- **`allowedGoogleSubs`:** déjalo con cualquier valor por ahora. El paso 8 te da el número real.
- **`allowedOrigins`:** la URL de la web, que todavía no conoces. Pon `http://localhost:8081` y la corriges en el paso 7.

Las claves del paso 1 no van en el archivo: `az` las pide al desplegar.

## 5. Despliega la infraestructura

```bash
az group create --name rg-controlalo --location <tu-region>
az deployment group create --resource-group rg-controlalo \
  --template-file infra/main.bicep --parameters infra/main.parameters.json
```

Cuando pida `ingestKey` y `mcpKey`, pega las claves del paso 1. Esto crea:

- la Function App (API y MCP);
- dos cuentas de Storage: una para la Function y otra para la web;
- el servidor y la base SQL.

Si alguna vez borras el grupo y lo vuelves a crear con los mismos nombres, revisa los roles de Storage antes de seguir. Está en [infra/README.md → Comprobar los roles de Storage](../infra/README.md#comprobar-los-roles-de-storage).

## 6. Base de datos y API

1. **Da acceso a la Function en SQL.**
   - En el portal de Azure, abre la base, entra al **Editor de consultas** con tu cuenta de Entra y ejecuta los cuatro comandos de [infra/README.md → Roles SQL](../infra/README.md#roles-sql-de-la-identidad-de-la-function).
   - El editor te ofrece crear una regla de firewall para tu IP: acéptala. Cuando termines, puedes borrarla desde **Redes** del servidor SQL; la API no la necesita.
2. **Publica la API:**

   ```bash
   cd backend/src/Controlalo.Api
   func azure functionapp publish <nombre-de-la-function> --dotnet-isolated
   ```

3. **Compruébalo:**
   - `https://<nombre-de-la-function>.azurewebsites.net/api/health` debe responder 200.
   - Cualquier otra ruta sin sesión responde 401. Eso es lo esperado.

La API crea las tablas sola (migración de EF Core) la primera vez que alguien la usa.

## 7. Publica la web

1. Activa el sitio estático y sube el build, como dice [infra/README.md → Publicar la web](../infra/README.md#publicar-la-web).
   - `EXPO_PUBLIC_API_URL` va **sin** `/api` al final: la app lo agrega.
2. La URL de la web es la salida `webEndpoint` del despliegue. Tiene este formato: `https://<cuenta-web>.z<n>.web.core.windows.net`.
3. Agrégala, **sin barra al final**, en dos lugares:
   - en `allowedOrigins` de `infra/main.parameters.json` (separada por comas de `http://localhost:8081`);
   - en los **orígenes de JavaScript autorizados** del cliente web de Google.
4. Vuelve a desplegar, con el comando del paso 5.

## 8. Primer inicio de sesión: autoriza tu cuenta

1. Abre la web e inicia sesión con Google.
2. La primera vez verás un **403** con un número largo: es el `sub`, el identificador de tu cuenta de Google.
3. Pon ese número en `allowedGoogleSubs`. Si hay varias personas, sepáralos con comas.
4. Vuelve a desplegar, con el comando del paso 5.
5. Recarga la web. Ahora entras al inicio, en cero.

## 9. App Android (APK)

1. **Crea la clave de firma del APK.** Créala una vez, guárdala fuera del repo y respáldala: si la pierdes, no podrás actualizar la app instalada.

   ```bash
   keytool -genkeypair -v -keystore ~/.controlalo/controlalo-release.keystore -alias controlalo \
     -keyalg RSA -keysize 2048 -validity 10000
   keytool -list -v -keystore ~/.controlalo/controlalo-release.keystore -alias controlalo   # muestra la SHA-1
   ```

2. **Registra la huella en Google Cloud.** Crea un cliente OAuth de tipo **Android**, en el mismo proyecto que el web, con:
   - el paquete `com.controlalo.app`;
   - la SHA-1 del paso anterior.

   El ID de este cliente no se usa en ningún lado; basta con que exista.
3. **Compila, firma e instala.** Sigue [app/README.md → APK de publicación](../app/README.md#apk-de-publicación-actualizar-la-app-en-el-teléfono). En Windows hacen falta rutas largas y un worktree con ruta corta; el README lo explica.

La app en el teléfono usa el mismo ID de cliente **web** del paso 2, no el de Android.

## 10. Lector de Gmail (Apps Script)

1. Sigue [lector/README.md](../lector/README.md#instalación). Resumen:
   - crea el proyecto en script.google.com, con la cuenta que recibe los avisos;
   - copia los archivos;
   - activa el servicio avanzado de Gmail;
   - define `CONTROLALO_API_BASE_URL`, que aquí **sí** termina en `/api`;
   - define `CONTROLALO_INGEST_KEY`;
   - ejecuta `instalar`.
2. **Importa el historial.** En las propiedades del script, pon `CONTROLALO_IMPORTAR_DESDE` con una fecha `AAAA-MM-DD` y ejecuta `importarDesdeFecha`. Repetirlo no duplica nada.
3. **Si nada aparece:**
   - ejecuta `capturarUltimoEjemplo` para ver en el registro el formato real del aviso (con tu nombre y tu tarjeta anonimizados);
   - revisa en la app el aviso "no se pudo leer".

Abre la app: tus compras aparecen. Crea categorías y reglas desde **Movimientos**, y pon tu presupuesto en **Presupuestos**.

## 11. Conecta Claude (opcional)

Sigue [docs/mcp.md](mcp.md). La dirección es `https://<nombre-de-la-function>.azurewebsites.net/api/mcp` y la clave es la del MCP del paso 1.

## 12. Dominio propio (opcional)

La web funciona en la URL de Storage. Para usar tu dominio, configura un dominio personalizado en la cuenta de Storage web. Para HTTPS con dominio propio necesitas Azure Front Door o un CDN, que pueden tener costo. Si cambias de URL, repite el paso 7.3.

## Mantenimiento

- **Actualizar la API:** repite el paso 6.2.
- **Actualizar la web:** repite el paso 7.1.
- **Actualizar el APK:** repite el paso 9.3.
- **Revisa el crédito de Azure una vez al mes.** Azure for Students no admite alertas de presupuesto.
- **Cambiar una clave:** actualízala en la Function App, en el lector o en Claude, según cuál sea, y renueva el respaldo cifrado.

## Agregar otro banco

El lector está separado en un parser puro y el envío:

- **Parser:** [`lector/lector-bac.js`](../lector/lector-bac.js), con la función `leerAvisoBac(texto)`. Devuelve los campos o `null`.
- **Envío:** [`lector/envio.js`](../lector/envio.js).

Para otro banco:

1. **Inventa ejemplos** del aviso con el mismo formato que el real, pero sin tus datos, en `lector/fixtures/<banco>/`. Usa `capturarUltimoEjemplo` para ver el formato.
2. **Escribe `lector/lector-<banco>.js`**, con una función que devuelva los mismos campos que `leerAvisoBac`. Agrega pruebas con `node:test` que lean tus ejemplos, igual que las del BAC.
3. **En [`lector/principal.js`](../lector/principal.js):**
   - cambia la búsqueda de Gmail (`from:` y `subject:`), que hoy apunta al BAC;
   - llama a tu parser.
4. **En el backend,** la fuente está fija como `bac`. Para tener dos bancos a la vez:
   - agrega una fuente nueva en `FilaMovimiento`;
   - agrega una ruta de ingesta (hoy `POST /api/ingest/bac`);
   - haz que `Traslado` guarde la fuente correcta.

   Si solo usas el banco nuevo, basta con los pasos 1 a 3.
5. Corre `scripts/check.sh` antes de usarlo.
