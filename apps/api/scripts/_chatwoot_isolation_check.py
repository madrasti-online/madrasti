"""Live isolation check. Reads /tmp/madrasti_cw_out.json. Never prints tokens."""

from __future__ import annotations

import json
import urllib.error
import urllib.request

DATA = "/tmp/madrasti_cw_out.json"


def get(url: str, token: str) -> int:
    req = urllib.request.Request(url, headers={"api_access_token": token})
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            return int(resp.status)
    except urllib.error.HTTPError as exc:
        return int(exc.code)


def main() -> None:
    d = json.load(open(DATA, encoding="utf-8"))
    token = d["api_token"]
    aid = int(d["account_id"])
    other = 1 if aid != 1 else 2
    base = "https://chat.menasim.com"
    own = get(f"{base}/api/v1/accounts/{aid}/inboxes", token)
    foreign = get(f"{base}/api/v1/accounts/{other}/inboxes", token)
    profile = get(f"{base}/api/v1/profile", token)
    print("own_inboxes", own, "foreign_inboxes", foreign, "profile", profile)
    if own >= 400:
        raise SystemExit("Madrasti token cannot read its own inboxes")
    if foreign < 400:
        raise SystemExit("Madrasti token unexpectedly reached another account")
    print("isolation_ok")


if __name__ == "__main__":
    main()
