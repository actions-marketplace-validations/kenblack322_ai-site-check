#!/bin/sh
# Builds the Claude Desktop extension (dist/ai-site-check-<version>.mcpb) from src/ and bin/.
set -e
cd "$(dirname "$0")/.."
V=$(node -p "require('./package.json').version")
rm -rf mcpb/server && mkdir -p mcpb/server/src mcpb/server/bin dist
cp bin/ai-site-check.mjs mcpb/server/bin/
cp src/quick.mjs src/mcp-core.mjs src/report.mjs src/fixes.mjs src/detect.mjs src/patterns.mjs src/util.mjs src/extra.mjs src/scan.mjs mcpb/server/src/
printf '{"name":"ai-site-check-mcpb","private":true,"type":"module"}\n' > mcpb/server/package.json
node -e "const f='mcpb/manifest.json',m=require('./'+f);m.version='$V';require('fs').writeFileSync(f,JSON.stringify(m,null,2)+'\n')"
npx -y @anthropic-ai/mcpb validate mcpb/manifest.json
npx -y @anthropic-ai/mcpb pack mcpb "dist/ai-site-check-$V.mcpb"
