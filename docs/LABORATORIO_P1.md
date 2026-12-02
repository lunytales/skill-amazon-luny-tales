# Laboratorio P1 de audios privados

La referencia de producción permanece en la etiqueta `p0-production-2026-11-30` y AWS Lambda versión `1`. Todo lo descrito aquí se ejecutó o preparó exclusivamente para el laboratorio.

## Diseño

- CloudFormation crea un bucket privado en Ohio y la función `LunyTalesSK-P1` en Virginia. Se cargaron copias de 11 MP3 para probar la asociación cuento–canción y las duraciones vigentes con el contenido real. El rol de Lambda solo puede leer MP3 bajo `audio/` del bucket privado y escribir en su grupo de logs.
- El catálogo estático conserva IDs, duraciones y asociaciones. Guarda claves de audio. `selection.mjs` conserva la selección vigente. `audio-player.mjs` construye las directivas y `audio-access.mjs` firma después de seleccionar y al emitir cada Play o ENQUEUE. Un proveedor futuro puede entregar la URL usando el mismo contrato.
- El SDK v3 está fijado en el lockfile y se empaqueta con el código. Lambda devuelve enlaces HTTPS y Alexa lee el audio directamente de S3. El código preserva el formato de los tokens P0 y las URLs de imágenes independientes.
- La URL tiene un máximo de 3.600 segundos. Cuando el SDK informa la expiración de las credenciales se usa el valor menor, con cinco segundos de margen. Si la expiración no está disponible para el runtime, la comprobación sigue dependiendo de la vigencia que S3 aplica a las credenciales temporales.
- `cheap` registra `playback_failed` con tipo de error permitido, origen, ID de contenido e ID de flujo cuando son válidos. La respuesta a un fallo de firma es silenciosa y la telemetría no registra la excepción ni el enlace.

