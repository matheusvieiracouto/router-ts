import { z } from "zod";
import { Router } from "../src/router";

// 1. Define a custom utility/service to be injected.
const database = {
  sql: (query: string) => {
    console.log(`[DB] Executing query: ${query}`);
    return { id: "1", title: "My First Post" };
  },
};

// 2. Create a router instance.
const getPost = new Router({
  method: ["GET"],
  schema: {
    query: z.object({
      id: z.string().uuid(),
    }),
  },
  inject: [database],
  handler: (c) => {
    // a. `c.query` is fully typed and validated.
    const post = c.sql(`select * from posts where id = '${c.query.id}'`);

    // b. `c.sql` is available from the injected `database` object.
    return new Response(JSON.stringify(post));
  },
});

// 3. Create a server and handle requests.
const server = Bun.serve({
  port: 3000,
  async fetch(req) {
    // You would typically have more sophisticated routing here.
    // For this example, we'll just use our single router.
    return getPost.handle(req);
  },
});

console.log(`Listening on http://localhost:${server.port}`);
