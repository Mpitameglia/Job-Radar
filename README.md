# Job Radar (`latam-job-radar`)

Buscador y evaluador automatizado de ofertas laborales IT pensado para perfiles de **Argentina / LATAM / Remoto Global**.

Descarga vacantes de múltiples portales sin usar IA, aplica filtros deterministas (últimos 7 días, compatibilidad geográfica y deduplicación), prioriza las ofertas más afines a tu CV mediante un **pre-scoring local** para ahorrar tokens y evalúa solo las mejores candidatas con **Google Gemini** antes de guardarlas en un archivo **`ofertas.csv`** (o Google Sheets).

---

## Características principales

- **6 fuentes integradas (0 tokens en scraping):**
  - **LinkedIn** (búsqueda pública, últimos 7 días)
  - **Computrabajo Argentina** (desarrollador / programador / IT, últimos 7 días)
  - **Himalayas** (`country=AR` y `worldwide=true`)
  - **RemoteOK**
  - **Remotive**
  - **Arbeitnow**
- **Lectura de CV local:** carga tu perfil desde `cv.md` o `cv.txt` (o `CV_PATH`), detecta automáticamente tus tecnologías para el pre-ranking y acota el texto para cuidar tokens.
- **Filtro determinista y deduplicación fuerte:**
  - Filtra publicaciones con antigüedad máxima configurable (`maxAgeDays: 7`).
  - Excluye vacantes restringidas (`US only`, `EU only`, `UK only`, etc.) y prioriza Argentina / LATAM / Worldwide.
  - Normaliza URLs (eliminando parámetros de tracking y fragmentos `#...`) y deduplica tanto por **Link** como por **Título + Empresa** contra ejecuciones previas y entre portales.
- **Pre-scoring previo a la IA:** puntúa localmente cada vacante según coincidencias en título, tags, descripción, ubicación y frescura (`minPreScoreForAI`), evitando gastar cuota de Gemini en avisos poco relevantes.
- **Evaluación estructurada con Gemini:** usa `gemini-3.5-flash-lite` con salida JSON (`score`, `summary`, `matchReason`), ordenando las aprobadas de mayor a menor puntaje.
- **Guardado local sin dependencias externas:** exporta por defecto a `ofertas.csv` (con UTF-8 BOM para abrir directo en Excel), con soporte opcional para Google Sheets (`OUTPUT_MODE=sheets` o `both`).

---

## Diagrama de flujo

```text
+-----------------------------------------------------------------------------+
|                        0. PERFIL Y CV (src/utils/cv.ts)                     |
|  Lee CV_PATH / cv.md / cv.txt (fallback: CANDIDATE_PROFILE en config.ts)    |
|  ===> Perfil compacto (max 3500 chars) + skills detectadas sin IA           |
+--------------------------------------+--------------------------------------+
                                       |
                                       v
+-----------------------------------------------------------------------------+
|                        1. INICIO Y DEDUPLICACION (src/index.ts)             |
|  Inicializa destino segun OUTPUT_MODE:                                      |
|   - "local" (por defecto): LocalCsvSink -> ofertas.csv                      |
|   - "sheets" / "both":     GoogleSheetsSink -> Google Sheets                |
|  ===> Set de URLs normalizadas + Set de claves (Titulo::Empresa)            |
+--------------------------------------+--------------------------------------+
                                       |
                                       v
+-----------------------------------------------------------------------------+
|                     2. DESCARGA DE 6 FUENTES (sin IA)                       |
|                                                                             |
|  [LinkedInSource]     (f_TPR=r604800 -> ultimos 7 dias)                     |
|  [ComputrabajoSource] (ar.computrabajo.com?pubdate=7 -> ultimos 7 dias)     |
|  [HimalayasSource]    (country=AR + worldwide=true)                         |
|  [RemoteOkSource]     (remoteok.com/api)                                    |
|  [RemotiveSource]     (remotive.com/api/remote-jobs)                        |
|  [ArbeitnowSource]    (arbeitnow.com/api/job-board-api)                     |
|                                      |                                      |
|                                      v                                      |
|             Normaliza URLs + deduplica en corrida -> allJobs[]              |
+--------------------------------------+--------------------------------------+
                                       |
                                       v
+-----------------------------------------------------------------------------+
|          3. FILTRO Y PRE-SCORING DETERMINISTA (sin IA - filter.ts)          |
|                                                                             |
|  Para cada oferta verifica:                                                 |
|   1) No exista en el destino ni en la corrida (URL y Titulo::Empresa)       |
|   2) Publicada dentro de los ultimos 7 dias (maxAgeDays: 7)                 |
|   3) Modalidad permitida + compatible LATAM/Global (sin US/EU/UK only)      |
|   4) Cumple excludeKeywords / locationKeywords / roleKeywords               |
|   5) Calcula preScore determinista con skills del CV + frescura + region    |
|      Descarta si preScore < minPreScoreForAI (5)                            |
|                                      |                                      |
|                                      v                                      |
|            Ordena por mayor preScore y fecha -> filteredJobs[]              |
+--------------------------------------+--------------------------------------+
                                       |
                                       v
+-----------------------------------------------------------------------------+
|             4. EVALUACION CON GEMINI (enrich.ts + index.ts)                 |
|                                                                             |
|  Itera hasta maxJobsToEvaluateWithAI (25) y CORTA al juntar 15 aprobadas    |
|  (targetJobsToSave: 15):                                                    |
|    Gemini (gemini-3.5-flash-lite) -> { score, summary, matchReason }        |
|                                      |                                      |
|                        score >= 5 ? (minScoreToSave)                        |
|                        /                          \                         |
|                      SI                            NO                       |
|                      v                             v                        |
|            evaluatedJobs.push()               Se descarta                   |
+--------------------------------------+--------------------------------------+
                                       |
                                       v
+-----------------------------------------------------------------------------+
|                  5. PERSISTENCIA (localCsv.ts / googleSheets.ts)            |
|                                                                             |
|  Ordena por score IA descendente y agrega filas con URL limpia:             |
|  Fecha | Score | Titulo | Empresa | Modalidad | Ubicacion | Fuente | Link   |
|  Resumen IA | Motivo Fit                                                    |
+-----------------------------------------------------------------------------+
```

