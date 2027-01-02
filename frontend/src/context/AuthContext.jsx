import { useCallback, useEffect, useRef, useState } from "react";
import API, { AUTH_UNAUTHORIZED_EVENT } from "../api/axios"; 
import { runStartupSessionSync } from "../utils/authSession.js";
import { AuthContext } from "./auth-context"; 

function getStoredUser() {
  try {
    const savedUser = localStorage.getItem("user");
    return savedUser ? JSON.parse(savedUser) : null; 
  } catch (error) {
    console.error("Unable to read saved user:", error);

    try {
      localStorage.removeItem("user");
    } catch (storageError) {
      console.error("Unable to clear saved user:", storageError);
    }

    return null;
  }
}

function persistUser(user) {
  try {
    if (user) {
      localStorage.setItem("user", JSON.stringify(user));
    } else {
      localStorage.removeItem("user");
    }
  } catch (error) {
    console.error("Unable to save authentication data:", error);
  }
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(getStoredUser);
  const [loading, setLoading] = useState(() => Boolean(getStoredUser()?.token));
  const sessionGenerationRef = useRef(0);

  const handleUnauthorized = useCallback(() => {
    sessionGenerationRef.current += 1;
    setUser(null);
    setLoading(false);
  }, []);

  const clearSession = useCallback(() => {
    sessionGenerationRef.current += 1;
    persistUser(null);
    setUser(null);
    setLoading(false);
  }, []);

  useEffect(() => {
    window.addEventListener(AUTH_UNAUTHORIZED_EVENT, handleUnauthorized);

    return () => {
      window.removeEventListener(AUTH_UNAUTHORIZED_EVENT, handleUnauthorized);
    };
  }, [handleUnauthorized]);

  useEffect(() => {
    let isMounted = true;
    const storedUser = getStoredUser();

    if (!storedUser?.token) {
      Promise.resolve().then(() => {
        if (isMounted) setLoading(false);
      });

      return () => {
        isMounted = false;
      };
    }

    const capturedToken = storedUser.token;
    const capturedGeneration = sessionGenerationRef.current;

    const syncSession = async () => {
      await runStartupSessionSync({
        capturedToken,
        capturedGeneration,
        isMounted: () => isMounted,
        getCurrentToken: () => getStoredUser()?.token ?? null,
        getCurrentGeneration: () => sessionGenerationRef.current,
        fetchProfile: async () => {
          const { data } = await API.get("/auth/me");
          return data;
        },
        onSynced: (data) => {
          const syncedUser = {
            ...data,
            token: capturedToken,
          };

          persistUser(syncedUser);
          setUser(syncedUser);
        },
        onUnauthorized: clearSession,
        onFinished: () => setLoading(false),
      });
    };

    syncSession();

    return () => {
      isMounted = false;
    };
  }, [clearSession]);

  const login = useCallback((userData) => {
    sessionGenerationRef.current += 1;
    persistUser(userData);
    setUser(userData);
    setLoading(false);
  }, []);

  const updateUser = useCallback((updatedData) => {
    sessionGenerationRef.current += 1;

    setUser((currentUser) => {
      if (!currentUser) return null;

      const nextUser = {
        ...currentUser,
        ...updatedData,
      };

      persistUser(nextUser);

      return nextUser;
    });
  }, []);

  const logout = clearSession;

  const value = {
    user,
    loading,
    login,
    updateUser,
    logout,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
