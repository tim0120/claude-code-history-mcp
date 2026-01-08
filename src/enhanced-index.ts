#!/usr/bin/env node

import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  TextContent
} from '@modelcontextprotocol/sdk/types.js';
import { EnhancedDatabaseManager } from './core/enhanced-database.js';
import { EnhancedIndexer } from './services/enhanced-indexer.js';
// import { ConfigManager } from './core/config.js';
import path from 'path';
import os from 'os';
import dotenv from 'dotenv';

// Load environment variables
dotenv.config();

// Initialize enhanced database
let db: EnhancedDatabaseManager;
try {
  db = new EnhancedDatabaseManager();
} catch (error) {
  console.error('Failed to initialize database:', error);
  process.exit(1);
}

// Get API key from environment
const apiKey = process.env.OPENAI_API_KEY || '';
if (!apiKey) {
  console.error('⚠️  No OPENAI_API_KEY found. AI summarization will be disabled.');
}

// Create MCP server
const server = new Server(
  {
    name: 'claude-code-history-enhanced',
    version: '0.2.0',
  },
  {
    capabilities: {
      tools: {},
    },
  }
);

// Enhanced tool definitions
const TOOLS: Record<string, any> = {
  search_history: {
    name: 'search_history',
    description: 'Advanced search with tags, languages, tools, date filters, and semantic search',
    inputSchema: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'Search query (keywords or natural language)',
        },
        tags: {
          type: 'array',
          items: { type: 'string' },
          description: 'Filter by tags (e.g., ["docker", "debugging"])',
        },
        languages: {
          type: 'array',
          items: { type: 'string' },
          description: 'Filter by programming languages',
        },
        tools: {
          type: 'array',
          items: { type: 'string' },
          description: 'Filter by tools used (git, docker, npm, etc.)',
        },
        hasErrors: {
          type: 'boolean',
          description: 'Filter conversations with errors',
        },
        wasResolved: {
          type: 'boolean',
          description: 'Filter by resolution status',
        },
        dateFrom: {
          type: 'string',
          description: 'Start date (ISO format)',
        },
        dateTo: {
          type: 'string',
          description: 'End date (ISO format)',
        },
        limit: {
          type: 'number',
          description: 'Maximum results (default: 10)',
        },
        offset: {
          type: 'number',
          description: 'Pagination offset',
        },
      },
    },
  },
  get_conversation_page: {
    name: 'get_conversation_page',
    description: 'Get a page of conversation interactions (prevents token overflow)',
    inputSchema: {
      type: 'object',
      properties: {
        conversationId: {
          type: 'string',
          description: 'Conversation ID from search results',
        },
        pageNumber: {
          type: 'number',
          description: 'Page number (default: 1)',
        },
        pageSize: {
          type: 'number',
          description: 'Interactions per page (default: 10)',
        },
      },
      required: ['conversationId'],
    },
  },
  get_conversation_summary: {
    name: 'get_conversation_summary',
    description: 'Get just the summary and metadata of a conversation',
    inputSchema: {
      type: 'object',
      properties: {
        conversationId: {
          type: 'string',
          description: 'Conversation ID from search results',
        },
      },
      required: ['conversationId'],
    },
  },
  list_tags: {
    name: 'list_tags',
    description: 'Get popular tags from indexed conversations',
    inputSchema: {
      type: 'object',
      properties: {
        limit: {
          type: 'number',
          description: 'Maximum tags to return (default: 20)',
        },
      },
    },
  },
  list_projects: {
    name: 'list_projects',
    description: 'List all indexed Claude Code projects with metadata',
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },
  index_conversations: {
    name: 'index_conversations',
    description: 'Index conversations with AI summarization (if API key is set)',
    inputSchema: {
      type: 'object',
      properties: {
        path: {
          type: 'string',
          description: 'Path to index (defaults to ~/.claude/projects)',
        },
        useAI: {
          type: 'boolean',
          description: 'Use AI for summarization (requires OPENAI_API_KEY)',
        },
        batchSize: {
          type: 'number',
          description: 'Number of conversations to process at once (default: 10)',
        },
      },
    },
  },

  // ============ SYNC TOOLS ============

  index_sync: {
    name: 'index_sync',
    description: 'Index conversations from claude-sync repository with rich metadata (git, machine, tokens)',
    inputSchema: {
      type: 'object',
      properties: {
        path: {
          type: 'string',
          description: 'Path to claude-sync repo (defaults to ~/.claude-sync/repo)',
        },
        batchSize: {
          type: 'number',
          description: 'Number of sessions to process at once (default: 50)',
        },
        since: {
          type: 'string',
          description: 'Only index sessions synced after this date (ISO format)',
        },
      },
    },
  },

  search_by_git: {
    name: 'search_by_git',
    description: 'Search conversations by git repository, branch, or commit',
    inputSchema: {
      type: 'object',
      properties: {
        remote: {
          type: 'string',
          description: 'Git remote URL (partial match supported)',
        },
        branch: {
          type: 'string',
          description: 'Git branch name (partial match supported)',
        },
        commit: {
          type: 'string',
          description: 'Git commit hash (prefix match)',
        },
        dirty: {
          type: 'boolean',
          description: 'Filter by dirty/clean working directory',
        },
        limit: {
          type: 'number',
          description: 'Maximum results (default: 10)',
        },
        offset: {
          type: 'number',
          description: 'Pagination offset',
        },
      },
    },
  },

  search_by_machine: {
    name: 'search_by_machine',
    description: 'Search conversations by machine, hostname, or platform',
    inputSchema: {
      type: 'object',
      properties: {
        machineId: {
          type: 'string',
          description: 'Machine ID (partial match supported)',
        },
        hostname: {
          type: 'string',
          description: 'Hostname (partial match supported)',
        },
        platform: {
          type: 'string',
          description: 'Platform (darwin, linux, win32)',
        },
        username: {
          type: 'string',
          description: 'Username filter',
        },
        limit: {
          type: 'number',
          description: 'Maximum results (default: 10)',
        },
        offset: {
          type: 'number',
          description: 'Pagination offset',
        },
      },
    },
  },

  list_machines: {
    name: 'list_machines',
    description: 'List all machines with synced conversations and statistics',
    inputSchema: {
      type: 'object',
      properties: {
        sortBy: {
          type: 'string',
          enum: ['conversation_count', 'last_activity', 'total_tokens'],
          description: 'Sort by field (default: last_activity)',
        },
      },
    },
  },

  list_repos: {
    name: 'list_repos',
    description: 'List all git repositories with conversation history',
    inputSchema: {
      type: 'object',
      properties: {
        sortBy: {
          type: 'string',
          enum: ['conversation_count', 'last_activity', 'branch_count'],
          description: 'Sort by field (default: conversation_count)',
        },
        includeBranches: {
          type: 'boolean',
          description: 'Include branch breakdown (default: false)',
        },
      },
    },
  },

  get_token_stats: {
    name: 'get_token_stats',
    description: 'Get token usage statistics grouped by various dimensions',
    inputSchema: {
      type: 'object',
      properties: {
        groupBy: {
          type: 'string',
          enum: ['project', 'machine', 'date', 'month', 'git_remote', 'model'],
          description: 'Group statistics by this dimension (default: project)',
        },
        dateFrom: {
          type: 'string',
          description: 'Start date filter (ISO format)',
        },
        dateTo: {
          type: 'string',
          description: 'End date filter (ISO format)',
        },
        project: {
          type: 'string',
          description: 'Filter by project name',
        },
        machineId: {
          type: 'string',
          description: 'Filter by machine',
        },
        limit: {
          type: 'number',
          description: 'Maximum groups to return (default: 20)',
        },
      },
    },
  },
};

