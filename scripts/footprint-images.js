'use strict';

const { createHash } = require('node:crypto');
const { readFile, stat } = require('node:fs/promises');
const { isAbsolute, relative, resolve } = require('node:path');
const previews = new Map();
const thumbnails = new Map();
const cache = new Map();

hexo.extend.filter.register('before_generate', async function () {
  previews.clear();
  thumbnails.clear();
  const entries = hexo.locals.get('data')?.footprints?.entries;
  if (!Array.isArray(entries)) return;
  const sources = [...new Set(entries.map(entry => Array.isArray(entry?.images) ? entry.images.find(src => typeof src === 'string' && src.trim()) : null).filter(Boolean))];
  let sharp;
  for (const source of sources) {
    try {
      const pathname = decodeURIComponent(source.trim().split(/[?#]/)[0]);
      if (!/^\/(?!\/)/.test(pathname)) continue;
      const root = '/' + (hexo.config.root || '/').replace(/^\/+|\/+$/g, '');
      const localPath = root !== '/' && pathname.startsWith(root + '/') ? pathname.slice(root.length) : pathname;
      const filename = resolve(hexo.source_dir, '.' + localPath);
      const sourcePath = relative(hexo.source_dir, filename);
      if (sourcePath.startsWith('..') || isAbsolute(sourcePath)) continue;
      const metadata = await stat(filename);
      const signature = `${metadata.mtimeMs}:${metadata.size}`;
      let thumbnail = cache.get(filename);
      if (!thumbnail || thumbnail.signature !== signature) {
        sharp ||= require('sharp');
        const original = await readFile(filename);
        const hash = createHash('sha256').update(original).digest('hex').slice(0, 20);
        const data = await sharp(original).rotate().resize({ width: 540, height: 304, fit: 'cover', withoutEnlargement: true }).webp({ quality: 76 }).toBuffer();
        thumbnail = { signature, path: `images/footprints/${hash}.webp`, data };
        cache.set(filename, thumbnail);
      }
      previews.set(source.trim(), '/' + thumbnail.path);
      thumbnails.set(thumbnail.path, { path: thumbnail.path, data: thumbnail.data });
    } catch (error) {
      hexo.log.warn(`Footprint thumbnail unavailable: ${source} (${error.message})`);
    }
  }
});

hexo.extend.helper.register('giorgio_footprint_preview', function (source) {
  return previews.get(source) || source;
});

hexo.extend.generator.register('giorgio-footprint-images', function () {
  return [...thumbnails.values()].map(image => ({
    path: image.path,
    data: image.data,
    modified: new Date()
  }));
});
