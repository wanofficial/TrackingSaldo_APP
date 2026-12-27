"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { RupiahInput } from "@/components/ui/rupiah-input";
import { useAdjustSaldoFunds, useCreateSaldo, useUpdateSaldo } from "@/hooks/useSaldos";
import { formatCurrency } from "@/lib/format";
import type { SaldoWithSummary } from "@/types/saldo";
import {
  fundFormSchema,
  saldoFormSchema,
  type FundFormValues,
  type SaldoFormValues,
} from "@/validators/saldo";

export function SaldoFormModal({
  saldo,
  onClose,
}: {
  saldo: SaldoWithSummary | null;
  onClose: () => void;
}) {
  const create = useCreateSaldo();
  const update = useUpdateSaldo(saldo?.id ?? "");
  const {
    register,
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<SaldoFormValues>({
    resolver: zodResolver(saldoFormSchema),
    defaultValues: {
      code: saldo?.code ?? "",
      name: saldo?.name ?? "",
      description: saldo?.description ?? "",
      balance: "",
    },
  });

  const busy = isSubmitting || create.isPending || update.isPending;
  const submit = handleSubmit(async (values) => {
    const payload = {
      code: values.code,
      name: values.name,
      description: values.description?.trim() || null,
      ...(!saldo && values.balance ? { balance: values.balance } : {}),
    };
    try {
      if (saldo) await update.mutateAsync(payload);
      else await create.mutateAsync(payload);
      onClose();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Gagal menyimpan saldo.");
    }
  });

  return (
    <Modal
      open
      title={saldo ? "Ubah Saldo" : "Tambah Saldo"}
      onClose={busy ? () => undefined : onClose}
      className="max-w-xl"
    >
      <form onSubmit={submit} noValidate className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Kode Saldo" required error={errors.code?.message} hint="Contoh: SALDO-UTAMA">
            <Input {...register("code")} placeholder="SALDO-UTAMA" disabled={busy} />
          </Field>
          <Field label="Nama Saldo" required error={errors.name?.message}>
            <Input {...register("name")} placeholder="Dana Operasional" disabled={busy} />
          </Field>
        </div>
        {!saldo && (
          <Field
            label="Dana Awal"
            error={errors.balance?.message}
            hint="Opsional. Ribuan otomatis memakai titik (1000 → 1.000) · dapat ditambah lagi nanti lewat menu Kelola Dana."
          >
            <Controller
              control={control}
              name="balance"
              render={({ field }) => (
                <RupiahInput
                  ref={field.ref}
                  name={field.name}
                  value={field.value ?? ""}
                  onChange={field.onChange}
                  onBlur={field.onBlur}
                  disabled={busy}
                  aria-label="Dana Awal (Rp)"
                />
              )}
            />
          </Field>
        )}
        <Field label="Deskripsi" error={errors.description?.message}>
          <Textarea
            {...register("description")}
            placeholder="Catatan opsional tentang sumber dana ini…"
            disabled={busy}
          />
        </Field>
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="ghost" onClick={onClose} disabled={busy}>
            Batal
          </Button>
          <Button type="submit" loading={busy}>
            {saldo ? "Simpan Perubahan" : "Buat Saldo"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export function SaldoFundModal({
  saldo,
  onClose,
}: {
  saldo: SaldoWithSummary;
  onClose: () => void;
}) {
  const adjust = useAdjustSaldoFunds(saldo.id);
  const {
    register,
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FundFormValues>({
    resolver: zodResolver(fundFormSchema),
    defaultValues: { amount: "", direction: "IN" },
  });

  const busy = isSubmitting || adjust.isPending;
  const submit = handleSubmit(async (values) => {
    try {
      await adjust.mutateAsync({ amount: values.amount, direction: values.direction });
      onClose();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Gagal mengubah dana saldo.");
    }
  });

  return (
    <Modal
      open
      title="Kelola Dana Saldo"
      onClose={busy ? () => undefined : onClose}
      className="max-w-lg"
    >
      <div className="mb-4 rounded-xl bg-blush px-4 py-3 text-sm">
        <p className="text-[11px] font-bold uppercase tracking-wide text-muted">Dana tersedia</p>
        <p className="mt-0.5 text-lg font-bold tabular-nums text-primary-deep">
          {formatCurrency(saldo.balance)}
        </p>
      </div>
      <form onSubmit={submit} noValidate className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Arah" required error={errors.direction?.message}>
            <Select {...register("direction")} disabled={busy}>
              <option value="IN">Tambah dana</option>
              <option value="OUT">Tarik dana</option>
            </Select>
          </Field>
          <Field
            label="Jumlah"
            required
            error={errors.amount?.message}
            hint="Ribuan otomatis memakai titik (1000 → 1.000) · maksimal 2 angka desimal"
          >
            <Controller
              control={control}
              name="amount"
              render={({ field }) => (
                <RupiahInput
                  ref={field.ref}
                  name={field.name}
                  value={field.value}
                  onChange={field.onChange}
                  onBlur={field.onBlur}
                  disabled={busy}
                  aria-label="Jumlah (Rp)"
                />
              )}
            />
          </Field>
        </div>
        <p className="text-xs leading-relaxed text-muted">
          Tambah dana menaikkan saldo tersedia. Tarik dana hanya diizinkan jika saldo mencukupi.
          Setiap transaksi proyek juga otomatis mengurangi atau menambah dana ini.
        </p>
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="ghost" onClick={onClose} disabled={busy}>
            Batal
          </Button>
          <Button type="submit" loading={busy}>
            Simpan Dana
          </Button>
        </div>
      </form>
    </Modal>
  );
}
