"""Build the site from editable HTML fragments and shared templates. No dependencies."""
from pathlib import Path
from urllib.parse import urlsplit, urljoin, unquote, parse_qs, quote
from html.parser import HTMLParser
from datetime import datetime
import argparse, collections, html, json, os, posixpath, re, shutil
from connections import load_connections, load_connection_lessons
from simulators import load_simulators
from private_links import is_private_cn_url, is_registered_instructor_note, is_allowed_instructor_reference

ROOT=Path(__file__).resolve().parents[1]
BASE='https://apsc450computationalneuroscience.wordpress.com/'
HOSTS={'apsc450computationalneuroscience.wordpress.com','apsc450computationalneuroscience.com','www.apsc450computationalneuroscience.com'}
parser=argparse.ArgumentParser();parser.add_argument('--preview',action='store_true');parser.add_argument('--output',default='dist');args=parser.parse_args()
OUT=ROOT/args.output
OUT.mkdir(parents=True,exist_ok=True)
# Rebuild HTML from the active inventory so deleted posts and archives cannot linger.
for stale in OUT.rglob('*.html'):stale.unlink()
# Roster pages are excluded, including stale files from incremental builds.
for name in ('roster','spring-2020-roster'):
    stale=OUT/name
    if stale.is_dir():shutil.rmtree(stale)
catalog=json.loads((ROOT/'content/catalog.json').read_text())
calendar_policy=json.loads((ROOT/'content/calendar-policy.json').read_text())
post_policy=json.loads((ROOT/'content/post-policy.json').read_text())
gallery_policy=json.loads((ROOT/'content/gallery-policy.json').read_text())
page_policy=json.loads((ROOT/'content/page-policy.json').read_text())
lesson_reviews=json.loads((ROOT/'content/lesson-reviews.json').read_text())
instructor_notes=json.loads((ROOT/'content/instructor-notes.json').read_text())
REGISTERED_INSTRUCTOR_NOTES=frozenset(instructor_notes.values())
assert all(is_registered_instructor_note(url,REGISTERED_INSTRUCTOR_NOTES) for url in REGISTERED_INSTRUCTOR_NOTES), 'Instructor Notes must use canonical URLs in the private instructor repository'
review_routes={f'/lesson-review/{entry["slug"]}/{version}'
               for entry in lesson_reviews for version in ('','original/','revised/')}
page_targets={entry['path']:entry['target'] for entry in page_policy['retired']}
gallery_targets={entry['path']:gallery_policy['current']+('#'+entry['anchor'] if entry['anchor'] else '') for entry in gallery_policy['retired']}
retired_calendar_paths={entry['path'] for entry in calendar_policy['retired']}
protected=json.loads((ROOT/'content/protected.json').read_text())
legacy_aliases=json.loads((ROOT/'content/legacy-link-aliases.json').read_text())
external=json.loads((ROOT/'content/external-images.json').read_text())
media=json.loads((ROOT/'reports/media.json').read_text())
media_files={f['file']:f for f in media['files']}
private_materials=json.loads((ROOT/'content/private-materials.json').read_text())
reading_access=json.loads((ROOT/'content/reading-access.json').read_text())
READINGS_ROUTE=reading_access['readings_route']
READING_LESSON_IDS=set(reading_access['lesson_ids'])
GALLERY_PENDING={entry['url'] for entry in reading_access['gallery_pending_projects']}
SITE_URL='https://gregconradismith.github.io/apsc450-computational-neuroscience-blog'
def is_private_reading(value,tag='',attribute='',*,in_notes_navigation=False):
    # A private URL survives only as its registered notes-footer anchor.
    return (is_private_cn_url(value)
            and not is_allowed_instructor_reference(tag,attribute,value,
                REGISTERED_INSTRUCTOR_NOTES,in_notes_navigation=in_notes_navigation))

def readings_notice():
    return ('<aside class="reading-access" aria-label="Reading access"><p>'
            'If a reading is not publicly linked here, find it in '
            '<a href="'+BASE+READINGS_ROUTE.lstrip('/')+'">'
            'Blackboard → Course Content → Readings</a>.</p></aside>')

