/* ==========================================================================
   Apple TV Theme Companion Script
   - Keeps #appletv-theme-css anchored last in <head> (overrides late plugins)
   - Tracks scroll state for Liquid Glass header transition
   - Renders adaptive Mobile Floating Tab Bar on layout-mobile
   - Assists D-pad focus scrolling inside extension containers on layout-tv
   - Applies plugin configuration flags (hideTechnicalBadges, tvReducedBlur)
   ========================================================================== */
(function () {
    'use strict';

    if (window.__appleTvThemeLoaded) {
        return;
    }
    window.__appleTvThemeLoaded = true;

    const HTML = document.documentElement;
    const CSS_SELECTOR = 'link[plugin="AppleTVTheme"], style#appletv-theme-css, link#appletv-theme-css';
    const TABBAR_ID = 'atv-mobile-tabbar';

    const DEFAULT_CONFIG = {
        enableTheme: true,
        enableMobileTabBar: true,
        hideTechnicalBadges: true,
        tvReducedBlur: true
    };

    let config = Object.assign({}, DEFAULT_CONFIG, window.__appleTvThemeConfig || {});
    let anchorScheduled = false;
    let scrollScheduled = false;
    let tabBarEl = null;

    function applyConfigClasses() {
        HTML.classList.toggle('atv-hide-tech-badges', config.hideTechnicalBadges !== false);
        HTML.classList.toggle('atv-tv-reduced-blur', config.tvReducedBlur !== false);
    }

    async function loadServerConfig() {
        try {
            const res = await fetch('../AppleTVTheme/config', { cache: 'no-store' });
            if (!res.ok) return;
            const remote = await res.json();
            if (remote && typeof remote === 'object') {
                config = Object.assign({}, DEFAULT_CONFIG, remote);
                applyConfigClasses();
                syncMobileTabBar();
            }
        } catch {
            // Standalone CSS/JS injection mode without server endpoint; keep defaults
        }
    }

    // ------------------------------------------------------------------
    // 1. Cascade Anchor: keep our stylesheet after late-injected plugins
    // ------------------------------------------------------------------
    function anchorThemeStylesheet() {
        anchorScheduled = false;
        const head = document.head;
        if (!head) return;
        const nodes = head.querySelectorAll(CSS_SELECTOR);
        if (!nodes.length) return;
        const target = nodes[nodes.length - 1];
        if (head.lastElementChild !== target) {
            head.appendChild(target);
        }
    }

    function scheduleAnchor() {
        if (anchorScheduled) return;
        anchorScheduled = true;
        requestAnimationFrame(anchorThemeStylesheet);
    }

    function installCascadeAnchor() {
        if (!document.head) return;
        const observer = new MutationObserver((mutations) => {
            for (let i = 0; i < mutations.length; i++) {
                if (mutations[i].addedNodes && mutations[i].addedNodes.length > 0) {
                    scheduleAnchor();
                    break;
                }
            }
        });
        observer.observe(document.head, { childList: true });
        scheduleAnchor();
    }

    // ------------------------------------------------------------------
    // 2. Scroll-Edge Header State + Player / Login Body State
    // ------------------------------------------------------------------
    function getScrollTop() {
        const activePage = document.querySelector('.page:not(.hide)');
        const pageTop = activePage ? activePage.scrollTop || 0 : 0;
        const winTop = window.scrollY || HTML.scrollTop || document.body.scrollTop || 0;
        return Math.max(pageTop, winTop);
    }

    function updateViewportState() {
        scrollScheduled = false;
        HTML.classList.toggle('atv-scrolled', getScrollTop() > 24);

        const playerActive = !!document.querySelector('.videoPlayerContainer, #videoOsdPage:not(.hide)');
        const loginPage = document.querySelector('#loginPage:not(.hide)');
        const txtManual = document.querySelector('#txtManualName');
        const loginActive = !!(loginPage || (txtManual && txtManual.offsetParent !== null));
        HTML.classList.toggle('atv-player-active', playerActive);
        HTML.classList.toggle('atv-login-active', loginActive);
    }

    function scheduleViewportUpdate() {
        if (scrollScheduled) return;
        scrollScheduled = true;
        requestAnimationFrame(updateViewportState);
    }

    // ------------------------------------------------------------------
    // 3. Mobile Floating Bottom Tab Bar (layout-mobile only)
    // ------------------------------------------------------------------
    function isAuthenticated() {
        if (window.ApiClient && typeof window.ApiClient.getCurrentUserId === 'function') {
            return !!window.ApiClient.getCurrentUserId();
        }
        return !document.querySelector('#txtManualName');
    }

    function getActiveRouteKey() {
        const h = (location.hash || '#/home').toLowerCase();
        if (h.includes('/seerr')) return 'discover';
        if (h.includes('/bettergroup')) return 'party';
        if (h.includes('/search')) return 'search';
        if (h.includes('/home') || h === '' || h === '#') return 'home';
        return '';
    }

    function syncNavbarActiveLink() {
        const links = document.querySelectorAll('header.MuiAppBar-root .MuiStack-root > a[href]');
        if (!links.length) return;
        const hash = (location.hash || '#/home').toLowerCase();
        const qIdx = hash.indexOf('?');
        const routePart = qIdx < 0 ? hash : hash.slice(0, qIdx);
        const params = new URLSearchParams(qIdx < 0 ? '' : hash.slice(qIdx + 1));

        links.forEach((a) => {
            const href = (a.getAttribute('href') || '').toLowerCase();
            let active = false;
            if (href === '#/' || href === '#/home') {
                active = (routePart === '#/' || routePart === '#/home' || routePart === '#' || routePart === '') && !params.has('tab');
            } else if (href.includes('tab=1')) {
                active = routePart === '#/home' && params.get('tab') === '1';
            } else if (href.includes('#/seerr')) {
                active = routePart.startsWith('#/seerr');
            } else if (href.includes('#/bettergroup')) {
                active = routePart.startsWith('#/bettergroup');
            } else if (href.includes('topparentid=')) {
                const hq = href.indexOf('?');
                const hParams = new URLSearchParams(hq < 0 ? '' : href.slice(hq + 1));
                const tid = hParams.get('topparentid');
                active = !!tid && params.get('topparentid') === tid;
            } else {
                const hq = href.indexOf('?');
                const hRoute = hq < 0 ? href : href.slice(0, hq);
                active = !!hRoute && routePart === hRoute;
            }
            a.classList.toggle('atv-nav-active', active);
        });
    }

    function ensureMobileTabBar() {
        if (tabBarEl && document.body.contains(tabBarEl)) return tabBarEl;

        const nav = document.createElement('nav');
        nav.id = TABBAR_ID;
        nav.className = 'atv-mobile-tabbar';
        nav.setAttribute('aria-label', 'Primary Navigation');

        const tabs = [
            { key: 'home', icon: 'home', label: 'Home', hash: '#/home' },
            { key: 'discover', icon: 'explore', label: 'Discover', hash: '#/seerr' },
            { key: 'party', icon: 'groups', label: 'Party', hash: '#/bettergroup', dot: true },
            { key: 'search', icon: 'search', label: 'Search', hash: '#/search' },
            { key: 'menu', icon: 'menu', label: 'Menu', action: 'menu' }
        ];

        tabs.forEach((t) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'atv-mobile-tab';
            btn.dataset.atvTab = t.key;
            btn.setAttribute('aria-label', t.label);

            const ic = document.createElement('span');
            ic.className = 'material-icons';
            ic.setAttribute('aria-hidden', 'true');
            ic.textContent = t.icon;
            btn.appendChild(ic);

            const lbl = document.createElement('span');
            lbl.textContent = t.label;
            btn.appendChild(lbl);

            if (t.dot) {
                const dot = document.createElement('span');
                dot.className = 'atv-mobile-tab-dot';
                dot.setAttribute('aria-hidden', 'true');
                btn.appendChild(dot);
            }

            btn.addEventListener('click', () => {
                if (t.action === 'menu') {
                    const drawerBtn = document.querySelector('.skinHeader .mainDrawerButton, .MuiAppBar-root button[aria-label*="Menu" i]');
                    if (drawerBtn) drawerBtn.click();
                } else if (t.hash) {
                    if (location.hash !== t.hash) {
                        location.hash = t.hash;
                    } else {
                        const page = document.querySelector('.page:not(.hide)');
                        if (page) page.scrollTo({ top: 0, behavior: 'smooth' });
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                    }
                }
            });

            nav.appendChild(btn);
        });

        document.body.appendChild(nav);
        tabBarEl = nav;
        return nav;
    }

    function syncMobileTabBar() {
        const isMobile = HTML.classList.contains('layout-mobile');
        const enabled = config.enableMobileTabBar !== false && config.enableTheme !== false;
        if (!isMobile || !enabled || !isAuthenticated()) {
            if (tabBarEl) tabBarEl.style.display = 'none';
            return;
        }

        const nav = ensureMobileTabBar();
        nav.style.display = '';
        const activeKey = getActiveRouteKey();
        const inRoom = !!document.querySelector('.bg-headerButton.bg-in-room');

        nav.querySelectorAll('.atv-mobile-tab').forEach((btn) => {
            const key = btn.dataset.atvTab;
            btn.classList.toggle('is-active', key === activeKey);
            if (key === 'party') {
                btn.classList.toggle('has-dot', inRoom);
            }
        });
    }

    // ------------------------------------------------------------------
    // 4. TV Spatial Focus Visibility Helper inside Custom Extensions
    // ------------------------------------------------------------------
    function installTvFocusHelper() {
        document.addEventListener('focusin', (ev) => {
            if (!HTML.classList.contains('layout-tv')) return;
            const target = ev.target;
            if (!(target instanceof Element)) return;
            if (!target.closest('.bg-page, .sb-modal, .sb-requests, .sb-hub-tabs')) return;

            const reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
            try {
                target.scrollIntoView({
                    block: 'nearest',
                    inline: 'nearest',
                    behavior: reducedMotion ? 'auto' : 'smooth'
                });
            } catch {
                target.scrollIntoView();
            }
        }, true);
    }

    // ------------------------------------------------------------------
    // Boot
    // ------------------------------------------------------------------
    function tagLibraryHubSection() {
        document.querySelectorAll('.homeSectionsContainer > .verticalSection').forEach((sec) => {
            const hasCollectionCard = !!sec.querySelector(
                '[data-type="CollectionFolder"], a[href*="topParentId="], .smallBackdropCard[data-isfolder="true"]'
            );
            sec.classList.toggle('atv-library-hub', hasCollectionCard);
        });
    }

    function onRouteOrViewChange() {
        scheduleViewportUpdate();
        syncNavbarActiveLink();
        syncMobileTabBar();
        tagLibraryHubSection();
        scheduleAnchor();
    }

    function init() {
        applyConfigClasses();
        installCascadeAnchor();
        installTvFocusHelper();
        updateViewportState();
        syncNavbarActiveLink();
        syncMobileTabBar();
        tagLibraryHubSection();
        loadServerConfig();

        window.addEventListener('scroll', scheduleViewportUpdate, { passive: true });
        document.addEventListener('scroll', scheduleViewportUpdate, { capture: true, passive: true });
        window.addEventListener('hashchange', () => setTimeout(onRouteOrViewChange, 60));
        document.addEventListener('viewshow', () => setTimeout(onRouteOrViewChange, 60));

        // Watch <html class="..."> changes so dynamic layout switches update mobile tab bar immediately
        new MutationObserver(() => {
            syncMobileTabBar();
        }).observe(HTML, { attributes: true, attributeFilter: ['class'] });

        setInterval(() => {
            updateViewportState();
            syncNavbarActiveLink();
            syncMobileTabBar();
            tagLibraryHubSection();
        }, 1500);
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
