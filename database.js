const sqlite3 = require('sqlite3').verbose();
const path = require('path');

const dbPath = path.join(__dirname, 'database.sqlite');
const db = new sqlite3.Database(dbPath);

db.serialize(() => {
    // Create Events Table
    db.run(`
        CREATE TABLE IF NOT EXISTS events (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT UNIQUE NOT NULL,
            total_seats INTEGER NOT NULL,
            available_seats INTEGER NOT NULL,
            event_date TEXT NOT NULL
        )
    `);

    // Create Registrations Table
    db.run(`
        CREATE TABLE IF NOT EXISTS registrations (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            event_id INTEGER NOT NULL,
            user_name TEXT NOT NULL,
            registration_time DATETIME DEFAULT CURRENT_TIMESTAMP,
            status TEXT DEFAULT 'ACTIVE',
            UNIQUE(event_id, user_name, status), -- Prevents double active registration
            FOREIGN KEY(event_id) REFERENCES events(id)
        )
    `);

    // Seed data if empty
    db.get("SELECT COUNT(*) as count FROM events", (err, row) => {
        if (!err && row.count === 0) {
            const tomorrow = new Date();
            tomorrow.setDate(tomorrow.getDate() + 1);
            const nextWeek = new Date();
            nextWeek.setDate(nextWeek.getDate() + 7);

            db.run("INSERT INTO events (name, total_seats, available_seats, event_date) VALUES (?, ?, ?, ?)",
                ['Tech Conference 2026', 5, 5, tomorrow.toISOString().split('T')[0]]);
            db.run("INSERT INTO events (name, total_seats, available_seats, event_date) VALUES (?, ?, ?, ?)",
                ['Node.js Workshop', 2, 2, nextWeek.toISOString().split('T')[0]]);
        }
    });
});

module.exports = db;