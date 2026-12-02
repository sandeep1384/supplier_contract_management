from fastapi import APIRouter

from app.api.routes import admin, auth, contracts, workspace

api_router = APIRouter()
api_router.include_router(auth.router)
api_router.include_router(contracts.router)
api_router.include_router(workspace.router)
api_router.include_router(admin.router)
