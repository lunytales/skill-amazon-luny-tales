# Documentación técnica de Cuentos Luna

Estado efectivo desde P3. El lector Live vigente es `LunyTalesSK:4`, con el [correctivo P3-001](docs/CORTE_P3_LIVE.md#correctivo-p3-001) activado el **6 de diciembre de 2026 a las 16:50:58 UTC**. El [registro del corte original](docs/CORTE_P3_LIVE.md) y los respaldos privados conservan las evidencias del 2 de diciembre.

## Producción

| Componente | Configuración verificada |
| --- | --- |
| Alexa | Cuentos Luna, en estado `live` para `es-ES`, `es-US` y `es-MX`. Certificación aprobada el 28 de abril de 2026. |
| Invocación | `cuentos luna`. Alexa ofrece elegir cuento o música. |
| Lambda | `LunyTalesSK` en `us-east-1`, Node.js 22.x, x86_64, handler `index.handler`, 128 MB y timeout de 3 s. |
| Endpoint | Alexa invoca el mismo ARN sin calificador. La versión Live P3 conserva recuperación compatible con sesiones P2 y P3. Las versiones anteriores documentan las fases previas. |
| S3 | Catálogo Live versionado en `luny-tales-live-catalog-089534984729`, con tres cuentos generales, un cuento navideño y ocho canciones privadas en `us-east-2`. El calendario privado contiene seis temporadas y un peso estacional de 1,5. `luma-tales-audio` conserva los MP3 legados sin acceso público y sirve las imágenes. |
| Indexación | `LunyTalesLiveIndexer` y SQS en `us-east-2`. Un MP3 válido o una edición de calendario válida actualiza el manifiesto de su entorno. |
| CloudWatch | `/aws/lambda/LunyTalesSK`, retención de siete días. |

El modelo usa `ElegirAudioIntent` con el slot `tipo` y el tipo `TIPO_AUDIO`. `cuentos luna` se eligió por su reconocimiento en pruebas con dispositivos. Se manejan Stop, Cancel y Pause con una directiva de detención.

## Reproducción vigente

1. Lambda consulta el catálogo, fija la revisión en el token de la sesión y firma la versión S3 del audio al emitir `Play` o `ENQUEUE`. Alexa descarga el MP3 directamente desde S3.
2. En modo cuento, la skill sortea un cuento elegible con peso 1 para cada general y 1,5 para cada estacional según el calendario. Al final encola una sola canción aleatoria. En modo música, reproduce la playlist activa completa en orden aleatorio sin repetir.
3. Al terminar el flujo, la skill permanece en silencio. Las sesiones en curso conservan su revisión de catálogo y su secuencia cuando cambia el calendario o se reclasifica un cuento.

## Widget y visuales

- El paquete `CuentosLunaWidget` está publicado. Soporta `WIDGET_M` y `WIDGET_XL`.
- El widget envía un evento `Alexa.Presentation.APL.UserEvent` con `PlayStoryIntent` o `PlayMusicIntent` y comienza la reproducción sin saludo ni reprompt.
- AudioPlayer incluye título, subtítulo, portada y fondo para dispositivos compatibles. Las imágenes de reproducción están bajo `visuals/audio/` y las del widget bajo `widgets/` en S3.
- El manifiesto publicado declara AudioPlayer, Data Store, Package Manager y las extensiones necesarias. Se conservan los dos paquetes históricos como referencia.

## Acceso y observabilidad

El catálogo, los manifiestos y los MP3 de Live están en el bucket privado. El runtime solo puede leer el catálogo y las versiones de audio necesarias para firmar cada directiva. Development usa un bucket, una cola, un indexador y una Lambda de Alexa independientes. El bucket legado da acceso anónimo únicamente a imágenes JPEG y PNG en los prefijos de audio y del widget. [Política vigente](infra/live/legacy-visual-policy.json)

Producción usa analytics en modo `cheap` y mantiene desactivado el registro del evento completo. Los eventos de inicio, finalización y fallos de reproducción permiten comprobar la revisión y etapa del flujo según el [resultado del corte](docs/CORTE_P3_LIVE.md). Un inicio de cuento registrado representa la directiva emitida. Los eventos de fin dependen de AudioPlayer.

Usar `2026-12-06T16:50:58Z` como marca de cambio del lector en analytics. El registro del correctivo documenta el intervalo de propagación y las pruebas sintéticas del corte. Desde P3-001, `catalog_unavailable` puede incluir fase y causa sanitizadas. [Evidencia del corte P3-001](docs/CORTE_P3_LIVE.md#correctivo-p3-001)

El dashboard de producto usa `q01` y `q02`. Las consultas `q03`, `q04` y `q05` son diagnósticos puntuales. La disponibilidad de `q05` en el repositorio describe su fuente y permite cargarla bajo demanda.

Consulta [recuperación de producción](docs/RECUPERACION.md) para reconstruir el código y el paquete.
