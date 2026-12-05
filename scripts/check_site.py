"""Check every generated route, local resource, and source-content denominator."""
from pathlib import Path
from urllib.parse import urlsplit, unquote
from html.parser import HTMLParser
import json,re,sys,hashlib
from connections import load_connections
ROOT=Path(__file__).resolve().parents[1];OUT=ROOT/'dist'
errors=[];links=0;external_images=set();missing_fragments=[]
private_targets=set(json.loads((ROOT/'content/private-materials.json').read_text()).values())
legacy_aliases=json.loads((ROOT/'content/legacy-link-aliases.json').read_text())
private_file_prefix='https://github.com/gregconradismith/computational-neuroscience-blog-private/blob/main/media/'
class Document(HTMLParser):
    def __init__(self,path):super().__init__(convert_charrefs=True);self.path=path;self.refs=[];self.ids=set();self.content=[];self.level=0;self.content_level=None;self.li_stack=[];self.connections_menu=[];self.section_level=0;self.course_fit_level=None;self.course_refs=[]
    def handle_starttag(self,tag,attrs):
        global links
        a=dict(attrs)
        if a.get('id'):self.ids.add(a['id'])
        if a.get('name'):self.ids.add(a['name'])
        if tag=='li':self.li_stack.append(a.get('id',''))
        if tag=='section':
            self.section_level+=1
            if a.get('id')=='course-fit':self.course_fit_level=self.section_level
        if tag=='a' and a.get('href'):
            if self.li_stack and self.li_stack[-1]=='menu-item-connections':self.connections_menu.append((a['href'],'menu-item-915' in self.li_stack[:-1]))
            if self.course_fit_level is not None:self.course_refs.append(a['href'])
        if tag=='div':
            self.level+=1
            if self.content_level is None and 'entry-content' in a.get('class','').split():self.content_level=self.level
        for key in ['href','src','poster','action']:
            if a.get(key):self.refs.append((tag,key,a[key]));links+=1
        if a.get('srcset'):
            for part in a['srcset'].split(','):
                if part.strip():self.refs.append((tag,'srcset',part.strip().split()[0]))
    def handle_endtag(self,tag):
        if tag=='li' and self.li_stack:self.li_stack.pop()
        if tag=='section':
            if self.course_fit_level==self.section_level:self.course_fit_level=None
            self.section_level-=1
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
    if len(d.connections_menu)!=1 or not d.connections_menu[0][1]:
        errors.append({'page':str(f.relative_to(OUT)),'error':'Connections must appear once under Resources'})
    for tag,key,value in d.refs:
        u=urlsplit(value)
        if tag=='a' and key=='href':
            if u.hostname=='apsc450computationalneuroscience.wordpress.com' and '/'+u.path.strip('/')+'/' in legacy_aliases:
                errors.append({'page':str(f.relative_to(OUT)),'reference':value,'error':'reviewed legacy course link was not migrated'})
            if u.hostname=='subscribe.wordpress.com' or (u.hostname=='wordpress.com' and 'footer_custom_svg' in u.query):
                errors.append({'page':str(f.relative_to(OUT)),'reference':value,'error':'obsolete WordPress interface link'})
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
base='https://apsc450computationalneuroscience.wordpress.com/'
connections=load_connections(ROOT,{urlsplit(p['URL']).path for p in catalog+protected},base)
original_inventory=json.loads((ROOT/'content/original-public-inventory.json').read_text())
assert len(original_inventory)==142
assert all(any(p['ID']==old['ID'] and p['URL']==old['URL'] and p['type']==old['type'] for p in catalog) for old in original_inventory), 'Original public inventory must be retained'
assert len({p['ID'] for p in catalog})==len(catalog)
assert len(index)==len(catalog)+len(connections) and len(protected)==3
assert {p['type'] for p in catalog}=={'page','post'}
assert sum(p['type']=='page' for p in original_inventory)==116
assert sum(p['type']=='post' for p in catalog)==26
expected_search={urlsplit(p['URL']).path.strip('/')+'/' for p in catalog}|{route.lstrip('/') for route in connections}
expected_search.discard('/');expected_search.add('')
if {p['path'] for p in index}!=expected_search:
    errors.append({'error':'Search must include every original page, post, and Connections page exactly once'})
course_targets={(OUT/urlsplit(p['URL']).path.strip('/')/'index.html').resolve() for p in catalog if p['type']=='page'}
def local_target(page,value):
    path=urlsplit(value).path
    if urlsplit(value).scheme or urlsplit(value).netloc:return None
    target=OUT/unquote(path.lstrip('/')) if path.startswith('/') else page.parent/unquote(path)
    return (target/'index.html' if target.is_dir() else target).resolve()
connections_index=(OUT/'connections/index.html').resolve()
for route,note in connections.items():
    f=(OUT/route.strip('/')/'index.html').resolve()
    if f not in docs:
        errors.append({'page':route,'error':'missing Connections page'});continue
    expected=Text();expected.feed(note['body'])
    if normalized(' '.join(expected.out))!=normalized(' '.join(docs[f].content)):
        errors.append({'page':route,'error':'rendered Connections text differs from source'})
    if route=='/connections/':continue
    if note['entry']['source_url'] not in [value for tag,key,value in docs[f].refs if tag=='a' and key=='href']:
        errors.append({'page':route,'error':'missing original reading link'})
    if not any(local_target(f,value) in course_targets for value in docs[f].course_refs):
        errors.append({'page':route,'error':'course-fit section must link to an existing public course page'})
    if connections_index in docs and not any(local_target(connections_index,value)==f for tag,key,value in docs[connections_index].refs if tag=='a' and key=='href'):
        errors.append({'page':route,'error':'Connections index must link to every note'})
    if not any(local_target(f,value)==connections_index for tag,key,value in docs[f].refs if tag=='a' and key=='href'):
        errors.append({'page':route,'error':'missing link back to Connections'})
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
result={'html_files':len(docs),'public_pages':sum(p['type']=='page' for p in catalog),'posts':sum(p['type']=='post' for p in catalog),'connections_pages':len(connections),'protected_shells':3,'search_entries':len(index),'checked_html_references':links,'external_images':sorted(external_images),'historical_missing_fragments':missing_fragments,'errors':errors}
(ROOT/'reports/validation.json').write_text(json.dumps(result,indent=2)+'\n')
print(json.dumps({**result,'historical_missing_fragments':len(missing_fragments)},indent=2))
if not errors and __import__('os').environ.get('GITHUB_ACTIONS') == 'true':
    __import__('subprocess').run(['node', 'scripts/browser-smoke.mjs'], cwd=ROOT, check=True)
sys.exit(bool(errors))
