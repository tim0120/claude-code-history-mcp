# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [1.0.0] - 2024-11-08

### Added
- Initial release of Claude Code History MCP
- AI-powered conversation summarization using GPT-4o-mini
- Full-text search across all conversations
- Automatic tag and language extraction
- Error tracking and resolution status
- 3-tier storage architecture for efficient data management
- Web viewer interface for browsing history
- CLI search tool for quick queries
- MCP integration for Claude Code
- SQLite database with FTS5 for fast searching
- Pagination support for large conversations
- Support for filtering by tags, errors, and resolution status

### Features
- Search conversations by keywords
- Filter by programming languages
- Track error messages and resolutions
- View conversation summaries and details
- Export search results
- Cost-effective AI summarization (~$0.0003 per conversation)

### Technical Details
- TypeScript implementation
- Better-sqlite3 for database operations
- OpenAI API integration
- Model Context Protocol SDK
- Web server for UI access

### Documentation
- Comprehensive README
- Installation guide
- API documentation
- Contributing guidelines
- License (MIT)