def path_for(url):return unquote(urlsplit(url).path)
def norm(path):return '/'+path.strip('/')+'/' if path.strip('/') else '/'
by_path={norm(path_for(p['URL'])):p for p in catalog+protected}
by_id={str(p['ID']):norm(path_for(p['URL'])) for p in catalog+protected}
by_id.update({str(entry['ID']):calendar_policy['current'] for entry in calendar_policy['retired']})
by_id.update({str(entry['ID']):post_policy['announcement_index'] for entry in post_policy['retired_posts']})
by_id.update({str(entry['ID']):entry['path'] for entry in gallery_policy['retired']})
by_id.update({str(entry['ID']):entry['target'] for entry in page_policy['retired']})
protected_paths={norm(path_for(p['URL'])) for p in protected}
posts=sorted([p for p in catalog if p['type']=='post'],key=lambda p:p['date'],reverse=True)
archives={'/posts/':('Announcements',posts),'/author/wmgreg/':('Author: Greg@WM',posts)}
for p in posts:
    date=datetime.fromisoformat(p['date'])
    for key,title in [(f'/{date:%Y}/',f'{date:%Y}'),(f'/{date:%Y/%m}/',date.strftime('%B %Y'))]:
        archives.setdefault(key,(title,[]))[1].append(p)
    for kind,label in [('categories','Category'),('tags','Tag')]:
        for term in p[kind].values():
            key=f"/{'category' if kind=='categories' else 'tag'}/{term['slug']}/"
            archives.setdefault(key,(f"{label}: {term['name']}",[]))[1].append(p)
