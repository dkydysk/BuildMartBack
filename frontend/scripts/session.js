// Session of the signed-in user (JWT in localStorage) and the account menu in the header.
// Included on every page; the sign-in and admin pages also import its helpers.
import * as Api from "./apiService.js";
import { clearStoredCart, readCart } from "./cartStorage.js";

const TOKEN_KEY = "buildmart.token";
const USER_KEY = "buildmart.user";

export function getSession() {
    try {
        const token = localStorage.getItem(TOKEN_KEY);
        const user = JSON.parse(localStorage.getItem(USER_KEY));
        return token && user && user.email ? { token, user } : null;
    } catch (error) {
        return null;
    }
}

export function saveSession(auth) {
    localStorage.setItem(TOKEN_KEY, auth.token);
    localStorage.setItem(USER_KEY, JSON.stringify(auth.user));
}

export function clearSession() {
    const hadSession = localStorage.getItem(TOKEN_KEY) !== null;
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    if (hadSession) {
        // A signed-in user's local cart is a copy of the account's server cart: it must not be
        // left behind as a "guest" cart (it would be merged into the next account that signs in).
        // A guest's own cart is kept.
        clearStoredCart();
        sessionStorage.removeItem("buildmart.cartNotice");
    }
}

export function isAdmin(session) {
    return Boolean(session && session.user.role === "admin");
}

// Confirms the stored token with the API: expired or revoked tokens are dropped.
export async function verifySession() {
    const session = getSession();
    if (!session) {
        return null;
    }
    try {
        const { user } = await Api.getCurrentUser(session.token);
        if (localStorage.getItem(TOKEN_KEY) !== session.token) {
            return getSession(); // Signed out or signed in again meanwhile.
        }
        const fresh = { token: session.token, user };
        saveSession(fresh);
        return fresh;
    } catch (error) {
        if (localStorage.getItem(TOKEN_KEY) !== session.token) {
            return getSession();
        }
        if (error.status === 401) {
            clearSession();
            return null;
        }
        // The API is unreachable: keep the local session for now.
        return session;
    }
}

export function updateCartBadge() {
    const badge = document.getElementById("cart-quantity-text");
    if (!badge) {
        return;
    }
    let totalQuantity = 0;
    Object.values(readCart()).forEach(quantity => {
        if (Number.isInteger(quantity) && quantity > 0) {
            totalQuantity += quantity;
        }
    });
    badge.textContent = totalQuantity;
    badge.style.display = totalQuantity === 0 ? "none" : "flex";
}

function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) {
        node.className = className;
    }
    if (text !== undefined) {
        node.textContent = text;
    }
    return node;
}

const ICONS = {
    admin: '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="tw:size-4"><rect width="7" height="9" x="3" y="3" rx="1"/><rect width="7" height="5" x="14" y="3" rx="1"/><rect width="7" height="9" x="14" y="12" rx="1"/><rect width="7" height="5" x="3" y="16" rx="1"/></svg>',
    logout: '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="tw:size-4"><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/></svg>'
};

function signOut() {
    clearSession();
    const page = window.location.pathname.split("/").pop();
    // Reload so nothing of the previous user's data (e.g. the cart page) stays on screen.
    if (page === "admin.html") {
        window.location.href = "index.html";
    } else {
        window.location.reload();
    }
}

function closeDropdown() {
    const dropdown = document.getElementById("account-dropdown");
    const button = document.getElementById("account-button");
    if (dropdown) {
        dropdown.classList.add("tw:hidden");
    }
    if (button) {
        button.setAttribute("aria-expanded", "false");
    }
}

