# App de Controlalo (Android y web)

## Variables

Solo valores públicos: terminan dentro del build. Crea `app/.env.local` (git lo ignora).

| Variable | Para qué |
|---|---|
| `EXPO_PUBLIC_MODO_SIMULADO` | `1` = datos de ejemplo, sin backend ni inicio de sesión |
| `EXPO_PUBLIC_API_URL` | URL de la API, sin `/api` |
| `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` | ID del cliente OAuth **web**; también en Android (es el `aud` del token) |

```
EXPO_PUBLIC_MODO_SIMULADO=1 npx expo start --web
EXPO_PUBLIC_MODO_SIMULADO=1 npx expo start --go   # Expo Go (sin --go busca la development build)
npx expo export -p web      # build web en dist/
```

## Inicio de sesión de Google

- **Web:** Google Identity Services. En el cliente OAuth web, agrega los orígenes de la app (p. ej. `http://localhost:8081`).
- **Android:** `@react-native-google-signin/google-signin`, que **no funciona en Expo Go** (usa código nativo).
  Hace falta una development build. En Expo Go solo sirve el modo simulado.

No se piden scopes adicionales ni acceso a Gmail. El ID token de Google incluye nombre y foto; la app no los lee.

## Development build y huella SHA-1

Necesita Android Studio (SDK y JDK 17) y un teléfono o emulador con Google Play.

```
npx expo prebuild -p android          # genera app/android (git lo ignora)
cd android && ./gradlew signingReport # muestra la SHA-1 del certificado que firma cada variante
```

En Google Cloud, crea un cliente OAuth de tipo **Android** con el paquete `com.controlalo.app` y esa SHA-1
(la de la variante `debug`), en el mismo proyecto que el cliente web. Su ID no se usa en el código, pero la API
debe tener el ID del cliente web en `GOOGLE_CLIENT_IDS`. Un APK de publicación se firma con otro certificado:
necesita su propia SHA-1 registrada.

Después, para instalar y abrir la development build:

```
npx expo run:android
```

## APK de publicación (actualizar la app en el teléfono)

En Windows, la ruta del repo es demasiado larga para el código C++ de React Native. Por eso se compila en un
worktree aparte con ruta corta, `C:\cl`, que se usa **solo para compilar**. Hace falta una sola vez por máquina:

- `LongPathsEnabled=1` en el registro (PowerShell como administrador):
  `New-ItemProperty -Path HKLM:\SYSTEM\CurrentControlSet\Control\FileSystem -Name LongPathsEnabled -Value 1 -PropertyType DWORD -Force`
- `ninja` 1.12 o más nuevo en `<Sdk>\cmake\3.22.1\bin\ninja.exe` (el que trae el SDK, 1.10, no admite rutas largas).
- El worktree: `git worktree add --detach C:/cl main` y, dentro de `C:\cl\app`, `npm ci`.

Para cada versión nueva (en Git Bash):

```bash
cd /c/cl && git fetch && git checkout --detach origin/main
cd app && npm ci
export ANDROID_HOME=C:/Users/<usuario>/AppData/Local/Android/Sdk
export EXPO_PUBLIC_API_URL=https://<function>.azurewebsites.net        # sin /api: la app lo añade
export EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID=<client-id-web>.apps.googleusercontent.com
npx expo prebuild -p android --no-install && git checkout package.json  # prebuild toca los scripts
rm -rf android/app/build/generated/assets/react  # obliga a regenerar el bundle con las variables nuevas
cd android && ./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a
```

Luego se firma con la clave propia, que vive fuera del repo (`~/.controlalo/`, con un respaldo cifrado), y se instala.
La SHA-1 de esa clave es la del cliente OAuth Android. Si cambia la clave, hay que registrar la SHA-1 nueva y
desinstalar la app anterior.

```bash
B=<Sdk>/build-tools/<versión>
"$B/apksigner.bat" sign --ks C:/Users/<usuario>/.controlalo/controlalo-release.keystore --ks-key-alias controlalo \
  --ks-pass file:C:/Users/<usuario>/.controlalo/keystore.pass \
  --out C:/Users/<usuario>/.controlalo/apk/controlalo.apk C:/cl/app/android/app/build/outputs/apk/release/app-release.apk
adb install -r C:/Users/<usuario>/.controlalo/apk/controlalo.apk   # -r actualiza y conserva los datos
```

En Xiaomi hay que activar "Instalar vía USB" en las opciones de desarrollador. Sube `version` en `app.json` antes de
compilar una versión nueva.
