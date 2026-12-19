// Title and caption from an image's own metadata (EXIF / IPTC / XMP), the description of a card
// that has none in its manifest. Node can't parse these, so shell out: `exiftool` (Alpine package
// exiftool, installed in server/Dockerfile; `brew install exiftool` on a Mac).

const fs = require('fs');
const { execFile } = require('child_process');
const { promisify } = require('util');

const run = promisify(execFile);
// Where each is found, best first: apps disagree on which tag they write.
const TITLE_TAGS = ['Title', 'ObjectName', 'XPTitle', 'Headline'];
const CAPTION_TAGS = ['Description', 'Caption-Abstract', 'ImageDescription'];
const cache = new Map();   // "path|mtime|size" -> markdown ('' = the file has neither)
let warned = false;

// "# Title", then the caption as its own paragraph; either may be missing. The title is plain text,
// so markdown characters in it are escaped. The caption is read as markdown, like a written one.
function toMarkdown(tags) {
  const first = (names) => names.map((n) => String(tags[n] ?? '').trim()).find(Boolean) ?? '';
  const title = first(TITLE_TAGS).replace(/\s+/g, ' ').replace(/[\\`*_[\]<>#~&]/g, '\\$&');
  return [title && `# ${title}`, first(CAPTION_TAGS)].filter(Boolean).join('\n\n');
}

// The description for each of `files` (absolute paths), in order. All the uncached ones are read by a
// single exiftool run: starting it once per photo would be far too slow.
async function descriptionsFor(files) {
  const keys = await Promise.all(files.map(async (file) => {
    try {
      const stat = await fs.promises.stat(file);
      return `${file}|${stat.mtimeMs}|${stat.size}`;
    } catch {
      return null;
    }
  }));
  const missing = files.filter((file, i) => keys[i] && !cache.has(keys[i]));
  if (missing.length) {
    let stdout = '';
    try {
      const args = ['-json', ...[...TITLE_TAGS, ...CAPTION_TAGS].map((t) => `-${t}`), ...missing];
      ({ stdout } = await run('exiftool', args, { maxBuffer: 16 * 1024 * 1024 }));
    } catch (e) {
      stdout = e.stdout || '';   // one unreadable file fails the run, but the rest are still listed
      if (!stdout && !warned) { warned = true; console.warn('[content] exiftool failed:', e.message); }
    }
    let read = [];
    try { read = JSON.parse(stdout || '[]'); } catch { /* cut off: try again next time */ }
    for (const tags of read) {
      const i = files.indexOf(tags.SourceFile);
      if (i !== -1) cache.set(keys[i], toMarkdown(tags));
    }
  }
  return keys.map((key) => cache.get(key) ?? '');
}

module.exports = { descriptionsFor };
