"use client";
import Link from "@/components/ui/navigation-link";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronRight, File, FileImage, FileVideo, Folder, FolderOpen, Home, Loader2, Search, X } from "lucide-react";
import { browseDriveAction } from "@/app/(dashboard)/drive-actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { BrowseItem, BrowseResult, BrowseScope } from "@/lib/drive/browse";
import type { PickedItem } from "@/lib/drive/picker";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils";

const thumbSrc = (item: BrowseItem) => `/api/drive/thumbnail/drive/${encodeURIComponent(item.id)}?size=200&grant=${encodeURIComponent(item.thumbnailGrant ?? "")}`;
const isImage = (m: string) => m.startsWith("image/");
const isVideo = (m: string) => m.startsWith("video/");

function ItemIcon({ item }: { item: BrowseItem }) {
  const cls = "size-8 text-muted-foreground";
  if (item.isFolder) return <Folder className="size-9 fill-amber-400/30 text-amber-500" />;
  if (isImage(item.mimeType)) return <FileImage className={cls} />;
  if (isVideo(item.mimeType)) return <FileVideo className={cls} />;
  return <File className={cls} />;
}

function Thumb({ item }: { item: BrowseItem }) {
  const [broken, setBroken] = useState(false);
  if (item.isFolder || broken || !(isImage(item.mimeType) || isVideo(item.mimeType))) return <ItemIcon item={item} />;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={thumbSrc(item)} alt="" loading="lazy" decoding="async" className="size-full object-contain" onError={() => setBroken(true)} />;
}

/**
 * Uygulama temasinda Drive gezgini: yol, arama, kucuk resimli izgara, coklu secim. Klasor modu: acik klasoru (ya da
 * isaretli klasoru) secer. Gorunmeyen (uygulamanin erisemedigi) dosyalar icin altta "Google'dan sec" yedegi.
 */
