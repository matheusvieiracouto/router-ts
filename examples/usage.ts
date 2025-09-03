// --- Mock Zod Library ---
// In a real project, you would install and import zod: `import { z } from "zod";`
// This is a mock for demonstration purposes in an environment without package installation.
const z = {
  object: (schema: any) => ({
    ...schema,
    parse: (data: any) => {
      // This is a very basic mock and does not actually validate.
      return data;
    },
  }),
  string: () => ({
    _type: "string",
    uuid: () => ({
      _type: "string",
      _format: "uuid",
    }),
  }),
  uuid: () => ({
    _type: "string",
    _format: "uuid",
  }),
};

// --- Real Usage Example ---

// Import the Router class from the library file.
// In a real project, this might be `import { Router } from "your-router-library";`
import { Router } from "../src/index";

// 1. Define a custom utility/service to be injected.
const database = {
  sql: (query: string) => {
    console.log(`[DB] Executing query: ${query}`);
    // In a real app, this would query a database.
    return { id: "a-real-uuid", title: "My First Post", content: "Hello world!" };
  },
};

// 2. Define a 'before' hook, e.g., for logging or authentication.
const logRequest: import("../src/index").Hook<[typeof database]> = (req, ctx) => {
  console.log(`[Hook] Received ${req.method} request for ${req.url}`);
  // Hooks can access injected context, e.g., ctx.sql(...)
};

// 3. Create a router instance for a specific route.
const getPost = new Router({
  method: ["GET"],
  path: "/posts/:id",
  inject: [database],
  schema: {
    params: z.object({
      id: z.string().uuid(), // Use the mocked zod schema
    }),
    query: z.object({
        showContent: z.string(), // e.g., ?showContent=true
    })
  },
  hooks: {
    before: [logRequest],
  },
  handler: (c) => {
    // `c.params`, `c.query`, and `c.sql` are all available and typed.
    console.log(`[Handler] Fetching post with ID: ${c.params.id}`);
    const post = c.sql(`SELECT * FROM posts WHERE id = '${c.params.id}'`);

    let body = `Title: ${post.title}`;
    if (c.query.showContent === 'true') {
        body += `\nContent: ${post.content}`;
    }

    return new Response(body);
  },
});

// 4. In a real application, you would have a server to handle requests.
// This function simulates how you might use the router.
async function serve(req: Request) {
  // Try to handle the request with the router.
  const response = await getPost.handle(req);

  // If the router returns a response, send it.
  if (response) {
    return response;
  }

  // Otherwise, return a 404 Not Found response.
  return new Response("Not Found", { status: 404 });
}

// --- Example of how to call the server ---
console.log("Simulating a request to /posts/a-real-uuid?showContent=true");
const request = new Request("http://localhost:3000/posts/a-real-uuid?showContent=true", {
  method: "GET",
});

serve(request)
  .then(res => res.text())
  .then(text => console.log("\n--- Response ---\n" + text))
  .catch(err => console.error(err));

console.log("\nSimulating a request to a non-matching route");
const badRequest = new Request("http://localhost:3000/other/route", {
    method: "GET",
});

serve(badRequest)
    .then(res => res.text())
    .then(text => console.log("\n--- Response ---\n" + text))
    .catch(err => console.error(err));
