# Infraestructura

Define con Bicep todos los recursos de Azure de Controlalo. Nada se despliega solo: los pasos están en la [guía de instalación](../docs/instalacion.md).

## Recursos

- Azure SQL Database, en `sqlLocation` (por defecto la misma región). Con `sqlGratis=false` usa el plan Basic de pago fijo, para regiones sin la oferta gratuita o que no aceptan servidores nuevos. Con `sqlGratis=true`, la oferta gratuita (`useFreeLimit=true`, `freeLimitExhaustionBehavior=AutoPause`, `minCapacity=0.5`, `autoPauseDelay=15`, `requestedBackupStorageRedundancy=Local`) y administrador de Microsoft Entra.
- Function App en plan Flex Consumption (`FC1`) con .NET 10 aislado (`dotnet-isolated` 10.0) e identidad administrada asignada por el sistema.
- Cuenta de almacenamiento para la Function. La tabla del búfer (`bufer`) no se declara aquí: la API la crea sola.
- Cuenta de almacenamiento para la web (sitio estático de Storage). Static Web Apps no existe en las regiones que permite Azure for Students.
- Alerta de presupuesto de USD 5 con `Microsoft.Consumption/budgets`, desactivada por defecto (`crearPresupuesto=false`); ver la nota sobre Azure for Students.

La Function recibe los nombres de variables requeridos (`SQL_CONNECTION`, `INGEST_KEY`, `GOOGLE_CLIENT_IDS`, `ALLOWED_GOOGLE_SUBS`, `ALLOWED_ORIGINS`, `MCP_KEY`) como parámetros `@secure()`. Los valores reales se pasan al desplegar; no se guardan en archivos versionados.

## Elegir región (Azure for Students)

Azure for Students limita las regiones disponibles y puede bloquear algunas por capacidad. Antes de desplegar:

1. Inicia sesión: `az login`.
2. Consulta las regiones disponibles para tu suscripción: `az policy assignment list --disable-scope-strict-match --query "[?name.contains(@, 'sys.regionrestriction')].parameters.listOfAllowedLocations.value | []" -o tsv` (si no hay política, no devolverá nada).
3. Confirma que la región elegida soporta los recursos del despliegue (Flex Consumption y SQL free offer tienen disponibilidad regional distinta). Revisa el portal al crear un recurso de prueba o usa `az functionapp list-flexconsumption-locations -o table` y `az account list-locations -o table`.
4. Pasa la región en `location`. En la suscripción de este proyecto se usó `germanywestcentral`: Chile no tiene Flex Consumption y, de las regiones permitidas, solo Alemania acepta la oferta gratuita de SQL. Para comprobarlo en otra región, busca `supportedFreeLimitExhaustionBehaviors` en `az rest --method get --url "https://management.azure.com/subscriptions/<id>/providers/Microsoft.Sql/locations/<region>/capabilities?api-version=2023-08-01&include=supportedEditions"`.
5. Una suscripción nueva no tiene registrados los proveedores. Regístralos una vez (es gratis y no crea recursos):

```powershell
az provider register --namespace Microsoft.Sql
az provider register --namespace Microsoft.Web
az provider register --namespace Microsoft.Storage
```

Espera a que `az provider show -n Microsoft.Web --query registrationState` diga `Registered`.

No uses una región no permitida por la suscripción: el despliegue falla.

## Despliegue

Copia `infra/main.parameters.example.json` a `infra/main.parameters.json` (git ya lo ignora) y cambia **todos** los valores: `sqlAdminObjectId` (el id de tu cuenta de Entra), los nombres y el correo. El ejemplo trae lo que funcionó en este proyecto: Function en `germanywestcentral` y SQL Basic en `spaincentral` (`sqlGratis=false`, unos USD 5 al mes). Si tu región acepta la oferta gratuita de SQL y servidores nuevos, pon `sqlGratis=true` y `sqlLocation` igual a `location`.

```powershell
az login
az group create --name rg-controlalo --location germanywestcentral
az deployment group create `
  --resource-group rg-controlalo `
  --template-file infra/main.bicep `
  --parameters infra/main.parameters.json
