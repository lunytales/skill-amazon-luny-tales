# Operación de P2 en Development

El flujo y el formato están definidos en el [contrato P2](CONTRATO_CATALOGO_P2.md). La rama `p2/catalog-development` controla el despliegue actual de Development. Su workflow se limita al repositorio y rama autorizados, con sesiones OIDC separadas para desplegar y publicar. Guardar el paquete aprobado de P1 y la versión numerada de `LunyTalesSK-P1` como punto de reversión. La validación física y los respaldos de P1 constan en el [laboratorio](LABORATORIO_P1.md).

## Infraestructura y orden de despliegue

1. Crear `luny-p2-indexer-development` en `us-east-2` con `infra/p2/indexer.yml`. Pasar el bucket existente del laboratorio y el proveedor OIDC. El valor inicial `MaximumAudioBytes` es 128 MiB y se puede ajustar después de medir el tiempo de validación. El indexador calcula duración y SHA-256 con el archivo temporal privado. SQS aplica reintentos y las fallas persistentes llegan a su DLQ.
2. Actualizar `luny-p1-audio-lab` en Ohio con `infra/p1/audio-bucket.yml` y el output `CatalogQueueArn`. Revisar que el change set modifique únicamente el bucket del laboratorio sin reemplazo. El filtro restringe las notificaciones a `publicacion/`.
3. Actualizar `luny-p1-candidate-lab` en `us-east-1` con `infra/p1/candidate.yml`. Revisar que se amplíe únicamente el alcance de lectura del rol de la Lambda candidata a los objetos de catálogo y versiones de audio de Development.
4. El workflow despliega el indexador y ejecuta el lote concurrente cuando cambian el indexador, el esquema compartido o la prueba de aceptación. El lote migra los 11 audios si se trata del primer despliegue. Los cambios del lector actualizan solo `LunyTalesSK-P1`. Si se recrea la cola, configurar `LUNY_P2_QUEUE_URL` con el nuevo output `CatalogQueueUrl`.

El catálogo trabaja sobre el último estado de S3 por clave y protege la publicación del puntero mediante el ETag. Los fallos permanentes se registran con códigos. Los errores de infraestructura y conflictos no resueltos activan reintentos. En CloudWatch, consultar `/aws/lambda/LunyTalesP2Indexer` en Ohio y `/aws/lambda/LunyTalesSK-P1` en Virginia. Las URLs firmadas quedan fuera de la telemetría.

## Evidencia del 2 de diciembre de 2026

