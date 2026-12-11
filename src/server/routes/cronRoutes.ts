import { Router, type Request, type Response } from 'express';
import { verifyCronSecret } from '../middleware/security.ts';
import {
  runNightlyMaintenanceJob,
  runNoShowProcessingJob,
  runPreparationSnapshotsJob,
} from '../services/cronService.ts';

export const cronRouter = Router();

cronRouter.use(verifyCronSecret);

const handleSnapshots = async (_req: Request, res: Response) => {
  try {
    const result = await runPreparationSnapshotsJob();
    res.json({ ok: true, ...result });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Snapshot job failed.' });
  }
};

const handleNoShows = async (_req: Request, res: Response) => {
  try {
    const result = await runNoShowProcessingJob();
    res.json({ ok: true, ...result });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'No-show job failed.' });
  }
};

const handleNightly = async (_req: Request, res: Response) => {
  try {
    const result = await runNightlyMaintenanceJob();
    res.json({ ok: true, ...result });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Nightly job failed.' });
  }
};

cronRouter.get('/snapshots', handleSnapshots);
cronRouter.post('/snapshots', handleSnapshots);
cronRouter.get('/preparation-snapshots', handleSnapshots);
cronRouter.post('/preparation-snapshots', handleSnapshots);

cronRouter.get('/no-shows', handleNoShows);
cronRouter.post('/no-shows', handleNoShows);
cronRouter.get('/process-no-shows', handleNoShows);
cronRouter.post('/process-no-shows', handleNoShows);

cronRouter.get('/nightly', handleNightly);
cronRouter.post('/nightly', handleNightly);
cronRouter.get('/daily-maintenance', handleNightly);
cronRouter.post('/daily-maintenance', handleNightly);
