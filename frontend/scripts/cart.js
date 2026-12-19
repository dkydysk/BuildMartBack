// Shopping cart of the storefront.
//
// Guests keep the cart in localStorage ({ productId: quantity }), exactly as before.
// Signed-in users (customer or admin role) have a personal cart stored on the server
// (/api/cart, one per account); localStorage only mirrors it so that badges and pages can
// read it synchronously.
//
// How a signed-in user's change reaches the server:
// 1. the wanted quantity of the product is written to the local cart and to a "pending" list
//    (cartStorage.js), so it survives leaving the page before the request is sent;
// 2. a queued task sends that absolute quantity (PATCH / POST / DELETE) — resending it is safe,
//    and several quick clicks collapse into one request with the latest value;
// 3. the server's answer replaces the local copy, unless the user signed out or switched
//    accounts in the meantime. Pending changes are sent again when the next page loads.
import * as Api from "./apiService.js";
import { mirrorServerCart, readCart, readItemIds, readPending, writeCart, writePending } from "./cartStorage.js";
import { clearSession, getSession, renderAccountMenu, updateCartBadge } from "./session.js";

const PRODUCT_ID_PATTERN = /^[1-9]\d*$/;
// The API accepts at most this many units in one cart line (backend cart.schemas.ts).
const MAX_LINE_QUANTITY = 10000;
const NOTICE_KEY = "buildmart.cartNotice";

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

// Same look as the storefront's notifications; the text is never parsed as HTML.
function showNotice(message) {
    const container = document.getElementById("notification-container");
    if (!container) {
        console.warn(message);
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
    }, 5000);
}

// Uses the server's cart and keeps changes that have not been confirmed yet on top of it.
function applyServerCart(serverCart) {
    mirrorServerCart(serverCart);
    const pending = readPending();
    if (Object.keys(pending).length > 0) {
        const cart = readCart();
        Object.entries(pending).forEach(([id, quantity]) => {
            if (quantity > 0) {
                cart[id] = quantity;
            } else {
                delete cart[id];
            }
        });
        writeCart(cart);
    }
    updateCartBadge();
    return serverCart;
}

function handleExpiredSession() {
    clearSession(); // also forgets the copy of the account's cart
    renderAccountMenu(null);
    updateCartBadge();
}

function forgetPending(id, sentQuantity) {
    const pending = readPending();
    if (pending[id] === sentQuantity) {
        delete pending[id];
        writePending(pending);
    }
}

class SessionChangedError extends Error {}

function assertSameSession(token) {
    if (currentToken() !== token) {
        throw new SessionChangedError("The session changed while the cart was being updated");
    }
}

// POST adds to an existing line; if the line already existed (created by another tab or
// device), set it to the wanted quantity so that resending stays absolute.
async function addLine(token, id, quantity) {
    const serverCart = await Api.addCartItem(token, Number(id), quantity);
    const line = serverCart.items.find(item => String(item.product_id) === id);
    return line && line.quantity !== quantity ? Api.updateCartItem(token, line.id, quantity) : serverCart;
}

async function sendQuantity(token, id, quantity) {
    let itemId = readItemIds()[id];
    if (!itemId) {
        const serverCart = await Api.getServerCart(token);
        assertSameSession(token);
        applyServerCart(serverCart);
        itemId = readItemIds()[id];
    }
    if (quantity <= 0) {
        if (!itemId) {
            return Api.getServerCart(token);
        }
        try {
            return await Api.removeCartItem(token, itemId);
        } catch (error) {
            // Already removed (e.g. the same change was sent from another page).
            if (error.status === 404) {
                return Api.getServerCart(token);
            }
            throw error;
        }
    }
    if (!itemId) {
        return addLine(token, id, quantity);
    }
    try {
        return await Api.updateCartItem(token, itemId, quantity);
    } catch (error) {
        if (error.status !== 404) {
            throw error;
        }
        // The line was removed or re-created elsewhere: add or set it again.
        return addLine(token, id, quantity);
    }
}

// Sends the latest wanted quantity of one product. Resolves to true when the server accepted it.
async function pushPending(id) {
    const token = currentToken();
    const target = readPending()[id];
    if (!token || target === undefined) {
        return true; // Signed out, or an earlier task already sent this value.
    }
    try {
        const serverCart = await sendQuantity(token, id, target);
        if (currentToken() !== token) {
            return false;
        }
        forgetPending(id, target);
        applyServerCart(serverCart);
        return true;
    } catch (error) {
        if (currentToken() !== token) {
            return false;
        }
        if (error.status === 0) {
            // Offline: the change stays pending and is sent on the next page load.
            showNotice("Cannot reach the server right now. Your cart will be saved when the connection is back.");
            return false;
        }
        forgetPending(id, target);
        if (error.status === 401) {
            handleExpiredSession();
            return false;
        }
        showNotice(`Cart was not updated: ${error.message}`);
        try {
            const serverCart = await Api.getServerCart(token);
            if (currentToken() === token) {
                applyServerCart(serverCart);
            }
        } catch (refreshError) {
            console.error("Could not reload the cart:", refreshError);
        }
        return false;
    }
}

function changeQuantity(productId, quantity) {
    const id = String(productId);
    const cart = readCart();
    if (quantity > 0) {
        cart[id] = quantity;
    } else {
        delete cart[id];
    }
    writeCart(cart);
    if (!currentToken()) {
        return Promise.resolve(true);
    }
    const pending = readPending();
    pending[id] = quantity > 0 ? quantity : 0;
    writePending(pending);
    return enqueue(() => pushPending(id));
}

