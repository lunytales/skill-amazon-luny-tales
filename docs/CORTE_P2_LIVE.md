# Corte de P2 a Live

El corte P2 se aplicó el 2 de diciembre de 2026 a las 3:04 p. m., hora de Honduras. Conservó el ARN de Alexa de `LunyTalesSK` en Virginia, la invocación «cuentos luna», los modelos es-US, es-MX y es-ES, el widget y su material visual. El indexador, SQS y S3 quedan en Ohio.

## Estado efectivo de producción

- `LunyTalesSK` en `us-east-1` sirve P2 desde `$LATEST`. La versión numerada **2** conserva el despliegue con SHA-256 de Lambda `0aceMN08grMQCVevJVlGP4zK5jMd5l8LrGGubL7UGy8=`. El ARN publicado y la política de invocación de Alexa se conservaron. La versión **1** sigue disponible para consultar el código P0.
- El stack `luny-p2-catalog-live` en `us-east-2` opera el bucket privado `luny-tales-live-catalog-089534984729` y el indexador `LunyTalesLiveIndexer`. Su ZIP permanece en `releases/indexer.zip` con `VersionId` `5C0jBZJXwXnAfl2DgIypfbaE5IOgDaRr`. La revisión inicial de Live es `14b95526-1274-4b2b-b689-7b05d4e0a2df` y contiene cuatro cuentos y ocho canciones. El inventario, los metadatos y el SHA-256 de cada MP3 coinciden con la aprobación editorial.
- S3 denegó 14 lecturas anónimas correspondientes a los 12 MP3, el puntero y el manifiesto. La DLQ quedó vacía. Las 15 comprobaciones de IAM confirmaron los límites de acceso entre entornos y de `PassRole`.
- SMAPI comprobó el ARN Live, la continuidad de un cuento y una secuencia musical iniciados en P0, el cierre de cuento con canción, la reproducción de ocho pistas distintas, el silencio final y la directiva del widget. Los rangos firmados respondieron `206`, los anónimos `403` y cinco imágenes publicadas respondieron `200`. CloudWatch registró los tres flujos en Live, con cero flujos cruzados hacia Development y cero `playback_failed`, `catalog_unavailable`, timeouts o salidas del runtime en la ventana verificada. La habilitación de la cuenta de pruebas se devolvió a Development.
- Se verificaron en AWS los ensayos de despliegue y reversión sin escrituras a Lambda y se preservaron los ZIP y el entorno P0 en el respaldo privado. Tras verificar el corte se eliminó el bucket temporal de Virginia con los dos ZIP preparados para el cambio. El ZIP versionado del indexador y los respaldos se conservan para recuperación.

