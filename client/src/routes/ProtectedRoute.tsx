import { Fragment, useSyncExternalStore } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuthStore } from '../store/authStore';
import { LoadingState } from '../components/shared/LoadingState';

interface ProtectedRouteProps {
  children: React.ReactNode;
  allowedRoles?: ('admin' | 'sales')[];
}

const subscribeToHydration = (onStoreChange: () => void) =>
  useAuthStore.persist.onFinishHydration(onStoreChange);

const getHydrationSnapshot = () => useAuthStore.persist.hasHydrated();

const getServerHydrationSnapshot = () => false;

export const ProtectedRoute: React.FC<ProtectedRouteProps> = ({
  children,
  allowedRoles,
}) => {
  const { isAuthenticated, user } = useAuthStore();

  // Zustand persist rehydrates asynchronously — subscribe to its external store.
  const hasHydrated = useSyncExternalStore(
    subscribeToHydration,
    getHydrationSnapshot,
    getServerHydrationSnapshot
  );

  if (!hasHydrated) {
    return <LoadingState message="Restoring session…" />;
  }

  if (!isAuthenticated || !user) {
    return <Navigate to="/login" replace />;
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return <Navigate to="/dashboard" replace />;
  }

  return <Fragment key={`${user.workspaceId}:${user.id}:${user.role}`}>{children}</Fragment>;
};
