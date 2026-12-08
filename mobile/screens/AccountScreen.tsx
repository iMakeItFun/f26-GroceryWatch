import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { ScreenHeader } from "../components/Chrome";
import { colors, layout } from "../theme";
import { DEMO_STORE_ID } from "../store";
import {
  PriceHistoryModal,
  type PriceHistoryResponse,
} from "../components/PriceHistoryModal";
import {
  amountAfterGroceryTax,
  extractState,
  groceryTaxRate,
} from "../groceryTax";

const API_URL = process.env.EXPO_PUBLIC_API_URL;
const SESSION_KEY = "grocerywatch-session";

type Profile = {
  id: string;
  display_name: string;
  email?: string;
};

type Session = {
  user: Profile;
  token: string;
  expires_at: string;
};

type SpottedProduct = {
  id: string;
  name: string;
  price: number;
  location: string;
  quantity: number | null;
  barcode: string | null;
  external_store_id: string | null;
};

type StoreComparison = {
  id: string;
  name: string;
  address: string;
  total: number;
  afterTaxTotal: number | null;
  taxRate: number | null;
  pricedItems: number;
  items: Array<{
    id: string;
    name: string;
    quantity: number;
    price: number | null;
    afterTaxPrice: number | null;
  }>;
};

type Store = {
  locationId: string;
  name: string;
  address: string;
};

type StorePrice = {
  barcode: string;
  price: number | null;
  promoPrice: number | null;
};

function formatMoney(value: number) {
  return `$${value.toFixed(2)}`;
}

function productTaxState(product: SpottedProduct): string | null {
  return product.external_store_id === DEMO_STORE_ID
    ? "VA"
    : extractState(product.location);
}

function readSession() {
  const storage = (globalThis as typeof globalThis & {
    [SESSION_KEY]?: string;
    localStorage?: { getItem: (key: string) => string | null };
  });

  try {
    const globalValue = storage[SESSION_KEY];
    if (typeof globalValue === "string") {
      return JSON.parse(globalValue) as Session;
    }
  } catch {
    // Ignore storage read failures.
  }

  try {
    const raw = storage.localStorage?.getItem(SESSION_KEY);
    if (raw) {
      return JSON.parse(raw) as Session;
    }
  } catch {
    // Ignore storage read failures.
  }

  return null;
}

function writeSession(session: Session | null) {
  const storage = (globalThis as typeof globalThis & {
    [SESSION_KEY]?: string;
    localStorage?: {
      setItem: (key: string, value: string) => void;
      removeItem: (key: string) => void;
    };
  });

  try {
    storage[SESSION_KEY] = session ? JSON.stringify(session) : undefined;
  } catch {
    // Ignore storage write errors.
  }

  try {
    if (session) {
      storage.localStorage?.setItem(SESSION_KEY, JSON.stringify(session));
    } else {
      storage.localStorage?.removeItem(SESSION_KEY);
    }
  } catch {
    // Ignore storage write errors.
  }
}

async function readError(res: Response) {
  try {
    const data = (await res.json()) as { error?: unknown };
    if (typeof data.error === "string") return data.error;
  } catch {
  }
  return "Request failed.";
}

function authHeaders(token?: string): Record<string, string> {
  const headers: Record<string, string> = {};
  if (token) {
    headers.Authorization = "Bearer " + token;
  }
  return headers;
}

