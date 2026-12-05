"use client";

import { buildPhases, overallProgress, phaseProgress, type TaskStatus } from "@/lib/build-progress";
import { cn } from "@/lib/utils";

const statusColour: Record<TaskStatus, string> = {
  done: "bg-palm-500",
  "in-progress": "bg-brand-500",
  pending: "bg-stone-300",
  blocked: "bg-gold-400",
};

const statusLabel: Record<TaskStatus, string> = {
  done: "Done",
  "in-progress": "In progress",
  pending: "Pending",
  blocked: "Blocked",
};

export function BuildProgressPage() {
  const overall = overallProgress();
  return (
    <div className="space-y-4">
      <section className="panel p-4 sm:p-5">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="font-display text-xl font-semibold tracking-tight">Overall completion</h2>
            <p className="mt-1 text-sm text-stone-500">
              {overall.done} of {overall.total} tracked tasks done.
            </p>
          </div>
          <p className="stat-value text-brand-600">{overall.percent}%</p>
        </div>
        <div className="mt-4 h-2 w-full overflow-hidden rounded-full bg-stone-100">
          <div className="h-full rounded-full bg-brand-500" style={{ width: `${overall.percent}%` }} />
        </div>
        <p className="mt-3 text-xs text-stone-500">
          Tracked against the v1.3 delivery plan. Updated as work completes.
        </p>
      </section>

      {buildPhases.map((phase) => {
        const progress = phaseProgress(phase);
        return (
          <section key={phase.id} className="panel p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-base font-semibold tracking-tight">
                Phase {phase.id} — {phase.title}
              </h3>
              <span className="num text-sm font-semibold text-stone-500">{progress.percent}%</span>
            </div>
            <p className="mt-1 text-sm leading-relaxed text-stone-500">{phase.summary}</p>
            {phase.tasks.length > 0 && (
              <ul className="mt-4 grid gap-2 sm:grid-cols-2">
                {phase.tasks.map((task) => (
                  <li key={task.label} className="flex items-center gap-2 text-sm">
                    <span className={cn("h-2 w-2 shrink-0 rounded-full", statusColour[task.status])} />
                    <span className={task.status === "done" ? "text-stone-500" : "text-ink"}>
                      {task.label}
                    </span>
                    <span className="ml-auto text-[10px] font-semibold uppercase tracking-wide text-stone-400">
                      {statusLabel[task.status]}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}
