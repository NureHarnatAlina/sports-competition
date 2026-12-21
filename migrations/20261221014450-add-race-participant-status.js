module.exports = {
  async up(db) {
    await db.collection('race_participants').updateMany(
      {
        status: { $exists: false },
        finishTime: { $exists: true, $ne: null },
      },
      { $set: { status: 'finished' } },
    );

    await db.collection('race_participants').updateMany(
      { status: { $exists: false } },
      { $set: { status: 'unknown' } },
    );
  },

  async down(db) {
    await db.collection('race_participants').updateMany(
      {},
      { $unset: { status: '' } },
    );
  },
};
