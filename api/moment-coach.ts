import type { Request, Response } from 'express';
import { app } from '../serverApp.js';

export default function handler(req: Request, res: Response) {
  req.url = '/api/moment-coach';
  return app(req, res);
}
