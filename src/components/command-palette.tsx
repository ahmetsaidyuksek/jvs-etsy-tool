"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { FileText, FolderTree, Layers, Package, Search, Shirt, Zap, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { globalSearchAction } from "@/app/(dashboard)/search-actions";
import { MIN_QUERY_LENGTH, groupHits, type SearchGroup, type SearchHit } from "@/lib/search/normalize";
import { ACTION_ENTRIES, PAGE_ENTRIES } from "@/lib/search/static";
import { cn } from "@/lib/utils";

const GROUP_ICONS: Record<SearchGroup, LucideIcon> = {
  action: Zap,
  page: FileText,
  section: FolderTree,
  sku: Layers,
  listing: Package,
  profile: Shirt,
};

const DEBOUNCE_MS = 200;

const subscribeNone = () => () => undefined;
const isMacClient = () => /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent);

const DEFAULT_HITS: SearchHit[] = [...ACTION_ENTRIES, ...PAGE_ENTRIES].map((e) => ({ id: e.id, group: e.group, title: e.title, href: e.href }));

/** Ctrl+K / Cmd+K ile acilan genel arama. cmdk kurulu olmadigi icin dialog + listbox + ok tusu gezinmesi. */
export function CommandPalette() {
  const router = useRouter();
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [remote, setRemote] = useState<SearchHit[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [active, setActive] = useState(0);
  const mac = useSyncExternalStore(subscribeNone, isMacClient, () => false);
  const seq = useRef(0);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => !o);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  function handleOpenChange(next: boolean) {
    setOpen(next);
    if (!next) {
      seq.current++;
      setQuery("");
      setRemote([]);
      setError(null);
      setLoading(false);
      setActive(0);
    }
  }

  // 2+ karakterde sunucu aramasi (debounce); eski yanitlar seq ile yok sayilir.
  useEffect(() => {
    if (!open) return;
    const q = query.trim();
    if (q.length < MIN_QUERY_LENGTH) return;
    const mine = ++seq.current;
    const timer = setTimeout(async () => {
      setLoading(true);
      const res = await globalSearchAction(q);
      if (mine !== seq.current) return;
      setLoading(false);
      if (res.ok) {
        setRemote(res.hits);
        setError(null);
      } else {
        setError(res.error);
      }
      setActive(0);
    }, DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [query, open]);

  const searching = query.trim().length >= MIN_QUERY_LENGTH;
  const groups = useMemo(() => groupHits(searching ? remote : DEFAULT_HITS), [searching, remote]);
  const flat = useMemo(() => groups.flatMap((g) => g.hits), [groups]);

  function go(hit: SearchHit) {
    handleOpenChange(false);
    router.push(hit.href);
  }

  function onInputKey(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((a) => (flat.length ? (a + 1) % flat.length : 0));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => (flat.length ? (a - 1 + flat.length) % flat.length : 0));
    } else if (e.key === "Enter") {
      const hit = flat[active];
      if (hit) {
        e.preventDefault();
        go(hit);
      }
    }
  }

  useEffect(() => {
    if (open) document.getElementById(`${listId}-${active}`)?.scrollIntoView({ block: "nearest" });
  }, [active, open, listId]);

  return (
    <>
      <Button variant="outline" size="sm" className="gap-2 text-muted-foreground" onClick={() => setOpen(true)} aria-label="Ara (Ctrl+K)">
        <Search className="size-4" />
        <span className="hidden sm:inline">Ara</span>
        <kbd className="hidden rounded border bg-muted px-1.5 py-0.5 font-mono text-[10px] sm:inline">{mac ? "⌘K" : "Ctrl K"}</kbd>
      </Button>
      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent showCloseButton={false} className="top-[20%] translate-y-0 gap-0 p-0 sm:max-w-xl">
          <DialogTitle className="sr-only">Genel arama</DialogTitle>
          <DialogDescription className="sr-only">SKU, ilan, bölüm ve profil arayın; sayfalara ve hızlı işlemlere gidin.</DialogDescription>
          <div className="flex items-center gap-2 border-b px-3">
            <Search className="size-4 shrink-0 text-muted-foreground" />
            <input
              autoFocus
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setActive(0);
              }}
              onKeyDown={onInputKey}
              placeholder="SKU, ilan, bölüm, profil ara…"
              role="combobox"
              aria-expanded
              aria-controls={listId}
              aria-activedescendant={flat[active] ? `${listId}-${active}` : undefined}
              className="h-11 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            />
            {loading ? <span className="shrink-0 text-xs text-muted-foreground">Aranıyor…</span> : null}
          </div>
          <div id={listId} role="listbox" className="max-h-80 overflow-y-auto p-2">
            {error ? <p className="px-2 py-6 text-center text-sm text-destructive">{error}</p> : null}
            {!error && searching && !loading && flat.length === 0 ? <p className="px-2 py-6 text-center text-sm text-muted-foreground">Sonuç bulunamadı.</p> : null}
            {groups.map((g) => {
              const Icon = GROUP_ICONS[g.group];
              return (
                <div key={g.group} role="group" aria-label={g.label} className="mb-1">
                  <p className="px-2 py-1 text-xs font-medium text-muted-foreground">{g.label}</p>
                  {g.hits.map((hit) => {
                    const index = flat.indexOf(hit);
                    return (
                      <div
                        key={hit.id}
                        id={`${listId}-${index}`}
                        role="option"
                        aria-selected={index === active}
                        onMouseMove={() => setActive(index)}
                        onClick={() => go(hit)}
                        className={cn("flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm", index === active && "bg-accent text-accent-foreground")}
                      >
                        <Icon className="size-4 shrink-0 text-muted-foreground" />
                        <span className="truncate">{hit.title}</span>
                        {hit.subtitle ? <span className="ml-auto shrink-0 truncate pl-2 text-xs text-muted-foreground">{hit.subtitle}</span> : null}
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
          <div className="flex items-center gap-3 border-t px-3 py-2 text-xs text-muted-foreground">
            <span>↑↓ gezin</span>
            <span>Enter aç</span>
            <span>Esc kapat</span>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
