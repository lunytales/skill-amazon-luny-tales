# Operación de P2 en Development

El flujo y el formato están definidos en el [contrato P2](CONTRATO_CATALOGO_P2.md). La rama `p2/catalog-development` controla el despliegue actual de Development. Su workflow se limita al repositorio y rama autorizados, con sesiones OIDC separadas para desplegar y publicar. Guardar el paquete aprobado de P1 y la versión numerada de `LunyTalesSK-P1` como punto de reversión. La validación física y los respaldos de P1 constan en el [laboratorio](LABORATORIO_P1.md).

## Infraestructura y orden de despliegue

1. Crear `luny-p2-indexer-development` en `us-east-2` con `infra/p2/indexer.yml`. Pasar el bucket existente del laboratorio y el proveedor OIDC. El valor inicial `MaximumAudioBytes` es 128 MiB y se puede ajustar después de medir el tiempo de validación. El indexador calcula duración y SHA-256 con el archivo temporal privado. SQS aplica reintentos y las fallas persistentes llegan a su DLQ.
2. Actualizar `luny-p1-audio-lab` en Ohio con `infra/p1/audio-bucket.yml` y el output `CatalogQueueArn`. Revisar que el change set modifique únicamente el bucket del laboratorio sin reemplazo. El filtro restringe las notificaciones a `publicacion/`.
3. Actualizar `luny-p1-candidate-lab` en `us-east-1` con `infra/p1/candidate.yml`. Revisar que se amplíe únicamente el alcance de lectura del rol de la Lambda candidata a los objetos de catálogo y versiones de audio de Development.
4. El workflow instala el código indexador, migra los 11 audios de P1 si se trata del primer despliegue y ejecuta una carga concurrente. Actualiza `LunyTalesSK-P1` solo cuando el catálogo y la limpieza lógica del lote hayan pasado. Si se recrea la cola, configurar `LUNY_P2_QUEUE_URL` con el nuevo output `CatalogQueueUrl` antes del siguiente workflow.

El catálogo trabaja sobre el último estado de S3 por clave y protege la publicación del puntero mediante el ETag. Los fallos permanentes se registran con códigos. Los errores de infraestructura y conflictos no resueltos activan reintentos. En CloudWatch, consultar `/aws/lambda/LunyTalesP2Indexer` en Ohio y `/aws/lambda/LunyTalesSK-P1` en Virginia. Las URLs firmadas quedan fuera de la telemetría.

## Evidencia del 2 de diciembre de 2026

- AWS incorporó 20 cuentos concurrentes en 11,7 s y conservó los 11 audios iniciales. Verificó 7 páginas de conciliación, rechazo de un reemplazo inválido, deduplicación, sustitución de versión, baja y reactivación. La descarga anónima devolvió `403` y el rango firmado `206`. La limpieza retiró 21 claves de prueba del catálogo activo. [Ejecución de GitHub Actions](https://github.com/lunytales/skill-amazon-luny-tales/actions/runs/46949410349)
- SMAPI comprobó `Play` y `ENQUEUE` en Development con el `VersionId` firmado y la revisión fijada en el token. El manifiesto y ETag de Live, el código y la política de `LunyTalesSK` y la política del bucket publicado coincidieron con la referencia anterior. El código P1 aprobado quedó publicado como versión `1` de `LunyTalesSK-P1`.
- Se retiraron la skill independiente de P1, su beta y su permiso exclusivo tras comprobar que Development, Live y la recuperación no dependían de ellos. Se conservó la evidencia en el respaldo privado. CloudFormation confirmó que la candidata conserva el permiso de la skill original y los archivos de audio siguen privados.

## Publicación y verificación

- Subir un único MP3 a `publicacion/cuentos/` o `publicacion/musica/` en el bucket privado de Development. Una sustitución usa la clave exacta anterior. La baja usa un marcador de borrado. Para una reposición, subir otra vez el MP3.
- Para publicar desde herramientas, ejecutar `node infra/p2/publish-audio.mjs cuento '<archivo.mp3>'` con `AUDIO_BUCKET` y credenciales temporales autorizadas. Usar `musica` para canciones. Un nombre de destino opcional permite reemplazar la clave exacta de una entrada. La herramienta comprueba el estado de la versión cargada y no despliega Lambda.
- Para comprobar exactamente una clave o ID, ejecutar `node infra/p2/probe-audio.mjs '<clave o id>'` con `AUDIO_BUCKET` y una sesión IAM de Development con lectura de catálogo y de la versión. El resultado registra la versión, la directiva y los códigos HTTP. El script no forma parte del ZIP de Alexa.
- Si falta una notificación o se reparó una falla, ejecutar `node infra/p2/reconcile.mjs` con `AUDIO_BUCKET`, `CATALOG_QUEUE_URL`, AWS CLI y una identidad autorizada. La herramienta pagina el inventario, incorpora claves del catálogo activas que hayan desaparecido y encola solicitudes de conciliación. Amazon S3 es la fuente vigente. Revisar y reprocesar la DLQ una vez corregida la causa.

## Reversión y limpieza

Para revertir P2, recuperar el código y la configuración de la versión numerada P1 de `LunyTalesSK-P1` y dejarlos activos en la misma función que usa Development. Mantener disponible `audio/` para ese respaldo. Después, comprobar los endpoints de Development y Live y comparar la Lambda publicada con P0. El endpoint publicado queda en `LunyTalesSK`.

El workflow retira los lotes de prueba con marcadores de borrado y espera a que queden inactivos antes de desplegar la skill. Conserva la evidencia del lote. Antes de purgar versiones o manifiestos, verificar cuáles usan el catálogo, sesiones abiertas y respaldos. Para retirar la indexación, retirar primero las notificaciones del bucket y el consumo de la cola. Conservar el versionado y los objetos necesarios para recuperación. Solo retirar la skill independiente de laboratorio y sus permisos exclusivos cuando se hayan verificado las dependencias documentadas en P1.
