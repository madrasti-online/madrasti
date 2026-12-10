"""One public picture for an account and its tutor directory listing (including older rows)."""
from urllib.parse import urlsplit

from app.core.config import settings


def account_photo(avatar: str | None, tutor_photo: str | None = None) -> str | None:
    for candidate in (avatar, tutor_photo):
        raw = (candidate or "").strip()
        if not raw:
            continue
        if raw.startswith("//"):
            raw = "https:" + raw
        try:
            url = urlsplit(raw)
            origin = urlsplit(settings.api_public_url)
            if url.scheme in ("http", "https") and url.hostname:
                # Preserve external CDN URLs, including their encoded signatures.
                old_hub = origin.hostname == "api.madrasti.online" and url.hostname in (
                    "www.madrasti.online", "madrasti.online", "localhost", "127.0.0.1", "::1",
                )
                upgrade = origin.netloc == url.netloc and url.scheme == "http" and origin.scheme == "https"
                if url.path.startswith("/uploads/") and (old_hub or upgrade):
                    return origin._replace(path=url.path, query=url.query, fragment=url.fragment).geturl()
                return raw
            if not url.scheme and not url.netloc and raw.lstrip("/").startswith("uploads/"):
                return origin._replace(path="/" + url.path.lstrip("/"), query=url.query, fragment=url.fragment).geturl()
        except ValueError:
            continue
    return None
