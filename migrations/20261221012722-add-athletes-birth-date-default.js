module.exports = {
  async up(db) {
    await db
      .collection('athletes')
      .updateMany(
        { birthDate: { $exists: false } },
        { $set: { birthDate: null } },
      );
  },

  async down(db) {
    await db
      .collection('athletes')
      .updateMany({}, { $unset: { birthDate: '' } });
  },
};
