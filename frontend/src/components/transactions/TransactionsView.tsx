"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import {
  ArrowDownRight,
  ArrowUpRight,
  CircleDollarSign,
  Paperclip,
  Pencil,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import { flowTypeLabels, flowTypeStyles } from "@/constants/transaction";
import { useCatalogs } from "@/hooks/useCatalogs";
import { useListPage } from "@/hooks/useListPage";
import { useProjects } from "@/hooks/useProjects";
import {
  useCreateTransaction,
  useDeleteTransaction,
  useTransactions,
  useUpdateTransaction,
} from "@/hooks/useTransactions";
import { formatCurrency, formatDate, todayIso } from "@/lib/format";
import { transactionService } from "@/services/transaction.service";
import type { FlowType } from "@/types/catalog";
import type { ProjectWithSummary } from "@/types/project";
import type { TransactionInput, TransactionWithNames } from "@/types/transaction";
import { Badge } from "@/components/ui/badge";
import { Button, buttonClassName } from "@/components/ui/button";
import { CatalogSelect } from "@/components/ui/catalog-select";
import { Card } from "@/components/ui/card";
import { EmptyState, ErrorState, TableSkeleton } from "@/components/ui/feedback";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { ConfirmModal, Modal } from "@/components/ui/modal";
import { PageHeader } from "@/components/ui/page-header";
import { Pagination } from "@/components/ui/pagination";
import { StatCard } from "@/components/ui/stat-card";
import { transactionFormSchema, type TransactionFormValues } from "@/validators/transaction";

function isImageFileName(name: string | null | undefined): boolean {
  return Boolean(name && /\.(jpe?g|png|webp)$/i.test(name));
}

interface FilterState {
  projectId: string;
  type: FlowType | "";
  catalogId: string;
  from: string;
  to: string;
  sortBy: "transactionDate" | "amount" | "description" | "createdAt";
  sortOrder: "asc" | "desc";
}

