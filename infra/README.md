# Infraestructura (T5)

Define la infraestructura de Controlalo con Bicep. No despliega nada automáticamente.

## Recursos

- Azure SQL Database con la oferta gratuita (`useFreeLimit=true`, `freeLimitExhaustionBehavior=AutoPause`, `minCapacity=0.5`, `autoPauseDelay=15`, `requestedBackupStorageRedundancy=Local`) y administrador de Microsoft Entra.
- Function App en plan Flex Consumption (`FC1`) con .NET 10 aislado (`dotnet-isolated` 10.0) e identidad administrada asignada por el sistema.
- Cuenta de almacenamiento para la Function. La tabla del búfer (`bufer`) no se declara aquí: la API la crea sola (D-13).
- Static Web App en plan gratuito.
- Alerta de presupuesto de USD 5 con `Microsoft.Consumption/budgets`, desactivada por defecto (`crearPresupuesto=false`); ver la nota sobre Azure for Students.

La Function recibe los nombres de variables requeridos (`SQL_CONNECTION`, `INGEST_KEY`, `GOOGLE_CLIENT_IDS`, `ALLOWED_GOOGLE_SUBS`, `ALLOWED_ORIGINS`, `MCP_KEY`) como parámetros `@secure()`. Los valores reales se pasan al desplegar; no se guardan en archivos versionados.

## Elegir región (Azure for Students)

Azure for Students limita las regiones disponibles y puede bloquear algunas por capacidad. Antes de desplegar:

1. Inicia sesión: `az login`.
2. Consulta las regiones disponibles para tu suscripción: `az policy assignment list --disable-scope-strict-match --query "[?name.contains(@, 'sys.regionrestriction')].parameters.listOfAllowedLocations.value | []" -o tsv` (si no hay política, no devolverá nada).
3. Confirma que la región elegida soporta los recursos del despliegue (Flex Consumption, SQL free offer y Static Web Apps tienen disponibilidad regional distinta). Revisa el portal al crear un recurso de prueba o usa `az functionapp list-flexconsumption-locations -o table` y `az account list-locations -o table`.
4. Pasa la misma región en `location`. Para Static Web Apps, `staticWebAppLocation` puede ser distinta si la región de la Function no ofrece Static Web Apps Free.

No uses una región no permitida por la suscripción: el despliegue falla.

## Despliegue (referencia, no ejecutar en T5)

Copia `infra/main.parameters.example.json` a `infra/main.parameters.json` (git ya lo ignora) y cambia **todos** los valores: `sqlAdminObjectId` (el id de tu cuenta de Entra), los nombres y el correo.

```powershell
az login
az group create --name rg-controlalo --location centralus
az deployment group create `
  --resource-group rg-controlalo `
  --template-file infra/main.bicep `
  --parameters infra/main.parameters.json
```

`INGEST_KEY` y `MCP_KEY` no están en el archivo de ejemplo: `az` los pide al desplegar, así nunca se despliega una clave que está en el repo.

### Roles SQL de la identidad de la Function

La API corre la migración con la identidad administrada, así que después del despliegue hay que darle acceso en la base (D-13). Conéctate a la base con tu cuenta de Entra y ejecuta, cambiando `<nombre-de-la-function>` por el nombre real:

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

## Notas y dudas abiertas

- SQL free offer: la plantilla usa las propiedades documentadas para `Microsoft.Sql/servers/databases` (`useFreeLimit`, `freeLimitExhaustionBehavior`, `autoPauseDelay`, `minCapacity`, `maxSizeBytes`, `requestedBackupStorageRedundancy`, SKU `GP_S_Gen5` con capacidad 2). La documentación de Microsoft para la oferta gratuita (actualizada 2026-04) muestra `apiVersion 2023-08-01` y los mismos campos; la referencia de plantilla incluye esas propiedades desde `2023-02-01-preview` y también en `2023-05-01-preview`/`2023-08-01`. Antes de desplegar conviene confirmar contra la API vigente en la región elegida.
- Presupuestos en Azure for Students: la documentación de Cost Management lista Azure for Students (MS-AZR-0170P) como oferta **no soportada** para presupuestos. Por eso `crearPresupuesto` vale `false` por defecto y, si se pone `true`, el despliegue puede rechazar el recurso. La alternativa es revisar el crédito a mano en el portal de Azure for Students (PRD 7 y 13.2). El recurso es `Microsoft.Consumption/budgets`, no `Microsoft.CostManagement/Budgets`. La fecha de inicio se calcula con `utcNow('yyyy-MM-01')` porque Azure rechaza un presupuesto mensual que empieza en un mes ya pasado.
- La Function usa identidad administrada para acceso a Storage; el acceso a SQL con identidad administrada requiere la configuración post-despliegue de la sección "Roles SQL de la identidad de la Function" (T9).
