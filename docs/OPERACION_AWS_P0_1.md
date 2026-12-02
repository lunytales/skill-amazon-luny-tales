# Acceso operativo de AWS

La cuenta Luny Tales sigue independiente. El stack `luny-aws-operator` define `lunytales-ops`, su política y el rol de inspección. IAM confirmó la contraseña actualizada, un factor MFA registrado y cero claves de acceso del usuario. El acceso a los roles exige MFA. La política deniega la creación de claves permanentes, la ampliación de permisos y `PassRole` al usuario dedicado. [Plantilla de la identidad operativa](../infra/p0.1/operator-live.yml)

Queda pendiente confirmar con STS una sesión real de `lunytales-ops` y la asunción de `LunyTalesInspect` con MFA. AWS CLI devolvió un error de autorización en el navegador durante el ensayo. El propietario autorizó el corte y el cierre de P2 mediante el AWS MCP existente. Root conserva MFA activo y cero claves de acceso. La validación pendiente queda separada de la operación de P2.

Para completar el alta operativa, iniciar sesión en AWS con la identidad dedicada y usar `aws login --profile lunytales-ops` con una versión compatible de AWS CLI o autorizar OAuth en el MCP de AWS bajo esa cuenta. Comprobar el ARN en STS antes de asumir el rol y usar sesiones temporales. Los roles de publicación, release y ejecución están separados. GitHub OIDC sigue limitado a Development y a la rama `p2/catalog-development`. [Autorización MCP en AWS](https://docs.aws.amazon.com/agent-toolkit/latest/userguide/oauth-authentication.html) · [Login temporal con AWS CLI](https://docs.aws.amazon.com/cli/latest/userguide/cli-configure-sign-in.html)

Los respaldos, el procedimiento de revisión de privilegios de release y la reversión viven en [recuperación](RECUPERACION.md) y [el cierre de P2](CORTE_P2_LIVE.md).
