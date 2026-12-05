export const homeForRole = (role) => ({
  customer: '/customer/order',
  courier: '/courier/dashboard',
  admin: '/admin/dashboard'
}[role] || '/login');
