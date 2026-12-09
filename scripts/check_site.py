"""Check every generated route, local resource, and source-content denominator."""
from pathlib import Path
from urllib.parse import urlsplit, unquote
from html.parser import HTMLParser
import json,re,sys,hashlib,posixpath
from connections import load_connections, load_connection_lessons
from simulators import load_simulators
from private_links import is_private_cn_url, is_registered_instructor_note, is_allowed_instructor_reference
ROOT=Path(__file__).resolve().parents[1];OUT=ROOT/'dist'
errors=[];links=0;external_images=set();missing_fragments=[]
simulators=load_simulators(ROOT)
simulator_outputs={(OUT/app['route'].strip('/')/'index.html').resolve() for app in simulators}
private_targets=set(json.loads((ROOT/'content/private-materials.json').read_text()).values())
legacy_aliases=json.loads((ROOT/'content/legacy-link-aliases.json').read_text())
calendar_policy=json.loads((ROOT/'content/calendar-policy.json').read_text())
post_policy=json.loads((ROOT/'content/post-policy.json').read_text())
gallery_policy=json.loads((ROOT/'content/gallery-policy.json').read_text())
page_policy=json.loads((ROOT/'content/page-policy.json').read_text())
retired_page_outputs={(OUT/entry['path'].strip('/')/'index.html').resolve() for entry in page_policy['retired']}
retired_gallery_outputs={(OUT/entry['path'].strip('/')/'index.html').resolve() for entry in gallery_policy['retired']}
retired_calendar_outputs={(OUT/entry['path'].strip('/')/'index.html').resolve() for entry in calendar_policy['retired']}
reading_access=json.loads((ROOT/'content/reading-access.json').read_text())
gallery_pending={entry['url'] for entry in reading_access['gallery_pending_projects']}
instructor_notes=json.loads((ROOT/'content/instructor-notes.json').read_text())
registered_instructor_notes=frozenset(instructor_notes.values())
class Document(HTMLParser):
    def __init__(self,path):super().__init__(convert_charrefs=True);self.path=path;self.refs=[];self.reference_contexts=[];self.instructor_note_refs=[];self.notes_navigation=[];self.ids=set();self.content=[];self.level=0;self.content_level=None;self.li_stack=[];self.connections_menu=[];self.section_level=0;self.course_fit_level=None;self.course_refs=[];self.refresh=None;self.noindex=False
    def handle_starttag(self,tag,attrs):
        global links
        a=dict(attrs)
        if tag=='nav':self.notes_navigation.append('instructor-notes-navigation' in a.get('class','').split())
        in_notes_navigation=any(self.notes_navigation)
        if tag=='a' and a.get('href') and in_notes_navigation:self.instructor_note_refs.append(a['href'])
        if tag=='meta' and a.get('http-equiv','').lower()=='refresh':self.refresh=a.get('content')
        if tag=='meta' and a.get('name')=='robots':self.noindex='noindex' in a.get('content','')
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
            if a.get(key):
                self.refs.append((tag,key,a[key]));self.reference_contexts.append((tag,key,a[key],in_notes_navigation));links+=1
        if a.get('srcset'):
            for part in a['srcset'].split(','):
                if part.strip():
                    value=part.strip().split()[0];self.refs.append((tag,'srcset',value));self.reference_contexts.append((tag,'srcset',value,in_notes_navigation))
    def handle_endtag(self,tag):
        if tag=='nav' and self.notes_navigation:self.notes_navigation.pop()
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
    if f not in retired_calendar_outputs|retired_gallery_outputs|retired_page_outputs|simulator_outputs and (len(d.connections_menu)!=1 or not d.connections_menu[0][1]):
        errors.append({'page':str(f.relative_to(OUT)),'error':'Connections must appear once under Resources'})
    for tag,key,value,in_notes_navigation in d.reference_contexts:
        u=urlsplit(value)
        course_path=u.path.rstrip('/')+'/'
        if (u.hostname=='scienceauthority.wordpress.com'
            or (u.hostname=='gregconradismith.github.io' and course_path.startswith('/science-and-authority-blog/'))
            or (u.hostname=='github.com' and course_path.startswith(('/gregconradismith/science-and-authority-blog/','/gregconradismith/science-and-authority-blog-private/')))):
            errors.append({'page':str(f.relative_to(OUT)),'reference':value,'error':'links into the separate SA course are not allowed'})
        if tag=='a' and key=='href':
            if 'roster' in u.path.lower():
                errors.append({'page':str(f.relative_to(OUT)),'reference':value,'error':'roster links must not be published'})
            if u.hostname=='apsc450computationalneuroscience.wordpress.com' and '/'+u.path.strip('/')+'/' in legacy_aliases:
                errors.append({'page':str(f.relative_to(OUT)),'reference':value,'error':'reviewed legacy course link was not migrated'})
            if u.hostname=='subscribe.wordpress.com' or (u.hostname=='wordpress.com' and 'footer_custom_svg' in u.query):
                errors.append({'page':str(f.relative_to(OUT)),'reference':value,'error':'obsolete WordPress interface link'})
        # The only private link is each lesson's exact registered notes-footer
        # anchor. Student readings never point into any private CN repository.
        if is_private_cn_url(value) and not is_allowed_instructor_reference(
                tag,key,value,registered_instructor_notes,in_notes_navigation=in_notes_navigation):
            kind='Gallery project file access pending' if value in gallery_pending and f== (OUT/'gallery/index.html').resolve() else 'private GitHub target is not the registered Instructor Notes footer'
            errors.append({'page':str(f.relative_to(OUT)),'reference':value,'error':kind})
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
# Standalone apps use their own controls, while retaining every global link/privacy check.
for app in simulators:
    page=(OUT/app['route'].strip('/')/'index.html').resolve()
    if page not in docs:
        errors.append({'page':app['route'],'error':'missing declared simulator'})
        continue
    for name in app['files']:
        target=page.parent/name
        if not target.exists() or target.read_bytes()!=(app['source_dir']/name).read_bytes():
            errors.append({'page':app['route'],'file':name,'error':'simulator runtime differs from source'})
    lesson=(OUT/app['lesson'].strip('/')/'index.html').resolve()
    returns=[]
    for tag,key,value in docs[page].refs:
        u=urlsplit(value)
        if tag=='a' and key=='href' and not u.scheme and not u.netloc:
            target=(OUT/u.path.lstrip('/') if u.path.startswith('/') else page.parent/u.path)
            if target.is_dir():target=target/'index.html'
            returns.append(target.resolve())
    if lesson not in returns:
        errors.append({'page':app['route'],'error':'simulator needs a link back to its assigned lesson'})
