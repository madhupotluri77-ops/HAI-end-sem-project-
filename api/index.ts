import type { Request, Response } from 'express';
import { app } from '../serverApp.js';

export default function handler(req: Request, res: Response) {
  const parsed = new URL(req.url || '/', 'http://localhost');
  const subPath = parsed.searchParams.get('__path');
  if (subPath !== null) {
    parsed.searchParams.delete('__path');
    const remainingQs = parsed.searchParams.toString();
    const cleanSub = subPath.replace(/^\/+/, '');
    req.url = `/api/${cleanSub}${remainingQs ? `?${remainingQs}` : ''}`;
  }
  return app(req, res);
}
