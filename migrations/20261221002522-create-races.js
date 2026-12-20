module.exports = {
  async up(db) {
    await db.createCollection('races');
  },

  async down(db) {
    await db.dropCollection('races');
  },
};
