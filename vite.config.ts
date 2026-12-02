import { readFile } from 'node:fs/promises';
import { defineConfig } from 'vite';

const gameShell = new URL('./src/game-shell.html', import.meta.url);

export default defineConfig({
  base: './',
  plugins: [{
    name: 'game-shell',
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        return html.includes('<!-- static-playtest -->')
          ? readFile(gameShell, 'utf8')
          : html;
      },
    },
  }],
});
