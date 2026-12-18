// ==========================================
// SCHOLARGO — 60FPS INTERACTIVE LAVA LAMP & GPU MOTION SYSTEM
// Interactive 60fps pointer/scroll fluid blobs + reveals + contextual AI orbital loader
// ==========================================

(function () {
    "use strict";

    const QUOTE_SETS = {
        discover: [
            "Searching for scholarships...",
            "Matching eligibility criteria to your profile...",
            "Verifying funding coverage & deadlines...",
            "Ranking highest-fit opportunities..."
        ],
        assistant: [
            "Looking into your budget...",
            "Analyzing tailored recommendations...",
            "Structuring your personalized guidance..."
        ],
        impact: [
            "Crunching global equity metrics...",
            "Comparing funding & deadline timelines...",
            "Aggregating SDG 4 & SDG 10 benchmarks..."
        ],
        compare: [
            "Comparing funding & deadline timelines...",
            "Crunching global equity metrics...",
            "Aligning eligibility criteria side-by-side..."
        ]
    };

    const REVEAL_SELECTOR = [
        "main .editorial-band",
        "main .home-section",
        "main .editorial-feature-row",
        "main .timeline-row",
        "main .tracker-row",
        "main .impact-chart-card",
        "main .saved-strip-row",
        "main .pricing-tier"
    ].join(", ");

    let activeObserver = null;
    let lavaController = null;

    function prefersReducedMotion() {
        return Boolean(
            window.matchMedia &&
            window.matchMedia("(prefers-reduced-motion: reduce)").matches
        );
    }

    function mountInteractiveLavaLamp() {
        if (document.querySelector(".ambient-lava")) return;

        const container = document.createElement("div");
        container.className = "ambient-lava";
        container.setAttribute("aria-hidden", "true");

        const allDefs = [
            { cls: "lava-blob lava-blob-indigo-lg", w: 360, h: 410, bx: 0.14, by: 0.22, vyBase: -20, phase: 0.2, freqX: 0.42, ampX: 64, isPointer: false, mobileKeep: true },
            { cls: "lava-blob lava-blob-indigo-md", w: 300, h: 340, bx: 0.80, by: 0.24, vyBase: -26, phase: 1.7, freqX: 0.35, ampX: 54, isPointer: false, mobileKeep: true },
            { cls: "lava-blob lava-blob-white-accent", w: 220, h: 250, bx: 0.48, by: 0.60, vyBase: -31, phase: 2.9, freqX: 0.50, ampX: 48, isPointer: false, mobileKeep: true },
            { cls: "lava-blob lava-blob-abyss", w: 400, h: 360, bx: 0.20, by: 0.80, vyBase: -16, phase: 4.1, freqX: 0.28, ampX: 70, isPointer: false, mobileKeep: false },
            { cls: "lava-blob lava-blob-indigo-sm", w: 200, h: 230, bx: 0.82, by: 0.72, vyBase: -34, phase: 5.2, freqX: 0.58, ampX: 44, isPointer: false, mobileKeep: false },
            { cls: "lava-blob lava-blob-indigo-md", w: 280, h: 320, bx: 0.56, by: 0.16, vyBase: -23, phase: 3.4, freqX: 0.39, ampX: 52, isPointer: false, mobileKeep: false },
            { cls: "lava-blob lava-blob-pointer", w: 240, h: 240, bx: 0.62, by: 0.42, vyBase: 0, phase: 0, freqX: 0, ampX: 0, isPointer: true, mobileKeep: true }
        ];

        let vw = window.innerWidth || 1280;
        let vh = window.innerHeight || 800;
        const defs = vw <= 768 ? allDefs.filter((d) => d.mobileKeep) : allDefs;

        const blobs = defs.map((d) => {
            const el = document.createElement("div");
            el.className = d.cls;
            const skin = document.createElement("div");
            skin.className = "lava-blob-skin";
            el.appendChild(skin);
            container.appendChild(el);

            const cx = d.bx * vw;
            const cy = d.by * vh;
            return {
                el,
                w: d.w,
                h: d.h,
                baseRatioX: d.bx,
                x: cx,
                y: cy,
                vyBase: d.vyBase,
                vx: 0,
                vy: 0,
                scale: 1,
                scaleVel: 0,
                phase: d.phase,
                freqX: d.freqX,
                ampX: d.ampX,
                isPointer: d.isPointer
            };
        });

        if (document.body.firstChild) {
            document.body.insertBefore(container, document.body.firstChild);
        } else {
            document.body.appendChild(container);
        }

        function applyStaticTransforms() {
            blobs.forEach((b) => {
                const tx = b.x - b.w * 0.5;
                const ty = b.y - b.h * 0.5;
                b.el.style.transform = `translate3d(${tx.toFixed(1)}px, ${ty.toFixed(1)}px, 0) scale(${b.scale.toFixed(3)})`;
            });
        }

        applyStaticTransforms();

        let pointerX = vw * 0.62;
        let pointerY = vh * 0.42;
        let pointerVelX = 0;
        let pointerVelY = 0;
        let pointerActive = false;
        let lastScrollY = window.scrollY || 0;
        let scrollImpulseY = 0;
        let clickBoost = 0;
        let rafId = null;
        let lastTs = 0;
        let elapsed = 0;
        let frameCount = 0;

        window.addEventListener("resize", () => {
            vw = window.innerWidth || 1280;
            vh = window.innerHeight || 800;
            if (!pointerActive) {
                pointerX = vw * 0.62;
                pointerY = vh * 0.42;
            }
            if (prefersReducedMotion()) {
                blobs.forEach((b) => {
                    b.x = b.baseRatioX * vw;
                });
                applyStaticTransforms();
            }
        }, { passive: true });

        window.addEventListener("pointermove", (e) => {
            pointerVelX = Math.max(-120, Math.min(120, e.clientX - pointerX));
            pointerVelY = Math.max(-120, Math.min(120, e.clientY - pointerY));
            pointerX = e.clientX;
            pointerY = e.clientY;
            pointerActive = true;
        }, { passive: true });

        window.addEventListener("pointerleave", () => {
            pointerActive = false;
        }, { passive: true });

        window.addEventListener("pointerdown", (e) => {
            pointerX = e.clientX;
            pointerY = e.clientY;
            pointerActive = true;
            clickBoost = 1;

            // Ripple kinetic impulse radiating from click/tap
            blobs.forEach((b) => {
                if (b.isPointer) {
                    b.scaleVel += 1.4;
                    return;
                }
                const dx = b.x - e.clientX;
                const dy = b.y - e.clientY;
                const dist = Math.hypot(dx, dy) || 1;
                if (dist < 540) {
                    const strength = (1 - dist / 540) * 190;
                    b.vx += (dx / dist) * strength;
                    b.vy += (dy / dist) * strength;
                    b.scaleVel += (1 - dist / 540) * 0.45;
                }
            });
        }, { passive: true });

        window.addEventListener("scroll", () => {
            const cur = window.scrollY || 0;
            const delta = cur - lastScrollY;
            lastScrollY = cur;
            scrollImpulseY = Math.max(-280, Math.min(280, scrollImpulseY - delta * 0.55));
        }, { passive: true });

        function tick(ts) {
            if (prefersReducedMotion() || document.hidden) {
                rafId = null;
                return;
            }
            if (!lastTs) lastTs = ts;
            const dt = Math.min(0.05, Math.max(0.004, (ts - lastTs) / 1000));
            lastTs = ts;
            elapsed += dt;
            frameCount += 1;

            // Decay global fluid impulses
            pointerVelX *= Math.exp(-9 * dt);
            pointerVelY *= Math.exp(-9 * dt);
            scrollImpulseY *= Math.exp(-4.5 * dt);
            clickBoost *= Math.exp(-6 * dt);

            for (let i = 0; i < blobs.length; i += 1) {
                const b = blobs[i];
                if (b.isPointer) {
                    const targetX = pointerActive
                        ? pointerX
                        : vw * 0.62 + Math.sin(elapsed * 0.48) * (vw * 0.12);
                    const targetY = pointerActive
                        ? pointerY
                        : vh * 0.42 + Math.cos(elapsed * 0.36) * (vh * 0.10);

                    const ease = 1 - Math.exp(-7.5 * dt);
                    b.x += (targetX - b.x) * ease;
                    b.y += (targetY - b.y) * ease;

                    const speed = Math.hypot(pointerVelX, pointerVelY);
                    const targetScale = 1 + Math.min(0.24, speed * 0.0028) + clickBoost * 0.18 + Math.sin(elapsed * 1.4) * 0.05;
                    b.scale += (targetScale - b.scale) * (1 - Math.exp(-8 * dt));
                } else {
                    // Buoyant lava rise + wrap around vertical bounds
                    const anchorX = b.baseRatioX * vw + Math.sin(elapsed * b.freqX + b.phase) * b.ampX;
                    b.vx += (anchorX - b.x) * 1.8 * dt;
                    b.y += (b.vyBase + b.vy + scrollImpulseY * (0.28 + (i % 3) * 0.12)) * dt;
                    b.x += b.vx * dt;

                    // Pointer fluid field interaction (magnetic wake + gentle swirl)
                    if (pointerActive) {
                        const dx = b.x - pointerX;
                        const dy = b.y - pointerY;
                        const distSq = dx * dx + dy * dy;
                        const radius = 360;
                        if (distSq < radius * radius) {
                            const dist = Math.sqrt(distSq) || 1;
                            const prox = 1 - dist / radius;
                            // Smooth tangential swirl + mild repulsion around cursor
                            const inv = 1 / dist;
                            b.vx += (dx * inv * 135 - dy * inv * 65 + pointerVelX * 1.35) * prox * dt;
                            b.vy += (dy * inv * 135 + dx * inv * 65 + pointerVelY * 1.35) * prox * dt;
                            b.scaleVel += prox * 0.18 * dt;
                        }
                    }

                    // Damping for silky liquid settle
                    const damp = Math.exp(-3.2 * dt);
                    b.vx *= damp;
                    b.vy *= damp;

                    // Breathing scale physics
                    const springTarget = 1 + Math.sin(elapsed * 0.75 + b.phase) * 0.07;
                    b.scaleVel += (springTarget - b.scale) * 12 * dt;
                    b.scaleVel *= Math.exp(-5 * dt);
                    b.scale = Math.max(0.76, Math.min(1.36, b.scale + b.scaleVel * dt));

                    // Wrap seamlessly off top -> re-enter from bottom like warm lava wax
                    const pad = b.h * 0.55;
                    if (b.y < -pad) {
                        b.y = vh + pad;
                    } else if (b.y > vh + pad) {
                        b.y = -pad;
                    }
                    if (b.x < -b.w * 0.5) b.x = -b.w * 0.5;
                    if (b.x > vw + b.w * 0.5) b.x = vw + b.w * 0.5;
                }

                const tx = b.x - b.w * 0.5;
                const ty = b.y - b.h * 0.5;
                b.el.style.transform = `translate3d(${tx.toFixed(1)}px, ${ty.toFixed(1)}px, 0) scale(${b.scale.toFixed(3)})`;
            }

            rafId = window.requestAnimationFrame(tick);
        }

        function startLoop() {
            if (!prefersReducedMotion() && !document.hidden && rafId === null) {
                lastTs = 0;
                rafId = window.requestAnimationFrame(tick);
            }
        }

        document.addEventListener("visibilitychange", () => {
            document.body.classList.toggle("is-page-hidden", document.hidden);
            if (document.hidden && rafId !== null) {
                window.cancelAnimationFrame(rafId);
                rafId = null;
            } else if (!document.hidden) {
                startLoop();
            }
        });

        startLoop();

        lavaController = {
            getState: () => ({
                blobCount: blobs.length,
                running: rafId !== null,
                frameCount,
                pointerActive,
                pointerX: Math.round(pointerX),
                pointerY: Math.round(pointerY)
            })
        };
    }

    function revealElement(el, staggerIndex = 0) {
        if (staggerIndex > 0) {
            el.style.transitionDelay = `${Math.min(staggerIndex, 4) * 55}ms`;
        }
        el.classList.remove("sg-reveal-item");
        el.classList.add("is-revealed");
        if (activeObserver) activeObserver.unobserve(el);
    }

    function isNearViewport(el) {
        const rect = el.getBoundingClientRect();
        const vh = window.innerHeight || document.documentElement.clientHeight || 800;
        return rect.top <= vh * 1.05;
    }

    function observeReveals(root) {
        const scope = root && typeof root.querySelectorAll === "function" ? root : document;
        const targets = scope.querySelectorAll(REVEAL_SELECTOR);
        if (!targets.length) return;

        if (prefersReducedMotion() || typeof IntersectionObserver === "undefined") {
            targets.forEach((el) => revealElement(el));
            return;
        }

        if (!activeObserver) {
            activeObserver = new IntersectionObserver(
                (entries) => {
                    let batchIdx = 0;
                    entries.forEach((entry) => {
                        if (entry.isIntersecting || entry.boundingClientRect.top <= window.innerHeight) {
                            revealElement(entry.target, batchIdx);
                            batchIdx += 1;
                        }
                    });
                },
                { threshold: 0.03, rootMargin: "0px 0px 40px 0px" }
            );
        }

        targets.forEach((el) => {
            if (el.classList.contains("is-revealed")) return;
            if (isNearViewport(el)) {
                revealElement(el);
            } else {
                el.classList.add("sg-reveal-item");
                activeObserver.observe(el);
            }
        });
    }

    function attachButtonRipples() {
        document.addEventListener("pointerdown", (e) => {
            if (prefersReducedMotion()) return;
            const btn = e.target.closest(".primary-btn, .secondary-btn, .btn-primary, .btn-secondary");
            if (!btn || btn.disabled) return;
            const rect = btn.getBoundingClientRect();
            const size = Math.max(rect.width, rect.height) * 1.4;
            const ripple = document.createElement("span");
            ripple.className = "sg-ripple";
            ripple.style.width = `${size}px`;
            ripple.style.height = `${size}px`;
            ripple.style.left = `${(e.clientX || rect.left + rect.width / 2) - rect.left - size / 2}px`;
            ripple.style.top = `${(e.clientY || rect.top + rect.height / 2) - rect.top - size / 2}px`;
            btn.appendChild(ripple);
            window.setTimeout(() => ripple.remove(), 460);
        }, { passive: true });
    }

    function attachPassiveRevealFallback() {
        let scheduled = false;
        window.addEventListener(
            "scroll",
            () => {
                if (scheduled) return;
                scheduled = true;
                window.requestAnimationFrame(() => {
                    scheduled = false;
                    document.querySelectorAll(".sg-reveal-item").forEach((el) => {
                        if (isNearViewport(el)) {
                            revealElement(el);
                        }
                    });
                });
            },
            { passive: true }
        );
    }

    function createContextualLoader(options) {
        const opts = options || {};
        const container = opts.container || null;
        const contextKey = String(opts.context || "discover").toLowerCase();
        const customQuotes = Array.isArray(opts.quotes) && opts.quotes.length
            ? opts.quotes
            : (QUOTE_SETS[contextKey] || QUOTE_SETS.discover);
        const intervalMs = Number(opts.intervalMs) > 400 ? Number(opts.intervalMs) : 1500;

        const loaderEl = document.createElement("div");
        loaderEl.className = opts.compact ? "sg-ai-loader sg-ai-loader-compact" : "sg-ai-loader";
        loaderEl.setAttribute("role", "status");
        loaderEl.setAttribute("aria-live", "polite");

        const orbital = document.createElement("div");
        orbital.className = "sg-ai-orbital";
        orbital.setAttribute("aria-hidden", "true");

        ["sg-ai-ring sg-ai-ring-1", "sg-ai-ring sg-ai-ring-2", "sg-ai-core"].forEach((cls) => {
            const span = document.createElement("span");
            span.className = cls;
            orbital.appendChild(span);
        });

        const copyWrap = document.createElement("div");
        copyWrap.className = "sg-ai-copy";

        const quoteEl = document.createElement("span");
        quoteEl.className = "sg-ai-quote";
        quoteEl.textContent = opts.initialQuote || customQuotes[0];

        copyWrap.appendChild(quoteEl);
        loaderEl.append(orbital, copyWrap);

        if (container) {
            if (opts.insertBefore && opts.insertBefore.parentNode === container) {
                container.insertBefore(loaderEl, opts.insertBefore);
            } else {
                container.appendChild(loaderEl);
            }
        }

        let stopped = false;
        let idx = 0;
        let fadeTimer = null;
        let rotateTimer = null;

        if (customQuotes.length > 1 && !prefersReducedMotion()) {
            rotateTimer = window.setInterval(() => {
                if (stopped) return;
                quoteEl.classList.add("is-fading");
                fadeTimer = window.setTimeout(() => {
                    if (stopped) return;
                    idx = (idx + 1) % customQuotes.length;
                    quoteEl.textContent = customQuotes[idx];
                    quoteEl.classList.remove("is-fading");
                }, 180);
            }, intervalMs);
        }

        return {
            element: loaderEl,
            setQuote(msg) {
                if (!stopped && msg) {
                    quoteEl.textContent = String(msg);
                }
            },
            stop() {
                if (stopped) return;
                stopped = true;
                if (rotateTimer !== null) {
                    window.clearInterval(rotateTimer);
                    rotateTimer = null;
                }
                if (fadeTimer !== null) {
                    window.clearTimeout(fadeTimer);
                    fadeTimer = null;
                }
                if (loaderEl.parentNode) {
                    loaderEl.parentNode.removeChild(loaderEl);
                }
            }
        };
    }

    function initMotion() {
        mountInteractiveLavaLamp();
        observeReveals(document);
        attachPassiveRevealFallback();
        attachButtonRipples();
    }

    window.ScholarGoMotion = {
        QUOTE_SETS,
        createContextualLoader,
        observeReveals,
        getLavaState: () => (lavaController ? lavaController.getState() : null)
    };

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", initMotion);
    } else {
        initMotion();
    }
})();
