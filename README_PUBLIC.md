# 🔍 Claude Code History MCP

[![MIT License](https://img.shields.io/badge/License-MIT-blue.svg)](https://opensource.org/licenses/MIT)
[![Node.js Version](https://img.shields.io/badge/node-%3E%3D18.0.0-brightgreen)](https://nodejs.org)
[![MCP Compatible](https://img.shields.io/badge/MCP-Compatible-purple)](https://modelcontextprotocol.io)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.0-blue)](https://www.typescriptlang.org/)

An MCP (Model Context Protocol) server that indexes and searches your Claude Code conversation history with AI-powered summaries.

## ✨ Features

- **🤖 AI Summarization**: Uses GPT-4o-mini to intelligently summarize each conversation
- **🔍 Full-Text Search**: Search through all your past conversations
- **🏷️ Smart Tagging**: Automatically extracts tags, languages, and tools used
- **📊 Error Tracking**: Track which conversations had errors and whether they were resolved
- **💾 Efficient Storage**: 3-tier architecture stores summaries, key interactions, and full content
- **🌐 Web Interface**: Beautiful web viewer for browsing your history
- **⚡ Fast CLI**: Command-line search tool for quick queries

## 🚀 Quick Start

### Prerequisites

- Node.js 18+
- Claude Code (from Anthropic)
- OpenAI API key (optional, for AI summaries)

### Installation

```bash
# Clone the repository
git clone https://github.com/tim0120/claude-code-history-mcp.git
cd claude-code-history-mcp

# Install dependencies
npm install

# Build the project
npm run build

# Set up your OpenAI API key (optional but recommended)
cp .env.example .env
# Edit .env and add your OpenAI API key
```

### Configure Claude Code

Add to your `~/.claude.json`:

```json
{
  "mcpServers": {
    "claude-history": {
      "command": "node",
      "args": ["/path/to/claude-code-history-mcp/dist/enhanced-index.js"]
    }
  }
}
```

### Index Your Conversations

```bash
# Run the indexer (this will take a few minutes)
node dist/index-conversations.js

# With AI summaries (requires OpenAI API key)
OPENAI_API_KEY=sk-... node dist/index-conversations.js
```

## 🔧 Usage

### 1. Command Line Search

```bash
# Search for anything
node search.js docker
node search.js "authentication error"

# Special filters
node search.js --all        # Recent conversations
node search.js --errors     # Conversations with errors
node search.js --resolved   # Resolved issues
```

### 2. Web Interface

```bash
# Start the web server
node simple-viewer.js

# Open http://localhost:3456 in your browser
```

### 3. Use in Claude Code

Once configured, use these MCP tools in Claude:

- `search_history query: "docker gpu"`
- `search_history hasErrors: true`
- `search_history tags: ["debugging", "python"]`
- `get_conversation_page conversationId: "..."`

## 💰 Cost

With GPT-4o-mini, indexing costs approximately:
- ~$0.0003 per conversation
- ~$0.20 per 1000 conversations

## 🏗️ Architecture

### 3-Tier Storage System

1. **Lightning Index** (Always loaded)
   - Conversation metadata
   - AI-generated summaries
   - Tags and categories
   - Search optimized

2. **Relevant Excerpts** (Loaded on demand)
   - Key interactions
   - Error messages
   - Code changes
   - Important commands

3. **Full Content** (Rarely needed)
   - Complete conversation history
   - All messages with full context

### Database Schema

- SQLite with FTS5 (Full-Text Search)
- Optimized indexes for fast queries
- Normalized tags and relationships
- Efficient pagination for large conversations

## 📊 Features in Detail

### AI Summarization
- Extracts key problems and solutions
- Identifies programming languages and tools
- Tags conversations automatically
- Tracks resolution status

### Search Capabilities
- Full-text search across all conversations
- Filter by tags, languages, errors
- Date range queries
- Resolution status filtering

### Web Viewer
- Clean, modern interface
- Real-time search
- Filter buttons for common queries
- Expandable conversation details

## 🤝 Contributing

Contributions are welcome! Please feel free to submit a Pull Request.

## 📄 License

MIT License - see LICENSE file for details

## 🙏 Acknowledgments

- Built for use with [Claude Code](https://claude.ai) by Anthropic
- Uses the [MCP SDK](https://github.com/modelcontextprotocol/sdk)
- Powered by GPT-4o-mini for summarization

## ⚠️ Privacy Note

This tool processes your conversation history locally and only sends conversation content to OpenAI's API if you provide an API key. Your conversations are never shared with anyone else.

---

Made with ❤️ for the Claude Code community