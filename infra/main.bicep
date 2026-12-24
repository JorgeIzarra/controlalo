param location string
param sqlServerName string
// La región de SQL puede ser otra si la de la Function no acepta servidores SQL (D-20).
param sqlLocation string = location
// false: SQL Basic de pago fijo, para regiones sin la oferta gratuita (D-20).
param sqlGratis bool = true
param sqlDatabaseName string = 'controlalo'
param sqlAdminObjectId string
param sqlAdminLogin string
param sqlAdminPrincipalType string = 'User'
param functionAppName string
param storageAccountName string
param webStorageAccountName string
param budgetName string = 'controlalo-presupuesto'
param budgetContactEmail string
param budgetStartDate string = utcNow('yyyy-MM-01')
param crearPresupuesto bool = false

@secure()
param sqlConnection string
@secure()
param ingestKey string
@secure()
param googleClientIds string
@secure()
param allowedGoogleSubs string
@secure()
param allowedOrigins string
@secure()
param mcpKey string

var deploymentContainerName = 'app-package'
var identityPrincipalType = 'ServicePrincipal'

resource storage 'Microsoft.Storage/storageAccounts@2023-05-01' = {
  name: storageAccountName
  location: location
  kind: 'StorageV2'
  sku: {
    name: 'Standard_LRS'
  }
  properties: {
    allowBlobPublicAccess: false
    minimumTlsVersion: 'TLS1_2'
    supportsHttpsTrafficOnly: true
  }
}

resource blobService 'Microsoft.Storage/storageAccounts/blobServices@2023-05-01' = {
  parent: storage
  name: 'default'
}

resource deploymentContainer 'Microsoft.Storage/storageAccounts/blobServices/containers@2023-05-01' = {
  parent: blobService
  name: deploymentContainerName
  properties: {
    publicAccess: 'None'
  }
}

resource sqlServer 'Microsoft.Sql/servers@2023-08-01' = {
  name: sqlServerName
  location: sqlLocation
  properties: {
    minimalTlsVersion: '1.2'
    publicNetworkAccess: 'Enabled'
    administrators: {
      administratorType: 'ActiveDirectory'
      principalType: sqlAdminPrincipalType
      login: sqlAdminLogin
      sid: sqlAdminObjectId
      tenantId: subscription().tenantId
      azureADOnlyAuthentication: true
    }
  }
}

// 0.0.0.0 en una regla de firewall no abre Internet: es la marca de Azure para
// permitir los servicios de Azure (la Function App). No hay red virtual y el
// servidor es solo Entra, así que fuera de esa marca el acceso exige un token
// de Entra y el permiso dentro de la base.
resource sqlAllowAzure 'Microsoft.Sql/servers/firewallRules@2023-08-01' = {
  parent: sqlServer
  name: 'AllowAzureServices'
  properties: {
    startIpAddress: '0.0.0.0'
    endIpAddress: '0.0.0.0'
  }
}

resource sqlDatabase 'Microsoft.Sql/servers/databases@2023-08-01' = {
  parent: sqlServer
  name: sqlDatabaseName
  location: sqlLocation
  sku: sqlGratis ? {
    name: 'GP_S_Gen5'
    tier: 'GeneralPurpose'
    family: 'Gen5'
    capacity: 2
  } : {
    name: 'Basic'
    tier: 'Basic'
  }
  properties: sqlGratis ? {
    minCapacity: json('0.5')
    autoPauseDelay: 15
    maxSizeBytes: 34359738368
    useFreeLimit: true
    freeLimitExhaustionBehavior: 'AutoPause'
    requestedBackupStorageRedundancy: 'Local'
  } : {
    maxSizeBytes: 2147483648
    requestedBackupStorageRedundancy: 'Local'
  }
}

resource plan 'Microsoft.Web/serverfarms@2023-12-01' = {
  name: '${functionAppName}-plan'
  location: location
  kind: 'functionapp'
  sku: {
    tier: 'FlexConsumption'
    name: 'FC1'
  }
  properties: {
    reserved: true
  }
}

