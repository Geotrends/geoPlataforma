# Geotrends v2 · Arquitectura objetivo (borrador)

Documento de diseño. **Nada de esto está implementado todavía.** Las tareas y las decisiones abiertas están en [PLAN.md](PLAN.md).

## Decisiones tomadas

| Tema | Decisión |
|---|---|
| Contenido | Strapi sobre Postgres. **Todo** el contenido, incluidos inicio, servicios, menús y SEO |
| Archivos (imágenes, videos, adjuntos) | S3 (nunca en Postgres ni en disco). Strapi guarda solo la referencia |
| Sitio | Estático, **generado en el build** con el contenido de Strapi |
| Servidor | Dokploy en la EC2 existente (`t2.medium`, 4 GB); el sitio sale de un contenedor nginx |
| Medios | S3 privado detrás de CloudFront |
| Acceso al CMS | Authelia delante del panel: contraseña y código de Google Authenticator. Strapi abre la sesión solo, con el rol de la persona; las personas se gestionan en la pantalla «Personas» |
| Imagen de Strapi | Se construye en GitHub Actions (pide unos 2,4 GB) y la EC2 solo la descarga |
| Historial de contenido | Extensión propia de Strapi, guardada en Postgres |
| Credenciales AWS | Rol de instancia (sin llaves en variables de entorno) |
| Build y despliegue | Dokploy despliega el código. El contenido se publica sin pasar por Dokploy: el servicio de respaldos construye el sitio en una carpeta que nginx lee. GitHub Actions queda solo para el CI de los PR |
| Respaldos | Dump de Postgres a S3 antes de cada build, versionado y con retención |

## Flujo de publicación

```mermaid
flowchart LR
  A[Editor pulsa Publicar sitio en Strapi] --> B[Webhook por red interna]
  B --> C[Contenedor de respaldos]
  C --> D[pg_dump con usuario de solo lectura]
  D --> E[Subida a S3 con hash del commit]
  E --> F[Lee el contenido de la API de Strapi]
  F --> G[Build del sitio en una carpeta nueva, sin claves]
  G --> H[El enlace actual pasa a la carpeta nueva]
  H --> J[Sitio en línea: nginx solo lee la carpeta]
  D -. falla .-> K[No hay build; sigue la versión anterior]
  G -. falla .-> K
```

Si el respaldo o el build fallan, el flujo se detiene y la versión en línea no cambia. El respaldo va primero por construcción: el build solo se dispara cuando el dump ya está en S3.

### Contenedor de respaldos

- Corre en el mismo compose que Postgres y Strapi, en la red interna; no se publica ningún puerto.
- Se conecta con un usuario de Postgres que solo tiene el rol `pg_read_all_data`: puede leer y volcar, no modificar.
- Escribe en S3 con el rol de instancia, que solo permite `PutObject` en el bucket de respaldos.
- Expone un endpoint interno protegido con un secreto compartido que Strapi envía en su webhook.
- Al terminar el dump con éxito construye el sitio él mismo: ejecuta el build en un proceso aparte, sin ninguna clave, y cambia el enlace `actual` de forma atómica. No hace falta ningún token de Dokploy ni de GitHub en el servidor.

## Respaldos y retención

| Qué | Dónde | Protección |
|---|---|---|
| Contenido | Postgres → dump en bucket de respaldos | Versionado + retención (abajo) |
| Archivos | Bucket de medios | Versionado del bucket |
| Sitio generado | Imágenes en un registro (ECR) | Rollback desde Dokploy; requiere configurar ese registro |
| Disco de la EC2 | EBS | Snapshots diarios (DLM, pendiente en la plantilla) |

Retención del dump (mismo nombre de archivo, bucket con versionado):
- Siempre se conservan las **5 versiones más recientes**, sin importar su edad.
- A los **30 días** pasan a Glacier Instant Retrieval; a los **730 días** (2 años) se borran, salvo que estén entre las 5 más recientes.
- Cada dump lleva como metadato el **hash del commit** desplegado.

Restaurar una versión exacta = dump de Postgres + estado del bucket de medios (versiones) + commit de código.

## Plantilla de CloudFormation (borrador, sin validar)

No se ha ejecutado `cfn-lint` ni desplegado. Falta añadir la política de snapshots (DLM) y el dominio propio de CloudFront.

