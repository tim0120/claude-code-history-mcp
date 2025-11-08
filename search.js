#!/usr/bin/env node
import { EnhancedDatabaseManager } from './dist/core/enhanced-database.js';

// Get search query from command line
const args = process.argv.slice(2);
const query = args.join(' ');

if (!query && args[0] !== '--all') {
  console.log(`
🔍 Claude Code History Search

Usage:
  ./search.js <query>           Search for conversations
  ./search.js docker gpu        Search for multiple terms
  ./search.js --all             Show recent conversations
  ./search.js --errors          Show conversations with errors
  ./search.js --resolved        Show resolved issues

Examples:
  ./search.js docker
  ./search.js "authentication error"
  ./search.js GPU nvidia
  `);
  process.exit(0);
}

const db = new EnhancedDatabaseManager();

const options = { limit: 10 };

if (args[0] === '--all') {
  // Just get recent
} else if (args[0] === '--errors') {
  options.hasErrors = true;
} else if (args[0] === '--resolved') {
  options.wasResolved = true;
} else {
  options.query = query;
}

console.log(`\n🔍 Searching for: ${query || 'recent conversations'}...\n`);

try {
  const results = db.searchConversations(options);

  if (results.length === 0) {
    console.log('No results found.');
  } else {
    console.log(`Found ${results.length} result${results.length > 1 ? 's' : ''}:\n`);

    results.forEach((r, i) => {
      const tags = JSON.parse(r.tags || '[]');
      const tagStr = tags.length > 0 ? ` [${tags.join(', ')}]` : '';

      console.log(`${i + 1}. ${r.project_name}${tagStr}`);
      console.log(`   📝 ${r.summary?.substring(0, 100)}...`);

      if (r.error_count > 0) {
        console.log(`   ⚠️  ${r.error_count} errors${r.success_indicator ? ' (resolved ✓)' : ''}`);
      }

      console.log(`   📅 ${new Date(r.started_at).toLocaleDateString()}`);
      console.log('');
    });
  }
} catch (error) {
  console.error('Search failed:', error.message);
}

db.close();