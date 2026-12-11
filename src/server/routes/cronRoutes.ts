import { Router } from 'express';
import { verifyCronSecret } from '../middleware/security.ts';
import {
  runNightlyMaintenanceJob,
  runNoShowProcessingJob,
  runPreparationSnapshotsJob,
} from '../services/cronService.ts';

export const cronRouter = Router();

cronRouter.use(verifyCronSecret);

cronRouter.post('/snapshots', async (_req, res) => {
  try {
    const result = await runPreparationSnapshotsJob();
    res.json({ ok: true, ...result });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Snapshot job failed.' });
  }
});

cronRouter.post('/no-shows', async (_req, res) => {
  try {
    const result = await runNoShowProcessingJob();
    res.json({ ok: true, ...result });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'No-show job failed.' });
  }
});

cronRouter.post('/nightly', async (_req, res) => {
  try {
    const result = await runNightlyMaintenanceJob();
    res.json({ ok: true, ...result });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Nightly job failed.' });
  }
});
