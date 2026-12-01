import { useState, useEffect, useRef } from 'react';
import { useAuth } from '../../hooks/useAuth';
import { getNextQuotationNumber, createQuotation, downloadQuotationPDF, pingServerWakeup, waitForServer } from '../../lib/api';
import {
  PRODUCT_OPTIONS,
  getFullProductDescription,
  getProductKeyFromDescription,
  getCategoryProductOptions,
  getCategoryPresetItem,
  getProductOptionKeyForCategory,
  detectQuotationCategory,
  getFixedHsnSacForCategory,
  TPMS_MODEL_YEAR_OPTIONS,
  DEFAULT_TPMS_MODEL_YEAR,
  extractModelYearFromDescription,
  applyModelYearToDescription,
} from '../../lib/productHelpers';
import {
  Plus,
  Trash2,
  Download,
  RefreshCw,
  FileText,
  CheckCircle2,
  AlertCircle,
  ShieldCheck,
  Camera,
  Gauge,
  Car,
} from 'lucide-react';

export { PRODUCT_OPTIONS };

const DEFAULT_TERMS = [
  '100% payment in advance is required along with a valid Purchase Order (PO) to confirm the order.',
  'Payments are non-refundable once the order has been confirmed and processing has begun.',
  'SIM card procurement, activation, and recharge/data charges shall be under the customer\'s scope.',
  'Delivery timelines are estimates only and subject to stock availability.',
  'Products/services provided are subject to a 3-year replacement warranty against manufacturing defects.',
  'This warranty does not cover normal wear and tear, misuse, or damage caused by improper handling.',
  'Replacement Policy: No returns after sales; defective products will be replaced only after inspection and verification, subject to warranty terms and conditions.',
];

// For TPMS & Parking Balance: omit the SIM card condition (3rd) and set 2-year replacement warranty
const TPMS_AND_PARKING_TERMS = [
  '100% payment in advance is required along with a valid Purchase Order (PO) to confirm the order.',
  'Payments are non-refundable once the order has been confirmed and processing has begun.',
  'Delivery timelines are estimates only and subject to stock availability.',
  'Products/services provided are subject to a 2-year replacement warranty against manufacturing defects.',
  'This warranty does not cover normal wear and tear, misuse, or damage caused by improper handling.',
  'Replacement Policy: No returns after sales; defective products will be replaced only after inspection and verification, subject to warranty terms and conditions.',
];

const TPMS_TERMS = [
  ...TPMS_AND_PARKING_TERMS,
  'TPMS Installation & Support: Our company will not carry out TPMS installation but will provide guidance and suggestions on sensor fitting, positioning and display placement, both in person and remotely.',
];

const PARKING_BALANCE_TERMS = [
  ...TPMS_AND_PARKING_TERMS,
  'Customer Suitability: Elderly customers and persons with disabilities are advised to take a demo ride before purchase. Our company does not hold specific suitability certifications for these users.',
];

const QUOTATION_CATEGORIES = [
  {
    id: 'camera',
    label: 'Camera',
    icon: Camera,
    badge: 'Camera Quotation',
    subtitle: 'Create traditional professional Eagle Eye Safdrive camera quotations with exact reference layout and GST calculations.',
    defaultTechSpecTemplate: 'default',
    defaultTerms: DEFAULT_TERMS,
  },
  {
    id: 'tpms',
    label: 'TPMS',
    icon: Gauge,
    badge: 'TPMS Quotation',
    subtitle: 'Create Tire Pressure Monitoring System (TPMS) quotations with sensor configurations, GST calculations, and PDF export.',
    defaultTechSpecTemplate: 'tpms',
    defaultTerms: TPMS_TERMS,
  },
  {
    id: 'parking_balance',
    label: 'Parking Balance',
    icon: Car,
    badge: 'Parking Balance Quotation',
    subtitle: 'Create Park Balance support-wheel stability system quotations (SM 1, SM 2, HV 1) with technical features, GST calculations, and PDF export.',
    defaultTechSpecTemplate: 'parking_balance',
    defaultTerms: PARKING_BALANCE_TERMS,
  },
];

function createDefaultItemsForCategory(category, displaySize = '10-inch') {
  if (category === 'tpms') {
    const preset = getCategoryPresetItem('tpms', '4 Wheeler TPMS');
    return [
      {
        id: String(Date.now()),
        product_option: '4 Wheeler TPMS',
        model_year: DEFAULT_TPMS_MODEL_YEAR,
        item_description: applyModelYearToDescription(preset.description, DEFAULT_TPMS_MODEL_YEAR),
        hsn_sac: preset.hsn_sac,
        qty: 1,
        uom: preset.uom,
        rate: preset.rate,
        discount_pct: 0,
      },
    ];
  }
  if (category === 'parking_balance') {
    const preset = getCategoryPresetItem('parking_balance', 'SM 1');
    return [
      {
        id: String(Date.now()),
        product_option: 'SM 1',
        item_description: preset.description,
        hsn_sac: preset.hsn_sac,
        qty: 1,
        uom: preset.uom,
        rate: preset.rate,
        discount_pct: 0,
      },
    ];
  }
  return [
    {
      id: '1',
      product_option: '2 Channel Live',
      item_description: getFullProductDescription('2 Channel Live', displaySize),
      hsn_sac: '852589',
      qty: 1,
      uom: 'Nos',
      rate: 22000,
      discount_pct: 0,
    },
  ];
}

function getDefaultCategoryMeta(category) {
  return QUOTATION_CATEGORIES.find((c) => c.id === category) || QUOTATION_CATEGORIES[0];
}

