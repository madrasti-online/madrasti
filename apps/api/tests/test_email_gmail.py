from app.services.email_gmail import prepare_email_html


EN = """<!DOCTYPE html><html lang="en"><body>
<p>Hello</p>
<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/></svg>
</body></html>"""

AR = """<!DOCTYPE html><html lang="ar" dir="rtl"><body>
<p>مرحباً</p>
<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/></svg>
</body></html>"""


def test_prepare_replaces_svg_and_keeps_one_document():
    html = prepare_email_html(EN + "\n" + AR)
    assert "<svg" not in html.lower()
    assert html.lower().count("<html") == 1
    assert html.lower().count("<!doctype") == 1
    assert "/email-icons/" in html
    assert 'dir="rtl"' in html
    assert "مرحباً" in html
    assert "Hello" in html
    assert "viewport" in html
    assert "display:flex" not in html
    assert prepare_email_html(html) == html
