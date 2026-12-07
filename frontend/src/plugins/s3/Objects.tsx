import { useRef, useState, type DragEvent } from "react";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import ButtonDropdown from "@cloudscape-design/components/button-dropdown";
import FormField from "@cloudscape-design/components/form-field";
import Header from "@cloudscape-design/components/header";
import Icon from "@cloudscape-design/components/icon";
import Input from "@cloudscape-design/components/input";
import Modal from "@cloudscape-design/components/modal";
import Pagination from "@cloudscape-design/components/pagination";
import ProgressBar from "@cloudscape-design/components/progress-bar";
import SpaceBetween from "@cloudscape-design/components/space-between";
import Table from "@cloudscape-design/components/table";
import TextFilter from "@cloudscape-design/components/text-filter";
import { useCollection } from "@cloudscape-design/collection-hooks";
import { api, linkUrl } from "../../api";
import { ErrorAlert } from "../../components/Alerts";
import { RLink } from "../../components/RLink";
import { DeleteModal } from "../../generic/DeleteModal";
import { useLoader } from "../../generic/hooks";
import { useApp } from "../../state";
import { bucketHref, copyText, formatBytes, formatDate, objectHref, s3Uri } from "./common";

interface Row {
  key: string; // full key or prefix
  name: string; // last path part
  folder: boolean;
  size?: number;
  modified?: string;
  storageClass?: string;
}

interface ListResult {
  Contents?: { Key: string; Size?: number; LastModified?: string; StorageClass?: string }[];
  CommonPrefixes?: { Prefix: string }[];
}

