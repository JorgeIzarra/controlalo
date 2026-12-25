<p align="center">
  <img src="docs/capturas/banner.svg" alt="Controlalo: ¿cuánto me queda por gastar este mes?" width="100%">
</p>

<p align="center">
  <img alt="Android y web" src="https://img.shields.io/badge/Android%20%2B%20web-un%20solo%20c%C3%B3digo-7fd3dc?style=flat-square">
  <img alt=".NET 10" src="https://img.shields.io/badge/.NET-10-512BD4?style=flat-square&logo=dotnet&logoColor=white">
  <img alt="Expo" src="https://img.shields.io/badge/Expo-React%20Native-000020?style=flat-square&logo=expo&logoColor=white">
  <img alt="Azure Functions" src="https://img.shields.io/badge/Azure-Functions-0078D4?style=flat-square&logo=microsoftazure&logoColor=white">
  <img alt="MCP" src="https://img.shields.io/badge/Claude-conector%20MCP-D97757?style=flat-square&logo=anthropic&logoColor=white">
  <img alt="Licencia MIT" src="https://img.shields.io/badge/licencia-MIT-green?style=flat-square">
</p>

<p align="center">
  <a href="#-pruébalo-en-2-minutos">Pruébalo</a> ·
  <a href="docs/instalacion.md">Instálalo</a> ·
  <a href="docs/mcp.md">Conecta Claude</a> ·
  <a href="#-cómo-funciona">Cómo funciona</a>
</p>

---

## 💡 Por qué existe

Cada compra con tarjeta llega como un correo del banco. Nadie los lee, y a fin de mes la pregunta siempre es la misma: *¿me pasé?*

En Panamá no hay una API bancaria que una persona pueda usar para leer sus propios movimientos. Los servicios que existen piden el usuario y la contraseña del banco. Controlalo toma otro camino: **lee esos avisos desde tu propio Gmail**, sin tocar el banco. Cada compra aparece en la app en unos minutos, ya clasificada, y el inicio te dice una sola cosa con claridad: **cuánto te queda**.

<p align="center">
  <img src="docs/capturas/movil-inicio.png" width="260" alt="Inicio en el teléfono: cuánto queda del presupuesto, avisos y gasto por categoría">
  &nbsp;&nbsp;
  <img src="docs/capturas/movil-movimientos.png" width="260" alt="Movimientos en el teléfono, agrupados por día">
  &nbsp;&nbsp;
  <img src="docs/capturas/movil-presupuestos.png" width="260" alt="Presupuesto del mes y límites por categoría">
</p>
<p align="center"><sub>Capturas en modo simulado: todos los comercios y montos son inventados.</sub></p>

## ✨ Qué hace

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>📬 Se llena solo</h3>
      Un Apps Script revisa tu Gmail cada 5 minutos y envía los avisos nuevos. Un mismo correo nunca entra dos veces.
    </td>
    <td width="50%" valign="top">
      <h3>🎯 Te queda, de un vistazo</h3>
      Cuánto queda del presupuesto, cuánto gastas por día y cómo cierras el mes si sigues a ese ritmo.
    </td>
  </tr>
  <tr>
    <td valign="top">
      <h3>🏷️ Se clasifica solo</h3>
      Reglas simples: "si el comercio contiene UBER, es Transporte". Si corriges un movimiento a mano, tu corrección siempre gana.
    </td>
    <td valign="top">
      <h3>🚦 Te avisa a tiempo</h3>
      Límites por categoría, con alertas al 80% y al 100%. Las recargas, los canjes y las monedas extranjeras no cuentan como gasto.
    </td>
  </tr>
  <tr>
    <td valign="top">
      <h3>🔍 Nada se pierde en silencio</h3>
      Si un aviso no se puede leer, la app te lo dice. Lo que el banco dejó pendiente queda "por revisar".
    </td>
    <td valign="top">
      <h3>🖥️ En el teléfono y en la web</h3>
      El mismo código en los dos. En la web tienes tabla, edición por lotes, comparación de seis meses y exportación a CSV o JSON.
    </td>
  </tr>
</table>

<p align="center"><img src="docs/capturas/web-inicio.png" width="860" alt="Inicio en la web, con la comparación de los últimos seis meses"></p>

## 🤖 Pregúntale a Claude

Controlalo trae un conector MCP **de solo lectura**. Lo agregas en Claude y le preguntas por tus gastos como le preguntarías a un amigo ordenado:

> **Tú:** ¿En qué gasté más este mes?
>
> **Claude:** Supermercado es tu categoría más alta: USD 244.75, el 87% de su límite. Le sigue Entretenimiento con USD 82.00, que ya pasó su límite de USD 75…

<sub>Ejemplo con los datos inventados del modo simulado.</sub>

