"""Check every generated route, local resource, and source-content denominator."""
from pathlib import Path
from urllib.parse import urlsplit, unquote
from html.parser import HTMLParser
import json,re,sys,hashlib
ROOT=Path(__file__).resolve().parents[1];OUT=ROOT/'dist'
errors=[];links=0;external_images=set();missing_fragments=[]
private_targets=set(json.loads((ROOT/'content/private-materials.json').read_text()).values())
private_file_prefix='https://github.com/gregconradismith/computational-neuroscience-blog-private/blob/main/media/'
class Document(HTMLParser):
    def __init__(self,path):super().__init__(convert_charrefs=True);self.path=path;self.refs=[];self.ids=set();self.content=[];self.level=0;self.content_level=None
    def handle_starttag(self,tag,attrs):
        global links
        a=dict(attrs)
        if a.get('id'):self.ids.add(a['id'])
        if a.get('name'):self.ids.add(a['name'])
        if tag=='div':
            self.level+=1
            if self.content_level is None and 'entry-content' in a.get('class','').split():self.content_level=self.level
        for key in ['href','src','poster','action']:
            if a.get(key):self.refs.append((tag,key,a[key]));links+=1
        if a.get('srcset'):
            for part in a['srcset'].split(','):
                if part.strip():self.refs.append((tag,'srcset',part.strip().split()[0]))
    def handle_endtag(self,tag):
        if tag=='div':
            if self.content_level==self.level:self.content_level=None
            self.level-=1
    def handle_data(self,data):
        if self.content_level is not None:self.content.append(data)
class Text(HTMLParser):
    def __init__(self):super().__init__();self.out=[]
    def handle_data(self,data):self.out.append(data)
def normalized(text):return ' '.join(text.split())
docs={}
for f in OUT.rglob('*.html'):
    d=Document(f);d.feed(f.read_text());docs[f.resolve()]=d
for f,d in docs.items():
    for tag,key,value in d.refs:
        u=urlsplit(value)
        if value.startswith(private_file_prefix) and value not in private_targets:
            errors.append({'page':str(f.relative_to(OUT)),'reference':value,'error':'unknown private document target'})
        if u.scheme or u.netloc:
            if tag=='img' and key=='src' and u.scheme in ['http','https']:external_images.add(value)
            continue
        if not u.path:target=f
        elif u.path.startswith('/'):target=OUT/unquote(u.path.lstrip('/'))
        else:target=f.parent/unquote(u.path)
        if target.is_dir():target=target/'index.html'
        target=target.resolve()
        if not target.exists():errors.append({'page':str(f.relative_to(OUT)),'reference':value,'error':'missing local target'})
        elif u.fragment and target in docs and unquote(u.fragment) not in docs[target].ids:
            missing_fragments.append({'page':str(f.relative_to(OUT)),'reference':value})
catalog=json.loads((ROOT/'content/catalog.json').read_text());protected=json.loads((ROOT/'content/protected.json').read_text())
for p in catalog:
    path=unquote(urlsplit(p['URL']).path).strip('/')
    f=(OUT/path/'index.html').resolve()
    if f not in docs:errors.append({'ID':p['ID'],'error':'missing published content route'});continue
    expected=Text();expected.feed((ROOT/p['source']).read_text())
    if normalized(' '.join(expected.out))!=normalized(' '.join(docs[f].content)):
        errors.append({'ID':p['ID'],'error':'rendered article text differs from editable source'})
index=json.loads((OUT/'search-index.json').read_text())
assert len(catalog)==142 and len(index)==142 and len(protected)==3
assert {p['type'] for p in catalog}=={'page','post'}
assert len([p for p in catalog if p['type']=='page'])==116
for p in protected:
    f=OUT/unquote(urlsplit(p['URL']).path).strip('/')/'index.html'
    text=f.read_text()
    expected='https://github.com/gregconradismith/computational-neuroscience-blog-private/blob/main/READINGS.md' if p['ID']==1506 else p['URL']
    if expected not in text:errors.append({'ID':p['ID'],'error':'protected source boundary missing'})
for asset in json.loads((ROOT/'reports/media.json').read_text())['files']:
    f=ROOT/'media'/asset['file']
    if hashlib.sha256(f.read_bytes()).hexdigest()!=asset['sha256']:errors.append({'file':asset['file'],'error':'media hash mismatch'})
for f in OUT.rglob('*.css'):
    for value in re.findall(r'url\(["\']?([^"\')]+)',f.read_text()):
        if value.startswith(('data:','http:','https:','#')):continue
        target=(f.parent/unquote(value.split('#')[0].split('?')[0])).resolve()
        if not target.exists():errors.append({'file':str(f.relative_to(OUT)),'reference':value,'error':'missing stylesheet asset'})
assert not list(OUT.rglob('*.pdf')), 'Reading PDFs must not be in the public site'
assert not list((ROOT/'media').rglob('*.pdf')), 'Reading PDFs must not be in public source'
result={'html_files':len(docs),'public_pages':116,'posts':26,'protected_shells':3,'search_entries':len(index),'checked_html_references':links,'external_images':sorted(external_images),'historical_missing_fragments':missing_fragments,'errors':errors}
(ROOT/'reports/validation.json').write_text(json.dumps(result,indent=2)+'\n')
print(json.dumps({**result,'historical_missing_fragments':len(missing_fragments)},indent=2))
if not errors and __import__('os').environ.get('GITHUB_ACTIONS') == 'true':
    __import__('subprocess').run(['node', 'scripts/browser-smoke.mjs'], cwd=ROOT, check=True)
sys.exit(bool(errors))