catalog=json.loads((ROOT/'content/catalog.json').read_text());protected=json.loads((ROOT/'content/protected.json').read_text())
lesson_reviews=json.loads((ROOT/'content/lesson-reviews.json').read_text())
for p in catalog:
    path=unquote(urlsplit(p['URL']).path).strip('/')
    f=(OUT/path/'index.html').resolve()
    if f not in docs:errors.append({'ID':p['ID'],'error':'missing published content route'});continue
    expected=Text();expected.feed((ROOT/p['source']).read_text())
    if normalized(' '.join(expected.out))!=normalized(' '.join(docs[f].content)):
        errors.append({'ID':p['ID'],'error':'rendered article text differs from editable source'})
# Each reviewed lesson links once to its own private companion note, below the article.
assert set(instructor_notes) <= {str(p['ID']) for p in catalog if p['type']=='page'}
for p in catalog:
    page=(OUT/unquote(urlsplit(p['URL']).path).strip('/')/'index.html').resolve()
    rendered=page.read_text()
    marker='class="instructor-notes-navigation"'
    target=instructor_notes.get(str(p['ID']))
    assert rendered.count(marker)==int(bool(target)), 'Only lessons with notes get a footer link'
    assert docs[page].instructor_note_refs==([target] if target else []), 'Only this lesson’s registered note belongs in its footer'
    if target:
        assert is_registered_instructor_note(target,registered_instructor_notes), 'Instructor Notes must stay in the private CN instructor repository'
        assert rendered.index(marker)>rendered.index('</article>'), 'Keep Instructor Notes outside the lecture article'
        assert ('a','href',target) in docs[page].refs
        assert '>Instructor Notes</a>' in rendered
for p in catalog:
    if p['ID'] in set(reading_access['lesson_ids']):
        page=OUT/unquote(urlsplit(p['URL']).path).strip('/')/'index.html'
        rendered=page.read_text()
        assert rendered.count('class="reading-access"')==1
        assert rendered.index('class="reading-access"')>rendered.index('</article>')
        assert 'Blackboard → Course Content → Readings' in rendered