---

## Requisitos

- **Node.js** 18 o superior (usa `fetch` nativo)
- **npm**
- Una API key de **Google Gemini** obtenida desde [Google AI Studio](https://aistudio.google.com/apikey)

---

## Instalación y configuración

1. **Clonar el repositorio e instalar dependencias:**

```bash
git clone https://github.com/Mpitameglia/Job-Radar.git
cd Job-Radar
npm install
```

2. **Configurar tu CV local:**

Copiá la plantilla de ejemplo y completala con tu experiencia, stack e idiomas:

```bash
cp cv.example.md cv.md
```

*(En Windows PowerShell: `Copy-Item cv.example.md cv.md`)*

3. **Crear el archivo `.env` en la raíz del proyecto:**

```env
# Obligatoria: API key de Google AI Studio
GEMINI_API_KEY=tu_api_key_de_gemini

# Opcionales para modo local (valores por defecto)
OUTPUT_MODE=local
LOCAL_OUTPUT_PATH=ofertas.csv
CV_PATH=cv.md

# Opcionales: solo si usas OUTPUT_MODE=sheets o OUTPUT_MODE=both
# GOOGLE_SHEETS_ID=id_de_tu_planilla
# GOOGLE_APPLICATION_CREDENTIALS=./credentials.json
# GOOGLE_SHEET_TAB=Ofertas
```

4. **Ajustar preferencias de búsqueda (opcional):**

En [`src/config.ts`](src/config.ts) podés personalizar:
- `outputMode`: `"local"` (default), `"sheets"` o `"both"`
- `allowedModalities`: `["remote", "hybrid", "onsite", "unknown"]`
- `latamFriendlyOnly`: `true` / `false`
- `roleKeywords`, `locationKeywords`, `excludeKeywords`
- `maxAgeDays`: antigüedad máxima en días (`7` por defecto)
- `targetJobsToSave`: objetivo de ofertas aprobadas a guardar por corrida (`15`)
- `maxJobsToEvaluateWithAI`: tope de llamadas a Gemini por corrida (`25`)
- `minPreScoreForAI` / `minScoreToSave`: umbrales mínimo local y de IA

---

## Uso

Ejecutar una búsqueda completa:

```bash
npm start
```

Verificar tipos de TypeScript sin emitir archivos:

```bash
npx tsc --noEmit
```

Al finalizar, las vacantes aprobadas se guardan en **`ofertas.csv`** en la raíz del proyecto con las columnas:

| Columna | Descripción |
| :--- | :--- |
| `Fecha` | Fecha de la corrida (`YYYY-MM-DD`) |
| `Score` | Puntaje de compatibilidad asignado por Gemini (`1` a `10`) |
| `Título` | Nombre del puesto |
| `Empresa` | Empresa contratante |
| `Modalidad` | `remote`, `hybrid`, `onsite` o `unknown` |
| `Ubicación` | Ciudad, país o región |
| `Fuente` | Portal de origen (`LinkedIn`, `Computrabajo`, `Himalayas`, etc.) |
| `Link` | URL limpia sin parámetros de tracking |
| `Resumen IA` | Breve resumen del puesto y stack principal |
| `Motivo Fit` | Análisis de compatibilidad y brechas respecto al CV |

---

## Estructura del proyecto

```text
latam-job-radar/
├── cv.example.md             # Plantilla base para crear tu cv.md local
├── package.json
├── tsconfig.json
└── src/
    ├── config.ts             # Parámetros de búsqueda, límites de tokens y fallback de perfil
    ├── index.ts              # Orquestador principal del pipeline
    ├── types.ts              # Interfaces JobOffer, EvaluatedJob, JobSource y JobSink
    ├── pipeline/
    │   ├── enrich.ts         # Evaluación de compatibilidad con Gemini
    │   └── filter.ts         # Deduplicación, filtros deterministas y pre-scoring
    ├── sinks/
    │   ├── columns.ts        # Columnas y mapeo de filas compartido
    │   ├── googleSheets.ts   # Persistencia opcional en Google Sheets
    │   └── localCsv.ts       # Persistencia local en CSV (UTF-8 BOM)
    ├── sources/
    │   ├── arbeitnow.ts      # Conector Arbeitnow API
    │   ├── computrabajo.ts   # Conector Computrabajo Argentina
    │   ├── himalayas.ts      # Conector Himalayas API
    │   ├── linkedin.ts       # Conector LinkedIn búsqueda pública
    │   ├── remoteok.ts       # Conector RemoteOK API
    │   └── remotive.ts       # Conector Remotive API
    └── utils/
        ├── cv.ts             # Carga de CV local y extracción de keywords técnicas
        └── text.ts           # Limpieza HTML, normalización de URLs y claves de deduplicación
```

---

## Privacidad y archivos ignorados

El archivo `.gitignore` excluye automáticamente datos sensibles y archivos personales para evitar subirlos a GitHub:
- `.env` y `credentials.json` (claves y credenciales)
- `cv.md`, `cv.txt`, `cv.pdf` (tu CV personal)
- `ofertas.csv` y `ofertas.json` (tus resultados locales)
- `node_modules/`, `dist/` y `*.log`
