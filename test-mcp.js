#!/usr/bin/env node

// Test script to verify MCP server works
import { spawn } from 'child_process';
import readline from 'readline';

const mcp = spawn('node', ['dist/index.js'], {
  stdio: ['pipe', 'pipe', 'pipe']
});

mcp.stderr.on('data', (data) => {
  console.log('MCP server:', data.toString());
});

// Send initialization request
const initRequest = JSON.stringify({
  jsonrpc: '2.0',
  method: 'initialize',
  params: {
    protocolVersion: '2024-11-05',
    capabilities: {}
  },
  id: 1
}) + '\n';

console.log('Sending initialize request...');
mcp.stdin.write(initRequest);

// Read response
const rl = readline.createInterface({
  input: mcp.stdout
});

rl.on('line', (line) => {
  try {
    const response = JSON.parse(line);
    console.log('Response:', JSON.stringify(response, null, 2));

    if (response.id === 1) {
      // Now list tools
      const listToolsRequest = JSON.stringify({
        jsonrpc: '2.0',
        method: 'tools/list',
        params: {},
        id: 2
      }) + '\n';

      console.log('\nListing tools...');
      mcp.stdin.write(listToolsRequest);
    } else if (response.id === 2) {
      console.log('\n✅ MCP server is working!');
      console.log('Available tools:', response.result.tools.map(t => t.name).join(', '));
      process.exit(0);
    }
  } catch (e) {
    // Ignore parse errors
  }
});

setTimeout(() => {
  console.error('Timeout - MCP server may not be responding correctly');
  process.exit(1);
}, 5000);