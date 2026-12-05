"""Advisory reachability audit for public external links and the deployed ADOPT site."""
from concurrent.futures import ThreadPoolExecutor
from collections import Counter, defaultdict
from html.parser import HTMLParser
from pathlib import Path
from threading import Semaphore
from urllib.parse import urlsplit, urldefrag
from urllib.request import Request, urlopen
from urllib.error import HTTPError, URLError
import json, subprocess

ROOT = Path(__file__).resolve().parents[1]
HOST = 'inaf-adopt.github.io'
urls = defaultdict(set)
class Links(HTMLParser):
    def __init__(self, source):
        super().__init__(convert_charrefs=True)
        self.source = source
    def handle_starttag(self, tag, attrs):
        values = dict(attrs)
        for key in ('href','src','poster'):
            value = values.get(key)
            if value:
                add(value,self.source)
    handle_startendtag = handle_starttag

def add(value, source):
    if not isinstance(value,str) or not value.startswith(('https://','http://')):
        return
    url = urlsplit(value)
    if not url.hostname or url.username or url.password or url.hostname == HOST:
        return
    if url.hostname in ('localhost','127.0.0.1') or url.hostname.endswith('.local'):
        return
    urls[urldefrag(value)[0]].add(source)

def scan(value, source):
    if isinstance(value,str):
        add(value, source)
    elif isinstance(value,list):
        for v in value:
            scan(v,source)
    elif isinstance(value,dict):
        for v in value.values():
            scan(v,source)

for file in ROOT.glob('*.html'):
    parser = Links(file.name)
    parser.feed(file.read_text(encoding='utf-8'))

for file in ('site-data.js','people-data.js','project-papers.js','member-publications.js','instrument-science-papers.js'):
    # Evaluate repository data only; no browser, network or page scripts.
    data = subprocess.check_output(['node','-e',
        'global.window={};require("./"+process.argv[1]);console.log(JSON.stringify(window));',file],
        cwd=ROOT, text=True)
    scan(json.loads(data),file)

# Do not call form endpoints or analytics/visitor counters. Test public resource URLs only.
semaphores = {urlsplit(u).hostname:Semaphore(2) for u in urls}
def probe(url):
    host = urlsplit(url).hostname
    gate = semaphores.get(host, Semaphore(1))
    with gate:
        last = None
        for method in ('HEAD','GET'):
            headers = {'User-Agent':'ADOPT-Website-Link-Audit/1.0','Accept':'*/*'}
            if method == 'GET':
                headers['Range']='bytes=0-4095'
            try:
                with urlopen(Request(url,headers=headers,method=method),timeout=7) as response:
                    return ('reachable',response.status,url,response.geturl())
            except HTTPError as exc:
                last = (exc.code,str(exc))
            except (URLError,TimeoutError,OSError,ValueError) as exc:
                last = (0,str(exc))
        status, detail = last
        kind = 'not-found' if status in (404,410) else 'inconclusive'
        return (kind,status,url,detail[:240])

counts = Counter()
print(f'External URLs to check: {len(urls)}',flush=True)
with ThreadPoolExecutor(max_workers=10) as pool:
    for kind,status,url,detail in pool.map(probe,sorted(urls)):
        counts[kind] += 1
        if kind != 'reachable':
            print(f'{kind.upper()} {status} {url} | {", ".join(sorted(urls[url]))} | {detail}',flush=True)
print('EXTERNAL AUDIT TOTALS:',json.dumps(dict(counts)),flush=True)

for path in ('index.html','projects.html','people.html','project-plato.html','project-mezzocielo.html',
             'federico-battaini.html','members/federico-battaini.json','sitemap.xml'):
    kind,status,url,detail = probe(f'https://{HOST}/{path}')
    print(f'DEPLOYED {kind} {status} {url}',flush=True)
print('Advisory only: 404/410 responses need confirmation; 403/429/timeouts may be automated-access restrictions.',flush=True)