```yaml
AWSTemplateFormatVersion: "2010-09-09"
Description: Geotrends v2 - medios, respaldos y rol de instancia

Parameters:
  Env: { Type: String, Default: prod }

Resources:
  MediaBucket:
    Type: AWS::S3::Bucket
    DeletionPolicy: Retain
    UpdateReplacePolicy: Retain
    Properties:
      BucketEncryption:
        ServerSideEncryptionConfiguration:
          - ServerSideEncryptionByDefault: { SSEAlgorithm: AES256 }
      PublicAccessBlockConfiguration:
        BlockPublicAcls: true
        BlockPublicPolicy: true
        IgnorePublicAcls: true
        RestrictPublicBuckets: true
      VersioningConfiguration: { Status: Enabled }
      LifecycleConfiguration:
        Rules:
          - Id: limpiar-versiones-antiguas
            Status: Enabled
            NoncurrentVersionExpiration: { NoncurrentDays: 90 }
            AbortIncompleteMultipartUpload: { DaysAfterInitiation: 7 }

  BackupsBucket:
    Type: AWS::S3::Bucket
    DeletionPolicy: Retain
    UpdateReplacePolicy: Retain
    Properties:
      BucketEncryption:
        ServerSideEncryptionConfiguration:
          - ServerSideEncryptionByDefault: { SSEAlgorithm: AES256 }
      PublicAccessBlockConfiguration:
        BlockPublicAcls: true
        BlockPublicPolicy: true
        IgnorePublicAcls: true
        RestrictPublicBuckets: true
      VersioningConfiguration: { Status: Enabled }
      LifecycleConfiguration:
        Rules:
          - Id: retencion-respaldos
            Status: Enabled
            NoncurrentVersionTransitions:
              - { StorageClass: GLACIER_IR, TransitionInDays: 30 }
            NoncurrentVersionExpiration:
              NoncurrentDays: 730
              NewerNoncurrentVersions: 5
            AbortIncompleteMultipartUpload: { DaysAfterInitiation: 7 }

  MediaOAC:
    Type: AWS::CloudFront::OriginAccessControl
    Properties:
      OriginAccessControlConfig:
        Name: !Sub "geotrends-media-${Env}"
        OriginAccessControlOriginType: s3
        SigningBehavior: always
        SigningProtocol: sigv4

  MediaDistribution:
    Type: AWS::CloudFront::Distribution
    Properties:
      DistributionConfig:
        Enabled: true
        Origins:
          - Id: media
            DomainName: !GetAtt MediaBucket.RegionalDomainName
            S3OriginConfig: { OriginAccessIdentity: "" }
            OriginAccessControlId: !GetAtt MediaOAC.Id
        DefaultCacheBehavior:
          TargetOriginId: media
          ViewerProtocolPolicy: redirect-to-https
          CachePolicyId: 658327ea-f89d-4fab-a63d-7e88639e58f6  # CachingOptimized
          Compress: true

  MediaBucketPolicy:
    Type: AWS::S3::BucketPolicy
    Properties:
      Bucket: !Ref MediaBucket
      PolicyDocument:
        Statement:
          - Effect: Allow
            Principal: { Service: cloudfront.amazonaws.com }
            Action: s3:GetObject
            Resource: !Sub "${MediaBucket.Arn}/*"
            Condition:
              StringEquals:
                AWS:SourceArn: !Sub "arn:aws:cloudfront::${AWS::AccountId}:distribution/${MediaDistribution}"

  InstanceRole:
    Type: AWS::IAM::Role
    Properties:
      AssumeRolePolicyDocument:
        Statement:
          - Effect: Allow
            Principal: { Service: ec2.amazonaws.com }
            Action: sts:AssumeRole
      ManagedPolicyArns:
      Policies:
        - PolicyName: medios-y-respaldos
          PolicyDocument:
            Statement:
              - Effect: Allow
                Action: [s3:GetObject, s3:PutObject, s3:DeleteObject]
                Resource: !Sub "${MediaBucket.Arn}/*"
              - Effect: Allow
                Action: s3:ListBucket
                Resource: !GetAtt MediaBucket.Arn
              - Effect: Allow
                Action: s3:PutObject          # solo escribir; sin borrar respaldos
                Resource: !Sub "${BackupsBucket.Arn}/*"

  InstanceProfile:
    Type: AWS::IAM::InstanceProfile
    Properties: { Roles: [!Ref InstanceRole] }

Outputs:
  MediaBucketName: { Value: !Ref MediaBucket }
  BackupsBucketName: { Value: !Ref BackupsBucket }
  MediaCdnDomain: { Value: !GetAtt MediaDistribution.DomainName }
  InstanceProfileName: { Value: !Ref InstanceProfile }
```

Requisito en la EC2: `HttpPutResponseHopLimit = 2` (IMDSv2), para que los contenedores lean las credenciales del rol.

## Orden de ramas

1. `v2/docker`, solo en local: compose con Postgres, un S3 local y el sitio en nginx. MinIO queda descartado: ya no publica imágenes Docker y está en mantenimiento.
2. `v2/cms-strapi`: Strapi en ese compose, colecciones, migración de contenido, build que lee la API.
3. `v2/despliegue`: plantilla de CloudFormation, Dokploy en EC2 y respaldos. GitHub Actions sigue como CI de PR.

`v2/db` no se abre salvo que aparezcan tablas propias fuera de Strapi.

## Pendientes de decisión

- Tamaño de la EC2: el build corre en la misma instancia que Postgres y Strapi. Dimensionarla (CPU y memoria) con el build real; si es pesado, mover esa etapa a GitHub Actions es un cambio pequeño porque el Dockerfile es el mismo.
- Quién puede publicar en Strapi y con qué rol (borrador vs publicado).
- Cuánto tarda el build con el volumen real de contenido (si crece, se podrá regenerar solo lo que cambió).
- Dominio propio para medios (por ejemplo `media.geotrends.co`) y certificado.
- Token de Strapi para el build: solo lectura, guardado como secreto del build en Dokploy.
