#!/bin/bash

echo "Cleaning up test files..."
echo ""
echo "Files to remove:"

ls -la test-*.js 2>/dev/null
ls -la debug-*.js 2>/dev/null
ls -la check-*.* 2>/dev/null
ls -la index-*.js 2>/dev/null
ls -la *.log 2>/dev/null
ls -la README-*.md 2>/dev/null

echo ""
echo "Remove these files? (y/n)"
read -n 1 answer
echo ""

if [ "$answer" = "y" ]; then
    rm -f test-*.js
    rm -f debug-*.js
    rm -f check-*.*
    rm -f index-*.js
    rm -f *.log
    rm -f README-*.md
    echo "Files removed!"
else
    echo "Cleanup cancelled"
fi