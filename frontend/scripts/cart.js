// Shopping cart of the storefront.
//
// Guests keep the cart in localStorage ({ productId: quantity }), exactly as before.
// Signed-in users (customer or admin role) have a personal cart stored on the server
// (/api/cart, one per account); localStorage only mirrors it so that badges and pages can
// read it synchronously. Server calls run one after another, so quick clicks on +/- reach
// the API in the same order as they were made.
import * as Api from "./apiService.js";
import { clearStoredCart, mirrorServerCart, readCart, readItemIds, writeCart } from "./cartStorage.js";
import { clearSession, getSession, renderAccountMenu, updateCartBadge } from "./session.js";

const PRODUCT_ID_PATTERN = /^[1-9]\d*$/;

let queue = Promise.resolve();

function enqueue(task) {
    const run = queue.then(task, task);
    queue = run.catch(() => undefined);
    return run;
}

function currentToken() {
    const session = getSession();
    return session ? session.token : null;
}

export function isServerCart() {
    return currentToken() !== null;
}

function mirror(serverCart) {
    mirrorServerCart(serverCart);
    updateCartBadge();
    return serverCart;
}

// Same look as the storefront's notifications; the text is never parsed as HTML.
function showError(message) {
    const container = document.getElementById("notification-container");
    if (!container) {
        console.error(message);
        return;
    }
    const notification = document.createElement("div");
    notification.className = "my-notification";
    const text = document.createElement("div");
    text.className = "notification-message";
    text.textContent = message;
    notification.append(text);
    container.append(notification);
    setTimeout(() => {
        notification.classList.add("notification-fade-out");
        notification.addEventListener("animationend", () => notification.remove());
    }, 4000);
}

// Runs a server update; on failure the local copy is restored from the server.
// Resolves to true when the update was accepted.
function serverUpdate(request) {
    return enqueue(async () => {
        const token = currentToken();
        if (!token) {
            return true;
        }
        try {
            mirror(await request(token));
            return true;
        } catch (error) {
            if (error.status === 401) {
                // The session expired: continue as a guest with the local cart.
                clearSession();
                renderAccountMenu(null);
                return false;
            }
            showError(`Cart was not updated: ${error.message}`);
            try {
                mirror(await Api.getServerCart(token));
            } catch (refreshError) {
                console.error("Could not reload the cart:", refreshError);
            }
            return false;
        }
    });
}

async function itemIdFor(token, productId) {
    let itemId = readItemIds()[productId];
    if (!itemId) {
        mirror(await Api.getServerCart(token));
        itemId = readItemIds()[productId];
    }
    return itemId;
}

export function addToCart(productId, quantity = 1) {
    const amount = Number(quantity);
    const id = String(productId);
    if (!PRODUCT_ID_PATTERN.test(id) || !Number.isInteger(amount) || amount <= 0) {
        return Promise.resolve(false);
    }
    const cart = readCart();
    cart[id] = (Number.isInteger(cart[id]) && cart[id] > 0 ? cart[id] : 0) + amount;
    writeCart(cart);
    return serverUpdate(token => Api.addCartItem(token, Number(id), amount));
}

export function setQuantity(productId, quantity) {
    const id = String(productId);
    if (!Number.isInteger(quantity) || quantity <= 0) {
        return removeFromCart(id);
    }
    const cart = readCart();
    cart[id] = quantity;
    writeCart(cart);
    return serverUpdate(async token => {
        const itemId = await itemIdFor(token, id);
        return itemId
            ? Api.updateCartItem(token, itemId, quantity)
            : Api.addCartItem(token, Number(id), quantity);
    });
}

export function removeFromCart(productId) {
    const id = String(productId);
    const cart = readCart();
    delete cart[id];
    writeCart(cart);
    return serverUpdate(async token => {
        const itemId = await itemIdFor(token, id);
        return itemId ? Api.removeCartItem(token, itemId) : Api.getServerCart(token);
    });
}

export function clearCart() {
    clearStoredCart();
    return serverUpdate(token => Api.clearServerCart(token));
}

// Guests only preview a promo code; for signed-in users it is applied to their cart on the server.
export async function applyPromo(code) {
    const token = currentToken();
    if (!token) {
        return Api.getByCode(code);
    }
    try {
        const serverCart = await enqueue(() => Api.applyCartPromo(token, (code || "").trim()));
        mirror(serverCart);
        const promo = serverCart.promo_code;
        return promo ? { id: promo.code, code: promo.code, value: promo.discount_percentage } : null;
    } catch (error) {
        return null;
    }
}

function toView(serverCart) {
    const productQuantity = {};
    const products = [];
    serverCart.items.forEach(item => {
        const id = String(item.product_id);
        productQuantity[id] = item.quantity;
        products.push({
            id,
            name: item.product.title,
            category: item.product.category,
            image: item.product.images[0] || "",
            images: item.product.images,
            price: item.product.price
        });
    });
    const promo = serverCart.promo_code
        ? { id: serverCart.promo_code.code, code: serverCart.promo_code.code, value: serverCart.promo_code.discount_percentage }
        : null;
    return { productQuantity, products, promo };
}

// Data for the cart page in the shape cartPage.js uses: { productQuantity, products, promo }.
export async function loadCartView() {
    const token = currentToken();
    if (token) {
        try {
            return toView(mirror(await enqueue(() => Api.getServerCart(token))));
        } catch (error) {
            if (error.status === 401) {
                clearSession();
                renderAccountMenu(null);
            } else {
                showError(`Could not load your cart: ${error.message}`);
            }
        }
    }
    const view = await Api.getCart(readCart());
    return { ...view, promo: null };
}

// After signing in, the guest cart is added to the account's cart on the server.
export async function mergeGuestCart(token) {
    const guestCart = readCart();
    for (const [productId, quantity] of Object.entries(guestCart)) {
        if (!PRODUCT_ID_PATTERN.test(productId) || !Number.isInteger(quantity) || quantity <= 0) {
            continue;
        }
        try {
            await Api.addCartItem(token, Number(productId), quantity);
        } catch (error) {
            // Out of stock or removed from the catalog: that item is not carried over.
        }
    }
    try {
        mirrorServerCart(await Api.getServerCart(token));
    } catch (error) {
        clearStoredCart();
    }
}

// Signed-in users see the current state of their server cart on every page that sells.
if (isServerCart()) {
    enqueue(async () => {
        const token = currentToken();
        try {
            mirror(await Api.getServerCart(token));
        } catch (error) {
            if (error.status === 401) {
                clearSession();
                renderAccountMenu(null);
            }
        }
    });
}
