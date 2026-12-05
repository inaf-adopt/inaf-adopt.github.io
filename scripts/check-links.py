"""Check static internal URLs and fragment targets without contacting external services."""
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlsplit, unquote
from xml.etree import ElementTree
import re, sys

ROOT = Path(__file__).resolve().parents[1]
HOST = 'inaf-adopt.github.io'
class Page(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.refs = []
        self.ids = set()
    def handle_starttag(self, tag, attrs):
        values = dict(attrs)
        if values.get('id'):
            self.ids.add(values['id'])
        if tag == 'a' and values.get('name'):
            self.ids.add(values['name'])
        for key in ('href','src','poster','action'):
            if values.get(key):
                self.refs.append(values[key])
        if tag == 'meta':
            if values.get('property') in ('og:url','og:image') and values.get('content'):
                self.refs.append(values['content'])
            if values.get('http-equiv','').lower() == 'refresh':
                match = re.search(r'url\s*=\s*(.+)', values.get('content',''), re.I)
                if match:
                    self.refs.append(match.group(1).strip("\x22\x27"))
    handle_startendtag = handle_starttag

pages = {}
for path in ROOT.glob('*.html'):
    parser = Page()
    parser.feed(path.read_text(encoding='utf-8'))
    pages[path.name] = parser
errors = []
warnings = []
checked = 0

def check(source, ref):
    global checked
    url = urlsplit(ref)
    if url.scheme and url.scheme not in ('http','https'):
        return
    if url.netloc and url.hostname != HOST:
        return
    target = ROOT / unquote(url.path).lstrip('/') if url.path else ROOT / (source if not url.netloc else 'index.html')
    if target.is_dir():
        target = target / 'index.html'
    checked += 1
    if not target.is_file():
        errors.append(f'{source}: missing {ref}')
    elif url.fragment and target.name in pages and unquote(url.fragment) not in pages[target.name].ids:
        warnings.append(f'{source}: verify dynamic or missing anchor {ref}')

for source, page in pages.items():
    for ref in page.refs:
        check(source, ref)
for item in ElementTree.parse(ROOT/'sitemap.xml').getroot():
    for loc in item:
        if loc.tag.endswith('loc') and loc.text:
            check('sitemap.xml', loc.text)
for warning in sorted(set(warnings)):
    print('ANCHOR REVIEW:', warning)
for error in sorted(set(errors)):
    print('BROKEN:', error)
print(f'Checked {checked} internal references in {len(pages)} HTML pages and sitemap; {len(set(errors))} missing files, {len(set(warnings))} anchor review items.')
sys.exit(bool(errors))
