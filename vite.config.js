import { defineConfig } from 'vite';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Vite plugin to serve /config/* and list /public/music/* files locally
 * so the music library and gifts.json work seamlessly in dev & preview.
 */
function pescarulLocalAssetsPlugin() {
  return {
    name: 'pescarul-local-assets',
    configureServer(server) {
      server.middlewares.use('/api/music-library', (req, res) => {
        const musicDir = path.resolve(process.cwd(), 'public/music');
        let files = [];
        try {
          if (fs.existsSync(musicDir)) {
            files = fs.readdirSync(musicDir)
              .filter((f) => /\.(mp3|wav|ogg)$/i.test(f))
              .map((filename) => ({
                filename,
                url: `/music/${encodeURIComponent(filename)}`,
                title: filename.replace(/\.(mp3|wav|ogg)$/i, '')
              }));
          }
        } catch (err) {
          files = [];
        }
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ tracks: files }));
      });

      server.middlewares.use('/config/gifts.json', (req, res, next) => {
        if (req.method === 'GET') {
          const configPath = path.resolve(process.cwd(), 'config/gifts.json');
          if (fs.existsSync(configPath)) {
            res.setHeader('Content-Type', 'application/json');
            res.end(fs.readFileSync(configPath, 'utf-8'));
            return;
          }
        }
        next();
      });
    }
  };
}

export default defineConfig({
  plugins: [pescarulLocalAssetsPlugin()],
  server: {
    port: 5173,
    host: '127.0.0.1'
  }
});
