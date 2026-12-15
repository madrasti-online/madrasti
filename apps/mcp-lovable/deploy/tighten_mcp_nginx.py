#!/usr/bin/env python3
from pathlib import Path

p = Path("/www/server/panel/vhost/nginx/api.madrasti.online.conf")
t = p.read_text(encoding="utf-8")
if "location = /mcp {" in t and "location ^~ /mcp/" in t:
    print("ALREADY_TIGHT")
    raise SystemExit(0)

old = """    location ^~ /mcp {
        proxy_pass http://127.0.0.1:8026;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header Authorization $http_authorization;
        proxy_set_header X-Forwarded-Proto https;
        proxy_buffering off;
        proxy_read_timeout 3600s;
    }"""
new = """    location = /mcp {
        proxy_pass http://127.0.0.1:8026;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header Authorization $http_authorization;
        proxy_set_header X-Forwarded-Proto https;
        proxy_buffering off;
        proxy_read_timeout 3600s;
    }
    location ^~ /mcp/ {
        proxy_pass http://127.0.0.1:8026;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header Authorization $http_authorization;
        proxy_set_header X-Forwarded-Proto https;
        proxy_buffering off;
        proxy_read_timeout 3600s;
    }"""
if old not in t:
    raise SystemExit("PATTERN_MISS")
p.write_text(t.replace(old, new, 1), encoding="utf-8")
print("TIGHTENED")
