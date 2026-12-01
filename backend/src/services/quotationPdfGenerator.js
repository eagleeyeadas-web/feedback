import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';
import fs from 'fs';
import path from 'path';

// Reference Colors from exact PDF screenshot
const COLORS = {
  headerBlue: [169, 216, 245],       // #A9D8F5 Light Blue Header Bar
  lightBlueBg: [224, 242, 254],      // #E0F2FE Light Blue Table Header
  navyHeader: [23, 63, 85],          // #173F55 Dark Navy Text
  borderColor: [0, 0, 0],            // Thin Black Border
  gridBorder: [0, 0, 0],             // Black Grid Lines
  darkText: [0, 0, 0],               // Black Text
  blueLink: [37, 99, 235],           // Blue Hyperlink
  white: [255, 255, 255],
};

const PAGE_WIDTH = 210;
const PAGE_HEIGHT = 297;
const MARGIN_X = 10;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN_X * 2; // 190mm

/**
 * Draws a clean vector Rupee symbol (₹) inline with text
 */
function drawRupeeSymbolInline(doc, x, y, size = 2.4) {
  doc.setLineWidth(0.3);
  doc.setDrawColor(0, 0, 0);

  const topY = y - size * 0.7;
  const midY = y - size * 0.35;
  const botY = y + size * 0.3;
  const w = size * 0.6;

  doc.line(x, topY, x + w, topY);
  doc.line(x, midY, x + w * 0.9, midY);
  doc.line(x + 0.2, topY, x + 0.2, midY + 0.4);
  doc.line(x + 0.2, midY + 0.4, x + w * 0.7, midY + 0.4);
  doc.line(x + w * 0.7, midY + 0.4, x + 0.2, y);
  doc.line(x + 0.3, y - 0.2, x + w, botY);
}

/**
 * Sanitizes PDF text strings to remove fullwidth Asian punctuation (，：（）)
 * and non-WinAnsi characters that corrupt jsPDF font encoding.
 */
export function sanitizePdfText(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/，/g, ', ')
    .replace(/：/g, ': ')
    .replace(/（/g, ' (')
    .replace(/）/g, ')')
    .replace(/—/g, '-')
    .replace(/–/g, '-')
    .replace(/“/g, '"')
    .replace(/”/g, '"')
    .replace(/‘/g, "'")
    .replace(/’/g, "'")
    .replace(/\s+/g, ' ');
}

/**
 * Converts a number to Indian Currency Words (e.g. 22000 -> Twenty Two Thousand Only)
 */