index=json.loads((OUT/'search-index.json').read_text())
base='https://apsc450computationalneuroscience.wordpress.com/'
connections=load_connections(ROOT,{urlsplit(p['URL']).path for p in catalog+protected},base)
original_inventory=json.loads((ROOT/'content/original-public-inventory.json').read_text())
assert len(original_inventory)==142
# Explicit calendar, post, and Gallery retirements leave every other original page intact.
retired_by_id={entry['ID']:entry for entry in calendar_policy['retired']}
assert len(retired_by_id)==4
assert all(any(old['ID']==key and old['type']=='page' and urlsplit(old['URL']).path==entry['path'] for old in original_inventory) for key,entry in retired_by_id.items())
retired_post_ids={entry['ID'] for entry in post_policy['retired_posts']}
assert retired_post_ids=={old['ID'] for old in original_inventory if old['type']=='post'}
retired_page_ids={entry['ID'] for entry in page_policy['retired']}
assert retired_page_ids=={2063,1124,912}, 'Only the three approved blank drafts are retired'
for entry in page_policy['retired']:
    assert entry['target']=='/'
    assert any(old['ID']==entry['ID'] and old['type']=='page' and urlsplit(old['URL']).path==entry['path'] for old in original_inventory)
    assert entry['ID'] not in {p['ID'] for p in catalog}
    assert not (ROOT/entry['source']).exists()
    f=(OUT/entry['path'].strip('/')/'index.html').resolve()
    expected=posixpath.relpath('.',entry['path'].strip('/'))+'/'
    assert docs[f].noindex and docs[f].refresh=='0; url='+expected
    assert ('a','href',expected) in docs[f].refs
    assert entry['path'].lstrip('/') not in {p['path'] for p in index}
retired_gallery_ids={entry['ID'] for entry in gallery_policy['retired']}
assert len(retired_gallery_ids)==29
assert {entry['ID'] for entry in gallery_policy['retired'] if not entry['anchor']}=={558,1899,3877,3434,2394,2389}, 'Only the six approved blank project/semester indexes redirect to the Gallery root'
assert all(any(old['ID']==entry['ID'] and old['type']=='page' and urlsplit(old['URL']).path==entry['path'] for old in original_inventory) for entry in gallery_policy['retired'])
assert not retired_gallery_ids & {p['ID'] for p in catalog}, 'Publish past work only in Gallery'
assert all(any(p['ID']==old['ID'] and p['URL']==old['URL'] and p['type']==old['type'] for p in catalog) for old in original_inventory if old['ID'] not in set(retired_by_id)|retired_post_ids|retired_gallery_ids|retired_page_ids), 'Every original course page outside the explicit retirement policies must be retained'
gallery_page=next(p for p in catalog if p['ID']==gallery_policy['ID'])
assert gallery_page['title']=='Gallery' and urlsplit(gallery_page['URL']).path==gallery_policy['current']
gallery_output=(OUT/gallery_policy['current'].strip('/')/'index.html').resolve()
gallery_doc=docs[gallery_output]
gallery_source=(ROOT/gallery_page['source']).read_text()
projects=gallery_policy['projects']
assert len(projects)==35 and len({p['anchor'] for p in projects})==35
assert set(re.findall(r'<details class="gallery-project" id="([^"]+)"',gallery_source))=={p['anchor'] for p in projects}, 'Preserve every project entry exactly once'
assert 'This page is under construction' not in gallery_source
assert '<object' not in gallery_source, 'Keep existing private document links without a public PDF viewer'
source_refs=Document(ROOT/gallery_page['source']);source_refs.feed(gallery_source)
# Only the four explicitly reviewed unavailable players are exempt from the
# immutable Gallery reference inventory; every project and other link remains.
video_policy=json.loads((ROOT/'content/video-policy.json').read_text())
retired_videos=video_policy['retired_gallery_videos']
assert {v['video_id']:v['project_anchor'] for v in retired_videos}=={'h5cZh9h6IW0':'project-2903','wLFhPctwwnM':'project-2882','IP36k0pcfBY':'project-earlier-1','ldRwIURVzbc':'project-earlier-4'}
assert len(retired_videos)==4
retired_video_refs={v['original_src'] for v in retired_videos}
assert retired_video_refs <= set(gallery_policy['preserved_references'])
for video in retired_videos:
    assert urlsplit(video['original_src']).path=='/embed/'+video['video_id']
    assert video['video_id'] not in gallery_source, 'Do not publish retired players or dead watch links'
    project=re.search(r'<details class="gallery-project" id="'+re.escape(video['project_anchor'])+r'">(.*?)</details>',gallery_source,re.S)
    assert project and 'The original project video is currently unavailable.' in project.group(1)
