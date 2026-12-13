// Inserts demo data: 1 administrator, 4 users, 10 categories and ~34 listings.
// Usage: node database/seed.js     (run `npm run db:setup` first). Safe to run once on an empty database.
require('dotenv').config();
const bcrypt = require('bcrypt');
const mysql = require('mysql2/promise');

const USERS = [
  ['System Administrator', 'admin@obrs.test', '01000000001', 'Admin@123', 'admin', 'active'],
  ['Ahmed Hassan', 'ahmed@obrs.test', '01011111111', 'Test@1234', 'user', 'active'],   // seller
  ['Mona Ali', 'mona@obrs.test', '01022222222', 'Test@1234', 'user', 'active'],        // seller
  ['Sara Mostafa', 'sara@obrs.test', '01033333333', 'Test@1234', 'user', 'active'],    // buyer
  ['Omar Khaled', 'omar@obrs.test', '01044444444', 'Test@1234', 'user', 'active'],     // second buyer / spare
];
const CATEGORIES = ['Computer Science', 'Engineering', 'Medicine', 'Business', 'Literature', 'Science', 'Languages', 'Law', 'Self-Development', "Children's Books"];
// [seller index, category, isbn, title, author, publisher, edition, language, condition, price, qty, status]
const L = [
  [1, 'Computer Science', '9780134685991', 'Effective Java', 'Joshua Bloch', 'Addison-Wesley', '3rd', 'English', 'Like New', 420, 3, 'active'],
  [1, 'Computer Science', '9780262033848', 'Introduction to Algorithms', 'Cormen, Leiserson, Rivest, Stein', 'MIT Press', '3rd', 'English', 'Good', 650, 2, 'active'],
  [1, 'Computer Science', '9780132350884', 'Clean Code', 'Robert C. Martin', 'Prentice Hall', '1st', 'English', 'Good', 300, 4, 'active'],
  [1, 'Computer Science', '9780596517748', 'JavaScript: The Good Parts', 'Douglas Crockford', "O'Reilly", '1st', 'English', 'Acceptable', 120, 5, 'active'],
  [1, 'Computer Science', '9780135974445', 'Software Engineering', 'Ian Sommerville', 'Pearson', '10th', 'English', 'Like New', 480, 2, 'active'],
  [1, 'Computer Science', '9780201633610', 'Design Patterns', 'Gamma, Helm, Johnson, Vlissides', 'Addison-Wesley', '1st', 'English', 'Good', 350, 1, 'active'],
  [1, 'Computer Science', '9780321125217', 'Domain-Driven Design', 'Eric Evans', 'Addison-Wesley', '1st', 'English', 'Good', 380, 2, 'active'],
  [1, 'Computer Science', '9780128201091', 'Computer Organization and Design', 'Patterson, Hennessy', 'Morgan Kaufmann', '5th', 'English', 'Acceptable', 400, 3, 'active'],
  [2, 'Computer Science', '9780133594140', 'Database System Concepts', 'Silberschatz, Korth, Sudarshan', 'McGraw-Hill', '6th', 'English', 'Good', 520, 2, 'active'],
  [2, 'Computer Science', '9780136042594', 'Artificial Intelligence: A Modern Approach', 'Russell, Norvig', 'Pearson', '3rd', 'English', 'Like New', 700, 1, 'active'],
  [2, 'Computer Science', '9781118063330', 'Operating System Concepts', 'Silberschatz, Galvin, Gagne', 'Wiley', '9th', 'English', 'Good', 450, 2, 'active'],
  [2, 'Engineering', '9780134610672', 'Engineering Mechanics: Statics', 'Hibbeler', 'Pearson', '14th', 'English', 'Good', 390, 2, 'active'],
  [2, 'Engineering', '9780470458211', 'Advanced Engineering Mathematics', 'Erwin Kreyszig', 'Wiley', '10th', 'English', 'Acceptable', 280, 3, 'active'],
  [2, 'Engineering', '9780073398228', 'Fundamentals of Electric Circuits', 'Alexander, Sadiku', 'McGraw-Hill', '5th', 'English', 'Like New', 430, 2, 'active'],
  [2, 'Medicine', '9780323529570', 'Gray\'s Anatomy for Students', 'Drake, Vogl, Mitchell', 'Elsevier', '4th', 'English', 'Like New', 900, 1, 'active'],
  [2, 'Medicine', '9780323640831', 'Guyton and Hall Textbook of Medical Physiology', 'Hall', 'Elsevier', '14th', 'English', 'Good', 850, 2, 'active'],
  [1, 'Business', '9780132109259', 'Principles of Marketing', 'Kotler, Armstrong', 'Pearson', '15th', 'English', 'Good', 350, 3, 'active'],
  [1, 'Business', '9781260575729', 'Financial Accounting', 'Libby, Libby, Short', 'McGraw-Hill', '10th', 'English', 'Acceptable', 260, 2, 'active'],
  [2, 'Business', '9780743269513', 'Good to Great', 'Jim Collins', 'HarperBusiness', '1st', 'English', 'Like New', 150, 4, 'active'],
  [2, 'Literature', '9780061120084', 'To Kill a Mockingbird', 'Harper Lee', 'Harper Perennial', '1st', 'English', 'Good', 90, 6, 'active'],
  [1, 'Literature', '9780451524935', '1984', 'George Orwell', 'Signet Classics', '1st', 'English', 'Good', 80, 5, 'active'],
  [1, 'Literature', '9780141439518', 'Pride and Prejudice', 'Jane Austen', 'Penguin Classics', '1st', 'English', 'Like New', 70, 4, 'active'],
  [2, 'Literature', null, 'أولاد حارتنا', 'نجيب محفوظ', 'دار الشروق', '1st', 'Arabic', 'Good', 110, 3, 'active'],
  [2, 'Literature', null, 'الأيام', 'طه حسين', 'دار المعارف', '1st', 'Arabic', 'Acceptable', 75, 2, 'active'],
  [1, 'Science', '9780553380163', 'A Brief History of Time', 'Stephen Hawking', 'Bantam', '1st', 'English', 'Good', 130, 3, 'active'],
  [1, 'Science', '9780321910653', 'Campbell Biology', 'Urry, Cain, Wasserman', 'Pearson', '11th', 'English', 'Acceptable', 600, 2, 'active'],
  [2, 'Science', '9781118230725', 'Fundamentals of Physics', 'Halliday, Resnick, Walker', 'Wiley', '10th', 'English', 'Good', 480, 2, 'active'],
  [2, 'Languages', '9780194779012', 'Oxford Advanced Learner\'s Dictionary', 'Hornby', 'Oxford University Press', '9th', 'English', 'Like New', 220, 3, 'active'],
  [1, 'Languages', null, 'Le Petit Prince', 'Antoine de Saint-Exupéry', 'Gallimard', '1st', 'French', 'Good', 95, 2, 'active'],
  [1, 'Self-Development', '9780735211292', 'Atomic Habits', 'James Clear', 'Avery', '1st', 'English', 'Like New', 200, 5, 'active'],
  [2, 'Self-Development', '9781982137274', 'The 7 Habits of Highly Effective People', 'Stephen R. Covey', 'Simon & Schuster', '1st', 'English', 'Good', 160, 3, 'active'],
  [1, "Children's Books", '9780064400558', "Charlotte's Web", 'E. B. White', 'HarperCollins', '1st', 'English', 'Good', 60, 0, 'sold_out'],
  [1, 'Computer Science', '9780134494166', 'Clean Architecture', 'Robert C. Martin', 'Prentice Hall', '1st', 'English', 'Like New', 360, 2, 'pending'],
  [2, 'Law', null, 'Introduction to Commercial Law', 'Various authors', 'Cairo University Press', '2nd', 'English', 'Good', 140, 2, 'pending'],
  [1, 'Business', '9780066620992', 'Good Strategy Bad Strategy', 'Richard Rumelt', 'Crown Business', '1st', 'English', 'Good', 170, 1, 'pending'],
];

