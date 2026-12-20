module.exports = {
  async up(db) {
    await db.createCollection('checkpoints');
  },

  async down(db) {
    await db.dropCollection('checkpoints');
  },
};