assert set(gallery_policy['preserved_references'])-retired_video_refs-gallery_pending <= {value for tag,key,value in source_refs.refs}, 'Gallery must retain every other original work and media link'
gallery_ids=re.findall(r'\bid="([^"]+)"',gallery_output.read_text())
assert len(gallery_ids)==len(set(gallery_ids)), 'Gallery IDs must be unique'
for entry in gallery_policy['retired']:
    f=(OUT/entry['path'].strip('/')/'index.html').resolve()
    expected=posixpath.relpath(gallery_policy['current'].strip('/'),entry['path'].strip('/'))+'/'+('#'+entry['anchor'] if entry['anchor'] else '')
    assert docs[f].noindex and docs[f].refresh=='0; url='+expected, f'Incorrect Gallery redirect: {f}'
    assert ('a','href',expected) in docs[f].refs and (not entry['anchor'] or entry['anchor'] in gallery_doc.ids)
    assert entry['path'].lstrip('/') not in {p['path'] for p in index}
    assert not (ROOT/entry['source']).exists(), 'Edit past student work only in the consolidated Gallery source'
for f,d in docs.items():
    if f in retired_calendar_outputs|retired_gallery_outputs|retired_page_outputs:continue
    if f not in simulator_outputs:
        assert f.read_text().count('id="menu-item-gallery"')==1, 'Gallery must appear once in the main navigation'
    for tag,key,value in d.refs:
        u=urlsplit(value)
        if u.scheme or u.netloc or not u.path:continue
        target=(OUT/u.path.lstrip('/') if u.path.startswith('/') else f.parent/u.path).resolve()
        if target.is_dir():target=target/'index.html'
        assert target not in retired_gallery_outputs, 'Active links must go directly to Gallery'

assert {urlsplit(p['URL']).path for p in catalog if 'calendar' in p['title'].lower()}=={calendar_policy['current']}, 'Publish only the latest calendar'
assert not any(entry['path'].lstrip('/') in {p['path'] for p in index} for entry in calendar_policy['retired']), 'Retired calendars must not appear in search'
for f in retired_calendar_outputs:
    assert f in docs, f'Missing calendar redirect: {f}'
    expected='../'+calendar_policy['current'].lstrip('/')
    assert docs[f].noindex and docs[f].refresh=='0; url='+expected, f'Incorrect calendar redirect: {f}'
    assert ('a','href',expected) in docs[f].refs
    assert '<table' not in f.read_text(), 'Do not publish the old schedule in a redirect'
assert len({p['ID'] for p in catalog})==len(catalog)
assert len(index)==len(catalog)+len(connections) and {p['ID'] for p in protected}=={1506}
assert not list(OUT.rglob('*roster*')), 'Roster pages must not be published'
assert {p['type'] for p in catalog}=={'page','post'}
assert sum(p['type']=='page' for p in original_inventory)==116
assert {p['ID'] for p in catalog if p['type']=='post'}=={post_policy['active']['ID']}, 'Publish only the current welcome announcement'
for entry in post_policy['retired_posts']:
    assert not (OUT/entry['path'].strip('/')/'index.html').exists(), 'Retired post output remains'
    assert not (ROOT/entry['source']).exists(), 'Retired post source remains'
    assert entry['path'].lstrip('/') not in {p['path'] for p in index}
for route in post_policy['retired_archives']:
    assert not (OUT/route.strip('/')/'index.html').exists(), 'Retired archive output remains'
expected_search={urlsplit(p['URL']).path.strip('/')+'/' for p in catalog}|{route.lstrip('/') for route in connections}
expected_search.discard('/');expected_search.add('')
if {p['path'] for p in index}!=expected_search:
    errors.append({'error':'Search must include every active page, post, and Connections page exactly once'})
