export const PRODUCT_OPTIONS = [
  '2 Channel Live',
  '2 Channel Recording',
  '4 Channel Live',
  '4 Channel Recording',
  '6 Channel Live',
  '8 Channel Live',
];

export const TPMS_PRODUCT_OPTIONS = [
  '4 Wheeler TPMS',
];

export const TPMS_MODEL_YEAR_OPTIONS = ['2006', '2007', '2008'];
export const DEFAULT_TPMS_MODEL_YEAR = '2006';

export function extractModelYearFromDescription(desc) {
  if (!desc) return null;
  const match = String(desc).match(/\(?\s*Model Year:\s*(2006|2007|2008)\s*\)?/i);
  return match ? match[1] : null;
}

export function applyModelYearToDescription(desc, modelYear) {
  const cleaned = String(desc || '')
    .replace(/\s*\(?\s*Model Year:\s*\d{4}\s*\)?/gi, '')
    .trim();
  if (!modelYear) return cleaned;
  return cleaned ? `${cleaned} (Model Year: ${modelYear})` : `(Model Year: ${modelYear})`;
}

export const PARKING_BALANCE_PRODUCT_OPTIONS = [
  'SM 1',
  'SM 2',
  'HV 1',
];

export const FIXED_CATEGORY_HSN_SAC = {
  tpms: '9026209090',
  parking_balance: '83022000',
};

export function getFixedHsnSacForCategory(category) {
  return FIXED_CATEGORY_HSN_SAC[category] || null;
}

export const CATEGORY_ITEM_CATALOG = {
  tpms: {
    '4 Wheeler TPMS': {
      description: '4 Internal tire pressure sensors with 1.9 inch TFT display (Solar & Type-C USB Charging, IP67, 433.92MHz RF, Guidance & Support Included)',
      hsn_sac: FIXED_CATEGORY_HSN_SAC.tpms,
      uom: 'Set',
      rate: 6500,
    },
  },
  parking_balance: {
    'SM 1': {
      description: 'Park Balance SM 1 - Intelligent Automatic Support-Wheel Stability System (Easy Retrofit, Low Power Consumption)',
      hsn_sac: FIXED_CATEGORY_HSN_SAC.parking_balance,
      uom: 'Set',
      rate: 4500,
    },
    'SM 2': {
      description: 'Park Balance SM 2 - Intelligent Automatic Support-Wheel Stability System (Easy Retrofit, Low Power Consumption)',
      hsn_sac: FIXED_CATEGORY_HSN_SAC.parking_balance,
      uom: 'Set',
      rate: 6500,
    },
    'HV 1': {
      description: 'Park Balance HV 1 - Heavy Variant Intelligent Automatic Support-Wheel Stability System (Easy Retrofit, Low Power Consumption)',
      hsn_sac: FIXED_CATEGORY_HSN_SAC.parking_balance,
      uom: 'Set',
      rate: 8500,
    },
  },
};

export function getCategoryProductOptions(category) {
  if (category === 'tpms') return TPMS_PRODUCT_OPTIONS;
  if (category === 'parking_balance') return PARKING_BALANCE_PRODUCT_OPTIONS;
  return PRODUCT_OPTIONS;
}

export function getCategoryPresetItem(category, optionKey) {
  const catalog = CATEGORY_ITEM_CATALOG[category];
  if (catalog && catalog[optionKey]) {
    return catalog[optionKey];
  }
  return null;
}

export function getProductOptionKeyForCategory(category, desc) {
  if (category === 'camera') {
    return getProductKeyFromDescription(desc);
  }
  const options = getCategoryProductOptions(category);
  const catalog = CATEGORY_ITEM_CATALOG[category] || {};
  const text = String(desc || '').trim();
  if (options.includes(text)) return text;
  const matched = options.find((opt) => {
    const presetDesc = catalog[opt]?.description;
    return (presetDesc && text.startsWith(presetDesc.slice(0, 28))) || text.toLowerCase().includes(opt.toLowerCase());
  });
  return matched || options[options.length - 1];
}

export function detectQuotationCategory(qData) {
  if (!qData) return 'camera';
  const template = String(qData.tech_spec_template || '').toLowerCase();
  if (template === 'tpms') return 'tpms';
  if (template === 'parking_balance') return 'parking_balance';

  const items = Array.isArray(qData.items) ? qData.items : [];
  const combinedDesc = items.map((it) => String(it.item_description || '')).join(' ').toLowerCase();
  if (combinedDesc.includes('tpms') || combinedDesc.includes('tire pressure')) return 'tpms';
  if (
    combinedDesc.includes('parking balance') ||
    combinedDesc.includes('park balance') ||
    /\b(sm\s*1|sm\s*2|hv\s*1)\b/i.test(combinedDesc)
  ) {
    return 'parking_balance';
  }
  return 'camera';
}

/**
 * Extracts the product option key from a full description or short name
 */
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

/**
 * Formats display size text for inclusion in product description (e.g. '7-inch' -> '7 inch')
 */
export function formatDisplaySizeText(displaySize) {
  if (!displaySize) return '';
  const str = String(displaySize).trim();
  if (str.toLowerCase().includes('7')) return '7 inch';
  if (str.toLowerCase().includes('10')) return '10 inch';
  return str.replace(/-/g, ' ');
}

/**
 * Generates the full complete item description based on product option key and display size
 */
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
 * Detects whether an item or material name refers to screw hardware.
 * Screws (Long Screw, Small Screw) are excluded from the Post-Installation Form's
 * material selection, usage, and return fields.
 */
export function isScrewMaterial(itemOrName) {
  if (!itemOrName) return false;
  const name = typeof itemOrName === 'string'
    ? itemOrName
    : (itemOrName.item_name || itemOrName.material_name || itemOrName.product_name || itemOrName.device_type || '');
  const sku = typeof itemOrName === 'object' ? (itemOrName.sku || '') : '';
  const n = String(name).toLowerCase().replace(/[-_()]/g, ' ').replace(/\s+/g, ' ').trim();
  const s = String(sku).toLowerCase();
  return (
    s.includes('screw') ||
    n === 'long screw' ||
    n === 'small screw' ||
    n === 'screw long' ||
    n === 'screw small' ||
    n.includes('long screw') ||
    n.includes('small screw') ||
    n.includes('screw')
  );
}
