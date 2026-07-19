import { classifyEvent } from '../src/classify.mjs';
import { openDatabase } from '../src/database.mjs';

const databasePath = process.env.OBSERVATORY_DB;
if (!databasePath) throw new Error('OBSERVATORY_DB est requis');

const database = openDatabase(databasePath);
const rows = database.raw.prepare('SELECT id, path, user_agent, status FROM events').all();
const update = database.raw.prepare(`UPDATE events SET
  classification = ?, bot_name = ?, bot_category = ?, risk_score = ?, signals = ?
  WHERE id = ?`);

database.raw.exec('BEGIN IMMEDIATE');
try {
  for (const row of rows) {
    const result = classifyEvent({ path: row.path, userAgent: row.user_agent, status: row.status });
    update.run(result.classification, result.botName, result.botCategory, result.riskScore, JSON.stringify(result.signals), row.id);
  }
  database.setMeta('classifier_version', '2');
  database.raw.exec('COMMIT');
  console.log(JSON.stringify({ reclassified: rows.length, classifierVersion: 2 }));
} catch (error) {
  database.raw.exec('ROLLBACK');
  throw error;
} finally {
  database.close();
}
