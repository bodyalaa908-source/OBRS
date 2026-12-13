// DESIGN PATTERN 1 - SINGLETON
// Exactly one connection pool exists for the whole application. Every repository calls
// Database.getInstance() and receives the SAME object, so we never open duplicate pools.
const mysql = require('mysql2/promise');
const config = require('./index');

class Database {
  constructor() {
    if (Database._instance) {
      throw new Error('Use Database.getInstance() - the constructor is private.');
    }
    this.pool = mysql.createPool({
      ...config.db,
      waitForConnections: true,
      connectionLimit: 10,
      timezone: 'Z', // store and read all DATETIME values as UTC
      decimalNumbers: true,
    });
  }

  static getInstance() {
    if (!Database._instance) {
      Database._instance = new Database();
    }
    return Database._instance;
  }

  /** Run one parameterised SQL statement. Pass `conn` to run inside a transaction. */
  async query(sql, params = [], conn = null) {
    const [rows] = await (conn || this.pool).query(sql, params);
    return rows;
  }

  /** Run `work(conn)` in a transaction: commit on success, roll back on any error. */
  async withTransaction(work) {
    const conn = await this.pool.getConnection();
    try {
      await conn.beginTransaction();
      const result = await work(conn);
      await conn.commit();
      return result;
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  }

  async close() {
    await this.pool.end();
    Database._instance = null;
  }
}

Database._instance = null;
module.exports = Database;
