import { Router } from 'express';
import { ok } from '../../lib/http';
import type { NoticeService } from './service';

/** Public /api/v1/notices: the published Kisan Board notices. */
export function noticesRouter(service: NoticeService): Router {
  const router = Router();
  router.get('/', async (_req, res) => {
    // Notices change a few times a day at most: a short shared cache saves farmers' mobile data.
    res.set('Cache-Control', 'public, max-age=300');
    const notices = await service.listPublic();
    ok(res, notices, { total: notices.length });
  });
  return router;
}
