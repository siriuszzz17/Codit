import { describe, expect, it, vi } from "vitest";
import type { CoditSupabaseClient } from "@/lib/supabase/client";
import { listCommunityProjects } from "@/modules/social/social-projects-service";

const AUTHOR = "66666666-6666-4666-8666-666666666666";

function createClient(tables: Record<string, unknown[]>) {
  const calls: Record<string, Array<{ method: string; args: unknown[] }>> = {};
  const client = {
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }),
    },
    from: vi.fn((table: string) => {
      const builder: Record<string, unknown> = new Proxy(
        {},
        {
          get(_target, prop) {
            if (prop === "then") {
              return (resolve: (value: unknown) => void) =>
                resolve({ data: tables[table] ?? [], error: null, status: 200 });
            }
            return (...args: unknown[]) => {
              (calls[table] ??= []).push({ method: String(prop), args });
              return builder;
            };
          },
        },
      );
      return builder;
    }),
    rpc: vi.fn().mockResolvedValue({ data: [], error: null }),
  };
  return { client: client as unknown as CoditSupabaseClient, calls };
}

describe("listCommunityProjects com textQuery", () => {
  it("filtra no servidor por título, descrição e autores encontrados", async () => {
    const { client, calls } = createClient({
      public_profiles: [{ id: AUTHOR }],
      sandbox_projects: [],
    });

    await listCommunityProjects(
      { viewerId: null, scope: "all", textQuery: "  jogo, (da) velha  " },
      client,
    );

    const projectOr = calls.sandbox_projects?.find((c) => c.method === "or");
    expect(projectOr?.args[0]).toBe(
      `title.ilike.%jogo da velha%,description.ilike.%jogo da velha%,user_id.in.(${AUTHOR})`,
    );
    const authorOr = calls.public_profiles?.find((c) => c.method === "or");
    expect(authorOr?.args[0]).toBe(
      "username.ilike.%jogo da velha%,full_name.ilike.%jogo da velha%",
    );
  });

  it("não consulta autores nem aplica filtro sem termo", async () => {
    const { client, calls } = createClient({ sandbox_projects: [] });
    await listCommunityProjects({ viewerId: null, scope: "all", textQuery: "   " }, client);
    expect(calls.public_profiles).toBeUndefined();
    expect(calls.sandbox_projects?.some((c) => c.method === "or")).toBe(false);
  });
});
