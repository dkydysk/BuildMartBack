import * as Api from "./apiService.js";
import * as Utils from "./utils.js";
import { clearSession, updateCartBadge, verifySession } from "./session.js";

const PAGE_SIZE = 10;
const MAX_IMAGES = 20;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/avif", "image/gif"];
const FIELDS = ["title", "category", "description", "price", "discount", "stock_quantity", "rating", "images", "specifications", "related_product_ids"];

const state = {
    session: null,
    page: 1,
    search: "",
    category: "",
    sort: "created_at:desc",
    totalPages: 0,
    editingId: null,
    deleting: null,
    images: [],
    related: new Set(),
    relatedOptions: [],
    lastFocus: null,
    // Incremented whenever a modal opens or closes; async results of an older generation are ignored.
    productModalToken: 0,
    deleteModalToken: 0
};

const $ = id => document.getElementById(id);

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

function icon(paths, className = "tw:size-4") {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="${className}">${paths}</svg>`;
}

const ICON_PATHS = {
    edit: '<path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"/><path d="m15 5 4 4"/>',
    trash: '<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>',
    close: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
    star: '<path d="M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z"/>',
    box: '<path d="M11 21.73a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73z"/><path d="M12 22V12"/><path d="m3.3 7 8.7 5 8.7-5"/>'
};

const money = value => `$${Number(value).toFixed(2)}`;

// Same look as Utils.showNotification (styles/index.css), but the text is never parsed as HTML.
function notify(message, kind = "success") {
    const container = $("notification-container");
    const notification = element("div", "my-notification");
    notification.innerHTML = kind === "error"
        ? '<svg class="tw:size-5 tw:shrink-0 tw:text-[#C10007]" xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 20 20" fill="currentColor"><path fill-rule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.28 7.22a.75.75 0 00-1.06 1.06L8.94 10l-1.72 1.72a.75.75 0 101.06 1.06L10 11.06l1.72 1.72a.75.75 0 101.06-1.06L11.06 10l1.72-1.72a.75.75 0 00-1.06-1.06L10 8.94 8.28 7.22z" clip-rule="evenodd"/></svg>'
        : '<svg class="notification-success-icon" xmlns="http://www.w3.org/2000/svg" width="20" height="20"><path fill-rule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.857-9.809a.75.75 0 00-1.214-.882l-3.483 4.79-1.88-1.88a.75.75 0 10-1.06 1.061l2.5 2.5a.75.75 0 001.137-.089l4-5.5z" clip-rule="evenodd"/></svg>';
    notification.append(element("div", "notification-message", message));
    container.append(notification);
    setTimeout(() => {
        notification.classList.add("notification-fade-out");
        notification.addEventListener("animationend", () => notification.remove());
    }, 3000);
}

// ------------------------------------------------------------------ access

function showView(view) {
    $("admin-loading").classList.toggle("tw:hidden", view !== "loading");
    $("admin-denied").classList.toggle("tw:hidden", view !== "denied");
    $("admin-app").classList.toggle("tw:hidden", view !== "app");
}

function redirectToLogin() {
    clearSession();
    window.location.replace("login.html?next=admin.html");
}

// Returns true when the error was an authorization problem that has been handled.
function handleAuthError(error) {
    if (error.status === 401) {
        redirectToLogin();
        return true;
    }
    if (error.status === 403) {
        closeModal($("product-modal"));
        closeModal($("delete-modal"));
        showView("denied");
        return true;
    }
    return false;
}

// ------------------------------------------------------------------ catalog table

async function loadStats() {
    try {
        const [all, deals, categories] = await Promise.all([
            Api.listProducts({ limit: 1 }),
            Api.listProducts({ limit: 1, has_discount: "true" }),
            Api.listCategories()
        ]);
        $("stat-products").textContent = all.meta.total_items;
        $("stat-deals").textContent = deals.meta.total_items;
        $("stat-categories").textContent = categories.length;
        renderCategoryOptions(categories);
    } catch (error) {
        console.error("Could not load catalog statistics:", error);
    }
}

function renderCategoryOptions(categories) {
    const filter = $("admin-category");
    const selected = filter.value;
    filter.replaceChildren(new Option("All categories", ""));
    categories.forEach(category => filter.append(new Option(`${category.name} (${category.product_count})`, category.name)));
    const stillExists = categories.some(category => category.name === selected);
    filter.value = stillExists ? selected : "";
    if (!stillExists && state.category) {
        // The filtered category no longer exists (its last product was deleted or moved).
        state.category = "";
        state.page = 1;
        loadProducts();
    }

    const datalist = $("category-options");
    datalist.replaceChildren();
    categories.forEach(category => datalist.append(new Option(category.name)));
}

function showTableState(kind, message) {
    const box = $("table-state");
    box.replaceChildren();
    if (!kind) {
        box.classList.add("tw:hidden");
        box.classList.remove("tw:flex");
        return;
    }
    box.classList.remove("tw:hidden");
    box.classList.add("tw:flex");
    const badge = element("div", "tw:flex tw:size-12 tw:items-center tw:justify-center tw:rounded-full tw:bg-[#F3F4F6] tw:text-[#99A1AF]");
    badge.innerHTML = icon(ICON_PATHS.box, "tw:size-6");
    box.append(badge, element("p", "tw:font-medium tw:text-[#101828]", message));
    if (kind === "error") {
        const retry = element("button", "tw:text-sm tw:font-medium tw:text-[#F54900] tw:hover:text-[#b53600]", "Try again");
        retry.type = "button";
        retry.addEventListener("click", loadProducts);
        box.append(retry);
    } else if (kind === "empty" && (state.search || state.category)) {
        const reset = element("button", "tw:text-sm tw:font-medium tw:text-[#F54900] tw:hover:text-[#b53600]", "Clear filters");
        reset.type = "button";
        reset.addEventListener("click", () => {
            state.search = "";
            state.category = "";
            $("admin-search").value = "";
            $("admin-category").value = "";
            state.page = 1;
            loadProducts();
        });
        box.append(reset);
    }
}

function stockBadge(quantity) {
    if (quantity === 0) {
        return element("span", "tw:inline-flex tw:rounded-full tw:bg-[#FEF2F2] tw:px-2.5 tw:py-0.5 tw:text-xs tw:font-medium tw:text-[#C10007] tw:whitespace-nowrap", "Out of stock");
    }
    if (quantity < 10) {
        return element("span", "tw:inline-flex tw:rounded-full tw:bg-[#FEF9C2] tw:px-2.5 tw:py-0.5 tw:text-xs tw:font-medium tw:text-[#A65F00] tw:whitespace-nowrap", `${quantity} left`);
    }
    return element("span", "tw:inline-flex tw:rounded-full tw:bg-[#DCFCE7] tw:px-2.5 tw:py-0.5 tw:text-xs tw:font-medium tw:text-[#008236] tw:whitespace-nowrap", `${quantity} in stock`);
}

function actionButton(label, paths, className, onClick) {
    const button = element("button", className);
    button.type = "button";
    button.setAttribute("aria-label", label);
    button.title = label;
    button.innerHTML = icon(paths);
    button.addEventListener("click", onClick);
    return button;
}

function renderRow(product) {
    const row = element("tr", "tw:hover:bg-[#F9FAFB] tw:transition-colors");

    const productCell = element("td", "tw:px-6 tw:py-4");
    const wrapper = element("div", "tw:flex tw:items-center tw:gap-3");
    const image = element("img", "tw:size-12 tw:shrink-0 tw:rounded-lg tw:object-cover tw:bg-[#F3F4F6]");
    image.src = product.images[0] || "";
    image.alt = "";
    image.loading = "lazy";
    const names = element("div", "tw:min-w-0");
    names.append(
        element("p", "tw:max-w-xs tw:truncate tw:font-medium tw:text-[#101828]", product.title),
        element("p", "tw:text-xs tw:text-[#6A7282]", `#${product.id} · ${product.images.length} images`)
    );
    wrapper.append(image, names);
    productCell.append(wrapper);

    const categoryCell = element("td", "tw:px-6 tw:py-4", product.category);

    const priceCell = element("td", "tw:px-6 tw:py-4 tw:whitespace-nowrap");
    priceCell.append(element("span", "tw:font-semibold tw:text-[#101828]", money(product.price)));
    if (product.discount > 0) {
        priceCell.append(element("span", "tw:ml-2 tw:rounded-full tw:bg-[#FEF2F2] tw:px-2 tw:py-0.5 tw:text-xs tw:font-medium tw:text-[#C10007]", `−${product.discount}%`));
    }

    const stockCell = element("td", "tw:px-6 tw:py-4");
    stockCell.append(stockBadge(product.stock_quantity));

    const ratingCell = element("td", "tw:px-6 tw:py-4 tw:whitespace-nowrap");
    const star = element("span", "tw:inline-flex tw:items-center tw:gap-1 tw:text-[#101828]");
    star.innerHTML = icon(ICON_PATHS.star, "tw:size-4 tw:fill-[#FDC700] tw:text-[#FDC700]");
    star.append(document.createTextNode(Number(product.rating).toFixed(1)));
    ratingCell.append(star);

    const actionsCell = element("td", "tw:px-6 tw:py-4");
    const actions = element("div", "tw:flex tw:items-center tw:justify-end tw:gap-1");
    actions.append(
        actionButton(`Edit ${product.title}`, ICON_PATHS.edit, "tw:rounded-lg tw:p-2 tw:text-[#6A7282] tw:hover:bg-[#FFF7ED] tw:hover:text-[#F54900] tw:transition", event => openProductModal(product.id, event.currentTarget)),
        actionButton(`Delete ${product.title}`, ICON_PATHS.trash, "tw:rounded-lg tw:p-2 tw:text-[#6A7282] tw:hover:bg-[#FEF2F2] tw:hover:text-[#C10007] tw:transition", event => openDeleteModal(product, event.currentTarget))
    );
    actionsCell.append(actions);

    row.append(productCell, categoryCell, priceCell, stockCell, ratingCell, actionsCell);
    return row;
}

