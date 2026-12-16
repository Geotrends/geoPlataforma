# GeoPlataforma - Servidor Node.js

Plataforma web de GeoPlataforma especializada en Ingeniería Acústica y Analítica Geoespacial.

## 🚀 Inicio Rápido

### Instalación

1. Instalar dependencias:
```bash
npm install
```

### Ejecutar Servidor

```bash
npm start
```

El servidor estará disponible en: `http://localhost:3000`

## 📁 Estructura del Proyecto

```
geoPlataforma/
├── public/              # Archivos estáticos
│   ├── css/            # Estilos
│   ├── html/           # Páginas HTML
│   ├── js/             # JavaScript
│   └── img_video/      # Imágenes y videos
├── server.js           # Servidor SOLO LOCAL (desarrollo/pruebas)
└── package.json        # Dependencias de desarrollo
```

## 🔧 Tecnologías

- **Node.js + Express** - Solo servidor de desarrollo local
- **HTML5/CSS3/JavaScript** - Frontend

## 📝 Notas

- Todas las rutas relativas se mantienen intactas
- El CSS y responsive no se han modificado
- El servidor sirve archivos estáticos desde `public/`

## 🌐 Despliegue

Producción es estática: S3 + CloudFront, desplegada con GitHub Actions al hacer push a `main`. Ver `docs/AWS_DEPLOY.md`. `server.js` es solo para desarrollo local (`npm run dev`).

Para levantar el sitio con Docker (nginx, Postgres y S3 local): `docs/v2/DOCKER.md`.
