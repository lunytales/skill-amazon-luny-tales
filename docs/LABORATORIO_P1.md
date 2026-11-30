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
- La copia es de aproximadamente 14 MB. Con una referencia de USD 0,023 por GB-mes en S3 Standard, el almacenamiento sería de unos USD 0,00032 mensuales. Las invocaciones y solicitudes de la prueba son del orden de fracciones de centavo antes de transferencias y franquicias. AWS factura según la región, el volumen y el plan aplicable. [Precios S3](https://aws.amazon.com/s3/pricing/) · [Precios Lambda](https://aws.amazon.com/lambda/pricing/)

## Compatibilidad real y reversión

Las peticiones HTTP directas validan acceso y rangos, no el comportamiento interno de Alexa. El Echo debe confirmar reproducción, reintento o reconexión, pausas, encadenamiento y cierre, además de portadas y uso del widget en un Echo Show. El comando de laboratorio usa la invocación `luna laboratorio`.

Mantener la prueba en una skill de desarrollo independiente de Cuentos Luna. Si falla, desactivar la skill de laboratorio y restaurar el paquete candidato anterior en `LunyTalesSK-P1` si se desea seguir probando. Para retirar el laboratorio, desactivar y retirar la skill de prueba, vaciar solo el prefijo privado del laboratorio y retirar sus stacks en orden inverso. El proveedor GitHub IAM se elimina únicamente si no quedan roles autorizados que lo usen.

Para una migración futura, ensayar primero la firma con Alexa real, conservar el respaldo P0 y definir una reversión funcional antes de cambiar el acceso de S3. El corte de MP3 y cualquier cambio del endpoint publicado requieren la aprobación correspondiente.