archive_pages={}
for route,(title,items) in archives.items():
    for i in range(0,len(items),10):
        current=route if i==0 else route+f'page/{i//10+1}/'
        archive_pages[current]=(title,items[i:i+10],route,i//10+1,(len(items)+9)//10)
connections=load_connections(ROOT,set(by_path)|set(archive_pages),BASE)
connection_lessons=load_connection_lessons(ROOT)
connection_lesson_ids={p['ID'] for p in connection_lessons}
connection_lesson_paths={path_for(p['URL']) for p in connection_lessons}
routes=set(by_path)|set(archive_pages)|set(connections)|retired_calendar_paths|set(gallery_targets)|set(page_targets)|{'/search/','/site-index/','/404.html'}
assert not routes & review_routes, 'Lesson review routes must not replace course pages'
routes.update(review_routes)
simulators=load_simulators(ROOT)
simulator_routes={app['route'] for app in simulators}
assert not routes & simulator_routes, 'Simulators must not replace course routes'
assert all(app['lesson'] in by_path for app in simulators), 'Simulators must belong to existing lessons'
routes.update(simulator_routes)
# WordPress short URLs and old ?page_id / ?p links resolve to copied pages.
shorts={}
for f in (ROOT/'source').glob('public-posts-*.json'):
    for p in json.loads(f.read_text())['posts']:
        if p.get('short_URL'):shorts[p['short_URL'].replace('http://','https://')]=norm(path_for(p['URL']))
missing_internal=set();preview_external=set();used_media=set()

def relative(target,current):
    start=current.strip('/') if current.endswith('/') else posixpath.dirname(current.strip('/'))
    dest=target.lstrip('/')
    if target.endswith('/'):
        return posixpath.relpath(dest or '.',start or '.')+'/'
    return posixpath.relpath(dest,start or '.')

def rewrite_url(value,current,tag='',attribute='',*,in_notes_navigation=False):
    value=html.unescape(value)
    # Exact verified external repairs preserve archived lesson source bytes.
    if value.startswith(('https://','http://')) and value in legacy_aliases:
        value=legacy_aliases[value]
    if not value or value.startswith(('#','data:','mailto:','tel:','javascript:')):return value
    if is_private_reading(value,tag,attribute,in_notes_navigation=in_notes_navigation):
        # Student projects are pending a separate access decision; never imply
        # they are assigned readings or already present in Blackboard.
        if value in GALLERY_PENDING and current=='/gallery/':return value
        return relative(READINGS_ROUTE,current)
    if value in shorts:
        target=legacy_aliases.get(shorts[value],shorts[value])
        if urlsplit(target).scheme:return rewrite_url(target,current,tag,attribute)
        if target in gallery_targets:
            destination=urlsplit(gallery_targets[target])
            return relative(destination.path,current)+('#'+destination.fragment if destination.fragment else '')
        return relative(target,current)
    if value.startswith(('assets/','favicon.png')):return relative('/'+value,current)
    absolute=urljoin(BASE,value)
    parsed=urlsplit(absolute)
    clean=absolute.split('#',1)[0]
    if clean in external:return relative('/'+external[clean],current)
    if 'wp-content/uploads/' in parsed.path:
        file='wp-content/uploads/'+unquote(parsed.path.split('wp-content/uploads/',1)[1])
        if file in private_materials:return rewrite_url(private_materials[file],current,tag,attribute)
        if file in media_files:
            used_media.add(file)
            if args.preview and media_files[file]['bytes']>25*1024*1024:
                preview_external.add(BASE+quote(file));return BASE+quote(file)
            return relative('/'+file,current)+('#'+parsed.fragment if parsed.fragment else '')
        return absolute
    if parsed.netloc in HOSTS:
        # New reviewed lesson assets may live outside the legacy upload tree.
        file=unquote(parsed.path).lstrip('/')
        if file in media_files:
            used_media.add(file)
            if args.preview and media_files[file]['bytes']>25*1024*1024:
                preview_external.add(BASE+quote(file));return BASE+quote(file)
            return relative('/'+file,current)+('#'+parsed.fragment if parsed.fragment else '')
        if attribute=='action':
            if 'wp-login.php' in parsed.path:return absolute
            return relative('/search/',current)
        query=parse_qs(parsed.query)
        if 's' in query:return relative('/search/',current)+'?q='+quote(query['s'][0])
        if 'p' in query or 'page_id' in query:
            key=(query.get('p') or query.get('page_id'))[0]
            path=by_id.get(key)
        else:path=norm(unquote(parsed.path))
        # Resolve reviewed historical slugs without changing the archived source inventory.
        path=legacy_aliases.get(path,path)
        if path in gallery_targets:
            destination=urlsplit(gallery_targets[path])
            return relative(destination.path,current)+('#'+destination.fragment if destination.fragment else '')
        if path and urlsplit(path).scheme:
            return rewrite_url(path+('#'+parsed.fragment if parsed.fragment else ''),current,tag,attribute)
        if path == READINGS_ROUTE:return relative(READINGS_ROUTE,current)
        if path in protected_paths:return absolute
        if path in routes:
            return relative(path,current)+('#'+parsed.fragment if parsed.fragment else '')
        if parsed.path.endswith('/feed/') or parsed.path=='/feed/':return relative('/feed.xml',current)
        if parsed.path not in ('/wp-login.php','/xmlrpc.php'):
            missing_internal.add(absolute)
        return absolute
    return absolute if value.startswith('//') else value

class Rewriter(HTMLParser):
    def __init__(self,current):super().__init__(convert_charrefs=False);self.current=current;self.out=[];self.notes_navigation=[]
    def handle_starttag(self,tag,attrs):
        if tag=='nav':self.notes_navigation.append('instructor-notes-navigation' in dict(attrs).get('class','').split())
        in_notes_navigation=any(self.notes_navigation)
        fixed=[]
        for key,value in attrs:
            if value is None:fixed.append(key);continue
            if key in ('href','src','action','poster','data-orig-file','data-large-file'):
                value=rewrite_url(value,self.current,tag,key,in_notes_navigation=in_notes_navigation)
            elif key=='srcset':
                value=', '.join(' '.join([rewrite_url(v.strip().split()[0],self.current,tag,'src',in_notes_navigation=in_notes_navigation)]+v.strip().split()[1:]) for v in value.split(',') if v.strip())
            elif key=='style':
                value=re.sub(r'url\(([^)]+)\)',lambda m:'url('+rewrite_url(m.group(1).strip('"\''),self.current)+')',value)
            fixed.append(key+'="'+html.escape(value,quote=True)+'"')
        self.out.append('<'+tag+(' '+' '.join(fixed) if fixed else '')+'>')
    def handle_startendtag(self,tag,attrs):self.handle_starttag(tag,attrs)
    def handle_endtag(self,tag):
        if tag=='nav' and self.notes_navigation:self.notes_navigation.pop()
        self.out.append('</'+tag+'>')
    def handle_data(self,data):
        # Inline theme background image paths are relative to each page.
        self.out.append(re.sub(r'url\(["\']?(assets/[^)"\']+)["\']?\)',lambda m:'url("'+relative('/'+m.group(1),self.current)+'")',data))
    def handle_entityref(self,name):self.out.append('&'+name+';')
    def handle_charref(self,name):self.out.append('&#'+name+';')
    def handle_comment(self,data):self.out.append('<!--'+data+'-->')
    def handle_decl(self,data):self.out.append('<!'+data+'>')

def rewrite(text,current):
    parser=Rewriter(current);parser.feed(text);return ''.join(parser.out)

def template(name):return (ROOT/'templates'/name).read_text()

def nav_for(route):
    nav=template('navigation.html').replace('href="/"','href="'+BASE+'"')
    if route!='/':
        nav=re.sub(r'\b(?:current-menu-item|current_page_item|current-menu-ancestor|current-menu-parent|current_page_parent|current_page_ancestor)\b','',nav)
        nav=re.sub(r'\saria-current="page"','',nav)
        def current(m):
            return m.group(0).replace('class="','class="current-menu-item ',1) if norm(path_for(m.group(2)))==route else m.group(0)
        nav=re.sub(r'(<li\b[^>]*>\s*<a\b[^>]*href=")([^"]+)("[^>]*>)',current,nav)
    if route.startswith('/connections/') or route in connection_lesson_paths:
        nav=nav.replace('id="menu-item-915" class="','id="menu-item-915" class="current-menu-ancestor ')
        if route!='/connections/':
            nav=nav.replace('id="menu-item-connections" class="','id="menu-item-connections" class="current-menu-ancestor current-menu-parent ')
    return nav

def metadata(post):
    date=datetime.fromisoformat(post['date'])
    return '<div class="entry-meta"><span class="posted-on"><a href="'+post['URL']+'" rel="bookmark"><time class="entry-date published" datetime="'+post['date']+'">'+date.strftime('%B ')+str(date.day)+date.strftime(', %Y')+'</time></a></span><span class="byline"><span class="sep"> / </span><span class="author vcard"><a class="url fn n" href="'+BASE+'author/wmgreg/">'+html.escape(post['author'])+'</a></span></span></div>'

def article(post,summary=False):
    title=re.sub(r'\s+(\S+)$',r'&nbsp;\1',post['title']);pid=post['ID'];kind=post['type']
    if summary:title='<a href="'+post['URL']+'" rel="bookmark">'+title+'</a>'
    header='<header class="entry-header"><h1 class="entry-title">'+title+'</h1>'+(metadata(post) if kind=='post' else '')+'</header>'
    content=post['excerpt'] if summary else (ROOT/post['source']).read_text()
    if path_for(post['URL'])=='/':content=content.replace('<h2 class="wp-block-heading">Further reading</h2>','<h2 class="wp-block-heading" id="FurtherReading">Further reading</h2>')
    return f'<article id="post-{pid}" class="post-{pid} {kind} type-{kind} status-publish hentry">'+header+'<div class="'+('entry-summary' if summary else 'entry-content')+'">'+content+'</div></article>'

def post_navigation(post):
    idx=posts.index(post);parts=[]
    for label,j,cls in [('Previous',idx+1,'nav-previous'),('Next',idx-1,'nav-next')]:
        if 0<=j<len(posts):parts.append('<div class="'+cls+'"><a href="'+posts[j]['URL']+'" rel="'+('prev' if label=='Previous' else 'next')+'">'+posts[j]['title']+'</a></div>')
    return '<nav class="navigation post-navigation" aria-label="Post navigation"><div class="nav-links">'+''.join(parts)+'</div></nav>'

def render(route,title,articles,full=False,body_class='',after='',noindex=False):
    head=template('head.html')
    page_title='Computational Neuroscience | a 400-level discussion/capstone course at William &amp; Mary' if route=='/' else title+' | Computational Neuroscience'
    head=re.sub(r'<title>.*?</title>','<title>'+page_title+'</title>',head,flags=re.S)
    head=head.replace('</head>','<link rel="stylesheet" href="assets/blocks.css"><link rel="stylesheet" href="assets/site.css"></head>')
    if noindex:head=head.replace('</head>','<meta name="robots" content="noindex"></head>')
    header=template('header.html').replace('href="'+BASE+'"','href="'+BASE+'"')
    classes='wp-theme-pubhemingway-rewritten customizer-styles-applied '+body_class
    if full:classes+=' page-template-nosidebar-page page-template-nosidebar-page-php'
    if route=='/':classes+=' home'
    recent=''.join('<li><a href="'+p['URL']+'">'+p['title']+'</a></li>' for p in posts[:5])
    sidebar='' if full else template('sidebar.html').replace('{{RECENT_ANNOUNCEMENTS}}',recent)
    page='<!DOCTYPE html><html lang="en">'+head+'<body class="'+classes+'"><div id="page" class="hfeed site">'+header+nav_for(route)+'<div id="content" class="site-content"><div id="primary" class="content-area"><main id="main" class="site-main" role="main">'+articles+after+'</main></div>'+sidebar+'</div>'+template('footer.html')+'</div><script src="assets/theme.js" defer></script><script src="assets/navigation.js" defer></script><script src="assets/site.js" defer></script></body></html>'
    target=OUT/route.strip('/')/ 'index.html' if route.endswith('/') else OUT/route.lstrip('/')
    target.parent.mkdir(parents=True,exist_ok=True);target.write_text(rewrite(page,route))

# All output assets are local in the default build; preview hosting has a 25 MiB file limit.
shutil.copytree(ROOT/'theme',OUT,dirs_exist_ok=True)
for app in simulators:
    directory=OUT/app['route'].strip('/')
    directory.mkdir(parents=True,exist_ok=True)
    for name in app['files']:
        shutil.copy2(app['source_dir']/name,directory/name)
for file,entry in media_files.items():
    if args.preview and entry['bytes']>25*1024*1024:continue
    dest=OUT/file;dest.parent.mkdir(parents=True,exist_ok=True)
    if not dest.exists() or dest.stat().st_size!=entry['bytes']:shutil.copy2(ROOT/'media'/file,dest)

for route,post in by_path.items():
    if post.get('protected'):
        title='Protected: '+post['title']
        if route == '/readings/':
            title='Readings'
            access=('<h2 id="blackboard-readings">Blackboard → Course Content → Readings</h2>'
                    '<p><a href="'+html.escape(reading_access['blackboard_readings_url'],quote=True)+'">Open Blackboard Readings</a> (W&amp;M sign-in required).</p>'
                    '<p>Open this course in Blackboard, select <strong>Course Content</strong>, '
                    'then open the single <strong>Readings</strong> item. '
                    'Find the reading by its author, title, and year on the lecture page.</p>'
                    '<p>Public article and resource links remain on the lecture pages. '
                    'Use Blackboard Readings for course files that are not publicly linked here.</p>'
                    '<p>The full <a href="'+BASE+'calendar-spring-2027/">course calendar</a> '
                    'and lecture pages remain on this website. Consult Blackboard for assignment deadlines.</p>')
        else:
            access='<p>This content is password-protected.</p><p><a href="'+post['URL']+'">Open the protected page on WordPress</a></p>'
        content='<article class="page type-page post-password-required hentry"><header class="entry-header"><h1 class="entry-title">'+title+'</h1></header><div class="entry-content">'+access+'</div></article>'
        render(route,title,content,True,'wp-singular page')
    else:
        full=post['page_template']=='nosidebar-page.php'
        body='wp-singular page page-template-default page-id-'+str(post['ID']) if post['type']=='page' else 'wp-singular single single-post postid-'+str(post['ID'])
        after=post_navigation(post) if post['type']=='post' else ''
        if post['ID'] in connection_lesson_ids:
            after='<nav class="connection-lesson-navigation" aria-label="Connections"><p><a href="'+BASE+'connections/">Back to Connections</a></p></nav>'
        if post['ID'] in READING_LESSON_IDS:
            after+=readings_notice()
        # Instructor notes live in the private companion, outside lecture text.
        notes_url=instructor_notes.get(str(post['ID']))
        if notes_url:
            after+='<nav class="instructor-notes-navigation" aria-label="Instructor notes"><p><a href="'+html.escape(notes_url,quote=True)+'">Instructor Notes</a></p></nav>'
        render(route,post['title'],article(post),full,body,after)
for route,note in connections.items():
    title=html.escape(note['title'])
    content='<article class="page type-page status-publish hentry"><header class="entry-header"><h1 class="entry-title">'+title+'</h1></header><div class="entry-content">'+note['body']+'</div></article>'
    render(route,title,content,False,'wp-singular page page-template-default')
# Review copies are directly shareable, outside course navigation and search.
# Keep their source snapshots separate from the currently assigned lesson.
for entry in lesson_reviews:
    assert re.fullmatch(r'[a-z0-9]+(?:-[a-z0-9]+)*',entry['slug'])
    root=f'/lesson-review/{entry["slug"]}/'
    lesson=next(p for p in catalog if p['ID']==entry['lesson_id'])
    def review_navigation(current):
        links=[]
        for label,target in [('Compare versions',root),('Original',root+'original/'),('Revised',root+'revised/')]:
            active=' aria-current="page"' if target==current else ''
            links.append('<a href="'+BASE+target.lstrip('/')+'"'+active+'>'+label+'</a>')
        links.append('<a href="'+BASE+entry['lesson_path'].lstrip('/')+'">Current course lesson</a>')
        return '<nav class="lesson-review-navigation" aria-label="Lesson versions"><p><strong>Lesson review:</strong> '+' &middot; '.join(links)+'</p></nav>'
    title=html.escape(entry['title'])
    intro=('<article class="page hentry"><header class="entry-header"><h1 class="entry-title">Compare lesson versions</h1></header>'
           '<div class="entry-content"><h2>'+title+'</h2>'
           '<p>The original is the lesson saved before the '+html.escape(entry['saved_date'])+' review. The revised version includes the approved edits and suggested readings. Use the current course lesson for assigned material.</p>'
           '<ul><li><a href="'+BASE+root.lstrip('/')+'original/">Read the original version</a></li>'
           '<li><a href="'+BASE+root.lstrip('/')+'revised/">Read the revised version</a></li></ul>'
           '<p>Open the two versions in separate tabs to compare them, or use the Original and Revised links above each lesson.</p></div></article>')
    render(root,'Compare lesson versions',review_navigation(root)+intro,True,'page',noindex=True)
    for version,label in [('original','Original version'),('revised','Revised version')]:
        route=root+version+'/'
        snapshot={**lesson,'source':entry[version+'_source']}
        notice='<p class="lesson-review-status"><strong>'+label+'</strong> &mdash; saved for comparison; see the current course lesson for assigned material.</p>'
        render(route,label+': '+title,review_navigation(route)+notice+article(snapshot),True,'page',noindex=True)
for route,(title,items,base,page,count) in archive_pages.items():
    links=[]
    for n in range(1,count+1):links.append('<a href="'+BASE+(base if n==1 else base+'page/'+str(n)+'/').lstrip('/')+'">'+str(n)+'</a>')
    heading='<header class="page-header"><h1 class="page-title">'+title+'</h1></header>'
    render(route,title,heading+''.join(article(p,True) for p in items),False,'archive', '<nav class="navigation paging-navigation" aria-label="Archive pages">'+' &nbsp; '.join(links)+'</nav>')
search='<article class="page hentry"><header class="entry-header"><h1 class="entry-title">Search</h1></header><div class="entry-content"><form role="search" action="'+BASE+'search/"><label for="site-search">Search this site</label><p><input id="site-search" type="search" name="q"><button type="submit">Search</button></p></form><p id="search-status" role="status"></p><div id="search-results"></div></div></article>'
render('/search/','Search',search,True,'page')
index='<article class="page hentry"><header class="entry-header"><h1 class="entry-title">Site index</h1></header><div class="entry-content">'
for kind,label in [('page','Course pages'),('post','Announcements')]:
    index+='<h2>'+label+'</h2><ul>'+''.join('<li><a href="'+p['URL']+'">'+p['title']+'</a></li>' for p in sorted(catalog,key=lambda p:html.unescape(p['title']).casefold()) if p['type']==kind and p['ID'] not in connection_lesson_ids)+'</ul>'
index+='<h2>Connections</h2><ul>'+''.join('<li><a href="'+BASE+route.lstrip('/')+'">'+html.escape(note['title'])+'</a></li>' for route,note in connections.items())+''.join('<li><a href="'+p['URL']+'">'+p['title']+'</a></li>' for p in connection_lessons)+'</ul>'
if simulators:
    index+='<h2>Simulators</h2><ul>'+''.join('<li><a href="'+BASE+app['route'].lstrip('/')+'">'+html.escape(app['title'])+'</a></li>' for app in simulators)+'</ul>'
index+='<h2>Protected pages</h2><ul>'+''.join('<li><a href="'+p['URL']+'">'+p['title']+'</a></li>' for p in protected)+'</ul></div></article>'
render('/site-index/','Site index',index,True,'page')
render('/404.html','Page not found','<article class="page hentry"><h1>Page not found</h1><p><a href="'+BASE+'site-index/">Browse all pages</a> or <a href="'+BASE+'search/">search this site</a>.</p></article>',True,'error404')
# Publish no historical schedules; old bookmarks lead only to the current calendar.
for route in retired_calendar_paths:
    target=relative(calendar_policy['current'],route)
    canonical=SITE_URL+calendar_policy['current']
    redirect='<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="robots" content="noindex"><meta http-equiv="refresh" content="0; url='+target+'"><link rel="canonical" href="'+canonical+'"><title>Current course calendar</title></head><body><p>Only the current calendar is maintained. <a href="'+target+'">Open the Spring 2027 calendar</a>.</p></body></html>'
    output=OUT/route.strip('/')/'index.html'
    output.parent.mkdir(parents=True,exist_ok=True);output.write_text(redirect)

# Preserve old student-project bookmarks while publishing the work only in Gallery.
for route,destination in gallery_targets.items():
    parsed=urlsplit(destination)
    target=relative(parsed.path,route)+('#'+parsed.fragment if parsed.fragment else '')
    canonical=SITE_URL+destination
    redirect='<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="robots" content="noindex"><meta http-equiv="refresh" content="0; url='+target+'"><link rel="canonical" href="'+canonical+'"><title>Gallery</title></head><body><p>Past student work is collected in the <a href="'+target+'">Gallery</a>.</p></body></html>'
    output=OUT/route.strip('/')/'index.html'
    output.parent.mkdir(parents=True,exist_ok=True);output.write_text(redirect)

# Retired blank drafts never enter search or the site index. Bookmarks stay in CN.
for route,destination in page_targets.items():
    target=relative(destination,route)
    canonical=SITE_URL+destination
    redirect=('<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">'
              '<meta name="robots" content="noindex"><meta http-equiv="refresh" content="0; url='+html.escape(target,quote=True)+'">'
              '<link rel="canonical" href="'+html.escape(canonical,quote=True)+'"><title>Computational Neuroscience</title></head>'
              '<body><p><a href="'+html.escape(target,quote=True)+'">Open the Computational Neuroscience course website</a>.</p></body></html>')
    output=OUT/route.strip('/')/'index.html'
    output.parent.mkdir(parents=True,exist_ok=True);output.write_text(redirect)

class Text(HTMLParser):
    def __init__(self):super().__init__();self.text=[]
    def handle_data(self,data):self.text.append(data)
search_index=[]
for p in catalog:
    t=Text();t.feed((ROOT/p['source']).read_text());search_index.append({'title':html.unescape(p['title']),'path':norm(path_for(p['URL'])).lstrip('/'),'text':' '.join(' '.join(t.text).split()),'type':p['type']})
for route,note in connections.items():
    t=Text();t.feed(note['body']);search_index.append({'title':note['title'],'path':route.lstrip('/'),'text':' '.join(' '.join(t.text).split()),'type':'page'})
(OUT/'search-index.json').write_text(json.dumps(search_index,ensure_ascii=False))
(OUT/'.nojekyll').write_text('')
(ROOT/'reports/build.json').write_text(json.dumps({'preview':args.preview,'public_pages':sum(p['type']=='page' for p in catalog),'posts':len(posts),'connections_pages':len(connections),'connection_lessons':len(connection_lessons),'protected_shells':len(protected),'archive_pages':len(archive_pages),'retired_calendar_redirects':len(retired_calendar_paths),'gallery_redirects':len(gallery_targets),'page_redirects':len(page_targets),'simulators':len(simulators),'total_html_routes':len(routes),'copied_media':len(media_files)-len(preview_external),'oversize_preview_links':sorted(preview_external),'unresolved_original_links':sorted(missing_internal)},indent=2)+'\n')
print(json.dumps({'html_routes':len(routes),'simulators':len(simulators),'public_pages':sum(p['type']=='page' for p in catalog),'posts':len(posts),'protected_shells':len(protected),'archives':len(archive_pages),'media_files':len(media_files),'preview':args.preview,'oversize_preview_links':len(preview_external),'unresolved_original_links':len(missing_internal)},indent=2))