El [PR #4](https://github.com/lunytales/skill-amazon-luny-tales/pull/4) consolidó el estado efectivo sobre `main`. Las etiquetas `p2-live-rc1-2026-12-02` y `p2-live-2026-12-02` identifican la candidata y la publicación. La revisión editorial de origen fue `1861e823-89fb-4cbf-9912-412c082475ff` de Development. El alcance operativo está en [publicación](OPERACION_CATALOGO_P2.md) y [recuperación](RECUPERACION.md).

## Reproducibilidad de la referencia

En un clon limpio, hacer checkout de `p2-live-rc1-2026-12-02`. Con Node.js 22 o posterior, ejecutar `npm ci --prefix lambda --ignore-scripts`, `npm ci --prefix lambda/indexer --ignore-scripts` y `npm test --prefix lambda`. El lector se empaqueta desde `lambda/` con los archivos `*.mjs`, `package.json`, `package-lock.json` y `node_modules/`. El indexador se empaqueta desde el mismo directorio con `catalog-schema.mjs`, `indexer/*.mjs`, `indexer/seed.json` e `indexer/node_modules/`.

El ensayo del 2 de diciembre de 2026 encontró 3.439 archivos del ZIP lector y 3.832 del indexador con exactamente los mismos nombres y bytes que el clon limpio. Pasaron las 15 pruebas. Los ZIP aprobados se conservan con sus hashes de archivo para reproducir el paquete exacto utilizado en AWS, incluidos los metadatos del contenedor ZIP.

## Separación y alcance del corte

Live y Development tienen buckets, colas, grupos de logs y roles independientes. El indexador genera cada revisión desde los MP3 del entorno. En Live, la única vía de reproducción de los MP3 del catálogo usa las firmas de S3 del runtime. La indexadora vive en Ohio y Alexa conserva su Lambda en Virginia. [Infraestructura de Live](../infra/live/catalog.yml)

La actualización operó sobre el backend AWS ya certificado. El manifiesto de Alexa, los modelos, la ficha y el widget conservaron su configuración. La prueba del widget verificó su evento y directiva mediante SMAPI. [Etapas de prueba de Alexa](https://developer.amazon.com/en-US/docs/alexa/devconsole/test-your-skill.html) · [Certificación de skills de Alexa](https://developer.amazon.com/en-US/docs/alexa/devconsole/test-and-submit-your-skill.html)

El propietario aprobó usar el AWS MCP existente para el corte y el cierre. MFA de root permanece activo y la cuenta tiene cero claves de acceso de root. La identidad operativa queda [pendiente de validación en una sesión real](OPERACION_AWS_P0_1.md).

## Cierre de protección y recuperación

- CloudWatch cubrió las tres horas anteriores al corte y los 30 minutos siguientes. Las únicas aperturas P0 observadas fueron las pruebas SMAPI identificadas de las 2:47 p. m. Se superó la ventana de reproducción continua legada, de menos de 24 minutos. Los flujos posteriores observados usaron la revisión P2. CloudWatch no permite observar streams pausados en un dispositivo o reconectados fuera de esa ventana.
- Se sustituyó el permiso global de lectura de `luma-tales-audio` por la [política de imágenes](../infra/live/legacy-visual-policy.json). Las 11 lecturas anónimas de MP3 devolvieron `403` y las 11 imágenes devolvieron `200`. Se conservó la propiedad de objetos administrada por el bucket y se verificó la ausencia de una distribución CloudFront con ese origen.
- Después de retirar el permiso público, la versión numerada `LunyTalesSK:2` procesó un token P0 y encoló la pista desde la revisión Live `14b95526-1274-4b2b-b689-7b05d4e0a2df`. El GET por rango firmado devolvió `206`. El código y los roles de ejecución de Live y Development conservaron sus hashes y configuraciones verificadas.
- El [stack de respaldo](../infra/live/recovery.yml) mantiene copias técnicas privadas y versionadas en `luny-tales-recovery-089534984729` (`us-east-1`). Ambos objetos se volvieron a descargar por su versión exacta, se validaron sus hashes y se comprobó su denegación anónima. Se comprobaron los hashes internos del inventario de respaldo. Un `DryRun` de Lambda aceptó el ZIP lector versionado. [Procedimiento de recuperación](RECUPERACION.md)

| Objeto en `backups/p2/2026-12-02/` | VersionId | SHA-256 |
| --- | --- | --- |
| `p2-recovery.tar.gz` | `.jI2X78bHyvL6G6LRIvCfcq8XbcT3tpB` | `8bdb90d4691f04b5f583aabf3372ac65570aa1403ebdefb5b33653b7f0387f6e` |
| `reader-v2.zip` | `FSZ2YRkfZzGhh79huSCe_6YXuuZdUCUO` | `d1a71e30dd3c82b3100957af2559463f8ccae6331de65f0bac61ae6cbed41b2f` |

CloudWatch conservó ambos widgets del dashboard. La consulta de finalización usa el ID emitido por cada flujo y obtuvo los mismos totales en la comparación de cierre, con tres inicios y una finalización. El informe histórico usa los alias de los manifiestos y recalcula los porcentajes a partir de los conteos. Se retiraron 13 consultas guardadas obsoletas y se conservaron las definiciones anteriores en el respaldo. [Consultas vigentes](../analytics/cloudwatch/README.md)

CloudFormation retiró `LunyTalesP1Deploy`, `LunyTalesP1Ops` y `LunyTalesP1Publisher` después de verificar que ninguna versión de Lambda los usa y que sus workflows habían concluido. Se retiraron los workflows y las ramas antiguas de P0, P1 y preparación de Live después de comprobar sus referencias en Git. Se conservaron `main`, la rama OIDC `p2/catalog-development` y las etiquetas de recuperación. La skill independiente de prueba ya había sido retirada. Las versiones de Lambda y los objetos que siguen siendo necesarios para recuperación permanecen disponibles.
