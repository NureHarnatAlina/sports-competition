module.exports = {
  async up(db) {
    await db.createCollection('race_participants');
  },

  async down(db) {
    await db.dropCollection('race_participants');
  },
};
