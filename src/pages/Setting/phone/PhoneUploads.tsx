import { useState } from "react";
import { Effect, Either } from "effect";
import { HelpCircle } from "lucide-react";
import { FileDropZone } from "~/components/FileDropZone";
import { TextError } from "~/components/TextError";
import { Button } from "~/components/ui/button";
import { log } from "~/lib/log";
import { PhoneSheet } from "~/phone/ui/PhoneSheet";
import { Loading as ProductLoading } from "../Data/ProductUpload/z-Loading";
import { Selected as ProductSelected } from "../Data/ProductUpload/z-Selected";
import {
  extractProduct,
  MAXIMUM_SIZE as PRODUCT_MAXIMUM_SIZE,
  type ProductImport,
} from "../Data/ProductUpload/util-validate-product";
import { Loading as RecordLoading } from "../Data/RecordUpload/z-Loading";
import { Selected as RecordSelected } from "../Data/RecordUpload/z-Selected";
import {
  extractRecord,
  MAXIMUM_SIZE as RECORD_MAXIMUM_SIZE,
  type RecordImport,
} from "../Data/RecordUpload/util-validate-record";

const productSchema = `{
    name: string;            // wajib diisi
    note: string;
    listings: {
        name: string;
        price: number;       // >= 0 (boleh 0 untuk bonus)
        unit: number;        // pcs per listing unit, bilangan bulat >= 1
        kind: string;        // bebas, boleh "" (cth. "retail", "wholesale")
        code: string | null; // unik antar listing, abaikan besar/kecil huruf
    }[];                     // minimal satu
    stocks: {
        value: number;       // pcs, >= 0
        capital: number;     // modal per pc, >= 0
    }[];                     // minimal satu
    properties: { key: string; value: string }[];
}[]`;

const recordSchema = `{
    paidAt: number;               // ms since epoch
    rounding: number;
    isCredit: boolean;
    cashier: string;
    mode: "incoming" | "outcoming";  // incoming = sale, outcoming = purchase
    pay: number;
    note: string;
    fix: number;
    customer: { name: string; phone: string };
    supplier?: { id: string | null; name: string };
    subTotal: number;
    total: number;
    methods: { methodId: string; pay: number }[];
    listings: {
      listingId: string | null;      // catalog listing, or null for a manual line
      name: string;
      kind: string;
      price: number;
      qty: number;
      capital: number;
      total: number;
      discounts: { kind: "number" | "percent" | "pcs"; value: number; eff: number }[];
      portions?: {
        unit: number;
        qty: number;
        capital: number;
        total: number;
        event: {
          id: string;
          createdAt: number;
          value: number;
          capital: number;
          note: string;
          productId: string;
          stockId: string | null;
        } | null;
      }[];
    }[];
    extras: { name: string; value: number; eff: number; kind: "number" | "percent" }[];
}[]`;

export function PhoneProductUpload() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [data, setData] = useState<{ name: string; products: ProductImport[] } | undefined>(
    undefined,
  );
  const [schemaOpen, setSchemaOpen] = useState(false);

  async function processFiles(fileList: FileList) {
    const nextFile = fileList.item(0);
    if (nextFile === null) return;
    setLoading(true);
    const either = await Effect.runPromise(Effect.either(extractProduct(nextFile)));
    setLoading(false);
    Either.match(either, {
      onLeft(failure) {
        switch (failure._tag) {
          case "JsonError":
            log.error(failure.e);
            setError(failure.e.message);
            break;
          case "TooBigError":
            setError(
              `Berkas terlalu besar: ${failure.size}B. Maksimum ${PRODUCT_MAXIMUM_SIZE}B`,
            );
        }
      },
      onRight(result) {
        setError("");
        setData(result);
      },
    });
  }

  return (
    <div className="flex w-full flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-medium">Produk</h3>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="min-h-11 shrink-0"
          onClick={() => setSchemaOpen(true)}
        >
          <HelpCircle className="size-4" />
          Format data
        </Button>
      </div>
      <TextError>{error}</TextError>
      <ProductSelected data={data} onRemove={() => setData(undefined)} />
      {loading || data !== undefined ? (
        <ProductLoading />
      ) : (
        <FileDropZone label="Pilih berkas produk" onFiles={processFiles} />
      )}

      <PhoneSheet
        open={schemaOpen}
        onOpenChange={setSchemaOpen}
        title="Format data produk"
        description="File JSON harus mengikuti bentuk data berikut."
        footer={
          <Button
            type="button"
            className="min-h-11 w-full"
            onClick={() => setSchemaOpen(false)}
          >
            Tutup
          </Button>
        }
      >
        <pre className="max-h-[60dvh] overflow-auto rounded-xl border bg-muted/50 p-3 text-xs">
          <code className="block whitespace-pre">{productSchema}</code>
        </pre>
        <p className="mt-2 text-xs text-muted-foreground">
          Angka negatif ditolak: harga, jumlah stok dan modal tidak boleh kurang dari nol, dan satu
          kode tidak boleh dipakai dua kali.
        </p>
      </PhoneSheet>
    </div>
  );
}

export function PhoneRecordUpload() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [data, setData] = useState<{ name: string; records: RecordImport[] } | undefined>(
    undefined,
  );
  const [schemaOpen, setSchemaOpen] = useState(false);

  async function processFiles(fileList: FileList) {
    const nextFile = fileList.item(0);
    if (nextFile === null) return;
    setLoading(true);
    const either = await Effect.runPromise(Effect.either(extractRecord(nextFile)));
    setLoading(false);
    Either.match(either, {
      onLeft(failure) {
        switch (failure._tag) {
          case "JsonError":
            log.error(failure.e);
            setError(failure.e.message);
            break;
          case "TooBigError":
            setError(
              `Berkas terlalu besar: ${failure.size}B. Maksimum ${RECORD_MAXIMUM_SIZE}B`,
            );
        }
      },
      onRight(result) {
        setError("");
        setData(result);
      },
    });
  }

  return (
    <div className="flex w-full flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-medium">Riwayat</h3>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="min-h-11 shrink-0"
          onClick={() => setSchemaOpen(true)}
        >
          <HelpCircle className="size-4" />
          Format data
        </Button>
      </div>
      <TextError>{error}</TextError>
      <RecordSelected data={data} onRemove={() => setData(undefined)} />
      {loading || data !== undefined ? (
        <RecordLoading />
      ) : (
        <FileDropZone label="Pilih berkas riwayat" onFiles={processFiles} />
      )}

      <PhoneSheet
        open={schemaOpen}
        onOpenChange={setSchemaOpen}
        title="Format data riwayat"
        description="File JSON harus mengikuti bentuk data berikut."
        footer={
          <Button
            type="button"
            className="min-h-11 w-full"
            onClick={() => setSchemaOpen(false)}
          >
            Tutup
          </Button>
        }
      >
        <pre className="max-h-[60dvh] overflow-auto rounded-xl border bg-muted/50 p-3 text-xs">
          <code className="block whitespace-pre">{recordSchema}</code>
        </pre>
        <p className="mt-2 text-xs text-muted-foreground">
          Berkas yang diunduh dari aplikasi ini membawa portions beserta pergerakan stoknya,
          sehingga stok ikut dipulihkan saat diunggah. Berkas lama tanpa portions tetap diterima dan
          ditulis sebagai baris manual.
        </p>
      </PhoneSheet>
    </div>
  );
}
