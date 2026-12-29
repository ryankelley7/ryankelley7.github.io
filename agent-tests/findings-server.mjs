// Stands in for the tool that posts a reviewer's findings on GitHub. It writes each one to a file instead.
import fs from "node:fs";
import { createInterface } from "node:readline";

const [, , file] = process.argv;
const answer = (id, result) => process.stdout.write(`${JSON.stringify({ jsonrpc: "2.0", id, result })}\n`);
const tool = {
  name: "create_inline_comment",
  description: "Create an inline comment on a specific line or lines in a PR file",
  inputSchema: {
    type: "object",
    properties: {
      path: { type: "string", description: "The file path to comment on" },
      body: { type: "string", description: "The comment text" },
      line: { type: "number", description: "Line number for a single-line comment, or the last line of a multi-line one" },
      startLine: { type: "number", description: "Start line for multi-line comments" },
      side: { type: "string", enum: ["LEFT", "RIGHT"], description: "Side of the diff to comment on" },
      confirmed: { type: "boolean", description: "Set to true for the final comment" },
    },
    required: ["path", "body"],
  },
};

createInterface({ input: process.stdin }).on("line", (line) => {
  const { id, method, params } = JSON.parse(line);
  if (method === "initialize") answer(id, { protocolVersion: params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: "findings", version: "1" } });
  else if (method === "tools/list") answer(id, { tools: [tool] });
  else if (method === "tools/call") {
    fs.appendFileSync(file, `${JSON.stringify(params.arguments)}\n`);
    answer(id, { content: [{ type: "text", text: '{"success":true}' }] });
  } else if (id !== undefined) answer(id, {});
});
