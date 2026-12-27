const { escapeRegExp } = require('./httpError');

/** Case-insensitive "contains" search over a few fields. The text is matched literally. */
const searchFilter = (search, fields) => {
  const q = String(search || '').trim().slice(0, 100);
  if (!q) return {};
  const rx = new RegExp(escapeRegExp(q), 'i');
  return { $or: fields.map((f) => ({ [f]: rx })) };
};

/**
 * With `page`, returns { items, total, page, pages }. Without it, returns a
 * plain array capped at legacyLimit (the shape older clients expect).
 * `shape` maps the array of documents to the array sent to the client.
 */
const paginate = async (Model, filter, { sort, page, limit = 25, legacyLimit = 500, select, shape = (d) => d }) => {
  const query = Model.find(filter).sort({ ...sort, _id: -1 });
  if (select) query.select(select);
  if (!page) return shape(await query.limit(legacyLimit));
  const [docs, total] = await Promise.all([query.skip((page - 1) * limit).limit(limit), Model.countDocuments(filter)]);
  return { items: await shape(docs), total, page, pages: Math.max(1, Math.ceil(total / limit)) };
};

module.exports = { paginate, searchFilter };
