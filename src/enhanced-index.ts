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