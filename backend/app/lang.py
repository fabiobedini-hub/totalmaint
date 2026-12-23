"""The app's languages: English, Norwegian (bokmål) and Italian.

Texts that live in the backend (e-mails, permission names, role names, templates, the
calendar feed) come in all three. `pick(lang, en, no, it)` chooses one; unknown → English.
"""
LANGS = ("en", "no", "it")
INDEX = {"en": 0, "no": 1, "it": 2}


def norm(lang: str | None) -> str:
    return lang if lang in LANGS else "en"


def pick(lang: str | None, en, no, it):
    return (en, no, it)[INDEX[norm(lang)]]


def default_group_name(lang: str | None) -> str:
    return pick(lang, "My group", "Min gruppe", "Il mio gruppo")


def localized(stored: str | None, i18n: str | None, lang: str | None) -> str | None:
    """Text copied from a template keeps all three languages in a JSON column ({"en","no","it"}).
    Show it in the reader's language; text the user typed (no JSON) is shown as written."""
    if i18n:
        import json
        try:
            d = json.loads(i18n)
        except ValueError:
            d = None
        if isinstance(d, dict):
            return d.get(norm(lang)) or d.get("en") or stored
    return stored


def as_json(d: dict | None) -> str | None:
    """{"en","no","it"} -> JSON for the *_i18n columns; None if there is nothing to translate."""
    if not d or not any((d.get(x) or "").strip() for x in LANGS):
        return None
    import json
    return json.dumps({x: (d.get(x) or "").strip() for x in LANGS}, ensure_ascii=False)
