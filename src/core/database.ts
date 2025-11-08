import Database from 'better-sqlite3';
import path from 'path';
import os from 'os';
import fs from 'fs';

export class DatabaseManager {
  private db: Database.Database;

  constructor() {
    const dbDir = path.join(os.homedir(), '.claude-code-mcp');
    if (!fs.existsSync(dbDir)) {
      fs.mkdirSync(dbDir, { recursive: true });
    }

    const dbPath = path.join(dbDir, 'history.db');

    try {
      this.db = new Database(dbPath);
      // Skip WAL mode for now to avoid I/O errors
      // this.db.pragma('journal_mode = WAL');

      this.initialize();
    } catch (error) {
      console.error('Database initialization error:', error);
      // Try to recover by creating a new database
      if (fs.existsSync(dbPath)) {
        fs.unlinkSync(dbPath);
      }
      this.db = new Database(dbPath);
      this.initialize();
    }
  }

  private initialize() {
    // Simple schema - just what we need for v1
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS conversations (
        id TEXT PRIMARY KEY,
        file_path TEXT UNIQUE NOT NULL,
        project_name TEXT,
        content TEXT NOT NULL,  -- Full conversation as JSON
        summary TEXT,
        started_at TEXT,
        indexed_at TEXT DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS messages (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        conversation_id TEXT NOT NULL,
        sequence_number INTEGER NOT NULL,
        role TEXT NOT NULL,
        content TEXT NOT NULL,
        timestamp TEXT,
        FOREIGN KEY (conversation_id) REFERENCES conversations(id)
      );

      -- Full-text search on messages
      CREATE VIRTUAL TABLE IF NOT EXISTS messages_fts USING fts5(
        conversation_id,
        content,
        content=messages,
        content_rowid=id
      );

      -- Trigger to keep FTS in sync
      CREATE TRIGGER IF NOT EXISTS messages_ai
        AFTER INSERT ON messages BEGIN
        INSERT INTO messages_fts(conversation_id, content)
        VALUES (new.conversation_id, new.content);
      END;
    `);
  }

  saveConversation(id: string, filePath: string, projectName: string, content: any, summary: string, startedAt: string) {
    const stmt = this.db.prepare(`
      INSERT OR REPLACE INTO conversations (id, file_path, project_name, content, summary, started_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `);

    stmt.run(id, filePath, projectName, JSON.stringify(content), summary, startedAt);
  }

  saveMessage(conversationId: string, sequence: number, role: string, content: string, timestamp?: string) {
    const stmt = this.db.prepare(`
      INSERT INTO messages (conversation_id, sequence_number, role, content, timestamp)
      VALUES (?, ?, ?, ?, ?)
    `);

    stmt.run(conversationId, sequence, role, content, timestamp || new Date().toISOString());
  }

  search(query: string, limit: number = 10): any[] {
    // Escape special characters for FTS5
    // If query contains special chars, wrap in quotes
    let ftsQuery = query;
    if (/[-*()"]/.test(query)) {
      // Escape existing quotes and wrap in quotes
      ftsQuery = '"' + query.replace(/"/g, '""') + '"';
    }

    // Simple FTS search
    const stmt = this.db.prepare(`
      SELECT DISTINCT
        c.id,
        c.project_name,
        c.summary,
        c.started_at,
        snippet(messages_fts, 1, '<mark>', '</mark>', '...', 32) as snippet
      FROM messages_fts
      JOIN conversations c ON messages_fts.conversation_id = c.id
      WHERE messages_fts MATCH ?
      ORDER BY rank
      LIMIT ?
    `);

    return stmt.all(ftsQuery, limit);
  }

  getConversation(id: string): any {
    const stmt = this.db.prepare(`
      SELECT * FROM conversations WHERE id = ?
    `);

    const conversation = stmt.get(id) as any;
    if (conversation && conversation.content) {
      conversation.content = JSON.parse(conversation.content);
    }
    return conversation;
  }

  getMessages(conversationId: string): any[] {
    const stmt = this.db.prepare(`
      SELECT * FROM messages
      WHERE conversation_id = ?
      ORDER BY sequence_number
    `);

    return stmt.all(conversationId);
  }

  listProjects(): any[] {
    const stmt = this.db.prepare(`
      SELECT
        project_name,
        COUNT(*) as conversation_count,
        MAX(started_at) as last_activity
      FROM conversations
      GROUP BY project_name
      ORDER BY last_activity DESC
    `);

    return stmt.all();
  }

  close() {
    this.db.close();
  }
}