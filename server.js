import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';

const PUBLIC_ROOT_FILES = new Set([
  'index.html',
  'style.css',
  'app.js',
  'planner.js',
  'sw.js',
  'manifest.webmanifest',
]);

const PUBLIC_DIRS = ['icons', 'tours', 'assistant', 'knowledge'];

for (const dir of PUBLIC_DIRS) {
  app.use(`/${dir}`, express.static(path.join(__dirname, dir), {
    setHeaders(res, filePath) {
      if (filePath.endsWith(`${path.sep}tours${path.sep}index.json`)) {
        res.setHeader('Cache-Control', 'no-cache');
      }
    },
  }));
}

app.get('/', (_req, res) => {
  res.setHeader('Cache-Control', 'no-cache');
  res.sendFile(path.join(__dirname, 'index.html'));
});

app.get('/:file', (req, res, next) => {
  const { file } = req.params;
  if (!PUBLIC_ROOT_FILES.has(file)) return next();
  res.setHeader('Cache-Control', 'no-cache');
  if (file === 'manifest.webmanifest') {
    res.type('application/manifest+json');
  }
  res.sendFile(path.join(__dirname, file));
});

app.use((_req, res) => {
  res.status(404).send('Not found');
});

app.listen(PORT, HOST, () => {
  console.log(`Tour Guide server listening on http://${HOST}:${PORT}`);
});
