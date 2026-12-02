'use strict';

const shuoContent = new Map();

hexo.extend.helper.register('giorgio_markdown', function (text) {
  const content = String(text || '');
  return shuoContent.get(content) ?? hexo.render.renderSync({ text: content, engine: 'markdown' });
});

function shuoDateParts(value) {
  if (value instanceof Date) {
    const pad = number => String(number).padStart(2, '0');
    return [value.getUTCFullYear(), pad(value.getUTCMonth() + 1), pad(value.getUTCDate())].join('-') +
      ' ' + [pad(value.getUTCHours()), pad(value.getUTCMinutes()), pad(value.getUTCSeconds())].join(':');
  }
  return String(value || '').replace('T', ' ').replace(/(?:\.\d+)?Z$/, '');
}

hexo.extend.helper.register('giorgio_shuo_date', function (value) {
  return shuoDateParts(value).slice(0, 16);
});

hexo.extend.helper.register('giorgio_shuo_datetime', function (value) {
  return shuoDateParts(value).replace(' ', 'T');
});

hexo.extend.helper.register('giorgio_projects', function (content) {
  const html = String(content || '');
  const headings = Array.from(html.matchAll(/<h2\b[^>]*>[\s\S]*?<\/h2>/gi));
  return headings.map((heading, index) => {
    const start = heading.index + heading[0].length;
    const end = index + 1 < headings.length ? headings[index + 1].index : html.length;
    let body = html.slice(start, end).trim();
    const image = body.match(/<p>\s*<img\b[^>]*>\s*<\/p>/i);
    if (image) body = body.replace(image[0], '').trim();
    return { heading: heading[0], image: image ? image[0] : '', content: body };
  });
});

async function imageAttributes(content, gallery = false) {
  const { resolve, relative, isAbsolute } = require('node:path');
  const { imageSizeFromFile } = require('image-size/fromFile');
  content = String(content || '');
  const images = await Promise.all(Array.from(content.matchAll(/<img\b[^>]*>/gi), async ([tag], index) => {
    const attributes = [];
    if (gallery) {
      if (!/\sloading\s*=/i.test(tag)) attributes.push(`loading="${index === 0 ? 'eager' : 'lazy'}"`);
      if (!/\sfetchpriority\s*=/i.test(tag)) attributes.push(`fetchpriority="${index === 0 ? 'high' : 'low'}"`);
      if (!/\sdecoding\s*=/i.test(tag)) attributes.push('decoding="async"');
    }
    const source = tag.match(/\ssrc\s*=\s*(["'])(.*?)\1/i);
    if (source && /^\/(?!\/)/.test(source[2]) && !/\s(?:width|height)\s*=/i.test(tag)) {
      try {
        let pathname = decodeURIComponent(source[2].split(/[?#]/)[0]);
        const root = hexo.config.root || '/';
        if (root !== '/' && pathname.startsWith(root)) pathname = '/' + pathname.slice(root.length);
        const filename = resolve(hexo.source_dir, '.' + pathname);
        const localPath = relative(hexo.source_dir, filename);
        if (localPath && !localPath.startsWith('..') && !isAbsolute(localPath)) {
          const dimensions = await imageSizeFromFile(filename);
          const rotated = dimensions.orientation >= 5 && dimensions.orientation <= 8;
          const width = rotated ? dimensions.height : dimensions.width;
          const height = rotated ? dimensions.width : dimensions.height;
          if (width > 0 && height > 0) attributes.push(`width="${width}"`, `height="${height}"`);
        }
      } catch (_) {}
    }
    return attributes.length ? tag.replace(/\s*\/?>$/, ` ${attributes.join(' ')}>`): tag;
  }));
  let index = 0;
  return content.replace(/<img\b[^>]*>/gi, () => images[index++]);
}

hexo.extend.filter.register('after_post_render', async function (data) {
  const source = String(data.source || '').replace(/\\/g, '/');
  const gallery = source.startsWith('gallery/');
  if (gallery || source.startsWith('_posts/') || data.layout === 'post') {
    data.content = await imageAttributes(data.content, gallery);
  }
  return data;
});

hexo.extend.filter.register('before_generate', async function () {
  shuoContent.clear();
  const data = hexo.locals.get('data') || {};
  const entries = data.shuoshuo && data.shuoshuo.entries;
  if (!Array.isArray(entries)) return;
  await Promise.all(entries.map(async item => {
    const content = String(item.content || '');
    const html = hexo.render.renderSync({ text: content, engine: 'markdown' });
    shuoContent.set(content, await imageAttributes(html));
  }));
});