// Handle tool listing
server.setRequestHandler(ListToolsRequestSchema, async () => {
  return {
    tools: Object.values(TOOLS),
  };
});

// Handle tool execution
server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;

  try {
    switch (name) {
      case 'search_history': {
        const options = {
          query: args?.query as string,
          tags: args?.tags as string[],
          languages: args?.languages as string[],
          tools: args?.tools as string[],
          hasErrors: args?.hasErrors as boolean,
          wasResolved: args?.wasResolved as boolean,
          dateFrom: args?.dateFrom as string,
          dateTo: args?.dateTo as string,
          limit: (args?.limit as number) || 10,
          offset: args?.offset as number,
        };

        const results = db.searchConversations(options);

        if (results.length === 0) {
          return {
            content: [
              {
                type: 'text',
                text: `No results found. Try different search criteria or run 'index_conversations' first.`,
              } as TextContent,
            ],
          };
        }

        const formattedResults = results.map((r: any, i: number) => {
          const tags = JSON.parse(r.tags || '[]').join(', ') || 'No tags';
          const languages = JSON.parse(r.languages || '[]').join(', ') || 'No languages';

          return `${i + 1}. **${r.project_name}** (${r.started_at})
   ID: ${r.id}
   Summary: ${r.summary}
   Tags: ${tags}
   Languages: ${languages}
   Errors: ${r.error_count} | Resolved: ${r.success_indicator ? 'Yes' : 'No'}
   Rating: ${r.user_rating ? '⭐'.repeat(r.user_rating) : 'Not rated'}`;
        }).join('\n\n');

        return {
          content: [
            {
              type: 'text',
              text: `Found ${results.length} results:\n\n${formattedResults}`,
            } as TextContent,
          ],
        };
      }

      case 'get_conversation_page': {
        const conversationId = args?.conversationId as string;
        const pageNumber = (args?.pageNumber as number) || 1;
        const pageSize = (args?.pageSize as number) || 10;

        if (!conversationId) {
          throw new Error('Conversation ID is required');
        }

        const page = db.getConversationPage(conversationId, pageNumber, pageSize);

        if (!page.interactions || page.interactions.length === 0) {
          return {
            content: [
              {
                type: 'text',
                text: `No interactions found for conversation ${conversationId}`,
              } as TextContent,
            ],
          };
        }

        const formattedInteractions = page.interactions.map((i: any) =>
          `**${i.type}** (Relevance: ${(i.relevance_score * 100).toFixed(0)}%)
${i.user_prompt ? `User: ${i.user_prompt}` : ''}
${i.assistant_response ? `Assistant: ${i.assistant_response}` : ''}`
        ).join('\n\n---\n\n');

        return {
          content: [
            {
              type: 'text',
              text: `# Conversation Page ${page.pageNumber}/${page.totalPages}

${formattedInteractions}

---
${page.hasNext ? `Use pageNumber: ${page.pageNumber + 1} for next page` : ''}
${page.hasPrevious ? `Use pageNumber: ${page.pageNumber - 1} for previous page` : ''}`,
            } as TextContent,
          ],
        };
      }

      case 'get_conversation_summary': {
        const conversationId = args?.conversationId as string;

        if (!conversationId) {
          throw new Error('Conversation ID is required');
        }

        const stmt = db['db'].prepare(`
          SELECT * FROM conversations WHERE id = ?
        `);
        const conversation = stmt.get(conversationId) as any;

        if (!conversation) {
          return {
            content: [
              {
                type: 'text',
                text: `Conversation not found: ${conversationId}`,
              } as TextContent,
            ],
          };
        }

        const tags = JSON.parse(conversation.tags || '[]');
        const languages = JSON.parse(conversation.languages || '[]');
        const tools = JSON.parse(conversation.tools || '[]');

        return {
          content: [
            {
              type: 'text',
              text: `# Conversation Summary

**Project:** ${conversation.project_name}
**Date:** ${conversation.started_at} to ${conversation.ended_at || 'ongoing'}
**Messages:** ${conversation.message_count} | **Tokens:** ${conversation.token_count}

## Summary
${conversation.summary}

## Metadata
- **Tags:** ${tags.join(', ') || 'None'}
- **Languages:** ${languages.join(', ') || 'None'}
- **Tools:** ${tools.join(', ') || 'None'}
- **Errors:** ${conversation.error_count}
- **Resolved:** ${conversation.success_indicator ? 'Yes' : 'No'}
- **AI Model:** ${conversation.ai_model || 'None used'}

## File Location
${conversation.file_path}

Use \`get_conversation_page\` to see the actual interactions.`,
            } as TextContent,
          ],
        };
      }

      case 'list_tags': {
        const limit = (args?.limit as number) || 20;
        const tags = db.getPopularTags(limit);

        if (tags.length === 0) {
          return {
            content: [
              {
                type: 'text',
                text: 'No tags found. Index conversations first.',
              } as TextContent,
            ],
          };
        }

        const formattedTags = tags.map((t: any) =>
          `- **${t.name}** (${t.usage_count} conversations)`
        ).join('\n');

        return {
          content: [
            {
              type: 'text',
              text: `# Popular Tags\n\n${formattedTags}`,
            } as TextContent,
          ],
        };
      }

      case 'list_projects': {
        const stmt = db['db'].prepare(`
          SELECT
            project_name,
            COUNT(*) as conversation_count,
            SUM(error_count) as total_errors,
            SUM(CASE WHEN success_indicator = 1 THEN 1 ELSE 0 END) as resolved_count,
            MAX(started_at) as last_activity
          FROM conversations
          GROUP BY project_name
          ORDER BY last_activity DESC
        `);
        const projects = stmt.all();

        if (projects.length === 0) {
          return {
            content: [
              {
                type: 'text',
                text: 'No projects indexed yet.',
              } as TextContent,
            ],
          };
        }

        const formattedProjects = projects.map((p: any) =>
          `- **${p.project_name}**: ${p.conversation_count} conversations | ${p.total_errors} errors | ${p.resolved_count} resolved (last: ${p.last_activity})`
        ).join('\n');

        return {
          content: [
            {
              type: 'text',
              text: `# Indexed Projects\n\n${formattedProjects}`,
            } as TextContent,
          ],
        };
      }

      case 'index_conversations': {
        const indexPath = (args?.path as string) || path.join(os.homedir(), '.claude', 'projects');
        const useAI = args?.useAI !== false && !!apiKey; // Use AI by default if key exists
        const batchSize = (args?.batchSize as number) || 10;

        const indexer = new EnhancedIndexer(db, useAI ? apiKey : undefined);

        // Check if path exists
        const fs = await import('fs/promises');
        try {
          await fs.access(indexPath);
        } catch {
          return {
            content: [
              {
                type: 'text',
                text: `Path does not exist: ${indexPath}`,
              } as TextContent,
            ],
          };
        }

        // Run indexing
        const conversations = await indexer.indexProject(indexPath, { batchSize });

        const projects = db.getPopularTags(10);
        const totalErrors = conversations.reduce((sum, c) => sum + c.errorCount, 0);
        const resolvedCount = conversations.filter(c => c.successIndicator).length;

        return {
          content: [
            {
              type: 'text',
              text: `✅ Enhanced indexing complete!

**Indexed:** ${conversations.length} conversations
**Projects:** ${new Set(conversations.map(c => c.projectName)).size}
**Total Errors Found:** ${totalErrors}
**Resolved Issues:** ${resolvedCount}
**AI Summarization:** ${useAI ? 'Enabled (GPT-4o-mini)' : 'Disabled (basic extraction)'}

**Top Tags:** ${projects.map(t => t.name).join(', ')}

You can now use advanced search with:
- Tags: search_history tags: ["docker", "debugging"]
- Languages: search_history languages: ["python", "typescript"]
- Error filtering: search_history hasErrors: true
- Resolution status: search_history wasResolved: true`,
            } as TextContent,
          ],
        };
      }

      // ============ SYNC TOOL HANDLERS ============

      case 'index_sync': {
        const syncPath = (args?.path as string) || path.join(os.homedir(), '.claude-sync', 'repo');
        const batchSize = (args?.batchSize as number) || 50;
        const since = args?.since as string;

        const fs = await import('fs/promises');

        // Check if sync repo exists
        try {
          await fs.access(syncPath);
        } catch {
          return {
            content: [{
              type: 'text',
              text: `Sync repo not found: ${syncPath}. Run claude-sync first.`,
            } as TextContent],
          };
        }

        const metadataDir = path.join(syncPath, 'metadata');
        let metadataFiles: string[] = [];

        try {
          const entries = await fs.readdir(metadataDir);
          metadataFiles = entries.filter((f: string) => f.endsWith('.json'));
        } catch {
          return {
            content: [{
              type: 'text',
              text: `No metadata directory found at: ${metadataDir}`,
            } as TextContent],
          };
        }

        let indexed = 0;
        let skipped = 0;
        let errors = 0;
        const projectsSet = new Set<string>();
        const machinesSet = new Set<string>();

        for (let i = 0; i < metadataFiles.length; i += batchSize) {
          const batch = metadataFiles.slice(i, i + batchSize);

          for (const file of batch) {
            try {
              const metaPath = path.join(metadataDir, file);
              const metaContent = await fs.readFile(metaPath, 'utf-8');
              const meta = JSON.parse(metaContent);

              // Skip if before 'since' date
              if (since && meta.synced_at && meta.synced_at < since) {
                skipped++;
                continue;
              }

              // Index the conversation with sync metadata
              const conversationData = {
                id: meta.session_id,
                filePath: meta.source_file || path.join(syncPath, 'sessions', `${meta.session_id}.jsonl`),
                projectName: meta.project_name || 'unknown',
                startedAt: meta.started_at,
                endedAt: meta.ended_at,
                messageCount: meta.message_count || 0,
                tokenCount: (meta.total_input_tokens || 0) + (meta.total_output_tokens || 0),
                summary: `Session in ${meta.project_name || 'unknown'}${meta.git_branch ? ` on ${meta.git_branch}` : ''}`,
                tags: meta.tools_used || [],
                languages: [],
                tools: meta.tools_used || [],
                errorCount: 0,
                successIndicator: true,
                aiModel: meta.model,
                gitRemote: meta.git_remote,
                gitBranch: meta.git_branch,
                gitCommit: meta.git_commit,
                gitDirty: meta.git_dirty,
                machineId: meta.machine_id,
                hostname: meta.hostname,
                platform: meta.platform,
                platformVersion: meta.platform_version,
                username: meta.username,
                timezone: meta.timezone,
                originalPath: meta.original_path,
                cwd: meta.cwd,
                inputTokens: meta.total_input_tokens || 0,
                outputTokens: meta.total_output_tokens || 0,
                cacheReadTokens: meta.total_cache_read_tokens || 0,
                cacheCreationTokens: meta.total_cache_creation_tokens || 0,
                toolCallsCount: meta.tool_calls_count || 0,
                filesModified: JSON.stringify(meta.files_modified || []),
                claudeVersion: meta.claude_version,
                durationSeconds: meta.duration_seconds,
                syncedAt: meta.synced_at,
                syncSource: 'sync',
                userMessageCount: meta.user_message_count || 0,
                assistantMessageCount: meta.assistant_message_count || 0,
              };

              db.saveSyncConversation(conversationData);
              indexed++;
              projectsSet.add(meta.project_name || 'unknown');
              machinesSet.add(meta.machine_id || 'unknown');

            } catch (error: any) {
              errors++;
              console.error(`Failed to index ${file}:`, error.message);
            }
          }
        }

        return {
          content: [{
            type: 'text',
            text: `✅ Sync indexing complete!

**Indexed:** ${indexed} sessions
**Skipped:** ${skipped} (before 'since' date)
**Errors:** ${errors}
**Projects:** ${projectsSet.size}
**Machines:** ${machinesSet.size}

You can now search with:
- \`search_by_git\` - find by repository/branch
- \`search_by_machine\` - find by machine/platform
- \`list_machines\` - see all machines
- \`list_repos\` - see all repositories
- \`get_token_stats\` - view token usage`,
          } as TextContent],
        };
      }

      case 'search_by_git': {
        const remote = args?.remote as string;
        const branch = args?.branch as string;
        const commit = args?.commit as string;
        const dirty = args?.dirty as boolean;
        const limit = (args?.limit as number) || 10;
        const offset = (args?.offset as number) || 0;

        let query = `SELECT * FROM conversations WHERE sync_source = 'sync'`;
        const params: any = {};

        if (remote) {
          query += ` AND git_remote LIKE $remote`;
          params.remote = `%${remote}%`;
        }
        if (branch) {
          query += ` AND git_branch LIKE $branch`;
          params.branch = `%${branch}%`;
        }
        if (commit) {
          query += ` AND git_commit LIKE $commit`;
          params.commit = `${commit}%`;
        }
        if (dirty !== undefined) {
          query += ` AND git_dirty = $dirty`;
          params.dirty = dirty ? 1 : 0;
        }

        query += ` ORDER BY COALESCE(started_at, ended_at) DESC LIMIT $limit OFFSET $offset`;
        params.limit = limit;
        params.offset = offset;

        const stmt = (db as any).db.prepare(query);
        const results = stmt.all(params);

        if (results.length === 0) {
          return {
            content: [{
              type: 'text',
              text: 'No conversations found matching git criteria. Run `index_sync` first.',
            } as TextContent],
          };
        }

        const formatted = results.map((r: any, i: number) => {
          const repoName = r.git_remote ? r.git_remote.split('/').pop()?.replace('.git', '') : 'unknown';
          return `${i + 1}. **${r.project_name}** @ ${repoName}/${r.git_branch || 'main'}
   ID: ${r.id}
   Commit: ${r.git_commit || 'N/A'} ${r.git_dirty ? '(dirty)' : '(clean)'}
   Date: ${r.started_at || r.ended_at || 'unknown'}
   Tokens: ${(r.input_tokens || 0).toLocaleString()} in / ${(r.output_tokens || 0).toLocaleString()} out`;
        }).join('\n\n');

        return {
          content: [{
            type: 'text',
            text: `Found ${results.length} conversations:\n\n${formatted}`,
          } as TextContent],
        };
      }

      case 'search_by_machine': {
        const machineId = args?.machineId as string;
        const hostname = args?.hostname as string;
        const platform = args?.platform as string;
        const username = args?.username as string;
        const limit = (args?.limit as number) || 10;
        const offset = (args?.offset as number) || 0;

        let query = `SELECT * FROM conversations WHERE sync_source = 'sync'`;
        const params: any = {};

        if (machineId) {
          query += ` AND machine_id LIKE $machineId`;
          params.machineId = `%${machineId}%`;
        }
        if (hostname) {
          query += ` AND hostname LIKE $hostname`;
          params.hostname = `%${hostname}%`;
        }
        if (platform) {
          query += ` AND platform = $platform`;
          params.platform = platform;
        }
        if (username) {
          query += ` AND username = $username`;
          params.username = username;
        }

        query += ` ORDER BY COALESCE(started_at, ended_at) DESC LIMIT $limit OFFSET $offset`;
        params.limit = limit;
        params.offset = offset;

        const stmt = (db as any).db.prepare(query);
        const results = stmt.all(params);

        if (results.length === 0) {
          return {
            content: [{
              type: 'text',
              text: 'No conversations found matching machine criteria. Run `index_sync` first.',
            } as TextContent],
          };
        }

        const formatted = results.map((r: any, i: number) =>
          `${i + 1}. **${r.project_name}** on ${r.hostname || r.machine_id || 'unknown'}
   ID: ${r.id}
   Platform: ${r.platform || 'unknown'} | User: ${r.username || 'unknown'}
   Date: ${r.started_at || r.ended_at || 'unknown'}
   Tokens: ${(r.input_tokens || 0).toLocaleString()} in / ${(r.output_tokens || 0).toLocaleString()} out`
        ).join('\n\n');

        return {
          content: [{
            type: 'text',
            text: `Found ${results.length} conversations:\n\n${formatted}`,
          } as TextContent],
        };
      }

      case 'list_machines': {
        const sortBy = (args?.sortBy as string) || 'last_activity';

        let orderBy = 'last_activity DESC';
        if (sortBy === 'conversation_count') orderBy = 'conversation_count DESC';
        if (sortBy === 'total_tokens') orderBy = 'total_tokens DESC';

        const stmt = (db as any).db.prepare(`
          SELECT
            machine_id,
            hostname,
            platform,
            username,
            COUNT(*) as conversation_count,
            SUM(COALESCE(input_tokens, 0) + COALESCE(output_tokens, 0)) as total_tokens,
            SUM(COALESCE(input_tokens, 0)) as total_input,
            SUM(COALESCE(output_tokens, 0)) as total_output,
            MAX(COALESCE(started_at, ended_at)) as last_activity,
            COUNT(DISTINCT project_name) as project_count
          FROM conversations
          WHERE sync_source = 'sync' AND machine_id IS NOT NULL
          GROUP BY machine_id
          ORDER BY ${orderBy}
        `);
        const machines = stmt.all();

        if (machines.length === 0) {
          return {
            content: [{
              type: 'text',
              text: 'No machines found. Run `index_sync` first.',
            } as TextContent],
          };
        }

        const formatted = machines.map((m: any, i: number) =>
          `${i + 1}. **${m.hostname || m.machine_id}** (${m.platform || 'unknown'})
   User: ${m.username || 'unknown'}
   Conversations: ${m.conversation_count} across ${m.project_count} projects
   Tokens: ${(m.total_input || 0).toLocaleString()} in / ${(m.total_output || 0).toLocaleString()} out
   Last active: ${m.last_activity || 'unknown'}`
        ).join('\n\n');

        return {
          content: [{
            type: 'text',
            text: `# Machines with Synced Conversations\n\n${formatted}`,
          } as TextContent],
        };
      }

      case 'list_repos': {
        const sortBy = (args?.sortBy as string) || 'conversation_count';
        const includeBranches = args?.includeBranches as boolean;

        let orderBy = 'conversation_count DESC';
        if (sortBy === 'last_activity') orderBy = 'last_activity DESC';
        if (sortBy === 'branch_count') orderBy = 'branch_count DESC';

        const stmt = (db as any).db.prepare(`
          SELECT
            git_remote,
            COUNT(*) as conversation_count,
            COUNT(DISTINCT git_branch) as branch_count,
            COUNT(DISTINCT project_name) as project_count,
            SUM(COALESCE(input_tokens, 0) + COALESCE(output_tokens, 0)) as total_tokens,
            MAX(COALESCE(started_at, ended_at)) as last_activity
          FROM conversations
          WHERE sync_source = 'sync' AND git_remote IS NOT NULL AND git_remote != ''
          GROUP BY git_remote
          ORDER BY ${orderBy}
        `);
        const repos = stmt.all();

        if (repos.length === 0) {
          return {
            content: [{
              type: 'text',
              text: 'No git repositories found. Run `index_sync` first.',
            } as TextContent],
          };
        }

        const formatted = repos.map((r: any, i: number) => {
          const repoName = r.git_remote.split('/').pop()?.replace('.git', '') || r.git_remote;
          let text = `${i + 1}. **${repoName}**
   Remote: ${r.git_remote}
   Conversations: ${r.conversation_count} | Branches: ${r.branch_count}
   Projects: ${r.project_count} | Tokens: ${(r.total_tokens || 0).toLocaleString()}
   Last active: ${r.last_activity || 'unknown'}`;

          if (includeBranches) {
            const branchStmt = (db as any).db.prepare(`
              SELECT git_branch, COUNT(*) as count
              FROM conversations
              WHERE git_remote = ? AND git_branch IS NOT NULL
              GROUP BY git_branch
              ORDER BY count DESC
              LIMIT 5
            `);
            const branches = branchStmt.all(r.git_remote);
            if (branches.length > 0) {
              text += `\n   Branches: ${branches.map((b: any) => `${b.git_branch} (${b.count})`).join(', ')}`;
            }
          }

          return text;
        }).join('\n\n');

        return {
          content: [{
            type: 'text',
            text: `# Git Repositories\n\n${formatted}`,
          } as TextContent],
        };
      }

      case 'get_token_stats': {
        const groupBy = (args?.groupBy as string) || 'project';
        const dateFrom = args?.dateFrom as string;
        const dateTo = args?.dateTo as string;
        const project = args?.project as string;
        const machineId = args?.machineId as string;
        const limit = (args?.limit as number) || 20;

        let groupColumn = 'project_name';
        let groupLabel = 'Project';

        switch (groupBy) {
          case 'machine':
            groupColumn = 'machine_id';
            groupLabel = 'Machine';
            break;
          case 'date':
            groupColumn = "DATE(COALESCE(started_at, ended_at))";
            groupLabel = 'Date';
            break;
          case 'month':
            groupColumn = "STRFTIME('%Y-%m', COALESCE(started_at, ended_at))";
            groupLabel = 'Month';
            break;
          case 'git_remote':
            groupColumn = 'git_remote';
            groupLabel = 'Repository';
            break;
          case 'model':
            groupColumn = 'ai_model';
            groupLabel = 'Model';
            break;
        }

        let whereClause = "WHERE sync_source = 'sync'";
        const params: any = {};

        if (dateFrom) {
          whereClause += ` AND COALESCE(started_at, ended_at) >= $dateFrom`;
          params.dateFrom = dateFrom;
        }
        if (dateTo) {
          whereClause += ` AND COALESCE(started_at, ended_at) <= $dateTo`;
          params.dateTo = dateTo;
        }
        if (project) {
          whereClause += ` AND project_name = $project`;
          params.project = project;
        }
        if (machineId) {
          whereClause += ` AND machine_id LIKE $machineId`;
          params.machineId = `%${machineId}%`;
        }

        const query = `
          SELECT
            ${groupColumn} as group_key,
            COUNT(*) as session_count,
            SUM(COALESCE(input_tokens, 0)) as total_input,
            SUM(COALESCE(output_tokens, 0)) as total_output,
            SUM(COALESCE(cache_read_tokens, 0)) as total_cache_read,
            SUM(COALESCE(cache_creation_tokens, 0)) as total_cache_creation,
            AVG(COALESCE(input_tokens, 0) + COALESCE(output_tokens, 0)) as avg_tokens_per_session,
            SUM(COALESCE(duration_seconds, 0)) as total_duration
          FROM conversations
          ${whereClause}
          GROUP BY ${groupColumn}
          ORDER BY total_input + total_output DESC
          LIMIT $limit
        `;
        params.limit = limit;

        const stmt = (db as any).db.prepare(query);
        const stats = stmt.all(params);

        if (stats.length === 0) {
          return {
            content: [{
              type: 'text',
              text: 'No token statistics found. Run `index_sync` first.',
            } as TextContent],
          };
        }

        // Calculate totals
        const totals = stats.reduce((acc: any, s: any) => ({
          sessions: acc.sessions + s.session_count,
          input: acc.input + (s.total_input || 0),
          output: acc.output + (s.total_output || 0),
          cacheRead: acc.cacheRead + (s.total_cache_read || 0),
          cacheCreation: acc.cacheCreation + (s.total_cache_creation || 0),
          duration: acc.duration + (s.total_duration || 0),
        }), { sessions: 0, input: 0, output: 0, cacheRead: 0, cacheCreation: 0, duration: 0 });

        const formatted = stats.map((s: any, i: number) => {
          const displayKey = s.group_key || 'Unknown';
          return `${i + 1}. **${displayKey}**
   Sessions: ${s.session_count}
   Input: ${(s.total_input || 0).toLocaleString()} | Output: ${(s.total_output || 0).toLocaleString()}
   Cache Read: ${(s.total_cache_read || 0).toLocaleString()} | Cache Creation: ${(s.total_cache_creation || 0).toLocaleString()}
   Avg/session: ${Math.round(s.avg_tokens_per_session || 0).toLocaleString()}
   Duration: ${Math.round((s.total_duration || 0) / 60)} min`;
        }).join('\n\n');

        return {
          content: [{
            type: 'text',
            text: `# Token Usage by ${groupLabel}

## Summary
- Total Sessions: ${totals.sessions.toLocaleString()}
- Total Input Tokens: ${totals.input.toLocaleString()}
- Total Output Tokens: ${totals.output.toLocaleString()}
- Total Cache Read: ${totals.cacheRead.toLocaleString()}
- Total Cache Creation: ${totals.cacheCreation.toLocaleString()}
- Total Duration: ${Math.round(totals.duration / 3600)} hours

## Breakdown

${formatted}`,
          } as TextContent],
        };
      }

      default:
        throw new Error(`Unknown tool: ${name}`);
    }
  } catch (error: any) {
    return {
      content: [
        {
          type: 'text',
          text: `Error: ${error.message}`,
        } as TextContent,
      ],
      isError: true,
    };
  }
});

// Start the server
async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error('Claude Code History Enhanced MCP server running...');
  if (apiKey) {
    console.error('✅ AI summarization enabled (GPT-4o-mini)');
  } else {
    console.error('⚠️  AI summarization disabled (set OPENAI_API_KEY to enable)');
  }
}

main().catch((error) => {
  console.error('Server error:', error);
  process.exit(1);
});