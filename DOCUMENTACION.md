# Documentación técnica de Cuentos Luna

Referencia del estado publicado el 30 de noviembre de 2026. La estrategia aprobada para los siguientes cambios está en [decisiones de producto y hoja de ruta](docs/DECISIONES_Y_HOJA_DE_RUTA.md).

## Producción

| Componente | Configuración verificada |
| --- | --- |
| Alexa | Cuentos Luna, en estado `live` para `es-ES`, `es-US` y `es-MX`. Certificación aprobada el 28 de abril de 2026. |
| Invocación | `cuentos luna`. Alexa ofrece elegir cuento o música. |
| Lambda | `LunyTalesSK` en `us-east-1`, Node.js 22.x, x86_64, handler `index.handler`, 128 MB y timeout de 3 s. |
| Endpoint | Alexa invoca el ARN de la función sin calificador. La referencia numerada se conserva para recuperación. |
| S3 | `luma-tales-audio` en `us-east-2`, tres cuentos, ocho canciones y recursos visuales. |
| CloudWatch | `/aws/lambda/LunyTalesSK`, retención de siete días. |

El modelo usa `ElegirAudioIntent` con el slot `tipo` y el tipo `TIPO_AUDIO`. `cuentos luna` se eligió por su reconocimiento en pruebas con dispositivos. Se manejan Stop, Cancel y Pause con una directiva de detención.

## Reproducción vigente

1. Lambda genera una directiva `AudioPlayer.Play` y Alexa descarga el MP3 desde S3.
2. Los eventos posteriores llevan un token base64url que identifica el flujo y la pista. `PlaybackNearlyFinished` permite encolar el siguiente recurso con `expectedPreviousToken`.
3. En modo cuento, se elige un cuento al azar y se encola la canción asociada en código. En modo música, se eligen pistas hasta acumular aproximadamente 20 minutos, evitando repetir la pista inmediatamente anterior.
4. Al terminar el flujo, la skill permanece en silencio.

| ID del cuento | Título | Canción asociada en producción |
| --- | --- | --- |
| `cuento-uno` | ¿Quién vive en la cueva? | `m-1` |
| `cuento-dos` | Donde florecen los deseos | `m-2` |
| `cuento-tres` | Lira y la lluvia de risas | `m-3` |

Las claves de los audios son `cuento-uno.mp3` a `cuento-tres.mp3` y `m-1.mp3` a `m-8.mp3`. Los MP3 respaldados son mono de 24 kHz y 48 kbps. Los arreglos y duraciones de esta versión están en [lambda/index.mjs](lambda/index.mjs).

## Widget y visuales

- El paquete `CuentosLunaWidget` está publicado. Soporta `WIDGET_M` y `WIDGET_XL`.
- El widget envía un evento `Alexa.Presentation.APL.UserEvent` con `PlayStoryIntent` o `PlayMusicIntent` y comienza la reproducción sin saludo ni reprompt.
- AudioPlayer incluye título, subtítulo, portada y fondo para dispositivos compatibles. Las imágenes de reproducción están bajo `visuals/audio/` y las del widget bajo `widgets/` en S3.
- El manifiesto publicado declara AudioPlayer, Data Store, Package Manager y las extensiones necesarias. Se conservan los dos paquetes históricos como referencia.

## Acceso y observabilidad

El estado respaldado permite `GetObject` anónimo para las claves conocidas y deniega el listado anónimo. S3 conserva cifrado SSE-S3 y ACL deshabilitadas. El bucket se respaldó con el versionado deshabilitado. La política de invocación de Lambda vincula Alexa con este identificador de skill.

La producción usa analytics en modo `cheap` y registro del evento completo desactivado. Se conservan `choice_selected`, `story_started`, `story_completed` y `story_song_playback_started`. `choice_selected` distingue voz y widget. Un inicio registrado representa la directiva emitida. Un final registrado representa el evento de fin de AudioPlayer. `PlaybackFailed` se maneja en el código y el filtro actual descarta su evento analítico.

El dashboard de producto usa `q01` y `q02`. Las consultas `q03`, `q04` y `q05` son diagnósticos puntuales. La disponibilidad de `q05` en el repositorio describe su fuente y permite cargarla bajo demanda.

Consulta [recuperación de producción](docs/RECUPERACION_P0.md) para reconstruir el código y el paquete.
