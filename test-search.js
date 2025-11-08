#!/usr/bin/env node
import { EnhancedDatabaseManager } from './dist/core/enhanced-database.js';
import path from 'path';
import os from 'os';

async function testSearch() {
  console.log('🔍 Testing search on indexed database');

  // Use the actual database where data was indexed
  const dbPath = path.join(os.homedir(), '.claude-code-mcp', 'history-v2.db');
  const db = new EnhancedDatabaseManager(dbPath);

  console.log('\n📊 Database Statistics:');

  // Get total count
  const countStmt = db.db.prepare('SELECT COUNT(*) as count FROM conversations');
  const { count } = countStmt.get();
  console.log(`  Total conversations: ${count}`);

  // Get popular tags
  console.log('\n🏷️  Top 10 Tags:');
  const tags = db.getPopularTags(10);
  if (tags.length > 0) {
    tags.forEach(t => {
      console.log(`  • ${t.name}: ${t.usage_count} uses`);
    });
  } else {
    console.log('  No tags found');
  }

  // Test various searches
  console.log('\n🔍 Search Tests:');

  // 1. Search for docker
  console.log('\n1. Searching for "docker":');
  try {
    const dockerResults = db.searchConversations({ query: 'docker', limit: 3 });
    console.log(`  Found ${dockerResults.length} results`);
    dockerResults.forEach(r => {
      console.log(`  - ${r.project_name}: ${r.summary?.substring(0, 60)}...`);
    });
  } catch (error) {
    console.error(`  ❌ Error: ${error.message}`);
  }

  // 2. Search for error
  console.log('\n2. Searching for "error":');
  try {
    const errorResults = db.searchConversations({ query: 'error', limit: 3 });
    console.log(`  Found ${errorResults.length} results`);
    errorResults.forEach(r => {
      console.log(`  - ${r.project_name}: ${r.summary?.substring(0, 60)}...`);
    });
  } catch (error) {
    console.error(`  ❌ Error: ${error.message}`);
  }

  // 3. Get all (no filter)
  console.log('\n3. Getting recent conversations (no filter):');
  try {
    const allResults = db.searchConversations({ limit: 3 });
    console.log(`  Found ${allResults.length} results`);
    allResults.forEach(r => {
      console.log(`  - ${r.project_name}`);
      console.log(`    Summary: ${r.summary?.substring(0, 80)}...`);
      const tags = JSON.parse(r.tags || '[]');
      if (tags.length > 0) {
        console.log(`    Tags: ${tags.join(', ')}`);
      }
    });
  } catch (error) {
    console.error(`  ❌ Error: ${error.message}`);
  }

  // 4. Filter by errors
  console.log('\n4. Finding conversations with errors:');
  try {
    const errorConvs = db.searchConversations({ hasErrors: true, limit: 3 });
    console.log(`  Found ${errorConvs.length} results`);
    errorConvs.forEach(r => {
      console.log(`  - ${r.project_name}: ${r.error_count} errors`);
    });
  } catch (error) {
    console.error(`  ❌ Error: ${error.message}`);
  }

  db.close();
  console.log('\n✅ Test complete!');
}

testSearch().catch(error => {
  console.error('❌ Fatal error:', error);
  process.exit(1);
});