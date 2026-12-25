# Privacidad y datos

Este es el texto de la pantalla **Privacidad y datos** de la app (Ajustes → Privacidad, o la ruta pública `/privacidad` de la web). Si instalas tu propia copia, puedes usarlo tal cual: está escrito para cualquier instalación. Si lo cambias, cambia también `app/app/privacidad.tsx`.

**¿Para qué sirve la ruta pública?** Para publicar la pantalla de consentimiento de OAuth en Google Cloud, Google pide la URL de una política de privacidad. Usa `https://<tu-web>/privacidad`: se abre sin iniciar sesión. Mientras la app siga en modo de prueba, con usuarios de prueba, no hace falta.

**¿Y las cookies?** La app no usa cookies, ni analítica, ni rastreo. Por eso no tiene aviso de cookies.

---

Controlalo es una app personal. Cada instalación es independiente: los datos viven en la cuenta de Azure de quien la administra, y solo entran las cuentas de Google que esa persona autoriza. Nadie más, tampoco quien escribió el código, tiene acceso.

## Qué se guarda

- Por cada compra: fecha, comercio, monto, moneda, últimos 4 dígitos de la tarjeta, tipo de compra, estado, categoría y la nota que escribas.
- Si un aviso del banco no se puede leer: solo su identificador, la fecha y el asunto. Nunca el cuerpo del correo.
- Tus categorías, reglas y presupuestos.
- No se guarda tu nombre, tu foto, tu contraseña ni el contenido de tus correos.

## De dónde salen

- Un script corre dentro de tu propia cuenta de Google, lee los avisos de compra del banco y envía solo los campos de arriba. La app nunca pide acceso a tu Gmail.
- Los gastos que agregas a mano.

## Dónde se guardan y quién los ve

- En una base de datos de Azure de la persona que administra esta instalación, en la región que eligió.
- Para entrar, Google confirma tu identidad; la app solo comprueba que tu cuenta esté autorizada.
- Si conectas Claude, lo que Claude consulta se envía a Anthropic. Claude solo puede leer, y nunca recibe tarjetas, identificadores de Gmail ni notas.
- No se venden ni se comparten datos con nadie, y no hay publicidad.

## Cookies

- No se usan cookies, ni analítica, ni rastreo. En la web, la sesión vive en la pestaña y se borra al cerrarla; en el teléfono, en el almacenamiento seguro del sistema.

## Tus opciones

- Exportar todo: en la web, Ajustes → Exportar datos (CSV o JSON).
- Corregir: puedes recategorizar, excluir o anotar cualquier movimiento, y borrar los que agregaste a mano.
- Dejar de enviar datos: quita el disparador del script en script.google.com y retira su acceso en la configuración de tu cuenta de Google.
- Borrar todo: quien administra la instalación puede eliminar el grupo de recursos de Azure, y con él todos los datos.

¿Dudas? Escríbele a la persona que administra esta instalación.
