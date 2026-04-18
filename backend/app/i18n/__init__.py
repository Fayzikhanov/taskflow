import json
import os
from typing import Dict

_translations: Dict[str, Dict] = {}
_BASE_DIR = os.path.dirname(os.path.abspath(__file__))

def _load_translations():
    global _translations
    for lang in ("ru", "uz", "en"):
        filepath = os.path.join(_BASE_DIR, f"{lang}.json")
        try:
            with open(filepath, "r", encoding="utf-8") as f:
                _translations[lang] = json.load(f)
        except FileNotFoundError:
            _translations[lang] = {}

_load_translations()


def t(key: str, lang: str = "ru") -> str:
    """
    Get translation by dot-notation key (e.g. 'nav.board').
    Falls back to Russian, then to key itself.
    """
    value = _resolve(key, lang)
    if value is not None:
        return value
    if lang != "ru":
        value = _resolve(key, "ru")
        if value is not None:
            return value
    return key


def _resolve(key: str, lang: str):
    data = _translations.get(lang, {})
    parts = key.split(".")
    for part in parts:
        if isinstance(data, dict):
            data = data.get(part)
        else:
            return None
    if isinstance(data, (str, list)):
        return data
    return None
