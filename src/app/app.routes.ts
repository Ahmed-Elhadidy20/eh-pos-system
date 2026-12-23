import { Routes } from '@angular/router';
import { Denied, homeGuard, permGuard } from './core/shell';

/** تحميل كسول مع محاولة تانية: لو الشبكة قطعت أول مرة الصفحة ما تعلّقش، بنعيد المحاولة بعد لحظة. */
const lazy = <T>(loader: () => Promise<T>) => async () => {
  try { return await loader(); }
  catch (e) {
    await new Promise((r) => setTimeout(r, 700));
    return await loader();
  }
};
export const routes: Routes = [
  { path: '', pathMatch: 'full', canActivate: [homeGuard], children: [] },
  { path: 'home', loadComponent: lazy(() => import('./pages/home').then((m) => m.Home)) },
  { path: 'welcome', loadComponent: lazy(() => import('./pages/welcome').then((m) => m.Welcome)) },
  { path: 'demo', redirectTo: 'home', pathMatch: 'full' },
  { path: 'cashier', canActivate: [permGuard], data: { perm: 'sales.view' }, loadComponent: () => import('./pages/cashier').then((m) => m.Cashier) },
  { path: 'sales', canActivate: [permGuard], data: { perm: 'sales.view' }, loadComponent: () => import('./pages/sales').then((m) => m.Sales) },
  { path: 'products', canActivate: [permGuard], data: { perm: 'products.view' }, loadComponent: () => import('./pages/products').then((m) => m.Products) },
  { path: 'stock', canActivate: [permGuard], data: { perm: 'stock.view' }, loadComponent: () => import('./pages/stock').then((m) => m.Stock) },
  { path: 'purchases', canActivate: [permGuard], data: { perm: 'purchases.view' }, loadComponent: () => import('./pages/purchases').then((m) => m.Purchases) },
  { path: 'suppliers', canActivate: [permGuard], data: { perm: 'purchases.view' }, loadComponent: () => import('./pages/suppliers').then((m) => m.Suppliers) },
  { path: 'customers', canActivate: [permGuard], data: { perm: 'customers.view' }, loadComponent: () => import('./pages/customers').then((m) => m.Customers) },
  { path: 'shifts', canActivate: [permGuard], data: { perm: 'shifts.manage' }, loadComponent: () => import('./pages/shifts').then((m) => m.Shifts) },
  { path: 'expenses', canActivate: [permGuard], data: { perm: 'expenses.manage' }, loadComponent: () => import('./core/admin-pages').then((m) => m.Expenses) },
  { path: 'reports', canActivate: [permGuard], data: { perm: 'reports.view' }, loadComponent: () => import('./pages/reports').then((m) => m.Reports) },
  { path: 'users', canActivate: [permGuard], data: { perm: 'users.view' }, loadComponent: () => import('./core/admin-pages').then((m) => m.UsersPage) },
  { path: 'roles', canActivate: [permGuard], data: { perm: 'users.view' }, loadComponent: () => import('./core/admin-pages').then((m) => m.RolesPage) },
  { path: 'audit', canActivate: [permGuard], data: { perm: 'users.view' }, loadComponent: () => import('./pages/audit').then((m) => m.Audit) },
  { path: 'settings', canActivate: [permGuard], data: { perm: 'settings.edit' }, loadComponent: () => import('./pages/settings').then((m) => m.Settings) },
  { path: 'denied', component: Denied },
  { path: '**', redirectTo: '' },
];
