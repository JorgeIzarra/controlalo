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
