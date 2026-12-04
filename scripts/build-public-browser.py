"""Keep the public Pages browser entry in sync without exposing generic basenames."""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def entry():
    app = (ROOT / 'index.html').read_text()
    if '{% endraw %}' in app:
        raise ValueError('An endraw tag in the editor would escape the Jekyll wrapper.')
    assert app.count('href="manifest.webmanifest"') == 1
    app = app.replace('href="manifest.webmanifest"', 'href="zone-sketch-browser.webmanifest"')
    return '---\nlayout: null\npermalink: /index.html\n---\n{% raw %}' + app + '{% endraw %}'


if __name__ == '__main__':
    (ROOT / 'public-closure/public-browser-entry.html').write_text(entry())
    (ROOT / 'zone-sketch-browser.webmanifest').write_bytes((ROOT / 'manifest.webmanifest').read_bytes())
