# TRECE VRG ULTIMATE V3

Bot de WhatsApp basado en Baileys. Proyecto no oficial; el uso de automatización no oficial puede incumplir las condiciones de WhatsApp y ocasionar restricciones de la cuenta. Úsalo solo con chats y grupos donde tengas autorización. No lo uses para spam ni mensajes masivos.

## Requisitos
- Node.js 20 o superior.
- Un servicio Node persistente para conservar `auth_info/` y `data/`.
- Variables privadas configuradas en el panel del hosting.

## Configuración
1. Sube los archivos del ZIP a un repositorio privado de GitHub.
2. En Render crea un servicio Web Service desde ese repositorio.
3. Build Command: `npm install`.
4. Start Command: `npm start`.
5. Añade `OWNER_NUMBER` (solo dígitos con código de país), `OWNER_NAME`, `BOT_NAME` y `PREFIX` en Environment.
6. Para IA añade `OPENAI_API_KEY` y opcionalmente `OPENAI_MODEL`.
7. Para música añade `JAMENDO_CLIENT_ID`. `/play` consulta el catálogo Jamendo y solo puede enviar pistas que el servicio permita reproducir/descargar. Sin este ID el comando explica qué falta.
8. Conserva `auth_info/` y `data/` en almacenamiento persistente. No publiques ni compartas `auth_info/`, QR, `.env` ni claves.
9. Mira los logs y escanea el QR desde WhatsApp > Dispositivos vinculados.

## Comandos implementados

**General:** `/menu`, `/ping`, `/info`, `/owner`, `/hora`, `/calc`, `/qr`.

**IA (requiere OPENAI_API_KEY):** `/ia`, `/resumir`, `/traducir`.

**Búsqueda:** `/buscar` usa OpenSearch de Wikipedia.

**Música (requiere JAMENDO_CLIENT_ID):** `/play` envía audio de resultados del catálogo Jamendo.

**Multimedia:** `/sticker` convierte imágenes y videos cortos (hasta 7 segundos) en stickers; la conversión de video depende de FFmpeg incluido.

**Grupos:** `/kick`, `/promote`, `/demote`, `/tagall`, `/antilink on|off`, `/warn`, `/unwarn`, `/reglas`, `/setreglas`, `/infogrupo`, `/bienvenida on|off`. Para acciones de moderación el bot y quien ejecuta el comando deben ser administradores.

**Soporte/propietario:** `/ticket`, `/mistickets`, `/status`, `/estadisticas`.

## Limitaciones importantes
- No hay comandos `/pausa` ni `/reanudar`: WhatsApp recibe un archivo de audio, no una sesión de reproducción controlable.
- No se extrae audio de YouTube ni se eluden anuncios o controles de derechos de autor.
- La IA y el catálogo de música requieren claves propias y pueden tener límites o costes según el proveedor.
- El QR es una credencial de inicio de sesión. Nunca lo publiques ni lo compartas.
- Render puede borrar archivos locales si no hay disco persistente. Sin persistencia, la sesión puede perderse y pedir un QR nuevo.
- La conexión real de WhatsApp depende de Baileys, la cuenta y el hosting; validar sintaxis no equivale a probar una sesión real.

## Comprobar sintaxis
Ejecuta `npm run check`.
