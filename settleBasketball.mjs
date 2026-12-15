import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const { gradePick, statsFromBoxScore } = require('./src/basketball/grade.cjs');
const { highlightlyGet, configureHighlightly, isQuotaError } = require('./src/basketball/highlightly.cjs');

const url = process.env.VITE_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
const HL = process.env.HIGHLIGHTLY_API_KEY;
if (!url || !key || !HL) {
  console.error('Missing env vars (Supabase or HIGHLIGHTLY_API_KEY)');
  process.exit(1);
}
const MAX_MATCHES = 6;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
configureHighlightly({ budget: MAX_MATCHES + 2 });

const supabase = createClient(url, key);
const cutoff = new Date(Date.now() - 4 * 3600 * 1000).toISOString();
const { data: rows, error } = await supabase
  .from('pick_log')
  .select('*')
  .like('match_id', 'bb-%')
  .is('correct', null)
  .neq('confidence', 'PUSH')
  .lt('kickoff', cutoff);
if (error) {
  console.error('Read failed:', error.message);
  process.exit(1);
}

const pending = (rows || []).filter((r) => !String(r.actual_result || '').startsWith('push'));
const byMatch = {};
for (const r of pending) (byMatch[r.match_id] = byMatch[r.match_id] || []).push(r);
const ids = Object.keys(byMatch).slice(0, MAX_MATCHES);
console.log(`Basketball picks awaiting result: ${pending.length} across ${Object.keys(byMatch).length} games (checking ${ids.length})`);

let graded = 0, notFinal = 0, failed = 0, skipped = 0;
for (const mid of ids) {
  let body;
  try {
    body = await highlightlyGet('/matches/' + mid.replace('bb-', ''));
  } catch (e) {
    console.log('fetch failed', mid, e.message);
    failed++;
    if (isQuotaError(e)) {
      console.log('Highlightly quota or rate limit, stopping settlement');
      break;
    }
    await sleep(2000);
    continue;
  }
  const m = Array.isArray(body) ? body[0] : body;
  const st = m && m.state;
  if (!st || st.description !== 'Finished') {
    notFinal++;
    await sleep(2000);
    continue;
  }
  const score = st.score || {};
  const picks = byMatch[mid];
  const needsPlayers = picks.some((r) => String(r.market || '').startsWith('player_'));
  let players = null;
  if (needsPlayers) {
    try {
      players = statsFromBoxScore(await highlightlyGet('/box-score/' + mid.replace('bb-', '')));
    } catch (e) {
      console.log('box score failed', mid, e.message);
      if (isQuotaError(e)) break;
    }
  }
  for (const r of picks) {
    const result = gradePick(r.market, score, r.competition, { players });
    if (!result || result.skip) {
      skipped++;
      console.log('  not gradeable yet', r.market);
      continue;
    }
    const patch = { actual_result: result.actual || null };
    if (result.push) {
      patch.confidence = 'PUSH';
      patch.actual_result = 'push ' + (result.actual || '');
    } else {
      patch.correct = !!result.correct;
    }
    const { error: ue } = await supabase.from('pick_log').update(patch).eq('id', r.id);
    if (ue) console.log('update failed', mid, ue.message);
    else graded++;
  }
  await sleep(2000);
}
console.log(`Graded: ${graded} | not finished yet: ${notFinal} | skipped: ${skipped} | failed: ${failed}`);