export function DriveBrowser({
  open,
  onOpenChange,
  mode,
  mimeTypes,
  startFolderId,
  maxItems,
  title,
  onPicked,
  onGoogle,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  mode: "folder" | "files";
  mimeTypes?: string[];
  startFolderId?: string;
  maxItems?: number;
  title: string;
  onPicked: (items: PickedItem[]) => void;
  onGoogle: () => void;
}) {
  const t = useT();
  const [folderId, setFolderId] = useState<string | null>(startFolderId ?? null);
  const [query, setQuery] = useState("");
  const [submitted, setSubmitted] = useState("");
  const [data, setData] = useState<BrowseResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<Map<string, BrowseItem>>(new Map());
  // Sekme: Drive'im / Benimle paylasilanlar / Uygulama klasoru (baslangic klasoru verilmisse uygulama klasoru)
  const [scope, setScope] = useState<BrowseScope>(startFolderId ? "app" : "my");

  // Ayni klasor/arama/sekme icin tek istek: anahtar degismedikce yeniden yuklenmez (yeniden cizimler istek dongusu yapmaz).
  const lastKey = useRef("");
  const load = useCallback(
    async (fid: string | null, q: string, sc: BrowseScope) => {
      setLoading(true);
      setError(null);
      const r = await browseDriveAction({ folderId: fid, query: q, mode, mimeTypes, scope: sc });
      setLoading(false);
      if (!r.ok) return setError(r.error);
      setData(r.data);
    },
    [mode, mimeTypes],
  );

  useEffect(() => {
    if (!open) {
      lastKey.current = "";
      return;
    }
    const key = `${folderId ?? ""}|${submitted}|${scope}`;
    if (key === lastKey.current) return;
    lastKey.current = key;
    void load(folderId, submitted, scope);
  }, [open, folderId, submitted, scope, load]);

  const items = useMemo(() => data?.items ?? [], [data]);
  const folders = useMemo(() => items.filter((i) => i.isFolder), [items]);
  const files = useMemo(() => items.filter((i) => !i.isFolder), [items]);
  const limit = maxItems && maxItems > 0 ? maxItems : Infinity;

  function switchScope(sc: BrowseScope) {
    setQuery("");
    setSubmitted("");
    setFolderId(null);
    setScope(sc);
  }
  function enter(id: string) {
    setQuery("");
    setSubmitted("");
    setFolderId(id);
  }
  function toggle(item: BrowseItem) {
    setSelected((prev) => {
      const next = new Map(prev);
      if (next.has(item.id)) next.delete(item.id);
      else if (mode === "folder") return new Map([[item.id, item]]);
      else if (next.size < limit) next.set(item.id, item);
      return next;
    });
  }
  function confirm() {
    if (mode === "folder") {
      const picked = [...selected.values()][0] ?? (data?.folder ? { id: data.folder.id, name: data.folder.name, mimeType: "application/vnd.google-apps.folder" } : null);
      if (!picked) return;
      onPicked([{ id: picked.id, name: picked.name, mimeType: picked.mimeType }]);
    } else {
      onPicked([...selected.values()].map((i) => ({ id: i.id, name: i.name, mimeType: i.mimeType, ...(data?.folder ? { parentId: data.folder.id } : {}), ...(i.sizeBytes != null ? { sizeBytes: i.sizeBytes } : {}) })));
    }
    onOpenChange(false);
  }

  const card = (item: BrowseItem) => {
    const on = selected.has(item.id);
    const selectable = mode === "files" ? !item.isFolder : item.isFolder;
    return (
      <li key={item.id}>
        <button
          type="button"
          disabled={!item.isFolder && mode === "folder"}
          onClick={() => (item.isFolder && mode === "files" ? enter(item.id) : selectable ? toggle(item) : undefined)}
          onDoubleClick={() => item.isFolder && enter(item.id)}
          className={cn(
            "group flex w-full flex-col overflow-hidden rounded-xl border bg-card text-left transition-colors hover:border-primary/60",
            on && "border-primary ring-2 ring-primary/40",
            !item.isFolder && mode === "folder" && "cursor-default opacity-50 hover:border-border",
          )}
          title={item.name}
          data-testid="drive-item"
        >
          <span className="relative flex aspect-square items-center justify-center bg-muted/50">
            <Thumb item={item} />
            {selectable && (
              <span className={cn("absolute top-1.5 left-1.5 size-4 rounded border bg-background", on && "border-primary bg-primary")} aria-hidden>
                {on && <span className="block size-full text-center text-[10px] leading-4 text-primary-foreground">✓</span>}
              </span>
            )}
            {item.isFolder && mode === "folder" && (
              <span
                role="button"
                tabIndex={-1}
                onClick={(e) => (e.stopPropagation(), enter(item.id))}
                className="absolute right-1.5 bottom-1.5 rounded-md bg-background/90 px-1.5 py-0.5 text-[10px] opacity-0 shadow-sm group-hover:opacity-100"
              >
                {t("drv.open")}
              </span>
            )}
          </span>
          <span className="truncate px-2 py-1.5 text-xs">{item.name}</span>
        </button>
      </li>
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[88vh] flex-col gap-3 sm:max-w-4xl" data-testid="drive-browser">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>

        {data && !data.full && (
          <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-2 text-xs text-amber-700 dark:text-amber-400" data-testid="drive-reconnect">
            {t("drv.needFull")}{" "}
            <Link href="/account?drive=1#drive" className="font-medium underline">
              {t("drv.reconnect")}
            </Link>
          </p>
        )}
        {data?.full && (
          <div className="flex flex-wrap gap-1" role="tablist">
            {(["my", "shared", "app"] as const).map((sc) => (
              <button key={sc} type="button" role="tab" aria-selected={scope === sc} onClick={() => switchScope(sc)} className={cn("rounded-md px-3 py-1 text-xs font-medium", scope === sc ? "bg-primary text-primary-foreground" : "bg-muted/60 hover:bg-muted")} data-testid={`drive-tab-${sc}`}>
                {t(`drv.scope.${sc}`)}
              </button>
            ))}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <nav className="flex min-w-0 flex-1 flex-wrap items-center gap-0.5 text-sm" aria-label={t("drv.path")}>
            <button type="button" className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 hover:bg-muted" onClick={() => switchScope(scope)} title={t("drv.home")}>
              <Home className="size-3.5" />
            </button>
            {submitted ? (
              <span className="inline-flex items-center gap-0.5 text-muted-foreground">
                <ChevronRight className="size-3.5" /> {t("drv.searchResults", { q: submitted })}
              </span>
            ) : (
              (data?.path ?? []).map((p, i, arr) => (
                <span key={p.id} className="inline-flex min-w-0 items-center gap-0.5">
                  <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" />
                  <button type="button" className={cn("truncate rounded px-1.5 py-0.5 hover:bg-muted", i === arr.length - 1 && "font-medium")} onClick={() => enter(p.id)}>
                    {p.name}
                  </button>
                </span>
              ))
            )}
          </nav>
          <form
            className="relative"
            onSubmit={(e) => {
              e.preventDefault();
              setSubmitted(query.trim());
            }}
          >
            <Search className="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input className="h-8 w-56 pl-7" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("drv.search")} aria-label={t("drv.search")} />
            {query && (
              <button type="button" className="absolute top-1/2 right-1.5 -translate-y-1/2 text-muted-foreground" onClick={() => (setQuery(""), setSubmitted(""))} aria-label={t("drv.clear")}>
                <X className="size-3.5" />
              </button>
            )}
          </form>
        </div>

        <div className="min-h-64 flex-1 overflow-y-auto rounded-lg border bg-muted/20 p-3">
          {loading ? (
            <div className="flex h-56 items-center justify-center text-muted-foreground">
              <Loader2 className="animate-spin" />
            </div>
          ) : error ? (
            <p className="p-6 text-center text-sm text-destructive">{error}</p>
          ) : items.length === 0 ? (
            <div className="flex h-56 flex-col items-center justify-center gap-2 text-sm text-muted-foreground">
              <FolderOpen className="size-8" />
              {t("drv.empty")}
            </div>
          ) : (
            <div className="space-y-4">
              {folders.length > 0 && (
                <ul className="grid grid-cols-[repeat(auto-fill,minmax(7.5rem,1fr))] gap-2" data-testid="drive-folders">
                  {folders.map(card)}
                </ul>
              )}
              {files.length > 0 && <ul className="grid grid-cols-[repeat(auto-fill,minmax(7.5rem,1fr))] gap-2">{files.map(card)}</ul>}
              {data?.truncated && <p className="text-center text-xs text-muted-foreground">{t("drv.truncated")}</p>}
            </div>
          )}
        </div>

        <DialogFooter className="items-center gap-2 sm:justify-between">
          <Button type="button" variant="ghost" size="sm" onClick={onGoogle} data-testid="drive-google">
            {t("drv.google")}
          </Button>
          <div className="flex items-center gap-2">
            {mode === "files" && <span className="text-xs text-muted-foreground tabular-nums">{t("drv.selected", { count: selected.size })}</span>}
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {t("st.drive.cancel")}
            </Button>
            <Button type="button" onClick={confirm} disabled={mode === "files" ? selected.size === 0 : !(selected.size > 0 || data?.folder)} data-testid="drive-confirm">
              {mode === "folder" ? (selected.size > 0 ? t("drv.pickFolder") : t("drv.pickThisFolder")) : t("drv.pick")}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