- AWS incorporó 20 cuentos concurrentes en 11,7 s y conservó los 11 audios iniciales. Verificó 7 páginas de conciliación, rechazo de un reemplazo inválido, deduplicación, sustitución de versión, baja y reactivación. La descarga anónima devolvió `403` y el rango firmado `206`. La limpieza retiró 21 claves de prueba del catálogo activo. [Ejecución de GitHub Actions](https://github.com/lunytales/skill-amazon-luny-tales/actions/runs/46949410349)
- SMAPI comprobó `Play` y `ENQUEUE` en Development con el `VersionId` firmado y la revisión fijada en el token. El manifiesto y ETag de Live, el código y la política de `LunyTalesSK` y la política del bucket publicado coincidieron con la referencia anterior. El código P1 aprobado quedó publicado como versión `1` de `LunyTalesSK-P1`.
- Se retiraron la skill independiente de P1, su beta y su permiso exclusivo tras comprobar que Development, Live y la recuperación no dependían de ellos. Se conservó la evidencia en el respaldo privado. CloudFormation confirmó que la candidata conserva el permiso de la skill original y los archivos de audio siguen privados.

- La primera publicación editorial fue una carga privada de un MP3, que el indexador incorporó automáticamente a una revisión con cuatro cuentos activos. SMAPI seleccionó el cuento con el intent normal, firmó la versión exacta y S3 respondió `206` al rango firmado y `403` sin firma. CloudWatch registró `story_started` con los mismos ID, revisión y flujo en la candidata. El respaldo privado contiene la evidencia de la carga, catálogo, directiva y logs.

## Publicación y verificación

- Subir un único MP3 a `publicacion/cuentos/` o `publicacion/musica/` en el bucket privado de Development. Una sustitución usa la clave exacta anterior. La baja usa un marcador de borrado. Para una reposición, subir otra vez el MP3.
- Para publicar desde herramientas, ejecutar `node infra/p2/publish-audio.mjs cuento '<archivo.mp3>'` con `AUDIO_BUCKET` y credenciales temporales autorizadas. Usar `musica` para canciones. Un nombre de destino opcional permite reemplazar la clave exacta de una entrada. La herramienta comprueba el estado de la versión cargada y no despliega Lambda.
- Para comprobar exactamente una clave o ID, ejecutar `node infra/p2/probe-audio.mjs '<clave o id>'` con `AUDIO_BUCKET` y una sesión IAM de Development con lectura de catálogo y de la versión. El resultado registra la versión, la directiva y los códigos HTTP. El script no forma parte del ZIP de Alexa.
- Si falta una notificación o se reparó una falla, ejecutar `node infra/p2/reconcile.mjs` con `AUDIO_BUCKET`, `CATALOG_QUEUE_URL`, AWS CLI y una identidad autorizada. La herramienta pagina el inventario, incorpora claves del catálogo activas que hayan desaparecido y encola solicitudes de conciliación. Amazon S3 es la fuente vigente. Revisar y reprocesar la DLQ una vez corregida la causa.

## Recuperación del catálogo

El lector valida el puntero y su revisión actual. Un proceso que ya dispone de un catálogo válido puede usarlo mientras el puntero está indisponible. En frío, la Lambda consulta hasta seis versiones recientes del objeto exacto `catalogo/v1/actual.json` y abre la primera revisión publicada que valide. La lectura principal dispone de 1 s y la recuperación de hasta 1,1 s dentro del límite de 3 s de la Lambda. El rol puede listar versiones solo con el prefijo del puntero y leer versiones únicamente del puntero y los MP3 autorizados.

Una sesión con revisión fijada conserva su revisión. Si no se puede leer esa revisión, o si falla también el historial durante un arranque en frío, la skill cierra en silencio y registra `catalog_unavailable`. El respaldo histórico cubre daños aislados del puntero o de su revisión. Una indisponibilidad completa de S3 o IAM sigue bloqueando la firma o el acceso a los recursos.

Para reparar el puntero, identificar la última revisión publicada válida a partir del historial, validar el manifiesto y sus versiones de audio y guardar el estado previo. Restaurar el puntero con una escritura condicional sobre el ETag actual. Si un marcador de borrado oculta el puntero, verificar ese marcador y usar una creación condicional. Hacer esta operación en una ventana sin escritores concurrentes, luego conciliar S3 y el catálogo, reprocesar la DLQ y verificar el resultado desde Development. La recuperación del lector por sí sola no reanuda las escrituras del indexador.

## Retención y limpieza

- S3 cancela cargas multiparte incompletas de `publicacion/` después de siete días. El versionado conserva los objetos completos, sus marcadores, las versiones del puntero y todos los manifiestos publicados. Los tokens actuales pueden fijar una revisión sin un horizonte de expiración contractual y un reemplazo inválido puede dejar activa una versión anterior del MP3. Una regla general de expiración rompería esas referencias.
- Ejecutar `node infra/p2/retention-inventory.mjs` con `AUDIO_BUCKET` y una sesión autorizada de solo lectura en Development. La herramienta pagina el historial del puntero, valida las revisiones publicadas y comprueba que sigan existiendo los audios activos referenciados. Lista para revisión los manifiestos sin puntero con al menos siete días y los audios no referenciados detrás de un marcador con al menos 30 días. El resultado pierde vigencia cuando continúa la publicación.
- Antes de una purga, comprobar la procedencia de cada objeto y contrastar las referencias con los respaldos y las evidencias. En una ventana autorizada sin cargas, escrituras manuales ni ejecuciones del indexador, esperar a que termine el consumo pendiente y repetir el inventario. Conservar fuera de la purga los objetos con referencias o estado incierto. Eliminar solo por par exacto clave y versión confirmado, conservar los marcadores para evitar resurrecciones y repetir el inventario y la comprobación de reproducción. Una baja editorial usa un marcador. Las versiones publicadas se conservan hasta que exista un límite verificable para sesiones y recuperación.
- El inventario de Development del 2 de diciembre de 2026 comprobó 39 revisiones publicadas y 34 versiones de audio referenciadas. Identificó 10 manifiestos sin puntero dentro del período de gracia y ningún audio sin referencias detrás de un marcador. Se preservó el inventario y no se purgaron versiones.
- Conservar `audio/` para la reversión a P1 y el respaldo de P0 aparte. Los lotes de prueba se retiran de la selección mediante marcadores. Las evidencias y las versiones necesarias para una sesión o recuperación se conservan.

## Reversión de Development

La versión **2** de `LunyTalesSK-P1` conserva el código y la configuración de P2 con los que se validó la primera publicación editorial. Recuperar su ZIP, verificar `CodeSha256` y restaurar ambos en `$LATEST` para revertir solo el cambio del lector en frío. La versión **1** conserva el estado P1 aprobado y sirve para desactivar P2 en Development. Mantener su acceso a `audio/`. Para cualquiera de las dos reversiones, conservar el puntero, manifiestos y versiones de audio, y verificar el endpoint, la invocación y la política de la Lambda de Development. Retirar las notificaciones y el consumo de la cola solo si se decide detener también la indexación.

## Migración de Live y reversión

El [procedimiento de corte P2 a Live](CORTE_P2_LIVE.md) identifica la candidata, la infraestructura privada de producción, las pruebas de etapa y la reversión. El bucket de origen conserva su política durante el corte para servir las imágenes y URLs de sesiones iniciadas en P0.
