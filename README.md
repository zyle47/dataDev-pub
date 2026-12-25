# Image Annotation Tool

A web app for labelling pictures: draw boxes and polygons on them, give each one a name, and export the result as JSON
or [COCO](https://cocodataset.org/#format-data), a common format for training object detection models.

![The app in the light and the dark theme](docs/app.webp)

**[Try the live demo](https://nemanja-zivkovic.duckdns.org/annotator/?lang=en)**. It keeps your pictures in your own
browser and uploads nothing.

I built the first version in June 2025 as a task for a job application, and got the job. The current version has a new
interface, a light and a dark theme, and fixes for bugs that could lose annotations.

## Contents

- [Features](#features)
- [Quick start](#quick-start)
- [Everyday commands](#everyday-commands)
- [Using the app](#using-the-app)
- [Export formats](#export-formats)
- [Development](#development)
- [Tests](#tests)
- [API](#api)
- [Settings](#settings)
- [Version without a server](#version-without-a-server)
- [Troubleshooting](#troubleshooting)

## Features

- Boxes and polygons that can be moved, reshaped, renamed and deleted, with undo and redo
- Every change is saved automatically and shows up in other open windows
- Zoom and pan with the mouse or with two fingers
- Export of each picture's annotations as plain JSON or COCO
- JPG, PNG and WebP pictures of up to 10 MB and 100 megapixels, checked by content and not by file name
- Light and dark theme; English, Serbian and German; works on phones

## Quick start

You need [Docker](https://www.docker.com/products/docker-desktop/) (running) and [Git](https://git-scm.com/).

```bash
git clone https://github.com/zyle47/dataDev-pub.git
cd dataDev-pub
docker compose up --build -d
```

Open <http://localhost:3000>. The first start takes a few minutes, because Docker downloads and builds everything.

> [!WARNING]
> There are no user accounts. Everybody who can open the address can see, change and delete everything. Run it on your
> own computer or a network you trust, not on the public internet.

## Everyday commands

Run them in the project folder.

| What | Command |
| --- | --- |
| Start | `docker compose up -d` |
| Stop | `docker compose stop` |
| Start after an update of the code | `git pull`, then `docker compose up --build -d` |
| See what is running | `docker compose ps` |
| See the logs | `docker compose logs -f` (leave with Ctrl+C) |
| Remove the containers, keep the data | `docker compose down` |
| Remove everything, **including all pictures and annotations** | `docker compose down -v` |

Unless you stop it, the app starts again together with Docker.

### Where the data is

Pictures and annotations are in two Docker volumes, `backend` (pictures) and `backend_data` (SQLite database and
thumbnails). They survive restarts, updates and `docker compose down`.

To make a backup, stop the app and copy both folders out:

```bash
mkdir backup
docker compose stop
docker compose cp backend:/backend/uploads ./backup/uploads
docker compose cp backend:/backend/data ./backup/data
docker compose start
```

To restore it into an app without any pictures:

```bash
docker compose stop
docker compose cp ./backup/uploads/. backend:/backend/uploads
docker compose cp ./backup/data/. backend:/backend/data
docker compose start
```

## Using the app

1. Add pictures with **+** or drop them anywhere on the page. "Use the sample pictures" adds three ready-made ones.
2. Choose **Box** and drag from corner to corner, or choose **Polygon** and click around the object. Close a polygon
   with a click on its first point.
3. Type a name, or pick one you already used. The same name always has the same colour.
4. **Export** downloads the annotations of the open picture.

| Key | What it does |
| --- | --- |
| `V`, `B`, `P` | Select, box, polygon |
| `Enter` | Close the polygon |
| `Backspace` | Remove the last point of the polygon, or delete the selected shape |
| `Delete` | Delete the selected shape |
| `Esc` | Cancel the drawing, or clear the selection |
| `Ctrl+Z`, `Ctrl+Y` | Undo, redo (`Cmd` on a Mac) |
| `+`, `-`, `0` | Zoom in, zoom out, fit to the screen |

## Export formats

All coordinates are whole pixels of the original picture, counted from its top left corner.

**JSON** (`street.json`) is a list of shapes:

```json
[
  { "type": "box", "x": 338, "y": 926, "w": 466, "h": 148, "label": "car" },
  { "type": "polygon", "points": [[150, 260], [395, 110], [640, 260]], "label": "roof" }
]
```

**COCO JSON** (`street.coco.json`) has `images`, `categories` and `annotations` for that one picture. Every annotation
has a `bbox`, a `segmentation` and an `area`; a box is exported as a polygon with four corners. Ids start from 1 in every
file, so give them new ones when you join several exports into one dataset.

## Development

| Part | Made with |
| --- | --- |
| `backend/` | Python, FastAPI, SQLAlchemy, SQLite, Pillow |
| `frontend/` | React, TypeScript, Vite, plain CSS |
| `e2e/` | Playwright |

You need Python 3.12, 3.13 or 3.14 and Node.js 22 (22.12 or newer) or 24. Docker uses Python 3.13 and Node.js 24. Start the backend and
the frontend in two terminals. If the Docker version is running, stop it first, because both use port 3000.

**1. Backend**, on <http://localhost:8000>:

```bash
cd backend
python -m venv venv
source venv/bin/activate         # Windows: venv\Scripts\activate
pip install -r requirements-dev.txt
uvicorn main:app --reload
```

If you have several versions of Python on Windows, pick one for the second line, for example `py -3.13 -m venv venv`.

**2. Frontend**, on <http://localhost:3000>, passes `/api` on to the backend:

```bash
cd frontend
npm ci
npm run dev
```

Run this way, the backend keeps its data in `backend/uploads` and `backend/data`, apart from the data in Docker.

### Where to find things

```
backend/main.py            all addresses of the API and the live updates
backend/crud.py            reading and writing the database
backend/images.py          checks uploads and makes thumbnails
frontend/src/App.tsx       the page around the picture
frontend/src/components/   drawing area, dialogs, icons
frontend/src/geometry.ts   calculations with boxes and polygons
frontend/src/export.ts     COCO export
frontend/src/store/        saving on the server or in the browser
frontend/src/i18n.ts       texts in all languages
```

Python packages are listed in `requirements.in` and `requirements-dev.in`. The `.txt` files with exact versions are made
from them with `pip-compile` from [pip-tools](https://github.com/jazzband/pip-tools).

## Tests

```bash
cd backend
pytest
```

```bash
cd frontend
npm test
```

The browser tests need the app running on <http://localhost:3000>:

```bash
cd e2e
npm ci
npx playwright install chromium webkit
npm test
```

> [!CAUTION]
> The browser tests **delete all pictures** in the app they run against.

To keep your own pictures safe, test a separate copy with its own data. From the project folder, in Git Bash, Linux or macOS:

```bash
PORT=3001 docker compose -p annotation-test up --build -d
(cd e2e && BASE_URL=http://localhost:3001 npm test)
docker compose -p annotation-test down -v
```

In Windows PowerShell:

```powershell
$env:PORT=3001; docker compose -p annotation-test up --build -d; $env:PORT=$null
cd e2e; $env:BASE_URL="http://localhost:3001"; npm test; $env:BASE_URL=$null; cd ..
docker compose -p annotation-test down -v
```

## API

The app reaches the API at `/api`, for example `http://localhost:3000/api/images/`. While the backend runs on its own, it
also has interactive documentation at <http://localhost:8000/docs>.

| Method and address | What it does |
| --- | --- |
| `GET /images/` | List all pictures |
| `POST /images/` | Upload a picture (form field `file`) |
| `POST /images/bulk` | Upload several pictures (form field `files`) |
| `DELETE /images/{id}` | Delete a picture and its annotations |
| `GET /images/{id}/thumbnail` | Small version of a picture |
| `GET /images/{id}/annotations` | List the annotations of a picture |
| `POST /images/{id}/annotations` | Add annotations |
| `PUT /images/{id}/annotations` | Replace all annotations |
| `DELETE /images/{id}/annotations` | Delete all annotations |
| `GET /images/{id}/download-annotations` | Annotations as a JSON file |
| `WS /ws` | Tells other windows about changes |

Annotations have the same form as in the [JSON export](#export-formats). Names have 1 to 100 characters, boxes must be at
least one pixel wide and high, and polygons need at least three points.

## Settings

All of them are optional.

| Variable | Used by | Default | What it does |
| --- | --- | --- | --- |
| `PORT` | Docker Compose | `3000` | Port of the app |
| `ALLOWED_ORIGINS` | Backend | `http://localhost:3000` | Other sites whose pages may call the API, separated by commas |
| `VITE_API_URL` | Frontend, while building | `/api` | Address of the API |
| `VITE_STORAGE` | Frontend, while building | server | `local` keeps everything in the browser |
| `VITE_HOME_URL` | Frontend, while building | none | Shows a back button that leads to this address |

To set the port, put it in a file named `.env` in the project folder:

```
PORT=8080
```

or only for one start:

```bash
PORT=8080 docker compose up -d                          # Git Bash, Linux, macOS
$env:PORT=8080; docker compose up -d; $env:PORT=$null   # Windows PowerShell
```

## Version without a server

```bash
cd frontend
npm ci
npm run build:portfolio
```

This writes static files to `frontend/dist-portfolio/`, ready to be served under `/annotator/` by any web server.
Pictures and annotations stay in the visitor's browser (IndexedDB), and clearing the site's data there deletes them. The
live demo is made this way.

## Troubleshooting

| Problem | What to do |
| --- | --- |
| `docker compose` can't connect to Docker | Start Docker Desktop and wait until it says it is running |
| `port is already allocated` | Something else uses port 3000. Stop it, or choose another port, see [Settings](#settings) |
| "The pictures can't be loaded right now" | The backend is not running or still starting. Look at `docker compose logs backend` |
| "Not saved" in the header | The connection to the server was lost. Your drawing is still on the page; choose **Try again** before you close it |
| The page looks old after an update | Start with `docker compose up --build -d`; without `--build`, Docker keeps the old version |