export function addToCart(productId, quantity = 1) {
    const amount = Number(quantity);
    const id = String(productId);
    if (!PRODUCT_ID_PATTERN.test(id) || !Number.isInteger(amount) || amount <= 0) {
        return Promise.resolve(false);
    }
    const current = readCart()[id];
    return changeQuantity(id, (Number.isInteger(current) && current > 0 ? current : 0) + amount);
}

export function setQuantity(productId, quantity) {
    return changeQuantity(productId, Number.isInteger(quantity) && quantity > 0 ? quantity : 0);
}

export function removeFromCart(productId) {
    return changeQuantity(productId, 0);
}

// Empties the cart (used when placing an order). Resolves to true only when it was emptied.
export function clearCart() {
    const token = currentToken();
    if (!token) {
        writeCart({});
        updateCartBadge();
        return Promise.resolve(true);
    }
    return enqueue(async () => {
        try {
            const serverCart = await Api.clearServerCart(token);
            if (currentToken() !== token) {
                return false;
            }
            writePending({});
            applyServerCart(serverCart);
            return true;
        } catch (error) {
            if (currentToken() !== token) {
                return false;
            }
            if (error.status === 401) {
                handleExpiredSession();
            } else {
                showNotice(`Could not place the order: ${error.message}`);
            }
            return false;
        }
    });
}

// Guests only preview a promo code; for signed-in users it is applied to their cart on the server.
export async function applyPromo(code) {
    const token = currentToken();
    if (!token) {
        return Api.getByCode(code);
    }
    try {
        const serverCart = await enqueue(() => Api.applyCartPromo(token, (code || "").trim()));
        if (currentToken() !== token) {
            return null;
        }
        applyServerCart(serverCart);
        const promo = serverCart.promo_code;
        return promo ? { id: promo.code, code: promo.code, value: promo.discount_percentage } : null;
    } catch (error) {
        if (error.status === 401 && currentToken() === token) {
            handleExpiredSession();
        }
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
            const serverCart = await enqueue(() => Api.getServerCart(token));
            if (currentToken() === token) {
                return toView(applyServerCart(serverCart));
            }
        } catch (error) {
            if (currentToken() === token) {
                if (error.status === 401) {
                    handleExpiredSession();
                } else {
                    showNotice(`Could not load your cart: ${error.message}`);
                }
            }
        }
    }
    const view = await Api.getCart(readCart());
    return { ...view, promo: null };
}

const FAILED = Symbol("failed");

// Resolves to null (added), a product title (only the available quantity was added) or FAILED.
async function addGuestLine(token, id, quantity) {
    try {
        await Api.addCartItem(token, Number(id), Math.min(quantity, MAX_LINE_QUANTITY));
        return null;
    } catch (error) {
        if (error.status === 404) {
            return null; // The product was removed from the catalog.
        }
        if (error.status !== 409 && error.status !== 400) {
            return FAILED;
        }
    }
    // Not enough stock (or above the per-line limit): carry over what is available.
    try {
        const product = await Api.getProductDetails(id);
        const inCart = (await Api.getServerCart(token)).items.find(item => item.product_id === product.id);
        const room = Math.min(product.stock_quantity, MAX_LINE_QUANTITY) - (inCart ? inCart.quantity : 0);
        const allowed = Math.min(quantity, room);
        if (allowed > 0) {
            await Api.addCartItem(token, product.id, allowed);
        }
        return product.title;
    } catch (error) {
        return FAILED;
    }
}

// After signing in, the guest cart is added to the account's cart on the server.
export async function mergeGuestCart(token) {
    const guestCart = readCart();
    const limited = [];
    let failed = false;
    for (const [id, quantity] of Object.entries(guestCart)) {
        if (!PRODUCT_ID_PATTERN.test(id) || !Number.isInteger(quantity) || quantity <= 0) {
            continue;
        }
        const result = await addGuestLine(token, id, quantity);
        if (result === FAILED) {
            failed = true;
        } else if (result) {
            limited.push(result);
        }
    }
    const notices = [];
    if (limited.length > 0) {
        notices.push(`Only the available quantity was added to your cart for: ${[...new Set(limited)].join(", ")}.`);
    }
    if (failed) {
        notices.push("Some items from your cart could not be moved to your account.");
    }
    if (notices.length > 0) {
        sessionStorage.setItem(NOTICE_KEY, notices.join(" "));
    }
    try {
        const serverCart = await Api.getServerCart(token);
        if (currentToken() === token) {
            writePending({});
            mirrorServerCart(serverCart);
        }
    } catch (error) {
        if (currentToken() === token) {
            writeCart({});
        }
    }
}

// --- page load --------------------------------------------------------------------------------

const notice = sessionStorage.getItem(NOTICE_KEY);
// Shown on the first page that can display it (the sign-in page cannot).
if (notice && document.getElementById("notification-container")) {
    sessionStorage.removeItem(NOTICE_KEY);
    showNotice(notice);
}

// Signed-in users: first send changes left over from the previous page, then show the server cart.
if (isServerCart()) {
    enqueue(async () => {
        for (const id of Object.keys(readPending())) {
            await pushPending(id);
        }
        const token = currentToken();
        if (!token) {
            return;
        }
        try {
            const serverCart = await Api.getServerCart(token);
            if (currentToken() === token) {
                applyServerCart(serverCart);
            }
        } catch (error) {
            if (error.status === 401 && currentToken() === token) {
                handleExpiredSession();
            }
        }
    });
}
