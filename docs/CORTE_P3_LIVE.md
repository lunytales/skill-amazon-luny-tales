# Corte de P3 a Live

P3 se activó el 2 de diciembre de 2026 a las 4:42 p. m., hora de Honduras. La invocación «cuentos luna», los modelos es-US, es-MX y es-ES, el widget y el ARN publicado `arn:aws:lambda:us-east-1:089534984729:function:LunyTalesSK` se conservaron. La Lambda de Alexa sigue en Virginia y S3, SQS y el indexador en Ohio.

## Catálogo y seguridad

- Un único cambio condicional del puntero activó la revisión `f91a66b9-64d3-4cac-ad4c-54a5f897d99e`. Sus 12 entradas activas conservaron IDs, alias y SHA-256. Los tres cuentos originales pasaron a `generales/` y «Un regalo de otro mundo» a `navidad/`. Las ocho versiones de música permanecieron iguales.
- El calendario aprobado quedó en la versión S3 `QNUaIi8yIbhrDImQC0ub2u9xxdhf440a`, con seis temporadas, hora de Honduras y peso estacional 1,5. Con el manifiesto real se verificaron los dos lados del umbral de 66,7 % y la exclusión de Navidad al cierre. El puntero quedó versionado como `3Pr5k.ouHpQai7jdG8r04ELHjpZPiXVC` y el manifiesto como `mB4W349633aFeEvBtROiTGZShBnhBLKC`.
- CloudFormation actualizó el indexador y dos políticas IAM en sitio. Las políticas otorgan al indexador lectura de la clave exacta del calendario y al rol de release edición de esa clave. Nueve comprobaciones de IAM confirmaron la separación del publicador, el lector, el indexador y Development. Se conservaron los bloqueos de acceso público. Los dos entornos mantienen sus propias funciones, buckets, roles y colas.
- Se ocultaron las cuatro claves planas trasladadas con marcadores de borrado. Se comprobó que sus versiones exactas siguen disponibles para las sesiones P2 y la recuperación. El índice mantuvo la misma revisión tras recibir esos eventos. La cola de eventos y la DLQ quedaron vacías y el indexador no registró `catalog_retry`.

## Validación de Alexa y CloudWatch

| Comprobación | Resultado |
| --- | --- |
| Continuidad de P2 | SMAPI capturó un token de cuento y otro de música antes del corte. Ambos encolaron desde su revisión P2 y conservaron la secuencia y el token previo esperado. |
| Experiencia Live P3 | SMAPI confirmó el ARN Live, la apertura y el cuento por voz, la canción de cierre y el silencio final. El modo música emitió pistas distintas en los dos primeros pasos. El widget seleccionó «Un regalo de otro mundo» y emitió la directiva en silencio. |
| Seguridad de audio y visuales | El audio firmado devolvió HTTP `206` por rango, el mismo acceso anónimo devolvió `403` y la portada del widget devolvió `200`. |
| Analytics | CloudWatch correlacionó 8 eventos con 5 flujos de la prueba en Live. Conservó los IDs de ambos cuentos. En la ventana observada hubo cero errores de reproducción o ejecución y cero eventos de la revisión P3 de Live en Development. |
| Reversión compatible | La versión numerada del lector continuó un token P2 y uno P3. El ensayo `DryRun` del ZIP privado pasó después del corte. El indexador numerado respondió a la invocación de control. Estas pruebas conservaron el ARN publicado. |

## Respaldos y referencias

