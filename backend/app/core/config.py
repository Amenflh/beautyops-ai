from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

ROOT = Path(__file__).resolve().parents[3]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=ROOT / ".env", extra="ignore")

    database_url: str = "postgresql+psycopg://beautyops:beautyops_local@localhost:5440/beautyops"
    app_secret: str
    access_token_minutes: int = 480
    cookie_secure: bool = False

    public_url: str = "http://localhost:3010"  # written in the QR code of the batch labels

    demo_password: str
    demo_tools: bool = False
    automation: bool = True  # lets the agents run on their own schedule

    public_demo: bool = False  # opens the application without a password, for an online demo with fictional data only
    cron_secret: str = ""  # the hosting platform sends it with the daily refresh

    ai_provider: Literal["auto", "ollama", "demo"] = "auto"
    ollama_base_url: str = "http://localhost:11434"
    ollama_model: str = "qwen2.5:3b"
    ollama_timeout: float = 90

    odoo_mode: Literal["demo", "odoo"] = "demo"
    odoo_url: str = ""
    odoo_db: str = ""
    odoo_username: str = ""
    odoo_api_key: str = ""

    @field_validator("database_url")
    @classmethod
    def _driver(cls, url: str) -> str:
        """Hosted databases give a plain postgres:// address. SQLAlchemy needs the name of the driver."""
        scheme, _, rest = url.partition("://")
        return f"postgresql+psycopg://{rest}" if scheme in ("postgres", "postgresql") else url


@lru_cache
def get_settings() -> Settings:
    return Settings()