let requestCounter = 0;

async function loadProducts() {
    const requestId = ++requestCounter;
    const [sortBy, order] = state.sort.split(":");
    const params = { page: state.page, limit: PAGE_SIZE, sort_by: sortBy, order };
    if (state.search) {
        params.search = state.search;
    }
    if (state.category) {
        params.category = state.category;
    }
    $("products-body").classList.add("tw:opacity-50");

    try {
        const data = await Api.listProducts(params);
        if (requestId !== requestCounter) {
            return; // A newer request (e.g. further typing in the search box) is in flight.
        }
        if (data.items.length === 0 && state.page > 1 && data.meta.total_pages > 0) {
            state.page = data.meta.total_pages;
            loadProducts();
            return;
        }
        renderTable(data);
    } catch (error) {
        if (requestId !== requestCounter) {
            return;
        }
        $("products-body").replaceChildren();
        showTableState("error", error.message);
        renderPagination({ total_items: 0, total_pages: 0, current_page: 1, limit: PAGE_SIZE });
    } finally {
        if (requestId === requestCounter) {
            $("products-body").classList.remove("tw:opacity-50");
        }
    }
}

function renderTable({ items, meta }) {
    $("products-body").replaceChildren(...items.map(renderRow));
    showTableState(items.length === 0 ? "empty" : null, state.search || state.category ? "No products match your filters" : "The catalog is empty");
    renderPagination(meta);
}