resource functionApp 'Microsoft.Web/sites@2023-12-01' = {
  name: functionAppName
  location: location
  kind: 'functionapp,linux'
  identity: {
    type: 'SystemAssigned'
  }
  properties: {
    serverFarmId: plan.id
    httpsOnly: true
    functionAppConfig: {
      deployment: {
        storage: {
          type: 'blobContainer'
          value: '${storage.properties.primaryEndpoints.blob}${deploymentContainer.name}'
          authentication: {
            type: 'SystemAssignedIdentity'
          }
        }
      }
      scaleAndConcurrency: {
        maximumInstanceCount: 100
        instanceMemoryMB: 2048
      }
      runtime: {
        name: 'dotnet-isolated'
        version: '10.0'
      }
    }
    siteConfig: {
      // En Azure el host responde el preflight OPTIONS sin llegar a la API, así que
      // CORS va aquí; la API lo sigue haciendo solo en local (func start).
      cors: {
        allowedOrigins: split(allowedOrigins, ',')
      }
      appSettings: [
        {
          name: 'AzureWebJobsStorage__accountName'
          value: storage.name
        }
        {
          name: 'SQL_CONNECTION'
          value: sqlConnection
        }
        {
          name: 'INGEST_KEY'
          value: ingestKey
        }
        {
          name: 'GOOGLE_CLIENT_IDS'
          value: googleClientIds
        }
        {
          name: 'ALLOWED_GOOGLE_SUBS'
          value: allowedGoogleSubs
        }
        {
          name: 'ALLOWED_ORIGINS'
          value: allowedOrigins
        }
        {
          name: 'MCP_KEY'
          value: mcpKey
        }
      ]
    }
  }
}

var storageBlobDataOwnerRole = subscriptionResourceId('Microsoft.Authorization/roleDefinitions', 'b7e6dc6d-f1e8-4753-8033-0f276bb0955b')
var storageQueueDataContributorRole = subscriptionResourceId('Microsoft.Authorization/roleDefinitions', '974c5e8b-45b9-4653-ba55-5f855dd0fb88')
var storageTableDataContributorRole = subscriptionResourceId('Microsoft.Authorization/roleDefinitions', '0a9a7e1f-b9d0-4cc4-a60d-0319b160aaa3')

resource functionStorageBlobRole 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(storage.id, functionApp.id, storageBlobDataOwnerRole)
  scope: storage
  properties: {
    roleDefinitionId: storageBlobDataOwnerRole
    principalId: functionApp.identity.principalId
    principalType: identityPrincipalType
  }
}

resource functionStorageQueueRole 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(storage.id, functionApp.id, storageQueueDataContributorRole)
  scope: storage
  properties: {
    roleDefinitionId: storageQueueDataContributorRole
    principalId: functionApp.identity.principalId
    principalType: identityPrincipalType
  }
}

resource functionStorageTableRole 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(storage.id, functionApp.id, storageTableDataContributorRole)
  scope: storage
  properties: {
    roleDefinitionId: storageTableDataContributorRole
    principalId: functionApp.identity.principalId
    principalType: identityPrincipalType
  }
}

// La web se sirve como sitio estático de Storage: Static Web Apps no existe en las
// regiones que permite Azure for Students (D-20). El sitio estático no se activa
// desde ARM; se activa con la CLI al publicar (infra/README.md).
resource webStorage 'Microsoft.Storage/storageAccounts@2023-05-01' = {
  name: webStorageAccountName
  location: location
  kind: 'StorageV2'
  sku: {
    name: 'Standard_LRS'
  }
  properties: {
    allowBlobPublicAccess: false
    minimumTlsVersion: 'TLS1_2'
    supportsHttpsTrafficOnly: true
  }
}

resource budget 'Microsoft.Consumption/budgets@2023-11-01' = if (crearPresupuesto) {
  name: budgetName
  properties: {
    category: 'Cost'
    amount: 5
    timeGrain: 'Monthly'
    timePeriod: {
      startDate: budgetStartDate
    }
    notifications: {
      actual80: {
        enabled: true
        operator: 'GreaterThanOrEqualTo'
        threshold: 80
        contactEmails: [
          budgetContactEmail
        ]
        thresholdType: 'Actual'
      }
      forecast100: {
        enabled: true
        operator: 'GreaterThanOrEqualTo'
        threshold: 100
        contactEmails: [
          budgetContactEmail
        ]
        thresholdType: 'Forecasted'
      }
    }
  }
}

output functionAppPrincipalId string = functionApp.identity.principalId
output sqlServerNameOut string = sqlServer.name
output webEndpoint string = webStorage.properties.primaryEndpoints.web
