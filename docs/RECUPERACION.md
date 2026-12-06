# Recuperación de Luny Tales

GitHub conserva código, infraestructura, calendario de referencia e historial. Google Drive conserva los originales editoriales. Los respaldos técnicos están versionados y cifrados en el bucket privado `luny-tales-recovery-089534984729` en `us-east-1`. El bucket sobrevive a la pérdida de un equipo o de un stack de aplicación y pertenece a la cuenta AWS del proyecto. CloudFormation conserva el bucket y su política TLS. Los runtimes usan únicamente sus buckets operativos.

## Artefactos y acceso

- Los ZIP exactos de P3 y el estado de su corte están en `backups/p3/2026-12-02/`. Usar los VersionId y hashes de [el corte de P3](CORTE_P3_LIVE.md#respaldos-y-referencias).
- El ZIP vigente con P3-001 está en `backups/p3/2026-12-06-p3-001/reader.zip`. Su versión, hash y referencia numerada están en el [registro de P3-001](CORTE_P3_LIVE.md#correctivo-p3-001).
- El paquete Alexa, los modelos, los visuales y los 12 MP3 aprobados están en el respaldo P2 bajo `backups/p2/2026-12-02/`. Los MP3 trasladados en P3 conservan los mismos bytes. El respaldo P2 también retiene el código, las configuraciones y los catálogos previos para auditoría o reconstrucción. [Versiones y hashes de P2](CORTE_P2_LIVE.md#cierre-de-protección-y-recuperación)
- Usar credenciales temporales autorizadas para leer el objeto y su versión exacta. Descargar en un directorio privado en el equipo desde el que se opera y comprobar SHA-256.

```sh
aws s3api get-object --region us-east-1 --bucket luny-tales-recovery-089534984729 \
  --key "$CLAVE" --version-id "$VERSION_ID" "$DESTINO"
```

## Reversión de código desde P3

1. Mantener el ARN publicado de `LunyTalesSK` y obtener la configuración y el `RevisionId` vigentes. Identificar el lector y el indexador P3 de [la referencia verificada](CORTE_P3_LIVE.md#respaldos-y-referencias). Sus paquetes entienden los manifiestos y los tokens ya emitidos en P2 y P3.
2. En Virginia, ensayar `UpdateFunctionCode` con `DryRun` y la versión S3 exacta de `reader.zip`. Una identidad de lectura también puede bajar el ZIP verificado para que el rol de release lo aplique mediante `--zip-file`. Aplicar al mismo ARN, con el `RevisionId` vigente. Mantener el rol Live, `CATALOG_SCHEMA_MIN=2`, `LEGACY_CATALOG_REVISION`, el bucket privado y las regiones de la referencia.
3. En Ohio, restaurar el ZIP indexador P3 mediante `infra/live/catalog.yml` y su parámetro `IndexerArtifactVersion`. El objeto exacto de despliegue reside en `releases/indexer.zip` del bucket Live. Si hace falta reconstruirlo, usar los mismos bytes del respaldo privado y verificar su hash antes de crear el conjunto de cambios.
4. Contrastar hashes, logs y DLQ. Invocar en SMAPI la etapa Live para probar una sesión nueva y una continuación fijada a una revisión anterior. Verificar la firma por rango y la respuesta de cierre. Las versiones P2 numeradas sirven como referencia previa a la activación de P3. La recuperación posterior al corte usa paquetes P3 y conserva el formato del puntero.

## Reversión del correctivo P3-001

Para revertir únicamente P3-001, verificar el ZIP privado del lector original P3 contra `LunyTalesSK:3` y su hash del [corte original](CORTE_P3_LIVE.md#respaldos-y-referencias). Aplicar ese ZIP por su versión exacta al ARN publicado de `LunyTalesSK` en `us-east-1` con el `RevisionId` vigente. Mantener la configuración, el indexador y S3. Tras `Successful`, comprobar el hash restaurado, una sesión nueva y la continuidad de una sesión P3. Registrar la hora UTC en analytics.

## Reparación de calendario o catálogo

Para revertir un cambio de calendario, volver a cargar por ETag la configuración aprobada sobre el mismo inventario y verificar la revisión recién publicada. Los tokens en curso siguen referenciando el manifiesto que fijaron al iniciar.

Para reparar un puntero, confirmar primero la generación de elegibilidad de la última publicación vigente. Validar un manifiesto, sus permisos y las versiones de audio antes de restaurar el puntero por ETag en una ventana sin escritores. Los candidatos de recuperación para nuevas selecciones de cuento deben compartir la generación confirmada, de modo que no reviertan reclasificaciones ni vuelvan a habilitar cuentos fuera de temporada. Si no es posible confirmar esa generación, mantener el cierre silencioso de cuento y reconstruir una revisión P3 a partir del último inventario editorial autorizado. Luego reconciliar S3 y DLQ. [Contrato de recuperación](CONTRATO_CATALOGO.md#lectura-y-reproducción)

Ante pérdida del bucket de Ohio, reconstruir la infraestructura con `infra/live/catalog.yml` y cargar el ZIP indexador, los audios y el calendario de los respaldos. Validar el inventario y rehacer el manifiesto P3 desde la referencia respaldada usando los mismos IDs y hashes y los nuevos VersionId de S3. Cargar el manifiesto validado y publicar su puntero de forma condicional antes de habilitar el tráfico. Las sesiones que apuntaban a versiones perdidas del bucket anterior no se pueden recuperar en el dispositivo.

## Development

Mantener su bucket, cola, roles OIDC y endpoint independientes, con la rama `p2/catalog-development`. Recuperar el lector ponderado `LunyTalesSK-P1:4` y el indexador `LunyTalesP2Indexer:2` con sus configuraciones verificadas. Aplicar la misma regla de generación al reparar su puntero. La evidencia de validación previa a Live sigue en la [referencia de Development](https://github.com/lunytales/skill-amazon-luny-tales/blob/5b4846ee71d3ba4fdabb9af9321a7a5bdec05708/docs/OPERACION_TEMPORADAS_P3.md).
