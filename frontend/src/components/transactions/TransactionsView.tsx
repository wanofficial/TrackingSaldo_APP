"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import {
  ArrowDownRight,
  ArrowUpRight,
  CircleDollarSign,
  Download,
  Eye,
  FileText,
  Pencil,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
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
  useTransferTransaction,
  useUpdateTransaction,
} from "@/hooks/useTransactions";
import { useSaldos } from "@/hooks/useSaldos";
import { formatCurrency, formatDate, formatDateTime, todayIso } from "@/lib/format";
import { transactionService } from "@/services/transaction.service";
import type { FlowType } from "@/types/catalog";
import type { ProjectWithSummary } from "@/types/project";
import type {
  TransactionAttachment,
  TransactionInput,
  TransactionWithNames,
} from "@/types/transaction";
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

function isImageAttachment(
  attachment: Pick<TransactionAttachment, "fileName" | "contentType">,
): boolean {
  return attachment.contentType.startsWith("image/") || isImageFileName(attachment.fileName);
}

function formatFileSize(bytes: number): string {
  if (!bytes) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function isSameFile(first: File, second: File): boolean {
  return (
    first.name === second.name &&
    first.size === second.size &&
    first.lastModified === second.lastModified
  );
}

const amountThousandPattern = /\B(?=(\d{3})+(?!\d))/g;

function groupAmountDigits(digits: string): string {
  return digits.replace(amountThousandPattern, ".");
}

/**
 * Formats typed text into a Rupiah display ("1.250.000,50") and the canonical
 * decimal string the API expects ("1250000.50"). Dots group thousands and a
 * comma is the decimal separator; a lone dot followed by at most two digits is
 * also accepted as decimal so pasted "1250.50" still works.
 */
function parseAmountInput(text: string): { value: string; display: string } {
  const cleaned = text.replace(/[^\d.,]/g, "");
  const lastComma = cleaned.lastIndexOf(",");
  const lastDot = cleaned.lastIndexOf(".");
  let integerText = cleaned;
  let fraction = "";
  let hasDecimalSeparator = false;

  if (lastComma !== -1) {
    // Indonesian format: the comma is always the decimal separator.
    integerText = cleaned.slice(0, lastComma);
    fraction = cleaned.slice(lastComma + 1).replace(/\D/g, "").slice(0, 2);
    hasDecimalSeparator = true;
  } else if (lastDot !== -1) {
    const tail = cleaned.slice(lastDot + 1);
    // A dot followed by at most two digits is decimal; three or more group thousands.
    if (tail.length <= 2) {
      integerText = cleaned.slice(0, lastDot);
      fraction = tail;
      hasDecimalSeparator = true;
    }
  }

  const whole = integerText.replace(/\D/g, "").replace(/^0+(?=\d)/, "");
  const wholeDigits = whole || (hasDecimalSeparator ? "0" : "");
  return {
    value: `${wholeDigits}${fraction ? `.${fraction}` : ""}`,
    display: `${groupAmountDigits(wholeDigits)}${hasDecimalSeparator ? `,${fraction}` : ""}`,
  };
}

function AmountInput({
  value,
  onChange,
  disabled,
}: {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  // Keep the grouped text locally: the canonical value drops the trailing
  // separator while the user is still typing the decimals.
  const [display, setDisplay] = useState(() => parseAmountInput(value).display);
  const lastValue = useRef(value);

  useEffect(() => {
    if (value === lastValue.current) return;
    lastValue.current = value;
    setDisplay(parseAmountInput(value).display);
  }, [value]);

  return (
    <Input
      value={display}
      onChange={(event) => {
        const parsed = parseAmountInput(event.target.value);
        lastValue.current = parsed.value;
        setDisplay(parsed.display);
        onChange(parsed.value);
      }}
      onBlur={() => setDisplay((current) => current.replace(/,$/, ""))}
      inputMode="decimal"
      placeholder="0"
      disabled={disabled}
      className="text-right tabular-nums"
      aria-label="Jumlah (Rp)"
    />
  );
}

function SelectedFileItem({
  file,
  disabled,
  onRemove,
}: {
  file: File;
  disabled: boolean;
  onRemove: () => void;
}) {
  return (
    <li className="flex items-center gap-2 rounded-lg bg-light-pink px-3 py-2 text-xs">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blush text-primary">
        <FileText className="h-4 w-4" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium text-ink" title={file.name}>
          {file.name}
        </span>
        <span className="block text-[10px] text-muted">{formatFileSize(file.size)}</span>
      </span>
      <button
        type="button"
        onClick={onRemove}
        disabled={disabled}
        className="shrink-0 rounded-lg p-1.5 text-expense transition hover:bg-white disabled:opacity-60"
        aria-label={`Hapus ${file.name}`}
        title="Hapus lampiran"
      >
        <Trash2 className="h-3.5 w-3.5" />
      </button>
    </li>
  );
}

function SavedAttachmentItem({
  transactionId,
  attachment,
}: {
  transactionId: string;
  attachment: TransactionAttachment;
}) {
  const previewUrl = transactionService.attachmentUrl(
    transactionId,
    attachment.legacy ? undefined : attachment.id,
    { preview: true },
  );
  const downloadUrl = transactionService.attachmentUrl(
    transactionId,
    attachment.legacy ? undefined : attachment.id,
  );
  const isImage = isImageAttachment(attachment);
  const meta = attachment.contentType === "application/octet-stream"
    ? "Lampiran tersimpan"
    : formatFileSize(attachment.size);

  return (
    <li className="flex items-center gap-2 rounded-lg bg-light-pink px-3 py-2 text-xs">
      <span className="relative flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-blush text-primary">
        {isImage ? (
          <Image
            src={previewUrl}
            alt={`Pratinjau ${attachment.fileName}`}
            fill
            unoptimized
            sizes="36px"
            className="object-cover"
          />
        ) : (
          <FileText className="h-4 w-4" />
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium text-ink" title={attachment.fileName}>
          {attachment.fileName}
        </span>
        {meta && <span className="block text-[10px] text-muted">{meta}</span>}
      </span>
      <a
        href={previewUrl}
        target="_blank"
        rel="noreferrer"
        className="shrink-0 rounded-lg p-1.5 text-primary transition hover:bg-white"
        aria-label={`Pratinjau ${attachment.fileName}`}
        title="Pratinjau lampiran"
      >
        <Eye className="h-3.5 w-3.5" />
      </a>
      <a
        href={downloadUrl}
        download={attachment.fileName}
        className="shrink-0 rounded-lg p-1.5 text-primary transition hover:bg-white"
        aria-label={`Unduh ${attachment.fileName}`}
        title="Unduh lampiran"
      >
        <Download className="h-3.5 w-3.5" />
      </a>
    </li>
  );
}

function AttachmentLinkList({
  transactionId,
  attachments,
  compact = false,
}: {
  transactionId: string;
  attachments: TransactionAttachment[];
  compact?: boolean;
}) {
  return (
    <ul className={compact ? "flex flex-wrap gap-1.5" : "space-y-1.5"}>
      {attachments.map((attachment) => {
        const previewUrl = transactionService.attachmentUrl(
          transactionId,
          attachment.legacy ? undefined : attachment.id,
          { preview: true },
        );
        const downloadUrl = transactionService.attachmentUrl(
          transactionId,
          attachment.legacy ? undefined : attachment.id,
        );
        return (
          <li
            key={attachment.id}
            className={
              compact
                ? "inline-flex items-center gap-0.5 rounded-lg bg-light-pink px-2 py-1 text-[11px]"
                : "flex items-center justify-center gap-0.5"
            }
          >
            <span
              className="max-w-[140px] truncate text-[11px] text-muted"
              title={attachment.fileName}
            >
              {attachment.fileName}
            </span>
            <a
              href={previewUrl}
              target="_blank"
              rel="noreferrer"
              className="shrink-0 rounded-lg p-1.5 text-primary transition hover:bg-blush"
              aria-label={`Pratinjau ${attachment.fileName}`}
              title="Pratinjau lampiran"
            >
              <Eye className="h-3.5 w-3.5" />
            </a>
            <a
              href={downloadUrl}
              download={attachment.fileName}
              className="shrink-0 rounded-lg p-1.5 text-primary transition hover:bg-blush"
              aria-label={`Unduh ${attachment.fileName}`}
              title="Unduh lampiran"
            >
              <Download className="h-3.5 w-3.5" />
            </a>
          </li>
        );
      })}
    </ul>
  );
}

function DetailItem({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[10px] font-semibold uppercase tracking-wide text-muted">{label}</dt>
      <dd className="mt-0.5 break-words text-sm text-ink">{value}</dd>
    </div>
  );
}

function TransactionDetailModal({
  transaction,
  onClose,
  onEdit,
}: {
  transaction: TransactionWithNames;
  onClose: () => void;
  onEdit: () => void;
}) {
  return (
    <Modal open title="Detail Transaksi" onClose={onClose} className="max-w-xl">
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Badge className={flowTypeStyles[transaction.type]}>
            {flowTypeLabels[transaction.type]}
          </Badge>
          <p
            className={`text-lg font-bold tabular-nums ${
              transaction.type === "INCOME" ? "text-income" : "text-expense"
            }`}
          >
            {transaction.type === "INCOME" ? "+" : "−"}
            {formatCurrency(transaction.amount)}
          </p>
        </div>

        <dl className="grid gap-3 rounded-xl bg-light-pink/60 p-3 sm:grid-cols-2">
          <DetailItem label="Proyek" value={transaction.projectName} />
          <DetailItem
            label="Saldo"
            value={`${transaction.saldoName} (${transaction.saldoCode})`}
          />
          <DetailItem label="Katalog" value={transaction.catalogName ?? "Tanpa katalog"} />
          <DetailItem label="Tanggal Transaksi" value={formatDate(transaction.transactionDate)} />
          <DetailItem label="Dibuat" value={formatDateTime(transaction.createdAt)} />
          <DetailItem label="Terakhir Diubah" value={formatDateTime(transaction.updatedAt)} />
        </dl>

        <div>
          <p className="text-[10px] font-semibold uppercase tracking-wide text-muted">
            Keterangan
          </p>
          <p className="mt-1 whitespace-pre-wrap break-words text-sm text-ink">
            {transaction.description}
          </p>
        </div>

        {transaction.hasAttachment && (
          <div>
            <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-muted">
              Lampiran ({transaction.attachments.length})
            </p>
            <AttachmentLinkList
              transactionId={transaction.id}
              attachments={transaction.attachments}
            />
          </div>
        )}
      </div>

      <div className="mt-6 flex justify-end gap-2">
        <Button variant="outline" onClick={onClose}>
          Tutup
        </Button>
        <Button onClick={onEdit}>
          <Pencil className="h-4 w-4" />
          Ubah
        </Button>
      </div>
    </Modal>
  );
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
  const transfer = useTransferTransaction();
  const saldosQuery = useSaldos({ limit: 100, sortBy: "name", sortOrder: "asc" });
  const {
    register,
    handleSubmit,
    control,
    setValue,
    getValues,
    clearErrors,
    formState: { errors, isSubmitting },
  } = useForm<TransactionFormValues>({
    resolver: zodResolver(transactionFormSchema),
    defaultValues: {
      mode: "SINGLE",
      saldoId: "",
      projectId: transaction?.projectId ?? initialProjectId,
      type: transaction?.type ?? "INCOME",
      catalogId: transaction?.catalogId ?? "",
      fromSaldoId: "",
      fromProjectId: "",
      toSaldoId: "",
      toProjectId: "",
      transactionDate: transaction?.transactionDate ?? todayIso(),
      amount: transaction?.amount ?? "",
      description: transaction?.description ?? "",
      attachments: [],
      clearAttachment: false,
    },
  });

  const mode = useWatch({ control, name: "mode" });
  const saldoId = useWatch({ control, name: "saldoId" });
  const projectId = useWatch({ control, name: "projectId" });
  const type = useWatch({ control, name: "type" });
  const catalogId = useWatch({ control, name: "catalogId" });
  const fromSaldoId = useWatch({ control, name: "fromSaldoId" });
  const fromProjectId = useWatch({ control, name: "fromProjectId" });
  const toSaldoId = useWatch({ control, name: "toSaldoId" });
  const toProjectId = useWatch({ control, name: "toProjectId" });
  const description = useWatch({ control, name: "description" }) ?? "";
  const clearAttachment = useWatch({ control, name: "clearAttachment" });
  const selectedFiles = useWatch({ control, name: "attachments" }) ?? [];

  const saldos = saldosQuery.data?.items ?? [];
  const singleProjects = projects.filter((project) => project.saldoId === saldoId);
  const fromProjects = projects.filter(
    (project) => project.saldoId === fromSaldoId && project.status !== "ARCHIVED",
  );
  const toProjects = projects.filter(
    (project) => project.saldoId === toSaldoId && project.status !== "ARCHIVED",
  );
  const fromProject = projects.find((project) => project.id === fromProjectId);
  const toProject = projects.find((project) => project.id === toProjectId);
  const fromSaldo = saldos.find((saldo) => saldo.id === fromSaldoId);

  const catalogQuery = useCatalogs(mode === "SINGLE" ? projectId : "", {
    type,
    status: "ACTIVE",
    limit: 100,
  });
  const previousContext = useRef({ projectId, type });

  const handleAttachmentChange = (fileList: FileList | null) => {
    const files = Array.from(fileList ?? []);
    if (files.length === 0) return;
    const currentFiles = getValues("attachments") ?? [];
    const addedFiles = files.filter(
      (file) => !currentFiles.some((existing) => isSameFile(existing, file)),
    );
    if (addedFiles.length === 0) return;
    setValue("attachments", [...currentFiles, ...addedFiles], {
      shouldValidate: true,
      shouldDirty: true,
    });
    setValue("clearAttachment", false);
  };

  const removeSelectedFile = (index: number) => {
    const currentFiles = getValues("attachments") ?? [];
    setValue(
      "attachments",
      currentFiles.filter((_file, fileIndex) => fileIndex !== index),
      { shouldValidate: true, shouldDirty: true },
    );
  };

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
    // Projects/saldos may arrive after the modal is opened; keep the selected
    // project's parent saldo in sync without overwriting an explicit choice.
    if (!getValues("projectId") && initialProjectId) {
      setValue("projectId", initialProjectId, { shouldValidate: true });
    }
    if (!getValues("saldoId")) {
      const currentProjectId = getValues("projectId") || initialProjectId;
      const project = projects.find((item) => item.id === currentProjectId);
      if (project) setValue("saldoId", project.saldoId, { shouldValidate: true });
    }
  }, [initialProjectId, projects, getValues, setValue]);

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

  const switchMode = (nextMode: TransactionFormValues["mode"]) => {
    if (mode === nextMode) return;
    if (nextMode === "TRANSFER") {
      const currentSaldo = getValues("saldoId");
      const currentProject = getValues("projectId");
      if (!getValues("fromSaldoId")) {
        const fallbackSaldo = currentSaldo || saldos[0]?.id || "";
        if (fallbackSaldo) setValue("fromSaldoId", fallbackSaldo);
      }
      if (!getValues("fromProjectId") && currentProject) {
        setValue("fromProjectId", currentProject);
      }
    }
    setValue("mode", nextMode, { shouldValidate: false });
    clearErrors();
  };

  const transferSuffix = description.trim() ? ` — ${description.trim()}` : "";
  const transferExpenseDescription = `Transfer ke ${toProject?.name ?? "proyek tujuan"}${transferSuffix}`;
  const transferIncomeDescription = `Transfer dari ${fromProject?.name ?? "proyek sumber"}${transferSuffix}`;

  const busy = isSubmitting || create.isPending || update.isPending || transfer.isPending;
  const submit = handleSubmit(async (values) => {
    if (values.mode === "TRANSFER") {
      if (transaction) return;
      try {
        await transfer.mutateAsync({
          fromProjectId: values.fromProjectId,
          toProjectId: values.toProjectId,
          transactionDate: values.transactionDate,
          amount: values.amount.trim(),
          description: values.description.trim(),
        });
        onClose();
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Gagal mencatat transfer.");
      }
      return;
    }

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
        {!transaction && (
          <div
            className="grid grid-cols-2 gap-1 rounded-xl bg-light-pink/70 p-1"
            role="group"
            aria-label="Mode pencatatan"
          >
            <button
              type="button"
              aria-pressed={mode === "SINGLE"}
              onClick={() => switchMode("SINGLE")}
              disabled={busy}
              className={`rounded-lg px-3 py-2 text-xs font-semibold transition ${
                mode === "SINGLE"
                  ? "bg-white text-primary-deep shadow-sm"
                  : "text-muted hover:text-ink"
              }`}
            >
              Transaksi Biasa
            </button>
            <button
              type="button"
              aria-pressed={mode === "TRANSFER"}
              onClick={() => switchMode("TRANSFER")}
              disabled={busy}
              className={`rounded-lg px-3 py-2 text-xs font-semibold transition ${
                mode === "TRANSFER"
                  ? "bg-white text-primary-deep shadow-sm"
                  : "text-muted hover:text-ink"
              }`}
            >
              Transfer Antar Saldo
            </button>
          </div>
        )}

        {transaction?.transferGroupId && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-relaxed text-amber-900">
            <span className="font-semibold">Salah satu sisi transfer.</span> Mengubah atau
            menghapus hanya sisi ini akan memutus pasangan transfer. Laporan Alur Dana akan
            menghitung sisi yang tersisa sebagai pemasukan atau pengeluaran eksternal.
          </div>
        )}

        {mode === "TRANSFER" ? (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Dari Saldo" required error={errors.fromSaldoId?.message}>
                <Controller
                  control={control}
                  name="fromSaldoId"
                  render={({ field }) => (
                    <Select
                      value={field.value}
                      onChange={(event) => {
                        field.onChange(event);
                        setValue("fromProjectId", "");
                      }}
                      onBlur={field.onBlur}
                      name={field.name}
                      disabled={busy}
                      aria-label="Dari saldo"
                    >
                      <option value="">Pilih saldo</option>
                      {saldos.map((saldo) => (
                        <option key={saldo.id} value={saldo.id}>
                          {saldo.name} ({saldo.code}) — {formatCurrency(saldo.balance)}
                        </option>
                      ))}
                    </Select>
                  )}
                />
              </Field>
              <Field
                label="Dari Proyek"
                required
                error={errors.fromProjectId?.message}
                hint={
                  fromSaldo
                    ? `Dana saldo tersedia: ${formatCurrency(fromSaldo.balance)}`
                    : "Pilih saldo sumber terlebih dahulu."
                }
              >
                <Select {...register("fromProjectId")} disabled={busy || !fromSaldoId}>
                  <option value="">Pilih proyek</option>
                  {fromProjects.map((project) => (
                    <option key={project.id} value={project.id}>
                      {project.name} ({project.code})
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Ke Saldo" required error={errors.toSaldoId?.message}>
                <Controller
                  control={control}
                  name="toSaldoId"
                  render={({ field }) => (
                    <Select
                      value={field.value}
                      onChange={(event) => {
                        field.onChange(event);
                        setValue("toProjectId", "");
                      }}
                      onBlur={field.onBlur}
                      name={field.name}
                      disabled={busy}
                      aria-label="Ke saldo"
                    >
                      <option value="">Pilih saldo</option>
                      {saldos.map((saldo) => (
                        <option key={saldo.id} value={saldo.id}>
                          {saldo.name} ({saldo.code}) — {formatCurrency(saldo.balance)}
                        </option>
                      ))}
                    </Select>
                  )}
                />
              </Field>
              <Field label="Ke Proyek" required error={errors.toProjectId?.message}>
                <Select {...register("toProjectId")} disabled={busy || !toSaldoId}>
                  <option value="">Pilih proyek</option>
                  {toProjects.map((project) => (
                    <option key={project.id} value={project.id}>
                      {project.name} ({project.code})
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Tanggal" required error={errors.transactionDate?.message}>
                <Input type="date" {...register("transactionDate")} disabled={busy} />
              </Field>
              <Field
                label="Jumlah (Rp)"
                required
                error={errors.amount?.message}
                hint="Ribuan otomatis memakai titik · maksimal 2 angka desimal"
              >
                <Controller
                  control={control}
                  name="amount"
                  render={({ field }) => (
                    <AmountInput value={field.value} onChange={field.onChange} disabled={busy} />
                  )}
                />
              </Field>
            </div>
            <div className="rounded-xl bg-light-pink/70 px-4 py-3 text-xs leading-relaxed text-muted">
              <p className="font-semibold text-ink">Pencatatan otomatis</p>
              <p className="mt-1">
                <span className="font-semibold text-expense">Pengeluaran</span> di{" "}
                <span className="font-medium text-ink">
                  {fromProject?.name ?? "proyek sumber"}
                </span>
                : <span className="font-medium text-ink">“{transferExpenseDescription}”</span>
              </p>
              <p>
                <span className="font-semibold text-income">Pemasukan</span> di{" "}
                <span className="font-medium text-ink">
                  {toProject?.name ?? "proyek tujuan"}
                </span>
                : <span className="font-medium text-ink">“{transferIncomeDescription}”</span>
              </p>
            </div>
            <Field
              label="Keterangan (opsional)"
              error={errors.description?.message}
              hint="Ditambahkan di belakang keterangan otomatis. Contoh: Pinjaman dana operasional."
            >
              <Textarea
                {...register("description")}
                placeholder="Contoh: Pinjaman dana operasional"
                disabled={busy}
              />
            </Field>
          </>
        ) : (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field
                label="Saldo"
                required
                error={errors.saldoId?.message}
                hint="Pilih saldo untuk menyaring daftar proyek di bawahnya."
              >
                <Controller
                  control={control}
                  name="saldoId"
                  render={({ field }) => (
                    <Select
                      value={field.value}
                      onChange={(event) => {
                        field.onChange(event);
                        setValue("projectId", "");
                        setValue("catalogId", "");
                      }}
                      onBlur={field.onBlur}
                      name={field.name}
                      disabled={busy}
                      aria-label="Saldo"
                    >
                      <option value="">Pilih saldo</option>
                      {saldos.map((saldo) => (
                        <option key={saldo.id} value={saldo.id}>
                          {saldo.name} ({saldo.code}) — {formatCurrency(saldo.balance)}
                        </option>
                      ))}
                    </Select>
                  )}
                />
              </Field>
              <Field label="Proyek" required error={errors.projectId?.message}>
                <Select {...register("projectId")} disabled={busy || !saldoId}>
                  <option value="">
                    {saldoId ? "Pilih proyek" : "Pilih saldo terlebih dahulu"}
                  </option>
                  {singleProjects.map((project) => (
                    <option
                      key={project.id}
                      value={project.id}
                      disabled={
                        project.status === "ARCHIVED" && project.id !== transaction?.projectId
                      }
                    >
                      {project.name}
                      {project.status === "ARCHIVED" ? " (arsip)" : ""}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Jenis" required error={errors.type?.message}>
                <Select {...register("type")} disabled={busy}>
                  <option value="INCOME">Pemasukan</option>
                  <option value="EXPENSE">Pengeluaran</option>
                </Select>
              </Field>
              <Field label="Tanggal" required error={errors.transactionDate?.message}>
                <Input type="date" {...register("transactionDate")} disabled={busy} />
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
              <Field
                label="Jumlah (Rp)"
                required
                error={errors.amount?.message}
                hint="Ribuan otomatis memakai titik · maksimal 2 angka desimal"
              >
                <Controller
                  control={control}
                  name="amount"
                  render={({ field }) => (
                    <AmountInput value={field.value} onChange={field.onChange} disabled={busy} />
                  )}
                />
              </Field>
            </div>
            <Field
              label="Lampiran"
              group
              error={errors.attachments?.message}
              hint="JPG, PNG, WEBP, atau PDF · pilih satu atau beberapa file sekaligus · maks. 10 file, 5 MB per file"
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
                <div className="mt-2 space-y-1.5">
                  <p className="text-[11px] text-muted">
                    {selectedFiles.length} file dipilih
                    {transaction?.hasAttachment && !clearAttachment
                      ? " · akan menggantikan lampiran lama saat disimpan"
                      : ""}
                  </p>
                  <ul className="space-y-1.5">
                    {selectedFiles.map((file, index) => (
                      <SelectedFileItem
                        key={`${file.name}-${file.size}-${file.lastModified}`}
                        file={file}
                        disabled={busy}
                        onRemove={() => removeSelectedFile(index)}
                      />
                    ))}
                  </ul>
                </div>
              )}
              {transaction?.hasAttachment && !clearAttachment && selectedFiles.length === 0 && (
                <div className="mt-2 space-y-1.5">
                  <p className="text-[11px] text-muted">
                    {transaction.attachments.length} lampiran tersimpan
                  </p>
                  <ul className="space-y-1.5">
                    {transaction.attachments.map((attachment) => (
                      <SavedAttachmentItem
                        key={attachment.id}
                        transactionId={transaction.id}
                        attachment={attachment}
                      />
                    ))}
                  </ul>
                </div>
              )}
            </Field>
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
          </>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="ghost" onClick={onClose} disabled={busy}>
            Batal
          </Button>
          <Button type="submit" loading={busy}>
            {mode === "TRANSFER"
              ? "Catat Transfer"
              : transaction
                ? "Simpan Perubahan"
                : "Tambah Transaksi"}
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
    sortBy: "createdAt",
    sortOrder: "desc",
  });
  const [search, setSearch] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<TransactionWithNames | null>(null);
  const [viewing, setViewing] = useState<TransactionWithNames | null>(null);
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
            <table className="w-full min-w-[980px] text-sm">
              <thead>
                <tr className="border-b border-border-pink bg-light-pink/70 text-left text-[11px] font-bold uppercase tracking-wide text-muted">
                  <th className="px-5 py-3">Tanggal / Dibuat</th>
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
                      <p>{formatDate(transaction.transactionDate)}</p>
                      <p className="mt-0.5 text-[10px] text-muted/80">
                        Dibuat {formatDateTime(transaction.createdAt)}
                      </p>
                    </td>
                    <td className="px-5 py-4">
                      <p className="font-medium text-ink">{transaction.projectName}</p>
                      <p className="mt-0.5 text-[11px] text-muted">
                        {transaction.saldoName} · {transaction.catalogName ?? "Tanpa katalog"}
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
                    <td className="px-5 py-4">
                      {transaction.hasAttachment ? (
                        <AttachmentLinkList
                          transactionId={transaction.id}
                          attachments={transaction.attachments}
                        />
                      ) : (
                        <span className="block text-center text-muted/50">—</span>
                      )}
                    </td>
                    <td className="px-5 py-4">
                      <div className="flex justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => setViewing(transaction)}
                          className="rounded-lg p-2 text-muted transition hover:bg-blush hover:text-primary-deep"
                          aria-label="Lihat transaksi"
                          title="Lihat detail"
                        >
                          <Eye className="h-4 w-4" />
                        </button>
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
                      {formatDate(transaction.transactionDate)} · {transaction.projectName} ·{" "}
                      {transaction.saldoName}
                      {transaction.catalogName ? ` · ${transaction.catalogName}` : ""}
                    </p>
                    <p className="mt-0.5 text-[10px] text-muted/80">
                      Dibuat {formatDateTime(transaction.createdAt)}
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
                      onClick={() => setViewing(transaction)}
                      className="rounded-lg p-2 text-muted hover:bg-blush"
                      aria-label="Lihat transaksi"
                    >
                      <Eye className="h-4 w-4" />
                    </button>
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
                {transaction.hasAttachment && (
                  <div>
                    <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-muted">
                      Lampiran
                    </p>
                    <AttachmentLinkList
                      transactionId={transaction.id}
                      attachments={transaction.attachments}
                      compact
                    />
                  </div>
                )}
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

      {viewing && (
        <TransactionDetailModal
          transaction={viewing}
          onClose={() => setViewing(null)}
          onEdit={() => {
            if (!viewing) return;
            setEditing(viewing);
            setViewing(null);
            setFormOpen(true);
          }}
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
            {pendingDelete?.transferGroupId && (
              <span className="mt-2 block rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-900">
                Ini salah satu sisi transfer. Menghapus hanya sisi ini akan memutus pasangan
                transfer; laporan Alur Dana akan menampilkan sisi yang tersisa sebagai
                pemasukan atau pengeluaran eksternal.
              </span>
            )}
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
