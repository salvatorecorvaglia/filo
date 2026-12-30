import http from "node:http";
export const server = http
  .createServer(async (req, res) => {
    if (
      req.url !== "/v1/chat/completions" ||
      req.headers.authorization !== "Bearer test-secret"
    ) {
      res.writeHead(401).end();
      return;
    }
    let text = "";
    for await (const part of req) text += part;
    const { messages, model } = JSON.parse(text);
    if (model === "offline") {
      res.writeHead(503).end();
      return;
    }
    const input = JSON.parse(messages[1].content);
    if (input.task?.title === "Shutdown probe") {
      server.emit("probe");
      return;
    }
    if (input.task?.title === "Slow")
      await new Promise((r) => setTimeout(r, 1600));
    const result = input.candidates
      ? {
          summary: "Fits capacity",
          items: input.candidates.slice(0, 2).map((t) => t.num),
        }
      : messages[0].content.includes("Product analyst")
        ? {
            summary: "Refined",
            description: "Revised story",
            subtasks: ["First step"],
          }
        : {
            summary: "Covered edge cases",
            scenarios: [
              {
                title: "Valid input",
                given: "a valid task",
                when: "saved",
                // biome-ignore lint/suspicious/noThenProperty: Gherkin Then step field
                then: "the board refreshes",
              },
            ],
          };
    res.setHeader("content-type", "application/json");
    res.end(
      JSON.stringify({
        choices: [{ message: { content: JSON.stringify(result) } }],
        usage: { total_tokens: 42 },
      }),
    );
  })
  .listen(5555, "127.0.0.1");
