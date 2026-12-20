module.exports = {
  async up(db) {
    await db.createCollection('checkpoint_results');
  },

  async down(db) {
    await db.dropCollection('checkpoint_results');
  },
};
