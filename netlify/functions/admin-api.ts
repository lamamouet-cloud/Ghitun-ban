import type { Config, Context } from '@netlify/functions';
import express, { type ErrorRequestHandler } from 'express';
import serverless from 'serverless-http';
import { getManagedPool } from '../../db/managed.ts';
import { createAdminRouter } from '../../src/server/adminRoutes.ts';
import { useManagedDatabase } from '../../src/server/db.ts';

useManagedDatabase(getManagedPool);

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '128kb' }));
app.use('/api/admin', createAdminRouter({ requireBootstrapKey: true }));
app.use((_request, response) => {
  response.status(404).json({ error: 'Route d’administration introuvable.' });
});
const handleExpressError: ErrorRequestHandler = (error, _request, response, next) => {
  if (response.headersSent) return next(error);
  if (error.status === 400 || error.status === 413) {
    response.status(error.status).json({ error: 'Corps de requête invalide ou trop volumineux.' });
    return;
  }
  response.status(500).json({ error: 'Service d’administration indisponible.' });
};
app.use(handleExpressError);

const handleRequest = serverless(app);

interface AdapterResponse {
  statusCode: number;
  body: string;
  headers: Record<string, string>;
  isBase64Encoded: boolean;
}

export default async (request: Request, context: Context) => {
  const url = new URL(request.url);
  const headers = Object.fromEntries(request.headers);
  headers['x-forwarded-for'] = context.ip;
  delete headers['transfer-encoding'];
  delete headers['content-length'];

  const result = (await handleRequest({
    version: '2.0',
    rawPath: url.pathname,
    rawQueryString: url.search.slice(1),
    headers,
    body: request.body ? Buffer.from(await request.arrayBuffer()) : '',
    requestContext: { http: { method: request.method, sourceIp: context.ip } },
  }, {})) as AdapterResponse;

  const responseHeaders = new Headers(result.headers);
  responseHeaders.set('Cache-Control', 'no-store');
  const noBody = request.method === 'HEAD' || [204, 205, 304].includes(result.statusCode);
  return new Response(noBody ? null : result.isBase64Encoded ? Buffer.from(result.body, 'base64') : result.body, {
    status: result.statusCode,
    headers: responseHeaders,
  });
};

export const config: Config = { path: '/api/admin/*' };
