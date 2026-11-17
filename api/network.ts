import type { IncomingMessage, ServerResponse } from 'node:http';
import { handleApi } from '../server/dev-api';

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  await handleApi(req, res);
}
