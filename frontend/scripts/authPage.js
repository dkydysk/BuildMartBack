import * as Api from "./apiService.js";
import * as Utils from "./utils.js";
import * as Cart from "./cart.js";
import { clearSession, getSession, isAdmin, saveSession, updateCartBadge } from "./session.js";

const MODES = {
    login: {
        title: "Welcome back",
        subtitle: "Sign in to your BuildMart account",
        submit: "Sign in",
        switchText: "Don't have an account?",
        switchButton: "Create one"
    },
    register: {
        title: "Create your account",
        subtitle: "Join BuildMart to save your details and check out faster",
        submit: "Create account",
        switchText: "Already have an account?",
        switchButton: "Sign in"
    }
};

const ACTIVE_TAB = ["tw:bg-white", "tw:text-[#101828]", "tw:shadow-sm"];
const INACTIVE_TAB = ["tw:text-[#6A7282]", "tw:hover:text-[#101828]"];
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const form = document.getElementById("auth-form");
const emailInput = document.getElementById("email");
const passwordInput = document.getElementById("password");
const confirmInput = document.getElementById("confirm-password");
const confirmField = document.getElementById("confirm-field");
const formError = document.getElementById("form-error");
const submitButton = document.getElementById("submit-button");

let mode = "login";

// Only pages of this storefront are valid redirect targets (no open redirects).
function redirectTarget(session) {
    const next = new URLSearchParams(window.location.search).get("next");
    if (next && /^[a-z-]+\.html$/.test(next) && next !== "login.html") {
        return next;
    }
    return isAdmin(session) ? "admin.html" : "index.html";
}

function setFieldError(field, message) {
    const hint = document.querySelector(`[data-error-for="${field}"]`);
    const input = { email: emailInput, password: passwordInput, confirm: confirmInput }[field];
    if (hint) {
        hint.textContent = message || "";
        hint.classList.toggle("tw:hidden", !message);
    }
    if (input) {
        input.classList.toggle("tw:border-[#FB2C36]", Boolean(message));
        input.setAttribute("aria-invalid", message ? "true" : "false");
    }
    if (field === "password") {
        // The error replaces the "at least 8 characters" hint while it is shown.
        document.getElementById("password-hint").classList.toggle("tw:hidden", Boolean(message) || mode !== "register");
    }
}

function clearErrors() {
    ["email", "password", "confirm"].forEach(field => setFieldError(field, ""));
    formError.textContent = "";
    formError.classList.add("tw:hidden");
}

function showFormError(message) {
    formError.textContent = message;
    formError.classList.remove("tw:hidden");
}

function setMode(nextMode) {
    mode = nextMode;
    const texts = MODES[mode];
    document.getElementById("auth-title").textContent = texts.title;
    const checkout = new URLSearchParams(window.location.search).get("reason") === "checkout";
    document.getElementById("auth-subtitle").textContent = checkout
        ? "Sign in or create an account to place your order"
        : texts.subtitle;
    document.getElementById("submit-label").textContent = texts.submit;
    document.getElementById("switch-text").textContent = texts.switchText;
    document.getElementById("switch-button").textContent = texts.switchButton;
    document.title = `${mode === "login" ? "Sign in" : "Create account"} – BuildMart`;

    document.querySelectorAll("[data-tab]").forEach(tab => {
        const active = tab.dataset.tab === mode;
        tab.setAttribute("aria-selected", String(active));
        ACTIVE_TAB.forEach(cls => tab.classList.toggle(cls, active));
        INACTIVE_TAB.forEach(cls => tab.classList.toggle(cls, !active));
    });

    const registering = mode === "register";
    confirmField.classList.toggle("tw:hidden", !registering);
    confirmField.classList.toggle("tw:flex", registering);
    document.getElementById("password-hint").classList.toggle("tw:hidden", !registering);
    passwordInput.setAttribute("autocomplete", registering ? "new-password" : "current-password");
    confirmInput.value = "";
    clearErrors();
    history.replaceState(null, "", `${window.location.pathname}${window.location.search}${registering ? "#register" : ""}`);
}

function validate() {
    clearErrors();
    let valid = true;
    const email = emailInput.value.trim();
    if (!EMAIL_PATTERN.test(email)) {
        setFieldError("email", "Enter a valid email address.");
        valid = false;
    }
    if (mode === "register") {
        if (passwordInput.value.length < 8) {
            setFieldError("password", "Password must be at least 8 characters long.");
            valid = false;
        }
        if (confirmInput.value !== passwordInput.value) {
            setFieldError("confirm", "Passwords do not match.");
            valid = false;
        }
    } else if (!passwordInput.value) {
        setFieldError("password", "Enter your password.");
        valid = false;
    }
    return valid;
}

function setLoading(loading) {
    submitButton.disabled = loading;
    document.getElementById("submit-spinner").classList.toggle("tw:hidden", !loading);
}

function explain(error) {
    if (error.status === 401) {
        return "Invalid email or password.";
    }
    if (error.status === 409) {
        return "An account with this email already exists. Try signing in instead.";
    }
    if (error.status === 429) {
        return "Too many attempts. Please wait a few minutes and try again.";
    }
    return error.message;
}

form.addEventListener("submit", async event => {
    event.preventDefault();
    if (!validate()) {
        return;
    }
    setLoading(true);
    try {
        const email = emailInput.value.trim();
        const auth = mode === "login"
            ? await Api.login(email, passwordInput.value)
            : await Api.register(email, passwordInput.value);
        // Someone signed in from another tab meanwhile: end that session first so its cart copy
        // is not merged into this account (checked right before saving, with no await between).
        if (getSession()) {
            clearSession();
        }
        saveSession(auth);
        // The guest cart is moved to the account's cart on the server.
        await Cart.mergeGuestCart(auth.token);
        window.location.href = redirectTarget(auth);
    } catch (error) {
        const details = error.details || [];
        details.forEach(detail => {
            if (detail.path === "email" || detail.path === "password") {
                setFieldError(detail.path, detail.message);
            }
        });
        showFormError(explain(error));
        setLoading(false);
    }
});

document.querySelectorAll("[data-tab]").forEach(tab => {
    tab.addEventListener("click", () => setMode(tab.dataset.tab));
});

document.getElementById("switch-button").addEventListener("click", () => {
    setMode(mode === "login" ? "register" : "login");
});

document.getElementById("toggle-password").addEventListener("click", event => {
    const visible = passwordInput.type === "text";
    passwordInput.type = visible ? "password" : "text";
    confirmInput.type = passwordInput.type;
    event.currentTarget.setAttribute("aria-label", visible ? "Show password" : "Hide password");
});

function initAuthPage() {
    const session = getSession();
    if (session) {
        window.location.replace(redirectTarget(session));
        return;
    }
    setMode(window.location.hash === "#register" ? "register" : "login");
    updateCartBadge();
    Utils.initMobileHeader();
    emailInput.focus();
}

initAuthPage();
