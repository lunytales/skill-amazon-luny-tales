# Decisiones de producto y hoja de ruta

Decisiones aprobadas el 30 de noviembre de 2026. El comportamiento consolidado en P0 se describe en [documentación técnica](../DOCUMENTACION.md).

## Comportamiento objetivo

- **Invocación permanente.** El nombre `cuentos luna` es inmutable. Las pruebas y despliegues deben preservar el reconocimiento de voz y la estabilidad de Live.
- **Cuento.** Elegir un cuento aleatorio del catálogo activo. Después, elegir y reproducir una sola canción aleatoria del catálogo musical activo. La elección musical es independiente del cuento. Terminar en silencio.
- **Música.** Barajar la playlist activa y reproducirla completa, con cada pista una sola vez por sesión y sin límite de aproximadamente 20 minutos. Terminar en silencio.
- **Cierre permanente.** La terminación normal es silenciosa. Conservar el acceso por voz, el widget y la presentación visual en dispositivos compatibles.

## Publicación

1. Joel puede entregar un MP3 en la ubicación de publicación del bucket.
2. Joel puede delegar a Codex la preparación del archivo, la carga y la comprobación de su incorporación.
3. Ambas modalidades usan el mismo flujo de validación e indexación. Un archivo válido queda disponible para selección aleatoria por la skill. La publicación funciona aunque Codex esté desconectado.

El contrato debe permitir publicar con un solo archivo, sin editar el código, el manifiesto o asociaciones entre pistas. El diseño de P2 definirá cómo llevar los metadatos en el MP3 o derivarlos de su ubicación de manera inequívoca. Las entradas requieren IDs estables, revisiones identificables, validación y una ruta de recuperación.

## Escalabilidad y aceptación de P2

- El catálogo es la fuente de los IDs y recursos activos. Eliminar las listas, los rangos de IDs y los límites derivados del inventario inicial. Catálogo, selección, reproducción y analytics deben aceptar IDs nuevos y funcionar con cualquier cantidad de recursos activos, incluido un catálogo vacío.
- Admitir cargas simultáneas de decenas de MP3 y preservar las entradas existentes. Procesar de forma idempotente las notificaciones duplicadas o fuera de orden, y prever cómo reconciliar objetos y registros tras fallos parciales. Si la reconciliación lista objetos mediante `ListObjectsV2`, debe seguir el cursor de S3 para cubrir todas las páginas de hasta 1.000 claves. [Eventos de S3](https://docs.aws.amazon.com/AmazonS3/latest/userguide/notification-how-to-event-types-and-destinations.html) · [Paginación de S3](https://docs.aws.amazon.com/AmazonS3/latest/API/API_ListObjectsV2.html)
- Mantener cada token de AudioPlayer dentro del límite de 1.024 caracteres con playlists de cualquier tamaño admitido. La sesión debe poder recorrer toda la playlist activa sin repeticiones, aunque el catálogo crezca. Validar el encadenamiento y el tamaño del token con una playlist más grande que la actual. [Referencia de AudioPlayer](https://developer.amazon.com/en-US/docs/alexa/custom-skills/audioplayer-interface-reference.html)
- **Criterio de aceptación.** Subir 20 cuentos válidos en una sola carga concurrente y comprobar que aparecen los 20 exactamente una vez, quedan disponibles para selección y se identifican correctamente en analytics. Verificar que se conservan las entradas previas y que reprocesar eventos del lote no crea duplicados ni revierte revisiones. La prueba debe completarse sin editar código o manifiestos ni desplegar Lambda.

## Orden de ejecución

| Fase | Alcance |
| --- | --- |
| P0 | Consolidar en Git lo publicado, respaldar recursos y configuración y probar la recuperación. |
| P1 | Probar entrega temporal, proteger los MP3 y observar fallos de reproducción. Las firmas de S3 se evaluarán primero. CloudFront con OAC y URLs firmadas sigue como alternativa. |
| P2 | Incorporar MP3 válidos mediante un catálogo independiente de la skill y aplicar el comportamiento objetivo. El [contrato técnico de P2](CONTRATO_CATALOGO_P2.md) define el catálogo. El corte a Live quedó aplicado el 2 de diciembre de 2026. [Estado y reversión](CORTE_P2_LIVE.md) |

El diseño conserva Lambda de Alexa en `us-east-1` y S3 en `us-east-2`. El indexador del catálogo opera en Ohio como una Lambda independiente. Cualquier cambio de región requiere justificación y validación específicas.

Diseñar con mínimo privilegio, costos bajos e infraestructura como código proporcional. Mantener separadas las responsabilidades de publicación, selección y reproducción. La arquitectura podrá admitir nuevas reglas de selección cuando exista necesidad de producto.

El [plan de catálogo y rotación](../PLAN_FUTURO_CATALOGO_DINAMICO_Y_ROTACION.md) se conserva como registro histórico. La automatización se prioriza con el tamaño actual del catálogo.

## Limpieza de pruebas y recuperación

- Toda prueba debe tener un procedimiento de limpieza que identifique los recursos que crea o modifica, la evidencia que debe conservarse y cómo revertir la prueba si falla.
- Revisar skills e invitaciones beta, funciones Lambda, buckets y objetos, roles IAM y políticas, stacks, workflows y archivos temporales. Antes de eliminar un recurso, verificar que producción, Development y los mecanismos de recuperación carecen de dependencias sobre él. Conservar la infraestructura en uso, los respaldos y las evidencias relevantes.
- Completar y verificar las pruebas en Development de Cuentos Luna antes de retirar la skill independiente `Cuentos Luna P1 Prueba`. Retirar entonces sus recursos exclusivos confirmados, documentar los cambios, y volver a comprobar los endpoints y permisos que se conservan. [Laboratorio P1](LABORATORIO_P1.md)
