# Recuperación de Luny Tales

GitHub conserva código, infraestructura e historial. Google Drive conserva los originales editoriales. Los respaldos técnicos están en el bucket privado versionado `luny-tales-recovery-089534984729` en `us-east-1`, separado de los stacks de producción y Development. CloudFormation conserva el bucket al retirar el stack. Usa SSE-S3, TLS y los cuatro bloqueos de acceso público. Ningún runtime necesita leerlo. El respaldo sobrevive a la pérdida del equipo o del stack de producción y pertenece a la misma cuenta AWS del proyecto.

## Qué recuperar

- `backups/p2/2026-12-02/reader-v2.zip` contiene el paquete exacto de `LunyTalesSK:2`, compatible con el catálogo y los audios firmados de Live.
- `backups/p2/2026-12-02/p2-recovery.tar.gz` contiene configuraciones, paquete y modelos de Alexa, indexador, catálogos Live y Development, 12 MP3 aprobados, imágenes públicas, referencias a Git y versiones Dev 1 y 2 y `$LATEST`. El ZIP P0 y sus configuraciones se conservan como referencia histórica.
- Consultar las versiones y SHA-256 de [los respaldos verificados](CORTE_P2_LIVE.md#cierre-de-protección-y-recuperación). Usar credenciales temporales con acceso al objeto y a su versión exacta. Guardar la descarga en un directorio temporal privado e inspeccionar `SHA256SUMS` dentro del archivo antes de aplicar cambios.

```sh
aws s3api get-object --region us-east-1 --bucket luny-tales-recovery-089534984729 \
  --key "$CLAVE" --version-id "$VERSION_ID" "$DESTINO"
```

## Reversión de Live con audio privado

Conservar el ARN de Alexa. Verificar el catálogo, el rol y el entorno de la versión numerada 2 de `LunyTalesSK`. Tomar un respaldo de la configuración actual. Ensayar primero `UpdateFunctionCode` con `DryRun`. Una identidad autorizada para el objeto de recuperación puede indicar bucket, clave y versión de `reader-v2.zip`. Si se opera con el rol de release acotado, una identidad de lectura del respaldo obtiene el ZIP y verifica su SHA-256, y el rol de release lo usa localmente con `--zip-file`. Ejecutar el cambio sobre la Lambda existente con su `RevisionId`; conservar el rol Live, el bucket privado y `LEGACY_CATALOG_REVISION` de la configuración respaldada cuando la revisión siga presente. Comparar el SHA-256 con la versión 2 y verificar cuento, rango firmado, visuales y CloudWatch. El flujo de recuperación usa P2 y el acceso al audio sigue firmado.

Si el incidente se limita al catálogo, conservar el runtime y restaurar el puntero a una revisión válida con la escritura condicional indicada en la [operación editorial](OPERACION_CATALOGO_P2.md#diagnóstico-y-retención). El ARN original sigue en Virginia. En una reconstrucción del bucket de Ohio, validar la configuración de `infra/live/catalog.yml`, cargar el ZIP respaldado del indexador y los MP3 en los prefijos de publicación. Dejar que el indexador cree las nuevas versiones y el nuevo puntero. Verificar hashes y metadatos y usar la nueva revisión de arranque al restaurar la configuración de Lambda. Los tokens que apuntaban a versiones perdidas del bucket anterior no se pueden reconstruir en el dispositivo.

## Reversión de Development

Usar el código y la configuración de `LunyTalesSK-P1:2` para recuperar el P2 editorial verificado, o la versión 1 cuando la reversión requiera el runtime P1. Dev conserva su propio bucket, los logs y el endpoint de la skill original en etapa Development. La versión 1 usa las copias privadas del prefijo `audio/` del laboratorio. El respaldo contiene la correspondencia entre las claves P0 y los bytes aprobados para recuperarlas si es necesario. Mantener aparte los roles y el OIDC de la rama `p2/catalog-development`.

Las versiones y políticas P0 están disponibles para auditoría en Git y en el respaldo. Las URLs que P0 emitía apuntan a los objetos legados, por lo que la ruta de recuperación de Live usa la versión 2.
