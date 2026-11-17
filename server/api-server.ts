import http from 'node:http';
import { handleApi } from './dev-api';

const port = Number(process.env.PORT ?? 8787);
const host = process.env.HOST ?? '127.0.0.1';

const server = http.createServer((req, res) => {
  handleApi(req, res).catch((error: unknown) => {
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
    }
    res.end(JSON.stringify({ error: (error as Error).message }));
  });
});

server.listen(port, host, () => {
  console.log(`[pickword] api listening on http://${host}:${port}`);
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    server.close(() => process.exit(0));
  });
}
