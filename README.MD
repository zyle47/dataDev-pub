# Image Annotation Tool

Upload pictures, draw boxes and polygons on them, give each one a name and export the result as JSON or COCO.

![The app in the light and the dark theme](docs/app.webp)

I built the first version in June 2025 as a task for a job application, and got the job. This is the same app after a
thorough clean-up: a new interface, a light and a dark theme, and fixes for the bugs that could lose annotations.

## What it does

- Boxes and polygons that can be moved, resized, renamed and deleted, with undo and redo
- Saves every change by itself, and shows it in other open windows right away
- Zoom and pan with the mouse or two fingers; works on a phone too
- Exports plain JSON or COCO, which most training tools can read
- English, Serbian and German

## Run it

With [Docker](https://www.docker.com/):

```bash
git clone https://github.com/zyle47/dataDev-pub.git
cd dataDev-pub
docker compose up --build
```

Then open http://localhost:3000. Another port: `PORT=8080 docker compose up`.

Pictures and annotations are kept in Docker volumes, so they survive a restart. There are no user accounts: everybody
who can open the address sees and can change everything. Use it on your own computer or network.

### Without a server

```bash
cd frontend
npm install
npm run build:portfolio
```

This makes a version of static files in `dist-portfolio/`, meant to be served under `/annotator/`. Pictures and
annotations stay in the visitor's browser (IndexedDB) and nothing is uploaded.

## Work on it

You need Python 3.13 and Node.js 24.

```bash
cd backend
python -m venv venv
source venv/bin/activate        # Windows: venv\Scripts\activate
pip install -r requirements-dev.txt
uvicorn main:app --reload       # http://localhost:8000/docs
```

```bash
cd frontend
npm install
npm run dev                     # http://localhost:3000
```

| Folder | What is in it |
| --- | --- |
| `backend/` | FastAPI and SQLite: pictures, annotations, WebSocket for live updates |
| `frontend/` | React and TypeScript, built with Vite. `src/store/` has the two ways of saving: server and browser |
| `e2e/` | Playwright tests that use the app like a person would |

## Tests

```bash
cd backend && pytest
cd frontend && npm test
cd e2e && npm install && npx playwright install chromium webkit && npm test
```

The last one needs the app running on http://localhost:3000, or set `BASE_URL`. **It deletes all pictures in that app
first**, so don't point it at one you use.
