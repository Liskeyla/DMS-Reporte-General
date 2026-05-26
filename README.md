# DMS - Reporte General

Aplicación web para visualización y descarga de reportes de inspección de contenedores (EIR - Equipment Interchange Receipt), desarrollada con **React + TypeScript + Vite**.

## Funcionalidades principales

- **Reporte EIR completo** — Visualización tipo documento con header, datos del contenedor, puntos de inspección, rayado, daños, servicios, firma y más.
- **Fotos y Videos por punto** — Galería de evidencias organizadas por sección (8 puntos estructurales, panel frontal, tapa, máquina, video general).
- **Descarga masiva (ZIP)** — Seleccionar calidad (comprimido/original), tipo (foto/video/todos), descargar como ZIP nombrado con el código del contenedor.
- **Visualización con conteo** — Modal que muestra cantidad de archivos y tamaño total (KB/MB/GB).
- **Secciones del reporte**:
  - Identificación del contenedor
  - Especificaciones técnicas
  - Clasificación (clase año, estructura, interna)
  - 8 puntos de inspección con fotos internas/externas
  - Panel frontal (USDA, conductos, externo)
  - Máquina reefer (componentes con estado)
  - Tapa de acceso a motores evaporadores
  - Video general
  - Rayado (scratch) — lados izquierdo, derecho, puerta
  - Daños registrados
  - Servicios Gate In
  - Anexo de respaldo fotográfico (turno, ECA, cédula, carta temperatura, booking)
  - Firma del chofer
- **Responsive** — Diseñado para visualización web tanto en escritorio como tablets.

## Requisitos previos

| Herramienta | Versión mínima |
|---|---|
| Node.js | 18 LTS o superior |
| npm | 9+ (viene con Node) |
| Git | 2.x |

## Clonar el repositorio

```bash
git clone https://github.com/Liskeyla/DMS-Reporte-General.git
cd DMS-Reporte-General
```

## Instalar dependencias

```bash
npm install
```

## Ejecutar en modo desarrollo

```bash
npm run dev
```

Esto levanta el servidor en **http://localhost:5180** con hot reload.

## Build de producción

```bash
npm run build
```

Los archivos estáticos se generan en la carpeta `dist/`.

## Preview del build

```bash
npm run preview
```

Sirve el contenido de `dist/` en **http://localhost:5180**.

## Estructura del proyecto

```
dms-web/
├── index.html               # HTML base (Vite entry)
├── package.json             # Dependencias y scripts
├── vite.config.ts           # Configuración Vite
├── tsconfig.json            # Configuración TypeScript
├── public/
│   └── img/
│       ├── rfs-logo.jpg     # Logo RFS
│       ├── points/          # Imágenes de referencia por punto de inspección
│       ├── samples/         # Fotos de ejemplo (demo)
│       ├── scratch/         # Imágenes de rayado exportadas
│       └── signature.svg    # Firma de ejemplo
└── src/
    ├── main.tsx             # Punto de entrada React
    ├── App.tsx              # Componente principal (reporte + descarga + EIR)
    ├── ReportScreen.tsx     # Pantalla de reporte con secciones organizadas
    ├── EirPreview.tsx       # Preview del EIR (documento formal)
    ├── mediaBulkDownload.ts # Lógica de descarga ZIP (jszip)
    ├── samplePhotos.ts      # Datos demo de fotos por punto
    └── styles.css           # Estilos globales
```

## Scripts disponibles

| Comando | Descripción |
|---|---|
| `npm run dev` | Servidor de desarrollo con HMR (puerto 5180) |
| `npm run build` | Build de producción (TypeScript + Vite) |
| `npm run preview` | Preview del build en puerto 5180 |

## Datos de demo

La aplicación carga datos de ejemplo automáticamente (fotos de muestra en `public/img/samples/`). No requiere backend para funcionar en modo desarrollo.

## Tecnologías

- React 18
- TypeScript 5.6
- Vite 5.4
- JSZip (descarga masiva de fotos/videos)
