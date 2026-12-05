import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { apiRequest, TOKEN_KEY } from '../api.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const token = localStorage.getItem(TOKEN_KEY);
    if (!token) {
      setLoading(false);
      return;
    }
    apiRequest('/auth/me')
      .then(({ user: currentUser }) => setUser(currentUser))
      .catch((requestError) => {
        if (requestError.status === 401 || requestError.status === 403) {
          localStorage.removeItem(TOKEN_KEY);
          return;
        }
        setError(requestError.message);
      })
      .finally(() => setLoading(false));
  }, []);

  const authenticate = async (path, credentials) => {
    const result = await apiRequest(path, {
      method: 'POST',
      body: JSON.stringify(credentials)
    });
    localStorage.setItem(TOKEN_KEY, result.token);
    setUser(result.user);
    setError('');
    return result.user;
  };

  const value = useMemo(() => ({
    user,
    loading,
    error,
    login: (credentials) => authenticate('/auth/login', credentials),
    register: (details) => authenticate('/auth/register', details),
    updateUser: (updatedUser) => setUser(updatedUser),
    logout: () => {
      localStorage.removeItem(TOKEN_KEY);
      setUser(null);
      setError('');
    }
  }), [user, loading, error]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth harus digunakan di dalam AuthProvider.');
  return context;
}
