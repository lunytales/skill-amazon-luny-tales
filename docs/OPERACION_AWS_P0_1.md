# Operación de AWS con mínimo privilegio

## Estado verificado

STS identifica el MCP actual como root de la cuenta Luny Tales. IAM registra MFA de root habilitado y cero access keys y certificados de firma de root. La cuenta es independiente. La comprobación encontró cero usuarios IAM, proveedores SAML e instancias de IAM Identity Center en las regiones revisadas antes del laboratorio.

El laboratorio utiliza roles temporales mediante GitHub OIDC. Root se utilizó para el arranque de IAM y CloudFormation y para configurar la autorización de Alexa sobre la función aislada. La ruta de recuperación sigue disponible durante la evaluación del acceso directo.

## MCP directo sin AWS Organizations

| Ruta | Evaluación |
| --- | --- |
| OAuth con usuario IAM | AWS documenta autorización interactiva para usuarios IAM. Un usuario dedicado usa su credencial de consola y MFA para emitir un token de 1 hora, con renovación de hasta 12 horas. Funciona sin access keys estáticas. El alcance real se comprueba bajo esa nueva identidad. |
| SigV4 con AWS MCP Proxy | AWS documenta Codex como cliente. AWS CLI 2.32.0 o posterior permite obtener credenciales temporales con `aws login`, que las rota cada 15 minutos durante una sesión de hasta 12 horas. El proxy usa un perfil dedicado. Si el SDK del proxy carece del proveedor de credenciales de login, un perfil distinto con `credential_process` puede ejecutar `aws configure export-credentials --profile <perfil-login> --format process`. |
| GitHub OIDC | Se usa para automatizar publicación, despliegue y comprobaciones del laboratorio. La ruta directa de Codex se mantiene independiente de estos workflows. |

[OAuth con AWS MCP Server](https://docs.aws.amazon.com/agent-toolkit/latest/userguide/oauth-authentication.html) · [MCP Proxy y Codex](https://docs.aws.amazon.com/agent-toolkit/latest/userguide/getting-started-aws-mcp-server.html) · [Credenciales temporales de consola para AWS CLI](https://docs.aws.amazon.com/cli/latest/userguide/cli-configure-sign-in.html)

Recomiendo probar OAuth con un usuario IAM dedicado antes de instalar el proxy. Codex CLI `0.171.0-alpha.13.2` completó OAuth con el servidor oficial y pudo ejecutar llamadas AWS. Aún falta comprobar el inicio de sesión con una identidad IAM restringida y que MFA se conserve en el contexto de las llamadas. La plantilla de evaluación [operator-standalone.yml](../infra/p0.1/operator-standalone.yml) no se aplicó. No crea access keys ni un perfil de contraseña de consola. El alcance se limita a consultas del laboratorio e invocaciones de la Lambda candidata.

Para validar el reemplazo, registrar `aws-lunytales-ops` usando `https://aws-mcp.us-east-1.api.aws/mcp?oauth=initialize`. Comprobar el ARN con STS, una lectura de la candidata y la denegación de acciones de IAM y de escritura de producción. La plantilla exige MFA en el contexto de autorización y en el de las operaciones sobre recursos. Si el acceso OAuth del usuario no conserva ese contexto, probar SigV4 y repetir las mismas comprobaciones. El alta de la identidad y su MFA son pasos iniciales separados. Tras cada renovación máxima se requiere otro inicio de sesión interactivo.

Para la alternativa SigV4, limitar la autorización de `aws login` al cliente `oauth2/public-client/localhost` en la cuenta Luny Tales. En Codex CLI `0.171.0-alpha.13.2`, la ayuda local documenta `--env AWS_PROFILE=<perfil>` y el separador `--` antes del comando del proxy. `aws` y `uvx` no estaban en el PATH del equipo durante la evaluación, por lo que esta ruta queda pendiente de una prueba de extremo a extremo con el usuario IAM. La conexión root solo se retira de la operación diaria después de comprobar la nueva ruta. [Permisos de AWS Sign-In](https://docs.aws.amazon.com/signin/latest/userguide/security-iam-awsmanpol.html) · [Proveedor de credenciales de Boto3](https://docs.aws.amazon.com/boto3/latest/guide/credentials.html)

## Copia de recuperación

P0 tiene una copia local bajo FileVault con permisos restringidos y hashes verificados. Una segunda copia debe sobrevivir a la pérdida de ese equipo. Las opciones son un volumen externo con cifrado y clave separada o un archivo cifrado localmente entregado a un almacenamiento privado independiente que el propietario autorice. Verificar los hashes tras leer la segunda copia. El conector de Drive usa una identidad personal y no se usó para este respaldo.
