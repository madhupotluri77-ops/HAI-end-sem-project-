import type { Request, Response } from 'express';
import { app } from '../serverApp.js';

export default function handler(req: Request, res: Response) {
  req.url = '/api/analyze-clarity';
  return app(req, res);
}