export function numberToWordsIndian(num) {
  if (num === null || num === undefined || isNaN(num)) return 'Zero Only';
  
  const single = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'];
  const teen = ['Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  const roundNum = Math.floor(Math.abs(num));
  const paise = Math.round((Math.abs(num) - roundNum) * 100);

  if (roundNum === 0 && paise === 0) return 'Zero Only';

  function convertChunk(n) {
    let str = '';
    if (n >= 100) {
      str += single[Math.floor(n / 100)] + ' Hundred ';
      n %= 100;
    }
    if (n >= 10 && n <= 19) {
      str += teen[n - 10] + ' ';
    } else if (n >= 20 || n === 10) {
      str += tens[Math.floor(n / 10)] + ' ';
      if (n % 10 > 0) str += single[n % 10] + ' ';
    } else if (n > 0) {
      str += single[n] + ' ';
    }
    return str;
  }

  let words = '';
  let temp = roundNum;

  const crore = Math.floor(temp / 10000000);
  temp %= 10000000;
  const lakh = Math.floor(temp / 100000);
  temp %= 100000;
  const thousand = Math.floor(temp / 1000);
  temp %= 1000;
  const hundred = temp;

  if (crore > 0) words += convertChunk(crore) + 'Crore ';
  if (lakh > 0) words += convertChunk(lakh) + 'Lakh ';
  if (thousand > 0) words += convertChunk(thousand) + 'Thousand ';
  if (hundred > 0) words += convertChunk(hundred);

  words = words.trim();
  if (!words) words = 'Zero';

  let result = words;
  if (paise > 0) {
    result += ' Rupees and ' + convertChunk(paise).trim() + ' Paise';
  }
  result += ' Only';
  return sanitizePdfText(result);
}

function formatCurrency(amount) {
  const num = parseFloat(amount) || 0;
  return num.toLocaleString('en-IN', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
}

function formatDateShort(dateInput) {
  if (!dateInput) return '';
  const d = new Date(dateInput);
  if (isNaN(d.getTime())) return sanitizePdfText(String(dateInput));
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = String(d.getFullYear()).slice(-2);
  return `${day}.${month}.${year}`;
}

export const PRODUCT_OPTIONS = [
  '2 Channel Live',
  '2 Channel Recording',
  '4 Channel Live',
  '4 Channel Recording',
  '6 Channel Live',
  '8 Channel Live',
];

export function getProductKeyFromDescription(desc) {
  if (!desc) return '2 Channel Live';
  const s = String(desc).trim();
  if (PRODUCT_OPTIONS.includes(s)) return s;
  if (s.startsWith('4 Channel Live')) return '4 Channel Live';
  if (s.startsWith('4 Channel Rec')) return '4 Channel Recording';
  if (s.startsWith('2 Channel Live')) return '2 Channel Live';
  if (s.startsWith('2 Channel Rec')) return '2 Channel Recording';
  if (s.startsWith('6 Channel Live')) return '6 Channel Live';
  if (s.startsWith('8 Channel Live')) return '8 Channel Live';
  return s;
}

export function formatDisplaySizeText(displaySize) {
  if (!displaySize) return '';
  const str = String(displaySize).trim();
  if (str.toLowerCase().includes('7')) return '7 inch';
  if (str.toLowerCase().includes('10')) return '10 inch';
  return str.replace(/-/g, ' ');
}

export function getFullProductDescription(productKeyOrDesc, displaySize = '10-inch') {
  if (!productKeyOrDesc) return '';

  const key = getProductKeyFromDescription(productKeyOrDesc);
  const sizeText = formatDisplaySizeText(displaySize);

  switch (key) {
    case '4 Channel Live':
      return '4 Channel Live GPS 10 inch AI processing display with (4 cameras & 4 cables) Including Installation';

    case '4 Channel Recording':
      return '4 Channel Rec 10 inch AI processing display with (4 cameras & 4 cables) Including Installation';

    case '2 Channel Live':
      if (sizeText) {
        return `2 Channel Live & Rec GPS AI processing ${sizeText} display with (2 cameras & 2 cables) Including Installation`;
      }
      return '2 Channel Live & Rec GPS AI processing display with (2 cameras & 2 cables) Including Installation';

    case '2 Channel Recording':
      if (sizeText) {
        return `2 Channel Rec AI processing ${sizeText} display with (2 cameras & 2 cables) Including Installation`;
      }
      return '2 Channel Rec AI processing display with (2 cameras & 2 cables) Including Installation';

    case '6 Channel Live':
      return '6 Channel Live & Rec GPS 10 inch AI processing display with (6 cameras & 6 cables) Including Installation';

    case '8 Channel Live':
      return '8 Channel Live & Rec GPS 10 inch AI processing display with (8 cameras & 8 cables) Including Installation';

    default:
      return productKeyOrDesc;
  }
}

/**
 * Generates exact Quotation PDF matching reference layout image
 */
export async function generateQuotationPDF(quotation, items = [], logoBase64 = null) {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  // Fallback to local logo asset if logoBase64 is not passed
  let effectiveLogo = logoBase64;
  if (!effectiveLogo) {
    try {
      const localLogoPath = path.resolve(process.cwd(), 'assets/logo.png');
      if (fs.existsSync(localLogoPath)) {
        const logoBuf = fs.readFileSync(localLogoPath);
        effectiveLogo = `data:image/png;base64,${logoBuf.toString('base64')}`;
      }
    } catch (e) {
      // Ignore
    }
  }

  const pageMarginTop = 8;
  const pageMarginBottom = 13;
  let y = pageMarginTop;

  // Outer Box Frame Page 1 (from y=8 to y=284, height 276mm)
  const outerFrameHeight = PAGE_HEIGHT - pageMarginTop - pageMarginBottom; // 276mm
  doc.setDrawColor(...COLORS.borderColor);
  doc.setLineWidth(0.4);
  doc.rect(MARGIN_X, y, CONTENT_WIDTH, outerFrameHeight);

  // ============================================================
  // PAGE 1 HEADER
  // ============================================================
  // Logo on Left with proportional contain-scaling
  if (effectiveLogo) {
    try {
      const imgProps = doc.getImageProperties(effectiveLogo);
      const maxH = 16;
      const maxW = 25;
      let imgH = maxH;
      let imgW = imgH * (imgProps.width / imgProps.height);
      if (imgW > maxW) {
        imgW = maxW;
        imgH = imgW / (imgProps.width / imgProps.height);
      }
      const logoY = y + 2 + (maxH - imgH) / 2;
      doc.addImage(effectiveLogo, 'PNG', MARGIN_X + 3, logoY, imgW, imgH);
    } catch {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.setTextColor(0, 0, 0);
      doc.text('Eagle Eye', MARGIN_X + 2, y + 8);
    }
  } else {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(0, 0, 0);
    doc.text('Eagle Eye', MARGIN_X + 2, y + 8);
  }

  // Company Name & Address Centered
  const centerX = PAGE_WIDTH / 2;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13.5);
  doc.setTextColor(0, 0, 0);
  doc.text('Eagle Eye Safdrive Pvt Ltd', centerX, y + 5.2, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.text('No.491/1B, Near Srinivasa Avenue, Senthampalayam, Annur,', centerX, y + 9.5, { align: 'center' });
  doc.text('Coimbatore - 641 107', centerX, y + 13.2, { align: 'center' });
  
  doc.setFontSize(7.8);
  doc.setTextColor(0, 0, 0);

  // Single continuous contact line: GST No, Tel, Email
  const part1 = 'GST No: 33AAICE7626B1ZX    Tel: +91 63692 58461    Email: ';
  const part2 = 'info@safdrive.live';
  
  const w1 = doc.getTextWidth(part1);
  const w2 = doc.getTextWidth(part2);
  const startX = centerX - (w1 + w2) / 2;

  doc.text(part1, startX, y + 17.2);
  doc.setTextColor(...COLORS.blueLink);
  doc.text(part2, startX + w1, y + 17.2);

  y += 20.5;

  // Horizontal Line below Header
  doc.line(MARGIN_X, y, MARGIN_X + CONTENT_WIDTH, y);

  // ============================================================
  // QUOTATION BANNER (Light Blue Bar)
  // ============================================================
  doc.setFillColor(...COLORS.headerBlue);
  doc.rect(MARGIN_X, y, CONTENT_WIDTH, 6, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(0, 0, 0);
  doc.text('QUOTATION', centerX, y + 4.3, { align: 'center' });
  doc.line(MARGIN_X, y + 6, MARGIN_X + CONTENT_WIDTH, y + 6);

  y += 6;

  // ============================================================
  // CUSTOMER & QUOTATION NO SECTION (Split 2 Columns)
  // ============================================================
  const rawCustomerGst = quotation.gst_number || quotation.customer_gst || quotation.customer_gstin || '';
  const sanitizedGst = sanitizePdfText(rawCustomerGst).trim();
  const custBoxH = sanitizedGst ? 30 : 28;
  const halfW = CONTENT_WIDTH / 2;

  // Header Cells
  doc.setFillColor(...COLORS.headerBlue);
  doc.rect(MARGIN_X, y, halfW, 5.5, 'F');
  doc.rect(MARGIN_X + halfW, y, halfW, 5.5, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(0, 0, 0);
  doc.text('CUSTOMER DETAILS', MARGIN_X + halfW / 2, y + 3.8, { align: 'center' });

  const qDateStr = formatDateShort(quotation.quotation_date);
  doc.text(`Quotation No : ${sanitizePdfText(quotation.quotation_number || 'CQS/00231')} Dt ${qDateStr}`, MARGIN_X + halfW + 4, y + 3.8);

  doc.line(MARGIN_X, y + 5.5, MARGIN_X + CONTENT_WIDTH, y + 5.5);
  doc.line(MARGIN_X + halfW, y, MARGIN_X + halfW, y + custBoxH);

  let leftY = y + 8.2;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);

  const sanitizedCustName = sanitizePdfText(quotation.customer_name || '');
  const sanitizedContact = sanitizePdfText(quotation.contact_person || '');
  const sanitizedAddress = sanitizePdfText(quotation.address || '');
  const sanitizedPhone = sanitizePdfText(quotation.phone_number || '');

  // TO Left Side
  doc.text('TO', MARGIN_X + 2, leftY);
  leftY += 3.5;
  doc.setFont('helvetica', 'bold');
  doc.text(sanitizedCustName, MARGIN_X + 2, leftY);
  leftY += 3.5;
  doc.setFont('helvetica', 'normal');
  if (sanitizedContact) {
    doc.text(sanitizedContact, MARGIN_X + 2, leftY);
    leftY += 3.5;
  }
  if (sanitizedAddress) {
    const addLines = doc.splitTextToSize(sanitizedAddress, halfW - 4);
    const linesToPrint = addLines.slice(0, 2);
    doc.text(linesToPrint, MARGIN_X + 2, leftY);
    leftY += (linesToPrint.length * 3.3);
  }
  if (sanitizedPhone) {
    doc.text(sanitizedPhone, MARGIN_X + 2, leftY);
    leftY += 3.5;
  }
  if (sanitizedGst) {
    doc.setFont('helvetica', 'bold');
    doc.text('Customer GSTIN: ', MARGIN_X + 2, leftY);
    const labelW = doc.getTextWidth('Customer GSTIN: ');
    doc.setFont('helvetica', 'normal');
    doc.text(sanitizedGst, MARGIN_X + 2 + labelW, leftY);
    leftY += 3.5;
  }

  // TO Right Side
  let rightY = y + 8.2;
  doc.text('TO', MARGIN_X + halfW + 2, rightY);
  rightY += 3.5;
  doc.setFont('helvetica', 'bold');
  doc.text(sanitizedCustName, MARGIN_X + halfW + 2, rightY);
  rightY += 3.5;
  doc.setFont('helvetica', 'normal');
  if (sanitizedContact) {
    doc.text(sanitizedContact, MARGIN_X + halfW + 2, rightY);
    rightY += 3.5;
  }
  if (sanitizedAddress) {
    const addLinesR = doc.splitTextToSize(sanitizedAddress, halfW - 4);
    const linesToPrintR = addLinesR.slice(0, 2);
    doc.text(linesToPrintR, MARGIN_X + halfW + 2, rightY);
    rightY += (linesToPrintR.length * 3.3);
  }
  if (sanitizedPhone) {
    doc.text(sanitizedPhone, MARGIN_X + halfW + 2, rightY);
    rightY += 3.5;
  }
  if (sanitizedGst) {
    doc.setFont('helvetica', 'bold');
    doc.text('Customer GSTIN: ', MARGIN_X + halfW + 2, rightY);
    const labelWR = doc.getTextWidth('Customer GSTIN: ');
    doc.setFont('helvetica', 'normal');
    doc.text(sanitizedGst, MARGIN_X + halfW + 2 + labelWR, rightY);
    rightY += 3.5;
  }

  y += custBoxH;
  doc.line(MARGIN_X, y, MARGIN_X + CONTENT_WIDTH, y);

  // ============================================================
  // PRODUCT TABLE (Proportional Widths Total 190mm)
  // ============================================================
  const cols = [
    { name: 'S.No', width: 10, align: 'center' },
    { name: 'Item Description', width: 56, align: 'left' },
    { name: 'HSN/SAC', width: 18, align: 'center' },
    { name: 'QTY', width: 12, align: 'center' },
    { name: 'UOM', width: 14, align: 'center' },
    { name: 'Rate (', width: 24, align: 'right', isRate: true },
    { name: 'Disc %', width: 14, align: 'center' },
    { name: 'Discount', width: 16, align: 'right' },
    { name: 'Amount (', width: 26, align: 'right', isAmount: true },
  ];

  doc.setFillColor(...COLORS.headerBlue);
  doc.rect(MARGIN_X, y, CONTENT_WIDTH, 8, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(0, 0, 0);

  let cX = MARGIN_X;
  cols.forEach(col => {
    let textX = cX + 2;
    if (col.align === 'center') textX = cX + col.width / 2;
    if (col.align === 'right') textX = cX + col.width - 2;

    if (col.isRate) {
      const cellRight = cX + col.width - 2;
      doc.text('Rate (', cellRight - 12.8, y + 5.2);
      drawRupeeSymbolInline(doc, cellRight - 3.6, y + 5.2, 2.2);
      doc.text(')', cellRight - 1.2, y + 5.2);
    } else if (col.isAmount) {
      const cellRight = cX + col.width - 2;
      doc.text('Amount (', cellRight - 16.2, y + 5.2);
      drawRupeeSymbolInline(doc, cellRight - 3.6, y + 5.2, 2.2);
      doc.text(')', cellRight - 1.2, y + 5.2);
    } else {
      doc.text(col.name, textX, y + 5.2, { align: col.align });
    }
    cX += col.width;
  });

  y += 8;
  doc.line(MARGIN_X, y, MARGIN_X + CONTENT_WIDTH, y);

  const prodTableStartY = y - 8;

  // Render Item Rows
  let totalQty = 0;
  let totalUom = 'Nos';

  items.forEach((item, index) => {
    const rawDesc = item.item_description || item.description || '';
    const fullDesc = getFullProductDescription(rawDesc, quotation.display_size);
    const cleanDesc = sanitizePdfText(fullDesc || rawDesc);
    const descLines = doc.splitTextToSize(cleanDesc, cols[1].width - 3);
    const rowH = Math.max(8, descLines.length * 3.8 + 3);

    let posX = MARGIN_X;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);

    // S.No
    doc.text(String(index + 1), posX + cols[0].width / 2, y + 4.5, { align: 'center' });
    posX += cols[0].width;

    // Description
    doc.text(descLines, posX + 2, y + 4.5);
    posX += cols[1].width;

    // HSN/SAC
    const hsnValue = sanitizePdfText(item.hsn_sac || '852589');
    doc.text(hsnValue, posX + cols[2].width / 2, y + 4.5, { align: 'center' });
    posX += cols[2].width;

    // QTY
    const itemQty = parseFloat(item.qty) || 1;
    totalQty += itemQty;
    doc.text(String(itemQty), posX + cols[3].width / 2, y + 4.5, { align: 'center' });
    posX += cols[3].width;

    // UOM
    totalUom = sanitizePdfText(item.uom || 'Nos');
    doc.text(totalUom, posX + cols[4].width / 2, y + 4.5, { align: 'center' });
    posX += cols[4].width;

    // Rate
    doc.text(formatCurrency(item.rate), posX + cols[5].width - 2, y + 4.5, { align: 'right' });
    posX += cols[5].width;

    // Disc %
    doc.text(parseFloat(item.discount_pct || 0) > 0 ? `${item.discount_pct}%` : '', posX + cols[6].width / 2, y + 4.5, { align: 'center' });
    posX += cols[6].width;

    // Discount Amount
    doc.text(parseFloat(item.discount_amount || 0) > 0 ? formatCurrency(item.discount_amount) : '', posX + cols[7].width - 2, y + 4.5, { align: 'right' });
    posX += cols[7].width;

    // Amount
    doc.setFont('helvetica', 'bold');
    doc.text(formatCurrency(item.amount), posX + cols[8].width - 2, y + 4.5, { align: 'right' });

    y += rowH;
    doc.line(MARGIN_X, y, MARGIN_X + CONTENT_WIDTH, y);
  });

  // Total Row at bottom of product table
  doc.setFillColor(...COLORS.headerBlue);
  doc.rect(MARGIN_X, y, CONTENT_WIDTH, 6, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);

  let totalX = MARGIN_X + cols[0].width;
  doc.text('Total', totalX + cols[1].width / 2, y + 4.2, { align: 'center' });
  doc.text(totalUom, MARGIN_X + cols[0].width + cols[1].width + cols[2].width + cols[3].width + cols[4].width / 2, y + 4.2, { align: 'center' });
  doc.text(formatCurrency(quotation.net_amount), MARGIN_X + CONTENT_WIDTH - 2, y + 4.2, { align: 'right' });

  y += 6;
  doc.line(MARGIN_X, y, MARGIN_X + CONTENT_WIDTH, y);

  // Vertical Borders for Product Table
  let gridX = MARGIN_X;
  cols.forEach(col => {
    doc.line(gridX, prodTableStartY, gridX, y);
    gridX += col.width;
  });
  doc.line(gridX, prodTableStartY, gridX, y);

  // ============================================================
  // TERMS & CONDITIONS (LEFT 70% / 133mm) AND GST SUMMARY (RIGHT 30% / 57mm)
  // DYNAMIC CONTENT-AWARE LAYOUT ENGINE
  // ============================================================
  const leftW = 133;
  const rightW = CONTENT_WIDTH - leftW; // 57mm
  const leftPadding = 3;
  const rightPadding = 3;
  const headingTopPad = 4.8;
  const headingBottomMargin = 3.8;
  const headingTotalH = headingTopPad + 3.2 + headingBottomMargin; // ~11.8mm
  const boxBottomPad = 3.5;
  const lineHeight = 3.6; // Line height for 8.2pt font
  const termSpacing = 2.4; // Clean space between numbered clauses

  const exactDefaultTerms = [
    '100% payment in advance is required along with a valid Purchase Order (PO) to confirm the order.',
    'Payments are non-refundable once the order has been confirmed and processing has begun.',
    'SIM card procurement, activation, and recharged/data charges shall be under the customer\'s scope.',
    'Delivery timelines are estimates only and subject to stock availability.',
    'Products/services provided are subject to a 3-year replacement warranty against manufacturing defects.',
    'This warranty does not cover normal wear and tear, misuse, or damage caused by improper handling.',
    'Replacement Policy: No returns after sales; defective products will be replaced only after inspection and verification, subject to warranty terms and conditions.',
  ];

  const rawTerms = (quotation.terms_conditions && quotation.terms_conditions.length > 0)
    ? quotation.terms_conditions
    : exactDefaultTerms;

  const validTerms = rawTerms
    .map((t) => sanitizePdfText(String(t || '').trim()))
    .filter((t) => t.length > 0);

  // Pre-calculate line wrapping and exact rendered height for every term
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);

  const parsedTerms = validTerms.map((rawTerm, idx) => {
    const cleanTerm = rawTerm.replace(/^\d{1,2}[\.\)\-]\s*/, '').replace(/\*\*/g, '').trim();
    const numPrefix = `${idx + 1}.  `;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    const numWidth = doc.getTextWidth(numPrefix);
    const textWidthMax = leftW - leftPadding - rightPadding - numWidth;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    // Safe text width with safety buffer so bold prefixes don't clip
    const textLines = doc.splitTextToSize(cleanTerm, textWidthMax - 1.2);
    const termHeight = textLines.length * lineHeight + termSpacing;

    return {
      index: idx,
      cleanTerm,
      numPrefix,
      numWidth,
      textLines,
      termHeight,
    };
  });

  const totalTermsNeededH = headingTotalH + parsedTerms.reduce((sum, t) => sum + t.termHeight, 0) + boxBottomPad;

  // Calculate available space on Page 1
  const wordsText = numberToWordsIndian(quotation.net_amount);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  const wordsLines = doc.splitTextToSize(wordsText, CONTENT_WIDTH - 6);
  const wordsBoxH = Math.max(13, 5.0 + wordsLines.length * 3.8 + 2.5);

  const bankBoxH = 34;
  const minSigH = 20;
  const frameBottomY = pageMarginTop + outerFrameHeight; // 284mm
  const bottomSectionsH = wordsBoxH + bankBoxH + minSigH;
  const maxAvailableSplitBoxH = frameBottomY - y - bottomSectionsH;

  // Minimum height for the GST summary
  const minSplitBoxH = quotation.gst_applicable && quotation.gst_type === 'CGST_SGST' ? 52 : 45;

  let page1Terms = [];
  let continuationTerms = [];
  let splitBoxH = minSplitBoxH;

  if (totalTermsNeededH <= maxAvailableSplitBoxH) {
    // All terms fit on Page 1!
    page1Terms = parsedTerms;
    splitBoxH = Math.max(minSplitBoxH, totalTermsNeededH);
  } else {
    // Partition terms: keep complete terms that fit on Page 1 without clipping
    let accumulatedH = headingTotalH;
    for (const item of parsedTerms) {
      if (accumulatedH + item.termHeight + boxBottomPad <= maxAvailableSplitBoxH) {
        page1Terms.push(item);
        accumulatedH += item.termHeight;
      } else {
        continuationTerms.push(item);
      }
    }

    if (page1Terms.length === 0) {
      // Extremely tight page (e.g. many product items): move all terms to continuation
      continuationTerms = parsedTerms;
      splitBoxH = minSplitBoxH;
    } else {
      splitBoxH = Math.max(minSplitBoxH, accumulatedH + boxBottomPad);
    }
  }

  // Split Vertical Divider Line
  doc.line(MARGIN_X + leftW, y, MARGIN_X + leftW, y + splitBoxH);

  // --- TERMS & CONDITIONS (LEFT SIDE) ---
  let termY = y + headingTopPad;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(0, 0, 0);
  doc.text('Terms & Conditions', MARGIN_X + leftPadding, termY);
  termY += (3.2 + headingBottomMargin);

  if (page1Terms.length === 0 && continuationTerms.length > 0) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8.2);
    doc.setTextColor(80, 80, 80);
    doc.text('Terms & Conditions continued on next page...', MARGIN_X + leftPadding, termY + 2);
    doc.setTextColor(0, 0, 0);
  } else {
    page1Terms.forEach((item) => {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.2);
      doc.text(item.numPrefix, MARGIN_X + leftPadding, termY);

      const startsWithReplacementPolicy = item.textLines[0].startsWith('Replacement Policy:');
      if (startsWithReplacementPolicy) {
        doc.setFont('helvetica', 'bold');
        doc.text('Replacement Policy:', MARGIN_X + leftPadding + item.numWidth, termY);
        const rpWidth = doc.getTextWidth('Replacement Policy:');
        doc.setFont('helvetica', 'normal');
        doc.text(item.textLines[0].substring('Replacement Policy:'.length), MARGIN_X + leftPadding + item.numWidth + rpWidth, termY);
      } else {
        doc.setFont('helvetica', 'normal');
        doc.text(item.textLines[0], MARGIN_X + leftPadding + item.numWidth, termY);
      }

      if (item.textLines.length > 1) {
        for (let l = 1; l < item.textLines.length; l++) {
          termY += lineHeight;
          doc.text(item.textLines[l], MARGIN_X + leftPadding + item.numWidth, termY);
        }
      }

      termY += lineHeight + termSpacing;
    });

    if (continuationTerms.length > 0) {
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(7.5);
      doc.setTextColor(100, 100, 100);
      doc.text('(Continued on next page...)', MARGIN_X + leftPadding, termY);
      doc.setTextColor(0, 0, 0);
    }
  }

  // --- GST & NET AMOUNT BREAKDOWN (RIGHT SIDE) ---
  const rx = MARGIN_X + leftW;
  const netRowH = 13;
  const gstSectionH = splitBoxH - netRowH;

  if (quotation.gst_applicable && quotation.gst_type === 'CGST_SGST') {
    const rowH = gstSectionH / 3;

    // Row 1: CGST
    let ry1 = y;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.text('CGST', rx + 4, ry1 + rowH / 2 + 1.5);
    doc.text(formatCurrency(quotation.cgst_amount), MARGIN_X + CONTENT_WIDTH - 3, ry1 + rowH / 2 + 1.5, { align: 'right' });
    doc.line(rx, ry1 + rowH, MARGIN_X + CONTENT_WIDTH, ry1 + rowH);

    // Row 2: SGST
    let ry2 = ry1 + rowH;
    doc.text('SGST', rx + 4, ry2 + rowH / 2 + 1.5);
    doc.text(formatCurrency(quotation.sgst_amount), MARGIN_X + CONTENT_WIDTH - 3, ry2 + rowH / 2 + 1.5, { align: 'right' });
    doc.line(rx, ry2 + rowH, MARGIN_X + CONTENT_WIDTH, ry2 + rowH);

  } else if (quotation.gst_applicable && quotation.gst_type === 'IGST') {
    const rowH = gstSectionH / 2;
    let ry1 = y;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.text('IGST', rx + 4, ry1 + rowH / 2 + 1.5);
    doc.text(formatCurrency(quotation.igst_amount), MARGIN_X + CONTENT_WIDTH - 3, ry1 + rowH / 2 + 1.5, { align: 'right' });
    doc.line(rx, ry1 + rowH, MARGIN_X + CONTENT_WIDTH, ry1 + rowH);
  }

  // Row: Net Amount Row at bottom of GST box (Light Blue Fill background)
  const netBoxY = y + splitBoxH - netRowH;
  doc.line(rx, netBoxY, MARGIN_X + CONTENT_WIDTH, netBoxY);

  // Fill Light Blue background for Net Amount row
  doc.setFillColor(...COLORS.headerBlue);
  doc.rect(rx, netBoxY, rightW, netRowH, 'F');
  doc.rect(rx, netBoxY, rightW, netRowH, 'S'); // border line

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(0, 0, 0);
  doc.text('Net Amount', rx + 4, netBoxY + netRowH / 2 + 1.5);
  doc.text(formatCurrency(quotation.net_amount), MARGIN_X + CONTENT_WIDTH - 3, netBoxY + netRowH / 2 + 1.5, { align: 'right' });

  // Advance y by splitBoxH
  y += splitBoxH;
  doc.line(MARGIN_X, y, MARGIN_X + CONTENT_WIDTH, y);

  // ============================================================
  // NET AMOUNT IN WORDS
  // ============================================================
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text('Net Amount in words', MARGIN_X + 3, y + 4.8);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  let wy = y + 9.2;
  wordsLines.forEach((wl) => {
    doc.text(wl, MARGIN_X + 3, wy);
    wy += 3.8;
  });

  y += wordsBoxH;
  doc.line(MARGIN_X, y, MARGIN_X + CONTENT_WIDTH, y);

  // ============================================================
  // BANK DETAILS & QR CODE
  // ============================================================
  const bankW = 140;
  const qrW = CONTENT_WIDTH - bankW; // 50mm

  doc.line(MARGIN_X + bankW, y, MARGIN_X + bankW, y + bankBoxH);

  let bY = y + 5.2;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);

  doc.text('Bank Name: Indian Overseas Bank', MARGIN_X + 3, bY);
  doc.text('Branch Name : ANNUR', MARGIN_X + 75, bY);
  bY += 5.2;

  doc.text('Account No : 000702000641107', MARGIN_X + 3, bY);
  doc.text('IFSC Code: IOBA0000007', MARGIN_X + 75, bY);
  bY += 5.2;

  doc.text('Account Name : EAGLE EYE SAFDRIVE PVT LTD', MARGIN_X + 3, bY);
  bY += 5.2;
  doc.text('Scan QR', MARGIN_X + 3, bY);
  bY += 5.2;
  doc.text('UPI ID : EAGLEEYESAFDRIVE@iob', MARGIN_X + 3, bY);

  // QR Code Image (Centered inside allocated box)
  try {
    const upiUri = 'upi://pay?pa=EAGLEEYESAFDRIVE@iob&pn=EAGLE%20EYE%20SAFDRIVE%20PVT%20LTD&cu=INR';
    const qrDataUrl = await QRCode.toDataURL(upiUri, { margin: 1, width: 100 });
    const qrSize = 25;
    doc.addImage(qrDataUrl, 'PNG', MARGIN_X + bankW + (qrW - qrSize) / 2, y + (bankBoxH - qrSize) / 2, qrSize, qrSize);
  } catch (err) {
    console.error('Failed to generate QR:', err);
  }

  y += bankBoxH;
  doc.line(MARGIN_X, y, MARGIN_X + CONTENT_WIDTH, y);

  // ============================================================
  // AUTHORISED SIGNATORY AREA & FOOTER
  // ============================================================
  const sigTopY = y;
  
  // Top right of signatory box
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text('For Eagle Eye Safdrive Pvt Ltd', MARGIN_X + CONTENT_WIDTH - 4, sigTopY + 6.5, { align: 'right' });

  // Bottom right of signatory box
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text('This is a system-generated document. Manual signature is not required.', MARGIN_X + CONTENT_WIDTH - 4, frameBottomY - 5.5, { align: 'right' });

  // Computer Generated Disclaimer Outside Box
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text('This is a Computer Generated Document', centerX, PAGE_HEIGHT - 6, { align: 'center' });

  // ============================================================
  // CONTINUATION PAGE: TERMS & CONDITIONS (IF OVERFLOW FROM PAGE 1)
  // ============================================================
  if (continuationTerms.length > 0) {
    doc.addPage();
    let cpY = pageMarginTop;

    // Outer Frame for continuation page
    doc.setDrawColor(...COLORS.borderColor);
    doc.setLineWidth(0.4);
    doc.rect(MARGIN_X, cpY, CONTENT_WIDTH, outerFrameHeight);

    // Mini Brand Header on Continuation Page
    if (effectiveLogo) {
      try {
        const imgProps = doc.getImageProperties(effectiveLogo);
        const maxH = 14;
        const maxW = 24;
        let imgH = maxH;
        let imgW = imgH * (imgProps.width / imgProps.height);
        if (imgW > maxW) {
          imgW = maxW;
          imgH = imgW / (imgProps.width / imgProps.height);
        }
        const logoY = cpY + 2 + (maxH - imgH) / 2;
        doc.addImage(effectiveLogo, 'PNG', MARGIN_X + 3, logoY, imgW, imgH);
      } catch {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(10);
        doc.text('Eagle Eye', MARGIN_X + 2, cpY + 7);
      }
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(0, 0, 0);
    doc.text('Eagle Eye Safdrive Pvt Ltd', centerX, cpY + 5.5, { align: 'center' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.text('GST No: 33AAICE7626B1ZX    Tel: +91 63692 58461    Email: info@safdrive.live', centerX, cpY + 10.5, { align: 'center' });

    cpY += 14.5;
    doc.line(MARGIN_X, cpY, MARGIN_X + CONTENT_WIDTH, cpY);

    // Banner
    doc.setFillColor(...COLORS.headerBlue);
    doc.rect(MARGIN_X, cpY, CONTENT_WIDTH, 6, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.text(sanitizePdfText(`QUOTATION NO : ${quotation.quotation_number || 'CQS/00231'} Dt ${qDateStr} - TERMS & CONDITIONS (CONTINUED)`), centerX, cpY + 4.2, { align: 'center' });
    doc.line(MARGIN_X, cpY + 6, MARGIN_X + CONTENT_WIDTH, cpY + 6);

    cpY += 6;

    // Render continuation terms across full width
    let contTermY = cpY + 6;
    const contTextWidth = CONTENT_WIDTH - 12;

    continuationTerms.forEach((item) => {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.2);
      const cNumWidth = doc.getTextWidth(item.numPrefix);
      doc.text(item.numPrefix, MARGIN_X + 4, contTermY);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.2);
      const cLines = doc.splitTextToSize(item.cleanTerm, contTextWidth - cNumWidth);

      const startsWithReplacementPolicy = cLines[0].startsWith('Replacement Policy:');
      if (startsWithReplacementPolicy) {
        doc.setFont('helvetica', 'bold');
        doc.text('Replacement Policy:', MARGIN_X + 4 + cNumWidth, contTermY);
        const rpWidth = doc.getTextWidth('Replacement Policy:');
        doc.setFont('helvetica', 'normal');
        doc.text(cLines[0].substring('Replacement Policy:'.length), MARGIN_X + 4 + cNumWidth + rpWidth, contTermY);
      } else {
        doc.text(cLines[0], MARGIN_X + 4 + cNumWidth, contTermY);
      }

      if (cLines.length > 1) {
        for (let l = 1; l < cLines.length; l++) {
          contTermY += lineHeight;
          doc.text(cLines[l], MARGIN_X + 4 + cNumWidth, contTermY);
        }
      }

      contTermY += lineHeight + termSpacing + 0.8;
    });

    // Disclaimer at bottom of continuation page
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.text('This is a system-generated document. Manual signature is not required.', MARGIN_X + CONTENT_WIDTH - 4, frameBottomY - 5.5, { align: 'right' });
    doc.text('This is a Computer Generated Document', centerX, PAGE_HEIGHT - 6, { align: 'center' });
  }

  // ============================================================
  // PAGE 2 – PRODUCT TECHNICAL SPECIFICATION (INCLUDED BY DEFAULT)
  // ============================================================
  if (quotation.include_tech_specs !== false) {
    doc.addPage();
    let p2Y = 12;

    // Header Logo & Company Info
    if (effectiveLogo) {
      try {
        const imgProps = doc.getImageProperties(effectiveLogo);
        const maxH = 15;
        const maxW = 25;
        let imgH = maxH;
        let imgW = imgH * (imgProps.width / imgProps.height);
        if (imgW > maxW) {
          imgW = maxW;
          imgH = imgW / (imgProps.width / imgProps.height);
        }
        doc.addImage(effectiveLogo, 'PNG', MARGIN_X + 3, p2Y, imgW, imgH);
      } catch {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(11);
        doc.text('Eagle Eye', MARGIN_X + 2, p2Y + 8);
      }
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.setTextColor(0, 0, 0);
    doc.text('EAGLE EYE SAFDRIVE PVT LTD', centerX, p2Y + 8, { align: 'center' });

    p2Y += 18;

    // Subtitle Banner
    const templateKey = String(quotation.tech_spec_template || 'default').toLowerCase();
    const combinedItemsDesc = (items || [])
      .map((it) => String(it.item_description || it.description || ''))
      .join(' ');
    const looksLikeCamera = /\b\d+\s*channel\b|ai processing|camera/i.test(combinedItemsDesc);
    const looksLikeTpms = !looksLikeCamera && /\btpms\b|tire pressure/i.test(combinedItemsDesc);
    const looksLikeParkingBalance =
      !looksLikeCamera && /\b(park(?:ing)?\s*balance|sm\s*1|sm\s*2|hv\s*1)\b/i.test(combinedItemsDesc);

    const isTpmsTemplate =
      templateKey === 'tpms' || (templateKey === 'default' && looksLikeTpms);
    const isParkingBalanceTemplate =
      templateKey === 'parking_balance' || (templateKey === 'default' && looksLikeParkingBalance);

    doc.setFontSize(10);
    const page2Subtitle = isTpmsTemplate
      ? 'TPMS Technical Specification'
      : isParkingBalanceTemplate
      ? 'Parking Balance Technical Specification'
      : 'Product Specification Technical Specification';
    doc.text(page2Subtitle, centerX, p2Y, { align: 'center' });
    doc.line(centerX - 42, p2Y + 1, centerX + 42, p2Y + 1);

    p2Y += 6;

    // 4 Column Technical Matrix (Total 190mm: 12 + 50 + 98 + 30)
    const specCols = [
      { name: 'No.', width: 12, align: 'center' },
      { name: 'Specification', width: 50, align: 'center' },
      { name: 'Technical Parameter', width: 98, align: 'center' },
      { name: 'Remark', width: 30, align: 'center' },
    ];

    // Table Header
    doc.rect(MARGIN_X, p2Y, CONTENT_WIDTH, 7);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);

    let sX = MARGIN_X;
    specCols.forEach(col => {
      doc.text(col.name, sX + col.width / 2, p2Y + 4.8, { align: 'center' });
      sX += col.width;
    });

    p2Y += 7;
    const specTableStartY = p2Y - 7;

    // Determine which product is selected (use first item's description)
    let productKey = '4 Channel Live';
    let cameraCount = 4;
    if (items && items.length > 0) {
      const firstDesc = items[0].item_description || items[0].description || '';
      productKey = getProductKeyFromDescription(firstDesc);
      const match = firstDesc.match(/(\d+)\s*Channel/i);
      if (match && match[1]) {
        cameraCount = parseInt(match[1], 10);
      }
    }

    const displaySize = quotation.display_size || '10-inch';
    const is7Inch = String(displaySize).toLowerCase().includes('7');
    const displayParam = is7Inch
      ? `${displaySize} IPS full viewing angle HD screen`
      : `${displaySize} IPS full viewing angle HD screen 16:10`;

    const is8ChannelLive = productKey === '8 Channel Live';

    // Detect selected TPMS model year(s) from line items (2006 / 2007 / 2008)
    const detectedTpmsYears = Array.from(
      new Set(
        (items || [])
          .map((it) => {
            const d = String(it.item_description || it.description || '');
            const m = d.match(/(?:Model Year:\s*|TPMS\s*)(2006|2007|2008)/i);
            return m ? m[1] : null;
          })
          .filter(Boolean)
      )
    );
    const tpmsModelName = detectedTpmsYears.length > 0
      ? detectedTpmsYears.map((yr) => `TPMS ${yr}-4`).join(', ')
      : 'TPMS 2006-4 / 2007-4 / 2008-4';

    const detectedParkingModels = Array.from(
      new Set(
        (items || [])
          .map((it) => {
            const d = String(it.item_description || it.description || '');
            const m = d.match(/\b(SM\s*1|SM\s*2|HV\s*1)\b/i);
            return m ? m[1].toUpperCase().replace(/\s+/g, ' ') : null;
          })
          .filter(Boolean)
      )
    );
    const parkBalanceModels = detectedParkingModels.length > 0
      ? detectedParkingModels.join(', ')
      : 'SM 1, SM 2, HV 1';

    // Technical Parameters — switch by quotation category/template
    const full19Specs = isTpmsTemplate
      ? [
          { no: '1',  spec: 'Model Name',               param: tpmsModelName, remark: '' },
          { no: '2',  spec: 'Description',              param: '4 Internal tire pressure sensors with display', remark: '' },
          { no: '3',  spec: 'Display Size',             param: '1.9 inch', remark: '' },
          { no: '4',  spec: 'Pressure Range',           param: '0-65 PSI, +-5 PSI', remark: '' },
          { no: '5',  spec: 'Temperature Range',        param: '-20°C to 85°C', remark: '' },
          { no: '6',  spec: 'Display Battery Capacity', param: '400mAh', remark: '' },
          { no: '7',  spec: 'Charging Type',            param: 'Solar Charging and Type-C USB Charging', remark: '' },
          { no: '8',  spec: 'Processor Used',           param: 'SNP 739D', remark: '' },
          { no: '9',  spec: 'Communication Type',       param: 'RF Frequency', remark: '' },
          { no: '10', spec: 'Transmission Frequency',   param: '433.92MHz', remark: '' },
          { no: '11', spec: 'Display Type',             param: 'TFT', remark: '' },
          { no: '12', spec: 'IP Rating',                param: 'IP67', remark: '' },
          { no: '13', spec: 'Range',                    param: '70m', remark: '' },
        ]
      : isParkingBalanceTemplate
      ? [
          { no: '1', spec: 'Product Category',     param: 'Park Balance Automatic Support-Wheel Stability System', remark: '' },
          { no: '2', spec: 'Model Variant(s)',     param: parkBalanceModels, remark: '' },
          { no: '3', spec: 'Monitored Parameters', param: 'Vehicle speed, tilt, lean rate and operating conditions', remark: '' },
          { no: '4', spec: 'Risk Detection',       param: 'Intelligent algorithm detects instability risks', remark: '' },
          { no: '5', spec: 'Support Deployment',   param: 'Automatic support-wheel deployment for ground support', remark: '' },
          { no: '6', spec: 'Wheel Retraction',     param: 'Retracts automatically when stability restored / speed rises', remark: '' },
          { no: '7', spec: 'Installation & Power', param: 'Easy retrofit and low power consumption', remark: '' },
          { no: '8', spec: 'Rider Experience',     param: 'Enhanced rider safety, confidence & natural riding experience', remark: '' },
        ]
      : is8ChannelLive
      ? [
          { no: '1',  spec: 'Display size',        param: '10-inch IPS full viewing angle HD screen 16:10', remark: '' },
          { no: '2',  spec: 'Resolution',           param: '1280*800, 8 Camera',                            remark: '' },
          { no: '3',  spec: 'System',               param: 'Linux',                                         remark: '' },
          { no: '4',  spec: 'Processor',            param: 'MTK6762 CORTEX-A53 Octa-core Processor 2GHz',   remark: '' },
          { no: '5',  spec: 'Storage Memory',       param: '2 TB',                                          remark: '' },
          { no: '6',  spec: 'Operating Memory',     param: '2 TB',                                          remark: '' },
          { no: '7',  spec: 'GPU Processor',        param: 'IMG GE8320, 650MHz',                            remark: '' },
          { no: '8',  spec: 'Calibration Method',   param: 'One-key Calibration, Remote Calibration',       remark: '' },
          { no: '9',  spec: 'Display Mode',         param: '4K',                                            remark: '' },
          { no: '10', spec: 'Tracking Method',      param: 'GPS+WiFi',                                      remark: '' },
          { no: '11', spec: 'Network',              param: '4G full Netcom supports external SIM card',     remark: '' },
          { no: '12', spec: 'WiFi',                 param: '720P, supports 802.11 b/g/n protocol',          remark: '' },
          { no: '13', spec: 'USB insert',           param: 'support 1 USB insert',                          remark: '' },
          { no: '14', spec: 'T F card',             param: 'Supports expansion up to 512GB',                remark: '' },
          { no: '15', spec: 'Car Setting',          param: 'Settings include system, screen, time, sound, language, network, ETC', remark: '' },
          { no: '16', spec: 'Operating Voltage',    param: '12-36V, nominal DC 24V',                        remark: '' },
          { no: '17', spec: 'Working Current',      param: 'About 8A (with 8 cameras)',                     remark: '' },
          { no: '18', spec: 'Working Temperature',  param: '-20-70 degrees',                                remark: '' },
          { no: '19', spec: 'Storage temperature',  param: '-40-85 degrees',                                remark: '' },
        ]
      : [
          { no: '1',  spec: 'Display size',        param: displayParam,                                     remark: '' },
          { no: '2',  spec: 'Resolution',           param: `1280*800, ${cameraCount} Camera`,               remark: '' },
          { no: '3',  spec: 'System',               param: 'Linux',                                         remark: '' },
          { no: '4',  spec: 'Processor',            param: 'MTK6762 CCRTEX-A53 Octa-core Processor 2GHz',   remark: '' },
          { no: '5',  spec: 'Storage Memory',       param: '128GB',                                         remark: '' },
          { no: '6',  spec: 'Operating Memory',     param: '2GB/4GB',                                       remark: '' },
          { no: '7',  spec: 'GPU Processor',        param: 'IMG GE8320, 650MHZ',                            remark: '' },
          { no: '8',  spec: 'Calibration Method',   param: 'One-key Calibration, Remote Calibration',       remark: '' },
          { no: '9',  spec: 'Display Mode',         param: '4K',                                            remark: '' },
          { no: '10', spec: 'Tracking Method',      param: 'GPS+ GLONASS+ AGPS',                            remark: '' },
          { no: '11', spec: 'Network',              param: '4G full Netcom supports external SIM card',     remark: '' },
          { no: '12', spec: 'WiFi',                 param: 'supports 802.11 b/g/n protocol',                remark: '' },
          { no: '13', spec: 'USB insert',           param: 'support 1 USB insert',                          remark: '' },
          { no: '14', spec: 'T F card',             param: 'Supports expansion up to 512GB',                remark: '' },
          { no: '15', spec: 'Car Setting',          param: 'Settings include system, screen, time, sound, language, network, ETC', remark: '' },
          { no: '16', spec: 'Operating Voltage',    param: 'DC 9-36V, nominal DC 24V',                      remark: '' },
          { no: '17', spec: 'Working Current',      param: `About 0.8A (with ${cameraCount}cameras)`,       remark: '' },
          { no: '18', spec: 'Working Temperature',  param: '-20-70 degrees',                                remark: '' },
          { no: '19', spec: 'Storage temperature',  param: '-40-85 degrees',                                remark: '' },
        ];

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);

    full19Specs.forEach((row) => {
      const cleanSpec = sanitizePdfText(row.spec);
      const cleanParam = sanitizePdfText(row.param);
      const cleanRemark = sanitizePdfText(row.remark);

      const specLines = doc.splitTextToSize(cleanSpec, specCols[1].width - 4);
      const paramLines = doc.splitTextToSize(cleanParam, specCols[2].width - 4);
      const remarkLines = doc.splitTextToSize(cleanRemark, specCols[3].width - 4);

      const maxLines = Math.max(specLines.length, paramLines.length, remarkLines.length, 1);
      const rowH = Math.max(12.4, maxLines * 5.2 + 3);

      doc.rect(MARGIN_X, p2Y, CONTENT_WIDTH, rowH);

      let px = MARGIN_X;
      const textY = maxLines > 1 ? p2Y + 5.5 : p2Y + (rowH / 2) + 1.2;

      // No.
      doc.text(row.no, px + specCols[0].width / 2, textY, { align: 'center' });
      px += specCols[0].width;

      // Spec
      doc.text(specLines, px + specCols[1].width / 2, textY, { align: 'center' });
      px += specCols[1].width;

      // Parameter
      doc.text(paramLines, px + specCols[2].width / 2, textY, { align: 'center' });
      px += specCols[2].width;

      // Remark
      doc.text(remarkLines, px + specCols[3].width / 2, textY, { align: 'center' });

      p2Y += rowH;
    });

    // Vertical Borders for Page 2
    let sGridX = MARGIN_X;
    specCols.forEach(col => {
      doc.line(sGridX, specTableStartY, sGridX, p2Y);
      sGridX += col.width;
    });
    doc.line(sGridX, specTableStartY, sGridX, p2Y);

    // TPMS Installation & Support Section below Page 2 specs table
    if (isTpmsTemplate) {
      p2Y += 8;
      const supportText = 'Our company will not carry out TPMS installation but will provide guidance and suggestions on sensor fitting, positioning and display placement, both in person and remotely.';
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      const supportLines = doc.splitTextToSize(sanitizePdfText(supportText), CONTENT_WIDTH - 10);
      const boxH = 11 + supportLines.length * 4.2 + 3;

      doc.setFillColor(...COLORS.lightBlueBg);
      doc.rect(MARGIN_X, p2Y, CONTENT_WIDTH, 7, 'F');
      doc.rect(MARGIN_X, p2Y, CONTENT_WIDTH, boxH);
      doc.line(MARGIN_X, p2Y + 7, MARGIN_X + CONTENT_WIDTH, p2Y + 7);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.setTextColor(...COLORS.navyHeader);
      doc.text('TPMS Installation & Support', MARGIN_X + 4, p2Y + 4.8);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(0, 0, 0);
      doc.text(`-  ${supportLines[0]}`, MARGIN_X + 4, p2Y + 12.2);
      if (supportLines.length > 1) {
        doc.text(supportLines.slice(1), MARGIN_X + 7.5, p2Y + 12.2 + 4.2);
      }
    }

    // Park Balance Technical Features Section below Page 2 specs table
    if (isParkingBalanceTemplate) {
      p2Y += 8;
      const pbFeatures = [
        'Continuously monitors vehicle speed, tilt, lean rate and operating conditions.',
        'Intelligent algorithm detects instability risks.',
        'Automatic support-wheel deployment provides additional ground support.',
        'Support wheels retract when stability is restored or speed increases.',
        'Enhanced rider safety and confidence.',
        'Easy retrofit and low power consumption.',
        'Natural riding experience.',
      ];

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      const wrappedBullets = pbFeatures.map((feat) =>
        doc.splitTextToSize(sanitizePdfText(feat), CONTENT_WIDTH - 12)
      );
      const totalBulletLines = wrappedBullets.reduce((sum, lines) => sum + lines.length, 0);
      const boxH = 11 + totalBulletLines * 4.5 + pbFeatures.length * 1.0 + 2;

      doc.setFillColor(...COLORS.lightBlueBg);
      doc.rect(MARGIN_X, p2Y, CONTENT_WIDTH, 7, 'F');
      doc.rect(MARGIN_X, p2Y, CONTENT_WIDTH, boxH);
      doc.line(MARGIN_X, p2Y + 7, MARGIN_X + CONTENT_WIDTH, p2Y + 7);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.setTextColor(...COLORS.navyHeader);
      doc.text('Park Balance Technical Features', MARGIN_X + 4, p2Y + 4.8);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(0, 0, 0);
      let bY = p2Y + 12.2;
      wrappedBullets.forEach((lines) => {
        doc.text(`-  ${lines[0]}`, MARGIN_X + 4, bY);
        if (lines.length > 1) {
          doc.text(lines.slice(1), MARGIN_X + 7.5, bY + 4.5);
        }
        bY += lines.length * 4.5 + 1.0;
      });
    }
  }

  // Return PDF Node Buffer
  const pdfOutput = doc.output('arraybuffer');
  return Buffer.from(pdfOutput);
}