function renderPagination(meta) {
    state.totalPages = meta.total_pages;
    const from = meta.total_items === 0 ? 0 : (meta.current_page - 1) * meta.limit + 1;
    const to = Math.min(meta.current_page * meta.limit, meta.total_items);
    $("pagination-info").textContent = meta.total_items === 0
        ? "No products"
        : `Showing ${from}–${to} of ${meta.total_items} products`;
    $("page-indicator").textContent = meta.total_pages > 0 ? `Page ${meta.current_page} of ${meta.total_pages}` : "";
    $("admin-prev-page").disabled = meta.current_page <= 1;
    $("admin-next-page").disabled = meta.current_page >= meta.total_pages;
}

// ------------------------------------------------------------------ modals

function bumpToken(modal) {
    if (modal.id === "product-modal") {
        state.productModalToken += 1;
    } else if (modal.id === "delete-modal") {
        state.deleteModalToken += 1;
    }
}

function resetDeleteControls() {
    $("confirm-delete").disabled = false;
    $("delete-spinner").classList.add("tw:hidden");
}

function openModal(modal, trigger) {
    bumpToken(modal);
    state.lastFocus = trigger || document.activeElement;
    modal.classList.remove("tw:hidden");
    document.body.classList.add("tw:overflow-hidden");
}

function closeModal(modal) {
    if (modal.classList.contains("tw:hidden")) {
        return;
    }
    bumpToken(modal);
    modal.classList.add("tw:hidden");
    if (modal.id === "delete-modal") {
        state.deleting = null;
    }
    if ($("product-modal").classList.contains("tw:hidden") && $("delete-modal").classList.contains("tw:hidden")) {
        document.body.classList.remove("tw:overflow-hidden");
    }
    if (state.lastFocus && document.contains(state.lastFocus)) {
        state.lastFocus.focus();
    }
}

