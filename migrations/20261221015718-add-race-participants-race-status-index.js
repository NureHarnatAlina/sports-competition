module.exports = {
  async up(db) {
    await db.collection('race_participants').createIndex(
      { raceId: 1, status: 1 },
      { name: 'idx_race_id_status' },
    );
  },

  async down(db) {
    await db.collection('race_participants').dropIndex(
      'idx_race_id_status',
    );
  },
};