[S3 y expiración de firmas](https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-presigned-url.html) · [AudioPlayer](https://developer.amazon.com/en-US/docs/alexa/custom-skills/use-long-form-audio.html)

## Identidades del laboratorio

| Identidad | Alcance |
| --- | --- |
| `LunyTalesP1Publisher` | PUT de MP3 en el prefijo privado del laboratorio. |
| `LunyTalesP1Deploy` | Actualizar código, consultar configuración e invocar la Lambda candidata. GET de una sola pista para comprobar expiración. |
| `LunyTalesP1Ops` | Consultar configuración y permisos de candidata y bucket, y filtrar sus logs. |
| `LunyTalesP1Runtime` | Servicio Lambda, lectura de los MP3 privados y escritura de logs del laboratorio. |

Los roles de CI dependen de GitHub OIDC con audiencia `sts.amazonaws.com`, el repositorio exacto y un `sub` diferente por rama. Los workflows validan los claims antes de asumir el rol. El trigger es `push` en esas ramas. Los roles carecen de `iam:PassRole`, gestión de permisos IAM o escritura en producción. El riesgo residual es que un colaborador con escritura sobre una de las ramas de laboratorio puede ejecutar sus permisos acotados. Las plantillas están en [infra/p1](../infra/p1).

## Evidencia automatizada

- El rol Publisher subió 11 MP3 a S3 privado. STS confirmó el ARN asumido. [Publicación](https://github.com/lunytales/skill-amazon-luny-tales/actions/runs/46473399999)
- La prueba de despliegue confirmó GET anónimo 403, firmado 200, dos rangos 206, rango nuevo tras expirar 403, dos acciones de widget, continuidad desde un token de P0 y silencio final. STS rechazó tanto el `sub` incorrecto como la audiencia no autorizada. Lambda reportó 595,38 ms en la primera de ocho invocaciones y entre 1,98 y 84,73 ms en las siete siguientes. Son tiempos de ejecución reportados y no incluyen toda la experiencia del Echo. [Pruebas de AWS](https://github.com/lunytales/skill-amazon-luny-tales/actions/runs/46473885983)
- El rol Ops consultó las cuatro barreras de acceso público, confirmó que la política del bucket no es pública y comprobó que el evento de fallo llegó a CloudWatch sin la firma. [Comprobación de operación](https://github.com/lunytales/skill-amazon-luny-tales/actions/runs/46474202917)
- El simulador IAM validó 18 decisiones de las políticas de identidad. Incluyeron la denegación de actualizaciones de producción, cambios de configuración por el rol de despliegue, escritura por Lambda y ampliación de permisos. Las pruebas locales cubren seis escenarios de firma, tokens, directivas y logs.
- En la skill independiente `Cuentos Luna P1 Prueba`, el simulador reconoció «abre luna laboratorio» en `es-US` y devolvió el saludo de Luny. SMAPI v2 verificó Play firmado, el ENQUEUE de la canción, el cierre silencioso y los eventos de ambos botones. La prueba comprobó las portadas HTTPS y guardó únicamente el resultado de las aserciones. [Invocación SMAPI v2](https://developer.amazon.com/en-US/docs/alexa/smapi/skill-invocation-api.html)
- La copia es de aproximadamente 14 MB. Con una referencia de USD 0,023 por GB-mes en S3 Standard, el almacenamiento sería de unos USD 0,00032 mensuales. Las invocaciones y solicitudes de la prueba son del orden de fracciones de centavo antes de transferencias y franquicias. AWS factura según la región, el volumen y el plan aplicable. [Precios S3](https://aws.amazon.com/s3/pricing/) · [Precios Lambda](https://aws.amazon.com/lambda/pricing/)

## Development de Cuentos Luna

El endpoint `development` de la skill original apunta a `LunyTalesSK-P1`. SMAPI confirmó que solo cambió el URI de ese manifiesto. Los modelos `es-MX`, `es-US` y `es-ES` conservan la invocación `cuentos luna`. El manifiesto y el ETag de `live`, la función `LunyTalesSK` y la política del bucket de producción conservaron sus valores anteriores. CloudFormation agregó un permiso en P1 para el ID exacto de la skill original. El permiso identifica la skill y Alexa selecciona el endpoint por etapa. El permiso de la skill independiente sigue desplegado con su propio ID. [Etapas de Alexa](https://developer.amazon.com/en-US/docs/alexa/devconsole/test-and-submit-your-skill.html#revise-and-update-your-skill-after-certification)

Una solicitud sintética enviada por SMAPI al Development de la skill original generó una directiva `Play` con firma S3. El rango de 64 bytes devolvió `206`. CloudWatch registró `choice_selected` y `story_started` en P1. El identificador de ese flujo apareció únicamente en el grupo de la candidata durante la prueba. SMAPI también verificó el encadenamiento del cuento y de música, la respuesta final silenciosa y los eventos de ambos botones del widget en Development.

SMAPI registra `ACCEPTED` para la cuenta personal en la beta original. Su respuesta combina `RUNNING` con una fecha de vencimiento anterior a la prueba. El 30 de noviembre de 2026, Joel confirmó que el cuento sonó en su Echo personal. A las 12:19:25, hora de Honduras, CloudWatch registró `choice_selected` y `story_started` del flujo `fe55fcfc` en P1. El grupo de la Lambda publicada quedó sin eventos de analytics durante esa ventana. El acceso efectivo quedó comprobado con el dispositivo y la discrepancia permanece en los metadatos que devuelve Amazon. La pérdida de Wi-Fi interrumpió la prueba física antes de confirmar el encadenamiento y el cierre.

El 1 de diciembre de 2026 Joel aprobó la configuración de Development y esa noche probó cuento y música en el Echo. CloudWatch registró la selección de cuento a las 21:18:07, su final a las 21:21:46 y el comienzo de la canción a las 21:21:47 con el mismo flujo `41ecfd5d` en P1. La selección de música quedó registrada a las 21:26:03. La modalidad `cheap` de P1 no registra cada pista musical. Live tuvo otros flujos de cuento y ninguna selección de música en la ventana revisada, de las 17:00 del 1 de diciembre a las 06:00 del 2, hora de Honduras. Los dos grupos registraron todos los `REPORT` de sus invocaciones y no mostraron `playback_failed` ni errores de ejecución. La validación física de audio quedó aprobada. Se conserva la evidencia en `.work/p1-echo-2026-12-01/evidencia-sanitizada.json` del respaldo privado.

El Echo Show de segunda generación disponible no permite completar la prueba física de widgets. Se conserva `original-development-smapi-evidence.json` en `.work/p1-original-development` del mismo respaldo con las directivas y los eventos de ambos botones. La instalación, el aspecto y el uso del widget en un dispositivo compatible siguen pendientes.

1. En un Echo de la cuenta personal, decir «Alexa, abre cuentos luna» y luego «cuento». Consultar `/aws/lambda/LunyTalesSK-P1` y `/aws/lambda/LunyTalesSK` en Virginia para la ventana de esa prueba. Correlacionar la selección por voz y `story_started` por hora y flujo. El modo `cheap` omite la identidad de la cuenta. Comprobar que suenan el cuento y la canción, seguidos de silencio.
2. Repetir con «música». Comprobar que arranca la siguiente pista. Probar una interrupción de red breve y verificar los controles de pausa y parada frente al comportamiento vigente. S3 acepta rangos nuevos mientras la firma siga vigente. Una reconexión que requiera un rango después del vencimiento exige otra URL. La candidata conserva el manejo de pausa y parada de P0.
3. En un Echo Show compatible, comprobar las portadas durante la reproducción. La prueba de los botones requiere que el widget de Development esté disponible en el dispositivo de prueba. [Pruebas de widgets en dispositivo](https://developer.amazon.com/en-US/docs/alexa/alexa-presentation-language/test-widget.html)

### Reversión de Development

1. Consultar el manifiesto `development` de Cuentos Luna con SMAPI y tomar su ETag actual. Restaurar únicamente `apis.custom.endpoint.uri` al valor anterior de `smapi-before.json`, guardado en `.work/p1-original-development` dentro del respaldo privado P0. El valor anterior apunta a `LunyTalesSK`. Enviar `update-skill-manifest` con `--stage development` y `--if-match` con el ETag recién leído.
2. Esperar `SUCCEEDED` en el estado del manifiesto y verificar que Development vuelve a su endpoint anterior. Comparar el manifiesto y el ETag de Live, y el código y la política de la Lambda publicada, con las copias del respaldo.
3. Crear un change set en `luny-p1-candidate-lab` con `OriginalDevelopmentSkillId` vacío y conservar los demás parámetros. Ejecutarlo solo si el único cambio es retirar `AlexaOriginalDevelopmentInvocation`. Verificar `UPDATE_COMPLETE` y comparar la política de P1 para comprobar que se retiró únicamente el permiso de la skill original. [Permisos Lambda en CloudFormation](https://docs.aws.amazon.com/AWSCloudFormation/latest/TemplateReference/aws-resource-lambda-permission.html)

La recuperación exacta del código del laboratorio usa `p1-candidate-ff6d0e3.zip`, guardado en el respaldo privado. Su SHA-256 es `a5b28e05ca52f5afa695a06d4631c22c5b2ba2292a1ebe6ee56b5ff3ee09bfc7`. También se puede reconstruir el código desde `ff6d0e3` mediante el workflow candidato. Para retirar el laboratorio, primero revertir el endpoint de Development, desactivar y retirar la skill de prueba independiente, vaciar el prefijo privado del laboratorio y retirar sus stacks en orden inverso. El proveedor GitHub IAM se elimina únicamente si no quedan roles autorizados que lo usen.

### Limpieza tras la validación de Development

Completar las pruebas físicas de reproducción antes de retirar la skill independiente. El trabajo de P2 puede continuar en Development con la evidencia automatizada preservada. La limpieza sigue los [criterios permanentes](DECISIONES_Y_HOJA_DE_RUTA.md#limpieza-de-pruebas-y-recuperación).

| Recurso | Dependencia y acción |
| --- | --- |
| `Cuentos Luna P1 Prueba`, su beta y `AlexaLabInvocation` | Son exclusivos de la skill independiente. Tras la validación, respaldar la evidencia relevante, verificar el ID separado, retirar su beta y la skill, y aplicar un change set de `luny-p1-candidate-lab` con `LabSkillId` vacío. El único recurso que debe retirar el change set es `AlexaLabInvocation`. |
| `LunyTalesSK-P1`, su grupo de CloudWatch, `AlexaOriginalDevelopmentInvocation` y buckets, objetos, roles, políticas, stacks y workflow de P1 | Development usa la candidata y su catálogo de 11 MP3 privados. El workflow y sus roles controlan publicación, despliegue y comprobaciones del mismo laboratorio. Conservar mientras sigan en uso. |
| Skill original, su beta, `LunyTalesSK` y recursos de Live | Conservar. Corroborar etapa e ID antes de ejecutar cualquier operación de Alexa o Lambda. |
| Respaldos, logs y archivos temporales | Conservar copias de recuperación, manifiestos antes y después, hashes y evidencia sanitizada. Revisar los temporales y purgar solo los que ya carezcan de utilidad para reproducir la prueba, recuperar el estado o verificar dependencias. |

Después de la limpieza, comprobar los endpoints de Development y Live, la política efectiva de P1 y el acceso a los MP3 privados. Registrar los recursos retirados y las verificaciones en esta guía.

### Migración futura a Live

Para una migración futura, aprobar primero las pruebas del Echo. Con autorización de despliegue, validar una versión firmante sin retirar el acceso de los MP3, comprobar que las imágenes conservan sus permisos y observar los fallos de reproducción antes de privatizar el audio. Antes del corte, guardar la política anterior y fijar la versión de Lambda que se puede restaurar. Con el acceso anterior vigente, la versión `1` es la reversión de código. Si ya se privatizó el audio y se requiere volver a `1`, su reproducción también depende de revertir los permisos de lectura de los MP3. El corte requiere aprobación expresa.
