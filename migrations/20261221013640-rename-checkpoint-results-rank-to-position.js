module.exports = {
  async up(db) {
    await db.collection('checkpoint_results').updateMany(
      { rank: { $exists: true }, position: { $exists: false } },
      { $rename: { rank: 'position' } }
    );
  },

  async down(db) {
    await db.collection('checkpoint_results').updateMany(
      { position: { $exists: true }, rank: { $exists: false } },
      { $rename: { position: 'rank' } }
    );
  },
};
