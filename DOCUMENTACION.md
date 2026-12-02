# Documentación técnica de Cuentos Luna

Estado efectivo desde el corte P2 del 2 de diciembre de 2026. La referencia anterior está en el tag `p0-production-2026-11-30`. El [cierre del corte](docs/CORTE_P2_LIVE.md) conserva las evidencias y el procedimiento de reversión.

## Producción

| Componente | Configuración verificada |
| --- | --- |
| Alexa | Cuentos Luna, en estado `live` para `es-ES`, `es-US` y `es-MX`. Certificación aprobada el 28 de abril de 2026. |
| Invocación | `cuentos luna`. Alexa ofrece elegir cuento o música. |
| Lambda | `LunyTalesSK` en `us-east-1`, Node.js 22.x, x86_64, handler `index.handler`, 128 MB y timeout de 3 s. |
| Endpoint | Alexa invoca el mismo ARN sin calificador. La versión 2 conserva P2 como punto de recuperación con audio privado. La versión 1 conserva P0 para referencia histórica. |
| S3 | Catálogo Live versionado en `luny-tales-live-catalog-089534984729`, con cuatro cuentos y ocho canciones privadas en `us-east-2`. `luma-tales-audio` conserva los MP3 legados sin acceso público y sirve las imágenes. |
| Indexación | `LunyTalesLiveIndexer` y SQS en `us-east-2`. Un MP3 válido bajo `publicacion/cuentos/` o `publicacion/musica/` actualiza el catálogo. |
| CloudWatch | `/aws/lambda/LunyTalesSK`, retención de siete días. |

El modelo usa `ElegirAudioIntent` con el slot `tipo` y el tipo `TIPO_AUDIO`. `cuentos luna` se eligió por su reconocimiento en pruebas con dispositivos. Se manejan Stop, Cancel y Pause con una directiva de detención.

## Reproducción vigente

1. Lambda consulta el catálogo, fija la revisión en el token de la sesión y firma la versión S3 del audio al emitir `Play` o `ENQUEUE`. Alexa descarga el MP3 directamente desde S3.
2. En modo cuento, la skill elige un cuento y al final encola una única canción aleatoria. En modo música, reproduce la playlist activa completa en orden aleatorio sin repetir.
3. Al terminar el flujo, la skill permanece en silencio. Durante el corte, P2 conserva la canción de cierre o el tiempo restante de los tokens P0 mediante firmas del catálogo de Live.

## Widget y visuales

- El paquete `CuentosLunaWidget` está publicado. Soporta `WIDGET_M` y `WIDGET_XL`.
- El widget envía un evento `Alexa.Presentation.APL.UserEvent` con `PlayStoryIntent` o `PlayMusicIntent` y comienza la reproducción sin saludo ni reprompt.
- AudioPlayer incluye título, subtítulo, portada y fondo para dispositivos compatibles. Las imágenes de reproducción están bajo `visuals/audio/` y las del widget bajo `widgets/` en S3.
- El manifiesto publicado declara AudioPlayer, Data Store, Package Manager y las extensiones necesarias. Se conservan los dos paquetes históricos como referencia.

## Acceso y observabilidad

El catálogo, los manifiestos y los MP3 de Live están en el bucket privado. El runtime solo puede leer el catálogo y las versiones de audio necesarias para firmar cada directiva. Development usa un bucket, una cola, un indexador y una Lambda de Alexa independientes. El bucket legado da acceso anónimo únicamente a imágenes JPEG y PNG en los prefijos de audio y del widget. [Política vigente](infra/live/legacy-visual-policy.json)

Producción usa analytics en modo `cheap` y mantiene desactivado el registro del evento completo. Los eventos de inicio, finalización y fallos de reproducción permiten comprobar la revisión y etapa del flujo según el [resultado del corte](docs/CORTE_P2_LIVE.md). Un inicio de cuento registrado representa la directiva emitida. Los eventos de fin dependen de AudioPlayer.

El dashboard de producto usa `q01` y `q02`. Las consultas `q03`, `q04` y `q05` son diagnósticos puntuales. La disponibilidad de `q05` en el repositorio describe su fuente y permite cargarla bajo demanda.

Consulta [recuperación de producción](docs/RECUPERACION.md) para reconstruir el código y el paquete.