# Review routes retain both source versions without joining course search.
for entry in lesson_reviews:
    root=f'/lesson-review/{entry["slug"]}/'
    original=ROOT/entry['original_source']
    assert hashlib.sha256(original.read_bytes()).hexdigest()==entry['original_sha256'], 'Original review snapshot changed'
    for version in ('original','revised'):
        f=(OUT/root.strip('/')/version/'index.html').resolve()
        assert f in docs and docs[f].noindex, 'Review copies must be served with noindex'
        expected=Text();expected.feed((ROOT/entry[version+'_source']).read_text())
        assert normalized(' '.join(expected.out))==normalized(' '.join(docs[f].content)), 'Review article must match its source snapshot'
        assert not any(p['path']==root.lstrip('/')+version+'/' for p in index)
        if entry['lesson_id']==3659:assert 'id="FurtherReading"' in f.read_text(), 'Preserve the opening lesson’s reading anchor'
        local_refs={(f.parent/unquote(urlsplit(value).path)/'index.html').resolve()
                    for tag,key,value in docs[f].refs if tag=='a' and key=='href'
                    and not urlsplit(value).scheme and not urlsplit(value).netloc
                    and urlsplit(value).path.endswith('/')}
        assert {(OUT/root.strip('/')/v/'index.html').resolve() for v in ('original','revised')} <= local_refs, 'Each copy must link to both versions'
    landing=(OUT/root.strip('/')/'index.html').resolve()
    assert landing in docs and docs[landing].noindex
course_targets={(OUT/urlsplit(p['URL']).path.strip('/')/'index.html').resolve() for p in catalog if p['type']=='page'}
def local_target(page,value):
    path=urlsplit(value).path
    if urlsplit(value).scheme or urlsplit(value).netloc:return None
    target=OUT/unquote(path.lstrip('/')) if path.startswith('/') else page.parent/unquote(path)
    return (target/'index.html' if target.is_dir() else target).resolve()
connections_index=(OUT/'connections/index.html').resolve()
connection_lessons=load_connection_lessons(ROOT)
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
# Existing explorations retain their content and URLs and are listed only in the
# Connections section of the site index, without duplicate search records.
site_index=(OUT/'site-index/index.html').resolve()
course_group=re.search(r'<h2>Course pages</h2><ul>(.*?)</ul>',site_index.read_text(),re.S).group(1)
connection_group=re.search(r'<h2>Connections</h2><ul>(.*?)</ul>',site_index.read_text(),re.S).group(1)
for lesson in connection_lessons:
    f=(OUT/urlsplit(lesson['URL']).path.strip('/')/'index.html').resolve()
    assert any(local_target(connections_index,value)==f for tag,key,value in docs[connections_index].refs if tag=='a' and key=='href')
    assert any(local_target(f,value)==connections_index for tag,key,value in docs[f].refs if tag=='a' and key=='href')
    assert len([p for p in index if p['path']==urlsplit(lesson['URL']).path.lstrip('/')])==1
    relative_path=urlsplit(lesson['URL']).path.strip('/')+'/'
    assert 'href="../'+relative_path+'"' in connection_group
    assert 'href="../'+relative_path+'"' not in course_group
for p in protected:
    f=OUT/unquote(urlsplit(p['URL']).path).strip('/')/'index.html'
    text=f.read_text()
    if p['ID']==1506:
        assert 'Blackboard → Course Content → Readings' in text
        assert 'single <strong>Readings</strong> item' in text
        assert 'GitHub account' not in text and 'Open the course readings on GitHub' not in text
    elif p['URL'] not in text:errors.append({'ID':p['ID'],'error':'protected source boundary missing'})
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
result={'html_files':len(docs),'simulators':len(simulators),'public_pages':sum(p['type']=='page' for p in catalog),'posts':sum(p['type']=='post' for p in catalog),'connections_pages':len(connections),'connection_lessons':len(connection_lessons),'protected_shells':len(protected),'retired_calendar_redirects':len(retired_calendar_outputs),'gallery_redirects':len(retired_gallery_outputs),'page_redirects':len(retired_page_outputs),'search_entries':len(index),'checked_html_references':links,'external_images':sorted(external_images),'historical_missing_fragments':missing_fragments,'errors':errors}
(ROOT/'reports/validation.json').write_text(json.dumps(result,indent=2)+'\n')
print(json.dumps({**result,'historical_missing_fragments':len(missing_fragments)},indent=2))
# Desktop/mobile runtime checks run once in the explicit CI browser step.
sys.exit(bool(errors))
