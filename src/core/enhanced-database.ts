import Database from 'better-sqlite3';
import path from 'path';
import os from 'os';
import fs from 'fs';

export class EnhancedDatabaseManager {
  private db: Database.Database;

  constructor(providedPath?: string) {
    let dbPath: string;

    if (providedPath) {
      dbPath = providedPath;
      const dbDir = path.dirname(dbPath);
      if (!fs.existsSync(dbDir)) {
        fs.mkdirSync(dbDir, { recursive: true });
      }
    } else {
      const dbDir = path.join(os.homedir(), '.claude-code-mcp');
      if (!fs.existsSync(dbDir)) {
        fs.mkdirSync(dbDir, { recursive: true });
      }
      dbPath = path.join(dbDir, 'history-v2.db');
    }

    try {
      this.db = new Database(dbPath);
      this.initialize();
      this.runMigrations();
    } catch (error) {
      console.error('Database initialization error:', error);
      if (fs.existsSync(dbPath)) {
        fs.unlinkSync(dbPath);
      }
      this.db = new Database(dbPath);
      this.initialize();
      this.runMigrations();
    }
  }

  private initialize() {
    this.db.exec(`
      -- Layer 1: Lightning Index (always loaded)
      CREATE TABLE IF NOT EXISTS conversations (
        id TEXT PRIMARY KEY,
        file_path TEXT UNIQUE NOT NULL,
        project_name TEXT,

        -- Core metadata
        started_at TEXT,
        ended_at TEXT,
        message_count INTEGER DEFAULT 0,
        token_count INTEGER DEFAULT 0,

        -- AI-generated summary and analysis
        summary TEXT,
        tags TEXT,  -- JSON array
        languages TEXT,  -- JSON array
        tools TEXT,  -- JSON array
        error_count INTEGER DEFAULT 0,
        success_indicator BOOLEAN,

        -- User feedback
        user_rating INTEGER,
        user_note TEXT,

        -- System metadata
        indexed_at TEXT DEFAULT CURRENT_TIMESTAMP,
        last_updated TEXT DEFAULT CURRENT_TIMESTAMP,
        ai_model TEXT
      );

      -- Create indexes for conversations
      CREATE INDEX IF NOT EXISTS idx_project_name ON conversations(project_name);
      CREATE INDEX IF NOT EXISTS idx_started_at ON conversations(started_at);
      CREATE INDEX IF NOT EXISTS idx_success ON conversations(success_indicator);
      CREATE INDEX IF NOT EXISTS idx_rating ON conversations(user_rating);

      -- Layer 2: Relevant Excerpts (loaded on demand)
      CREATE TABLE IF NOT EXISTS key_interactions (
        id TEXT PRIMARY KEY,
        conversation_id TEXT NOT NULL,
        sequence_number INTEGER NOT NULL,

        type TEXT CHECK(type IN ('problem_statement', 'solution', 'error_encountered', 'debugging_step', 'resolution')),
        user_prompt TEXT,
        assistant_response TEXT,  -- Truncated/summarized
        timestamp TEXT,
        relevance_score REAL DEFAULT 0.5,

        FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
      );

      -- Create indexes for key_interactions
      CREATE INDEX IF NOT EXISTS idx_conversation_seq ON key_interactions(conversation_id, sequence_number);
      CREATE INDEX IF NOT EXISTS idx_type ON key_interactions(type);
      CREATE INDEX IF NOT EXISTS idx_relevance ON key_interactions(relevance_score DESC);

      -- Error tracking
      CREATE TABLE IF NOT EXISTS error_messages (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        conversation_id TEXT NOT NULL,
        error_text TEXT NOT NULL,
        error_type TEXT,  -- TypeError, SyntaxError, etc.
        stack_trace TEXT,
        timestamp TEXT,
        was_resolved BOOLEAN DEFAULT 0,

        FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_error_conversation ON error_messages(conversation_id);
      CREATE INDEX IF NOT EXISTS idx_error_type ON error_messages(error_type);

      -- Code changes tracking
      CREATE TABLE IF NOT EXISTS code_changes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        conversation_id TEXT NOT NULL,
        file_name TEXT,
        operation TEXT CHECK(operation IN ('create', 'edit', 'delete')),
        language TEXT,
        before_snippet TEXT,  -- First 500 chars
        after_snippet TEXT,   -- First 500 chars
        lines_changed INTEGER,
        timestamp TEXT,

        FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_code_conversation ON code_changes(conversation_id);
      CREATE INDEX IF NOT EXISTS idx_code_language ON code_changes(language);

      -- Command executions
      CREATE TABLE IF NOT EXISTS commands (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        conversation_id TEXT NOT NULL,
        command TEXT,
        exit_code INTEGER,
        output_snippet TEXT,  -- First/last 100 lines
        had_error BOOLEAN,
        timestamp TEXT,

        FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_cmd_conversation ON commands(conversation_id);
      CREATE INDEX IF NOT EXISTS idx_cmd_had_error ON commands(had_error);

      -- Tags table for normalization
      CREATE TABLE IF NOT EXISTS tags (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT UNIQUE NOT NULL,
        usage_count INTEGER DEFAULT 1
      );

      CREATE INDEX IF NOT EXISTS idx_tag_name ON tags(name);
      CREATE INDEX IF NOT EXISTS idx_tag_usage ON tags(usage_count DESC);

      -- Conversation-tag relationship
      CREATE TABLE IF NOT EXISTS conversation_tags (
        conversation_id TEXT NOT NULL,
        tag_id INTEGER NOT NULL,

        PRIMARY KEY (conversation_id, tag_id),
        FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE,
        FOREIGN KEY (tag_id) REFERENCES tags(id)
      );

      -- Embeddings for semantic search
      CREATE TABLE IF NOT EXISTS embeddings (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        conversation_id TEXT NOT NULL,
        embedding_type TEXT DEFAULT 'summary',
        vector BLOB,
        model TEXT,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP,

        FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_embedding_conversation_type ON embeddings(conversation_id, embedding_type);

      -- Full-text search on key interactions
      CREATE VIRTUAL TABLE IF NOT EXISTS interactions_fts USING fts5(
        interaction_id,
        user_prompt,
        assistant_response,
        content=key_interactions,
        content_rowid=id
      );

      -- Full-text search on errors
      CREATE VIRTUAL TABLE IF NOT EXISTS errors_fts USING fts5(
        conversation_id,
        error_text,
        content=error_messages,
        content_rowid=id
      );

      -- Trigger to update FTS when key_interactions is modified
      CREATE TRIGGER IF NOT EXISTS interactions_ai
        AFTER INSERT ON key_interactions BEGIN
        INSERT INTO interactions_fts(interaction_id, user_prompt, assistant_response)
        VALUES (new.id, new.user_prompt, new.assistant_response);
      END;

      CREATE TRIGGER IF NOT EXISTS errors_ai
        AFTER INSERT ON error_messages BEGIN
        INSERT INTO errors_fts(conversation_id, error_text)
        VALUES (new.conversation_id, new.error_text);
      END;

      -- Layer 3: Full raw content (stored separately)
      CREATE TABLE IF NOT EXISTS raw_messages (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        conversation_id TEXT NOT NULL,
        sequence_number INTEGER NOT NULL,
        role TEXT,
        content TEXT,  -- Full JSON content
        timestamp TEXT,

        FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_raw_conversation_seq ON raw_messages(conversation_id, sequence_number);
    `);
  }

