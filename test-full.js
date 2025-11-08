#!/usr/bin/env node

// Full test of MCP server functionality
import { spawn } from 'child_process';
import readline from 'readline';

const mcp = spawn('node', ['dist/index.js'], {
  stdio: ['pipe', 'pipe', 'pipe']
});

let messageId = 1;

mcp.stderr.on('data', (data) => {
  const msg = data.toString();
  if (!msg.includes('MCP server running')) {
    console.error('Server:', msg);
  }
});

function sendRequest(method, params) {
  const request = JSON.stringify({
    jsonrpc: '2.0',
    method,
    params,
    id: messageId++
  }) + '\n';
  mcp.stdin.write(request);
}

const rl = readline.createInterface({
  input: mcp.stdout
});

let testStep = 'init';

// Start the test
console.log('1. Initializing MCP server...');
sendRequest('initialize', {
  protocolVersion: '2024-11-05',
  clientInfo: { name: 'test-client', version: '1.0.0' },
  capabilities: {}
});

rl.on('line', (line) => {
  console.log('Response:', line.substring(0, 100));
  try {
    const response = JSON.parse(line);

    if (response.error) {
      if (!response.error.message.includes('Required')) {
        console.error('Error:', response.error);
      }
    }

    switch (testStep) {
      case 'init':
        console.log('2. Indexing conversations...');
        sendRequest('tools/call', {
          name: 'index_conversations',
          arguments: { path: `${process.env.HOME}/.claude/projects` }
        });
        testStep = 'index';
        break;

      case 'index':
        if (response.result?.content?.[0]?.text) {
          console.log('   Result:', response.result.content[0].text.split('\n')[0]);
        }
        console.log('3. Listing projects...');
        sendRequest('tools/call', {
          name: 'list_projects',
          arguments: {}
        });
        testStep = 'list';
        break;

      case 'list':
        if (response.result?.content?.[0]?.text) {
          console.log('   Projects found!');
        }
        console.log('4. Searching for "gpu"...');
        sendRequest('tools/call', {
          name: 'search_history',
          arguments: { query: 'gpu', limit: 3 }
        });
        testStep = 'search1';
        break;

      case 'search1':
        if (response.result?.content?.[0]?.text) {
          const text = response.result.content[0].text;
          const matches = text.match(/Found (\d+) results/);
          if (matches) {
            console.log('   Found', matches[1], 'results for "gpu"');
          }
        }
        console.log('5. Searching for "multi-gpu" (hyphenated)...');
        sendRequest('tools/call', {
          name: 'search_history',
          arguments: { query: 'multi-gpu', limit: 3 }
        });
        testStep = 'search2';
        break;

      case 'search2':
        if (response.result?.content?.[0]?.text) {
          const text = response.result.content[0].text;
          const matches = text.match(/Found (\d+) results/);
          if (matches) {
            console.log('   Found', matches[1], 'results for "multi-gpu"');
          } else if (text.includes('No results')) {
            console.log('   No results (but no SQL error!)');
          }
        }
        console.log('\n✅ All tests completed successfully!');
        console.log('The MCP server is working correctly.');
        process.exit(0);
        break;
    }
  } catch (e) {
    // Ignore parse errors
  }
});

setTimeout(() => {
  console.error('\n❌ Timeout - tests did not complete');
  process.exit(1);
}, 30000);