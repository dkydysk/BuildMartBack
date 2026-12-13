// Data layer of the storefront: talks to the BuildMart REST API and converts its responses
// into the shapes the page scripts already use, so the pages themselves stay unchanged.

const PRODUCTION_API_URL = "https://buildmart-api.onrender.com";
const isLocalHost = ["localhost", "127.0.0.1", ""].includes(window.location.hostname);

export const url = window.BUILDMART_API_URL || (isLocalHost ? "http://localhost:3000" : PRODUCTION_API_URL);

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

function catalogParams(page, size, sort) {
    const params = new URLSearchParams();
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

export async function getAll(page, size, sort) {
    try {
        return toPage(await request("/api/products", catalogParams(page, size, sort)));
    } catch (error) {
        console.error("API Request Failed:", error);
        return emptyPage();
    }
}

export async function getById(id) {
    if (!id) {
        return null;
    }
    try {
        const product = await request(`/api/products/${encodeURIComponent(id)}`);
        return product ? toProduct(product) : null;
    } catch (error) {
        console.error("API Request Failed:", error);
        return null;
    }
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

export async function getByParams(minPrice, maxPrice, rating, category, page, size, sort) {
    const params = catalogParams(page, size, sort);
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

// The storefront keeps the guest cart in localStorage ({ productId: quantity });
// product details and prices always come from the API.
export async function getCart(cartData) {
    const quantities = cartData || {};
    const products = (await Promise.all(Object.keys(quantities).map(id => getById(id)))).filter(Boolean);
    const productQuantity = {};
    products.forEach(product => {
        productQuantity[product.id] = quantities[product.id];
    });
    return { productQuantity, products };
}