  // Run migrations for sync support
  private runMigrations() {
    // Check if sync columns already exist
    const tableInfo = this.db.pragma('table_info(conversations)') as any[];
    const hasGitRemote = tableInfo.some((col: any) => col.name === 'git_remote');

    if (!hasGitRemote) {
      console.error('Running migration: Adding sync metadata columns...');

      const migrations = [
        // Git context
        'ALTER TABLE conversations ADD COLUMN git_remote TEXT',
        'ALTER TABLE conversations ADD COLUMN git_branch TEXT',
        'ALTER TABLE conversations ADD COLUMN git_commit TEXT',
        'ALTER TABLE conversations ADD COLUMN git_dirty BOOLEAN',
        // Machine context
        'ALTER TABLE conversations ADD COLUMN machine_id TEXT',
        'ALTER TABLE conversations ADD COLUMN hostname TEXT',
        'ALTER TABLE conversations ADD COLUMN platform TEXT',
        'ALTER TABLE conversations ADD COLUMN platform_version TEXT',
        'ALTER TABLE conversations ADD COLUMN username TEXT',
        'ALTER TABLE conversations ADD COLUMN timezone TEXT',
        // Path info
        'ALTER TABLE conversations ADD COLUMN original_path TEXT',
        'ALTER TABLE conversations ADD COLUMN cwd TEXT',
        // Token tracking
        'ALTER TABLE conversations ADD COLUMN input_tokens INTEGER DEFAULT 0',
        'ALTER TABLE conversations ADD COLUMN output_tokens INTEGER DEFAULT 0',
        'ALTER TABLE conversations ADD COLUMN cache_read_tokens INTEGER DEFAULT 0',
        'ALTER TABLE conversations ADD COLUMN cache_creation_tokens INTEGER DEFAULT 0',
        // Tool stats
        'ALTER TABLE conversations ADD COLUMN tool_calls_count INTEGER DEFAULT 0',
        'ALTER TABLE conversations ADD COLUMN files_modified TEXT',
        // Additional metadata
        'ALTER TABLE conversations ADD COLUMN claude_version TEXT',
        'ALTER TABLE conversations ADD COLUMN duration_seconds INTEGER',
        'ALTER TABLE conversations ADD COLUMN synced_at TEXT',
        'ALTER TABLE conversations ADD COLUMN sync_source TEXT',
        'ALTER TABLE conversations ADD COLUMN user_message_count INTEGER DEFAULT 0',
        'ALTER TABLE conversations ADD COLUMN assistant_message_count INTEGER DEFAULT 0',
      ];

      for (const sql of migrations) {
        try {
          this.db.exec(sql);
        } catch (e: any) {
          // Column may already exist, ignore
          if (!e.message.includes('duplicate column')) {
            console.error(`Migration warning: ${e.message}`);
          }
        }
      }

      // Create indexes for sync fields
      this.db.exec(`
        CREATE INDEX IF NOT EXISTS idx_git_remote ON conversations(git_remote);
        CREATE INDEX IF NOT EXISTS idx_git_branch ON conversations(git_branch);
        CREATE INDEX IF NOT EXISTS idx_machine_id ON conversations(machine_id);
        CREATE INDEX IF NOT EXISTS idx_platform ON conversations(platform);
        CREATE INDEX IF NOT EXISTS idx_sync_source ON conversations(sync_source);
        CREATE INDEX IF NOT EXISTS idx_synced_at ON conversations(synced_at);
      `);

      console.error('Migration complete: Sync metadata columns added.');
    }
  }

