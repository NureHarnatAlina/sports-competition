module.exports = {
  async up(db) {
    await db.createCollection('competitions');
  },

  async down(db) {
    await db.dropCollection('competitions');
  },
};
