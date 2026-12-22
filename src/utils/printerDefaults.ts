import type { PrinterDeviceType, ShopPrinterDevice } from '../types';

export const PRINTER_TYPE_LABELS: Record<PrinterDeviceType, string> = {
  laser_bw: 'B&W Laser',
  inkjet_color: 'Color Inkjet',
  glossy_photo: 'Glossy / Photo',
  heavy_stock: 'Heavy / Cardstock',
  multifunction: 'Multi-Function / A3',
};

export function createStarterPrinters(): ShopPrinterDevice[] {
  return [
    {
      id: 'printer_1_laser',
      name: 'Printer 1 — Document Laser (B&W)',
      systemPrinterName: 'Canon LBP2900',
      type: 'laser_bw',
      paperSizes: ['A4', 'Legal', 'Letter'],
      isDefault: true,
      isOnline: false,
      supportsDuplex: false,
    },
    {
      id: 'printer_2_glossy',
      name: 'Printer 2 — Glossy & Color Photo',
      systemPrinterName: 'Epson L805 Series',
      type: 'glossy_photo',
      paperSizes: ['A4', 'Letter'],
      isDefault: false,
      isOnline: false,
      supportsDuplex: false,
    },
    {
      id: 'printer_3_copier',
      name: 'Printer 3 — Heavy Stock / A3 Copier',
      systemPrinterName: 'HP LaserJet Pro MFP',
      type: 'heavy_stock',
      paperSizes: ['A4', 'A3', 'Legal', 'Letter'],
      isDefault: false,
      isOnline: false,
      supportsDuplex: true,
    },
  ];
}

export function resolveShopPrinters(
  printers?: ShopPrinterDevice[] | null
): ShopPrinterDevice[] {
  if (Array.isArray(printers) && printers.length > 0) {
    return printers;
  }
  return createStarterPrinters();
}
