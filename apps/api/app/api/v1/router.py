from fastapi import APIRouter

from app.api.v1 import admin_control, admin_email, admin_settings, auth, health, legal, modules_api, oauth, pricing, public_i18n
from app.modules import mount_via_registry
from app.modules.engagement import webhook_router

api_router = APIRouter()
api_router.include_router(health.router)
api_router.include_router(auth.router)
api_router.include_router(oauth.router)
api_router.include_router(admin_settings.router)
api_router.include_router(admin_email.router)
api_router.include_router(admin_control.router)
api_router.include_router(legal.router)
api_router.include_router(public_i18n.router)
api_router.include_router(modules_api.router)
api_router.include_router(pricing.router)
mount_via_registry(api_router)
api_router.include_router(webhook_router)
