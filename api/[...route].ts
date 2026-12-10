import type { Request, Response } from 'express';
import { createApiApp } from '../server/app';
import { EventPlatformStore } from '../server/store';

const { app } = createApiApp({
  store: new EventPlatformStore('/tmp/nuqtat-liqa.json'),
});

export default function handler(req: Request, res: Response) {
  if (!req.url?.startsWith('/api')) {
    req.url = `/api${req.url?.startsWith('/') ? req.url : `/${req.url || ''}`}`;
  }
  return app(req, res);
}
