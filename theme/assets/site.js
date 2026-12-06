/* Local search; no accounts, tracking, or server dependency. */
(() => {
  const script = document.currentScript;
  const root = new URL('../', script.src);
  const params = new URLSearchParams(location.search);
  if (location.pathname === root.pathname && params.has('s')) {
    location.replace(new URL('search/?q=' + encodeURIComponent(params.get('s')), root));
    return;
  }
  const results = document.getElementById('search-results');
  if (!results) return;
  const input = document.getElementById('site-search');
  const form = input.closest('form');
  const status = document.getElementById('search-status');
  let index;
  const load = () => index ??= fetch(new URL('search-index.json', root)).then(r => {
    if (!r.ok) throw new Error('Search index unavailable');
    return r.json();
  });
  async function search(query) {
    input.value = query;
    results.replaceChildren();
    const terms = query.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean);
    if (!terms.length) { status.textContent = 'Enter a word or phrase to search.'; return; }
    status.textContent = 'Searching…';
    try {
      const matches = (await load()).map(page => {
        const title = page.title.toLocaleLowerCase(), text = page.text.toLocaleLowerCase();
        return { page, score: terms.every(term => title.includes(term) || text.includes(term)) ? terms.reduce((n, term) => n + (title.includes(term) ? 10 : 1), 0) : 0 };
      }).filter(x => x.score).sort((a,b) => b.score-a.score);
      status.textContent = `${matches.length} ${matches.length === 1 ? 'result' : 'results'} for “${query}”`;
      for (const {page} of matches) {
        const section = document.createElement('section');
        const heading = document.createElement('h2');
        const link = document.createElement('a');
        link.href = new URL(page.path || './', root); link.textContent = page.title;
        heading.append(link);
        const excerpt = document.createElement('p');
        const position = Math.max(0, page.text.toLocaleLowerCase().indexOf(terms[0]) - 80);
        excerpt.textContent = (position ? '…' : '') + page.text.slice(position, position + 260) + '…';
        section.append(heading, excerpt); results.append(section);
      }
    } catch { status.textContent = 'Search could not load. Please reload this page.'; }
  }
  form.addEventListener('submit', event => {
    event.preventDefault(); const query=input.value.trim();
    history.replaceState(null, '', '?q='+encodeURIComponent(query)); search(query);
  });
  search(params.get('q') || params.get('s') || '');
})();

/* Old project bookmarks open their entry within the consolidated Gallery. */
(() => {
  function openGalleryTarget() {
    let id;
    try { id = decodeURIComponent(location.hash.slice(1)); } catch { return; }
    const target = document.getElementById(id);
    const project = target?.closest('details.gallery-project');
    if (!project) return;
    project.open = true;
    requestAnimationFrame(() => target.scrollIntoView({block: 'start'}));
  }
  openGalleryTarget();
  addEventListener('hashchange', openGalleryTarget);
})();
