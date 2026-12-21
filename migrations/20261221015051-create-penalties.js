module.exports = {
  async up(db) {
    await db.createCollection('penalties');
  },

  async down(db) {
    await db.dropCollection('penalties');
  },
};
