import { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { PersonaConfig, getPersonaById } from '@/lib/personas';

interface AuthState {
  currentUser: PersonaConfig | null;
  isAuthenticated: boolean;
  login: (persona: string) => void;
  logout: () => void;
}

const STORAGE_KEY = '{{project_slug}}_auth_user';

const AuthContext = createContext<AuthState>({
  currentUser: null,
  isAuthenticated: false,
  login: () => {},
  logout: () => {},
});

export function AuthProvider({ children }: { children: ReactNode }) {
  const [currentUser, setCurrentUser] = useState<PersonaConfig | null>(null);

  useEffect(() => {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored) {
      const config = getPersonaById(stored);
      if (config) setCurrentUser(config);
    }
  }, []);

  function login(persona: string) {
    const config = getPersonaById(persona);
    if (config) {
      localStorage.setItem(STORAGE_KEY, persona);
      setCurrentUser(config);
    }
  }

  function logout() {
    localStorage.removeItem(STORAGE_KEY);
    setCurrentUser(null);
  }

  return (
    <AuthContext.Provider
      value={{ currentUser, isAuthenticated: !!currentUser, login, logout }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
