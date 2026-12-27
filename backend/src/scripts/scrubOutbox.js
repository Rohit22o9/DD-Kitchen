/**
 * One-off clean-up for databases used before delivered emails were scrubbed.
 * Older versions kept every sent message in full, including reset links.
 *
 *   npm run scrub:outbox               # count only, changes nothing
 *   APPLY=true npm run scrub:outbox    # remove the message bodies
 *
 * Only delivered jobs are touched. A masked address, the template and the
 * subject are kept. MongoDB then removes the jobs 30 days later.
 */
const { connectDB, closeDB } = require('../config/db');
const OutboxJob = require('../models/OutboxJob');
const { scrubPayload } = require('../services/outboxService');

const scrubDelivered = async ({ apply = false } = {}) => {
  const filter = { status: 'done', scrubbed: { $ne: true } };
  const found = await OutboxJob.countDocuments(filter);
  if (!apply) return { found, scrubbed: 0 };
  let scrubbed = 0;
  for await (const job of OutboxJob.find(filter).cursor()) {
    await OutboxJob.updateOne({ _id: job._id }, { payload: scrubPayload(job), scrubbed: true, completed_at: job.completed_at || new Date() });
    scrubbed += 1;
  }
  return { found, scrubbed };
};

module.exports = { scrubDelivered };

if (require.main === module) {
  (async () => {
    const apply = process.env.APPLY === 'true';
    await connectDB();
    const { found, scrubbed } = await scrubDelivered({ apply });
    console.log(apply ? `Removed the content of ${scrubbed} delivered message(s).` : `${found} delivered message(s) still hold their content. Run again with APPLY=true to remove it.`);
    await closeDB();
  })().catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
}
