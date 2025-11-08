#!/usr/bin/env node
import { EnhancedDatabaseManager } from './dist/core/enhanced-database.js';
import { EnhancedIndexer } from './dist/services/enhanced-indexer.js';
import path from 'path';
import os from 'os';
import dotenv from 'dotenv';

// Load environment variables
dotenv.config();

async function testIndexer() {
  console.log('🚀 Testing Enhanced Indexer with AI features');

  // Initialize database (delete existing for clean test)
  const dbPath = path.join(os.homedir(), '.claude', 'claude-history-enhanced.db');

  // Delete existing database for clean test
  const fs = await import('fs/promises');
  try {
    await fs.unlink(dbPath);
    console.log('🗑️  Deleted existing database for clean test');
  } catch (e) {
    // Database doesn't exist, that's fine
  }

  const db = new EnhancedDatabaseManager(dbPath);

  // Get API key from environment
  const apiKey = process.env.OPENAI_API_KEY;
  console.log(`🔑 API Key configured: ${apiKey ? 'Yes' : 'No'}`);

  // Initialize indexer
  const indexer = new EnhancedIndexer(db, apiKey);

  // Index conversations
  const projectPath = path.join(os.homedir(), '.claude', 'projects');
  console.log(`📂 Indexing path: ${projectPath}`);

  const conversations = await indexer.indexProject(projectPath, {
    batchSize: 3  // Small batch size for testing with AI
  });

  console.log(`\n✅ Indexed ${conversations.length} conversations`);

  // Show some stats
  const projects = db.getPopularTags(10);
  console.log(`\n📊 Projects found: ${projects.length}`);
  projects.forEach(p => {
    console.log(`  - ${p.tag} (${p.count} conversations)`);
  });

  process.exit(0);
}

testIndexer().catch(error => {
  console.error('❌ Error:', error);
  process.exit(1);
});