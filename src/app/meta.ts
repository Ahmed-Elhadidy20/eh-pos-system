/** System identity, navigation and permission catalogue. Core code imports these names. */
export const PREFIX = 'possys';
export const USER_DOMAIN = 'users.' + PREFIX + '.app';
export const APP_TITLE = 'نظام نقاط البيع';
export const APP_ICON = '🛒';
export const ADMIN_EMAIL = 'elhaddidiahmed@gmail.com';

export const PERMS = [
  { group: 'المنتجات', key: 'products.view', label: 'عرض المنتجات والأقسام' },
  { group: 'المنتجات', key: 'products.edit', label: 'إضافة وتعديل المنتجات والأقسام' },
  { group: 'المخزون', key: 'stock.view', label: 'عرض المخزون وحركته' },
  { group: 'المخزون', key: 'stock.adjust', label: 'تسوية الجرد' },
  { group: 'المبيعات', key: 'sales.create', label: 'البيع من الكاشير' },
  { group: 'المبيعات', key: 'sales.view', label: 'عرض سجل المبيعات' },
  { group: 'المبيعات', key: 'returns.create', label: 'تسجيل المرتجعات' },
  { group: 'المشتريات', key: 'purchases.view', label: 'عرض المشتريات والموردين' },
  { group: 'المشتريات', key: 'purchases.edit', label: 'تسجيل مشتريات وإدارة الموردين' },
  { group: 'العملاء', key: 'customers.view', label: 'عرض العملاء' },
  { group: 'العملاء', key: 'customers.edit', label: 'إضافة وتعديل العملاء' },
  { group: 'العملاء', key: 'customers.pay', label: 'تحصيل مديونيات العملاء' },
  { group: 'الخزينة', key: 'shifts.manage', label: 'فتح وإغلاق وردية' },
  { group: 'الخزينة', key: 'shifts.view', label: 'عرض كل الورديات' },
  { group: 'الخزينة', key: 'cash.move', label: 'إيداع وسحب من الدرج' },
  { group: 'التقارير', key: 'reports.view', label: 'عرض التقارير' },
  { group: 'التقارير', key: 'costs.view', label: 'عرض سعر الشراء والربح' },
  { group: 'المبيعات', key: 'discounts.override', label: 'تجاوز حد الخصم بدون موافقة' },
  { group: 'المبيعات', key: 'returns.override', label: 'تنفيذ مرتجع بدون موافقة مدير' },
  { group: 'التقارير', key: 'expenses.manage', label: 'إدارة المصروفات' },
  { group: 'الإدارة', key: 'users.view', label: 'عرض المستخدمين والأدوار' },
  { group: 'الإدارة', key: 'users.edit', label: 'إدارة المستخدمين والأدوار' },
  { group: 'الإدارة', key: 'settings.edit', label: 'تعديل إعدادات المتجر' },
];
const all = PERMS.map((p) => p.key);
export const DEFAULT_ROLES: Record<string, { name: string; perms: string[] }> = {
  admin: { name: 'مدير النظام', perms: all },
  manager: { name: 'مدير فرع', perms: all.filter((p) => !['users.edit', 'settings.edit'].includes(p)) },
  cashier: {
    name: 'كاشير',
    perms: ['products.view', 'stock.view', 'sales.create', 'sales.view', 'returns.create', 'customers.view', 'customers.edit', 'customers.pay', 'shifts.manage', 'cash.move'],
  },
  stock: { name: 'أمين مخزن', perms: ['products.view', 'products.edit', 'stock.view', 'stock.adjust', 'purchases.view', 'purchases.edit', 'costs.view'] },
};
/** زائر الديمو: يجرّب الكاشير والمنتجات فقط — مفيش تقارير ولا ربح ولا عملاء ولا آجل ولا مشتريات ولا موردين. */
export const DEMO_PERMS = ['products.view', 'stock.view', 'sales.create', 'sales.view', 'shifts.manage'];
export const ROLE_LABELS: Record<string, string> = Object.fromEntries(Object.entries(DEFAULT_ROLES).map(([k, v]) => [k, v.name]));

export const NAV: { path: string; label: string; ico: string; perm?: string }[] = [
  { path: '/home', label: 'الرئيسية', ico: '🏠' },
  { path: '/cashier', label: 'الكاشير', ico: '🛒', perm: 'sales.create' },
  { path: '/sales', label: 'سجل المبيعات', ico: '🧾', perm: 'sales.view' },
  { path: '/products', label: 'المنتجات والأقسام', ico: '🏷️', perm: 'products.view' },
  { path: '/stock', label: 'المخزون', ico: '📦', perm: 'stock.view' },
  { path: '/purchases', label: 'المشتريات', ico: '🚚', perm: 'purchases.view' },
  { path: '/suppliers', label: 'الموردون', ico: '🏭', perm: 'purchases.view' },
  { path: '/customers', label: 'العملاء والآجل', ico: '👥', perm: 'customers.view' },
  { path: '/shifts', label: 'الورديات والخزينة', ico: '💵', perm: 'shifts.manage' },
  { path: '/expenses', label: 'المصروفات', ico: '🧮', perm: 'expenses.manage' },
  { path: '/reports', label: 'التقارير', ico: '📈', perm: 'reports.view' },
  { path: '/users', label: 'المستخدمون', ico: '🔐', perm: 'users.view' },
  { path: '/roles', label: 'الأدوار والصلاحيات', ico: '🛡️', perm: 'users.view' },
  { path: '/audit', label: 'سجل التغييرات', ico: '📜', perm: 'users.view' },
  { path: '/settings', label: 'الإعدادات', ico: '⚙️', perm: 'settings.edit' },
];

export const ORG_KEY = 'storeName';

export const SETTINGS_DEFAULTS = {
  storeName: 'سوبر ماركت النور',
  address: 'شارع الجيش، المنصورة',
  phone: '01001234567',
  planBasicPrice: '299',
  planProPrice: '499',
  taxRate: 0,
  receiptFooter: 'شكراً لزيارتكم',
  allowNegativeStock: false,
  defaultMinStock: 5,
  logo: '',
  printAgentUrl: 'http://127.0.0.1:9110',
  thermalAutoPrint: false,
  /** أقصى نسبة خصم يسمح بها الكاشير من غير موافقة مدير */
  maxDiscountPercent: 10,
  /** منع بيع صنف منتهي الصلاحية نهائياً */
  blockExpired: true,
  /** تنبيه قبل انتهاء الصلاحية بعدد أيام */
  expiryWarnDays: 7,
  expenseCategories: 'إيجار, كهرباء, مياه, رواتب, صيانة, نقل, نظافة, أخرى',
};
