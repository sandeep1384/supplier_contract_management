import { useState } from "react";
import { ChevronDown } from "lucide-react";
import type { OutboxMessage } from "@/api/types";
import { Avatar } from "@/components/ui";
import { cn } from "@/lib/cn";
import { formatDate } from "@/lib/format";

/** A simulated email, collapsed to its subject; expands to show the body. */
export function EmailItem({ message }: { message: OutboxMessage }) {
  const [open, setOpen] = useState(false);
  return (
    <li>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-start gap-3 px-5 py-3 text-left transition-colors hover:bg-slate-50"
      >
        <Avatar name={message.to_email.split("@")[0]!.replace(".", " ")} size="sm" className="mt-0.5" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-slate-900">{message.subject}</p>
          <p className="truncate text-xs text-slate-500">To {message.to_email}</p>
        </div>
        <span className="tabular shrink-0 text-xs text-slate-500">{formatDate(message.sent_on)}</span>
        <ChevronDown className={cn("mt-0.5 size-4 shrink-0 text-slate-400 transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <pre className="mx-5 mb-4 animate-fade-in rounded-lg bg-slate-50 p-4 font-sans text-sm whitespace-pre-wrap text-slate-700 ring-1 ring-slate-200">
          {message.body}
        </pre>
      )}
    </li>
  );
}
