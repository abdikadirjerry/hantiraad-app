import { useState, useCallback, useEffect, useMemo, useRef } from "react";
import API from "../api/axios"; 
import { useAuth } from "./useAuth"; 
import { useLanguage } from "./useLanguage";
import { FavoritesContext } from "./favorites-context";

export function FavoritesProvider({ children }) {
  const { user } = useAuth();
  const { language } = useLanguage();

  const [favoritesState, setFavoritesState] = useState({
    token: null,
    items: [],
  });

  const [requestState, setRequestState] = useState({
    token: null,
    status: "idle",
    error: "",
  });

  const isCustomer = user?.role === "user";
  const token = isCustomer ? user?.token : null;

  const requestIdRef = useRef(0);
  const accountRef = useRef(token);

  const favorites = useMemo(
    () => (token && favoritesState.token === token ? favoritesState.items : []),
    [token, favoritesState],
  );

  const loading = Boolean(
    token &&
    (requestState.token !== token || requestState.status === "loading"),
  );

  const error =
    requestState.token === token && requestState.error === "load-failed"
      ? language === "en"
        ? "Unable to load favorites. Please try again."
        : "Liiska hantida aad kaydsatay lama soo rari karin. Fadlan mar kale isku day."
      : "";

  const fetchFavorites = useCallback(async () => {
    if (!token) return false;

    const requestToken = token;
    const requestId = ++requestIdRef.current;

    setRequestState({
      token: requestToken,
      status: "loading",
      error: "",
    });

    try {
      const { data } = await API.get("/favorites");

      if (
        requestId !== requestIdRef.current ||
        accountRef.current !== requestToken
      ) {
        return false;
      }

      setFavoritesState({
        token: requestToken,
        items: Array.isArray(data.favorites) ? data.favorites : [],
      });

      setRequestState({
        token: requestToken,
        status: "success",
        error: "",
      });

      return true;
    } catch (requestError) {
      if (
        requestId !== requestIdRef.current ||
        accountRef.current !== requestToken
      ) {
        return false;
      }

      console.error(
        "Unable to load favorites:",
        requestError.message,
      );

      setRequestState({
        token: requestToken,
        status: "error",
        error: "load-failed",
      });

      return false;
    }
  }, [token]);

  useEffect(() => {
    accountRef.current = token;

    const requestId = ++requestIdRef.current;

    if (!token) {
      return undefined;
    }

    let active = true;

    API.get("/favorites")
      .then(({ data }) => {
        if (!active || requestId !== requestIdRef.current) return;

        setFavoritesState({
          token,
          items: Array.isArray(data.favorites) ? data.favorites : [],
        });

        setRequestState({
          token,
          status: "success",
          error: "",
        });
      })
      .catch((requestError) => {
        if (!active || requestId !== requestIdRef.current) return;

        console.error(
          "Unable to load favorites:",
          requestError.message,
        );

        setRequestState({
          token,
          status: "error",
          error: "load-failed",
        });
      });

    return () => {
      active = false;
      requestIdRef.current += 1;
    };
  }, [token]);

  const isFavorite = useCallback(
    (propertyId) => favorites.some((property) => property._id === propertyId),
    [favorites],
  );

  const addFavorite = useCallback(
    async (property) => {
      const propertyId = property?._id;

      if (!propertyId) {
        const err = new Error("Property ID is missing.");
        err.code = "FAVORITE_ID_MISSING";
        throw err;
      }

      if (!token) {
        const err = new Error("Customer authentication required.");
        err.code = "FAVORITE_AUTH_REQUIRED";
        throw err;
      }

      const requestToken = token;

      await API.post(`/favorites/${propertyId}`);

      if (accountRef.current !== requestToken) return;

      setFavoritesState((current) => {
        const currentItems =
          current.token === requestToken ? current.items : [];

        if (currentItems.some((item) => item._id === propertyId)) {
          return current;
        }

        return {
          token: requestToken,
          items: [...currentItems, property],
        };
      });
    },
    [token],
  );

  const removeFavorite = useCallback(
    async (propertyId) => {
      if (!propertyId) {
        const err = new Error("Property ID is missing.");
        err.code = "FAVORITE_ID_MISSING";
        throw err;
      }

      if (!token) {
        const err = new Error("Customer authentication required.");
        err.code = "FAVORITE_AUTH_REQUIRED";
        throw err;
      }

      const requestToken = token;

      await API.delete(`/favorites/${propertyId}`);

      if (accountRef.current !== requestToken) return;

      setFavoritesState((current) => {
        if (current.token !== requestToken) return current;

        return {
          token: requestToken,
          items: current.items.filter(
            (property) => property._id !== propertyId,
          ),
        };
      });
    },
    [token],
  );

  const toggleFavorite = useCallback(
    async (property) => {
      const propertyId = property?._id;

      if (isFavorite(propertyId)) {
        await removeFavorite(propertyId);
        return false;
      }

      await addFavorite(property);
      return true;
    },
    [addFavorite, isFavorite, removeFavorite],
  );

  const value = useMemo(
    () => ({
      favorites,
      loading,
      error,
      isFavorite,
      addFavorite,
      removeFavorite,
      toggleFavorite,
      refreshFavorites: fetchFavorites,
    }),
    [
      favorites,
      loading,
      error,
      isFavorite,
      addFavorite,
      removeFavorite,
      toggleFavorite,
      fetchFavorites,
    ],
  );

  return (
    <FavoritesContext.Provider value={value}>
      {children}
    </FavoritesContext.Provider>
  );
}
