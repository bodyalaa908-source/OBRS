// DESIGN PATTERN 2 - REPOSITORY
// Every table has one repository class. Controllers and services never write SQL; they ask a
// repository ("find the user with this e-mail"). This hides the database behind a clean API
// and keeps all SQL in the Model layer of the MVC architecture.
const Database = require('../config/Database');

class BaseRepository {
  constructor(table) {
    this.table = table;
    this.db = Database.getInstance();
  }

  async findById(id, conn = null) {
    const rows = await this.db.query(`SELECT * FROM \`${this.table}\` WHERE id = ?`, [id], conn);
    return rows[0] || null;
  }
}

module.exports = BaseRepository;
