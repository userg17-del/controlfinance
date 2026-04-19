import React, { createContext, useContext, useState, useEffect } from 'react';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { doc, onSnapshot, setDoc } from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';

interface User {
  id: string;
  name: string;
  email: string;
  role?: string;
  avatar?: string;
  theme?: string;
  primary_color?: string;
}

interface AuthContextType {
  user: User | null;
  token: string | null; // Kept for compatibility, though Firebase handles this internally
  logout: () => Promise<void>;
  isLoading: boolean;
  showValues: boolean;
  setShowValues: (show: boolean) => void;
  updateUser: (user: Partial<User>) => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [showValues, setShowValues] = useState(() => {
    return localStorage.getItem('showValues') !== 'false';
  });

  useEffect(() => {
    localStorage.setItem('showValues', showValues.toString());
  }, [showValues]);

  // Apply theme and color
  useEffect(() => {
    const root = document.documentElement;
    
    if (user?.theme === 'light') {
      root.classList.add('light');
    } else {
      root.classList.remove('light');
    }

    if (user?.primary_color) {
      root.style.setProperty('--primary-color', user.primary_color);
    }
  }, [user?.theme, user?.primary_color]);

  useEffect(() => {
    let unsubscribeUser: (() => void) | null = null;
    let unsubscribePrefs: (() => void) | null = null;

    const unsubscribeAuth = onAuthStateChanged(auth, async (firebaseUser) => {
      // Cleanup previous listeners if they exist
      if (unsubscribeUser) unsubscribeUser();
      if (unsubscribePrefs) unsubscribePrefs();

      if (firebaseUser) {
        const idToken = await firebaseUser.getIdToken();
        setToken(idToken);

        // Initialize user with basic info from Auth immediately
        // This prevents immediate redirect to login if doc hasn't loaded yet
        setUser({
          id: firebaseUser.uid,
          name: firebaseUser.displayName || 'Usuário',
          email: firebaseUser.email || '',
          role: firebaseUser.email === 'alexandreb.oliveiravet@gmail.com' ? 'admin' : 'user',
          theme: 'dark',
          primary_color: '#10b981'
        });

        // Listen to user profile
        const userDocRef = doc(db, 'users', firebaseUser.uid);
        unsubscribeUser = onSnapshot(userDocRef, (docSnap) => {
          if (docSnap.exists()) {
            const userData = docSnap.data();
            setUser(prev => {
              const base = prev || {
                id: firebaseUser.uid,
                name: firebaseUser.displayName || 'Usuário',
                email: firebaseUser.email || '',
                role: firebaseUser.email === 'alexandreb.oliveiravet@gmail.com' ? 'admin' : 'user',
                theme: 'dark',
                primary_color: '#10b981'
              };
              return {
                ...base,
                name: userData.name || base.name,
                role: userData.role || base.role,
                avatar: userData.avatar || base.avatar || null,
              };
            });
          } else {
            // If user doc doesn't exist, create it (e.g. first login)
            const newUser = {
              name: firebaseUser.displayName || 'Usuário',
              email: firebaseUser.email,
              role: firebaseUser.email === 'alexandreb.oliveiravet@gmail.com' ? 'admin' : 'user',
              created_at: new Date(),
            };
            setDoc(userDocRef, newUser).catch(err => {
              console.error('Error creating user doc:', err);
            });
          }
        }, (err) => {
          console.error('Firestore User Profile Error:', err);
          if (err.code === 'permission-denied') {
            handleFirestoreError(err, OperationType.GET, `users/${firebaseUser.uid}`);
          }
        });

        // Listen to preferences
        const prefDocRef = doc(db, 'users', firebaseUser.uid, 'preferences', 'settings');
        unsubscribePrefs = onSnapshot(prefDocRef, (docSnap) => {
          if (docSnap.exists()) {
            const prefData = docSnap.data();
            setUser(prev => {
              const base = prev || {
                id: firebaseUser.uid,
                name: firebaseUser.displayName || 'Usuário',
                email: firebaseUser.email || '',
                role: firebaseUser.email === 'alexandreb.oliveiravet@gmail.com' ? 'admin' : 'user',
                theme: 'dark',
                primary_color: '#10b981'
              };
              return {
                ...base,
                theme: prefData.theme || 'dark',
                primary_color: prefData.primary_color || '#10b981',
              };
            });
          } else {
            // Default preferences
            setDoc(prefDocRef, { theme: 'dark', primary_color: '#10b981' })
              .catch(err => console.error('Error creating preferences doc:', err));
          }
        }, (err) => {
          console.error('Firestore Preferences Error:', err);
          if (err.code === 'permission-denied') {
            handleFirestoreError(err, OperationType.GET, `users/${firebaseUser.uid}/preferences/settings`);
          }
        });

        setIsLoading(false);
      } else {
        setUser(null);
        setToken(null);
        setIsLoading(false);
      }
    });

    return () => {
      unsubscribeAuth();
      if (unsubscribeUser) unsubscribeUser();
      if (unsubscribePrefs) unsubscribePrefs();
    };
  }, []);

  const logout = async () => {
    await signOut(auth);
  };

  const updateUser = async (updates: Partial<User>) => {
    if (!auth.currentUser) return;
    
    try {
      const userDocRef = doc(db, 'users', auth.currentUser.uid);
      const prefDocRef = doc(db, 'users', auth.currentUser.uid, 'preferences', 'settings');

      const userUpdates: any = {};
      if (updates.name !== undefined) userUpdates.name = updates.name;
      if (updates.avatar !== undefined) userUpdates.avatar = updates.avatar;

      if (Object.keys(userUpdates).length > 0) {
        await setDoc(userDocRef, userUpdates, { merge: true });
      }

      const prefUpdates: any = {};
      if (updates.theme !== undefined) prefUpdates.theme = updates.theme;
      if (updates.primary_color !== undefined) prefUpdates.primary_color = updates.primary_color;

      if (Object.keys(prefUpdates).length > 0) {
        await setDoc(prefDocRef, prefUpdates, { merge: true });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${auth.currentUser.uid}`);
    }
  };

  return (
    <AuthContext.Provider value={{ user, token, logout, isLoading, showValues, setShowValues, updateUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
