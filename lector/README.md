# Lector del BAC

Apps Script que cada 5 minutos lee los avisos del BAC en Gmail y los envía a la API (PRD RF-01 a RF-06).

## Instalación

1. Crea un proyecto en [script.google.com](https://script.google.com) con la cuenta que recibe los avisos.
2. Copia `lector-bac.js`, `envio.js`, `principal.js` y `appsscript.json` (actívalo en Configuración del proyecto → "Mostrar el archivo de manifiesto").
3. En **Servicios**, agrega **Gmail API** (servicio avanzado, identificador `Gmail`).
4. En Configuración del proyecto → **Propiedades del script**:
   - `CONTROLALO_API_BASE_URL`: la URL de la API, **terminada en `/api`**.
   - `CONTROLALO_INGEST_KEY`: la clave de ingesta, la misma que tiene la Function. No la escribas en el código.
5. En el editor, ejecuta `instalar` y acepta los permisos. Crea el disparador de 5 minutos.

### clasp (opcional)

En lugar de copiar a mano: `npm i -g @google/clasp`, `clasp login` y, dentro de `lector/`, `clasp clone <scriptId>` (o `clasp create`) y `clasp push`. `.claspignore` deja fuera las pruebas y los ejemplos. Antes hay que activar la API de Apps Script en [la configuración de tu cuenta](https://script.google.com/home/usersettings).

`clasp clone` y `clasp create` pueden sobrescribir `appsscript.json` con el del proyecto remoto, y `clasp push` quitaría el servicio de Gmail y los permisos. Antes de subir, revisa `git diff appsscript.json` y, si cambió, recupéralo con `git checkout -- appsscript.json`.

## Importar el historial

Agrega la propiedad `CONTROLALO_IMPORTAR_DESDE` con una fecha `AAAA-MM-DD` y ejecuta `importarDesdeFecha`.

Si Apps Script corta la ejecución por tiempo, **vuelve a ejecutarla** hasta ver "Importación completa" en el log: el disparador no la continúa. Repítela antes de 3 días para no reenviar lo ya enviado.

## Verificar el formato del correo

`capturarUltimoEjemplo` registra el cuerpo anonimizado del aviso más reciente. Solo conserva el texto fijo de la plantilla, la fecha del banco y el monto; todo lo demás, incluido el comercio, sale con cada letra como `X` y cada dígito como `9`. Si una etiqueta o una frase fija aparece tapada, el correo real difiere del formato esperado (Apéndice A).

**Revisa el log a mano antes de copiarlo a ningún sitio.** El log conserva montos y fechas, y deja ver la forma del correo (largo de cada palabra).

## Pruebas

`node --test`
