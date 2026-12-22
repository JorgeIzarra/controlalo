# Infraestructura (T5)

Define la infraestructura de Controlalo con Bicep. No despliega nada automáticamente.

## Recursos

- Azure SQL Database con la oferta gratuita (`useFreeLimit=true`, `freeLimitExhaustionBehavior=AutoPause`, `minCapacity=0.5`, `autoPauseDelay=15`) y administrador de Microsoft Entra.
- Function App en plan Flex Consumption (`FC1`) con .NET 10 aislado (`dotnet-isolated` 10.0) e identidad administrada asignada por el sistema.
- Cuenta de almacenamiento para la Function y para el búfer de ingesta en Table Storage (`ingesta`).
- Static Web App en plan gratuito.
- Alerta de presupuesto de USD 5 con Microsoft.CostManagement/Budgets.

La Function recibe los nombres de variables requeridos (`SQL_CONNECTION`, `INGEST_KEY`, `GOOGLE_CLIENT_IDS`, `ALLOWED_GOOGLE_SUBS`, `ALLOWED_ORIGINS`, `MCP_KEY`) como parámetros `@secure()`. Los valores reales se pasan al desplegar; no se guardan en archivos versionados.

## Elegir región (Azure for Students)

Azure for Students limita las regiones disponibles y puede bloquear algunas por capacidad. Antes de desplegar:

1. Inicia sesión: `az login`.
2. Consulta las regiones disponibles para tu suscripción: `az policy assignment list --disable-scope-strict-match --query "[?name.contains(@, 'sys.regionrestriction')].parameters.listOfAllowedLocations.value | []" -o tsv` (si no hay política, no devolverá nada).
3. Confirma que la región elegida soporta los recursos del despliegue (Flex Consumption, SQL free offer y Static Web Apps tienen disponibilidad regional distinta). Revisa el portal al crear un recurso de prueba o usa `az functionapp list-flexconsumption-locations -o table` y `az account list-locations -o table`.
4. Pasa la misma región en `location`. Para Static Web Apps, `staticWebAppLocation` puede ser distinta si la región de la Function no ofrece Static Web Apps Free.

No uses una región no permitida por la suscripción: el despliegue falla.

## Despliegue (referencia, no ejecutar en T5)

```powershell
az login
az group create --name rg-controlalo --location centralus
az deployment group create `
  --resource-group rg-controlalo `
  --template-file infra/main.bicep `
  --parameters infra/main.parameters.example.json `
  --parameters sqlConnection='...' ingestKey='...' googleClientIds='...' allowedGoogleSubs='...' allowedOrigins='...' mcpKey='...'
```

Para no dejar secretos en historial del shell, también se puede usar un archivo de parámetros local fuera del repo con los valores reales.

## Evidencia local

```powershell
az bicep build --file infra/main.bicep
```

El comando debe terminar sin errores. Si hay advertencias, revisarlas antes de dar por buena la tarea.

## Notas y dudas abiertas

- SQL free offer: la plantilla usa las propiedades documentadas para `Microsoft.Sql/servers/databases` (`useFreeLimit`, `freeLimitExhaustionBehavior`, `autoPauseDelay`, `minCapacity`, `maxSizeBytes`, SKU `GP_S_Gen5` con capacidad 2). La documentación de Microsoft para la oferta gratuita (actualizada 2026-04) muestra `apiVersion 2023-08-01` y los mismos campos; la referencia de plantilla incluye esas propiedades desde `2023-02-01-preview` y también en `2023-05-01-preview`/`2023-08-01`. Antes de desplegar conviene confirmar contra la API vigente en la región elegida.
- Presupuestos en Azure for Students: `Microsoft.Consumption/budgets` es compatible con scopes de suscripción/grupo de recursos, pero varias cuentas de patrocinio/crédito (incluyendo casos reportados de Azure for Students) no soportan Cost Management budgets o requieren otro scope/oferta. La documentación de Cost Management no lista Azure for Students como oferta soportada de forma explícita. Si la suscripción rechaza el recurso, hay que quitar el presupuesto de la plantilla y usar la revisión manual del crédito en el portal de Azure for Students (decisión de respaldo indicada por el PRD).
- La Function usa identidad administrada para acceso a Storage; el acceso a SQL con identidad administrada requiere configuración post-despliegue en la base (crear usuario/roles para la identidad de la Function), lo cual corresponde a T9.