document.querySelectorAll("[data-close-modal]").forEach(control => {
    control.addEventListener("click", () => closeModal(control.closest("[role=dialog], [role=alertdialog]")));
});

document.addEventListener("keydown", event => {
    if (event.key === "Escape") {
        closeModal($("delete-modal"));
        closeModal($("product-modal"));
    }
});

// ------------------------------------------------------------------ product form

function setFieldError(field, message) {
    const hint = document.querySelector(`[data-error-for="${field}"]`);
    if (hint) {
        hint.textContent = message || "";
        hint.classList.toggle("tw:hidden", !message);
    }
    const input = $({ title: "field-title", category: "field-category", description: "field-description", price: "field-price", discount: "field-discount", stock_quantity: "field-stock", rating: "field-rating" }[field] || "");
    if (input) {
        input.classList.toggle("tw:border-[#FB2C36]", Boolean(message));
        input.setAttribute("aria-invalid", message ? "true" : "false");
    }
}

function setFormError(message) {
    const box = $("product-form-error");
    box.textContent = message || "";
    box.classList.toggle("tw:hidden", !message);
    if (message) {
        box.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
}

function clearFormErrors() {
    FIELDS.forEach(field => setFieldError(field, ""));
    setFormError("");
}

function renderImages() {
    const list = $("images-list");
    list.replaceChildren();
    state.images.forEach((url, index) => {
        const tile = element("div", "tw:group tw:relative tw:aspect-square tw:overflow-hidden tw:rounded-[10px] tw:border tw:border-[#E5E7EB] tw:bg-[#F3F4F6]");
        const image = element("img", "tw:size-full tw:object-cover");
        image.src = url;
        image.alt = `Image ${index + 1}`;
        tile.append(image);

        if (index === 0) {
            tile.append(element("span", "tw:absolute tw:left-1.5 tw:top-1.5 tw:rounded-full tw:bg-[#F54900] tw:px-2 tw:py-0.5 tw:text-[10px] tw:font-semibold tw:text-white", "Main"));
        } else {
            const makeMain = element("button", "tw:absolute tw:left-1.5 tw:top-1.5 tw:rounded-full tw:bg-white/90 tw:p-1 tw:text-[#6A7282] tw:shadow tw:hover:text-[#F54900] tw:transition");
            makeMain.type = "button";
            makeMain.title = "Use as main image";
            makeMain.setAttribute("aria-label", `Use image ${index + 1} as main image`);
            makeMain.innerHTML = icon(ICON_PATHS.star, "tw:size-3.5");
            makeMain.addEventListener("click", () => {
                state.images.unshift(...state.images.splice(index, 1));
                renderImages();
            });
            tile.append(makeMain);
        }

        const remove = element("button", "tw:absolute tw:right-1.5 tw:top-1.5 tw:rounded-full tw:bg-white/90 tw:p-1 tw:text-[#6A7282] tw:shadow tw:hover:text-[#C10007] tw:transition");
        remove.type = "button";
        remove.title = "Remove image";
        remove.setAttribute("aria-label", `Remove image ${index + 1}`);
        remove.innerHTML = icon(ICON_PATHS.close, "tw:size-3.5");
        remove.addEventListener("click", () => {
            state.images.splice(index, 1);
            renderImages();
        });
        tile.append(remove);
        list.append(tile);
    });

    const counter = $("images-counter");
    counter.textContent = `${state.images.length} / 3 minimum`;
    counter.classList.toggle("tw:text-[#008236]", state.images.length >= 3);
    counter.classList.toggle("tw:text-[#A65F00]", state.images.length < 3);
}

function addImageUrls(urls) {
    const room = MAX_IMAGES - state.images.length;
    const added = urls.filter(url => !state.images.includes(url)).slice(0, Math.max(room, 0));
    state.images.push(...added);
    renderImages();
    if (added.length < urls.length) {
        setFieldError("images", `A product can have at most ${MAX_IMAGES} distinct images.`);
    } else {
        setFieldError("images", "");
    }
}

function addSpecRow(key = "", value = "") {
    const row = element("div", "tw:flex tw:items-center tw:gap-2");
    const keyInput = element("input", "tw:w-2/5 tw:min-w-0 tw:px-3 tw:py-2 tw:text-sm tw:text-[#101828] tw:border tw:border-[#D1D5DC] tw:rounded-[10px] tw:focus:outline-none tw:focus:ring-2 tw:focus:ring-[#F54900] tw:focus:border-transparent");
    keyInput.placeholder = "Name, e.g. Weight";
    keyInput.maxLength = 100;
    keyInput.value = key;
    keyInput.dataset.specKey = "";
    const valueInput = element("input", "tw:flex-1 tw:min-w-0 tw:px-3 tw:py-2 tw:text-sm tw:text-[#101828] tw:border tw:border-[#D1D5DC] tw:rounded-[10px] tw:focus:outline-none tw:focus:ring-2 tw:focus:ring-[#F54900] tw:focus:border-transparent");
    valueInput.placeholder = "Value, e.g. 50 lbs";
    valueInput.maxLength = 500;
    valueInput.value = value;
    valueInput.dataset.specValue = "";
    const remove = actionButton("Remove specification", ICON_PATHS.close, "tw:shrink-0 tw:rounded-lg tw:p-2 tw:text-[#99A1AF] tw:hover:bg-[#FEF2F2] tw:hover:text-[#C10007] tw:transition", () => row.remove());
    row.append(keyInput, valueInput, remove);
    $("specs-list").append(row);
    return keyInput;
}

function readSpecifications() {
    const result = {};
    const errors = [];
    $("specs-list").querySelectorAll(":scope > div").forEach(row => {
        const key = row.querySelector("[data-spec-key]").value.trim();
        const value = row.querySelector("[data-spec-value]").value.trim();
        if (!key && !value) {
            return;
        }
        if (!key) {
            errors.push("Every specification needs a name.");
        } else if (Object.prototype.hasOwnProperty.call(result, key)) {
            errors.push(`"${key}" is listed twice.`);
        } else {
            result[key] = value;
        }
    });
    return { result, error: errors[0] };
}

function renderRelated() {
    const filter = $("related-search").value.trim().toLowerCase();
    const list = $("related-list");
    list.replaceChildren();
    const options = state.relatedOptions.filter(product => product.id !== state.editingId);
    const visible = options.filter(product => !filter || product.title.toLowerCase().includes(filter));
    if (visible.length === 0) {
        list.append(element("p", "tw:px-4 tw:py-6 tw:text-center tw:text-sm tw:text-[#6A7282]", options.length === 0 ? "No other products yet." : "Nothing matches the filter."));
    }
    visible.forEach(product => {
        const label = element("label", "tw:flex tw:cursor-pointer tw:items-center tw:gap-3 tw:px-4 tw:py-2.5 tw:hover:bg-[#F9FAFB]");
        const checkbox = element("input", "tw:size-4 tw:shrink-0 tw:accent-[#F54900]");
        checkbox.type = "checkbox";
        checkbox.checked = state.related.has(product.id);
        checkbox.addEventListener("change", () => {
            if (checkbox.checked) {
                state.related.add(product.id);
            } else {
                state.related.delete(product.id);
            }
            updateRelatedCounter();
        });
        const thumb = element("img", "tw:size-8 tw:shrink-0 tw:rounded-md tw:object-cover tw:bg-[#F3F4F6]");
        thumb.src = product.images[0] || "";
        thumb.alt = "";
        const text = element("span", "tw:min-w-0 tw:flex-1 tw:truncate tw:text-sm tw:text-[#101828]", product.title);
        const meta = element("span", "tw:shrink-0 tw:text-xs tw:text-[#6A7282]", product.category);
        label.append(checkbox, thumb, text, meta);
        list.append(label);
    });
    updateRelatedCounter();
}

function updateRelatedCounter() {
    $("related-counter").textContent = state.related.size > 0 ? `${state.related.size} selected` : "";
}

// 8. Every product can be picked as related, not only the first page of the catalog.
async function loadRelatedOptions(token) {
    const options = [];
    try {
        for (let page = 1, totalPages = 1; page <= totalPages; page += 1) {
            const data = await Api.listProducts({ page, limit: 100, sort_by: "title", order: "asc" });
            options.push(...data.items);
            totalPages = data.meta.total_pages;
        }
    } catch (error) {
        console.error("Could not load products for the related list:", error);
    }
    if (token !== state.productModalToken) {
        return;
    }
    state.relatedOptions = options;
    renderRelated();
}

function fillForm(product) {
    $("field-title").value = product ? product.title : "";
    $("field-category").value = product ? product.category : "";
    $("field-description").value = product ? product.description : "";
    $("field-price").value = product ? product.price : "";
    $("field-discount").value = product ? product.discount : 0;
    $("field-stock").value = product ? product.stock_quantity : 0;
    $("field-rating").value = product ? product.rating : 0;
    $("image-url").value = "";
    $("related-search").value = "";
    state.images = product ? [...product.images] : [];
    state.related = new Set(product ? product.related_product_ids : []);
    $("specs-list").replaceChildren();
    const specs = product ? Object.entries(product.specifications) : [];
    if (specs.length === 0) {
        addSpecRow();
    }
    specs.forEach(([key, value]) => addSpecRow(key, value));
    renderImages();
}

async function openProductModal(id, trigger) {
    clearFormErrors();
    state.editingId = id || null;
    const editing = Boolean(id);
    $("product-modal-title").textContent = editing ? "Edit product" : "Add product";
    $("product-modal-subtitle").textContent = editing ? `Product #${id}` : "Fill in the product details shown in the store.";
    $("save-label").textContent = editing ? "Save changes" : "Create product";
    fillForm(null);
    resetSaveControls();
    setUploading(false);
    state.relatedOptions = [];
    $("related-list").replaceChildren(element("p", "tw:px-4 tw:py-6 tw:text-center tw:text-sm tw:text-[#6A7282]", "Loading products…"));
    updateRelatedCounter();
    openModal($("product-modal"), trigger);
    const token = state.productModalToken;
    const setDisabled = disabled => $("product-form").querySelectorAll("input, textarea, button[type=submit]").forEach(control => { control.disabled = disabled; });
    setDisabled(editing);

    if (editing) {
        let product;
        try {
            product = await Api.getProductDetails(id);
        } catch (error) {
            if (token !== state.productModalToken || handleAuthError(error)) {
                return;
            }
            // Without the product's data there is nothing to edit: close the form and explain.
            closeModal($("product-modal"));
            notify(error.status === 404 ? "This product no longer exists." : `Could not load the product: ${error.message}`, "error");
            if (error.status === 404) {
                loadProducts();
                loadStats();
            }
            return;
        }
        if (token !== state.productModalToken) {
            return; // The modal was closed or reopened for another product meanwhile.
        }
        fillForm(product);
        updateRelatedCounter();
        setDisabled(false);
    }
    loadRelatedOptions(token);
    $("field-title").focus();
}

function numberValue(input) {
    const raw = input.value.trim();
    return raw === "" ? NaN : Number(raw);
}

function collectForm() {
    clearFormErrors();
    const errors = {};
    const product = {
        title: $("field-title").value.trim(),
        category: $("field-category").value.trim(),
        description: $("field-description").value.trim(),
        price: numberValue($("field-price")),
        discount: numberValue($("field-discount")),
        stock_quantity: numberValue($("field-stock")),
        rating: numberValue($("field-rating")),
        images: [...state.images],
        related_product_ids: [...state.related]
    };

    if (!product.title) {
        errors.title = "Enter a title.";
    } else if (/[<>"]/.test(product.title)) {
        errors.title = 'The title cannot contain <, > or " characters.';
    } else if (/&(#|[a-z])/i.test(product.title)) {
        errors.title = "The title cannot contain HTML character references such as &lt;.";
    }
    if (!product.category) {
        errors.category = "Enter a category.";
    } else if (/[<>"]/.test(product.category)) {
        errors.category = 'The category cannot contain <, > or " characters.';
    }
    if (!product.description) {
        errors.description = "Enter a description.";
    } else if (/<[a-z!/?]/i.test(product.description)) {
        errors.description = "HTML tags are not allowed.";
    }
    if (!(product.price > 0) || product.price > 99999999.99) {
        errors.price = "Enter a price greater than 0.";
    } else if (Math.abs(product.price * 100 - Math.round(product.price * 100)) > 1e-6) {
        errors.price = "Use at most 2 decimal places.";
    }
    if (!Number.isInteger(product.discount) || product.discount < 0 || product.discount > 100) {
        errors.discount = "Whole number from 0 to 100.";
    }
    if (!Number.isInteger(product.stock_quantity) || product.stock_quantity < 0 || product.stock_quantity > 1000000) {
        errors.stock_quantity = "Whole number, 0 or more.";
    }
    if (Number.isNaN(product.rating) || product.rating < 0 || product.rating > 5) {
        errors.rating = "From 0 to 5.";
    }
    if (product.images.length < 3) {
        errors.images = `Add at least 3 images (${product.images.length} added).`;
    }
    const specs = readSpecifications();
    if (specs.error) {
        errors.specifications = specs.error;
    } else if (Object.entries(specs.result).some(([key, value]) => /<[a-z!/?]/i.test(key + value))) {
        errors.specifications = "HTML tags are not allowed.";
    }
    product.specifications = specs.result;

    Object.entries(errors).forEach(([field, message]) => setFieldError(field, message));
    return { product, valid: Object.keys(errors).length === 0 };
}

function showServerErrors(error) {
    let highlighted = false;
    (error.details || []).forEach(detail => {
        const field = detail.path.split(".")[0];
        if (FIELDS.includes(field)) {
            setFieldError(field, detail.message);
            highlighted = true;
        }
    });
    setFormError(highlighted ? "Please fix the highlighted fields." : error.message);
}

$("product-form").addEventListener("submit", async event => {
    event.preventDefault();
    const { product, valid } = collectForm();
    if (!valid) {
        setFormError("Please fix the highlighted fields.");
        return;
    }
    const saveButton = $("save-product");
    const token = state.productModalToken;
    const editingId = state.editingId;
    saveButton.disabled = true;
    $("save-spinner").classList.remove("tw:hidden");
    try {
        const saved = editingId
            ? await Api.updateProduct(state.session.token, editingId, product)
            : await Api.createProduct(state.session.token, product);
        if (token === state.productModalToken) {
            closeModal($("product-modal"));
        }
        notify(editingId ? `Saved: ${saved.title}` : `Created: ${saved.title}`);
        if (!editingId) {
            state.page = 1;
            state.sort = "created_at:desc";
            $("admin-sort").value = state.sort;
        }
        await Promise.all([loadProducts(), loadStats()]);
    } catch (error) {
        if (handleAuthError(error)) {
            return;
        }
        if (token === state.productModalToken) {
            showServerErrors(error);
        } else {
            notify(`Could not save “${product.title}”: ${error.message}`, "error");
        }
    } finally {
        if (token === state.productModalToken) {
            resetSaveControls();
        }
    }
});

$("add-spec").addEventListener("click", () => addSpecRow().focus());

$("add-image-url").addEventListener("click", () => {
    const input = $("image-url");
    const value = input.value.trim();
    let parsed;
    try {
        parsed = new URL(value);
    } catch (error) {
        parsed = null;
    }
    if (!parsed || !["http:", "https:"].includes(parsed.protocol)) {
        setFieldError("images", "Enter a full image URL starting with http:// or https://");
        return;
    }
    if (/["'<>`\\\s]/.test(parsed.href)) {
        setFieldError("images", "The URL contains characters that are not allowed (quotes, <, >, backticks or spaces).");
        return;
    }
    addImageUrls([parsed.href]);
    input.value = "";
    input.focus();
});

$("image-url").addEventListener("keydown", event => {
    if (event.key === "Enter") {
        event.preventDefault();
        $("add-image-url").click();
    }
});

function resetSaveControls() {
    $("save-product").disabled = false;
    $("save-spinner").classList.add("tw:hidden");
}

function setUploading(uploading) {
    $("upload-icon").classList.toggle("tw:hidden", uploading);
    $("upload-spinner").classList.toggle("tw:hidden", !uploading);
    $("upload-text").textContent = uploading ? "Uploading…" : "Upload to Cloudinary";
    $("image-files").disabled = uploading;
    $("upload-label").classList.toggle("tw:pointer-events-none", uploading);
    $("upload-label").classList.toggle("tw:opacity-60", uploading);
}

$("image-files").addEventListener("change", async event => {
    const files = [...event.target.files];
    event.target.value = "";
    if (files.length === 0) {
        return;
    }
    const rejected = files.find(file => !IMAGE_TYPES.includes(file.type) || file.size > MAX_IMAGE_BYTES);
    if (rejected) {
        setFieldError("images", `"${rejected.name}" is not a JPEG, PNG, WebP, AVIF or GIF image up to 5 MB.`);
        return;
    }
    if (state.images.length + files.length > MAX_IMAGES) {
        setFieldError("images", `A product can have at most ${MAX_IMAGES} images.`);
        return;
    }
    setFieldError("images", "");
    setUploading(true);
    const token = state.productModalToken;
    try {
        // The API accepts up to 10 files per request.
        for (let start = 0; start < files.length; start += 10) {
            const { images } = await Api.uploadImages(state.session.token, files.slice(start, start + 10));
            if (token !== state.productModalToken) {
                return; // The form was closed or reopened for another product.
            }
            addImageUrls(images.map(image => image.url));
        }
    } catch (error) {
        if (handleAuthError(error) || token !== state.productModalToken) {
            return;
        }
        const messages = {
            503: "Image upload is not configured on the server (Cloudinary keys are missing). Paste image URLs instead.",
            413: "Each image must be 5 MB or smaller.",
            502: "Cloudinary rejected the upload. Please try again."
        };
        setFieldError("images", messages[error.status] || error.message);
    } finally {
        if (token === state.productModalToken) {
            setUploading(false);
        }
    }
});

$("related-search").addEventListener("input", renderRelated);

// A field's error disappears as soon as the admin edits it.
[["field-title", "title"], ["field-category", "category"], ["field-description", "description"], ["field-price", "price"],
    ["field-discount", "discount"], ["field-stock", "stock_quantity"], ["field-rating", "rating"]].forEach(([id, field]) => {
    $(id).addEventListener("input", () => setFieldError(field, ""));
});
$("specs-list").addEventListener("input", () => setFieldError("specifications", ""));

// ------------------------------------------------------------------ delete

function openDeleteModal(product, trigger) {
    state.deleting = product;
    $("delete-product-name").textContent = `“${product.title}”`;
    $("delete-error").classList.add("tw:hidden");
    resetDeleteControls();
    openModal($("delete-modal"), trigger);
    $("confirm-delete").focus();
}

$("confirm-delete").addEventListener("click", async () => {
    const product = state.deleting;
    if (!product) {
        return;
    }
    const token = state.deleteModalToken;
    const button = $("confirm-delete");
    button.disabled = true;
    $("delete-spinner").classList.remove("tw:hidden");
    try {
        await Api.deleteProduct(state.session.token, product.id);
        if (token === state.deleteModalToken) {
            closeModal($("delete-modal"));
        }
        notify(`Deleted: ${product.title}`);
        await Promise.all([loadProducts(), loadStats()]);
    } catch (error) {
        if (error.status === 404) {
            if (token === state.deleteModalToken) {
                closeModal($("delete-modal"));
            }
            await Promise.all([loadProducts(), loadStats()]);
        } else if (handleAuthError(error)) {
            // Redirected to sign-in or shown the access message.
        } else if (token === state.deleteModalToken) {
            $("delete-error").textContent = error.message;
            $("delete-error").classList.remove("tw:hidden");
        } else {
            notify(`Could not delete “${product.title}”: ${error.message}`, "error");
        }
    } finally {
        // A newer delete dialog manages its own button; the product stays selected after an
        // error so the admin can simply retry.
        if (token === state.deleteModalToken || $("delete-modal").classList.contains("tw:hidden")) {
            resetDeleteControls();
        }
    }
});

// ------------------------------------------------------------------ toolbar

let searchTimer;
$("admin-search").addEventListener("input", event => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
        state.search = event.target.value.trim();
        state.page = 1;
        loadProducts();
    }, 300);
});

$("admin-category").addEventListener("change", event => {
    state.category = event.target.value;
    state.page = 1;
    loadProducts();
});

$("admin-sort").addEventListener("change", event => {
    state.sort = event.target.value;
    state.page = 1;
    loadProducts();
});

$("admin-prev-page").addEventListener("click", () => {
    if (state.page > 1) {
        state.page -= 1;
        loadProducts();
    }
});

$("admin-next-page").addEventListener("click", () => {
    if (state.page < state.totalPages) {
        state.page += 1;
        loadProducts();
    }
});

$("add-product").addEventListener("click", event => openProductModal(null, event.currentTarget));

// A customer who opened the admin page signs out first, otherwise the sign-in page would
// send them straight back here with the same account.
$("switch-account").addEventListener("click", event => {
    event.preventDefault();
    clearSession();
    window.location.href = "login.html?next=admin.html";
});

// ------------------------------------------------------------------ start

async function initAdminPage() {
    updateCartBadge();
    Utils.initMobileHeader();
    showView("loading");

    const session = await verifySession();
    if (!session) {
        redirectToLogin();
        return;
    }
    if (session.user.role !== "admin") {
        showView("denied");
        return;
    }
    state.session = session;
    $("admin-email").textContent = session.user.email;
    showView("app");
    await Promise.all([loadStats(), loadProducts()]);
}

initAdminPage();