  // Enhanced search with multiple criteria
  searchConversations(options: any): any[] {
    let query = `
      SELECT DISTINCT c.*
      FROM conversations c
      WHERE 1=1
    `;
    const params: any = {};

    if (options.query) {
      query += ` AND c.id IN (
        SELECT DISTINCT conversation_id
        FROM key_interactions ki
        WHERE ki.id IN (
          SELECT rowid
          FROM interactions_fts
          WHERE interactions_fts MATCH $query
        )
        UNION
        SELECT DISTINCT conversation_id
        FROM errors_fts
        WHERE errors_fts MATCH $query
      )`;
      params.query = options.query;
    }

    if (options.tags && options.tags.length > 0) {
      query += ` AND c.id IN (
        SELECT conversation_id
        FROM conversation_tags ct
        JOIN tags t ON ct.tag_id = t.id
        WHERE t.name IN (${options.tags.map(() => '?').join(',')})
      )`;
      options.tags.forEach((tag: string, i: number) => {
        params[`tag${i}`] = tag;
      });
    }

    if (options.hasErrors !== undefined) {
      query += ` AND c.error_count ${options.hasErrors ? '>' : '='} 0`;
    }

    if (options.wasResolved !== undefined) {
      query += ` AND c.success_indicator = $resolved`;
      params.resolved = options.wasResolved ? 1 : 0;
    }

    if (options.dateFrom) {
      query += ` AND c.started_at >= $dateFrom`;
      params.dateFrom = options.dateFrom;
    }

    if (options.dateTo) {
      query += ` AND c.started_at <= $dateTo`;
      params.dateTo = options.dateTo;
    }

    query += ` ORDER BY c.started_at DESC`;

    if (options.limit) {
      query += ` LIMIT $limit`;
      params.limit = options.limit;
    }

    if (options.offset) {
      query += ` OFFSET $offset`;
      params.offset = options.offset;
    }

    const stmt = this.db.prepare(query);
    return stmt.all(params);
  }

