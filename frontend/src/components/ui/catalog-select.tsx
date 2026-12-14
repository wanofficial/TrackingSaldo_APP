"use client";

import { Check, ChevronDown, Search } from "lucide-react";
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { flushSync } from "react-dom";
import { cn } from "@/lib/utils";
import { controlStyles } from "./form";

export interface CatalogOption {
  id: string;
  name: string;
}

interface CatalogSelectProps {
  value: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  options: CatalogOption[];
  emptyLabel?: string;
  placeholder?: string;
  disabled?: boolean;
  name?: string;
  id?: string;
  ariaLabel?: string;
  className?: string;
}

export function CatalogSelect({
  value,
  onChange,
  onBlur,
  options,
  emptyLabel = "Tanpa katalog",
  placeholder = "Pilih katalog",
  disabled = false,
  name,
  id,
  ariaLabel,
  className,
}: CatalogSelectProps) {
  const generatedId = useId();
  const listId = `${id ?? generatedId}-listbox`;
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const wasOpenRef = useRef(false);
  const [open, setOpen] = useState(false);
  const [closedAfterSelection, setClosedAfterSelection] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const menuOpen = open && !closedAfterSelection;

  const items = useMemo(() => {
    const all = [{ id: "", name: emptyLabel }, ...options];
    const needle = query.trim().toLocaleLowerCase();
    if (!needle) return all;
    return all.filter((item) => item.name.toLocaleLowerCase().includes(needle));
  }, [emptyLabel, options, query]);

  const selectedLabel =
    options.find((option) => option.id === value)?.name ??
    (value ? placeholder : emptyLabel);

  useEffect(() => {
    if (!menuOpen) return;
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
        onBlur?.();
      }
    };
    document.addEventListener("pointerdown", closeOnOutsideClick);
    return () => document.removeEventListener("pointerdown", closeOnOutsideClick);
  }, [menuOpen, onBlur]);

  useEffect(() => {
    if (!menuOpen) return;
    searchRef.current?.focus();
  }, [menuOpen]);

  useEffect(() => {
    if (wasOpenRef.current && !menuOpen) buttonRef.current?.focus();
    wasOpenRef.current = menuOpen;
  }, [menuOpen]);

  useEffect(() => {
    if (!menuOpen) return;
    listRef.current
      ?.querySelector<HTMLElement>(`[data-option-index="${activeIndex}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [activeIndex, menuOpen]);

  const toggleOpen = () => {
    if (disabled) return;
    if (menuOpen) {
      setOpen(false);
      return;
    }
    setClosedAfterSelection(false);
    setQuery("");
    setActiveIndex(Math.max(0, options.findIndex((option) => option.id === value)));
    setOpen(true);
  };

  const choose = (nextValue: string) => {
    flushSync(() => {
      setClosedAfterSelection(true);
      setOpen(false);
    });
    onChange(nextValue);
    onBlur?.();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((index) => Math.min(index + 1, items.length - 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((index) => Math.max(index - 1, 0));
    } else if (event.key === "Enter") {
      event.preventDefault();
      const item = items[activeIndex];
      if (item) choose(item.id);
    } else if (event.key === "Escape") {
      event.preventDefault();
      setOpen(false);
    } else if (event.key === "Tab") {
      setOpen(false);
    }
  };

  return (
    <div ref={rootRef} className={cn("relative", className)}>
      <button
        ref={buttonRef}
        type="button"
        id={id}
        name={name}
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={menuOpen}
        aria-controls={menuOpen ? listId : undefined}
        onClick={toggleOpen}
        className={cn(controlStyles, "flex items-center justify-between gap-2 text-left")}
      >
        <span className={cn("truncate", !value && "text-muted/70")}>{selectedLabel}</span>
        <ChevronDown
          className={cn(
            "h-4 w-4 shrink-0 text-muted transition-transform",
            menuOpen && "rotate-180",
          )}
          aria-hidden
        />
      </button>
      {menuOpen && !disabled && (
        <div className="absolute left-0 right-0 top-full z-30 mt-1.5 overflow-hidden rounded-xl border border-border-pink bg-white card-shadow">
          <div className="flex items-center gap-2 border-b border-border-pink px-3 py-2">
            <Search className="h-4 w-4 shrink-0 text-muted" aria-hidden />
            <input
              ref={searchRef}
              type="text"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setActiveIndex(0);
              }}
              onKeyDown={onKeyDown}
              placeholder="Cari katalog…"
              aria-label="Cari katalog"
              className="w-full bg-transparent text-sm text-ink outline-none placeholder:text-muted/70"
            />
          </div>
          <ul
            ref={listRef}
            id={listId}
            role="listbox"
            aria-label={ariaLabel ?? "Daftar katalog"}
            className="max-h-60 overflow-y-auto overscroll-contain py-1"
          >
            {items.length === 0 ? (
              <li className="px-3 py-2 text-sm text-muted">Tidak ada katalog yang cocok.</li>
            ) : (
              items.map((item, index) => (
                <li
                  key={item.id || "empty"}
                  role="option"
                  aria-selected={item.id === value}
                  data-option-index={index}
                  onClick={() => choose(item.id)}
                  onMouseEnter={() => setActiveIndex(index)}
                  className={cn(
                    "flex cursor-pointer items-center justify-between gap-2 px-3 py-2 text-sm",
                    index === activeIndex
                      ? "bg-blush text-primary-deep"
                      : "text-ink hover:bg-blush/60",
                  )}
                >
                  <span className="truncate">{item.name}</span>
                  {item.id === value && (
                    <Check className="h-4 w-4 shrink-0 text-primary" aria-hidden />
                  )}
                </li>
              ))
            )}
          </ul>
        </div>
      )}
    </div>
  );
}
