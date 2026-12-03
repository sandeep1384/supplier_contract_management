import { useId, useState, type KeyboardEvent } from "react";
import { Building2, Check, Search } from "lucide-react";
import { useSuppliers } from "@/api/hooks";
import type { Supplier } from "@/api/types";
import { Input, Spinner } from "@/components/ui";
import { cn } from "@/lib/cn";
import { useDebouncedValue, useDismiss } from "@/lib/hooks";

/**
 * Combobox over the read-only ERP supplier mirror (DUP-03: no new supplier master here).
 * Search by name or ERP supplier ID.
 */
export function SupplierPicker({
  id,
  value,
  label,
  onSelect,
  invalid,
  describedBy,
}: {
  id: string;
  value: string;
  label: string;
  onSelect: (supplier: Supplier) => void;
  invalid?: boolean;
  describedBy?: string;
}) {
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const debounced = useDebouncedValue(query, 200);
  const { data = [], isFetching } = useSuppliers(debounced);
  const ref = useDismiss<HTMLDivElement>(open, () => setOpen(false));

  function choose(supplier: Supplier) {
    onSelect(supplier);
    setQuery("");
    setOpen(false);
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (!open && (event.key === "ArrowDown" || event.key === "Enter")) {
      setOpen(true);
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActive((i) => Math.min(i + 1, data.length - 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (event.key === "Enter" && data[active]) {
      event.preventDefault();
      choose(data[active]);
    }
  }

  return (
    <div className="relative" ref={ref}>
      <div className="relative">
        <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
        <Input
          id={id}
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-describedby={describedBy}
          aria-activedescendant={open && data[active] ? `${listId}-${data[active].id}` : undefined}
          invalid={invalid}
          autoComplete="off"
          className="pl-9"
          placeholder={label || "Search ERP suppliers by name or ID"}
          value={open ? query : label}
          onFocus={() => {
            setOpen(true);
            setActive(0);
          }}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
            setOpen(true);
          }}
          onKeyDown={onKeyDown}
        />
        {isFetching && open && <Spinner className="absolute top-1/2 right-3 size-4 -translate-y-1/2 text-slate-400" />}
      </div>
      {open && (
        <ul
          id={listId}
          role="listbox"
          className="absolute z-30 mt-1 max-h-72 w-full overflow-y-auto rounded-lg bg-white py-1 ring-1 ring-slate-200 shadow-pop"
        >
          {data.length === 0 && !isFetching && <li className="px-3 py-2 text-sm text-slate-500">No ERP supplier matches</li>}
          {data.map((s, i) => (
            <li
              key={s.id}
              id={`${listId}-${s.id}`}
              role="option"
              aria-selected={s.erp_supplier_id === value}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(s)}
              onMouseEnter={() => setActive(i)}
              className={cn(
                "flex cursor-pointer items-center gap-3 px-3 py-2 text-sm",
                i === active ? "bg-brand-50 text-brand-900" : "text-slate-700",
              )}
            >
              <Building2 aria-hidden className="size-4 text-slate-400" />
              <span className="flex-1 truncate">{s.name}</span>
              <span className="font-mono text-xs text-slate-500">{s.erp_supplier_id}</span>
              {s.erp_supplier_id === value && <Check aria-hidden className="size-4 text-brand-600" />}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
