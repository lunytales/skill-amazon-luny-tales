# Operación de AWS con mínimo privilegio

## Estado verificado

STS identifica el MCP actual como root de la cuenta Luny Tales. IAM registra MFA de root habilitado y cero access keys y certificados de firma de root. La cuenta es independiente. La comprobación encontró cero usuarios IAM, proveedores SAML e instancias de IAM Identity Center en las regiones revisadas antes del laboratorio.

El laboratorio utiliza roles temporales mediante GitHub OIDC. Root se utilizó para el arranque de IAM y CloudFormation y para configurar la autorización de Alexa sobre la función aislada. La ruta de recuperación sigue disponible durante la evaluación del acceso directo.

## MCP directo sin AWS Organizations

| Ruta | Evaluación |
| --- | --- |
| OAuth con usuario IAM | AWS documenta autorización interactiva para usuarios IAM. Un usuario dedicado con inicio de sesión en consola y MFA puede emitir un token OAuth de 1 hora, con renovación según el límite de la sesión. No requiere access keys estáticas. Sí requiere una credencial de consola y la inscripción de MFA. El alcance real se comprueba bajo esa nueva identidad. |
| SigV4 con AWS MCP Proxy | AWS documenta Codex como cliente. `aws login` permite obtener credenciales temporales usando el inicio de sesión de consola del usuario IAM. El proxy usa un perfil dedicado. Si el SDK del proxy carece del proveedor de credenciales de login, AWS documenta un perfil `credential_process` que ejecuta `aws configure export-credentials --profile <perfil-login> --format process`. |
| GitHub OIDC | Se usa para automatizar publicación, despliegue y comprobaciones del laboratorio. La ruta directa de Codex se mantiene independiente de estos workflows. |

[OAuth con AWS MCP Server](https://docs.aws.amazon.com/agent-toolkit/latest/userguide/oauth-authentication.html) · [MCP Proxy y Codex](https://docs.aws.amazon.com/agent-toolkit/latest/userguide/getting-started-aws-mcp-server.html) · [Credenciales temporales de consola para AWS CLI](https://docs.aws.amazon.com/cli/latest/userguide/cli-configure-sign-in.html)

Recomiendo probar OAuth con un usuario IAM dedicado antes de instalar el proxy. Codex CLI `0.171.0-alpha.13.2` completó OAuth con el servidor oficial y pudo ejecutar llamadas AWS. Aún falta comprobar el inicio de sesión con una identidad IAM restringida y que MFA se conserve en el contexto de las llamadas. La plantilla de evaluación [operator-standalone.yml](../infra/p0.1/operator-standalone.yml) no se aplicó. No crea access keys ni un perfil de contraseña de consola. El alcance se limita a consultas del laboratorio e invocaciones de la Lambda candidata.

Para validar el reemplazo, iniciar un segundo MCP con el nombre `aws-lunytales-ops` usando OAuth. Comprobar el ARN con STS, una lectura de la candidata y una denegación sobre IAM y sobre escritura de producción. La plantilla exige MFA en el contexto de las operaciones autorizadas. Si OAuth no transporta ese contexto como se espera, probar SigV4 con un perfil de `aws login` y volver a medir permisos antes de aceptar la cuenta. El equipo actual no tenía AWS CLI ni `uvx` en el PATH durante la evaluación. La conexión root solo se retira de la operación diaria después de comprobar la nueva ruta.

## Copia de recuperación

P0 tiene una copia local bajo FileVault con permisos restringidos y hashes verificados. Una segunda copia debe sobrevivir a la pérdida de ese equipo. Las opciones son un volumen externo con cifrado y clave separada o un archivo cifrado localmente entregado a un almacenamiento privado independiente que el propietario autorice. Verificar los hashes tras leer la segunda copia. El conector de Drive usa una identidad personal y no se usó para este respaldo.
