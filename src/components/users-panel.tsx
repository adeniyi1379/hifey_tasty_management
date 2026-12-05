"use client";

import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, UserRound } from "lucide-react";
import { Badge, DataTable } from "@/components/ui";
import { getJson } from "@/lib/client-api";

type AppUser = {
  id: string;
  pos_user_id: string | null;
  full_name: string;
  role: string;
  active: boolean;
};

function roleLabel(role: string) {
  return role.replace("_", " ");
}

export function UsersPanel() {
  const users = useQuery({ queryKey: ["users"], queryFn: () => getJson<AppUser[]>("/api/users") });
  const rows = users.data ?? [];

  return (
    <div className="mt-6 space-y-4">
      <div>
        <h2 className="font-display text-lg font-semibold tracking-tight">Users &amp; roles</h2>
        <p className="mt-0.5 text-xs text-stone-500">
          Accounts appear automatically after someone signs in with their POS PIN. Their role comes
          from the POS.
        </p>
      </div>
      {users.isError && (
        <p className="alert alert-danger" role="alert">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <span>{(users.error as Error).message}</span>
        </p>
      )}
      <DataTable
        headers={[
          "Name",
          { label: "POS ID", className: "hidden sm:table-cell" },
          "Role",
          "Status",
        ]}
      >
        {users.isPending &&
          Array.from({ length: 3 }).map((_, index) => (
            <tr key={`user-skeleton-${index}`}>
              <td colSpan={4}>
                <div className="h-5 animate-pulse rounded bg-stone-100" />
              </td>
            </tr>
          ))}
        {!users.isPending &&
          rows.map((user) => (
            <tr key={user.id}>
              <td className="font-semibold text-ink">
                {user.full_name}
                <span className="mt-0.5 block font-mono text-[11px] text-stone-500 sm:hidden">
                  {user.pos_user_id ?? "No POS ID"}
                </span>
              </td>
              <td className="hidden font-mono text-xs text-stone-500 sm:table-cell">
                {user.pos_user_id ?? "—"}
              </td>
              <td>
                <Badge className="bg-stone-100 capitalize text-stone-700">{roleLabel(user.role)}</Badge>
              </td>
              <td>
                <span className="inline-flex items-center gap-1.5 text-sm">
                  <span
                    className={
                      user.active
                        ? "h-1.5 w-1.5 rounded-full bg-palm-500"
                        : "h-1.5 w-1.5 rounded-full bg-stone-300"
                    }
                    aria-hidden
                  />
                  {user.active ? "Active" : "Inactive"}
                </span>
              </td>
            </tr>
          ))}
        {!users.isPending && rows.length === 0 && (
          <tr>
            <td colSpan={4} className="px-4 py-8 text-center text-sm text-stone-500">
              <UserRound className="mx-auto mb-2 h-5 w-5 text-stone-400" aria-hidden />
              No web accounts yet. They are created on first POS PIN sign-in.
            </td>
          </tr>
        )}
      </DataTable>
    </div>
  );
}