La referencia Git es `p3-live-2026-12-02`. Los ZIP desplegados son exactamente los paquetes ponderados aprobados en Development para el código `5b4846e`. El lector queda en `LunyTalesSK:3` y el indexador en `LunyTalesLiveIndexer:1`. Se verificaron los SHA-256 con los paquetes recuperados de sus versiones AWS. El lector conserva `CATALOG_SCHEMA_MIN=2` y las demás variables previas. [PR #6](https://github.com/lunytales/skill-amazon-luny-tales/pull/6) · [Procedimiento operativo](RECUPERACION.md)

Los siguientes objetos están en el bucket privado `luny-tales-recovery-089534984729`, en `us-east-1`, bajo `backups/p3/2026-12-02/`.

| Objeto | VersionId | SHA-256 |
| --- | --- | --- |
| `reader.zip` | `tnfhgjnD0Fce5.829S6NH50uo79JmCKH` | `1e3df6cc4fa417232fe6e500ced0719e0bedf5c906b44ff00c6806ad8d8fa4e3` |
| `indexer.zip` | `T80NnnxsJlAFfGxU6lqRw8XWxGJ8UJ63` | `596b85c65f5d3f28223bbadc7f1e86ad6be8908e62ae36999971b4b1f50160c1` |
| `state.json` | `xkrULzwWJfd27rUCB1BfgSxUiXdes0zC` | `47a997a0980a5a137889c3bcee49c2c7416d9b71c52fad426e3d5ca24879538e` |

Se recuperaron las tres versiones y se verificaron sus hashes. El lector y el indexador rechazaron la lectura anónima. El estado incluye configuración, manifiestos P2 y P3, mapa de traslados y evidencias sanitizadas. En Ohio, CloudFormation usa `releases/indexer.zip` con `VersionId` `44O.O.EFIlEdUXHhoJORXMoi7f4D85zF`. El respaldo de P2 conserva el paquete Alexa y los mismos bytes de audio e imágenes. [Respaldo de P2](CORTE_P2_LIVE.md#cierre-de-protección-y-recuperación)

## Reproducibilidad

Desde un clon autorizado, seleccionar la etiqueta `p3-live-2026-12-02`. Con Node.js 22 y `zip`, ejecutar `npm ci --prefix lambda --ignore-scripts` y `npm ci --prefix lambda/indexer --ignore-scripts`. Desde `lambda/`, empaquetar el lector con `*.mjs`, `package.json`, `package-lock.json` y `node_modules/`. Empaquetar el indexador con `calendar.mjs`, `catalog-schema.mjs`, `indexer/*.mjs`, `indexer/seed.json` e `indexer/node_modules/`. Para reproducir los ZIP exactos, recuperar las versiones y hashes de la tabla. Las diferencias de metadatos ZIP entre sistemas no alteran el contenido.

El ensayo desde un clon limpio reprodujo los nombres y bytes de los 3440 archivos del lector y los 3834 del indexador. Los cambios de este corte sobre el código aprobado son de documentación e IaC. Se repitieron solo las comprobaciones vinculadas al entorno Live, la privacidad, la continuidad y la recuperación.

La validación de la identidad `lunytales-ops` mediante una sesión temporal real con MFA permanece como pendiente operativo no bloqueante. [Acceso operativo de AWS](OPERACION_AWS_P0_1.md)

## Correctivo P3-001

El **6 de diciembre de 2026 a las 16:50:58 UTC**, Lambda actualizó el código del lector Live con el paquete aprobado en Development para `f7d7e50`. La hora coincide con `LastModified` de Lambda y el evento CloudTrail `66a74098-26e6-4967-8bbb-a34f22dedc9c`. AWS devolvió `Successful` a las `16:51:02.175Z` y el primer evento de aceptación del lector actualizado llegó a las `16:51:03.043Z`. Usar la hora de actualización como corte en analytics y tratar los segundos hasta la confirmación como transición.

| Referencia | Valor |
| --- | --- |
| Git | `p3-001-live-2026-12-06` |
| Lector activo y referencia numerada | ARN publicado sin calificador y `LunyTalesSK:4`, en `us-east-1` |
| SHA-256 del ZIP lector | `597025d8c32cf8edc4f0dcb28fa50f99eb118d0b11ef6ad3d8217c6f135a2133` |
| Respaldo cifrado en Virginia | `backups/p3/2026-12-06-p3-001/reader.zip`, versión `bwoI0Z4OyLk17SS6c7Z365VPYfw4tExT`, en el bucket privado de recuperación |
| Reversión inmediata | `LunyTalesSK:3`, SHA-256 `1e3df6cc4fa417232fe6e500ced0719e0bedf5c906b44ff00c6806ad8d8fa4e3` |

De los 3.440 archivos de ambos ZIP, solo variaron `analytics.mjs`, `catalog.mjs` e `index.mjs`. Se verificaron los paquetes y se ensayaron el despliegue y la reversión con `DryRun`. La escritura aplicó una precondición por `RevisionId`. El lector conservó ARN, configuración, permisos, modo `cheap` y retención de siete días. SMAPI verificó el mismo manifiesto Alexa, incluido el widget, y los mismos tres modelos lingüísticos. El puntero y el manifiesto S3 conservaron sus versiones y la revisión `f91a66b9-64d3-4cac-ad4c-54a5f897d99e`.

La aceptación confirmó el inicio de cuento en frío, voz y widget por SMAPI, continuidad de un cuento y música con tokens P2, y continuidad de un token P3 emitido antes del cambio hacia una canción y cierre silencioso. Los tres rangos firmados devolvieron `206` con MP3 decodificable y el acceso anónimo probado devolvió `403`. Entre `16:51:02.175Z` y `16:51:49.701Z` se verificaron tres elecciones y tres inicios, coherentes con las tres aperturas sintéticas, y cero `catalog_unavailable`, `playback_failed` o `analytics_emit_error` en esa ventana. Conservar esta ventana al comparar estadísticas. El costo incremental estimado fue inferior a USD 0,004. [Despliegue validado en Development](https://github.com/lunytales/skill-amazon-luny-tales/actions/runs/47671453917) · [Reversión de P3-001](RECUPERACION.md#reversión-del-correctivo-p3-001)
