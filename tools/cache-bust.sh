#!/bin/sh
# Проставляет ?v=<версия> у css/styles.css, js/main.js и js/hero.bundle.js в index.html.
# Запуск из корня репозитория: tools/cache-bust.sh hero7
# Версию нужно поднять после правок этих файлов — у GitHub Pages кэш около 10 минут (max-age=600),
# без смены query браузер может показать старые стили.
set -e
cd "$(dirname "$0")/.."
v=${1:?usage: tools/cache-bust.sh <version>}
python3 - "$v" <<'PY'
import re, sys
from pathlib import Path
v = sys.argv[1]
p = Path("index.html")
s = p.read_text()
# Только в href/src, комментарии не трогаем.
def sub(attr, name, text):
    pat = rf'({attr}="){re.escape(name)}(?:\?v=[^"]+)?"'
    text2, n = re.subn(pat, rf'\1{name}?v={v}"', text)
    if n == 0:
        raise SystemExit(f"not found in index.html: {attr}=\"{name}\"")
    return text2
s = sub("href", "css/styles.css", s)
s = sub("src", "js/hero.bundle.js", s)
s = sub("src", "js/main.js", s)
p.write_text(s)
print("cache-bust", v)
PY
