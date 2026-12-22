// Ayuda de las pruebas: crea el bucket de respaldos o escribe un objeto en la salida.
import { pipeline } from 'node:stream/promises';
import { CreateBucketCommand, GetObjectCommand, S3Client } from '@aws-sdk/client-s3';

const [accion, Key] = process.argv.slice(2);
const Bucket = process.env.S3_BACKUPS_BUCKET;
const s3 = new S3Client({ region: 'us-east-1', endpoint: process.env.S3_ENDPOINT, forcePathStyle: true });

if (accion === 'crear') await s3.send(new CreateBucketCommand({ Bucket }));
else await pipeline((await s3.send(new GetObjectCommand({ Bucket, Key }))).Body, process.stdout);
