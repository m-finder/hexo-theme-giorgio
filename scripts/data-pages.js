'use strict';

const pageKey = path => String(path || '').replace(/^\/+/, '').replace(/index\.html$/, '').replace(/\/$/, '');
const isAlbum = page => page.source?.startsWith('gallery/') && !/^gallery\/index\.[^.]+$/i.test(page.source) && pageKey(page.path) !== 'gallery';

function albums(site, page) {
  const pages = site.pages.toArray();
  const byPath = new Map(pages.map(item => [pageKey(item.path), item]));
  const configured = [site.data?.gallery?.albums, page.albums, page.gallery?.albums].find(Array.isArray);
  const list = configured || pages.filter(isAlbum).sort((a, b) =>
    (a.order ?? Infinity) - (b.order ?? Infinity) || a.path.localeCompare(b.path));
  const cards = new Map();
  for (const album of list) {
    const path = album.path || album.url;
    if (typeof path !== 'string') continue;
    const key = pageKey(path);
    if (!key || key === 'gallery' || cards.has(key)) continue;
    const entry = byPath.get(key);
    const photos = Array.from(String(entry?.content || '').matchAll(/<img\b[^>]*\ssrc=["']([^"']+)["']/gi), match => match[1]);
    cards.set(key, {
      path: path.replace(/\/index\.html$/, '/'),
      title: album.title || album.name || entry?.title || '相册',
      description: album.description || album.desc || entry?.description,
      cover: album.cover || album.image || entry?.cover || photos[0],
      count: entry ? photos.length : null
    });
  }
  return Array.from(cards.values());
}

function shuoPages(entries) {
  const configured = Number(hexo.theme.config.shuoshuo?.per_page);
  const perPage = Number.isInteger(configured) && configured > 0 ? configured : 20;
  return { perPage, total: Math.max(1, Math.ceil(entries.length / perPage)) };
}

hexo.extend.helper.register('giorgio_page_key', pageKey);

hexo.extend.helper.register('giorgio_collection', function (path) {
  const { site, page } = this;
  if (path === 'gallery') {
    const items = albums(site, page);
    if (items.length || !page.content) return { type: 'albums', items, count: items.length };
  }
  if (path === 'link') {
    const data = site.data?.link;
    let items = Array.isArray(data) ? data : data?.link_list ? [data] : null;
    if (!items && Array.isArray(page.links)) {
      items = page.links.some(group => Array.isArray(group.link_list)) ? page.links : [{ link_list: page.links }];
    }
    if (items) return { type: 'links', items, count: items.reduce((sum, group) => sum + (group.link_list?.length || 0), 0) };
  }
  const match = path.match(/^shuo(?:\/page\/(\d+))?$/);
  const entries = site.data?.shuoshuo?.entries;
  if (match && Array.isArray(entries)) {
    const { perPage, total } = shuoPages(entries);
    const current = Math.min(total, Math.max(1, Number(match[1]) || 1));
    const end = entries.length - (current - 1) * perPage;
    const items = entries.slice(Math.max(0, end - perPage), end).reverse();
    return { type: 'shuo', items, count: entries.length, current, total };
  }
});

hexo.extend.generator.register('giorgio-data-pages', function (locals) {
  const data = locals.data || {};
  const pages = [];
  const existing = locals.pages.toArray();
  const paths = new Set(existing.map(page => pageKey(page.path)));
  function add(path, title, layout = 'page', comments = false) {
    if (paths.has(pageKey(path))) return;
    pages.push({ path, layout, data: { path, layout, title, comments, content: '' } });
  }

  add('404.html', '页面未找到', '404');
  if (existing.some(isAlbum) || Array.isArray(data.gallery?.albums)) {
    add('gallery/index.html', '相册');
  }
  if (data.link) {
    add('link/index.html', '友情链接', 'page', true);
    add('friends/index.html', '朋友圈', 'friends');
  }
  if (data.footprints) add('footprint/index.html', '足迹', 'footprints', true);
  if (Array.isArray(data.shuoshuo?.entries)) {
    const { total } = shuoPages(data.shuoshuo.entries);
    add('shuo/index.html', '说说', 'page', true);
    for (let current = 2; current <= total; current++) {
      add('shuo/page/' + current + '/index.html', '说说');
    }
  }
  return pages;
});
