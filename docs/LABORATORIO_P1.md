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
- La skill de desarrollo `Cuentos Luna P1 Prueba` está habilitada para la cuenta desarrolladora de Luny Tales. Tiene modelos `es-MX`, `es-US` y `es-ES` con la invocación `luna laboratorio`. La política de Lambda permite invocaciones de Alexa solo desde esa skill. El simulador de Alexa reconoció «abre luna laboratorio» en `es-US` y devolvió el saludo de Luny. SMAPI v2 verificó la directiva Play firmada del cuento, el ENQUEUE de la canción, el cierre silencioso y los eventos de los dos botones. La prueba comprobó que las directivas incluyen portadas HTTPS y guardó únicamente el resultado de las aserciones. [Invocación SMAPI v2](https://developer.amazon.com/en-US/docs/alexa/smapi/skill-invocation-api.html)
- La copia es de aproximadamente 14 MB. Con una referencia de USD 0,023 por GB-mes en S3 Standard, el almacenamiento sería de unos USD 0,00032 mensuales. Las invocaciones y solicitudes de la prueba son del orden de fracciones de centavo antes de transferencias y franquicias. AWS factura según la región, el volumen y el plan aplicable. [Precios S3](https://aws.amazon.com/s3/pricing/) · [Precios Lambda](https://aws.amazon.com/lambda/pricing/)

## Compatibilidad real y reversión

La beta privada se habilitó exclusivamente para `Cuentos Luna P1 Prueba`. El participante abre en el móvil el enlace que proporciona SMAPI, acepta la invitación con la cuenta Amazon que ya usa en sus Echo y habilita la skill en la app Alexa. El correo del participante y el enlace se comparten por privado. [Beta Testing de Alexa](https://developer.amazon.com/en-US/docs/alexa/custom-skills/skills-beta-testing-for-alexa-skills.html)

1. En un Echo de la cuenta que aceptó la beta, configurado en español, decir «Alexa, abre luna laboratorio» y luego «cuento». Comprobar que suenan el cuento y la canción, seguidos de silencio.
2. Repetir con «música». Comprobar que arranca la siguiente pista. Probar una interrupción de red breve y verificar los controles de pausa y parada frente al comportamiento vigente. S3 acepta rangos nuevos mientras la firma siga vigente. Una reconexión que requiera un rango después del vencimiento exige otra URL. La candidata conserva el manejo de pausa y parada de P0.
3. En un Echo Show compatible, comprobar las portadas durante la reproducción. La prueba de ambos botones requiere que el widget de laboratorio esté instalado. Amazon documenta la instalación de desarrollo desde **Multimodal Responses → Widget → Install → Send to Device** en un dispositivo que aparezca en el selector del autor. La disponibilidad para la cuenta beta queda por comprobar. [Pruebas de widgets en dispositivo](https://developer.amazon.com/en-US/docs/alexa/alexa-presentation-language/test-widget.html)

El comando usa la skill de desarrollo independiente de Cuentos Luna. Si falla, desactivar esa skill. La recuperación exacta del laboratorio usa `p1-candidate-ff6d0e3.zip`, guardado en el área privada de trabajo del respaldo local. Su SHA-256 es `a5b28e05ca52f5afa695a06d4631c22c5b2ba2292a1ebe6ee56b5ff3ee09bfc7`. También se puede reconstruir el código desde `ff6d0e3` mediante el workflow candidato. Para retirar el laboratorio, desactivar y retirar la skill de prueba, vaciar solo el prefijo privado del laboratorio y retirar sus stacks en orden inverso. El proveedor GitHub IAM se elimina únicamente si no quedan roles autorizados que lo usen.

Para una migración futura, aprobar primero las pruebas del Echo. Con autorización de despliegue, validar una versión firmante sin retirar el acceso de los MP3, comprobar que las imágenes conservan sus permisos y observar los fallos de reproducción antes de privatizar el audio. Antes del corte, guardar la política anterior y fijar la versión de Lambda que se puede restaurar. Con el acceso anterior vigente, la versión `1` es la reversión de código. Si ya se privatizó el audio y se requiere volver a `1`, su reproducción también depende de revertir los permisos de lectura de los MP3. El corte requiere aprobación expresa.