/** Collect files from a drop, including folders (as relative paths). */
async function droppedFiles(e: DragEvent): Promise<{ file: File; path: string }[]> {
  const out: { file: File; path: string }[] = [];
  type Entry = { isFile: boolean; isDirectory: boolean; name: string; fullPath: string; file?: (cb: (f: File) => void, err: (e: unknown) => void) => void; createReader?: () => { readEntries: (cb: (e: Entry[]) => void, err: (e: unknown) => void) => void } };
  const walk = async (entry: Entry): Promise<void> => {
    if (entry.isFile && entry.file) {
      const f = await new Promise<File>((res, rej) => entry.file!(res, rej));
      out.push({ file: f, path: entry.fullPath.replace(/^\//, "") });
    } else if (entry.isDirectory && entry.createReader) {
      const reader = entry.createReader();
      for (;;) {
        const batch = await new Promise<Entry[]>((res, rej) => reader.readEntries(res, rej));
        if (!batch.length) break;
        for (const c of batch) await walk(c);
      }
    }
  };
  const entries = [...e.dataTransfer.items].map((i) => (i as DataTransferItem & { webkitGetAsEntry?: () => Entry | null }).webkitGetAsEntry?.() ?? null);
  if (entries.some(Boolean)) {
    for (const en of entries) if (en) await walk(en);
  } else {
    for (const f of e.dataTransfer.files) out.push({ file: f, path: f.name });
  }
  return out;
}

export function ObjectsTab({ bucket, prefix }: { bucket: string; prefix: string }) {
  const { flash } = useApp();
  const fileInput = useRef<HTMLInputElement>(null);
  const dirInput = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);
  const [uploading, setUploading] = useState<{ done: number; total: number } | null>(null);
  const [folderModal, setFolderModal] = useState(false);
  const [folderName, setFolderName] = useState("");
  const [delModal, setDelModal] = useState(false);

  const { data, error, loading, reload } = useLoader(async () => {
    const r = await api.invoke<ListResult>("s3", "ListObjectsV2", { Bucket: bucket, Prefix: prefix, Delimiter: "/" }, { paginate: true, maxItems: 5000 });
    const rows: Row[] = [
      ...(r.CommonPrefixes ?? []).map((p) => ({ key: p.Prefix, name: p.Prefix.slice(prefix.length), folder: true })),
      ...(r.Contents ?? [])
        .filter((o) => o.Key !== prefix) // the folder marker itself
        .map((o) => ({ key: o.Key, name: o.Key.slice(prefix.length), folder: false, size: o.Size, modified: o.LastModified, storageClass: o.StorageClass })),
    ];
    return rows;
  }, [bucket, prefix]);

  const { items, collectionProps, filterProps, paginationProps, filteredItemsCount, actions } = useCollection(data ?? [], {
    filtering: { empty: "No objects", noMatch: "No objects match the filter" },
    pagination: { pageSize: 50 },
    sorting: {},
    selection: { trackBy: "key" },
  });
  const selected = (collectionProps.selectedItems ?? []) as Row[];
  const single = selected.length === 1 ? selected[0] : null;

  const upload = async (files: { file: File; path: string }[]) => {
    if (!files.length) return;
    setUploading({ done: 0, total: files.length });
    let done = 0;
    try {
      // a few files per request keeps progress meaningful without many round trips
      for (let i = 0; i < files.length; i += 5) {
        const form = new FormData();
        form.set("bucket", bucket);
        form.set("prefix", prefix);
        for (const f of files.slice(i, i + 5)) form.append("files", f.file, f.path);
        await api.upload("/api/plugins/s3/upload", form);
        done += Math.min(5, files.length - i);
        setUploading({ done, total: files.length });
      }
      flash({ type: "success", content: `Uploaded ${files.length} file${files.length > 1 ? "s" : ""} to ${s3Uri(bucket, prefix)}.` });
    } catch (e) {
      flash({ type: "error", header: "Upload failed", content: `${done} of ${files.length} uploaded. ${(e as Error).message}` });
    } finally {
      setUploading(null);
      reload();
    }
  };

  const createFolder = async () => {
    const n = folderName.replace(/\/+$/, "");
    if (!n || n.includes("/")) return;
    try {
      await api.invoke("s3", "PutObject", { Bucket: bucket, Key: `${prefix}${n}/` });
      flash({ type: "success", content: `Created folder "${n}".` });
      setFolderModal(false);
      setFolderName("");
      reload();
    } catch (e) {
      flash({ type: "error", header: "Create folder failed", content: (e as Error).message });
    }
  };

  const del = async () => {
    const files = selected.filter((s) => !s.folder);
    const errors: string[] = [];
    let count = 0;
    for (let i = 0; i < files.length; i += 1000) {
      const r = await api.invoke<{ Errors?: { Key: string; Message: string }[] }>("s3", "DeleteObjects", {
        Bucket: bucket,
        Delete: { Objects: files.slice(i, i + 1000).map((f) => ({ Key: f.key })), Quiet: true },
      });
      errors.push(...(r.Errors ?? []).map((x) => `${x.Key}: ${x.Message}`));
      count += Math.min(1000, files.length - i) - (r.Errors?.length ?? 0);
    }
    for (const f of selected.filter((s) => s.folder)) {
      const r = await api.post<{ deleted: number; errors: string[] }>("/api/plugins/s3/delete-prefix", { bucket, prefix: f.key });
      count += r.deleted;
      errors.push(...r.errors);
    }
    if (errors.length) throw new Error(`Deleted ${count}; failed: ${errors.slice(0, 5).join("; ")}`);
    flash({ type: "success", content: `Deleted ${count} object${count === 1 ? "" : "s"}.` });
    setDelModal(false);
    actions.setSelectedItems([]);
    reload();
  };

  const onAction = async (id: string) => {
    if (id === "download" && single && !single.folder) window.location.assign(linkUrl("/api/plugins/s3/download", { bucket, key: single.key }));
    if (id === "copy-uri" && single) flash({ type: (await copyText(s3Uri(bucket, single.key))) ? "success" : "info", content: `S3 URI: ${s3Uri(bucket, single.key)}` });
    if (id === "delete") setDelModal(true);
  };

  return (
    <div
      className={drag ? "cd-dropzone cd-dropzone-active" : "cd-dropzone"}
      onDragOver={(e) => {
        if ([...e.dataTransfer.types].includes("Files")) {
          e.preventDefault();
          setDrag(true);
        }
      }}
      onDragLeave={(e) => e.currentTarget === e.target && setDrag(false)}
      onDrop={async (e) => {
        e.preventDefault();
        setDrag(false);
        upload(await droppedFiles(e));
      }}
      data-testid="object-dropzone"
    >
      <input
        ref={fileInput}
        type="file"
        multiple
        hidden
        data-testid="upload-input"
        onChange={(e) => {
          const fs = [...(e.target.files ?? [])].map((f) => ({ file: f, path: f.name }));
          e.target.value = "";
          upload(fs);
        }}
      />
      <input
        ref={dirInput}
        type="file"
        multiple
        hidden
        {...({ webkitdirectory: "" } as object)}
        onChange={(e) => {
          const fs = [...(e.target.files ?? [])].map((f) => ({ file: f, path: f.webkitRelativePath || f.name }));
          e.target.value = "";
          upload(fs);
        }}
      />
      <SpaceBetween size="m">
        {error ? <ErrorAlert error={error} onRetry={reload} /> : null}
        {uploading && (
          <ProgressBar value={(uploading.done / uploading.total) * 100} label="Uploading" description={`${uploading.done} of ${uploading.total} files`} />
        )}
        <Table
          {...collectionProps}
          items={items}
          loading={loading}
          loadingText="Loading objects"
          selectionType="multi"
          trackBy="key"
          data-testid="object-table"
          header={
            <Header
              counter={data ? `(${data.length})` : undefined}
              description="Drag and drop files or folders here to upload them to this location."
              actions={
                <SpaceBetween direction="horizontal" size="xs">
                  <Button iconName="refresh" ariaLabel="Refresh" onClick={reload} />
                  <ButtonDropdown
                    disabled={!selected.length}
                    onItemClick={(e) => onAction(e.detail.id)}
                    data-testid="object-actions"
                    items={[
                      { id: "download", text: "Download", disabled: !single || single.folder },
                      { id: "copy-uri", text: "Copy S3 URI", disabled: !single },
                      { id: "delete", text: "Delete" },
                    ]}
                  >
                    Actions
                  </ButtonDropdown>
                  <Button onClick={() => setFolderModal(true)} data-testid="create-folder">
                    Create folder
                  </Button>
                  <ButtonDropdown
                    variant="primary"
                    mainAction={{ text: "Upload", onClick: () => fileInput.current?.click() }}
                    items={[{ id: "folder", text: "Upload folder" }]}
                    onItemClick={() => dirInput.current?.click()}
                    data-testid="upload"
                  />
                </SpaceBetween>
              }
            >
              Objects
            </Header>
          }
          filter={<TextFilter {...filterProps} filteringPlaceholder="Find objects by name in this folder" countText={`${filteredItemsCount} matches`} />}
          pagination={<Pagination {...paginationProps} />}
          empty={
            <Box textAlign="center" color="inherit" padding="l">
              <b>No objects</b>
              <Box color="inherit" variant="p">
                Upload files or drop them here.
              </Box>
            </Box>
          }
          columnDefinitions={[
            {
              id: "name",
              header: "Name",
              sortingField: "name",
              cell: (r) =>
                r.folder ? (
                  <RLink to={bucketHref(bucket, r.key)} data-testid="folder-link">
                    <Icon name="folder" /> {r.name}
                  </RLink>
                ) : (
                  <RLink to={objectHref(bucket, r.key)} data-testid="object-link">
                    {r.name}
                  </RLink>
                ),
            },
            { id: "type", header: "Type", cell: (r) => (r.folder ? "Folder" : (r.name.includes(".") ? r.name.split(".").pop() : "-")) },
            { id: "modified", header: "Last modified", sortingField: "modified", cell: (r) => (r.folder ? "-" : formatDate(r.modified)) },
            { id: "size", header: "Size", sortingField: "size", cell: (r) => (r.folder ? "-" : formatBytes(r.size)) },
            { id: "class", header: "Storage class", cell: (r) => (r.folder ? "-" : (r.storageClass ?? "STANDARD")) },
          ]}
        />
      </SpaceBetween>
      <Modal
        visible={folderModal}
        onDismiss={() => setFolderModal(false)}
        header="Create folder"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setFolderModal(false)}>
                Cancel
              </Button>
              <Button variant="primary" onClick={createFolder} disabled={!folderName || folderName.replace(/\/+$/, "").includes("/")} data-testid="confirm-folder">
                Create folder
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        <FormField label="Folder name" constraintText={`Created in ${s3Uri(bucket, prefix)}. Must not contain "/".`}>
          <Input value={folderName} onChange={(e) => setFolderName(e.detail.value)} onKeyDown={(e) => e.detail.key === "Enter" && createFolder()} data-testid="folder-name" />
        </FormField>
      </Modal>
      <DeleteModal
        visible={delModal}
        noun="Object"
        names={selected.map((s) => s.key)}
        confirmPhrase="permanently delete"
        warning={selected.some((s) => s.folder) ? "Deleting a folder deletes every object in it." : undefined}
        onCancel={() => setDelModal(false)}
        onConfirm={del}
      />
    </div>
  );
}
