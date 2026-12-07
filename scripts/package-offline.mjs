import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { extname, resolve } from 'node:path';

const dist = resolve('dist');
const output = resolve('dist-offline');
const playtest = resolve('playtest/index.html');
const types = {
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
};
const assets = Object.fromEntries(await Promise.all(
  (await readdir(resolve(dist, 'assets'), { recursive: true }))
    .filter(filename => Object.hasOwn(types, extname(filename)))
    .sort()
    .map(async path => {
      const filename = path.replaceAll('\\', '/');
      const bytes = await readFile(resolve(dist, 'assets', filename));
      return [filename, `data:${types[extname(filename)]};base64,${bytes.toString('base64')}`];
    }),
));

for (const file of await readdir(resolve(dist,'textures'))) {
  const bytes=await readFile(resolve(dist,'textures',file));
  assets['textures/'+file]='data:image/png;base64,'+bytes.toString('base64');
}

function embeddedUrl(filename) {
  if (!Object.hasOwn(assets, filename)) throw new Error(`Missing offline asset: ${filename}`);
  return assets[filename];
}

function safeScript(text) {
  // Live Server also searches for a closing body tag inside the source of inline scripts.
  return text.replace(/<\/(?=(?:script|body|svg|head)\b)/gi, '<\\/');
}

let html = await readFile(resolve(dist, 'index.html'), 'utf8');
const scripts = [...html.matchAll(/<script type="module"[^>]*\bsrc="(\.\/assets\/[^"]+\.js)"[^>]*><\/script>/g)];
const styles = [...html.matchAll(/<link rel="stylesheet"[^>]*\bhref="(\.\/assets\/[^"]+\.css)"[^>]*>/g)];
if (scripts.length !== 1 || styles.length !== 1 || html.includes('rel="modulepreload"')) {
  throw new Error('The offline build expects one bundled game script and one stylesheet.');
}

const [script, stylesheet, license] = await Promise.all([
  readFile(resolve(dist, scripts[0][1]), 'utf8'),
  readFile(resolve(dist, styles[0][1]), 'utf8'),
  readFile(resolve(dist, 'assets', 'Russo-OFL.txt'), 'utf8'),
]);

const css = stylesheet.replace(/url\((["']?)\.\.\/assets\/([^"')]+)\1\)/g,
  (_, _quote, filename) => `url("${embeddedUrl(filename)}")`);
html = html.replace(/\b(src|href)="\.\/assets\/([^"]+)"/g, (tag, attribute, filename) =>
  Object.hasOwn(assets, filename) ? `${attribute}="${embeddedUrl(filename)}"` : tag);
const assetRegistry = Object.fromEntries(Object.entries(assets).filter(([filename]) => extname(filename) !== '.woff2'));
html = html.replace(scripts[0][0], () => (
  `<script>window.lastBoltAssets = ${safeScript(JSON.stringify(assetRegistry))};</script>\n` +
  `<script type="module">\n${safeScript(script)}\n</script>`
));
html = html.replace(styles[0][0], () => `<style>\n${css}\n</style>`);
const rubikLicense=await readFile(resolve(dist,'assets','Rubik-OFL.txt'),'utf8');
html = html.replace('</head>', () => `<script type="text/plain" id="russo-one-license">\n${safeScript(license+'\n'+rubikLicense)}</script>\n</head>`);

await mkdir(output, { recursive: true });
await writeFile(resolve(output, 'index.html'), html);
console.log(`dist-offline/index.html (${Buffer.byteLength(html)} bytes)`);
if (process.argv.includes('--update-playtest')) {
  await mkdir(resolve('playtest'), { recursive: true });
  await writeFile(playtest, html);
  console.log('playtest/index.html updated');
}
if (process.argv.includes('--check-playtest') && await readFile(playtest, 'utf8') !== html) {
  throw new Error('playtest/index.html is out of date. Run npm run build:live and commit the updated file.');
}