export default function QuotationGenerator({ onNavigateToHistory, onBackToChecklists } = {}) {
  const { session } = useAuth();
  const token = session?.access_token;

  const [loading, setLoading] = useState(false);
  const [successMsg, setSuccessMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [createdQuotationId, setCreatedQuotationId] = useState(null);

  // Form State
  const [customerName, setCustomerName] = useState('');
  const [contactPerson, setContactPerson] = useState('');
  const [address, setAddress] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [gstNumber, setGstNumber] = useState('');
  const [quotationNumber, setQuotationNumber] = useState('');
  const [quotationDate, setQuotationDate] = useState(() => new Date().toISOString().split('T')[0]);

  const [activeCategory, setActiveCategory] = useState('camera'); // 'camera' | 'tpms' | 'parking_balance'
  const categoryDraftsRef = useRef({});

  // Category-specific configuration fields
  const [tpmsConfig, setTpmsConfig] = useState({
    sensorType: 'Internal Valve Sensors',
    wheelConfig: '4 Wheeler',
    pressureUnit: 'PSI',
  });

  // Terms & Specs
  const [terms, setTerms] = useState(DEFAULT_TERMS);
  const [includeTechSpecs, setIncludeTechSpecs] = useState(true);
  const [techSpecTemplate, setTechSpecTemplate] = useState('default');
  const [displaySize, setDisplaySize] = useState('10-inch'); // '7-inch' | '10-inch'

  // Dynamic Product Items
  const [items, setItems] = useState(() => createDefaultItemsForCategory('camera', '10-inch'));

  // GST State
  const [gstApplicable, setGstApplicable] = useState(true);
  const [gstType, setGstType] = useState('CGST_SGST'); // 'CGST_SGST' | 'IGST'
  const [cgstPct, setCgstPct] = useState(9);
  const [sgstPct, setSgstPct] = useState(9);
  const [igstPct, setIgstPct] = useState(18);

  // Load next quotation number on mount
  useEffect(() => {
    fetchNextQuotationNumber();
  }, [token]);

  // Support reopening saved quotations from Quotation History (restoring GST number & details)
  useEffect(() => {
    const loadReopenedQuotation = (qData) => {
      if (!qData) return;
      setCustomerName(qData.customer_name || '');
      setContactPerson(qData.contact_person || '');
      setAddress(qData.address || '');
      setPhoneNumber(qData.phone_number || '');
      // Restore Customer GST number exactly as saved
      setGstNumber(qData.gst_number || qData.customer_gst || '');
      if (qData.quotation_date) setQuotationDate(qData.quotation_date);
      setGstApplicable(qData.gst_applicable !== undefined ? Boolean(qData.gst_applicable) : true);
      if (qData.gst_type) setGstType(qData.gst_type);
      if (qData.cgst_pct !== undefined) setCgstPct(parseFloat(qData.cgst_pct) || 9);
      if (qData.sgst_pct !== undefined) setSgstPct(parseFloat(qData.sgst_pct) || 9);
      if (qData.igst_pct !== undefined) setIgstPct(parseFloat(qData.igst_pct) || 18);
      if (qData.display_size) setDisplaySize(qData.display_size);
      if (qData.include_tech_specs !== undefined) setIncludeTechSpecs(Boolean(qData.include_tech_specs));
      if (qData.tech_spec_template) setTechSpecTemplate(qData.tech_spec_template);
      if (Array.isArray(qData.terms_conditions) && qData.terms_conditions.length > 0) {
        setTerms(qData.terms_conditions);
      }
      const reopenedCategory = detectQuotationCategory(qData);
      const fixedHsn = getFixedHsnSacForCategory(reopenedCategory);
      setActiveCategory(reopenedCategory);
      if (Array.isArray(qData.items) && qData.items.length > 0) {
        setItems(qData.items.map((it, idx) => {
          const prodOpt = getProductOptionKeyForCategory(reopenedCategory, it.item_description);
          const isFourWheelerTpms = reopenedCategory === 'tpms' && prodOpt === '4 Wheeler TPMS';
          const parsedYear = isFourWheelerTpms
            ? (it.model_year || extractModelYearFromDescription(it.item_description) || DEFAULT_TPMS_MODEL_YEAR)
            : undefined;
          return {
            id: String(idx + 1),
            product_option: prodOpt,
            ...(isFourWheelerTpms ? { model_year: parsedYear } : {}),
            item_description: isFourWheelerTpms
              ? applyModelYearToDescription(it.item_description, parsedYear)
              : it.item_description,
            hsn_sac: fixedHsn || it.hsn_sac || '852589',
            qty: it.qty || 1,
            uom: it.uom || 'Nos',
            rate: it.rate || 0,
            discount_pct: it.discount_pct || 0,
          };
        }));
      }
      setSuccessMsg(`Quotation ${qData.quotation_number || ''} restored into generator with customer GST number.`);
    };

    try {
      const stored = sessionStorage.getItem('ee_reopen_quotation');
      if (stored) {
        sessionStorage.removeItem('ee_reopen_quotation');
        loadReopenedQuotation(JSON.parse(stored));
      }
    } catch (e) {
      console.warn('Could not read reopened quotation from sessionStorage:', e);
    }

    const handleCustomReopen = (e) => {
      if (e.detail) loadReopenedQuotation(e.detail);
    };
    window.addEventListener('ee_reopen_quotation_event', handleCustomReopen);
    return () => window.removeEventListener('ee_reopen_quotation_event', handleCustomReopen);
  }, []);

  const fetchNextQuotationNumber = async () => {
    if (!token) return;
    try {
      const res = await getNextQuotationNumber(token);
      if (res.quotationNumber) {
        setQuotationNumber(res.quotationNumber);
      }
    } catch (err) {
      console.error('Error getting next quotation number:', err);
    }
  };

  const handleDisplaySizeChange = (newSize) => {
    setDisplaySize(newSize);
    setItems((prevItems) =>
      prevItems.map((item) => {
        const prodKey = getProductKeyFromDescription(item.product_option || item.item_description);
        if (prodKey === '2 Channel Live' || prodKey === '2 Channel Recording') {
          return {
            ...item,
            item_description: getFullProductDescription(prodKey, newSize),
          };
        }
        return item;
      })
    );
  };

  const handleCategorySwitch = (nextCategory) => {
    if (nextCategory === activeCategory) return;

    // Save current category draft so switching back preserves unsaved edits
    categoryDraftsRef.current[activeCategory] = {
      items,
      terms,
      includeTechSpecs,
      techSpecTemplate,
      displaySize,
    };

    const nextMeta = getDefaultCategoryMeta(nextCategory);
    const fixedHsn = getFixedHsnSacForCategory(nextCategory);
    const savedDraft = categoryDraftsRef.current[nextCategory];

    if (savedDraft) {
      setItems(
        fixedHsn
          ? savedDraft.items.map((it) => ({ ...it, hsn_sac: fixedHsn }))
          : savedDraft.items
      );
      setTerms(savedDraft.terms);
      setIncludeTechSpecs(savedDraft.includeTechSpecs);
      setTechSpecTemplate(savedDraft.techSpecTemplate);
      setDisplaySize(savedDraft.displaySize);
    } else {
      setItems(createDefaultItemsForCategory(nextCategory, displaySize));
      setTerms(nextMeta.defaultTerms);
      setIncludeTechSpecs(true);
      setTechSpecTemplate(nextMeta.defaultTechSpecTemplate);
    }

    setActiveCategory(nextCategory);
    setSuccessMsg('');
    setErrorMsg('');
    setCreatedQuotationId(null);
  };

  // Add Item Row
  const addItem = () => {
    if (activeCategory === 'tpms') {
      const preset = getCategoryPresetItem('tpms', '4 Wheeler TPMS');
      setItems([
        ...items,
        {
          id: String(Date.now()),
          product_option: '4 Wheeler TPMS',
          model_year: DEFAULT_TPMS_MODEL_YEAR,
          item_description: applyModelYearToDescription(preset.description, DEFAULT_TPMS_MODEL_YEAR),
          hsn_sac: preset.hsn_sac,
          qty: 1,
          uom: preset.uom,
          rate: 0,
          discount_pct: 0,
        },
      ]);
      return;
    }

    if (activeCategory === 'parking_balance') {
      const preset = getCategoryPresetItem('parking_balance', 'SM 1');
      setItems([
        ...items,
        {
          id: String(Date.now()),
          product_option: 'SM 1',
          item_description: preset.description,
          hsn_sac: preset.hsn_sac,
          qty: 1,
          uom: preset.uom,
          rate: 0,
          discount_pct: 0,
        },
      ]);
      return;
    }

    setItems([
      ...items,
      {
        id: String(Date.now()),
        product_option: '2 Channel Live',
        item_description: getFullProductDescription('2 Channel Live', displaySize),
        hsn_sac: '852589',
        qty: 1,
        uom: 'Nos',
        rate: 0,
        discount_pct: 0,
      }
    ]);
  };

  // Remove Item Row
  const removeItem = (index) => {
    if (items.length <= 1) {
      alert('At least one product item is required');
      return;
    }
    setItems(items.filter((_, i) => i !== index));
  };

  // Update Item Row
  const updateItem = (index, field, value) => {
    const fixedHsn = getFixedHsnSacForCategory(activeCategory);
    if (field === 'hsn_sac' && fixedHsn) {
      return;
    }
    const updated = [...items];
    if (activeCategory === 'camera') {
      if (field === 'item_description' || field === 'product_option') {
        const prodKey = getProductKeyFromDescription(value);
        updated[index].product_option = prodKey;
        updated[index].item_description = getFullProductDescription(prodKey, displaySize);
      } else {
        updated[index][field] = value;
      }
    } else if (field === 'product_option') {
      updated[index].product_option = value;
      const preset = getCategoryPresetItem(activeCategory, value);
      if (preset) {
        const isFourWheelerTpms = activeCategory === 'tpms' && value === '4 Wheeler TPMS';
        const nextYear = isFourWheelerTpms
          ? (updated[index].model_year || DEFAULT_TPMS_MODEL_YEAR)
          : undefined;
        if (isFourWheelerTpms) {
          updated[index].model_year = nextYear;
        } else {
          delete updated[index].model_year;
        }
        updated[index].item_description = isFourWheelerTpms
          ? applyModelYearToDescription(preset.description, nextYear)
          : preset.description;
        updated[index].hsn_sac = fixedHsn || preset.hsn_sac;
        updated[index].uom = preset.uom;
        if (preset.rate > 0 || !updated[index].rate) {
          updated[index].rate = preset.rate;
        }
      }
    } else if (field === 'model_year') {
      updated[index].model_year = value;
      updated[index].item_description = applyModelYearToDescription(updated[index].item_description, value);
    } else {
      updated[index][field] = value;
    }
    setItems(updated);
  };

  // Calculations (GST-Inclusive Rate Model)
  const calculateRowTotal = (item) => {
    const qty = parseFloat(item.qty) || 0;
    const rate = parseFloat(item.rate) || 0;
    const discPct = parseFloat(item.discount_pct) || 0;
    const rawTotal = qty * rate;
    const discAmt = rawTotal * (discPct / 100);
    return {
      discAmt: discAmt,
      amount: rawTotal - discAmt,
    };
  };

  const totalInclusive = items.reduce((sum, item) => sum + calculateRowTotal(item).amount, 0);

  let subtotal = totalInclusive;
  let cgstAmount = 0;
  let sgstAmount = 0;
  let igstAmount = 0;

  if (gstApplicable) {
    if (gstType === 'CGST_SGST') {
      const totalGstRate = ((parseFloat(cgstPct) || 0) + (parseFloat(sgstPct) || 0)) / 100;
      subtotal = Math.round((totalInclusive / (1 + totalGstRate)) * 100) / 100;
      const totalGst = Math.round((totalInclusive - subtotal) * 100) / 100;
      cgstAmount = Math.round((totalGst / 2) * 100) / 100;
      sgstAmount = Math.round((totalGst - cgstAmount) * 100) / 100;
    } else if (gstType === 'IGST') {
      const totalGstRate = (parseFloat(igstPct) || 0) / 100;
      subtotal = Math.round((totalInclusive / (1 + totalGstRate)) * 100) / 100;
      igstAmount = Math.round((totalInclusive - subtotal) * 100) / 100;
    }
  }

  const netAmount = gstApplicable
    ? Math.round((subtotal + cgstAmount + sgstAmount + igstAmount) * 100) / 100
    : totalInclusive;

  // Amount in Words (Client-side helper)
  const numberToWordsClient = (num) => {
    if (!num || isNaN(num)) return 'Zero Only';
    const single = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'];
    const teen = ['Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
    const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

    const roundNum = Math.floor(Math.abs(num));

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

    return (words.trim() || 'Zero') + ' Rupees Only';
  };

  // Submit & Generate Quotation
  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!customerName.trim()) {
      setErrorMsg('Customer name is required');
      return;
    }
    if (items.some(i => !i.item_description.trim())) {
      setErrorMsg('Item description is required for all products');
      return;
    }

    setLoading(true);
    setErrorMsg('');
    setSuccessMsg('');

    // ── Render Free-tier cold-start fix ─────────────────────────────────────
    // Always fire the background wakeup ping (cached after first call).
    pingServerWakeup();

    // If the server just became cold, wait for it to wake up (up to 40 s)
    // before submitting, so we don't get a 502 from the proxy.
    setSuccessMsg('Connecting to server… please wait.');
    const serverUp = await waitForServer(40000);
    setSuccessMsg('');
    if (!serverUp) {
      setErrorMsg('Server is not responding. Please try again in a moment or check the backend status on Render.');
      setLoading(false);
      return;
    }
    // ────────────────────────────────────────────────────────────────────────

    const payload = {
      customer_name: customerName.trim(),
      contact_person: contactPerson.trim(),
      address: address.trim(),
      phone_number: phoneNumber.trim(),
      gst_number: gstNumber.trim(),
      quotation_number: quotationNumber.trim(),
      quotation_date: quotationDate,
      gst_applicable: gstApplicable,
      gst_type: gstApplicable ? gstType : 'NONE',
      cgst_pct: parseFloat(cgstPct) || 0,
      sgst_pct: parseFloat(sgstPct) || 0,
      igst_pct: parseFloat(igstPct) || 0,
      terms_conditions: terms.filter(t => t.trim().length > 0),
      include_tech_specs: includeTechSpecs,
      tech_spec_template: techSpecTemplate,
      display_size: displaySize,
      items: items.map(item => {
        if (activeCategory === 'camera') {
          const prodKey = getProductKeyFromDescription(item.product_option || item.item_description);
          const fullDesc = getFullProductDescription(prodKey, displaySize);
          return {
            item_description: fullDesc,
            hsn_sac: item.hsn_sac.trim(),
            qty: parseFloat(item.qty) || 1,
            uom: item.uom || 'Nos',
            rate: parseFloat(item.rate) || 0,
            discount_pct: parseFloat(item.discount_pct) || 0,
          };
        }
        const fixedHsn = getFixedHsnSacForCategory(activeCategory);
        const prodOption = getProductOptionKeyForCategory(activeCategory, item.product_option || item.item_description);
        const isFourWheelerTpms = activeCategory === 'tpms' && prodOption === '4 Wheeler TPMS';
        const selectedModelYear = isFourWheelerTpms ? (item.model_year || DEFAULT_TPMS_MODEL_YEAR) : '';
        const finalDesc = isFourWheelerTpms
          ? applyModelYearToDescription(item.item_description.trim(), selectedModelYear)
          : item.item_description.trim();
        return {
          item_description: finalDesc,
          ...(isFourWheelerTpms ? { model_year: selectedModelYear } : {}),
          hsn_sac: fixedHsn || item.hsn_sac.trim(),
          qty: parseFloat(item.qty) || 1,
          uom: item.uom || 'Nos',
          rate: parseFloat(item.rate) || 0,
          discount_pct: parseFloat(item.discount_pct) || 0,
        };
      }),
    };

    try {
      const res = await createQuotation(token, payload);
      setSuccessMsg(`Quotation ${res.quotation.quotation_number} generated successfully!`);
      setCreatedQuotationId(res.quotation.id);

      // Auto download generated PDF
      await triggerDownload(res.quotation.id, res.quotation.quotation_number);
    } catch (err) {
      console.error('Error generating quotation:', err);
      const rawMsg = err.message || '';
      let displayMsg = rawMsg || 'Failed to generate quotation. Please try again.';
      if (rawMsg.includes('401') || rawMsg.includes('Invalid') || rawMsg.includes('expired')) {
        displayMsg = 'Session expired. Please sign out and sign in again, then retry.';
      } else if (rawMsg.includes('403')) {
        displayMsg = 'Access denied. Your account does not have permission to create quotations.';
      }
      setErrorMsg(displayMsg);
    } finally {
      setLoading(false);
    }
  };

  // Download PDF Helper
  const triggerDownload = async (quotationId, qNo) => {
    try {
      const blob = await downloadQuotationPDF(token, quotationId);
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `EagleEye_Quotation_${(qNo || quotationNumber).replace(/\//g, '-')}.pdf`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      a.remove();
    } catch (err) {
      console.error('Download PDF failed:', err);
      alert('Could not download PDF. Please try again.');
    }
  };

  // Reset Form
  const resetForm = () => {
    const activeMeta = getDefaultCategoryMeta(activeCategory);
    delete categoryDraftsRef.current[activeCategory];
    setCustomerName('');
    setContactPerson('');
    setAddress('');
    setPhoneNumber('');
    setGstNumber('');
    setQuotationDate(new Date().toISOString().split('T')[0]);
    setDisplaySize('10-inch');
    setItems(createDefaultItemsForCategory(activeCategory, '10-inch'));
    setGstApplicable(true);
    setGstType('CGST_SGST');
    setCgstPct(9);
    setSgstPct(9);
    setIgstPct(18);
    setTerms(activeMeta.defaultTerms);
    setIncludeTechSpecs(true);
    setTechSpecTemplate(activeMeta.defaultTechSpecTemplate);
    setSuccessMsg('');
    setErrorMsg('');
    setCreatedQuotationId(null);
    fetchNextQuotationNumber();
  };

  const activeCategoryMeta = getDefaultCategoryMeta(activeCategory);
  const categoryProductOptions = getCategoryProductOptions(activeCategory);
  const fixedCategoryHsnSac = getFixedHsnSacForCategory(activeCategory);

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      {/* Quotation Category Tabs (Camera | TPMS | Parking Balance) */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-2 rounded-2xl border border-gray-200 shadow-xs">
        <div className="flex flex-wrap items-center gap-1.5 w-full sm:w-auto">
          {QUOTATION_CATEGORIES.map((category) => {
            const Icon = category.icon;
            const isActive = activeCategory === category.id;
            return (
              <button
                key={category.id}
                type="button"
                onClick={() => handleCategorySwitch(category.id)}
                className={`flex-1 sm:flex-initial px-3.5 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition cursor-pointer ${
                  isActive
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'text-gray-600 hover:text-navy hover:bg-gray-100'
                }`}
              >
                <Icon size={15} className="shrink-0" />
                <span>{category.label}</span>
              </button>
            );
          })}
        </div>

        <span className="hidden md:inline-flex items-center px-3 py-1 rounded-full text-[11px] font-semibold bg-blue-50 text-blue-700 border border-blue-200">
          {activeCategoryMeta.badge}
        </span>
      </div>

      {/* Header Banner */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-navy flex flex-wrap items-center gap-2">
            <FileText className="w-7 h-7 text-blue-600" />
            <span>Quotation Generator (PDF)</span>
            <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
              {activeCategoryMeta.label}
            </span>
          </h1>
          <p className="text-sm text-gray-500 mt-1">
            {activeCategoryMeta.subtitle}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          {onBackToChecklists && (
            <button
              type="button"
              onClick={onBackToChecklists}
              className="px-3.5 py-2 text-xs font-semibold text-gray-700 bg-gray-100 hover:bg-gray-200 border border-gray-200 rounded-lg flex items-center gap-1.5 transition cursor-pointer"
            >
              <span>&larr; Back to Checklists</span>
            </button>
          )}

          {onNavigateToHistory && (
            <button
              type="button"
              onClick={onNavigateToHistory}
              className="px-3.5 py-2 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg flex items-center gap-1.5 transition cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Quotation History</span>
            </button>
          )}

          <button
            type="button"
            onClick={resetForm}
            className="px-3.5 py-2 text-xs font-medium text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-lg flex items-center gap-1.5 transition cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Reset Form
          </button>

          {createdQuotationId && (
            <button
              type="button"
              onClick={() => triggerDownload(createdQuotationId, quotationNumber)}
              className="px-4 py-2 text-xs font-bold text-white bg-green-600 hover:bg-green-700 rounded-lg flex items-center gap-1.5 transition shadow-sm cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" /> Download PDF
            </button>
          )}
        </div>
      </div>

      {/* Notifications */}
      {successMsg && (
        <div className="p-4 bg-green-50 border border-green-200 text-green-800 rounded-xl flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="w-5 h-5 text-green-600 flex-shrink-0" />
            <span className="font-medium text-sm">{successMsg}</span>
          </div>
          {onNavigateToHistory && (
            <button
              type="button"
              onClick={onNavigateToHistory}
              className="text-xs font-bold text-green-800 hover:text-green-950 underline cursor-pointer shrink-0"
            >
              View in Quotation History &rarr;
            </button>
          )}
        </div>
      )}

      {errorMsg && (
        <div className="p-4 bg-red-50 border border-red-200 text-red-800 rounded-xl flex items-center gap-3">
          <AlertCircle className="w-5 h-5 text-red-600 flex-shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Form Container */}
      <form onSubmit={handleSubmit} className="space-y-6">
        
        {/* 1. CUSTOMER DETAILS SECTION */}
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6 space-y-4">
          <h2 className="text-lg font-semibold text-navy border-b pb-2 flex items-center gap-2">
            <span className="w-6 h-6 rounded-full bg-blue-100 text-blue-700 flex items-center justify-center text-xs font-bold">1</span>
            Customer & Quotation Details
          </h2>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Quotation Number <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                value={quotationNumber}
                readOnly
                placeholder="Auto-generated (e.g. CQS/00238)"
                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm bg-gray-100 font-mono font-bold text-blue-900 cursor-not-allowed select-none shadow-xs"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Quotation Date <span className="text-red-500">*</span>
              </label>
              <input
                type="date"
                value={quotationDate}
                onChange={(e) => setQuotationDate(e.target.value)}
                required
                className="w-full px-3 py-2 border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Customer / Company Name <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                placeholder="e.g. ABC Logistics Pvt Ltd"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                required
                className="w-full px-3 py-2 border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Contact Person
              </label>
              <input
                type="text"
                placeholder="e.g. Mr. Rajesh Kumar"
                value={contactPerson}
                onChange={(e) => setContactPerson(e.target.value)}
                className="w-full px-3 py-2 border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Billing Address
              </label>
              <textarea
                rows={2}
                placeholder="Complete address details..."
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="w-full px-3 py-2 border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Phone Number
              </label>
              <input
                type="tel"
                placeholder="+91 98765 43210"
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
                className="w-full px-3 py-2 border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                GST Number (Optional)
              </label>
              <input
                type="text"
                placeholder="e.g. 33AAAAA0000A1Z5"
                value={gstNumber}
                onChange={(e) => setGstNumber(e.target.value)}
                className="w-full px-3 py-2 border rounded-lg text-sm uppercase focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>
        </div>

        {/* 2. DYNAMIC PRODUCTS TABLE */}
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6 space-y-4">
          <div className="flex items-center justify-between border-b pb-2">
            <h2 className="text-lg font-semibold text-navy flex items-center gap-2">
              <span className="w-6 h-6 rounded-full bg-blue-100 text-blue-700 flex items-center justify-center text-xs font-bold">2</span>
              Product & Service Items
            </h2>
            <button
              type="button"
              onClick={addItem}
              className="px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg flex items-center gap-1.5 transition shadow-sm"
            >
              <Plus className="w-4 h-4" /> Add Product Item
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-navy text-white uppercase text-[11px] tracking-wider">
                  <th className="p-2.5 text-center w-10">S.No</th>
                  <th className="p-2.5 min-w-[240px]">Item Description</th>
                  <th className="p-2.5 w-28">HSN/SAC</th>
                  <th className="p-2.5 w-20 text-center">QTY</th>
                  <th className="p-2.5 w-20 text-center">UOM</th>
                  <th className="p-2.5 w-32 text-right">Rate (₹ Incl. GST)</th>
                  <th className="p-2.5 w-20 text-center">Disc %</th>
                  <th className="p-2.5 w-28 text-right">Discount (₹)</th>
                  <th className="p-2.5 w-28 text-right">Amount (₹)</th>
                  <th className="p-2.5 w-12 text-center">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200 border-b">
                {items.map((item, index) => {
                  const { discAmt, amount } = calculateRowTotal(item);
                  return (
                    <tr key={item.id || index} className="hover:bg-gray-50">
                      <td className="p-2 text-center font-bold text-gray-500">{index + 1}</td>
                      
                      <td className="p-2 min-w-[280px]">
                        <select
                          value={
                            activeCategory === 'camera'
                              ? getProductKeyFromDescription(item.product_option || item.item_description)
                              : getProductOptionKeyForCategory(activeCategory, item.product_option || item.item_description)
                          }
                          onChange={(e) => updateItem(index, 'product_option', e.target.value)}
                          required
                          className="w-full px-2.5 py-1.5 border border-gray-300 rounded-md text-xs font-semibold text-gray-800 bg-white focus:ring-2 focus:ring-blue-500 focus:border-blue-500 cursor-pointer shadow-xs"
                        >
                          <option value="" disabled>-- Select Product --</option>
                          {categoryProductOptions.map((prod) => (
                            <option key={prod} value={prod}>
                              {prod}
                            </option>
                          ))}
                        </select>
                        {activeCategory === 'camera' ? (
                          <p className="text-[11px] text-gray-600 mt-1.5 leading-relaxed bg-gray-50 p-2 rounded border border-gray-100 font-normal">
                            {getFullProductDescription(item.product_option || item.item_description, displaySize)}
                          </p>
                        ) : (
                          <>
                            {activeCategory === 'tpms' &&
                              getProductOptionKeyForCategory('tpms', item.product_option || item.item_description) === '4 Wheeler TPMS' && (
                                <div className="mt-1.5 flex items-center gap-2">
                                  <label className="text-[11px] font-semibold text-gray-600 whitespace-nowrap">
                                    Model Year:
                                  </label>
                                  <select
                                    value={item.model_year || DEFAULT_TPMS_MODEL_YEAR}
                                    onChange={(e) => updateItem(index, 'model_year', e.target.value)}
                                    aria-label={`Model Year for item ${index + 1}`}
                                    className="px-2.5 py-1 border border-gray-300 rounded-md text-xs font-semibold text-gray-800 bg-white focus:ring-2 focus:ring-blue-500 focus:border-blue-500 cursor-pointer"
                                  >
                                    {TPMS_MODEL_YEAR_OPTIONS.map((yr) => (
                                      <option key={yr} value={yr}>
                                        {yr}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                              )}
                            <textarea
                              rows={2}
                              value={item.item_description}
                              onChange={(e) => updateItem(index, 'item_description', e.target.value)}
                              placeholder="Enter detailed product or service description..."
                              required
                              className="w-full text-[11px] text-gray-700 mt-1.5 leading-relaxed bg-gray-50 p-2 rounded border border-gray-200 font-normal focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                            />
                          </>
                        )}
                      </td>

                      <td className="p-2">
                        <input
                          type="text"
                          value={fixedCategoryHsnSac || item.hsn_sac}
                          onChange={(e) => updateItem(index, 'hsn_sac', e.target.value)}
                          readOnly={Boolean(fixedCategoryHsnSac)}
                          aria-readonly={Boolean(fixedCategoryHsnSac)}
                          title={fixedCategoryHsnSac ? `Fixed HSN/SAC code (${fixedCategoryHsnSac})` : undefined}
                          className={`w-full px-2 py-1 border rounded text-xs text-center ${
                            fixedCategoryHsnSac
                              ? 'bg-gray-100 text-gray-700 border-gray-200 font-mono cursor-not-allowed focus:outline-none'
                              : ''
                          }`}
                        />
                      </td>

                      <td className="p-2">
                        <input
                          type="number"
                          min="0.01"
                          step="any"
                          value={item.qty}
                          onChange={(e) => updateItem(index, 'qty', e.target.value)}
                          required
                          className="w-full px-2 py-1 border rounded text-xs text-center font-semibold"
                        />
                      </td>

                      <td className="p-2">
                        <select
                          value={item.uom}
                          onChange={(e) => updateItem(index, 'uom', e.target.value)}
                          className="w-full px-1 py-1 border rounded text-xs text-center"
                        >
                          <option value="Nos">Nos</option>
                          <option value="Set">Set</option>
                          <option value="Pcs">Pcs</option>
                          <option value="Units">Units</option>
                          <option value="Lot">Lot</option>
                        </select>
                      </td>

                      <td className="p-2">
                        <input
                          type="number"
                          min="0"
                          step="any"
                          value={item.rate}
                          onChange={(e) => updateItem(index, 'rate', e.target.value)}
                          required
                          className="w-full px-2 py-1 border rounded text-xs text-right font-mono font-semibold"
                        />
                      </td>

                      <td className="p-2">
                        <input
                          type="number"
                          min="0"
                          max="100"
                          step="any"
                          value={item.discount_pct}
                          onChange={(e) => updateItem(index, 'discount_pct', e.target.value)}
                          className="w-full px-2 py-1 border rounded text-xs text-center"
                        />
                      </td>

                      <td className="p-2 text-right font-mono text-gray-600">
                        ₹{discAmt.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </td>

                      <td className="p-2 text-right font-mono font-bold text-blue-900">
                        ₹{amount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </td>

                      <td className="p-2 text-center">
                        <button
                          type="button"
                          onClick={() => removeItem(index)}
                          className="p-1 text-red-500 hover:text-red-700 hover:bg-red-50 rounded transition"
                          title="Remove Item"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Prominent Display Size selection banner for 2-channel Camera products */}
          {activeCategory === 'camera' && items.some(i => ['2 Channel Live', '2 Channel Recording'].includes(getProductKeyFromDescription(i.product_option || i.item_description))) && (
            <div className="mt-4 p-4 bg-blue-50 border-2 border-blue-300 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm animate-fade-in">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-lg bg-blue-600 text-white font-bold flex items-center justify-center text-xs shadow-xs">
                  2CH
                </div>
                <div>
                  <h4 className="text-xs font-bold text-navy">Display Size Selection (2-Channel Product)</h4>
                  <p className="text-[11px] text-gray-600">
                    Select the display screen size for the Page 2 Technical Specifications table ({displaySize === '7-inch' ? '7-inch IPS full viewing angle HD screen' : '10-inch IPS full viewing angle HD screen 16:10'}).
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <label htmlFor="displaySizeSelectMain" className="text-xs font-bold text-gray-700 whitespace-nowrap">
                  Display Size:
                </label>
                <select
                  id="displaySizeSelectMain"
                  value={displaySize}
                  onChange={(e) => handleDisplaySizeChange(e.target.value)}
                  className="px-4 py-2 border-2 border-blue-400 rounded-lg text-xs font-bold text-blue-900 bg-white focus:ring-2 focus:ring-blue-500 cursor-pointer shadow-xs"
                >
                  <option value="7-inch">7-inch</option>
                  <option value="10-inch">10-inch</option>
                </select>
              </div>
            </div>
          )}

          {/* TPMS Configuration Fields */}
          {activeCategory === 'tpms' && (
            <div className="mt-4 p-4 bg-blue-50 border border-blue-200 rounded-xl space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-blue-600 text-white font-bold flex items-center justify-center text-[11px] shadow-xs">
                    TPMS
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-navy">TPMS Quotation Configuration</h4>
                    <p className="text-[11px] text-gray-600">
                      Configure sensor type, axle count, and unit; click &ldquo;Apply to First Item&rdquo; to append to item description.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const summary = `(${tpmsConfig.sensorType}, ${tpmsConfig.wheelConfig}, ${tpmsConfig.pressureUnit} Monitoring)`;
                    setItems((prev) =>
                      prev.map((it, idx) => {
                        if (idx !== 0) return it;
                        const cleaned = String(it.item_description || '')
                          .replace(/\s*\([^)]*Monitoring\)\s*/gi, ' ')
                          .replace(/\s*\(?\s*Model Year:\s*\d{4}\s*\)?/gi, '')
                          .trim();
                        const withConfig = `${cleaned} ${summary}`.trim();
                        const nextDesc = it.model_year
                          ? applyModelYearToDescription(withConfig, it.model_year)
                          : withConfig;
                        return { ...it, item_description: nextDesc };
                      })
                    );
                  }}
                  className="px-3 py-1.5 text-xs font-semibold text-blue-700 bg-white hover:bg-blue-100 border border-blue-300 rounded-lg transition cursor-pointer"
                >
                  Apply to First Item
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-gray-700 mb-1">Sensor Mounting Type</label>
                  <select
                    value={tpmsConfig.sensorType}
                    onChange={(e) => setTpmsConfig((prev) => ({ ...prev, sensorType: e.target.value }))}
                    className="w-full px-3 py-1.5 border border-gray-300 rounded-lg text-xs font-semibold text-gray-800 bg-white focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="External Cap Sensors">External Cap Sensors</option>
                    <option value="Internal Valve Sensors">Internal Valve Sensors</option>
                    <option value="Heavy-Duty Flow-Through Sensors">Heavy-Duty Flow-Through Sensors</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-gray-700 mb-1">Vehicle / Wheel Configuration</label>
                  <select
                    value={tpmsConfig.wheelConfig}
                    onChange={(e) => setTpmsConfig((prev) => ({ ...prev, wheelConfig: e.target.value }))}
                    className="w-full px-3 py-1.5 border border-gray-300 rounded-lg text-xs font-semibold text-gray-800 bg-white focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="4 Wheeler">4 Wheeler</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-gray-700 mb-1">Pressure Alert Unit</label>
                  <select
                    value={tpmsConfig.pressureUnit}
                    onChange={(e) => setTpmsConfig((prev) => ({ ...prev, pressureUnit: e.target.value }))}
                    className="w-full px-3 py-1.5 border border-gray-300 rounded-lg text-xs font-semibold text-gray-800 bg-white focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="PSI">PSI</option>
                    <option value="Bar">Bar</option>
                    <option value="kPa">kPa</option>
                  </select>
                </div>
              </div>
            </div>
          )}

          {/* Park Balance Brochure Overview & Suitability Info */}
          {activeCategory === 'parking_balance' && (
            <div className="mt-4 p-4 bg-blue-50 border border-blue-200 rounded-xl space-y-2.5">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-blue-600 text-white font-bold flex items-center justify-center text-[11px] shadow-xs">
                  PB
                </div>
                <div>
                  <h4 className="text-xs font-bold text-navy">Park Balance Technical Features (Included in PDF)</h4>
                  <p className="text-[11px] text-gray-600">
                    Available Models: <span className="font-semibold text-gray-800">SM 1</span>, <span className="font-semibold text-gray-800">SM 2</span>, <span className="font-semibold text-gray-800">HV 1</span> &bull; Fixed HSN/SAC: <span className="font-mono font-semibold text-gray-800">83022000</span>
                  </p>
                </div>
              </div>
              <ul className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-1 text-[11px] text-gray-700 list-disc pl-5">
                <li>Continuously monitors vehicle speed, tilt, lean rate and operating conditions.</li>
                <li>Intelligent algorithm detects instability risks.</li>
                <li>Automatic support-wheel deployment provides additional ground support.</li>
                <li>Support wheels retract when stability is restored or speed increases.</li>
                <li>Enhanced rider safety and confidence.</li>
                <li>Easy retrofit and low power consumption.</li>
                <li>Natural riding experience.</li>
              </ul>
            </div>
          )}
        </div>

        {/* 3. TAX & SUMMARY SECTION */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          
          {/* GST Controls */}
          <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6 space-y-4">
            <h2 className="text-lg font-semibold text-navy border-b pb-2 flex items-center gap-2">
              <span className="w-6 h-6 rounded-full bg-blue-100 text-blue-700 flex items-center justify-center text-xs font-bold">3</span>
              GST & Tax Setup
            </h2>

            <div className="flex items-center gap-3">
              <input
                type="checkbox"
                id="gstApplicable"
                checked={gstApplicable}
                onChange={(e) => setGstApplicable(e.target.checked)}
                className="w-4 h-4 text-blue-600 rounded focus:ring-blue-500"
              />
              <label htmlFor="gstApplicable" className="text-sm font-semibold text-gray-800">
                GST Applicable on this quotation
              </label>
            </div>

            {gstApplicable && (
              <div className="space-y-4 pt-2 border-t">
                <div className="flex items-center gap-6">
                  <label className="flex items-center gap-2 text-sm font-medium text-gray-700 cursor-pointer">
                    <input
                      type="radio"
                      name="gstType"
                      value="CGST_SGST"
                      checked={gstType === 'CGST_SGST'}
                      onChange={() => setGstType('CGST_SGST')}
                      className="text-blue-600 focus:ring-blue-500"
                    />
                    CGST + SGST (Intrastate Tamil Nadu)
                  </label>

                  <label className="flex items-center gap-2 text-sm font-medium text-gray-700 cursor-pointer">
                    <input
                      type="radio"
                      name="gstType"
                      value="IGST"
                      checked={gstType === 'IGST'}
                      onChange={() => setGstType('IGST')}
                      className="text-blue-600 focus:ring-blue-500"
                    />
                    IGST (Interstate Outside TN)
                  </label>
                </div>

                {gstType === 'CGST_SGST' && (
                  <div className="grid grid-cols-2 gap-4 bg-blue-50/50 p-4 rounded-lg border border-blue-100">
                    <div>
                      <label className="block text-xs font-semibold text-gray-700 mb-1">CGST Rate (%)</label>
                      <input
                        type="number"
                        step="any"
                        value={cgstPct}
                        onChange={(e) => setCgstPct(e.target.value)}
                        className="w-full px-3 py-1.5 border rounded text-sm font-bold text-center"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-gray-700 mb-1">SGST Rate (%)</label>
                      <input
                        type="number"
                        step="any"
                        value={sgstPct}
                        onChange={(e) => setSgstPct(e.target.value)}
                        className="w-full px-3 py-1.5 border rounded text-sm font-bold text-center"
                      />
                    </div>
                  </div>
                )}

                {gstType === 'IGST' && (
                  <div className="bg-blue-50/50 p-4 rounded-lg border border-blue-100">
                    <label className="block text-xs font-semibold text-gray-700 mb-1">IGST Rate (%)</label>
                    <input
                      type="number"
                      step="any"
                      value={igstPct}
                      onChange={(e) => setIgstPct(e.target.value)}
                      className="w-full px-3 py-1.5 border rounded text-sm font-bold text-center max-w-[200px]"
                    />
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Live Summary Box */}
          <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6 space-y-3 flex flex-col justify-between">
            <h2 className="text-lg font-semibold text-navy border-b pb-2">Financial Summary</h2>

            <div className="space-y-2 text-sm">
              <div className="flex justify-between text-gray-600">
                <span>Taxable Sub Total:</span>
                <span className="font-mono font-semibold">₹{subtotal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
              </div>

              {gstApplicable && gstType === 'CGST_SGST' && (
                <>
                  <div className="flex justify-between text-gray-600">
                    <span>CGST ({cgstPct}%):</span>
                    <span className="font-mono">₹{cgstAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                  </div>
                  <div className="flex justify-between text-gray-600">
                    <span>SGST ({sgstPct}%):</span>
                    <span className="font-mono">₹{sgstAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                  </div>
                </>
              )}

              {gstApplicable && gstType === 'IGST' && (
                <div className="flex justify-between text-gray-600">
                  <span>IGST ({igstPct}%):</span>
                  <span className="font-mono">₹{igstAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                </div>
              )}

              <div className="pt-2 border-t flex justify-between items-center text-lg font-bold text-blue-900 bg-blue-50 p-3 rounded-lg">
                <span>NET AMOUNT:</span>
                <span className="font-mono text-xl">₹{netAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
              </div>

              <div className="text-xs text-gray-500 pt-1">
                <span className="font-semibold text-gray-700">Amount in Words:</span> {numberToWordsClient(netAmount)}
              </div>
            </div>
          </div>
        </div>

        {/* 4. TERMS & CONDITIONS AND PAGE 2 OPTIONS */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          
          {/* Terms & Conditions */}
          <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6 space-y-4">
            <h2 className="text-lg font-semibold text-navy border-b pb-2 flex items-center gap-2">
              <span className="w-6 h-6 rounded-full bg-blue-100 text-blue-700 flex items-center justify-center text-xs font-bold">4</span>
              Terms & Conditions (Editable)
            </h2>

            <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
              {terms.map((term, index) => (
                <div key={index} className="flex items-start gap-2">
                  <span className="text-xs font-bold text-gray-500 mt-2">{index + 1}.</span>
                  <textarea
                    rows={2}
                    value={term}
                    onChange={(e) => {
                      const newTerms = [...terms];
                      newTerms[index] = e.target.value;
                      setTerms(newTerms);
                    }}
                    className="w-full p-2 border rounded text-xs focus:ring-1 focus:ring-blue-500"
                  />
                  <button
                    type="button"
                    onClick={() => setTerms(terms.filter((_, i) => i !== index))}
                    className="p-1 text-gray-400 hover:text-red-500 mt-2"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setTerms([...terms, 'New term requirement...'])}
              className="text-xs font-semibold text-blue-600 hover:text-blue-800 flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" /> Add Term
            </button>
          </div>

          {/* Page 2 Technical Specs Option */}
          <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6 space-y-4">
            <h2 className="text-lg font-semibold text-navy border-b pb-2 flex items-center gap-2">
              <span className="w-6 h-6 rounded-full bg-blue-100 text-blue-700 flex items-center justify-center text-xs font-bold">5</span>
              Technical Specifications (Page 2 Optional)
            </h2>

            <div className="flex items-center gap-3">
              <input
                type="checkbox"
                id="includeTechSpecs"
                checked={includeTechSpecs}
                onChange={(e) => setIncludeTechSpecs(e.target.checked)}
                className="w-4 h-4 text-blue-600 rounded focus:ring-blue-500"
              />
              <label htmlFor="includeTechSpecs" className="text-sm font-semibold text-gray-800">
                Include Product Technical Specifications Table on Page 2
              </label>
            </div>

            {includeTechSpecs && (
              <div className="p-4 bg-gray-50 rounded-lg border space-y-3">
                <label className="block text-xs font-semibold text-gray-700">
                  Select Technical Specification Template:
                </label>
                <select
                  value={techSpecTemplate}
                  onChange={(e) => setTechSpecTemplate(e.target.value)}
                  className="w-full p-2 border rounded text-xs bg-white"
                >
                  <option value="default">AIS-140 GPS Tracker / Camera Specifications</option>
                  <option value="speed_governor">Electronic Speed Governor (SLD) Specifications</option>
                  <option value="tpms">TPMS Technical Specifications</option>
                  <option value="parking_balance">Parking Balance Technical Specifications</option>
                </select>
                <p className="text-xs text-gray-500">
                  Adds a 4-column technical matrix table (No. | Specification | Technical Parameter | Remark) to the generated PDF.
                </p>
              </div>
            )}

            {/* Display Size selection for 2-channel Camera products */}
            {activeCategory === 'camera' && items.some(i => ['2 Channel Live', '2 Channel Recording'].includes(getProductKeyFromDescription(i.product_option || i.item_description))) && (
              <div className="p-4 bg-blue-50/70 rounded-lg border border-blue-200 space-y-2">
                <label htmlFor="displaySizeSelect" className="block text-xs font-bold text-navy">
                  Display Size Option (2-Camera Product):
                </label>
                <select
                  id="displaySizeSelect"
                  value={displaySize}
                  onChange={(e) => handleDisplaySizeChange(e.target.value)}
                  className="w-full p-2.5 border border-gray-300 rounded-lg text-xs font-semibold text-gray-800 bg-white focus:ring-2 focus:ring-blue-500 cursor-pointer shadow-xs"
                >
                  <option value="7-inch">7-inch</option>
                  <option value="10-inch">10-inch</option>
                </select>
                <p className="text-[11px] text-gray-600">
                  Configures the Display Size parameter on Page 2 Technical Specifications table ({displaySize === '7-inch' ? '7-inch IPS full viewing angle HD screen' : '10-inch IPS full viewing angle HD screen 16:10'}).
                </p>
              </div>
            )}

            {/* Bank Details Banner Notice */}
            <div className="p-4 bg-blue-50/60 rounded-lg border border-blue-100 text-xs text-blue-900 space-y-1">
              <div className="font-bold flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-blue-600" />
                Automatic Bank & UPI QR Integration
              </div>
              <p>
                The generated PDF automatically embeds Eagle Eye Safdrive's official Indian Overseas Bank details and UPI QR code (<code className="bg-blue-100 px-1 rounded">EAGLEEYESAFDRIVE@iob</code>).
              </p>
            </div>
          </div>
        </div>

        {/* SUBMIT BUTTON */}
        <div className="flex justify-end gap-4 pt-4">
          <button
            type="submit"
            disabled={loading}
            className="px-8 py-3 bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm rounded-xl shadow-md transition flex items-center gap-2 disabled:opacity-50"
          >
            {loading ? (
              <>
                <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                Generating PDF...
              </>
            ) : (
              <>
                <FileText className="w-5 h-5" />
                Generate & Save Quotation PDF
              </>
            )}
          </button>
        </div>

      </form>
    </div>
  );
}
