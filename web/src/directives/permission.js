import { useAuthStore } from '../stores/auth.js';

export const permission = {
  mounted(el, binding) {
    const auth = useAuthStore();
    const roles = Array.isArray(binding.value) ? binding.value : [binding.value];
    if (!roles.includes(auth.user?.role)) {
      el.parentNode?.removeChild(el);
    }
  },
};