  // Get conversation with pagination
  getConversationPage(conversationId: string, pageNumber: number = 1, pageSize: number = 10): any {
    const offset = (pageNumber - 1) * pageSize;

    // Get total count
    const countStmt = this.db.prepare(`
      SELECT COUNT(*) as total
      FROM key_interactions
      WHERE conversation_id = ?
    `);
    const { total } = countStmt.get(conversationId) as any;

    // Get page of interactions
    const stmt = this.db.prepare(`
      SELECT * FROM key_interactions
      WHERE conversation_id = ?
      ORDER BY sequence_number
      LIMIT ? OFFSET ?
    `);

    const interactions = stmt.all(conversationId, pageSize, offset);

    return {
      conversationId,
      pageNumber,
      totalPages: Math.ceil(total / pageSize),
      interactions,
      hasNext: offset + pageSize < total,
      hasPrevious: pageNumber > 1
    };
  }

  // Save enhanced conversation data
  saveEnhancedConversation(data: any) {
    const transaction = this.db.transaction(() => {
      // Save main conversation
      const convStmt = this.db.prepare(`
        INSERT OR REPLACE INTO conversations (
          id, file_path, project_name, started_at, ended_at,
          message_count, token_count, summary, tags, languages,
          tools, error_count, success_indicator, ai_model
        ) VALUES (
          $id, $filePath, $projectName, $startedAt, $endedAt,
          $messageCount, $tokenCount, $summary, $tags, $languages,
          $tools, $errorCount, $successIndicator, $aiModel
        )
      `);

      convStmt.run({
        id: data.id,
        filePath: data.filePath,
        projectName: data.projectName,
        startedAt: data.startedAt,
        endedAt: data.endedAt,
        messageCount: data.messageCount,
        tokenCount: data.tokenCount,
        summary: data.summary,
        tags: JSON.stringify(data.tags || []),
        languages: JSON.stringify(data.languages || []),
        tools: JSON.stringify(data.tools || []),
        errorCount: data.errorCount || 0,
        successIndicator: data.successIndicator ? 1 : 0,
        aiModel: data.aiModel
      });

      // Save tags
      if (data.tags && data.tags.length > 0) {
        const tagStmt = this.db.prepare(`
          INSERT OR IGNORE INTO tags (name) VALUES (?)
        `);
        const tagIdStmt = this.db.prepare(`
          SELECT id FROM tags WHERE name = ?
        `);
        const convTagStmt = this.db.prepare(`
          INSERT OR REPLACE INTO conversation_tags (conversation_id, tag_id)
          VALUES (?, ?)
        `);

        for (const tag of data.tags) {
          tagStmt.run(tag);
          const { id: tagId } = tagIdStmt.get(tag) as any;
          convTagStmt.run(data.id, tagId);
        }
      }

      // Save key interactions
      if (data.keyInteractions && data.keyInteractions.length > 0) {
        const interactionStmt = this.db.prepare(`
          INSERT OR REPLACE INTO key_interactions (
            id, conversation_id, sequence_number, type,
            user_prompt, assistant_response, timestamp, relevance_score
          ) VALUES ($id, $conversationId, $seq, $type, $prompt, $response, $timestamp, $score)
        `);

        for (const interaction of data.keyInteractions) {
          interactionStmt.run({
            id: interaction.id,
            conversationId: data.id,
            seq: interaction.sequenceNumber,
            type: interaction.type,
            prompt: interaction.userPrompt,
            response: interaction.assistantResponse,
            timestamp: interaction.timestamp,
            score: interaction.relevanceScore
          });
        }
      }

      // Save errors
      if (data.errorMessages && data.errorMessages.length > 0) {
        const errorStmt = this.db.prepare(`
          INSERT INTO error_messages (
            conversation_id, error_text, error_type, timestamp
          ) VALUES (?, ?, ?, ?)
        `);

        for (const error of data.errorMessages) {
          errorStmt.run(data.id, error.text, error.type, error.timestamp);
        }
      }

      // Save code changes
      if (data.codeChanges && data.codeChanges.length > 0) {
        const codeStmt = this.db.prepare(`
          INSERT INTO code_changes (
            conversation_id, file_name, operation, language,
            before_snippet, after_snippet, lines_changed, timestamp
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `);

        for (const change of data.codeChanges) {
          codeStmt.run(
            data.id,
            change.file,
            change.operation,
            change.language,
            change.before?.substring(0, 500),
            change.after?.substring(0, 500),
            change.linesChanged,
            change.timestamp
          );
        }
      }
    });

    transaction();
  }

