// Data layer of the storefront: talks to the BuildMart REST API and converts its responses
// into the shapes the page scripts already use, so the pages themselves stay unchanged.

const PRODUCTION_API_URL = "https://buildmart-api-1ndv.onrender.com";
const LOCAL_API_PORT = 3000;
// localhost, loopback and private network addresses (opening the dev storefront from a phone)
const LOCAL_HOST_PATTERN = /^(localhost|\[::1\]|127(\.\d+){3}|10(\.\d+){3}|192\.168(\.\d+){2}|172\.(1[6-9]|2\d|3[01])(\.\d+){2})?$/;

function resolveApiUrl() {
    if (window.BUILDMART_API_URL) {
        return window.BUILDMART_API_URL;
    }
    const { protocol, hostname } = window.location;
    if (LOCAL_HOST_PATTERN.test(hostname)) {
        // Local development: the API runs on the same machine as the storefront.
        return `${protocol === "https:" ? "https:" : "http:"}//${hostname || "localhost"}:${LOCAL_API_PORT}`;
    }
    return PRODUCTION_API_URL;
}

export const url = resolveApiUrl();

// Product ids are positive integers; anything else ("01", "abc") cannot match a product.
const PRODUCT_ID_PATTERN = /^[1-9]\d*$/;

const SORT_OPTIONS = {
    name_asc: { sort_by: "title", order: "asc" },
    name_desc: { sort_by: "title", order: "desc" },
    price_asc: { sort_by: "price", order: "asc" },
    price_desc: { sort_by: "price", order: "desc" }
};

function emptyPage() {
    return {
        content: [],
        totalElements: 0,
        totalPages: 0,
        size: 0,
        number: 0,
        first: true,
        last: true,
        empty: true
    };
}

// Returns the parsed JSON body, or null when the resource does not exist.
async function request(path, params) {
    const query = params && params.toString() ? `?${params.toString()}` : "";
    const response = await fetch(`${url}${path}${query}`);
    if (response.status === 404 || response.status === 400) {
        return null;
    }
    if (!response.ok) {
        throw new Error(`API request failed: ${response.status}`);
    }
    return response.json();
}

function toProduct(product) {
    return {
        id: String(product.id),
        name: product.title,
        category: product.category,
        image: product.images[0] || "",
        images: product.images,
        rating: product.rating,
        price: product.price,
        discount: product.discount,
        description: product.description,
        technicalSpecifications: product.specifications || {},
        relatedProducts: (product.related_product_ids || []).map(String),
        stockQuantity: product.stock_quantity
    };
}

function toPage(data) {
    if (!data) {
        return emptyPage();
    }
    const { items, meta } = data;
    return {
        content: items.map(toProduct),
        totalElements: meta.total_items,
        totalPages: meta.total_pages,
        size: meta.limit,
        number: meta.current_page - 1,
        first: meta.current_page <= 1,
        last: meta.current_page >= meta.total_pages,
        empty: items.length === 0
    };
}

function catalogParams(page, size, sort, search) {
    const params = new URLSearchParams();
    if (search) {
        params.append("search", search);
    }
    if (page !== null && page !== undefined) {
        // The pages count from 0, the API from 1.
        params.append("page", page + 1);
    }
    if (size !== null && size !== undefined) {
        params.append("limit", size);
    }
    const sortOption = SORT_OPTIONS[sort];
    if (sortOption) {
        params.append("sort_by", sortOption.sort_by);
        params.append("order", sortOption.order);
    }
    return params;
}

export async function getAll(page, size, sort, search) {
    try {
        return toPage(await request("/api/products", catalogParams(page, size, sort, search)));
    } catch (error) {
        console.error("API Request Failed:", error);
        return emptyPage();
    }
}

// Resolves to { product }, { missing: true } when the product does not exist,
// or { error } when the API could not be reached.
async function loadProduct(id) {
    if (!PRODUCT_ID_PATTERN.test(String(id ?? ""))) {
        return { missing: true };
    }
    try {
        const product = await request(`/api/products/${id}`);
        return product ? { product: toProduct(product) } : { missing: true };
    } catch (error) {
        console.error("API Request Failed:", error);
        return { error };
    }
}

export async function getById(id) {
    const result = await loadProduct(id);
    return result.product || null;
}

export async function getAllCategories() {
    try {
        const categories = (await request("/api/products/categories")) || [];
        return categories.map(category => ({
            name: category.name,
            quantity: category.product_count,
            image: category.image
        }));
    } catch (error) {
        console.error("API Request Failed:", error);
        return [];
    }
}

export async function getByDiscount() {
    const params = new URLSearchParams({ has_discount: "true", limit: "100", sort_by: "created_at", order: "asc" });
    try {
        const data = await request("/api/products", params);
        return data ? data.items.map(toProduct) : [];
    } catch (error) {
        console.error("API Request Failed:", error);
        return [];
    }
}

export async function getByParams(minPrice, maxPrice, rating, category, page, size, sort, search) {
    const params = catalogParams(page, size, sort, search);
    if (category !== null && category !== undefined) {
        params.append("category", category);
    }
    if (rating !== null && rating !== undefined) {
        params.append("min_rating", rating);
    }
    if (minPrice !== null && minPrice !== undefined && !Number.isNaN(minPrice)) {
        params.append("min_price", minPrice);
    }
    if (maxPrice !== null && maxPrice !== undefined && !Number.isNaN(maxPrice)) {
        params.append("max_price", maxPrice);
    }
    try {
        return toPage(await request("/api/products", params));
    } catch (error) {
        console.error("API Request Failed:", error);
        return emptyPage();
    }
}