export function AccountScreen() {
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [loadError, setLoadError] = useState("");
  const [profile, setProfile] = useState<Profile | null>(null);
  const [products, setProducts] = useState<SpottedProduct[]>([]);
  const [session, setSession] = useState<Session | null>(() => readSession());
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [formError, setFormError] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [activeHistory, setActiveHistory] = useState<SpottedProduct | null>(null);
  const [historyData, setHistoryData] = useState<PriceHistoryResponse | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState("");
  const [zip, setZip] = useState("");
  const [comparing, setComparing] = useState(false);
  const [compareError, setCompareError] = useState("");
  const [comparisons, setComparisons] = useState<StoreComparison[]>([]);
  const [expandedStoreId, setExpandedStoreId] = useState<string | null>(null);
  const [swapBusy, setSwapBusy] = useState<string | null>(null);
  const [swapMessage, setSwapMessage] = useState("");
  const [swapError, setSwapError] = useState("");

  const clearSession = useCallback(() => {
    writeSession(null);
    setSession(null);
    setProfile(null);
    setProducts([]);
  }, []);

  const load = useCallback(async (quiet = false) => {
    if (!API_URL) {
      setStatus("error");
      setLoadError("API URL not set");
      return;
    }

    if (!session) {
      setStatus("ready");
      setLoadError("");
      setProfile(null);
      setProducts([]);
      return;
    }

    if (!quiet) setStatus("loading");
    setLoadError("");

    try {
      const response = await fetch(`${API_URL}/profile`, {
        headers: authHeaders(session.token),
      });

      if (response.status === 401) {
        clearSession();
        setFormError("Your session expired. Please log in again.");
        return;
      }

      if (!response.ok) {
        setStatus("error");
        setLoadError(await readError(response));
        return;
      }

      const profileData = (await response.json()) as Profile;
      const productsResponse = await fetch(`${API_URL}/products`, {
        headers: authHeaders(session.token),
      });

      if (productsResponse.status === 401) {
        clearSession();
        setFormError("Your session expired. Please log in again.");
        return;
      }

      if (!productsResponse.ok) {
        setStatus("error");
        setLoadError(await readError(productsResponse));
        return;
      }

      setProfile(profileData);
      setProducts((await productsResponse.json()) as SpottedProduct[]);
      setStatus("ready");
    } catch {
      setStatus("error");
      setLoadError("API unreachable");
    }
  }, [clearSession, session]);

  useEffect(() => {
    void load();
  }, [load]);

  const canSubmitAuth =
    !saving &&
    email.trim().length > 0 &&
    password.trim().length >= 8 &&
    (mode === "login" || password === confirmPassword) &&
    (mode === "login" || displayName.trim().length >= 2);

  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  const [location, setLocation] = useState("");
  const [quantity, setQuantity] = useState("");

  const canSubmitProduct =
    status === "ready" &&
    !saving &&
    !!session &&
    name.trim().length > 0 &&
    price.trim().length > 0 &&
    location.trim().length > 0;
  const comparableProducts = products.filter(
    (product): product is SpottedProduct & { barcode: string } =>
      product.barcode !== null
  );
  const productGroups = products.reduce<
    Array<{ key: string; location: string; products: SpottedProduct[] }>
  >((groups, product) => {
    // Use the store ID when available; manual entries fall back to their location.
    const key = product.external_store_id
      ? `store:${product.external_store_id}`
      : `location:${product.location}`;
    let group = groups.find((candidate) => candidate.key === key);
    if (!group) {
      group = { key, location: product.location, products: [] };
      groups.push(group);
    }
    group.products.push(product);
    return groups;
  }, []);

  async function onSubmitAuth() {
    if (!API_URL || !canSubmitAuth) return;

    setSaving(true);
    setFormError("");

    const endpoint = mode === "signup" ? "/auth/signup" : "/auth/login";
    const body =
      mode === "signup"
        ? {
            displayName: displayName.trim(),
            email: email.trim(),
            password: password.trim(),
          }
        : {
            email: email.trim(),
            password: password.trim(),
          };

    try {
      const res = await fetch(`${API_URL}${endpoint}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      if (!res.ok) {
        setFormError(await readError(res));
        return;
      }

      const nextSession = (await res.json()) as Session;
      writeSession(nextSession);
      setSession(nextSession);
      setDisplayName("");
      setEmail("");
      setPassword("");
      setConfirmPassword("");
      setMode("login");
      setStatus("loading");
    } catch {
      setFormError("API unreachable");
    } finally {
      setSaving(false);
    }
  }

  async function onRemove(id: string) {
    if (!API_URL || removingId || !session) return;
    setRemovingId(id);
    setFormError("");
    setSwapMessage("");
    setSwapError("");
    try {
      const res = await fetch(`${API_URL}/products/${id}`, {
        method: "DELETE",
        headers: authHeaders(session.token),
      });
      if (!res.ok) {
        setFormError(await readError(res));
        return;
      }
      setProducts((current) => current.filter((product) => product.id !== id));
      setComparisons([]);
    } catch {
      setFormError("API unreachable");
    } finally {
      setRemovingId(null);
    }
  }

  async function onCompareStores() {
    if (!API_URL || !session || !/^\d{5}$/.test(zip.trim()) || comparing) return;

    setComparing(true);
    setCompareError("");
    setSwapMessage("");
    setSwapError("");
    setComparisons([]);

    try {
      const storesResponse = await fetch(
        `${API_URL}/stores?zip=${encodeURIComponent(zip.trim())}`
      );
      if (!storesResponse.ok) {
        setCompareError(await readError(storesResponse));
        return;
      }

      const stores = (await storesResponse.json()) as Store[];
      if (stores.length === 0) {
        setCompareError("No nearby stores were found for that ZIP code.");
        return;
      }

      if (comparableProducts.length === 0) {
        setCompareError("Your list has no products with catalog barcodes to compare.");
        return;
      }

      const barcodes = Array.from(
        new Set(comparableProducts.map((product) => product.barcode))
      );

      const results = await Promise.all(
        stores.map(async (store): Promise<StoreComparison | null> => {
          try {
            const prices = new Map<string, StorePrice>();

            for (let offset = 0; offset < barcodes.length; offset += 20) {
              const params = new URLSearchParams({
                locationId: store.locationId,
                barcodes: barcodes.slice(offset, offset + 20).join(","),
              });
              const response = await fetch(`${API_URL}/catalog/prices?${params}`);
              if (!response.ok) throw new Error(await readError(response));

              const quotes = (await response.json()) as StorePrice[];
              for (const quote of quotes) prices.set(quote.barcode, quote);
            }

            let total = 0;
            let afterTaxTotal = 0;
            let pricedItems = 0;
            const taxRate = groceryTaxRate(extractState(store.address));
            const items = products.map((product) => {
              const quantity = product.quantity ?? 1;
              if (!product.barcode) {
                return {
                  id: product.id,
                  name: product.name,
                  quantity,
                  price: null,
                  afterTaxPrice: null,
                };
              }

              const quote = prices.get(product.barcode);
              const price =
                quote?.promoPrice !== null &&
                quote?.promoPrice !== undefined &&
                (quote.price === null || quote.promoPrice < quote.price)
                  ? quote.promoPrice
                  : quote?.price;

              if (price === null || price === undefined) {
                return {
                  id: product.id,
                  name: product.name,
                  quantity,
                  price: null,
                  afterTaxPrice: null,
                };
              }

              total += price * quantity;
              pricedItems += 1;
              const afterTaxPrice = amountAfterGroceryTax(price, taxRate);
              const itemAfterTaxTotal = amountAfterGroceryTax(
                price * quantity,
                taxRate
              );
              if (itemAfterTaxTotal !== null) afterTaxTotal += itemAfterTaxTotal;
              return {
                id: product.id,
                name: product.name,
                quantity,
                price,
                afterTaxPrice,
              };
            });

            return {
              id: store.locationId,
              name: store.name,
              address: store.address,
              total: Math.round(total * 100) / 100,
              afterTaxTotal:
                taxRate === null
                  ? null
                  : Math.round(afterTaxTotal * 100) / 100,
              taxRate,
              pricedItems,
              items,
            };
          } catch {
            return null;
          }
        })
      );

      const availableResults = results.filter(
        (result): result is StoreComparison => result !== null
      );
      if (availableResults.length === 0) {
        setCompareError("Kroger prices are temporarily unavailable. Please try again.");
        return;
      }

      availableResults.sort((left, right) => {
        if (left.pricedItems !== right.pricedItems) {
          return right.pricedItems - left.pricedItems;
        }
        const leftTotal = left.afterTaxTotal ?? left.total;
        const rightTotal = right.afterTaxTotal ?? right.total;
        return leftTotal - rightTotal;
      });
      setComparisons(availableResults);
      setExpandedStoreId(null);
      if (availableResults.length < stores.length) {
        const unavailableCount = stores.length - availableResults.length;
        setCompareError(
          `Prices unavailable at ${unavailableCount} ${
            unavailableCount === 1 ? "store" : "stores"
          }. Showing available results.`
        );
      }
    } catch (error) {
      setCompareError(
        error instanceof Error ? error.message : "Could not compare store prices."
      );
    } finally {
      setComparing(false);
    }
  }

  async function onSwapEntireList(store: StoreComparison) {
    const currentProductIds = new Set(products.map((p) => p.id));
    const validItems = store.items.filter(
      (item) =>
        currentProductIds.has(item.id) &&
        item.price !== null &&
        item.price !== undefined &&
        item.price > 0
    );

    if (
      !API_URL ||
      !session ||
      validItems.length !== products.length ||
      products.length === 0 ||
      swapBusy
    ) {
      setSwapError("Your list changed or contains unpriced items. Please compare prices again.");
      return;
    }

    setSwapBusy(`store:${store.id}`);
    setSwapMessage("");
    setSwapError("");

    try {
      const response = await fetch(`${API_URL}/products/swap-store`, {
        method: "POST",
        headers: {
          ...authHeaders(session.token),
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          store: {
            locationId: store.id,
            name: store.name,
            address: store.address,
          },
          items: validItems.map((item) => ({
            id: item.id,
            price: item.price,
          })),
        }),
      });

      if (!response.ok) {
        setSwapError(await readError(response));
        return;
      }

      const updatedProducts = (await response.json()) as SpottedProduct[];
      const updatedById = new Map(
        updatedProducts.map((product) => [product.id, product])
      );
      setProducts((current) =>
        current.map((product) => updatedById.get(product.id) ?? product)
      );
      setSwapMessage(`Your entire list now uses ${store.name}.`);
    } catch (error) {
      setSwapError(
        error instanceof Error ? error.message : "Could not swap the shopping list."
      );
    } finally {
      setSwapBusy(null);
    }
  }

  async function onSwapItem(
    store: StoreComparison,
    item: StoreComparison["items"][number]
  ) {
    if (!API_URL || !session || item.price === null || swapBusy) return;

    setSwapBusy(`product:${item.id}`);
    setSwapMessage("");
    setSwapError("");

    try {
      const response = await fetch(`${API_URL}/products/${item.id}`, {
        method: "PATCH",
        headers: {
          ...authHeaders(session.token),
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          price: item.price,
          store: {
            locationId: store.id,
            name: store.name,
            address: store.address,
          },
        }),
      });

      if (!response.ok) {
        setSwapError(await readError(response));
        return;
      }

      const updatedProduct = (await response.json()) as SpottedProduct;
      setProducts((current) =>
        current.map((product) =>
          product.id === updatedProduct.id ? updatedProduct : product
        )
      );
      setSwapMessage(`${updatedProduct.name} now uses ${store.name}.`);
    } catch (error) {
      setSwapError(
        error instanceof Error ? error.message : "Could not swap this item."
      );
    } finally {
      setSwapBusy(null);
    }
  }

  async function onHistory(product: SpottedProduct) {
    if (
      !API_URL ||
      !product.barcode ||
      !product.external_store_id ||
      historyLoading
    ) {
      return;
    }

    setActiveHistory(product);
    setHistoryData(null);
    setHistoryError("");
    setHistoryLoading(true);

    try {
      const response = await fetch(
        `${API_URL}/catalog/price-history`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            locationId: product.external_store_id,
            barcode: product.barcode,
            name: product.name,
          }),
        }
      );

      if (!response.ok) {
        setHistoryError(await readError(response));
        return;
      }

      const data =
        (await response.json()) as PriceHistoryResponse;

      setHistoryData(data);
    } catch {
      setHistoryError(
        "Could not retrieve price history."
      );
    } finally {
      setHistoryLoading(false);
    }
  }

  async function onSubmitProduct() {
    if (!canSubmitProduct || !session || !API_URL) return;

    const cleanPrice = price.trim().replace(/^\$/, "");
    const numPrice = Number(cleanPrice);
    if (!Number.isFinite(numPrice) || numPrice <= 0) {
      setFormError("Price must be a number greater than 0.");
      return;
    }

    setSaving(true);
    setFormError("");
    setSwapMessage("");
    setSwapError("");

    const body: { name: string; price: number; location: string; quantity?: number } = {
      name: name.trim(),
      price: numPrice,
      location: location.trim(),
    };
    if (quantity.trim()) {
      body.quantity = Number(quantity);
    }

    try {
      const res = await fetch(`${API_URL}/products`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...authHeaders(session.token),
        },
        body: JSON.stringify(body),
      });

      if (!res.ok) {
        setFormError(await readError(res));
        return;
      }

      setName("");
      setPrice("");
      setLocation("");
      setQuantity("");
      setComparisons([]);
      await load(true);
    } catch {
      setFormError("API unreachable");
    } finally {
      setSaving(false);
    }
  }

  async function onLogout() {
    if (!API_URL || !session) return;
    setSaving(true);
    try {
      await fetch(`${API_URL}/auth/logout`, {
        method: "POST",
        headers: {
          ...authHeaders(session.token),
        },
      });
    } catch {
      // Keep the local session cleared even if the API call fails.
    } finally {
      clearSession();
      setSaving(false);
    }
  }

  if (!session) {
    return (
      <View style={styles.root}>
        <ScreenHeader title="Account" showActions={false} />
        <ScrollView contentContainerStyle={styles.authContent} keyboardShouldPersistTaps="handled">
          <View style={styles.authCard}>
            <Text style={styles.authTitle}>{mode === "login" ? "Log in" : "Create account"}</Text>
            <Text style={styles.muted}>
              {mode === "login"
                ? "Welcome back. Sign in to manage your list."
                : "Create an account to save your grocery list."}
            </Text>

            {mode === "signup" && (
              <>
                <Text style={styles.label}>Display name</Text>
                <TextInput
                  value={displayName}
                  onChangeText={setDisplayName}
                  placeholder="Jane Shopper"
                  placeholderTextColor={colors.muted}
                  style={styles.input}
                  autoCapitalize="words"
                />
              </>
            )}

            <Text style={styles.label}>Email</Text>
            <TextInput
              value={email}
              onChangeText={setEmail}
              placeholder="you@example.com"
              placeholderTextColor={colors.muted}
              style={styles.input}
              autoCapitalize="none"
              keyboardType="email-address"
            />

            <Text style={styles.label}>Password</Text>
            <TextInput
              value={password}
              onChangeText={setPassword}
              placeholder="At least 8 characters"
              placeholderTextColor={colors.muted}
              style={styles.input}
              autoCapitalize="none"
              secureTextEntry
            />

            {mode === "signup" && (
              <>
                <Text style={styles.label}>Confirm password</Text>
                <TextInput
                  value={confirmPassword}
                  onChangeText={setConfirmPassword}
                  placeholder="Re-enter your password"
                  placeholderTextColor={colors.muted}
                  style={styles.input}
                  autoCapitalize="none"
                  secureTextEntry
                />
                {confirmPassword.length > 0 && password !== confirmPassword ? (
                  <Text style={styles.errorText}>Passwords do not match.</Text>
                ) : null}
              </>
            )}

            {formError ? <Text style={styles.errorText}>{formError}</Text> : null}

            <Pressable
              accessibilityRole="button"
              disabled={!canSubmitAuth}
              style={[styles.primaryBtn, !canSubmitAuth && styles.primaryBtnDisabled]}
              onPress={() => void onSubmitAuth()}
            >
              <Text style={styles.primaryBtnText}>{saving ? "Please wait..." : mode === "login" ? "Log in" : "Create account"}</Text>
            </Pressable>

            <Pressable
              onPress={() => {
                setMode(mode === "login" ? "signup" : "login");
                setFormError("");
                setConfirmPassword("");
              }}
            >
              <Text style={styles.switchText}>
                {mode === "login" ? "Need an account? Create one" : "Already have an account? Log in"}
              </Text>
            </Pressable>
          </View>
        </ScrollView>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <ScreenHeader title="Account" showActions={false} />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {status === "loading" && (
          <View style={styles.statusRow}>
            <ActivityIndicator color={colors.greenDark} />
            <Text style={styles.muted}>Loading profile...</Text>
          </View>
        )}

        {status === "error" && (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{loadError}</Text>
            <Pressable style={styles.secondaryBtn} onPress={() => void load()}>
              <Text style={styles.secondaryBtnText}>Try again</Text>
            </Pressable>
          </View>
        )}

        {status === "ready" && profile && (
          <>
            <View style={styles.profile}>
              <View style={styles.avatar} />
              <View style={styles.profileText}>
                <Text style={styles.name}>{profile.display_name}</Text>
                <Text style={styles.muted}>{profile.email ?? "Personal account"}</Text>
              </View>
            </View>

            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Add a product</Text>
              <Text style={styles.muted}>
                Record something you found in a store. Quantity is optional.
              </Text>

              <Text style={styles.label}>Name</Text>
              <TextInput
                value={name}
                onChangeText={setName}
                placeholder="Whole milk"
                placeholderTextColor={colors.muted}
                style={styles.input}
                accessibilityLabel="Product name"
              />

              <Text style={styles.label}>Current price</Text>
              <TextInput
                value={price}
                onChangeText={setPrice}
                placeholder="3.49"
                placeholderTextColor={colors.muted}
                keyboardType="decimal-pad"
                style={styles.input}
                accessibilityLabel="Current price"
              />

              <Text style={styles.label}>Location</Text>
              <TextInput
                value={location}
                onChangeText={setLocation}
                placeholder="Kroger on Hampton Blvd"
                placeholderTextColor={colors.muted}
                style={styles.input}
                accessibilityLabel="Location"
              />

              <Text style={styles.label}>Quantity</Text>
              <TextInput
                value={quantity}
                onChangeText={setQuantity}
                placeholder="Optional"
                placeholderTextColor={colors.muted}
                keyboardType="number-pad"
                style={styles.input}
                accessibilityLabel="Quantity"
              />

              {formError ? <Text style={styles.errorText}>{formError}</Text> : null}

              <Pressable
                accessibilityRole="button"
                disabled={!canSubmitProduct}
                style={[styles.primaryBtn, !canSubmitProduct && styles.primaryBtnDisabled]}
                onPress={() => void onSubmitProduct()}
              >
                <Text style={styles.primaryBtnText}>{saving ? "Saving..." : "Save product"}</Text>
              </Pressable>
            </View>

            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Your list</Text>
              {products.length > 0 && (
                <>
                  {(() => {
                    const afterTaxTotal = products.reduce<number | null>(
                      (sum, product) => {
                        if (sum === null) return null;
                        const rate = groceryTaxRate(productTaxState(product));
                        const itemTotal = amountAfterGroceryTax(
                          product.price * (product.quantity ?? 1),
                          rate
                        );
                        return itemTotal === null ? null : sum + itemTotal;
                      },
                      0
                    );
                    return (
                      <Text style={styles.total}>
                        Estimated after-tax total:{" "}
                        {afterTaxTotal === null
                          ? "Unavailable (store state unknown)"
                          : formatMoney(Math.round(afterTaxTotal * 100) / 100)}
                      </Text>
                    );
                  })()}
                  <Text style={styles.muted}>
                    Saved-price total:{" "}
                    {formatMoney(
                      products.reduce(
                        (sum, product) =>
                          sum + product.price * (product.quantity ?? 1),
                        0
                      )
                    )}
                  </Text>
                </>
              )}
              {products.length === 0 ? (
                <Text style={styles.muted}>Nothing on your list yet.</Text>
              ) : (
                productGroups.map((group) => (
                  <View key={group.key} style={styles.storeGroup}>
                    <View style={styles.storeGroupHeader}>
                      <Text style={styles.storeGroupTitle}>{group.location}</Text>
                      <Text style={styles.storeGroupCount}>
                        {group.products.length}{" "}
                        {group.products.length === 1 ? "item" : "items"}
                      </Text>
                    </View>
                    {group.products.map((product) => (
                      <View key={product.id} style={styles.card}>
                        {(() => {
                          const state = productTaxState(product);
                          const rate = groceryTaxRate(state);
                          const afterTaxPrice = amountAfterGroceryTax(product.price, rate);
                          const afterTaxTotal = amountAfterGroceryTax(
                            product.price * (product.quantity ?? 1),
                            rate
                          );
                          const taxRateLabel =
                            state !== null && rate !== null
                              ? ` (${state}, ${(rate * 100).toFixed(2)}% state grocery tax)`
                              : "";
                          return (
                            <>
                              <View style={styles.cardTop}>
                                <Text style={styles.cardName}>{product.name}</Text>
                                <Text style={styles.cardPrice}>
                                  {afterTaxPrice === null
                                    ? `Before tax ${formatMoney(product.price)}`
                                    : formatMoney(afterTaxPrice)}
                                </Text>
                              </View>
                              <Text style={styles.muted}>
                                {afterTaxPrice === null
                                  ? "After-tax estimate unavailable (store state unknown)"
                                  : `Before tax ${formatMoney(product.price)} each${taxRateLabel}`}
                              </Text>
                              {product.quantity !== null ? (
                                <Text style={styles.muted}>
                                  Qty {product.quantity}
                                  {product.quantity <= 1 || afterTaxTotal === null
                                    ? ""
                                    : ` · after-tax total ${formatMoney(afterTaxTotal)}`}
                                </Text>
                              ) : null}
                            </>
                          );
                        })()}
                        <View style={styles.cardActions}>
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={`View price history for ${product.name}`}
                            disabled={
                              !product.barcode ||
                              !product.external_store_id ||
                              historyLoading
                            }
                            onPress={() => void onHistory(product)}
                            style={[
                              styles.actionBtn,
                              styles.historyBtn,
                              (!product.barcode ||
                                !product.external_store_id ||
                                historyLoading) &&
                                styles.primaryBtnDisabled,
                            ]}
                          >
                            <Text style={styles.historyBtnText}>History</Text>
                          </Pressable>

                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={`Remove ${product.name}`}
                            disabled={removingId === product.id}
                            onPress={() => void onRemove(product.id)}
                            style={[
                              styles.actionBtn,
                              styles.removeBtn,
                              removingId === product.id &&
                                styles.primaryBtnDisabled,
                            ]}
                          >
                            <Text style={styles.removeBtnText}>
                              {removingId === product.id
                                ? "Removing..."
                                : "Remove"}
                            </Text>
                          </Pressable>
                        </View>
                      </View>
                    ))}
                  </View>
                ))
              )}
            </View>

            {products.length > 0 && (
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>Compare store prices</Text>
                <Text style={styles.muted}>
                  Estimates include state grocery tax only; local taxes may vary. Tap a store
                  to see each item’s price. Some items may not have a store price.
                </Text>
                <View style={styles.compareRow}>
                  <TextInput
                    value={zip}
                    onChangeText={setZip}
                    onSubmitEditing={() => void onCompareStores()}
                    placeholder="ZIP code"
                    placeholderTextColor={colors.muted}
                    keyboardType="number-pad"
                    maxLength={5}
                    accessibilityLabel="ZIP code for price comparison"
                    style={[styles.input, styles.compareInput]}
                  />
                  <Pressable
                    accessibilityRole="button"
                    disabled={!/^\d{5}$/.test(zip.trim()) || comparing}
                    onPress={() => void onCompareStores()}
                    style={[
                      styles.primaryBtn,
                      styles.compareButton,
                      (!/^\d{5}$/.test(zip.trim()) || comparing) &&
                        styles.primaryBtnDisabled,
                    ]}
                  >
                    <Text style={styles.primaryBtnText}>
                      {comparing ? "Comparing..." : "Compare"}
                    </Text>
                  </Pressable>
                </View>
                {compareError ? <Text style={styles.errorText}>{compareError}</Text> : null}
                {swapError ? <Text style={styles.errorText}>{swapError}</Text> : null}
                {swapMessage ? <Text style={styles.successText}>{swapMessage}</Text> : null}
                {comparisons.map((store) => {
                  const expanded = expandedStoreId === store.id;
                  const wholeListPriced =
                    store.pricedItems === products.length && products.length > 0;
                  const alreadyUsingStore =
                    wholeListPriced &&
                    store.items.every((item) => {
                      const product = products.find((saved) => saved.id === item.id);
                      return (
                        product?.external_store_id === store.id &&
                        product.price === item.price
                      );
                    });
                  return (
                    <View key={store.id} style={styles.compareCard}>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`${expanded ? "Hide" : "Show"} price details for ${store.name}`}
                        accessibilityState={{ expanded }}
                        onPress={() =>
                          setExpandedStoreId(expanded ? null : store.id)
                        }
                        style={styles.compareSummary}
                      >
                        <View style={styles.compareDetails}>
                          <Text style={styles.cardName}>{store.name}</Text>
                          <Text style={styles.muted}>{store.address}</Text>
                          <Text style={styles.muted}>
                            {store.pricedItems} of {products.length} items priced
                          </Text>
                        </View>
                        <View style={styles.totalDetails}>
                          <Text style={styles.muted}>
                            After tax
                            {store.taxRate !== null
                              ? ` (${(store.taxRate * 100).toFixed(2)}%)`
                              : ""}
                          </Text>
                          <Text style={styles.cardPrice}>
                            {store.afterTaxTotal === null
                              ? "Unavailable"
                              : formatMoney(store.afterTaxTotal)}
                          </Text>
                          <View style={styles.detailsButton}>
                            <Text style={styles.detailsButtonText}>
                              {expanded ? "Hide details" : "Details"}
                            </Text>
                            <Text style={styles.detailsArrow}>
                              {expanded ? "⌃" : "⌄"}
                            </Text>
                          </View>
                        </View>
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        disabled={!wholeListPriced || alreadyUsingStore || swapBusy !== null}
                        onPress={() => void onSwapEntireList(store)}
                        style={[
                          styles.swapStoreButton,
                          (!wholeListPriced || alreadyUsingStore || swapBusy !== null) &&
                            styles.primaryBtnDisabled,
                        ]}
                      >
                        <Text style={styles.swapStoreButtonText}>
                          {swapBusy === `store:${store.id}`
                            ? "Swapping list..."
                            : alreadyUsingStore
                              ? "List already uses this store"
                              : "Swap entire list to this store"}
                        </Text>
                      </Pressable>
                      {!wholeListPriced ? (
                        <Text style={styles.muted}>
                          Whole-list swap requires a price for every item.
                        </Text>
                      ) : null}
                      {expanded &&
                        store.items.map((item) => (
                          <View key={item.id} style={styles.priceRow}>
                            <View style={styles.priceRowDetails}>
                              <View style={styles.priceRowHeader}>
                                <Text style={styles.cardName}>{item.name}</Text>
                                {item.price !== null ? (() => {
                                  const product = products.find(
                                    (saved) => saved.id === item.id
                                  );
                                  const alreadyUsingPrice =
                                    product?.external_store_id === store.id &&
                                    product.price === item.price;
                                  return (
                                    <Pressable
                                      accessibilityRole="button"
                                      accessibilityLabel={`Swap ${item.name} to ${store.name}`}
                                      disabled={alreadyUsingPrice || swapBusy !== null}
                                      onPress={() => void onSwapItem(store, item)}
                                      style={[
                                        styles.swapItemButton,
                                        (alreadyUsingPrice || swapBusy !== null) &&
                                          styles.primaryBtnDisabled,
                                      ]}
                                    >
                                      <Text style={styles.swapItemButtonText}>
                                        {swapBusy === `product:${item.id}`
                                          ? "Swapping..."
                                          : alreadyUsingPrice
                                            ? "Current price"
                                            : "Swap this item"}
                                      </Text>
                                    </Pressable>
                                  );
                                })() : null}
                              </View>
                              {item.quantity > 1 ? (
                                <Text style={styles.muted}>Qty {item.quantity}</Text>
                              ) : null}
                            </View>
                            <View style={styles.priceActions}>
                              <Text
                                style={[
                                  item.price === null ? styles.muted : styles.itemPrice,
                                  styles.priceActionText,
                                ]}
                              >
                                {item.price === null
                                  ? "Unavailable"
                                  : item.afterTaxPrice === null
                                    ? "After-tax estimate unavailable"
                                    : `After tax ${formatMoney(item.afterTaxPrice)} each`}
                              </Text>
                            </View>
                          </View>
                        ))}
                    </View>
                  );
                })}
              </View>
            )}
          </>
        )}
        </ScrollView>

      {status === "ready" && profile && (
        <View style={styles.logoutFooter}>
          <Pressable
            accessibilityRole="button"
            onPress={() => void onLogout()}
            style={styles.logoutBtn}
          >
            <Text style={styles.logoutBtnText}>Log out</Text>
          </Pressable>
        </View>
      )}

      <PriceHistoryModal
        visible={activeHistory !== null}
        productName={activeHistory?.name ?? ""}
        data={historyData}
        loading={historyLoading}
        error={historyError}
        onClose={() => {
          setActiveHistory(null);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.white },
  content: { padding: 16, gap: 14, paddingBottom: 28 },
  logoutFooter: { paddingHorizontal: 16, paddingVertical: 8, alignItems: "center" },
  authContent: { flexGrow: 1, justifyContent: "center", padding: 16 },
  authCard: { backgroundColor: colors.card, borderRadius: layout.radius, padding: 18, gap: 12 },
  authTitle: { fontSize: 24, fontWeight: "800", color: colors.text },
  statusRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  profile: { flexDirection: "row", gap: 14, alignItems: "center" },
  avatar: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: colors.placeholder,
  },
  profileText: { flex: 1, gap: 4 },
  name: { fontSize: 20, fontWeight: "800", color: colors.text },
  muted: { color: colors.muted, fontSize: 13 },
  section: { gap: 8 },
  sectionTitle: { fontSize: 16, fontWeight: "700", color: colors.text },
  label: { fontSize: 13, fontWeight: "700", color: colors.text, marginTop: 4 },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 12,
    fontSize: 16,
    color: colors.text,
    backgroundColor: colors.white,
  },
  errorBox: {
    backgroundColor: colors.dangerSoft,
    borderRadius: layout.radius,
    padding: 14,
    gap: 10,
  },
  errorText: { color: colors.danger, fontSize: 14 },
  primaryBtn: {
    backgroundColor: colors.green,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: "center",
    marginTop: 6,
  },
  primaryBtnDisabled: { opacity: 0.45 },
  primaryBtnText: { color: colors.white, fontWeight: "700" },
  secondaryBtn: {
    borderWidth: 1,
    borderColor: colors.black,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: "center",
  },
  secondaryBtnText: { color: colors.text, fontWeight: "700" },
  switchText: { textAlign: "center", color: colors.greenDark, fontWeight: "700", marginTop: 8 },
  logoutBtn: {
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  logoutBtnText: { color: colors.text, fontWeight: "700", fontSize: 11 },
  card: {
    backgroundColor: colors.card,
    borderRadius: layout.radius,
    padding: 14,
    gap: 4,
  },
  storeGroup: { gap: 8, marginTop: 6 },
  storeGroupHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderLeftWidth: 4,
    borderLeftColor: colors.green,
    paddingLeft: 10,
    paddingVertical: 5,
  },
  storeGroupTitle: { flex: 1, color: colors.text, fontSize: 14, fontWeight: "800" },
  storeGroupCount: { color: colors.greenDark, fontSize: 12, fontWeight: "700" },
  cardTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "baseline",
    gap: 12,
  },
  cardName: { flex: 1, fontWeight: "700", color: colors.text, fontSize: 16 },
  cardPrice: { fontWeight: "800", color: colors.greenDark, fontSize: 16 },
  total: { color: colors.greenDark, fontSize: 16, fontWeight: "800" },
  compareRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  compareInput: { flex: 1 },
  compareButton: { marginTop: 0, paddingHorizontal: 16 },
  compareCard: {
    gap: 10,
    padding: 12,
    borderRadius: layout.radius,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  compareSummary: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 8,
    borderRadius: 10,
    backgroundColor: colors.card,
  },
  compareDetails: { flex: 1, gap: 4 },
  totalDetails: { alignItems: "flex-end", gap: 2 },
  detailsButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    borderWidth: 1,
    borderColor: colors.green,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
    marginTop: 3,
  },
  detailsButtonText: { color: colors.greenDark, fontSize: 12, fontWeight: "700" },
  detailsArrow: { color: colors.greenDark, fontSize: 16, fontWeight: "800" },
  successText: { color: colors.greenDark, fontSize: 14, fontWeight: "600" },
  swapStoreButton: {
    borderRadius: 10,
    backgroundColor: colors.green,
    alignItems: "center",
    paddingVertical: 10,
  },
  swapStoreButtonText: { color: colors.white, fontWeight: "700", fontSize: 13 },
  priceRow: {
    flexDirection: "column",
    alignItems: "stretch",
    gap: 8,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingVertical: 12,
    marginHorizontal: 8,
  },
  priceRowDetails: { gap: 4, width: "100%" },
  priceRowHeader: { flexDirection: "row", alignItems: "center", gap: 8 },
  itemPrice: { color: colors.greenDark, fontSize: 13, fontWeight: "700" },
  priceActionText: { width: "100%", textAlign: "left" },
  priceActions: { alignItems: "flex-end", gap: 8, width: "100%" },
  swapItemButton: {
    borderWidth: 1,
    borderColor: colors.greenDark,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  swapItemButtonText: { color: colors.greenDark, fontSize: 12, fontWeight: "700" },
  cardActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 10,
  },
  actionBtn: {
    minWidth: 100,
    height: 36,
    borderWidth: 1,
    borderRadius: 10,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 12,
  },
  historyBtn: {
    borderColor: colors.greenDark,
  },
  historyBtnText: {
    color: colors.greenDark,
    fontWeight: "700",
    fontSize: 13,
  },
  removeBtn: {
    borderColor: colors.border,
    marginTop: 0,
    alignSelf: "auto",
  },
  removeBtnText: {
    color: colors.danger,
    fontWeight: "700",
    fontSize: 13,
  },
});
