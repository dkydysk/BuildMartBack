// Session of the signed-in user (JWT in localStorage) and the account menu in the header.
// Included on every page; the sign-in and admin pages also import its helpers.
import * as Api from "./apiService.js";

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
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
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
        const fresh = { token: session.token, user };
        saveSession(fresh);
        return fresh;
    } catch (error) {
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
    try {
        const cart = JSON.parse(localStorage.getItem("cart")) || {};
        Object.values(cart).forEach(quantity => {
            if (Number.isInteger(quantity) && quantity > 0) {
                totalQuantity += quantity;
            }
        });
    } catch (error) {
        totalQuantity = 0;
    }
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
    admin: '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="size-4"><rect width="7" height="9" x="3" y="3" rx="1"/><rect width="7" height="5" x="14" y="3" rx="1"/><rect width="7" height="9" x="14" y="12" rx="1"/><rect width="7" height="5" x="3" y="16" rx="1"/></svg>',
    logout: '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="size-4"><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/></svg>'
};

function signOut() {
    clearSession();
    const page = window.location.pathname.split("/").pop();
    if (page === "admin.html") {
        window.location.href = "index.html";
        return;
    }
    renderAccountMenu(null);
}

function closeDropdown() {
    const dropdown = document.getElementById("account-dropdown");
    const button = document.getElementById("account-button");
    if (dropdown) {
        dropdown.classList.add("hidden");
    }
    if (button) {
        button.setAttribute("aria-expanded", "false");
    }
}

function buildDropdown(session) {
    const dropdown = element("div", "hidden absolute right-0 top-full mt-2 w-64 rounded-[10px] border border-[#E5E7EB] bg-white py-2 shadow-lg z-50");
    dropdown.id = "account-dropdown";
    dropdown.setAttribute("role", "menu");

    const info = element("div", "px-4 pt-1 pb-3 mb-1 border-b border-[#E5E7EB]");
    info.append(
        element("p", "text-xs text-[#6A7282]", isAdmin(session) ? "Signed in as administrator" : "Signed in as"),
        element("p", "text-sm font-semibold text-[#101828] truncate", session.user.email)
    );
    dropdown.append(info);

    const itemClass = "flex w-full items-center gap-2 px-4 py-2 text-left text-sm text-[#364153] hover:bg-[#F9FAFB] hover:text-[#F54900] transition-colors";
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
    const block = element("div", "flex flex-col gap-4 pt-4 border-t border-[#E5E7EB]");
    block.id = "mobile-account-links";
    const linkClass = "text-[#364153] hover:text-[#F54900] text-left";

    if (!session) {
        const signIn = element("a", linkClass, "Sign in");
        signIn.href = "login.html";
        block.append(signIn);
    } else {
        block.append(element("span", "text-sm text-[#6A7282] truncate", session.user.email));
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
    const statusDot = element("span", "absolute top-1 right-1 size-2 rounded-full bg-[#00A63E] ring-2 ring-white");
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
            const opening = dropdown.classList.contains("hidden");
            dropdown.classList.toggle("hidden", !opening);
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