export async function getByCode(code) {
    const trimmed = (code || "").trim();
    if (!trimmed) {
        return null;
    }
    try {
        const promo = await request(`/api/promo-codes/${encodeURIComponent(trimmed)}`);
        return promo ? { id: promo.code, code: promo.code, value: promo.discount_percentage } : null;
    } catch (error) {
        console.error("API Request Failed:", error);
        return null;
    }
}

function forgetStoredCartItems(ids) {
    try {
        const stored = JSON.parse(localStorage.getItem("cart")) || {};
        ids.forEach(id => delete stored[id]);
        localStorage.setItem("cart", JSON.stringify(stored));
    } catch (error) {
        console.error("Could not update the stored cart:", error);
    }
}

// The storefront keeps the guest cart in localStorage ({ productId: quantity });
// product details and prices always come from the API.
export async function getCart(cartData) {
    const quantities = cartData || {};
    const ids = Object.keys(quantities);
    const results = await Promise.all(ids.map(id => loadProduct(id)));

    const productQuantity = {};
    const products = [];
    const invalid = [];
    results.forEach((result, index) => {
        const id = ids[index];
        const quantity = quantities[id];
        // A cleared or negative quantity field on the product page can store 0, -1 or null.
        const validQuantity = Number.isInteger(quantity) && quantity > 0;
        if (result.product && validQuantity) {
            productQuantity[id] = quantity;
            products.push(result.product);
        } else if (result.missing || (result.product && !validQuantity)) {
            invalid.push(id);
        }
    });

    // Products deleted from the catalog (or stored with an unusable quantity) disappear
    // from the stored cart too, so the cart badge stays in sync on every page.
    if (invalid.length > 0) {
        forgetStoredCartItems(invalid);
    }
    return { productQuantity, products };
}

// ---------------------------------------------------------------------------------------------
// Account and admin pages: requests that send JSON and/or the JWT and report API errors.

export class ApiError extends Error {
    constructor(status, message, details) {
        super(message);
        this.name = "ApiError";
        this.status = status;
        this.details = details || [];
    }
}

async function send(path, { method = "GET", body, token, formData, keepalive = false } = {}) {
    const headers = {};
    if (token) {
        headers.Authorization = `Bearer ${token}`;
    }
    let payload;
    if (formData) {
        payload = formData;
    } else if (body !== undefined) {
        headers["Content-Type"] = "application/json";
        payload = JSON.stringify(body);
    }

    let response;
    try {
        // keepalive lets cart updates finish even if the user navigates away right after clicking.
        response = await fetch(`${url}${path}`, { method, headers, body: payload, keepalive });
    } catch (error) {
        throw new ApiError(0, "Cannot reach the server. Check your connection and try again.");
    }
    if (response.status === 204) {
        return null;
    }
    const data = await response.json().catch(() => null);
    if (!response.ok) {
        const message = data && data.error && data.error.message ? data.error.message : `Request failed (${response.status})`;
        throw new ApiError(response.status, message, data && data.error ? data.error.details : []);
    }
    return data;
}

export function login(email, password) {
    return send("/api/auth/login", { method: "POST", body: { email, password } });
}

export function register(email, password) {
    return send("/api/auth/register", { method: "POST", body: { email, password } });
}

export function getCurrentUser(token) {
    return send("/api/auth/me", { token });
}

// Admin panel: raw API shapes (snake_case fields, items/meta pagination).
export function listProducts(params) {
    return send(`/api/products?${new URLSearchParams(params).toString()}`);
}

export function listCategories() {
    return send("/api/products/categories");
}

export function getProductDetails(id) {
    return send(`/api/products/${encodeURIComponent(id)}`);
}

export function createProduct(token, product) {
    return send("/api/products", { method: "POST", body: product, token });
}

export function updateProduct(token, id, changes) {
    return send(`/api/products/${encodeURIComponent(id)}`, { method: "PATCH", body: changes, token });
}

export function deleteProduct(token, id) {
    return send(`/api/products/${encodeURIComponent(id)}`, { method: "DELETE", token });
}

export function uploadImages(token, files) {
    const formData = new FormData();
    files.forEach(file => formData.append("images", file));
    return send("/api/media/images", { method: "POST", formData, token });
}

// Personal cart of the signed-in user (stored on the server, one per account).
export function getServerCart(token) {
    return send("/api/cart", { token });
}

export function addCartItem(token, productId, quantity) {
    return send("/api/cart/items", { method: "POST", body: { product_id: productId, quantity }, token, keepalive: true });
}

export function updateCartItem(token, itemId, quantity) {
    return send(`/api/cart/items/${encodeURIComponent(itemId)}`, { method: "PATCH", body: { quantity }, token, keepalive: true });
}

export function removeCartItem(token, itemId) {
    return send(`/api/cart/items/${encodeURIComponent(itemId)}`, { method: "DELETE", token, keepalive: true });
}

export function clearServerCart(token) {
    return send("/api/cart", { method: "DELETE", token, keepalive: true });
}

export function applyCartPromo(token, code) {
    return send("/api/cart/apply-promo", { method: "POST", body: { code }, token });
}
