from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import RedirectResponse
from fastapi.staticfiles import StaticFiles

from backend import data
from backend.api import clear_models, load_models, models, router

FRONTEND_DIR = Path(__file__).resolve().parent.parent / "frontend"


@asynccontextmanager
async def lifespan(app: FastAPI):
    load_models()
    data.load_data()
    rating_vectorizer = models["rating"].named_steps["prep"].named_transformers_["tags"]
    data.build_similarity(rating_vectorizer)
    yield
    clear_models()
    data.clear_data()


app = FastAPI(
    title="Steam Dev Helper ML API",
    description="API serving Steam game price tier and rating prediction models.",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(router)


@app.api_route("/", methods=["GET", "HEAD"], include_in_schema=False)
def root_redirect():
    return RedirectResponse("/app/index/index.html")


app.mount("/app", StaticFiles(directory=FRONTEND_DIR, html=True), name="frontend")