```

`INGEST_KEY` y `MCP_KEY` no están en el archivo de ejemplo: `az` los pide al desplegar, así nunca se despliega una clave que está en el repo.

### Comprobar los roles de Storage

Si se borra el grupo de recursos y se vuelve a crear con los mismos nombres, ARM puede dar por creados los roles de Storage de la Function sin crearlos, porque sus nombres son deterministas. Entonces `func azure functionapp publish` falla con 403. Antes de publicar, comprueba que salgan tres roles:

```bash
export MSYS_NO_PATHCONV=1  # en Git Bash, para que no convierta las rutas /subscriptions/...
az role assignment list --scope $(az storage account show -n <cuenta-de-la-function> --query id -o tsv) --query "[].roleDefinitionName" -o tsv
```

Si faltan, créalos con `az role assignment create --name <nombre-que-usa-Bicep> ...`. Los nombres aparecen en `az deployment operation group list -g rg-controlalo -n main`.

### Publicar la web

El sitio estático no se puede activar desde ARM; se activa una vez con la CLI. Cambia `<cuenta-web>` por `webStorageAccountName`:

```powershell
az storage blob service-properties update --account-name <cuenta-web> --static-website --index-document index.html --404-document index.html
```

La app web es de una sola página (`web.output: single`), por eso el documento 404 también es `index.html`. Para publicar, construye con los valores públicos y sube `dist`:

```powershell
cd app
$env:EXPO_PUBLIC_API_URL = "https://<nombre-de-la-function>.azurewebsites.net"  # sin /api: la app lo añade
$env:EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID = "<client-id-web>.apps.googleusercontent.com"
npx expo export -p web
az storage blob upload-batch --account-name <cuenta-web> --destination '$web' --source dist --overwrite
# La política de privacidad debe responder 200 (Google la revisa), no el 404 del documento de respaldo:
az storage blob upload --account-name <cuenta-web> --container-name '$web' --name privacidad --file dist/index.html --content-type text/html --overwrite
```

Las demás rutas internas (`/movimientos`, `/ajustes`...) se abren bien, pero el sitio estático las sirve con código 404. Para el navegador da igual; solo `/privacidad` necesita el 200.

La URL de la web es la salida `webEndpoint` del despliegue. Va en `allowedOrigins` (sin la barra final) y en los orígenes de JavaScript autorizados del cliente OAuth web de Google.

### Roles SQL de la identidad de la Function

La API corre la migración con la identidad administrada, así que después del despliegue hay que darle acceso en la base. Conéctate a la base con tu cuenta de Entra y ejecuta, cambiando `<nombre-de-la-function>` por el nombre real:

```sql
CREATE USER [<nombre-de-la-function>] FROM EXTERNAL PROVIDER;
ALTER ROLE db_datareader ADD MEMBER [<nombre-de-la-function>];
ALTER ROLE db_datawriter ADD MEMBER [<nombre-de-la-function>];
ALTER ROLE db_ddladmin ADD MEMBER [<nombre-de-la-function>];
```

## Evidencia local

```powershell
az bicep build --file infra/main.bicep
az bicep lint --file infra/main.bicep
```

Los dos comandos deben terminar sin errores ni advertencias.

## Notas

- SQL free offer: la plantilla usa las propiedades documentadas para `Microsoft.Sql/servers/databases` (`useFreeLimit`, `freeLimitExhaustionBehavior`, `autoPauseDelay`, `minCapacity`, `maxSizeBytes`, `requestedBackupStorageRedundancy`, SKU `GP_S_Gen5` con capacidad 2). La documentación de Microsoft para la oferta gratuita (actualizada 2026-04) muestra `apiVersion 2023-08-01` y los mismos campos; la referencia de plantilla incluye esas propiedades desde `2023-02-01-preview` y también en `2023-05-01-preview`/`2023-08-01`. Antes de desplegar conviene confirmar contra la API vigente en la región elegida.
- Presupuestos en Azure for Students: la documentación de Cost Management lista Azure for Students (MS-AZR-0170P) como oferta **no soportada** para presupuestos. Por eso `crearPresupuesto` vale `false` por defecto y, si se pone `true`, el despliegue puede rechazar el recurso. La alternativa es revisar el crédito a mano en el portal de Azure for Students. El recurso es `Microsoft.Consumption/budgets`, no `Microsoft.CostManagement/Budgets`. La fecha de inicio se calcula con `utcNow('yyyy-MM-01')` porque Azure rechaza un presupuesto mensual que empieza en un mes ya pasado.
- La Function usa identidad administrada para acceso a Storage; el acceso a SQL con identidad administrada requiere la configuración post-despliegue de la sección "Roles SQL de la identidad de la Function".
