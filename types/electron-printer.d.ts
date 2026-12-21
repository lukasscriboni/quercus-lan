export {};

declare global {
  type QuercusPrinterInfo = {
    name: string;
    displayName: string;
    isDefault: boolean;
    status: number;
  };

  type QuercusPrinterSettings = {
    receiptPrinter: string;
    kitchenPrinter: string;
    barPrinter: string;
    paperWidth: 58 | 80;
    silentReceipts: boolean;
  };

  interface Window {
    quercusPrinter?: {
      list(): Promise<QuercusPrinterInfo[]>;
      getSettings(): Promise<QuercusPrinterSettings>;
      saveSettings(settings: QuercusPrinterSettings): Promise<QuercusPrinterSettings>;
      test(role: "receipt" | "kitchen" | "bar"): Promise<{ printerName: string }>;
      printReceipt(): Promise<{ printerName: string }>;
    };
  }
}