  // Save sync conversation with extended metadata
  saveSyncConversation(data: any) {
    const stmt = this.db.prepare(`
      INSERT OR REPLACE INTO conversations (
        id, file_path, project_name, started_at, ended_at,
        message_count, token_count, summary, tags, languages,
        tools, error_count, success_indicator, ai_model,
        git_remote, git_branch, git_commit, git_dirty,
        machine_id, hostname, platform, platform_version,
        username, timezone, original_path, cwd,
        input_tokens, output_tokens, cache_read_tokens, cache_creation_tokens,
        tool_calls_count, files_modified, claude_version,
        duration_seconds, synced_at, sync_source,
        user_message_count, assistant_message_count
      ) VALUES (
        $id, $filePath, $projectName, $startedAt, $endedAt,
        $messageCount, $tokenCount, $summary, $tags, $languages,
        $tools, $errorCount, $successIndicator, $aiModel,
        $gitRemote, $gitBranch, $gitCommit, $gitDirty,
        $machineId, $hostname, $platform, $platformVersion,
        $username, $timezone, $originalPath, $cwd,
        $inputTokens, $outputTokens, $cacheReadTokens, $cacheCreationTokens,
        $toolCallsCount, $filesModified, $claudeVersion,
        $durationSeconds, $syncedAt, $syncSource,
        $userMessageCount, $assistantMessageCount
      )
    `);

    stmt.run({
      id: data.id,
      filePath: data.filePath,
      projectName: data.projectName,
      startedAt: data.startedAt,
      endedAt: data.endedAt,
      messageCount: data.messageCount,
      tokenCount: data.tokenCount,
      summary: data.summary,
      tags: JSON.stringify(data.tags || []),
      languages: JSON.stringify(data.languages || []),
      tools: JSON.stringify(data.tools || []),
      errorCount: data.errorCount || 0,
      successIndicator: data.successIndicator ? 1 : 0,
      aiModel: data.aiModel,
      gitRemote: data.gitRemote,
      gitBranch: data.gitBranch,
      gitCommit: data.gitCommit,
      gitDirty: data.gitDirty != null ? (data.gitDirty ? 1 : 0) : null,
      machineId: data.machineId,
      hostname: data.hostname,
      platform: data.platform,
      platformVersion: data.platformVersion,
      username: data.username,
      timezone: data.timezone,
      originalPath: data.originalPath,
      cwd: data.cwd,
      inputTokens: data.inputTokens || 0,
      outputTokens: data.outputTokens || 0,
      cacheReadTokens: data.cacheReadTokens || 0,
      cacheCreationTokens: data.cacheCreationTokens || 0,
      toolCallsCount: data.toolCallsCount || 0,
      filesModified: data.filesModified,
      claudeVersion: data.claudeVersion,
      durationSeconds: data.durationSeconds,
      syncedAt: data.syncedAt,
      syncSource: data.syncSource || 'sync',
      userMessageCount: data.userMessageCount || 0,
      assistantMessageCount: data.assistantMessageCount || 0,
    });
  }

  // Get popular tags
  getPopularTags(limit: number = 20): any[] {
    const stmt = this.db.prepare(`
      SELECT name, usage_count
      FROM tags
      ORDER BY usage_count DESC
      LIMIT ?
    `);
    return stmt.all(limit);
  }

  close() {
    this.db.close();
  }
}