Claude puede ver resúmenes, categorías, comparaciones entre meses, los comercios donde más gastas y tus gastos recurrentes. No puede crear, cambiar ni borrar nada, y nunca ve tarjetas, IDs de Gmail ni notas. Cómo conectarlo: [docs/mcp.md](docs/mcp.md).

## 🧭 Cómo funciona

```mermaid
flowchart LR
    G["📧 Gmail<br/>avisos del banco"] -->|"Apps Script<br/>cada 5 min"| API["⚡ API<br/>Azure Functions · C#"]
    API --> B[("Búfer<br/>Table Storage")]
    B -->|"al abrir la app<br/>o una vez al día"| SQL[("Azure SQL")]
    APP["📱 App Android + 🖥️ web<br/>Expo"] <--> API
    C["🤖 Claude"] -->|"MCP, solo lectura"| API
```

- **La base duerme todo lo posible.** La ingesta escribe solo en Table Storage, así que la base SQL no despierta cada 5 minutos. El búfer pasa a SQL cuando abres la app, o una vez al día.
- **Un solo lugar para los cálculos.** Todo vive en `Controlalo.Core`; la app, la web y Claude solo muestran lo que calcula.
- **El mes es el de Panamá.** Los meses se calculan en hora de Panamá (UTC−5).

| Parte | Tecnología | Carpeta |
|---|---|---|
| Lector de Gmail | Google Apps Script (JS), pruebas con `node:test` | [`lector/`](lector/) |
| API y MCP | Azure Functions .NET 10 aislado (Flex Consumption), EF Core | [`backend/`](backend/) |
| App y web | Expo + TypeScript, Expo Router, React Native Paper, TanStack Query | [`app/`](app/) |
| Infraestructura | Bicep | [`infra/`](infra/) |

<p align="center"><img src="docs/capturas/web-movimientos.png" width="860" alt="Tabla de movimientos en la web con filtros y estados"></p>

## 🚀 Pruébalo en 2 minutos

Sin Azure, sin Google y sin cuenta. Solo necesitas Node 22:

```bash
cd app
npm ci
EXPO_PUBLIC_MODO_SIMULADO=1 npx expo start --web
```

Se abre con los mismos datos de ejemplo de las capturas.

## 🛠️ Instálalo para ti

Cada instalación es tuya: tu Gmail, tu Azure y tu cuenta de Google. Nada se comparte con nadie.

**[📘 Guía de instalación paso a paso →](docs/instalacion.md)**

La guía cubre Google Cloud, Azure, el lector, la web, el APK de Android y el conector de Claude. Hoy el lector entiende los avisos del **BAC Credomatic (Panamá)**; la guía explica cómo agregar otro banco.

**¿Cuánto cuesta?** Unos **USD 5 al mes** en Azure for Students, por la base SQL Basic. La Function y el Storage quedan en el nivel gratuito. Si tu región acepta la base SQL gratuita, baja casi a cero.

## 🔒 Privacidad

- **Tres llaves, cada una para lo suyo:**
  - **Inicio de sesión con Google:** solo las cuentas que tú autorizas.
  - **Clave de ingesta:** solo puede crear movimientos.
  - **Clave del MCP:** solo puede leer.
- **La app no pide acceso a tu Gmail.** El lector corre dentro de tu propia cuenta de Google y nunca envía ni guarda el cuerpo de los correos.
- **Ningún secreto va en el código ni en el build.**
- **Cada push pasa una verificación de filtraciones** sobre todo el historial: gitleaks y una lista privada de patrones.
- **Sin cookies ni rastreo.** Qué se guarda, dónde y cómo exportarlo o borrarlo: [docs/privacidad.md](docs/privacidad.md). También está en la app, en Ajustes → Privacidad.

<details>
<summary><b>👩‍💻 Desarrollo</b></summary>

<br>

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

La verificación de filtraciones también busca en una lista privada de patrones (`~/.controlalo/patrones.txt`), como las terminaciones de tus tarjetas. Créala a partir de [`docs/patrones.example.txt`](docs/patrones.example.txt).

</details>

## 🤝 Créditos

Controlalo lo diseñé y lo dirigí yo, y lo construí junto con **[Claude](https://claude.com/claude-code)** (Anthropic) en Claude Code: el código, las pruebas, la infraestructura y esta documentación salieron de ese trabajo en equipo. Varios agentes programaron y revisaron cada tarea por separado, y yo aprobé cada diseño, cada gasto y cada cambio antes de fusionarlo.

## 📄 Licencia

[MIT](LICENSE): úsalo, cópialo y adáptalo a tu banco.

<p align="center"><sub>Hecho en Panamá 🇵🇦 para dejar de adivinar a fin de mes.</sub></p>
