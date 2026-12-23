import JsBarcode from 'jsbarcode';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { ASSETS, type BarcodeToken, type CollegeSettings, type PersonRecord } from '../types/canteen.ts';

async function loadImageAsDataUrl(url: string): Promise<string | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

export function exportRowsToExcel(rows: Record<string, string | number | boolean>[], fileName: string, sheetName = 'Report'): void {
  const worksheet = XLSX.utils.json_to_sheet(rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, sheetName);
  XLSX.writeFile(workbook, fileName.endsWith('.xlsx') ? fileName : `${fileName}.xlsx`);
}

export function exportRowsToCsv(rows: Record<string, string | number | boolean>[], fileName: string): void {
  const worksheet = XLSX.utils.json_to_sheet(rows);
  const csv = XLSX.utils.sheet_to_csv(worksheet);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName.endsWith('.csv') ? fileName : `${fileName}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

export async function exportReportToPdf(options: {
  title: string;
  subtitle: string;
  dateRange: string;
  settings: CollegeSettings;
  headers: string[];
  rows: (string | number)[][];
  summaryItems?: { label: string; value: string }[];
  fileName: string;
}): Promise<void> {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  const logoData = await loadImageAsDataUrl(ASSETS.collegeCrest);
  if (logoData) {
    try {
      doc.addImage(logoData, 'JPEG', 40, 28, 44, 44);
    } catch {
      // Logo optional in PDF header
    }
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(15, 23, 42);
  doc.text(options.settings.collegeName || 'ATITC Smart Food Canteen', logoData ? 96 : 40, 44);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(71, 85, 105);
  doc.text(options.settings.collegeAddress || 'Campus Dining & Administration Block', logoData ? 96 : 40, 60);

  doc.setDrawColor(226, 232, 240);
  doc.line(40, 82, pageWidth - 40, 82);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(37, 99, 235);
  doc.text(options.title, 40, 104);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(71, 85, 105);
  doc.text(`${options.subtitle}   |   Period: ${options.dateRange}`, 40, 120);
  doc.text(`Generated: ${new Date().toLocaleString()}`, pageWidth - 40, 120, { align: 'right' });

  let startY = 138;
  if (options.summaryItems && options.summaryItems.length > 0) {
    const colW = (pageWidth - 80) / options.summaryItems.length;
    options.summaryItems.forEach((item, idx) => {
      const x = 40 + idx * colW;
      doc.setFillColor(248, 250, 252);
      doc.roundedRect(x, startY, colW - 8, 42, 4, 4, 'F');
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(100, 116, 139);
      doc.text(item.label, x + 10, startY + 15);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(13);
      doc.setTextColor(15, 23, 42);
      doc.text(item.value, x + 10, startY + 32);
    });
    startY += 58;
  }

  autoTable(doc, {
    startY,
    head: [options.headers],
    body: options.rows,
    margin: { left: 40, right: 40, bottom: 72 },
    styles: {
      fontSize: 8.5,
      cellPadding: 6,
      textColor: [30, 41, 59],
      lineColor: [226, 232, 240],
      lineWidth: 0.5,
    },
    headStyles: {
      fillColor: [37, 99, 235],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
  });

  const sigY = pageHeight - 54;
  doc.setDrawColor(148, 163, 184);
  doc.line(40, sigY, 210, sigY);
  doc.line(pageWidth - 210, sigY, pageWidth - 40, sigY);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text('Prepared By (Canteen Manager)', 40, sigY + 14);
  doc.text('Authorized Signature (Principal / Admin)', pageWidth - 210, sigY + 14);

  doc.save(options.fileName.endsWith('.pdf') ? options.fileName : `${options.fileName}.pdf`);
}

export async function exportBarcodePassPdf(token: BarcodeToken, settings: CollegeSettings): Promise<void> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: [340, 480] });
  const logoData = await loadImageAsDataUrl(ASSETS.collegeCrest);

  doc.setFillColor(37, 99, 235);
  doc.rect(0, 0, 340, 74, 'F');
  if (logoData) {
    try {
      doc.addImage(logoData, 'JPEG', 20, 15, 42, 42);
    } catch {
      // Optional
    }
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(255, 255, 255);
  doc.text(settings.collegeName || 'ATITC Smart Food Canteen', logoData ? 72 : 20, 34, { maxWidth: 248 });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text('Daily Verified Meal Barcode Pass', logoData ? 72 : 20, 52);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(15, 23, 42);
  doc.text(token.personName, 24, 112);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(71, 85, 105);
  doc.text(`ID: ${token.regNumber}  ·  ${token.category.toUpperCase()}`, 24, 130);
  doc.text(`Department: ${token.departmentName}`, 24, 146);
  doc.text(`Valid Date: ${token.dateKey}`, 24, 162);
  doc.text(`Verification: ${token.verificationMethod.replace('_', ' ')}`, 24, 178);
  doc.text(`Expires: ${new Date(token.expiresAtIso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`, 24, 194);

  const canvas = document.createElement('canvas');
  JsBarcode(canvas, token.barcodeValue, {
    format: 'CODE128',
    width: 2.2,
    height: 76,
    displayValue: true,
    fontSize: 13,
    margin: 10,
    background: '#ffffff',
    lineColor: '#0f172a',
  });
  const barcodeDataUrl = canvas.toDataURL('image/png');
  doc.addImage(barcodeDataUrl, 'PNG', 20, 224, 300, 112);

  doc.setDrawColor(226, 232, 240);
  doc.line(24, 368, 316, 368);
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  doc.text('Present this pass at the canteen counter scanner.', 170, 388, { align: 'center' });
  doc.text('Valid for one serving per eligible meal category.', 170, 404, { align: 'center' });

  doc.save(`ATITC_Pass_${token.regNumber}_${token.dateKey}.pdf`);
}

export async function parsePeopleExcelFile(file: File): Promise<Partial<PersonRecord>[]> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  const raw = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet);
  return raw
    .map((row) => {
      const regNumber = String(row['Registration Number'] ?? row['regNumber'] ?? row['ID'] ?? '').trim().replace(/[^a-zA-Z0-9_\-]/g, '-');
      const fullName = String(row['Full Name'] ?? row['fullName'] ?? row['Name'] ?? '').trim();
      const catRaw = String(row['Category'] ?? row['category'] ?? 'student').trim().toLowerCase();
      const category: 'student' | 'staff' = catRaw === 'staff' ? 'staff' : 'student';
      const departmentName = String(row['Department'] ?? row['departmentName'] ?? 'Computer Science').trim();
      const trade = String(row['Trade'] ?? row['trade'] ?? '').trim();
      const mobile = String(row['Mobile Number'] ?? row['mobile'] ?? '').trim();
      const email = String(row['Email'] ?? row['email'] ?? '').trim();
      return {
        regNumber,
        fullName,
        category,
        departmentName,
        trade,
        mobile,
        email,
        accountStatus: 'active' as const,
      };
    })
    .filter((item) => item.regNumber && item.fullName);
}
