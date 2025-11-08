#!/usr/bin/env node

import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  TextContent
} from '@modelcontextprotocol/sdk/types.js';
import { DatabaseManager } from './core/database.js';
import { Indexer } from './services/indexer.js';
import path from 'path';
import os from 'os';

// Initialize database
let db: DatabaseManager;
try {
  db = new DatabaseManager();
} catch (error) {
  console.error('Failed to initialize database:', error);
  process.exit(1);
}

// Create MCP server
const server = new Server(
  {
    name: 'claude-code-history',
    version: '0.1.0',
  },
  {
    capabilities: {
      tools: {},
    },
  }
);

// Tool definitions
const TOOLS: Record<string, any> = {
  search_history: {
    name: 'search_history',
    description: 'Search Claude Code conversation history for past solutions, errors, and code',
    inputSchema: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'Search query (keywords from errors, code, or descriptions)',
        },
        limit: {
          type: 'number',
          description: 'Maximum number of results to return (default: 10)',
        },
      },
      required: ['query'],
    },
  },
  get_conversation: {
    name: 'get_conversation',
    description: 'Get full details of a specific conversation from search results',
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
  list_projects: {
    name: 'list_projects',
    description: 'List all indexed Claude Code projects',
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },
  index_conversations: {
    name: 'index_conversations',
    description: 'Index new conversations from Claude Code (run this first to populate the database)',
    inputSchema: {
      type: 'object',
      properties: {
        path: {
          type: 'string',
          description: 'Optional: specific path to index (defaults to ~/.claude/projects)',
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
        const query = args?.query as string;
        const limit = (args?.limit as number) || 10;

        if (!query) {
          throw new Error('Query is required');
        }

        const results = db.search(query, limit);

        if (results.length === 0) {
          return {
            content: [
              {
                type: 'text',
                text: `No results found for query: "${query}"\n\nTip: Make sure you've indexed your conversations first using the 'index_conversations' tool.`,
              } as TextContent,
            ],
          };
        }

        const formattedResults = results.map((r: any, i: number) =>
          `${i + 1}. **${r.project_name}** (${r.started_at})\n   ID: ${r.id}\n   Summary: ${r.summary}\n   Match: ${r.snippet.replace(/<mark>/g, '**').replace(/<\/mark>/g, '**')}`
        ).join('\n\n');

        return {
          content: [
            {
              type: 'text',
              text: `Found ${results.length} results for "${query}":\n\n${formattedResults}`,
            } as TextContent,
          ],
        };
      }

      case 'get_conversation': {
        const conversationId = args?.conversationId as string;

        if (!conversationId) {
          throw new Error('Conversation ID is required');
        }

        const conversation = db.getConversation(conversationId);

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

        const messages = db.getMessages(conversationId);

        // Format messages for display
        const formattedMessages = messages.map((m: any) => {
          const role = m.role === 'human' || m.role === 'user' ? '👤 User' : '🤖 Assistant';
          const content = m.content.substring(0, 1000);  // Truncate very long messages
          return `${role}:\n${content}${m.content.length > 1000 ? '\n...(truncated)' : ''}`;
        }).join('\n\n---\n\n');

        return {
          content: [
            {
              type: 'text',
              text: `# Conversation Details\n\n**Project:** ${conversation.project_name}\n**Started:** ${conversation.started_at}\n**File:** ${conversation.file_path}\n\n## Messages\n\n${formattedMessages}`,
            } as TextContent,
          ],
        };
      }

      case 'list_projects': {
        const projects = db.listProjects();

        if (projects.length === 0) {
          return {
            content: [
              {
                type: 'text',
                text: 'No projects indexed yet. Use the "index_conversations" tool first.',
              } as TextContent,
            ],
          };
        }

        const formattedProjects = projects.map((p: any) =>
          `- **${p.project_name}**: ${p.conversation_count} conversations (last: ${p.last_activity})`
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

        const indexer = new Indexer(db);

        // Check if path exists
        const fs = await import('fs/promises');
        try {
          await fs.access(indexPath);
        } catch {
          return {
            content: [
              {
                type: 'text',
                text: `Path does not exist: ${indexPath}\n\nMake sure Claude Code is installed and you have some conversation history.`,
              } as TextContent,
            ],
          };
        }

        // Run indexing
        await indexer.indexProject(indexPath);
        const projects = db.listProjects();

        return {
          content: [
            {
              type: 'text',
              text: `✅ Indexing complete!\n\nIndexed ${projects.reduce((sum: number, p: any) => sum + p.conversation_count, 0)} conversations across ${projects.length} projects.\n\nYou can now search your history using the "search_history" tool.`,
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
  console.error('Claude Code History MCP server running...');
}

main().catch((error) => {
  console.error('Server error:', error);
  process.exit(1);
});