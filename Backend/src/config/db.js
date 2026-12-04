const sqlite3 = require("sqlite3").verbose();

const db = new sqlite3.Database(process.env.DATA_DIR ? require("path").join(process.env.DATA_DIR, "deployverse.db") : "./deployverse.db", (err) => {
    if (err) {
        console.error("Database connection failed:", err.message);
    } else {
        console.log("Connected to DeployVerse SQLite database");
    }
});

db.serialize(() => {
    db.run(`
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            email TEXT UNIQUE NOT NULL,
            password TEXT NOT NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
    `);

    db.run(`
        CREATE TABLE IF NOT EXISTS projects (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            name TEXT NOT NULL,
            repository_url TEXT NOT NULL,
            branch TEXT DEFAULT 'main',
            target_dir TEXT DEFAULT '.',
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (user_id) REFERENCES users(id)
        )
    `);

    // Migration: add target_dir to existing databases that pre-date this column.
    // ALTER TABLE ADD COLUMN is idempotent in SQLite (error is silently swallowed).
    db.run(`ALTER TABLE projects ADD COLUMN target_dir TEXT DEFAULT '.'`, (err) => {
        if (err && !err.message.includes("duplicate column")) {
            console.error("Migration warning (target_dir):", err.message);
        }
    });

    db.run(`
        CREATE TABLE IF NOT EXISTS deployments (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            project_id INTEGER NOT NULL,
            status TEXT NOT NULL,
            commit_id TEXT,
            live_url TEXT,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (project_id) REFERENCES projects(id)
        )
    `);

    console.log("Database tables are ready");
});

module.exports = db;
