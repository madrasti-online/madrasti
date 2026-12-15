#!/usr/bin/env python3
"""Insert /mcp-lovable nginx locations before existing /mcp on api.madrasti.online."""
from pathlib import Path

path = Path("/www/server/panel/vhost/nginx/api.madrasti.online.conf")
text = path.read_text(encoding="utf-8")
if "mcp-lovable" in text:
    print("NGINX_ALREADY_HAS_MCP_LOVABLE")
    raise SystemExit(0)

snippet = """
    location ^~ /mcp-lovable/ {
        proxy_pass http://127.0.0.1:8030/;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header Authorization $http_authorization;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto https;
        proxy_buffering off;
        proxy_request_buffering off;
        proxy_read_timeout 3600s;
    }
    location = /mcp-lovable {
        return 302 /mcp-lovable/mcp;
    }
"""
needle = "    location ^~ /mcp {"
if needle not in text:
    raise SystemExit("could not find existing /mcp location to insert before")
path.write_text(text.replace(needle, snippet + "\n" + needle, 1), encoding="utf-8")
print("INSERTED")
