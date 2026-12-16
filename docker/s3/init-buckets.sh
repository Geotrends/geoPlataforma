#!/bin/sh
# Crea los buckets locales con versionado. Se puede repetir sin efectos.
set -eu
for b in $BUCKETS; do
    aws s3api head-bucket --bucket "$b" 2>/dev/null || aws s3api create-bucket --bucket "$b" >/dev/null
    aws s3api put-bucket-versioning --bucket "$b" --versioning-configuration Status=Enabled
    echo "bucket listo: $b ($(aws s3api get-bucket-versioning --bucket "$b" --query Status --output text))"
done
