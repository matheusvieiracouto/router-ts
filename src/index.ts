import type { ZodType, z, ZodError } from "zod";

// --- Utility Types ---
type UnionToIntersection<U> = (U extends any ? (k: U) => void : never) extends (
  k: infer I
) => void
  ? I
  : never;

// --- Context & Handler Types ---
export interface BaseContext {
  req: Request;
  params: Record<string, string>;
}

export type HandlerContext<
  TBody extends ZodType,
  TQuery extends ZodType,
  TParams extends ZodType,
  TInjected extends readonly any[]
> = BaseContext & {
  body: z.infer<TBody>;
  query: z.infer<TQuery>;
  // Overwrite base 'params' with more specific type
  params: z.infer<TParams>;
} & UnionToIntersection<TInjected[number]>;

export type Handler<
  TBody extends ZodType,
  TQuery extends ZodType,
  TParams extends ZodType,
  TInjected extends readonly any[]
> = (
  ctx: HandlerContext<TBody, TQuery, TParams, TInjected>
) => Response | Promise<Response>;

export type Hook<TInjected extends readonly any[]> = (
  req: Request,
  ctx: BaseContext & UnionToIntersection<TInjected[number]>
) => Response | void | Promise<Response | void>;


// --- Router Configuration ---
export interface RouterConfig<
  TBody extends ZodType,
  TQuery extends ZodType,
  TParams extends ZodType,
  TInjected extends readonly any[]
> {
  method: Array<"GET" | "POST" | "PUT" | "DELETE" | "PATCH" | "HEAD" | "OPTIONS">;
  path: string; // Path with optional params, e.g., "/users/:id"
  schema?: {
    body?: TBody;
    query?: TQuery;
    params?: TParams;
  };
  inject?: TInjected;
  hooks?: {
    before?: Hook<TInjected>[];
    after?: Hook<TInjected>[];
  };
  handler: Handler<TBody, TQuery, TParams, TInjected>;
}

// --- Main Router Class ---
export class Router<
  TBody extends ZodType,
  TQuery extends ZodType,
  TParams extends ZodType,
  TInjected extends readonly any[]
> {
  public readonly config: RouterConfig<TBody, TQuery, TParams, TInjected>;
  private readonly paramKeys: string[] = [];
  private readonly pathRegex: RegExp;

  constructor(config: RouterConfig<TBody, TQuery, TParams, TInjected>) {
    this.config = config;
    // Create a regex from the path to match and extract params
    const pathSegments = config.path.split('/');
    const regexSegments = pathSegments.map(segment => {
      if (segment.startsWith(':')) {
        this.paramKeys.push(segment.substring(1));
        return '([^/]+)';
      }
      return segment;
    });
    this.pathRegex = new RegExp(`^${regexSegments.join('/')}$`);
  }

  // Helper to extract query params from a Request
  private getQuery(req: Request): Record<string, string> {
    const url = new URL(req.url);
    return Object.fromEntries(url.searchParams.entries());
  }

  // Helper to extract path params from a Request
  private getPathParams(pathname: string): Record<string, string> {
    const match = this.pathRegex.exec(pathname);
    if (!match) return {};

    return this.paramKeys.reduce((params, key, index) => {
      params[key] = match[index + 1];
      return params;
    }, {} as Record<string, string>);
  }

  // Main request handler for this route
  public async handle(req: Request): Promise<Response | null> {
    const url = new URL(req.url);

    // 1. Check if method and path match
    if (!this.config.method.includes(req.method) || !this.pathRegex.test(url.pathname)) {
      return null; // Not a match for this router
    }

    const injectedContext = (this.config.inject || []).reduce(
      (acc, obj) => ({ ...acc, ...obj }),
      {}
    );

    const pathParams = this.getPathParams(url.pathname);

    const baseCtx = {
      req,
      params: pathParams,
      ...injectedContext
    };

    try {
      // 2. Run 'before' hooks
      if (this.config.hooks?.before) {
        for (const hook of this.config.hooks.before) {
          const hookResponse = await hook(req, baseCtx);
          if (hookResponse instanceof Response) return hookResponse;
        }
      }

      // 3. Validate and parse inputs
      const query = this.config.schema?.query
        ? this.config.schema.query.parse(this.getQuery(req))
        : {};

      const params = this.config.schema?.params
        ? this.config.schema.params.parse(pathParams)
        : pathParams;

      const body = this.config.schema?.body
        ? this.config.schema.body.parse(await req.json().catch(() => ({})))
        : {};

      // 4. Construct the full handler context
      const handlerCtx = {
        ...baseCtx,
        query,
        body,
        params, // override base params with parsed and validated ones
      };

      // 5. Execute the main handler
      const response = await this.config.handler(handlerCtx as any); // 'as any' because TS can't quite merge the types perfectly here

      // 6. Run 'after' hooks
      if (this.config.hooks?.after) {
        for (const hook of this.config.hooks.after) {
          const hookResponse = await hook(req, baseCtx);
          // After hooks can't modify the response, but could trigger a different one (e.g. error)
          if (hookResponse instanceof Response) return hookResponse;
        }
      }

      return response;

    } catch (error) {
      // 7. Handle validation errors
      if (error instanceof (await import('zod')).ZodError) {
        return new Response(JSON.stringify({
          message: "Validation Error",
          issues: error.issues,
        }), { status: 400, headers: { 'Content-Type': 'application/json' } });
      }
      // Handle other errors
      return new Response("Internal Server Error", { status: 500 });
    }
  }
}

// You would typically have a Composer or App class to manage multiple routes
// For now, this class represents a single, self-contained route handler.