function buildDropdown(session) {
    const dropdown = element("div", "tw:hidden tw:absolute tw:right-0 tw:top-full tw:mt-2 tw:w-64 tw:rounded-[10px] tw:border tw:border-[#E5E7EB] tw:bg-white tw:py-2 tw:shadow-lg tw:z-50");
    dropdown.id = "account-dropdown";
    dropdown.setAttribute("role", "menu");

    const info = element("div", "tw:px-4 tw:pt-1 tw:pb-3 tw:mb-1 tw:border-b tw:border-[#E5E7EB]");
    info.append(
        element("p", "tw:text-xs tw:text-[#6A7282]", isAdmin(session) ? "Signed in as administrator" : "Signed in as"),
        element("p", "tw:text-sm tw:font-semibold tw:text-[#101828] tw:truncate", session.user.email)
    );
    dropdown.append(info);

    const itemClass = "tw:flex tw:w-full tw:items-center tw:gap-2 tw:px-4 tw:py-2 tw:text-left tw:text-sm tw:text-[#364153] tw:hover:bg-[#F9FAFB] tw:hover:text-[#F54900] tw:transition-colors";
    if (isAdmin(session)) {
        const adminLink = element("a", itemClass);
        adminLink.href = "admin.html";
        adminLink.setAttribute("role", "menuitem");
        adminLink.innerHTML = ICONS.admin;
        adminLink.append(document.createTextNode("Admin panel"));
        dropdown.append(adminLink);
    }
    const logout = element("button", itemClass);
    logout.type = "button";
    logout.setAttribute("role", "menuitem");
    logout.innerHTML = ICONS.logout;
    logout.append(document.createTextNode("Sign out"));
    logout.addEventListener("click", signOut);
    dropdown.append(logout);
    return dropdown;
}

function renderMobileAccountLinks(session) {
    const nav = document.querySelector("#mobile-menu nav");
    if (!nav) {
        return;
    }
    const previous = document.getElementById("mobile-account-links");
    if (previous) {
        previous.remove();
    }
    const block = element("div", "tw:flex tw:flex-col tw:gap-4 tw:pt-4 tw:border-t tw:border-[#E5E7EB]");
    block.id = "mobile-account-links";
    const linkClass = "tw:text-[#364153] tw:hover:text-[#F54900] tw:text-left";

    if (!session) {
        const signIn = element("a", linkClass, "Sign in");
        signIn.href = "login.html";
        block.append(signIn);
    } else {
        block.append(element("span", "tw:text-sm tw:text-[#6A7282] tw:truncate", session.user.email));
        if (isAdmin(session)) {
            const adminLink = element("a", linkClass, "Admin panel");
            adminLink.href = "admin.html";
            block.append(adminLink);
        }
        const logout = element("button", linkClass, "Sign out");
        logout.type = "button";
        logout.addEventListener("click", signOut);
        block.append(logout);
    }
    nav.append(block);
}

export function renderAccountMenu(session) {
    const root = document.getElementById("account-menu");
    const button = document.getElementById("account-button");
    renderMobileAccountLinks(session);
    if (!root || !button) {
        return;
    }

    const previous = document.getElementById("account-dropdown");
    if (previous) {
        previous.remove();
    }
    const dot = document.getElementById("account-status-dot");
    if (dot) {
        dot.remove();
    }

    if (!session) {
        button.setAttribute("href", "login.html");
        button.setAttribute("aria-label", "Sign in");
        button.removeAttribute("aria-haspopup");
        button.removeAttribute("aria-expanded");
        return;
    }

    button.setAttribute("href", "#");
    button.setAttribute("aria-label", `Account: ${session.user.email}`);
    button.setAttribute("aria-haspopup", "menu");
    button.setAttribute("aria-expanded", "false");
    const statusDot = element("span", "tw:absolute tw:top-1 tw:right-1 tw:size-2 tw:rounded-full tw:bg-[#00A63E] tw:ring-2 tw:ring-white");
    statusDot.id = "account-status-dot";
    button.append(statusDot);
    root.append(buildDropdown(session));
}

function initAccountMenu() {
    const button = document.getElementById("account-button");
    if (button) {
        button.addEventListener("click", event => {
            const dropdown = document.getElementById("account-dropdown");
            if (!dropdown) {
                return; // Guest: follow the link to the sign-in page.
            }
            event.preventDefault();
            const opening = dropdown.classList.contains("tw:hidden");
            dropdown.classList.toggle("tw:hidden", !opening);
            button.setAttribute("aria-expanded", String(opening));
        });
    }
    document.addEventListener("click", event => {
        const root = document.getElementById("account-menu");
        if (root && !root.contains(event.target)) {
            closeDropdown();
        }
    });
    document.addEventListener("keydown", event => {
        if (event.key === "Escape") {
            closeDropdown();
        }
    });

    renderAccountMenu(getSession());
    verifySession().then(session => renderAccountMenu(session));
}

initAccountMenu();
