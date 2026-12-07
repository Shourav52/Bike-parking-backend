// Runs a group of writes atomically (NFR-07: an event is never left half-written).
// MongoDB transactions need a replica set (MongoDB Atlas has one by default).
// On a plain local mongod there is no replica set, so we fall back to running
// the writes without a transaction and print a warning once.
const mongoose = require('mongoose');

let transactionsSupported = null; // null = not checked yet

function isNoReplicaSetError(err) {
  return (
    err &&
    (err.code === 20 ||
      err.codeName === 'IllegalOperation' ||
      /replica set|Transaction numbers are only allowed/i.test(err.message || ''))
  );
}

async function runAtomic(work) {
  if (transactionsSupported === false) return work(null);

  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      result = await work(session);
    });
    transactionsSupported = true;
    return result;
  } catch (err) {
    if (transactionsSupported === null && isNoReplicaSetError(err)) {
      transactionsSupported = false;
      console.warn(
        '[db] Transactions not supported (no replica set). Running without transactions. ' +
          'Use MongoDB Atlas for full atomic writes.'
      );
      return work(null);
    }
    throw err;
  } finally {
    await session.endSession();
  }
}

module.exports = { runAtomic };
