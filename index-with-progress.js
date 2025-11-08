#!/usr/bin/env node
import { EnhancedDatabaseManager } from './dist/core/enhanced-database.js';
import { EnhancedIndexer } from './dist/services/enhanced-indexer.js';
import path from 'path';
import os from 'os';
import fs from 'fs/promises';
import dotenv from 'dotenv';

// Load environment variables
dotenv.config();

async function indexWithProgress() {
  console.log('🚀 Starting enhanced indexing with AI features');
  console.log(`⏰ Started at: ${new Date().toISOString()}`);

  // Initialize database
  const dbPath = path.join(os.homedir(), '.claude', 'claude-history-enhanced.db');

  // Clean start
  try {
    await fs.unlink(dbPath);
    console.log('🗑️  Deleted existing database for clean start');
  } catch (e) {
    console.log('📂 Using new database');
  }

  const db = new EnhancedDatabaseManager(dbPath);

  // Get API key from environment
  const apiKey = process.env.OPENAI_API_KEY;
  console.log(`🔑 API Key: ${apiKey ? '✅ Configured (AI summaries enabled)' : '❌ Not found (basic extraction only)'}`);

  // Initialize indexer
  const indexer = new EnhancedIndexer(db, apiKey);

  // Index conversations
  const projectPath = path.join(os.homedir(), '.claude', 'projects');
  console.log(`📂 Indexing path: ${projectPath}`);
  console.log('⚠️  This may take a while with AI summarization...');
  console.log('💡 Progress will be shown every 10 conversations');
  console.log('═'.repeat(60));

  const startTime = Date.now();

  try {
    const conversations = await indexer.indexProject(projectPath, {
      batchSize: 10  // Process 10 at a time
    });

    const endTime = Date.now();
    const duration = ((endTime - startTime) / 1000).toFixed(1);

    console.log('═'.repeat(60));
    console.log(`✅ Indexing complete!`);
    console.log(`⏱️  Total time: ${duration} seconds`);
    console.log(`📊 Indexed ${conversations.length} conversations`);

    // Get some statistics
    const projects = db.getPopularTags(10);
    const totalErrors = conversations.reduce((sum, c) => sum + c.errorCount, 0);
    const resolvedCount = conversations.filter(c => c.successIndicator).length;
    const avgMessages = Math.round(conversations.reduce((sum, c) => sum + c.messageCount, 0) / conversations.length);

    console.log(`\n📈 Statistics:`);
    console.log(`  • Projects: ${projects.length}`);
    console.log(`  • Total errors found: ${totalErrors}`);
    console.log(`  • Resolved issues: ${resolvedCount}`);
    console.log(`  • Average messages per conversation: ${avgMessages}`);

    if (projects.length > 0) {
      console.log(`\n🏷️  Top tags:`);
      projects.slice(0, 5).forEach(p => {
        console.log(`  • ${p.name}: ${p.usage_count} conversations`);
      });
    }

    // Show sample search
    console.log(`\n🔍 Sample search for "docker":`);
    const dockerResults = db.searchConversations({ query: 'docker', limit: 3 });
    if (dockerResults.length > 0) {
      dockerResults.forEach((r, i) => {
        console.log(`  ${i + 1}. ${r.project_name} - ${r.summary.substring(0, 80)}...`);
      });
    } else {
      console.log(`  No Docker-related conversations found`);
    }

    console.log(`\n✅ Database ready at: ${dbPath}`);
    console.log(`📝 You can now search your conversation history!`);

  } catch (error) {
    console.error(`\n❌ Indexing failed:`, error);
    console.error(`Please check the error and try again`);
    process.exit(1);
  }
}

indexWithProgress().catch(error => {
  console.error('❌ Fatal error:', error);
  process.exit(1);
});