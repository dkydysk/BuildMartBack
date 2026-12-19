// localStorage keys of the cart, shared by session.js and cart.js.
// "cart" keeps the format of the original storefront: { productId: quantity }.
const CART_KEY = "cart";
// Cart item ids on the server for signed-in users: { productId: cartItemId }.
const ITEM_IDS_KEY = "buildmart.cartItemIds";
// Quantities a signed-in user chose that the server has not confirmed yet: { productId: quantity }
// (0 = remove). Kept across page loads so a change is not lost when the user navigates away.
const PENDING_KEY = "buildmart.cartPending";

function readObject(key) {
    try {
        const value = JSON.parse(localStorage.getItem(key));
        return value && typeof value === "object" && !Array.isArray(value) ? value : {};
    } catch (error) {
        return {};
    }
}

export function readCart() {
    return readObject(CART_KEY);
}

export function writeCart(cart) {
    localStorage.setItem(CART_KEY, JSON.stringify(cart));
}

export function readItemIds() {
    return readObject(ITEM_IDS_KEY);
}

export function readPending() {
    return readObject(PENDING_KEY);
}

export function writePending(pending) {
    localStorage.setItem(PENDING_KEY, JSON.stringify(pending));
}

export function clearStoredCart() {
    localStorage.removeItem(CART_KEY);
    localStorage.removeItem(ITEM_IDS_KEY);
    localStorage.removeItem(PENDING_KEY);
}

// Replaces the local copy with the cart returned by the API (GET/POST/PATCH/DELETE /api/cart...).
export function mirrorServerCart(serverCart) {
    const cart = {};
    const itemIds = {};
    serverCart.items.forEach(item => {
        cart[item.product_id] = item.quantity;
        itemIds[item.product_id] = item.id;
    });
    writeCart(cart);
    localStorage.setItem(ITEM_IDS_KEY, JSON.stringify(itemIds));
    return serverCart;
}
