"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  ChevronRight,
  Folder,
  FolderPlus,
  Grid,
  List,
  Pencil,
  Plus,
  Star,
  Trash2,
  Undo2,
} from "lucide-react";
import { MotionButton } from "@/components/ui/MotionButton";

export type LibraryFolder = {
  id: string;
  parentId: string | null;
  name: string;
};

export type LibraryItem = {
  id: string;
  folderId: string | null;
  runId: string;
  kind: string;
  feature: string;
  name: string;
  subtitle: string;
  starred: boolean;
  source: string;
  metadata: Record<string, unknown>;
};

export type CatalogOption = {
  id: string;
  title: string;
  subtitle: string;
  feature: string;
};

export function LibraryBrowser({
  initialFolders,
  initialItems,
  isReadOnly,
  activeFolderId,
  catalog,
}: {
  initialFolders: LibraryFolder[];
  initialItems: LibraryItem[];
  isReadOnly: boolean;
  activeFolderId: string | null;
  catalog: CatalogOption[];
}) {
  const [folders, setFolders] = useState<LibraryFolder[]>(initialFolders);
  const [items, setItems] = useState<LibraryItem[]>(initialItems);
  const [view, setView] = useState<"grid" | "list">("grid");
  const [filter, setFilter] = useState("");
  const [newFolderName, setNewFolderName] = useState("");
  const [selectedRunId, setSelectedRunId] = useState(catalog[0]?.id ?? "");
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState("");
  const [undoItem, setUndoItem] = useState<LibraryItem | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const breadcrumbs = useMemo(() => {
    const chain: LibraryFolder[] = [];
    let current = folders.find((f) => f.id === activeFolderId) ?? null;
    while (current) {
      chain.unshift(current);
      current = folders.find((f) => f.id === current?.parentId) ?? null;
    }
    return chain;
  }, [folders, activeFolderId]);

  const childFolders = useMemo(
    () =>
      folders.filter(
        (f) =>
          (f.parentId ?? null) === activeFolderId &&
          f.name.toLowerCase().includes(filter.trim().toLowerCase()),
      ),
    [folders, activeFolderId, filter],
  );

  const visibleItems = useMemo(
    () =>
      items.filter((item) => {
        const matchesFolder = activeFolderId ? item.folderId === activeFolderId : true;
        const q = filter.trim().toLowerCase();
        const matchesText =
          !q ||
          item.name.toLowerCase().includes(q) ||
          item.subtitle.toLowerCase().includes(q);
        return matchesFolder && matchesText;
      }),
    [items, activeFolderId, filter],
  );

  function itemHref(item: LibraryItem): string {
    return `/app/${item.feature}/${item.runId}`;
  }

  async function createFolder(event: React.FormEvent): Promise<void> {
    event.preventDefault();
    const name = newFolderName.trim();
    if (!name || isReadOnly) {
      return;
    }
    const res = await fetch("/api/library", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        action: "create-folder",
        name,
        parentId: activeFolderId,
      }),
    });
    if (!res.ok) {
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      setNotice(body.error ?? "Could not create folder.");
      return;
    }
    const data = (await res.json()) as { folder: LibraryFolder };
    setFolders((prev) => [...prev, data.folder]);
    setNewFolderName("");
    setNotice(`Created folder "${data.folder.name}".`);
  }

  async function addSeededRun(): Promise<void> {
    if (!selectedRunId || isReadOnly) {
      return;
    }
    const res = await fetch("/api/library", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        action: "save-run",
        runId: selectedRunId,
        folderId: activeFolderId,
      }),
    });
    if (!res.ok) {
      return;
    }
    const data = (await res.json()) as { item: LibraryItem };
    setItems((prev) => [data.item, ...prev]);
    setNotice(`Saved "${data.item.name}" to library.`);
  }

  async function toggleStar(item: LibraryItem): Promise<void> {
    if (isReadOnly) {
      return;
    }
    const nextStar = !item.starred;
    setItems((prev) =>
      prev.map((entry) => (entry.id === item.id ? { ...entry, starred: nextStar } : entry)),
    );
    await fetch(`/api/library/${item.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ target: "item", starred: nextStar }),
    });
  }

  async function moveItem(itemId: string, folderId: string | null): Promise<void> {
    if (isReadOnly) {
      return;
    }
    setItems((prev) =>
      prev.map((entry) => (entry.id === itemId ? { ...entry, folderId } : entry)),
    );
    await fetch(`/api/library/${itemId}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ target: "item", folderId }),
    });
    setNotice("Moved item.");
  }

  async function commitRename(item: LibraryItem): Promise<void> {
    const trimmed = renameText.trim();
    setRenamingId(null);
    if (!trimmed || trimmed === item.name || isReadOnly) {
      return;
    }
    setItems((prev) =>
      prev.map((entry) => (entry.id === item.id ? { ...entry, name: trimmed } : entry)),
    );
    await fetch(`/api/library/${item.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ target: "item", name: trimmed }),
    });
  }

  async function deleteItem(item: LibraryItem): Promise<void> {
    if (isReadOnly) {
      return;
    }
    setItems((prev) => prev.filter((entry) => entry.id !== item.id));
    setUndoItem(item);
    await fetch(`/api/library/${item.id}?target=item`, { method: "DELETE" });
  }

  async function restoreDeleted(): Promise<void> {
    if (!undoItem || isReadOnly) {
      return;
    }
    const toRestore = undoItem;
    setUndoItem(null);
    const res = await fetch("/api/library", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "restore-item", item: toRestore }),
    });
    if (res.ok) {
      setItems((prev) => [toRestore, ...prev]);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--divider)] pb-4">
        <div>
          <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1 text-sm">
            <Link href="/app/library" className="font-medium text-[var(--accent)] hover:underline">
              Library
            </Link>
            {breadcrumbs.map((crumb) => (
              <span key={crumb.id} className="inline-flex items-center gap-1">
                <ChevronRight className="h-3.5 w-3.5 text-[var(--secondary)]" />
                <Link
                  href={`/app/library/${crumb.id}`}
                  className="font-medium text-[var(--text)] hover:underline"
                >
                  {crumb.name}
                </Link>
              </span>
            ))}
          </nav>
          <h1 className="mt-1 font-display text-2xl font-semibold text-[var(--text)]">
            {breadcrumbs[breadcrumbs.length - 1]?.name ?? "All saved runs"}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="search"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Filter runs and folders..."
            aria-label="Filter library"
            className="min-h-[40px] rounded-lg border border-[var(--divider)] bg-[var(--surface)] px-3 text-sm text-[var(--text)]"
          />
          <div className="inline-flex rounded-lg border border-[var(--divider)] bg-[var(--surface)] p-0.5">
            <button
              type="button"
              onClick={() => setView("grid")}
              aria-label="Grid view"
              aria-pressed={view === "grid"}
              className={`inline-flex h-9 w-9 items-center justify-center rounded-md cursor-pointer ${
                view === "grid" ? "bg-[var(--surface-2)] text-[var(--accent)]" : "text-[var(--secondary)]"
              }`}
            >
              <Grid className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setView("list")}
              aria-label="List view"
              aria-pressed={view === "list"}
              className={`inline-flex h-9 w-9 items-center justify-center rounded-md cursor-pointer ${
                view === "list" ? "bg-[var(--surface-2)] text-[var(--accent)]" : "text-[var(--secondary)]"
              }`}
            >
              <List className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {isReadOnly ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--divider)] bg-[var(--surface)] p-4 text-sm">
          <p className="text-[var(--secondary)]">
            The shared guest workspace is read-only and resets nightly.
          </p>
          <Link
            href="/sign-up"
            className="inline-flex min-h-[40px] items-center rounded-lg bg-[var(--accent)] px-3.5 text-sm font-medium text-[var(--accent-ink)] hover:bg-[var(--accent-hover)]"
          >
            Duplicate to my workspace
          </Link>
        </div>
      ) : (
        <div className="grid gap-3 rounded-xl border border-[var(--divider)] bg-[var(--surface)] p-4 md:grid-cols-2">
          <form onSubmit={createFolder} className="flex gap-2">
            <input
              type="text"
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              placeholder="New folder name..."
              aria-label="New folder name"
              className="min-h-[44px] flex-1 rounded-lg border border-[var(--divider)] bg-[var(--bg)] px-3 text-sm text-[var(--text)]"
            />
            <MotionButton type="submit" variant="secondary" icon={<FolderPlus className="h-4 w-4" />}>
              Folder
            </MotionButton>
          </form>

          <div className="flex gap-2">
            <select
              value={selectedRunId}
              onChange={(e) => setSelectedRunId(e.target.value)}
              aria-label="Select seeded run to save"
              className="min-h-[44px] flex-1 rounded-lg border border-[var(--divider)] bg-[var(--bg)] px-3 text-sm text-[var(--text)]"
            >
              {catalog.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.title}
                </option>
              ))}
            </select>
            <MotionButton onClick={addSeededRun} icon={<Plus className="h-4 w-4" />}>
              Save run
            </MotionButton>
          </div>
        </div>
      )}

      {undoItem ? (
        <div
          role="status"
          className="flex items-center justify-between rounded-lg border border-[var(--accent)] bg-[var(--surface)] px-4 py-3 text-sm"
        >
          <span>Removed &ldquo;{undoItem.name}&rdquo; from your library.</span>
          <button
            type="button"
            onClick={restoreDeleted}
            className="inline-flex items-center gap-1.5 font-medium text-[var(--accent)] hover:underline cursor-pointer"
          >
            <Undo2 className="h-4 w-4" />
            Undo
          </button>
        </div>
      ) : null}

      {notice ? (
        <p role="status" className="text-xs text-[var(--secondary)]">
          {notice}
        </p>
      ) : null}

      {childFolders.length > 0 ? (
        <section aria-label="Folders">
          <h2 className="text-sm font-medium text-[var(--secondary)]">Folders</h2>
          <div className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {childFolders.map((folder) => (
              <Link
                key={folder.id}
                href={`/app/library/${folder.id}`}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const itemId = e.dataTransfer.getData("text/plain");
                  if (itemId) {
                    moveItem(itemId, folder.id);
                  }
                }}
                className="flex min-h-[52px] items-center gap-3 rounded-xl border border-[var(--divider)] bg-[var(--surface)] px-4 py-3 text-sm font-medium text-[var(--text)] transition-colors hover:border-[var(--accent)]"
              >
                <Folder className="h-4 w-4 text-[var(--accent)]" />
                <span className="truncate">{folder.name}</span>
              </Link>
            ))}
          </div>
        </section>
      ) : null}

      <section aria-label="Saved items">
        <h2 className="text-sm font-medium text-[var(--secondary)]">
          Saved runs ({visibleItems.length})
        </h2>

        {visibleItems.length === 0 ? (
          <div className="mt-3 rounded-xl border border-dashed border-[var(--divider)] p-8 text-center text-sm text-[var(--secondary)]">
            No items match this view yet. Save a seeded run above or browse Recordings.
          </div>
        ) : view === "grid" ? (
          <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {visibleItems.map((item) => (
              <article
                key={item.id}
                draggable={!isReadOnly}
                onDragStart={(e) => e.dataTransfer.setData("text/plain", item.id)}
                className="flex flex-col justify-between rounded-xl border border-[var(--divider)] bg-[var(--surface)] p-4"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <span className="rounded bg-[var(--surface-2)] px-2 py-0.5 font-mono text-xs text-[var(--secondary)]">
                      {item.kind}
                    </span>
                    <button
                      type="button"
                      onClick={() => toggleStar(item)}
                      disabled={isReadOnly}
                      aria-label={item.starred ? `Unstar ${item.name}` : `Star ${item.name}`}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[var(--secondary)] hover:bg-[var(--surface-2)] disabled:opacity-50 cursor-pointer"
                    >
                      <Star
                        className="h-4 w-4"
                        fill={item.starred ? "var(--accent)" : "none"}
                        color={item.starred ? "var(--accent)" : "currentColor"}
                      />
                    </button>
                  </div>

                  {renamingId === item.id ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        commitRename(item);
                      }}
                      className="mt-2"
                    >
                      <input
                        type="text"
                        autoFocus
                        value={renameText}
                        onChange={(e) => setRenameText(e.target.value)}
                        onBlur={() => commitRename(item)}
                        className="w-full rounded border border-[var(--accent)] bg-[var(--bg)] px-2 py-1 text-sm text-[var(--text)]"
                      />
                    </form>
                  ) : (
                    <Link
                      href={itemHref(item)}
                      className="mt-2 block font-display text-base font-semibold text-[var(--text)] hover:text-[var(--accent)]"
                    >
                      {item.name}
                    </Link>
                  )}
                  <p className="mt-1 text-xs text-[var(--secondary)]">{item.subtitle}</p>
                </div>

                {!isReadOnly ? (
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--divider)] pt-3">
                    <select
                      aria-label={`Move ${item.name} to folder`}
                      value={item.folderId ?? ""}
                      onChange={(e) => moveItem(item.id, e.target.value || null)}
                      className="max-w-[140px] rounded border border-[var(--divider)] bg-[var(--bg)] px-2 py-1 text-xs text-[var(--text)]"
                    >
                      <option value="">Root</option>
                      {folders.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.name}
                        </option>
                      ))}
                    </select>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setRenamingId(item.id);
                          setRenameText(item.name);
                        }}
                        aria-label={`Rename ${item.name}`}
                        className="inline-flex h-8 w-8 items-center justify-center rounded text-[var(--secondary)] hover:bg-[var(--surface-2)] cursor-pointer"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteItem(item)}
                        aria-label={`Remove ${item.name}`}
                        className="inline-flex h-8 w-8 items-center justify-center rounded text-[var(--secondary)] hover:bg-[var(--surface-2)] hover:text-[var(--danger)] cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ) : null}
              </article>
            ))}
          </div>
        ) : (
          <div className="mt-3 overflow-x-auto rounded-xl border border-[var(--divider)] bg-[var(--surface)]">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[var(--divider)] text-xs text-[var(--secondary)]">
                <tr>
                  <th className="px-4 py-3">Name</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Source</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--divider)]">
                {visibleItems.map((item) => (
                  <tr key={item.id} className="hover:bg-[var(--surface-2)]/50">
                    <td className="px-4 py-3">
                      <Link
                        href={itemHref(item)}
                        className="font-medium text-[var(--text)] hover:text-[var(--accent)]"
                      >
                        {item.name}
                      </Link>
                      <p className="text-xs text-[var(--secondary)]">{item.subtitle}</p>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-[var(--secondary)]">
                      {item.kind}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-[var(--secondary)]">
                      {item.source}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => toggleStar(item)}
                        disabled={isReadOnly}
                        aria-label={item.starred ? `Unstar ${item.name}` : `Star ${item.name}`}
                        className="inline-flex h-8 w-8 items-center justify-center rounded text-[var(--secondary)] hover:bg-[var(--surface-2)] disabled:opacity-50 cursor-pointer"
                      >
                        <Star
                          className="h-4 w-4"
                          fill={item.starred ? "var(--accent)" : "none"}
                          color={item.starred ? "var(--accent)" : "currentColor"}
                        />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
