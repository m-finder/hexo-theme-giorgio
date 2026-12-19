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
    const imageBlock = body.match(/<p\b[^>]*>\s*(?:<a\b[^>]*>\s*)?<img\b[^>]*>(?:\s*<\/a>)?\s*<\/p>/i);
    const imageTag = body.match(/<img\b[^>]*>/i);
    const image = imageTag ? (imageBlock && imageBlock.index <= imageTag.index ? imageBlock[0] : imageTag[0]) : '';
    if (image) body = body.replace(image, '').replace(/<p\b[^>]*>\s*(?:<a\b[^>]*>\s*<\/a>\s*)?<\/p>/gi, '').trim();
    return { heading: heading[0], image, content: body };
  });
});

async function imageAttributes(content, gallery = false, sourceFile = '') {
  const { dirname, resolve, relative, isAbsolute } = require('node:path');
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
    const hasWidth = /\swidth\s*=/i.test(tag);
    const hasHeight = /\sheight\s*=/i.test(tag);
    if (source && (!hasWidth || !hasHeight)) {
      try {
        let pathname = decodeURIComponent(source[2].split(/[?#]/)[0]);
        const root = hexo.config.root || '/';
        let filename;
        if (/^\/(?!\/)/.test(pathname)) {
          if (root !== '/') {
            const rootPath = '/' + root.replace(/^\/+|\/+$/g, '') + '/';
            if (pathname.startsWith(rootPath)) pathname = '/' + pathname.slice(rootPath.length);
          }
          filename = resolve(hexo.source_dir, '.' + pathname);
        } else if (!/^[a-z][a-z\d+.-]*:/i.test(pathname)) {
          const sourceDir = sourceFile ? dirname(resolve(hexo.source_dir, sourceFile)) : hexo.source_dir;
          filename = resolve(sourceDir, pathname);
        }
        if (!filename) return attributes.length ? tag.replace(/\s*\/?>$/, ` ${attributes.join(' ')}>`): tag;
        const localPath = relative(hexo.source_dir, filename);
        if (localPath && !localPath.startsWith('..') && !isAbsolute(localPath)) {
          const dimensions = await imageSizeFromFile(filename);
          const rotated = dimensions.orientation >= 5 && dimensions.orientation <= 8;
          const imageWidth = rotated ? dimensions.height : dimensions.width;
          const imageHeight = rotated ? dimensions.width : dimensions.height;
          if (imageWidth > 0 && imageHeight > 0) {
            const widthMatch = tag.match(/\swidth\s*=\s*(?:"(\d+)"|'(\d+)'|(\d+)(?=\s|\/?>))/i);
            const heightMatch = tag.match(/\sheight\s*=\s*(?:"(\d+)"|'(\d+)'|(\d+)(?=\s|\/?>))/i);
            const widthValue = widthMatch && (widthMatch[1] || widthMatch[2] || widthMatch[3]);
            const heightValue = heightMatch && (heightMatch[1] || heightMatch[2] || heightMatch[3]);
            const width = widthValue ? Number(widthValue) : heightValue ? Math.round(Number(heightValue) * imageWidth / imageHeight) : imageWidth;
            const height = heightValue ? Number(heightValue) : widthValue ? Math.round(Number(widthValue) * imageHeight / imageWidth) : imageHeight;
            if (!hasWidth) attributes.push(`width="${width}"`);
            if (!hasHeight) attributes.push(`height="${height}"`);
          }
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
    data.content = await imageAttributes(data.content, gallery, source);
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
