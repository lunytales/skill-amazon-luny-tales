# Decisiones de producto y hoja de ruta

Decisiones aprobadas el 30 de noviembre de 2026. El comportamiento vigente se describe en [documentación técnica](../DOCUMENTACION.md).

## Comportamiento objetivo

- **Invocación permanente.** El nombre `cuentos luna` es inmutable. Las pruebas y despliegues deben preservar el reconocimiento de voz y la estabilidad de Live.
- **Cuento.** Elegir un cuento al azar entre los elegibles en el calendario editorial. Dar peso 1 a cada general y peso configurable, inicialmente 1,5, a cada estacional. Después, elegir y reproducir una sola canción aleatoria del catálogo musical activo. La elección musical es independiente del cuento. Terminar en silencio.
- **Música.** Barajar la playlist activa y reproducirla completa, con cada pista una sola vez por sesión y sin límite de aproximadamente 20 minutos. Terminar en silencio.
- **Cierre permanente.** La terminación normal es silenciosa. Conservar el acceso por voz, el widget y la presentación visual en dispositivos compatibles.

## Publicación

1. Joel puede entregar un MP3 en la ubicación de publicación del bucket.
2. Joel puede delegar a Codex la preparación del archivo, la carga y la comprobación de su incorporación.
3. Ambas modalidades usan el mismo flujo de validación e indexación. Un archivo válido queda disponible para selección aleatoria por la skill. La publicación funciona aunque Codex esté desconectado.

El contrato debe permitir publicar con un solo archivo, sin editar el código, el manifiesto o asociaciones entre pistas. El [contrato del catálogo](CONTRATO_CATALOGO.md) define los metadatos que se derivan de los bytes y de la clave S3. Las entradas requieren IDs estables, revisiones identificables, validación y una ruta de recuperación.

## Escalabilidad y aceptación de P2

- El catálogo es la fuente de los IDs y recursos activos. Eliminar las listas, los rangos de IDs y los límites derivados del inventario inicial. Catálogo, selección, reproducción y analytics deben aceptar IDs nuevos y funcionar con cualquier cantidad de recursos activos, incluido un catálogo vacío.
- Admitir cargas simultáneas de decenas de MP3 y preservar las entradas existentes. Procesar de forma idempotente las notificaciones duplicadas o fuera de orden, y prever cómo reconciliar objetos y registros tras fallos parciales. Si la reconciliación lista objetos mediante `ListObjectsV2`, debe seguir el cursor de S3 para cubrir todas las páginas de hasta 1.000 claves. [Eventos de S3](https://docs.aws.amazon.com/AmazonS3/latest/userguide/notification-how-to-event-types-and-destinations.html) · [Paginación de S3](https://docs.aws.amazon.com/AmazonS3/latest/API/API_ListObjectsV2.html)
- Mantener cada token de AudioPlayer dentro del límite de 1.024 caracteres con playlists de cualquier tamaño admitido. La sesión debe poder recorrer toda la playlist activa sin repeticiones, aunque el catálogo crezca. Validar el encadenamiento y el tamaño del token con una playlist más grande que la actual. [Referencia de AudioPlayer](https://developer.amazon.com/en-US/docs/alexa/custom-skills/audioplayer-interface-reference.html)
- **Criterio de aceptación.** Subir 20 cuentos válidos en una sola carga concurrente y comprobar que aparecen los 20 exactamente una vez, quedan disponibles para selección y se identifican correctamente en analytics. Verificar que se conservan las entradas previas y que reprocesar eventos del lote no crea duplicados ni revierte revisiones. La prueba debe completarse sin editar código o manifiestos ni desplegar Lambda.

## Orden de ejecución

| Fase | Alcance |
| --- | --- |
| P0 | Consolidar en Git lo publicado, respaldar recursos y configuración y probar la recuperación. |
| P1 | Probar entrega temporal, proteger los MP3 y observar fallos de reproducción. P2 usa firmas de S3 tras validar la reproducción. CloudFront con OAC y URLs firmadas sigue como alternativa. |
| P2 | Incorporar MP3 válidos mediante un catálogo independiente de la skill y aplicar el comportamiento objetivo. El corte a Live quedó aplicado el 2 de diciembre de 2026. [Evidencias históricas](CORTE_P2_LIVE.md) |
| P3 | Incorporar temporadas y ponderación por cuento con un calendario versionado en S3. [Corte a Live](CORTE_P3_LIVE.md) |

El diseño conserva Lambda de Alexa en `us-east-1` y S3 en `us-east-2`. El indexador del catálogo opera en Ohio como una Lambda independiente. Cualquier cambio de región requiere justificación y validación específicas.

Diseñar con mínimo privilegio, costos bajos e infraestructura como código proporcional. Mantener separadas las responsabilidades de publicación, selección y reproducción. La arquitectura podrá admitir nuevas reglas de selección cuando exista necesidad de producto.

## Decisiones que siguen abiertas

Priorizar contenido y observar la repetición percibida. Si la evidencia lo justifica, evaluar primero excluir el último cuento y medir el resultado antes de adoptar una rotación más compleja. Una futura memoria de escucha distinguiría el hogar de una persona y requeriría revisar qué datos se conservan y por cuánto tiempo. La necesidad de una base de datos se determina por las métricas de latencia, tamaño o contención, sin umbrales fijos de cantidad de cuentos.

## Limpieza de pruebas y recuperación

- Toda prueba debe tener un procedimiento de limpieza que identifique los recursos que crea o modifica, la evidencia que debe conservarse y cómo revertir la prueba si falla.
- Revisar skills e invitaciones beta, funciones Lambda, buckets y objetos, roles IAM y políticas, stacks, workflows y archivos temporales. Antes de eliminar un recurso, verificar que producción, Development y los mecanismos de recuperación carecen de dependencias sobre él. Conservar la infraestructura en uso, los respaldos y las evidencias relevantes.
- La skill independiente de prueba P1 se retiró tras validar Development en la skill original. Las evidencias históricas de P1 y su documentación se encuentran en el tag `p2-live-2026-12-02`. Las versiones de recuperación y el catálogo de Development siguen disponibles.