(async () => {
  const conn = await mysql.createConnection({
    host: process.env.DB_HOST || 'localhost', port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'root', password: process.env.DB_PASSWORD || '', database: process.env.DB_NAME || 'obrs' });
  const [[{ n }]] = await conn.query('SELECT COUNT(*) AS n FROM users');
  if (n > 0) { console.log('Database already contains users - seed skipped. Use `npm run db:reset` to start over.'); await conn.end(); return; }

  const ids = [];
  for (const [name, email, mobile, pw, role, status] of USERS) {
    const [r] = await conn.query('INSERT INTO users (full_name,email,mobile,password_hash,role,status) VALUES (?,?,?,?,?,?)',
      [name, email, mobile, await bcrypt.hash(pw, 10), role, status]);
    ids.push(r.insertId);
  }
  const catId = {};
  for (const c of CATEGORIES) { const [r] = await conn.query('INSERT INTO categories (name) VALUES (?)', [c]); catId[c] = r.insertId; }
  for (const [s, cat, isbn, title, author, pub, ed, lang, cond, price, qty, status] of L) {
    await conn.query(
      `INSERT INTO listings (seller_id,category_id,isbn,title,author,publisher,edition,language,condition_grade,price,quantity,description,status)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [ids[s], catId[cat], isbn, title, author, pub, ed, lang, cond, price, qty, `Used copy in ${cond.toLowerCase()} condition. Smoke-free home.`, status]);
  }
  console.log(`Seeded ${USERS.length} users, ${CATEGORIES.length} categories, ${L.length} listings.`);
  console.log('Admin: admin@obrs.test / Admin@123   Seller: ahmed@obrs.test, mona@obrs.test   Buyer: sara@obrs.test, omar@obrs.test  (password Test@1234)');
  await conn.end();
})().catch((e) => { console.error(e); process.exit(1); });
