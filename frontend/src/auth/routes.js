export const homeForRole = (role) => ({
  customer: '/customer/profile',
  courier: '/partner/profile',
  admin: '/admin/dashboard'
}[role] || '/login');
