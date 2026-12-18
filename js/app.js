// ==========================================
// SCHOLARGO — SHARED NAVIGATION, AUTH, CSRF & GLOBAL STATE
// ==========================================

(function () {
    const defaultHost = window.location.hostname === "127.0.0.1" ? "127.0.0.1" : "localhost";
    const config = window.ScholarGoConfig || {
        API_ORIGIN: `http://${defaultHost}:5000`,
        API_BASE: `http://${defaultHost}:5000/api`,
        isSubpage: () => window.location.pathname.includes("/pages/"),
        pageHref: (file) => (
            window.location.pathname.includes("/pages/")
                ? (file === "index.html" ? "../index.html" : file)
                : (file === "index.html" ? "index.html" : `pages/${file}`)
        )
    };

    function brandLogoSrc() {
        const sub = typeof config.isSubpage === "function"
            ? config.isSubpage()
            : window.location.pathname.includes("/pages/");
        return sub
            ? "../images/brand/scholargo-logo-midnight.png"
            : "images/brand/scholargo-logo-midnight.png";
    }

    const COMPARE_STORAGE_KEY = "scholargo_compare_ids";
    const MAX_COMPARE_ITEMS = 4;

    const PRIMARY_NAV_ITEMS = [
        { file: "index.html", label: "Home" },
        { file: "discover.html", label: "Discover" },
        { file: "assistant.html", label: "AI Assistant" },
        { file: "compare.html", label: "Compare" },
        { file: "deadlines.html", label: "Deadlines" },
        { file: "impact.html", label: "Impact" }
    ];

    const WORKSPACE_NAV_ITEMS = [
        { file: "saved.html", label: "Saved" },
        { file: "tracker.html", label: "Tracker" }
    ];

    let currentUser = null;
    let authStatus = "loading"; // loading | authenticated | unauthenticated | error
    let authPromise = null;
    let csrfToken = null;
    let csrfPromise = null;
    let cachedDueCount = 0;

    function currentFileName() {
        const parts = window.location.pathname.split("/").filter(Boolean);
        return parts.length ? parts[parts.length - 1].toLowerCase() : "index.html";
    }

    function safeHttpsUrl(rawUrl) {
        if (typeof rawUrl !== "string" || !rawUrl.trim()) return null;
        try {
            const parsed = new URL(rawUrl.trim());
            return parsed.protocol === "https:" ? parsed.toString() : null;
        } catch {
            return null;
        }
    }

    function formatCheckDateLabel(lastVerified) {
        const raw = typeof lastVerified === "string" ? lastVerified.trim() : "";
        if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
            return `Information last checked: ${raw}`;
        }
        return "Information check date not recorded";
    }

    function formatApplicationStatusNotice(appStatus) {
        if (String(appStatus || "").trim().toLowerCase() === "date_unverified") {
            return "Annual cycle window — check the official provider portal for exact opening and closing dates.";
        }
        return "";
    }

    function isRollingCycle(item) {
        if (!item || typeof item !== "object") return false;
        const text = `${item.academic_cycle || ""} ${item.date_window_text || ""} ${item.verification_notes || ""}`.toLowerCase();
        return text.includes("rolling") || text.includes("year-round");
    }

    function computeDaysRemaining(isoDateStr) {
        if (typeof isoDateStr !== "string") return null;
        const m = isoDateStr.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
        if (!m) return null;
        const targetUtc = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
        const now = new Date();
        const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
        return Math.round((targetUtc - todayUtc) / 86400000);
    }

    function extractCycleWindow(item) {
        if (!item || typeof item !== "object") return "";
        const winText = String(item.date_window_text || "").trim();
        if (winText && !/not verified|unverified/i.test(winText)) {
            const clean = winText.replace(/\s*\(.*?\)\s*/g, " ").trim();
            if (clean) return clean;
        }
        if (winText) {
            const monthMatch = winText.match(/\b(January|February|March|April|May|June|July|August|September|October|November|December)\s+20\d{2}\b/i);
            if (monthMatch) return monthMatch[0];
        }
        const cyc = String(item.academic_cycle || "").trim();
        if (cyc) return cyc;
        return "";
    }

    function formatCycleStatusLabel(item) {
        const raw = String(
            (typeof item === "string" ? item : (item?.date_status || item?.application_status || item?.record_status)) || ""
        ).trim().toLowerCase();
        const rolling = typeof item === "object" && isRollingCycle(item);
        if (raw === "open" || raw === "verified_open") {
            return rolling ? "Open Now • Rolling" : "Open Now";
        }
        if (raw === "closed" || raw === "expired") return "Cycle Closed";
        if (rolling) return "Rolling Admissions";
        if (raw === "upcoming") return "Upcoming Cycle";
        const win = typeof item === "object" ? extractCycleWindow(item) : "";
        return win ? `Annual Cycle: ${win}` : "Annual Cycle";
    }

    function formatDeadlineBadge(item) {
        if (!item || typeof item !== "object") return "Annual Cycle: Check Portal";
        const status = String(item.date_status || item.application_status || item.record_status || "").trim().toLowerCase();
        const rolling = isRollingCycle(item);
        const deadlineRaw = item.event_date || item.application_deadline || item.deadline || "";
        const isoMatch = typeof deadlineRaw === "string" && /^\d{4}-\d{2}-\d{2}$/.test(deadlineRaw.trim());
        const iso = isoMatch ? deadlineRaw.trim() : "";

        if (status === "closed" || status === "expired") {
            return iso ? `Cycle Closed (${iso})` : "Cycle Closed";
        }
        if (rolling) {
            return iso ? `Rolling Admissions • Target ${iso}` : "Rolling Admissions";
        }
        if (status === "date_unverified" || !iso) {
            const win = extractCycleWindow(item);
            return win ? `Annual Cycle: ${win}` : "Annual Cycle: Check Portal";
        }
        const days = typeof item.days_remaining === "number" ? item.days_remaining : computeDaysRemaining(iso);
        if (days !== null && days >= 0) {
            const dayTxt = days === 0 ? "Closes Today" : (days === 1 ? "1 day left" : `${days} days left`);
            return `Deadline ${iso} • ${dayTxt}`;
        }
        return `Annual Cycle: ${iso}`;
    }

    function formatAvailabilityText(sch) {
        if (!sch || typeof sch !== "object") return "Annual Cycle";
        const cat = String(sch.availability_category || "").trim().toLowerCase();
        const appSt = String(sch.application_status || "").trim().toLowerCase();
        const recSt = String(sch.record_status || "").trim().toLowerCase();
        const dl = String(sch.application_deadline || "").trim();
        const rolling = isRollingCycle(sch);

        if (cat === "not_eligible") return "Not eligible";
        if (cat === "closed" || appSt === "closed" || recSt === "closed") return "Cycle closed";

        const openDays = computeDaysRemaining(sch.application_open_date);
        const dlDays = computeDaysRemaining(dl);
        const isCurrentlyInWindow = openDays !== null && openDays <= 0 && (dlDays === null || dlDays >= 0) && recSt !== "date_unverified";

        if (cat === "open_now" || sch.is_open_actionable || appSt === "open" || recSt === "verified_open" || isCurrentlyInWindow) {
            if (rolling) return "Open Now • Rolling";
            return dl ? `Open Now • Closes ${dl}` : "Open Now";
        }
        if (rolling) return "Rolling Admissions";
        if (cat === "upcoming" || appSt === "upcoming" || recSt === "upcoming") {
            const op = String(sch.application_open_date || "").trim();
            if (/^\d{4}-\d{2}-\d{2}$/.test(op) && (openDays === null || openDays > 0)) {
                return `Upcoming • Opens ${op}`;
            }
            return "Upcoming Cycle";
        }
        const rawLabel = String(sch.availability_label || "").trim();
        if (rawLabel && !/unverified/i.test(rawLabel)) return rawLabel;
        const win = extractCycleWindow(sch);
        return win ? `Annual Cycle: ${win}` : "Annual Cycle";
    }

    function getCompareIds() {
        try {
            const raw = JSON.parse(localStorage.getItem(COMPARE_STORAGE_KEY) || "[]");
            if (!Array.isArray(raw)) return [];
            const ids = [];
            raw.forEach((v) => {
                const n = Number(v);
                if (Number.isInteger(n) && n > 0 && !ids.includes(n) && ids.length < MAX_COMPARE_ITEMS) {
                    ids.push(n);
                }
            });
            return ids;
        } catch {
            return [];
        }
    }

    function saveCompareIds(ids) {
        const clean = [];
        (ids || []).forEach((v) => {
            const n = Number(v);
            if (Number.isInteger(n) && n > 0 && !clean.includes(n) && clean.length < MAX_COMPARE_ITEMS) {
                clean.push(n);
            }
        });
        try {
            localStorage.setItem(COMPARE_STORAGE_KEY, JSON.stringify(clean));
        } catch {
            // Non-blocking storage fallback
        }
        updateCompareNavBadge();
        document.dispatchEvent(new CustomEvent("scholargo:compare-changed", { detail: { ids: clean } }));
        return clean;
    }

    function toggleCompareId(id) {
        const n = Number(id);
        if (!Number.isInteger(n) || n <= 0) return { ids: getCompareIds(), added: false, limitReached: false };
        const current = getCompareIds();
        if (current.includes(n)) {
            return { ids: saveCompareIds(current.filter((x) => x !== n)), added: false, limitReached: false };
        }
        if (current.length >= MAX_COMPARE_ITEMS) {
            return { ids: current, added: false, limitReached: true };
        }
        return { ids: saveCompareIds([...current, n]), added: true, limitReached: false };
    }

    async function fetchCsrfToken(force = false) {
        if (!force && csrfToken) return csrfToken;
        if (!force && csrfPromise) return csrfPromise;
        csrfPromise = (async () => {
            try {
                const resp = await fetch(`${config.API_BASE}/csrf-token`, {
                    method: "GET",
                    credentials: "include"
                });
                const data = await resp.json().catch(() => ({}));
                if (resp.ok && data.csrf_token) {
                    csrfToken = data.csrf_token;
                    return csrfToken;
                }
            } catch {
                // Handled by caller on request failure
            } finally {
                csrfPromise = null;
            }
            return csrfToken;
        })();
        return csrfPromise;
    }

    function resolveApiUrl(pathOrUrl) {
        if (/^https?:\/\//i.test(pathOrUrl)) return pathOrUrl;
        if (pathOrUrl.startsWith("/api/")) return `${config.API_ORIGIN}${pathOrUrl}`;
        const cleanPath = pathOrUrl.startsWith("/") ? pathOrUrl : `/${pathOrUrl}`;
        return `${config.API_BASE}${cleanPath}`;
    }

    async function apiRequest(pathOrUrl, options = {}) {
        const url = resolveApiUrl(pathOrUrl);
        const method = String(options.method || "GET").toUpperCase();
        const isMutating = ["POST", "PUT", "PATCH", "DELETE"].includes(method);
        const headers = Object.assign({}, options.headers || {});

        let body = options.body;
        if (body !== undefined && body !== null && typeof body === "object" && !(body instanceof FormData)) {
            body = JSON.stringify(body);
            if (!headers["Content-Type"]) {
                headers["Content-Type"] = "application/json";
            }
        } else if (typeof body === "string" && body.trim() && !headers["Content-Type"]) {
            headers["Content-Type"] = "application/json";
        }

        const buildInit = async (forceRefreshCsrf) => {
            const reqHeaders = Object.assign({}, headers);
            if (isMutating) {
                const tok = await fetchCsrfToken(forceRefreshCsrf);
                if (tok) reqHeaders["X-CSRF-Token"] = tok;
            }
            return Object.assign({}, options, {
                method,
                headers: reqHeaders,
                body,
                credentials: "include"
            });
        };

        let response = await fetch(url, await buildInit(false));
        if (isMutating && response.status === 403) {
            const cloneData = await response.clone().json().catch(() => ({}));
            if (String(cloneData.message || "").toLowerCase().includes("csrf")) {
                response = await fetch(url, await buildInit(true));
            }
        }
        return response;
    }

    function updateCompareNavBadge() {
        const count = getCompareIds().length;
        const link = document.querySelector('body > header nav a[data-nav-file="compare.html"]');
        if (link) {
            link.textContent = count > 0 ? `Compare (${count})` : "Compare";
        }
    }

    function updateDeadlineNavBadge() {
        const link = document.querySelector('body > header nav a[data-nav-file="deadlines.html"]');
        if (link) {
            link.textContent = cachedDueCount > 0 ? `Deadlines (${cachedDueCount})` : "Deadlines";
        }
    }

    function ensureSharedHeaderStructure() {
        const header = document.querySelector("body > header");
        if (!header) return null;

        let logo = header.querySelector(".logo");
        if (!logo) {
            const legacyHeading = header.querySelector("h1, h2");
            logo = document.createElement("div");
            logo.className = "logo";
            if (legacyHeading) {
                legacyHeading.replaceWith(logo);
            } else {
                header.prepend(logo);
            }
        }
        logo.replaceChildren();
        const logoLink = document.createElement("a");
        logoLink.href = config.pageHref("index.html");
        logoLink.className = "logo-link";
        logoLink.setAttribute("aria-label", "ScholarGo Home");

        const logoImg = document.createElement("img");
        logoImg.src = brandLogoSrc();
        logoImg.alt = "ScholarGo";
        logoImg.className = "brand-logo-img";
        logoImg.decoding = "async";
        logoLink.appendChild(logoImg);
        logo.appendChild(logoLink);

        let nav = header.querySelector("nav");
        if (!nav) {
            nav = document.createElement("nav");
            header.appendChild(nav);
        }

        const activeFile = currentFileName();
        nav.replaceChildren();

        PRIMARY_NAV_ITEMS.forEach((item) => {
            const link = document.createElement("a");
            link.href = config.pageHref(item.file);
            link.dataset.navFile = item.file;
            link.textContent = item.label;
            if (activeFile === item.file) {
                link.setAttribute("aria-current", "page");
                link.classList.add("nav-active");
            }
            nav.appendChild(link);
        });

        const workspaceDropdown = document.createElement("div");
        workspaceDropdown.className = "nav-dropdown";
        workspaceDropdown.id = "navWorkspaceDropdown";

        const workspaceTrigger = document.createElement("button");
        workspaceTrigger.type = "button";
        workspaceTrigger.className = "nav-dropdown-trigger";
        workspaceTrigger.id = "navWorkspaceTrigger";
        workspaceTrigger.setAttribute("aria-expanded", "false");
        workspaceTrigger.setAttribute("aria-haspopup", "menu");
        workspaceTrigger.setAttribute("aria-controls", "navWorkspaceMenu");
        workspaceTrigger.append(document.createTextNode("Workspace "));

        const caretSpan = document.createElement("span");
        caretSpan.className = "nav-dropdown-caret";
        caretSpan.setAttribute("aria-hidden", "true");
        caretSpan.textContent = "▾";
        workspaceTrigger.appendChild(caretSpan);

        const isWorkspaceActive = WORKSPACE_NAV_ITEMS.some((item) => item.file === activeFile);
        if (isWorkspaceActive) {
            workspaceTrigger.classList.add("nav-active");
        }

        const workspaceMenu = document.createElement("div");
        workspaceMenu.className = "nav-dropdown-menu";
        workspaceMenu.id = "navWorkspaceMenu";
        workspaceMenu.setAttribute("role", "menu");
        workspaceMenu.setAttribute("aria-labelledby", "navWorkspaceTrigger");
        workspaceMenu.hidden = true;

        WORKSPACE_NAV_ITEMS.forEach((item) => {
            const link = document.createElement("a");
            link.href = config.pageHref(item.file);
            link.dataset.navFile = item.file;
            link.setAttribute("role", "menuitem");
            link.textContent = item.label;
            if (activeFile === item.file) {
                link.setAttribute("aria-current", "page");
                link.classList.add("nav-active");
            }
            workspaceMenu.appendChild(link);
        });

        workspaceDropdown.append(workspaceTrigger, workspaceMenu);
        nav.appendChild(workspaceDropdown);

        const accountSlot = document.createElement("div");
        accountSlot.className = "nav-account-group";
        accountSlot.id = "navAccountGroup";
        nav.appendChild(accountSlot);

        updateCompareNavBadge();
        updateDeadlineNavBadge();

        return accountSlot;
    }

    function renderAccountSlot(accountSlot) {
        if (!accountSlot) return;
        accountSlot.replaceChildren();

        const accountHref = config.pageHref("account.html");

        if (authStatus === "loading") {
            const checking = document.createElement("span");
            checking.className = "nav-auth-status";
            checking.textContent = "Checking account...";
            accountSlot.appendChild(checking);
            return;
        }

        if (authStatus === "authenticated" && currentUser) {
            const accountLink = document.createElement("a");
            accountLink.href = accountHref;
            accountLink.className = "logged-in-user";
            accountLink.textContent = `Welcome, ${currentUser.full_name}`;
            if (currentFileName() === "account.html") {
                accountLink.setAttribute("aria-current", "page");
            }

            const logoutButton = document.createElement("button");
            logoutButton.type = "button";
            logoutButton.className = "logout-btn";
            logoutButton.textContent = "Logout";
            logoutButton.addEventListener("click", async () => {
                logoutButton.disabled = true;
                const ok = await logout();
                if (ok) {
                    window.location.reload();
                } else {
                    logoutButton.disabled = false;
                    logoutButton.textContent = "Logout";
                }
            });

            if (currentUser.role === "admin") {
                const adminLink = document.createElement("a");
                adminLink.href = config.pageHref("admin.html");
                adminLink.textContent = "Admin";
                if (currentFileName() === "admin.html") {
                    adminLink.setAttribute("aria-current", "page");
                    adminLink.classList.add("nav-active");
                }
                accountSlot.append(adminLink, accountLink, logoutButton);
            } else {
                accountSlot.append(accountLink, logoutButton);
            }
            return;
        }

        const loginHref = config.pageHref("login.html");
        const signupHref = config.pageHref("signup.html");
        const activeFile = currentFileName();

        const loginLink = document.createElement("a");
        loginLink.href = loginHref;
        loginLink.className = "nav-login-link";
        loginLink.textContent = "Log In";
        if (activeFile === "login.html") {
            loginLink.setAttribute("aria-current", "page");
            loginLink.classList.add("nav-active");
        }

        const signupLink = document.createElement("a");
        signupLink.href = signupHref;
        signupLink.className = "nav-signup-btn";
        signupLink.textContent = "Sign Up";
        if (activeFile === "signup.html") {
            signupLink.setAttribute("aria-current", "page");
            signupLink.classList.add("nav-active");
        }

        accountSlot.append(loginLink, signupLink);
    }

    async function refreshDueReminderBadge() {
        try {
            const resp = await fetch(`${config.API_BASE}/reminders`, {
                method: "GET",
                credentials: "include"
            });
            if (!resp.ok) return;
            const data = await resp.json();
            cachedDueCount = Number(data.due_count || 0);
            updateDeadlineNavBadge();
        } catch {
            // Non-blocking nav indicator
        }
    }

    async function fetchAuthState() {
        authStatus = "loading";
        try {
            const response = await fetch(`${config.API_BASE}/me`, {
                method: "GET",
                credentials: "include"
            });
            const data = await response.json().catch(() => ({}));
            if (data.csrf_token) {
                csrfToken = data.csrf_token;
            }
            if (response.ok && data.user) {
                currentUser = data.user;
                authStatus = "authenticated";
            } else {
                currentUser = null;
                authStatus = "unauthenticated";
            }
        } catch (error) {
            console.error("Account status check failed:", error);
            currentUser = null;
            authStatus = "error";
        }

        const accountSlot = document.getElementById("navAccountGroup");
        renderAccountSlot(accountSlot);
        if (authStatus === "authenticated") {
            refreshDueReminderBadge();
        } else {
            cachedDueCount = 0;
            updateDeadlineNavBadge();
        }
        document.dispatchEvent(new CustomEvent("scholargo:auth-changed", {
            detail: { status: authStatus, user: currentUser }
        }));
        return { status: authStatus, user: currentUser };
    }

    async function logout() {
        try {
            const response = await apiRequest("/logout", { method: "POST" });
            if (!response.ok) {
                throw new Error("Logout failed.");
            }
            csrfToken = null;
            currentUser = null;
            authStatus = "unauthenticated";
            cachedDueCount = 0;
            updateDeadlineNavBadge();
            renderAccountSlot(document.getElementById("navAccountGroup"));
            document.dispatchEvent(new CustomEvent("scholargo:auth-changed", {
                detail: { status: authStatus, user: null }
            }));
            return true;
        } catch (error) {
            console.error("Logout error:", error);
            return false;
        }
    }

    function initAuth() {
        if (!authPromise) {
            authPromise = fetchAuthState();
        }
        return authPromise;
    }

    function formatGradingScaleLabel(rawScale) {
        const map = {
            percentage_100: "Scale: Percentage (0–100%)",
            percentile_100: "Scale: Board Percentile",
            cgpa_10: "Scale: 10-pt CGPA",
            gpa_4: "Scale: 4.0 GPA",
            gate_1000: "Scale: GATE (0–1000)",
            other: "Scale: Direct Scale"
        };
        const key = String(rawScale || "").trim().toLowerCase();
        return map[key] || "Scale: Direct Scale";
    }

    function buildEligibilityXrayStrip(sch, opts = {}) {
        const strip = document.createElement("div");
        strip.className = opts.compact ? "eligibility-xray-strip is-compact" : "eligibility-xray-strip";
        strip.setAttribute("aria-label", "Deterministic Eligibility X-Ray signals");

        if (!sch || typeof sch !== "object") return strip;

        const makePill = (text, tone, titleText = "") => {
            const pill = document.createElement("span");
            pill.className = `xray-pill ${tone}`;
            pill.textContent = text;
            if (titleText) pill.title = titleText;
            return pill;
        };

        // 1. Citizenship / Scope verification
        const cScope = String(sch.citizenship_scope || "").toLowerCase();
        const eligCits = Array.isArray(sch.eligible_citizenships) ? sch.eligible_citizenships : [];
        const pCountry = String(sch.provider_country || "IN").toUpperCase();
        let scopeTxt = "Citizenship: Check Portal";
        let scopeTone = "is-lavender";
        if (sch.match_status === "not_eligible") {
            scopeTxt = "Criteria Mismatch";
            scopeTone = "is-warn";
        } else if (cScope === "all") {
            scopeTxt = "Global Citizenships ✓";
            scopeTone = "is-ok";
        } else if (eligCits.length > 1 || (eligCits.length === 1 && eligCits[0] !== pCountry)) {
            scopeTxt = "Cross-Border Eligible ✓";
            scopeTone = "is-ok";
        } else if (sch.match_status === "likely_match") {
            scopeTxt = "Citizenship Match ✓";
            scopeTone = "is-ok";
        } else if (eligCits.length === 1) {
            scopeTxt = `${eligCits[0]} Citizenship`;
            scopeTone = "is-lavender";
        }

        // 2. Grading Scale isolation pill
        const scalePill = makePill(
            formatGradingScaleLabel(sch.academic_grading_scale),
            "is-lavender",
            "ScholarGo keeps percentage, percentile, 10-pt CGPA, and 4.0 GPA strictly separate."
        );

        // 3. Cycle / Timezone deadline pill
        const availCat = String(sch.availability_category || "").toLowerCase();
        const appStatus = String(sch.application_status || "").toLowerCase();
        const dlBase = formatDeadlineBadge(sch);
        const tz = String(sch.deadline_timezone || "").trim();
        const dlTxt = tz && sch.application_deadline ? `${dlBase} (${tz})` : dlBase;
        const dlTone = (availCat === "open_now" || appStatus === "open")
            ? "is-ok"
            : (availCat === "closed" || appStatus === "closed" ? "is-warn" : "is-lavender");

        // 4. Official Source HTTPS + last check date pill
        const hasHttps = Boolean(safeHttpsUrl(sch.official_application_url || sch.official_source_url));
        const isoDate = typeof sch.last_verified === "string" && /^\d{4}-\d{2}-\d{2}$/.test(sch.last_verified.trim())
            ? sch.last_verified.trim()
            : "";
        const sourceTxt = hasHttps
            ? (isoDate ? `HTTPS Verified ✓ (${isoDate})` : "HTTPS Verified ✓")
            : "Official Source Check";
        const sourceTone = hasHttps ? "is-ok" : "is-warn";

        strip.append(
            makePill(scopeTxt, scopeTone),
            scalePill,
            makePill(dlTxt, dlTone),
            makePill(sourceTxt, sourceTone, formatCheckDateLabel(sch.last_verified))
        );
        return strip;
    }

    window.ScholarGoApi = {
        request: apiRequest,
        getCsrfToken: fetchCsrfToken,
        setCsrfToken: (token) => { csrfToken = token || null; },
        safeHttpsUrl,
        formatCheckDateLabel,
        formatApplicationStatusNotice,
        formatCycleStatusLabel,
        formatDeadlineBadge,
        formatAvailabilityText,
        formatGradingScaleLabel,
        buildEligibilityXrayStrip,
        isRollingCycle,
        computeDaysRemaining,
        getCompareIds,
        saveCompareIds,
        toggleCompareId,
        clearCompareIds: () => saveCompareIds([]),
        maxCompareItems: MAX_COMPARE_ITEMS
    };

    window.ScholarGoAuth = {
        ready: () => initAuth(),
        refresh: () => {
            authPromise = fetchAuthState();
            return authPromise;
        },
        getUser: () => currentUser,
        getStatus: () => authStatus,
        logout
    };

    function ensureSharedFooterLogo() {
        const footerInner = document.querySelector("body > footer .footer-inner");
        if (!footerInner) return;
        if (!footerInner.querySelector(".footer-brand-logo")) {
            const brandWrap = document.createElement("a");
            brandWrap.href = config.pageHref("index.html");
            brandWrap.className = "footer-brand-link";
            brandWrap.setAttribute("aria-label", "ScholarGo Home");

            const img = document.createElement("img");
            img.src = brandLogoSrc();
            img.alt = "ScholarGo";
            img.className = "footer-brand-logo";
            img.loading = "lazy";
            img.decoding = "async";
            brandWrap.appendChild(img);

            const firstChild = footerInner.firstElementChild;
            if (firstChild && firstChild.tagName === "DIV" && !firstChild.classList.contains("footer-links")) {
                firstChild.prepend(brandWrap);
            } else {
                const copyWrap = document.createElement("div");
                copyWrap.className = "footer-brand-block";
                const noteP = footerInner.querySelector("p");
                copyWrap.appendChild(brandWrap);
                if (noteP) {
                    copyWrap.appendChild(noteP);
                }
                footerInner.prepend(copyWrap);
            }
        }
        ensureSharedFooterLinks();
    }

    function ensureSharedFooterLinks() {
        const footerLinks = document.querySelector("body > footer .footer-links");
        if (!footerLinks) return;

        const requiredFooterLinks = [
            { file: "about.html", label: "About & Memorial" },
            { file: "donate.html", label: "Donate (Demo)" }
        ];

        requiredFooterLinks.forEach((item) => {
            const hasLink = Array.from(footerLinks.querySelectorAll("a")).some((a) =>
                String(a.getAttribute("href") || "").toLowerCase().includes(item.file)
            );
            if (!hasLink) {
                const a = document.createElement("a");
                a.href = config.pageHref(item.file);
                a.textContent = item.label;
                footerLinks.appendChild(a);
            }
        });
    }

    document.addEventListener("DOMContentLoaded", () => {
        const accountSlot = ensureSharedHeaderStructure();
        ensureSharedFooterLogo();
        renderAccountSlot(accountSlot);
        initAuth();
        fetchCsrfToken();
    });
})();
