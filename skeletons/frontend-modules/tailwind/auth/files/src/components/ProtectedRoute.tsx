import { Navigate } from 'react-router-dom';
import { ReactNode } from 'react';
import { useAuth } from '@/context/AuthContext';

interface ProtectedRouteProps {
  children: ReactNode;
  path: string;
}

export default function ProtectedRoute({ children, path }: ProtectedRouteProps) {
  const { currentUser, isAuthenticated } = useAuth();

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  if (!currentUser?.allowedPages.includes(path)) {
    const firstAllowed = currentUser?.allowedPages[0] || '/';
    return <Navigate to={firstAllowed} replace />;
  }

  return <>{children}</>;
}
