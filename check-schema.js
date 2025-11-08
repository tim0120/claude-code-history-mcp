#!/usr/bin/env node
import Database from 'better-sqlite3';
import path from 'path';
import os from 'os';

const dbPath = path.join(os.homedir(), '.claude-code-mcp', 'history-v2.db');
const db = new Database(dbPath);

console.log('🔍 Checking FTS triggers and tables\n');

// Get all triggers
const triggers = db.prepare("SELECT name, sql FROM sqlite_master WHERE type='trigger' AND (name LIKE '%fts%' OR sql LIKE '%fts%')").all();
console.log('📋 Triggers:');
triggers.forEach(t => {
  console.log(`\n${t.name}:`);
  console.log(t.sql);
});

// Check FTS shadow tables
console.log('\n📊 FTS Shadow Tables:');
const shadowTables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name LIKE '%fts_%'").all();
shadowTables.forEach(t => {
  console.log(`  • ${t.name}`);
});

db.close();