# Acceso y preparación editorial

## Cuenta, destinos y herramientas

Cuenta AWS de Luny Tales `089534984729`. S3, SQS e indexadores operan en `us-east-2`. Alexa y sus logs de reproducción operan en `us-east-1`. El [manual editorial](https://github.com/lunytales/skill-amazon-luny-tales/blob/main/docs/OPERACION_CATALOGO.md#entornos) y las plantillas [Live](https://github.com/lunytales/skill-amazon-luny-tales/blob/main/infra/live/catalog.yml) y [Development](https://github.com/lunytales/skill-amazon-luny-tales/blob/main/infra/p2/indexer.yml) definen permisos y recursos.

| Entorno | Bucket privado en Ohio | Indexador en Ohio | Lambda de Alexa en Virginia |
| --- | --- | --- | --- |
| Live | `luny-tales-live-catalog-089534984729` | `LunyTalesLiveIndexer` | `LunyTalesSK` |
| Development | `luny-p1-audio-lab-audiobucket-5droyjzzerw4` | `LunyTalesP2Indexer` | `LunyTalesSK-P1` |

`luma-tales-audio` sirve visuales y conserva objetos históricos. El bucket de recuperación es independiente. Las cargas editoriales van al bucket privado del entorno elegido.

- **AWS MCP de Luny Tales** es la primera vía para S3, CloudWatch, STS e invocación autorizada del indexador. Descubre sus herramientas y usa `run_script` para las operaciones de servicio. Para transferir un archivo local, usa `get_presigned_url` con bucket, clave, región, condición de escritura y vencimiento breve. Envía todos los encabezados firmados exactamente como se solicitaron. No sustituyas el MCP por AWS CLI si el conector prohíbe ese acceso.
- **Google Drive MCP** ubica y obtiene los originales desde una cuenta autorizada para el proyecto. **GitHub MCP** o Git autenticado permiten consultar la referencia oficial. La lectura pública de GitHub basta para obtener el manual. **SMAPI** es opcional para diagnosticar una incidencia de Alexa en la etapa correspondiente y requiere la sesión de desarrollador autorizada. La publicación se verifica normalmente en el manifiesto, sin disparar el sorteo de Live.
- Antes de una mutación, usa `STS GetCallerIdentity` en la conexión que hará la operación y verifica el `Account` y el ARN efectivo. Incluye `ExpectedBucketOwner` en las llamadas S3 que lo admitan. Usa permisos temporales y restringidos al destino y a la operación. Ante cuenta incorrecta o acceso denegado, detén esa escritura y solicita únicamente el inicio de sesión o la autorización que falte.
- Para autenticación sigue [Acceso operativo de AWS](https://github.com/lunytales/skill-amazon-luny-tales/blob/main/docs/OPERACION_AWS_P0_1.md). Si el MCP debe reconectarse, abre el flujo oficial para la cuenta del proyecto. Con una versión compatible y un entorno que autorice CLI, el operador puede autenticar su perfil con `aws login` y MFA y asumir el rol correspondiente. El usuario completa la contraseña y MFA en el proveedor. Una sesión dedicada sigue pendiente de validación. Una sesión root solo se usa para la acción editorial con autorización vigente y explícita de esa identidad y alcance. La autorización de un corte anterior no se hereda.
- **Live.** `LunyTalesLivePublisher` permite cargar MP3 y leer el catálogo. No presupongas que puede leer ETags de MP3, retirar contenido, invocar el traslado o editar el calendario. `LunyTalesLiveRelease` puede editar la clave exacta del calendario. Un reemplazo protegido, retiro o traslado puede requerir otra identidad autorizada para leer los metadatos, borrar lógicamente o invocar el indexador.
- **Development.** `LunyTalesP2Publication` es OIDC para la rama de Development y limita el borrado a claves de prueba concretas. Usa una identidad temporal autorizada para cualquier operación fuera de ese alcance. No cambies el workflow ni sus permisos para obtener acceso.

## Encontrar los MP3

1. Prioriza los archivos entregados o enlazados explícitamente en la solicitud. Si el usuario indica Drive, abre el enlace autorizado o busca la carpeta del proyecto `Luma` por su nombre. Explora únicamente sus subcarpetas relevantes. En Drive se verificó `Luma / A dormir en 3 minutos / archivos finales`. Busca por título y comprueba la carpeta y la revisión antes de elegir entre versiones. Trata guiones, editables y másteres como fuentes de trabajo. Usa la exportación MP3 aprobada para publicar.
2. Consulta metadatos y descarga el archivo binario con Google Drive MCP, por ejemplo `fetch` con `download_raw_file=true` e `include_base64=false` cuando la herramienta lo admita. Usa el archivo materializado en un directorio temporal privado. Si solo hay una referencia remota, materialízala por la vía autenticada disponible del mismo proyecto. Pide el archivo únicamente si el acceso o la identificación siguen bloqueados.
3. Registra nombre editorial, referencia y revisión de Drive cuando existan, o procedencia del adjunto, tamaño y SHA-256 de los bytes aprobados. No publiques identificadores o enlaces privados de Drive en GitHub.

## Validación local

Comprueba extensión `.mp3`, MPEG Layer III real, duración positiva, frecuencia de muestreo y bitrate detectables. Ambos indexadores admiten actualmente hasta 134.217.728 bytes por archivo. Usa un inspector local como `ffprobe` si está disponible y comprueba el límite vigente si la configuración cambió. Calcula el SHA-256 antes de subir. Cambiar la extensión no convierte el archivo. Conserva los bytes aprobados salvo que el usuario solicite preparación o conversión. Si el archivo falla, informa cuál y por qué. [Validador desplegado](https://github.com/lunytales/skill-amazon-luny-tales/blob/main/lambda/indexer/mp3.mjs) · [Requisitos de AudioPlayer](https://developer.amazon.com/en-US/docs/alexa/custom-skills/use-long-form-audio.html)

Para nuevas claves, conserva un nombre de archivo legible y seguro, con extensión final `.mp3` en minúsculas. Valídalo con `publicationAddress`. En reemplazos, reutiliza la clave exacta aunque el adjunto se llame distinto. El título del catálogo sale del ID3 válido o del nombre del archivo. [Esquema de claves](https://github.com/lunytales/skill-amazon-luny-tales/blob/main/lambda/catalog-schema.mjs)
