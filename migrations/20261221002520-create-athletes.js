module.exports = {
  async up(db) {
    await db.createCollection('athletes');
  },

  async down(db) {
    await db.dropCollection('athletes');
  },
};