function TransactionFormModal({
  transaction,
  projects,
  initialProjectId,
  onClose,
}: {
  transaction: TransactionWithNames | null;
  projects: ProjectWithSummary[];
  initialProjectId: string;
  onClose: () => void;
}) {
  const create = useCreateTransaction();
  const update = useUpdateTransaction(transaction?.id ?? "");
  const {
    register,
    handleSubmit,
    control,
    setValue,
    getValues,
    formState: { errors, isSubmitting },
  } = useForm<TransactionFormValues>({
    resolver: zodResolver(transactionFormSchema),
    defaultValues: {
      projectId: transaction?.projectId ?? initialProjectId,
      type: transaction?.type ?? "INCOME",
      catalogId: transaction?.catalogId ?? "",
      transactionDate: transaction?.transactionDate ?? todayIso(),
      amount: transaction?.amount ?? "",
      description: transaction?.description ?? "",
      attachments: [],
      clearAttachment: false,
    },
  });

  const projectId = useWatch({ control, name: "projectId" });
  const type = useWatch({ control, name: "type" });
  const catalogId = useWatch({ control, name: "catalogId" });
  const clearAttachment = useWatch({ control, name: "clearAttachment" });
  const selectedFiles = useWatch({ control, name: "attachments" }) ?? [];
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const previewUrlRef = useRef<string | null>(null);
  const catalogQuery = useCatalogs(projectId, { type, status: "ACTIVE", limit: 100 });
  const previousContext = useRef({ projectId, type });

  useEffect(
    () => () => {
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    },
    [],
  );

  const handleAttachmentChange = (fileList: FileList | null) => {
    const files = Array.from(fileList ?? []);
    setValue("attachments", files, { shouldValidate: true });
    if (files.length) setValue("clearAttachment", false);

    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
    const imageFile = files.find((file) => file.type.startsWith("image/"));
    if (imageFile) {
      const url = URL.createObjectURL(imageFile);
      previewUrlRef.current = url;
      setPreviewUrl(url);
    } else {
      setPreviewUrl(null);
    }
  };

  const removeSelectedFile = (index: number) => {
    setValue(
      "attachments",
      selectedFiles.filter((_file, fileIndex) => fileIndex !== index),
      { shouldValidate: true },
    );
  };

  const savedAttachment = transaction?.attachments.find((attachment) =>
    isImageFileName(attachment.fileName),
  );
  const savedPreviewUrl =
    transaction?.hasAttachment &&
    !clearAttachment &&
    selectedFiles.length === 0 &&
    (savedAttachment || transaction.attachmentPath)
      ? transactionService.attachmentUrl(
          transaction.id,
          savedAttachment?.legacy ? undefined : savedAttachment?.id,
        )
      : null;
  const previewSrc = previewUrl ?? savedPreviewUrl;

  useEffect(() => {
    // Clear the catalog on EVERY project/type change, including A -> B -> A.
    if (
      previousContext.current.projectId !== projectId ||
      previousContext.current.type !== type
    ) {
      setValue("catalogId", "");
    }
    previousContext.current = { projectId, type };
  }, [projectId, type, setValue]);

  useEffect(() => {
    // Projects may arrive after the modal is opened.
    if (!getValues("projectId") && initialProjectId) {
      setValue("projectId", initialProjectId, { shouldValidate: true });
    }
  }, [initialProjectId, getValues, setValue]);

  const catalogs: { id: string; name: string }[] = catalogQuery.data?.items ?? [];
  const options =
    transaction?.catalogId &&
    transaction.catalogName &&
    !catalogs.some((item) => item.id === transaction.catalogId)
      ? [{ id: transaction.catalogId, name: transaction.catalogName }, ...catalogs]
      : catalogs;
  const selectedCatalogName =
    catalogs.find((item) => item.id === catalogId)?.name ??
    (transaction?.catalogId === catalogId ? (transaction.catalogName ?? undefined) : undefined);
  const autoFilledName = useRef<string | null>(null);

  useEffect(() => {
    if (!catalogId || !selectedCatalogName) return;
    const current = getValues("description").trim();
    if (!current || current === autoFilledName.current) {
      setValue("description", selectedCatalogName, {
        shouldValidate: true,
        shouldDirty: true,
      });
    }
    autoFilledName.current = selectedCatalogName;
  }, [catalogId, selectedCatalogName, getValues, setValue]);

  const busy = isSubmitting || create.isPending || update.isPending;
  const submit = handleSubmit(async (values) => {
    if (
      values.catalogId &&
      catalogQuery.data &&
      !options.some((item) => item.id === values.catalogId)
    ) {
      toast.error("Pilih katalog aktif yang sesuai dengan jenis transaksi.");
      return;
    }
    const payload: TransactionInput = {
      projectId: values.projectId,
      type: values.type,
      catalogId: values.catalogId || null,
      transactionDate: values.transactionDate,
      amount: values.amount.trim(),
      description: values.description.trim(),
      ...(transaction && values.clearAttachment ? { clearAttachment: true as const } : {}),
    };
    try {
      if (transaction) await update.mutateAsync({ input: payload, files: values.attachments });
      else await create.mutateAsync({ input: payload, files: values.attachments });
      onClose();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Gagal menyimpan transaksi.");
    }
  });

  return (
    <Modal
      open
      title={transaction ? "Ubah Transaksi" : "Tambah Transaksi"}
      onClose={busy ? () => undefined : onClose}
      className="max-w-2xl"
    >
      <form onSubmit={submit} noValidate className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Proyek" required error={errors.projectId?.message}>
            <Select {...register("projectId")} disabled={busy}>
              <option value="">Pilih proyek</option>
              {projects.map((project) => (
                <option
                  key={project.id}
                  value={project.id}
                  disabled={project.status === "ARCHIVED" && project.id !== transaction?.projectId}
                >
                  {project.name}
                  {project.status === "ARCHIVED" ? " (arsip)" : ""}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Jenis" required error={errors.type?.message}>
            <Select {...register("type")} disabled={busy}>
              <option value="INCOME">Pemasukan</option>
              <option value="EXPENSE">Pengeluaran</option>
            </Select>
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Katalog (opsional)"
            error={errors.catalogId?.message}
            hint={
              projectId && options.length === 0
                ? "Belum ada katalog aktif untuk proyek dan jenis ini."
                : undefined
            }
          >
            <Controller
              control={control}
              name="catalogId"
              render={({ field }) => (
                <Select
                  value={field.value}
                  onChange={field.onChange}
                  onBlur={field.onBlur}
                  name={field.name}
                  disabled={busy || !projectId}
                  aria-label="Katalog (opsional)"
                >
                  <option value="">Tanpa katalog</option>
                  {options.map((option) => (
                    <option key={option.id} value={option.id}>
                      {option.name}
                    </option>
                  ))}
                </Select>
              )}
            />
          </Field>
          <Field label="Tanggal" required error={errors.transactionDate?.message}>
            <Input type="date" {...register("transactionDate")} disabled={busy} />
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Jumlah (Rp)" required error={errors.amount?.message} hint="Maksimal 2 angka desimal">
            <Input
              {...register("amount")}
              inputMode="decimal"
              placeholder="0.00"
              disabled={busy}
              className="text-right tabular-nums"
            />
          </Field>
          <Field
            label="Lampiran"
            group
            error={errors.attachments?.message}
            hint="JPG, PNG, WEBP, atau PDF · pilih 2 file atau lebih · maksimal 5 MB per file"
          >
            <div className="flex flex-wrap items-center gap-2">
              <input
                id="transaction-attachment"
                type="file"
                multiple
                accept="image/jpeg,image/png,image/webp,application/pdf"
                disabled={busy}
                onChange={(event) => {
                  handleAttachmentChange(event.target.files);
                  // Clearing lets the same file be selected again after removal.
                  event.target.value = "";
                }}
                aria-label="Pilih file lampiran"
                className="min-w-[180px] flex-1 rounded-xl border border-border-pink bg-light-pink px-3 py-2 text-xs text-muted file:mr-3 file:rounded-lg file:border-0 file:bg-blush file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-primary-deep"
              />
              {transaction?.hasAttachment && !clearAttachment && selectedFiles.length === 0 && (
                <label className="flex items-center gap-2 text-xs text-muted">
                  <input
                    type="checkbox"
                    disabled={busy}
                    {...register("clearAttachment")}
                    className="accent-primary"
                  />
                  Hapus semua lampiran lama
                </label>
              )}
            </div>
            {selectedFiles.length > 0 && (
              <ul className="mt-2 space-y-1">
                {selectedFiles.map((file, index) => (
                  <li
                    key={`${file.name}-${file.lastModified}`}
                    className="flex items-center justify-between gap-2 rounded-lg bg-light-pink px-3 py-2 text-xs"
                  >
                    <span className="truncate text-ink">{file.name}</span>
                    <button
                      type="button"
                      onClick={() => removeSelectedFile(index)}
                      className="shrink-0 text-expense hover:underline"
                      disabled={busy}
                    >
                      Hapus
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {transaction?.hasAttachment && !clearAttachment && selectedFiles.length === 0 && (
              <div className="mt-2 flex flex-wrap gap-2">
                {transaction.attachments.map((attachment) => (
                  <a
                    key={attachment.id}
                    href={transactionService.attachmentUrl(
                      transaction.id,
                      attachment.legacy ? undefined : attachment.id,
                    )}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg bg-light-pink px-3 py-2 text-xs text-primary hover:bg-blush"
                  >
                    <Paperclip className="h-3.5 w-3.5" />
                    <span className="max-w-40 truncate">{attachment.fileName}</span>
                  </a>
                ))}
              </div>
            )}
            {previewSrc && (
              <a
                href={previewSrc}
                target="_blank"
                rel="noreferrer"
                className="mt-3 flex items-center gap-3 rounded-xl border border-border-pink bg-light-pink/60 p-2 transition hover:bg-blush/60"
                aria-label="Buka pratinjau lampiran"
              >
                <span className="relative h-16 w-16 shrink-0 overflow-hidden rounded-lg bg-blush">
                  <Image
                    src={previewSrc}
                    alt="Pratinjau lampiran transaksi"
                    fill
                    sizes="64px"
                    unoptimized
                    className="object-cover"
                  />
                </span>
                <span className="min-w-0 text-xs">
                  <span className="block font-semibold text-ink">
                    {previewUrl ? "Pratinjau lampiran baru" : "Pratinjau lampiran tersimpan"}
                  </span>
                  <span className="block text-muted">Klik untuk membuka ukuran penuh.</span>
                </span>
              </a>
            )}
          </Field>
        </div>
        <Field
          label="Keterangan"
          required
          error={errors.description?.message}
          hint="Otomatis terisi dari katalog yang dipilih, tetap bisa diedit."
        >
          <Textarea
            {...register("description")}
            placeholder="Contoh: Pembelian Pasir"
            disabled={busy}
          />
        </Field>
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="ghost" onClick={onClose} disabled={busy}>
            Batal
          </Button>
          <Button type="submit" loading={busy}>
            {transaction ? "Simpan Perubahan" : "Tambah Transaksi"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export function TransactionsView() {
  const searchParams = useSearchParams();
  const [filters, setFilters] = useState<FilterState>({
    projectId: searchParams.get("projectId") ?? "",
    type: "",
    catalogId: "",
    from: "",
    to: "",
    sortBy: "transactionDate",
    sortOrder: "desc",
  });
  const [search, setSearch] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<TransactionWithNames | null>(null);
  const [pendingDelete, setPendingDelete] = useState<TransactionWithNames | null>(null);
  const [debouncedSearch, setDebouncedSearch] = useState(search);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(timer);
  }, [search]);

  const filterKey = [
    debouncedSearch,
    filters.projectId,
    filters.catalogId,
    filters.type,
    filters.from,
    filters.to,
    filters.sortBy,
    filters.sortOrder,
  ].join("|");
  const { page, setPage, clampTo } = useListPage(filterKey);

  const projectsQuery = useProjects({ limit: 100 });
  const catalogQuery = useCatalogs(filters.projectId, {
    type: filters.type || undefined,
    status: "ACTIVE",
    limit: 100,
  });
  const invalidRange = Boolean(filters.from && filters.to && filters.to < filters.from);
  const query = useTransactions({
    page,
    limit: 10,
    search: debouncedSearch || undefined,
    projectId: filters.projectId || undefined,
    catalogId: filters.catalogId || undefined,
    type: filters.type || undefined,
    from: filters.from || undefined,
    to: filters.to || undefined,
    sortBy: filters.sortBy,
    sortOrder: filters.sortOrder,
  }, !invalidRange);
  const remove = useDeleteTransaction();

  const projects = projectsQuery.data?.items ?? [];
  const transactions = query.data?.items ?? [];
  const summary = query.data?.meta.summary;
  const meta = query.data?.meta;
  const selectedProjectArchived =
    projects.find((project) => project.id === filters.projectId)?.status === "ARCHIVED";
  const isReadOnly = (transaction: TransactionWithNames) =>
    projects.find((project) => project.id === transaction.projectId)?.status === "ARCHIVED";

  const currentPage = clampTo(meta?.totalPages);

  const updateFilter = <K extends keyof FilterState>(key: K, value: FilterState[K]) => {
    setFilters((current) => ({ ...current, [key]: value }));
  };

  const openCreate = () => {
    setEditing(null);
    setFormOpen(true);
  };

  return (
    <>
      <PageHeader
        eyebrow="Financial Management"
        title="Transactions"
        description="Catat seluruh pemasukan dan pengeluaran proyek. Katalog bersifat opsional dan menyesuaikan proyek serta jenis transaksi."
        actions={
          <>
            <Link href="/projects" className={buttonClassName({ variant: "ghost", size: "sm" })}>
              Lihat Proyek
            </Link>
            <Button size="sm" onClick={openCreate} disabled={selectedProjectArchived}>
              <Plus className="h-4 w-4" />
              Tambah Transaksi
            </Button>
          </>
        }
      />

      {selectedProjectArchived && (
        <Card className="mb-5 border-warning/40 bg-[#fffaf0] p-4 text-sm text-mauve">
          Proyek yang dipilih berstatus arsip dan bersifat read-only untuk transaksi.
        </Card>
      )}

      <div className="mb-5 grid gap-4 sm:grid-cols-3">
        <StatCard
          label="Total Pemasukan (filter)"
          value={formatCurrency(summary?.totalIncome ?? "0")}
          icon={ArrowUpRight}
          tone="income"
        />
        <StatCard
          label="Total Pengeluaran (filter)"
          value={formatCurrency(summary?.totalExpense ?? "0")}
          icon={ArrowDownRight}
          tone="expense"
        />
        <StatCard
          label="Saldo (filter)"
          value={formatCurrency(summary?.balance ?? "0")}
          icon={CircleDollarSign}
          tone="balance"
        />
      </div>

      <Card className="mb-5 p-4">
        <div className="grid gap-3 md:grid-cols-4">
          <div className="relative md:col-span-2">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Cari keterangan, proyek, atau katalog…"
              className="pl-9"
              aria-label="Cari transaksi"
            />
          </div>
          <Select
            value={filters.projectId}
            onChange={(event) => {
              updateFilter("projectId", event.target.value);
              updateFilter("catalogId", "");
            }}
            aria-label="Filter proyek"
          >
            <option value="">Semua proyek</option>
            {projects.map((project) => (
              <option key={project.id} value={project.id}>
                {project.name}
              </option>
            ))}
          </Select>
          <Select
            value={filters.type}
            onChange={(event) => {
              updateFilter("type", event.target.value as FlowType | "");
              updateFilter("catalogId", "");
            }}
            aria-label="Filter jenis"
          >
            <option value="">Semua jenis</option>
            <option value="INCOME">Pemasukan</option>
            <option value="EXPENSE">Pengeluaran</option>
          </Select>
          <CatalogSelect
            value={filters.catalogId}
            onChange={(value) => updateFilter("catalogId", value)}
            disabled={!filters.projectId}
            options={catalogQuery.data?.items ?? []}
            emptyLabel="Semua katalog"
            ariaLabel="Filter katalog"
          />
          <Input
            type="date"
            value={filters.from}
            onChange={(event) => updateFilter("from", event.target.value)}
            aria-label="Tanggal mulai"
          />
          <Input
            type="date"
            value={filters.to}
            onChange={(event) => updateFilter("to", event.target.value)}
            aria-label="Tanggal akhir"
          />
          <Select
            value={filters.sortBy}
            onChange={(event) =>
              updateFilter("sortBy", event.target.value as FilterState["sortBy"])
            }
            aria-label="Urutkan berdasarkan"
          >
            <option value="transactionDate">Tanggal transaksi</option>
            <option value="amount">Jumlah</option>
            <option value="description">Keterangan</option>
            <option value="createdAt">Waktu dibuat</option>
          </Select>
          <Select
            value={filters.sortOrder}
            onChange={(event) => updateFilter("sortOrder", event.target.value as "asc" | "desc")}
            aria-label="Arah pengurutan"
          >
            <option value="desc">Menurun</option>
            <option value="asc">Menaik</option>
          </Select>
        </div>
      </Card>

      {invalidRange && (
        <Card className="mb-5 border-expense/40 bg-[#fdecef] p-4 text-sm text-expense">
          Tanggal akhir tidak boleh sebelum tanggal mulai. Perbaiki rentang untuk melihat data.
        </Card>
      )}

      {invalidRange ? null : query.isPending ? (
        <Card className="overflow-hidden">
          <TableSkeleton rows={6} />
        </Card>
      ) : query.isError ? (
        <ErrorState message={query.error.message} onRetry={() => query.refetch()} />
      ) : transactions.length === 0 ? (
        <EmptyState
          title="Belum ada transaksi"
          description={
            search || filters.projectId || filters.type || filters.catalogId || filters.from || filters.to
              ? "Tidak ada transaksi yang cocok dengan filter saat ini."
              : "Mulai catat pemasukan atau pengeluaran pertama Anda."
          }
          action={
            <Button size="sm" onClick={openCreate} disabled={selectedProjectArchived}>
              Tambah transaksi
            </Button>
          }
        />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[920px] text-sm">
              <thead>
                <tr className="border-b border-border-pink bg-light-pink/70 text-left text-[11px] font-bold uppercase tracking-wide text-muted">
                  <th className="px-5 py-3">Tanggal</th>
                  <th className="px-5 py-3">Proyek / Katalog</th>
                  <th className="px-5 py-3">Jenis</th>
                  <th className="px-5 py-3">Keterangan</th>
                  <th className="px-5 py-3 text-right">Jumlah</th>
                  <th className="px-5 py-3 text-center">Lampiran</th>
                  <th className="px-5 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-pink">
                {transactions.map((transaction) => (
                  <tr key={transaction.id} className="transition hover:bg-blush/40">
                    <td className="whitespace-nowrap px-5 py-4 text-xs text-muted">
                      {formatDate(transaction.transactionDate)}
                    </td>
                    <td className="px-5 py-4">
                      <p className="font-medium text-ink">{transaction.projectName}</p>
                      <p className="mt-0.5 text-[11px] text-muted">
                        {transaction.catalogName ?? "Tanpa katalog"}
                      </p>
                    </td>
                    <td className="px-5 py-4">
                      <Badge className={flowTypeStyles[transaction.type]}>
                        {flowTypeLabels[transaction.type]}
                      </Badge>
                    </td>
                    <td className="max-w-[240px] px-5 py-4">
                      <p className="line-clamp-2 text-ink">{transaction.description}</p>
                    </td>
                    <td
                      className={`whitespace-nowrap px-5 py-4 text-right font-semibold tabular-nums ${
                        transaction.type === "INCOME" ? "text-income" : "text-expense"
                      }`}
                    >
                      {transaction.type === "INCOME" ? "+" : "−"}
                      {formatCurrency(transaction.amount)}
                    </td>
                    <td className="px-5 py-4 text-center">
                      {transaction.hasAttachment ? (
                        <a
                          href={transactionService.attachmentUrl(
                            transaction.id,
                            transaction.attachments[0]?.legacy
                              ? undefined
                              : transaction.attachments[0]?.id,
                          )}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex rounded-lg p-2 text-primary hover:bg-blush"
                          aria-label={`Lihat ${transaction.attachments.length} lampiran`}
                        >
                          <Paperclip className="h-4 w-4" />
                          {transaction.attachments.length > 1 && (
                            <span className="text-[10px] font-bold">
                              {transaction.attachments.length}
                            </span>
                          )}
                        </a>
                      ) : (
                        <span className="text-muted/50">—</span>
                      )}
                    </td>
                    <td className="px-5 py-4">
                      <div className="flex justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setEditing(transaction);
                            setFormOpen(true);
                          }}
                          className="rounded-lg p-2 text-muted transition hover:bg-blush hover:text-primary-deep"
                          disabled={isReadOnly(transaction)}
                          aria-label="Ubah transaksi"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setPendingDelete(transaction)}
                          className="rounded-lg p-2 text-muted transition hover:bg-[#fdecef] hover:text-expense"
                          disabled={isReadOnly(transaction)}
                          aria-label="Hapus transaksi"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="border-t border-border-pink md:hidden">
            {transactions.map((transaction) => (
              <div key={transaction.id} className="space-y-2 p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-ink">{transaction.description}</p>
                    <p className="text-[11px] text-muted">
                      {formatDate(transaction.transactionDate)}
                      {transaction.catalogName ? ` · ${transaction.catalogName}` : ""}
                    </p>
                  </div>
                  <Badge className={flowTypeStyles[transaction.type]}>
                    {flowTypeLabels[transaction.type]}
                  </Badge>
                </div>
                <div className="flex items-center justify-between">
                  <p
                    className={`font-bold tabular-nums ${
                      transaction.type === "INCOME" ? "text-income" : "text-expense"
                    }`}
                  >
                    {transaction.type === "INCOME" ? "+" : "−"}
                    {formatCurrency(transaction.amount)}
                  </p>
                  <div className="flex gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setEditing(transaction);
                        setFormOpen(true);
                      }}
                      className="rounded-lg p-2 text-muted hover:bg-blush"
                      disabled={isReadOnly(transaction)}
                      aria-label="Ubah transaksi"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setPendingDelete(transaction)}
                      className="rounded-lg p-2 text-muted hover:bg-[#fdecef]"
                      disabled={isReadOnly(transaction)}
                      aria-label="Hapus transaksi"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
          <div className="border-t border-border-pink">
            <Pagination
              page={currentPage}
              totalPages={Math.max(meta?.totalPages ?? 1, 1)}
              onPageChange={setPage}
            />
          </div>
        </Card>
      )}

      {formOpen && (
        <TransactionFormModal
          key={editing?.id ?? "new"}
          transaction={editing}
          projects={projects}
          initialProjectId={filters.projectId || projects[0]?.id || ""}
          onClose={() => setFormOpen(false)}
        />
      )}

      <ConfirmModal
        open={Boolean(pendingDelete)}
        title="Hapus transaksi?"
        description={
          <span>
            Transaksi <strong>{pendingDelete?.description}</strong> sebesar{" "}
            <strong>{formatCurrency(pendingDelete?.amount ?? "0")}</strong> akan dihapus permanen.
            Saldo proyek akan dihitung ulang otomatis.
          </span>
        }
        confirmLabel="Ya, hapus"
        danger
        loading={remove.isPending}
        onConfirm={() => {
          if (!pendingDelete) return;
          remove.mutate(pendingDelete.id, {
            onSuccess: () => setPendingDelete(null),
            onError: (error) => toast.error(error.message),
          });
        }}
        onCancel={() => setPendingDelete(null)}
      />
    </>
  );
}
