const DEFAULT_FONT_FAMILY = "Noto Nastaliq Urdu";

let extensionSettings = {
    globalEnable: true,
    fontFamily: DEFAULT_FONT_FAMILY,
    fontSize: 20,
    isSiteEnabled: true
};

let isWokenUp = false;

const KEYBOARD_KEYWORDS = ['keypad', 'virtual keyboard', 'virtual-keyboard', 'onscreen keyboard', 'vk_', 'simple-keyboard', 'hg-theme'];
const KEYBOARD_FALSE_POSITIVES = ['keyboard-focused', 'keyboard-focus'];

const IGNORED_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'CODE', 'PRE', 'IFRAME', 'SVG', 'VIDEO', 'CANVAS', 'OBJECT', 'EMBED', 'BR', 'HR', 'HEAD', 'META', 'LINK']);
const CODE_CONTAINER_SELECTOR = 'pre, code, kbd, samp, textarea, input, [class*="code"], [data-language], [data-testid*="code"]';
const URDU_TEXT_BLOCK_SELECTOR = 'p, li, blockquote, h1, h2, h3, h4, h5, h6, td, th, figcaption';
const URDU_MESSAGE_FALLBACK_SELECTOR = '[data-message-author-role], .text-message, [data-testid="tweetText"]';
const URDU_CONTAINER_SELECTOR = `${URDU_TEXT_BLOCK_SELECTOR}, ${URDU_MESSAGE_FALLBACK_SELECTOR}`;
const BROAD_URDU_WRAPPER_SELECTOR = '.markdown, .prose, [data-testid^="conversation-turn"]';

function safeLower(value) {
    return String(value ?? '').toLowerCase();
}

function safeClassName(node) {
    if (!node) return '';
    const className = node.className;
    if (typeof className === 'string') return className.toLowerCase();
    if (className && typeof className === 'object') {
        return safeLower(className.baseVal || className.animVal || '');
    }
    return safeLower(className);
}

function isCodeLikeElement(node) {
    return Boolean(node && node.nodeType === Node.ELEMENT_NODE && node.matches && node.matches(CODE_CONTAINER_SELECTOR));
}

function isProtectedElement(node) {
    if (!node || node.nodeType !== Node.ELEMENT_NODE) return true;
    if (IGNORED_TAGS.has(node.tagName)) return true;
    if (isCodeLikeElement(node) || node.closest('bdi.urdu-inline-quote')) return true;
    if (['INPUT', 'TEXTAREA', 'BUTTON', 'SELECT', 'OPTION'].includes(node.tagName)) return true;
    if (node.isContentEditable || (node.getAttribute && node.getAttribute('contenteditable') === 'true')) {
        return true;
    }
    if (node.classList && node.classList.contains('urdu-nastaleeq')) return true;

    let parent = node.parentElement;
    let levels = 0;
    while (parent && levels < 4 && parent !== document.body) {
        if (IGNORED_TAGS.has(parent.tagName) || isCodeLikeElement(parent)) return true;
        const id = safeLower(parent.id);
        const cls = safeClassName(parent);
        const safeCls = KEYBOARD_FALSE_POSITIVES.reduce((value, token) => value.replaceAll(token, ''), cls);
        for (const keyword of KEYBOARD_KEYWORDS) {
            if (id.includes(keyword) || safeCls.includes(keyword)) return true;
        }
        if (parent.isContentEditable || (parent.getAttribute && parent.getAttribute('contenteditable') === 'true')) {
            return true;
        }
        parent = parent.parentElement;
        levels++;
    }
    return false;
}

function wakeUp() {
    if (isWokenUp) return;
    isWokenUp = true;

    const baseUrl = chrome.runtime.getURL('');
    const fontFaces = `
        @font-face {
            font-family: 'Noto Nastaliq Urdu';
            font-style: normal;
            font-weight: 400;
            font-display: swap;
            src: url('${baseUrl}fonts/NotoNastaliqUrdu-Regular.woff2') format('woff2');
            unicode-range: U+0600-06FF, U+FB50-FDFF, U+FE70-FEFF;
        }
        @font-face {
            font-family: 'Noto Nastaliq Urdu';
            font-style: normal;
            font-weight: 700;
            font-display: swap;
            src: url('${baseUrl}fonts/NotoNastaliqUrdu-Bold.woff2') format('woff2');
            unicode-range: U+0600-06FF, U+FB50-FDFF, U+FE70-FEFF;
        }
        @font-face {
            font-family: 'Gulzar';
            font-display: swap;
            src: url('${baseUrl}fonts/Gulzar-Regular.woff2') format('woff2');
            unicode-range: U+0600-06FF, U+FB50-FDFF, U+FE70-FEFF;
        }
    `;

    const styleEl = document.createElement('style');
    styleEl.id = 'urdu-nastaleeq-core-v2';
    styleEl.textContent = fontFaces;
    (document.head || document.documentElement).appendChild(styleEl);
}

const phraseRegex = /([\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF\u200C\u200F\u064B-\u065F\u06D6-\u06ED\s\d،؛؟۔'"\u2019\u201C\u201D]+)/g;

function isUrduContainerElement(el) {
    if (!el || !el.matches || !el.matches(URDU_CONTAINER_SELECTOR)) return false;
    if (isCodeLikeElement(el) || (el.closest && el.closest(CODE_CONTAINER_SELECTOR))) return false;

    // Prefer real text blocks. Message-level fallback is only for plain message
    // bubbles that do not contain rich markdown/code. Otherwise a whole ChatGPT
    // response gets one giant Nastaleeq blanket and JSON/HTML snippets get
    // dressed up as poetry. Charming, but wrong.
    if (el.matches(URDU_TEXT_BLOCK_SELECTOR)) return true;
    if (el.matches(URDU_MESSAGE_FALLBACK_SELECTOR)) {
        return !el.querySelector('p, li, blockquote, h1, h2, h3, h4, h5, h6, pre, code, table');
    }
    return false;
}

function findUrduContainer(textNode) {
    let el = textNode && textNode.parentElement;
    while (el && el !== document.body) {
        if (isProtectedElement(el)) return null;
        if (isUrduContainerElement(el)) {
            return el;
        }
        el = el.parentElement;
    }
    return textNode ? textNode.parentElement : null;
}

function shouldUseRtlLayout(text) {
    // Isolated inline quotations have their own direction and must not flip
    // the English paragraph that contains them.
    text = text?.replace(/[\u2066-\u2068][^\u2066-\u2069]*\u2069/gu, '');
    if (!text || !/[\u0600-\u06FF]/.test(text)) return false;

    const rtlChars = (text.match(/[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/g) || []).length;
    const latinChars = (text.match(/[A-Za-z]/g) || []).length;
    const firstStrong = text.match(/[\u0600-\u06FFA-Za-z]/);

    return rtlChars >= 3 && (
        (firstStrong && /[\u0600-\u06FF]/.test(firstStrong[0])) ||
        rtlChars >= latinChars * 0.25
    );
}

function unwrapUrduSpans(container) {
    if (!container || !container.querySelectorAll) return;
    const spans = container.querySelectorAll('span.urdu-nastaleeq');
    if (!spans.length) return;
    spans.forEach(span => {
        span.replaceWith(document.createTextNode(span.textContent || ''));
    });
    container.normalize();
}

function markUrduContainer(textNode) {
    const container = findUrduContainer(textNode);
    if (container && container.classList) {
        container.classList.add('urdu-nastaleeq-block');
        if (isUrduContainerElement(container)) {
            unwrapUrduSpans(container);
        }
        const text = outerText(container);
        container.classList.toggle('urdu-nastaleeq-rtl', shouldUseRtlLayout(text));
    }
    return container;
}

const QUOTES = /“([^”\n]+)”|«([^»\n]+)»|"([^"\n]+)"|‘([^’\n]+)’/gu;
const anchors = new WeakMap();
const generated = new WeakSet();

function removeOldQuoteParts(node) {
    const previous = anchors.get(node);
    if (!previous) return;
    for (const child of previous.parts) {
        if (child.parentNode === previous.parent) child.remove();
    }
    anchors.delete(node);
}

function formatQuotes(node) {
    const previous = anchors.get(node);
    if (previous) {
        if (node.data === previous.prefix) return;
        removeOldQuoteParts(node);
    }

    const text = node.data;
    const matches = [];
    for (const match of text.matchAll(QUOTES)) {
        const original = match[0];
        // The README already uses a Unicode RTL isolate so it also works
        // without any extension. The wrapper makes that isolate wrap as a unit.
        const inner = (match[1] ?? match[2] ?? match[3] ?? match[4])
            .replace(/^\u2067([^\u2066-\u2069]*)\u2069$/u, '$1');
        if (/[\u202A-\u202E\u2066-\u2069]/u.test(inner)) continue;
        const firstLetter = inner.match(/\p{Letter}/u)?.[0];
        if (!firstLetter || !/\p{Script=Arabic}/u.test(firstLetter)) continue;
        const end = match.index + original.length;
        if (!/\p{Script=Latin}/u.test(text.slice(0, match.index) + text.slice(end))) continue;
        matches.push({start:match.index, end, quote:original[0] + inner + original.at(-1)});
    }
    if (!matches.length) return;

    const prefix = text.slice(0, matches[0].start);
    const parts = [];
    const parent = node.parentNode;
    const fragment = document.createDocumentFragment();
    const add = part => {
        generated.add(part);
        parts.push(part);
        fragment.appendChild(part);
    };
    let cursor = matches[0].start;
    for (const {start, end, quote} of matches) {
        if (start > cursor) add(document.createTextNode(text.slice(cursor, start)));
        const isolate = document.createElement('bdi');
        isolate.dir = 'rtl';
        isolate.className = 'urdu-inline-quote';
        isolate.textContent = quote;
        add(isolate);
        cursor = end;
    }
    if (cursor < text.length) add(document.createTextNode(text.slice(cursor)));

    // Keep the page's original Text node anchored. If a live UI updates
    // or removes it, the observer drops our generated siblings first.
    anchors.set(node, {prefix, parent, parts, original:text});
    node.data = prefix;
    parent.insertBefore(fragment, node.nextSibling);
    return true;
}

function restoreInlineUrduQuotes() {
    if (!document.body) return;
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) if (anchors.has(walker.currentNode)) nodes.push(walker.currentNode);
    for (const node of nodes) {
        const previous = anchors.get(node);
        if (node.data === previous.prefix) node.data = previous.original;
        removeOldQuoteParts(node);
    }
}

function outerText(element) {
    if (!element.querySelector('bdi.urdu-inline-quote')) return element.innerText || element.textContent || '';
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    const parts = [];
    while (walker.nextNode()) {
        const node = walker.currentNode;
        if (!node.parentElement?.closest('bdi.urdu-inline-quote')) parts.push(node.data);
    }
    return parts.join('');
}

function applyNastaleeq(node) {
    if (!node) return;
    if (!extensionSettings.globalEnable || !extensionSettings.isSiteEnabled) return;

    if (node.nodeType === Node.TEXT_NODE) {
        if (generated.has(node)) return;
        const previous = anchors.get(node);
        if (previous && node.data !== previous.prefix) removeOldQuoteParts(node);
        const text = node.textContent;
        if (!text || !/[\u0600-\u06FF]/.test(text)) return;

        const parent = node.parentElement;
        if (!parent || isProtectedElement(parent)) return;

        const wrapped = !parent.closest('bdi') && formatQuotes(node);
        wakeUp();
        const container = markUrduContainer(node);
        if (wrapped) return;

        // If this Urdu text is already inside a paragraph/list/message container,
        // style the container instead of splitting mixed Urdu/English text into
        // many bidi-isolated spans. Splitting is what flips lines like
        // "میں UK Global Talent visa کا موجودہ پروسیس". The browser's bidi
        // algorithm handles the mixed sentence correctly when the paragraph
        // remains one text flow. Obviously.
        if (isUrduContainerElement(container) || /[\u2066-\u2069]/u.test(text)) return;

        let match;
        let lastIndex = 0;
        let hasValidMatch = false;
        const fragment = document.createDocumentFragment();

        phraseRegex.lastIndex = 0;
        while ((match = phraseRegex.exec(text)) !== null) {
            let matchedText = match[0];
            if (!/[\u0600-\u06FF]/.test(matchedText)) continue;

            hasValidMatch = true;
            wakeUp();

            if (match.index > lastIndex) {
                fragment.appendChild(document.createTextNode(text.substring(lastIndex, match.index)));
            }

            const span = document.createElement('span');
            span.className = 'urdu-nastaleeq';
            span.textContent = matchedText;
            fragment.appendChild(span);
            lastIndex = phraseRegex.lastIndex;
        }

        if (hasValidMatch) {
            if (lastIndex < text.length) {
                fragment.appendChild(document.createTextNode(text.substring(lastIndex)));
            }
            try {
                node.parentNode.replaceChild(fragment, node);
            } catch (e) { }
        }
    } else if (node.nodeType === Node.ELEMENT_NODE) {
        if (isProtectedElement(node)) return;

        if (isUrduContainerElement(node) && /[\u0600-\u06FF]/.test(node.textContent || '')) {
            node.classList.add('urdu-nastaleeq-block');
            unwrapUrduSpans(node);
            node.classList.toggle('urdu-nastaleeq-rtl', shouldUseRtlLayout(outerText(node)));
            // Keep walking. ChatGPT often puts a whole .markdown div around many
            // paragraphs; marking only that ancestor can be beaten by later site
            // styles. Mark the actual p/li/heading children too. Modern web DOMs:
            // a lovingly nested bureaucracy.
        }

        const children = Array.from(node.childNodes);
        const count = children.length;
        if (count > 0) {
            const timeout = count > 40 ? { timeout: 1000 } : undefined;
            const callback = () => {
                for (let i = 0; i < count; i++) applyNastaleeq(children[i]);
            };
            if (typeof window.requestIdleCallback === 'function') {
                window.requestIdleCallback(callback, timeout);
            } else {
                callback();
            }
        }
    }
}

function handleInputDetection(e) {
    const target = e.target;
    if (!target) return;
    const value = target.value || target.innerText || "";
    const hasUrdu = /[\u0600-\u06FF]/.test(value);

    if (hasUrdu) {
        if (!target.classList.contains('urdu-typing-detected')) {
            target.classList.add('urdu-typing-detected');
            wakeUp();
        }
    } else {
        target.classList.remove('urdu-typing-detected');
    }
}

let lastAppliedStyles = "";

function updateStyles() {
    let styleEl = document.getElementById('urdu-font-size-style-v2');
    if (!styleEl) {
        styleEl = document.createElement('style');
        styleEl.id = 'urdu-font-size-style-v2';
        (document.head || document.documentElement).appendChild(styleEl);
    }

    if (!extensionSettings.globalEnable || !extensionSettings.isSiteEnabled) {
        styleEl.textContent = "";
        lastAppliedStyles = "";
        restoreInlineUrduQuotes();
        return;
    }

    const { fontSize, fontFamily } = extensionSettings;
    const selectedFont = fontFamily === 'Tahoma, Arial' || fontFamily === 'serif' ? fontFamily : JSON.stringify(fontFamily);
    const appliedFontSize = fontSize + 'px';
    const appliedLineHeight = '1.8';

    const styles = `
        .urdu-nastaleeq-block,
        .urdu-nastaleeq-block *:not(input):not(textarea):not(button):not(select):not(option):not(code):not(pre) {
            font-size: ${appliedFontSize} !important;
            line-height: ${appliedLineHeight} !important;
            font-family: ${selectedFont}, "Noto Nastaliq Urdu", serif !important;
            font-feature-settings: "kern" 1, "liga" 1, "clig" 1, "calt" 1, "ccmp" 1, "locl" 1 !important;
            font-style: normal !important;
            text-rendering: optimizeLegibility !important;
            color: inherit !important;
        }

        bdi.urdu-inline-quote {
            display: inline-block !important;
            max-inline-size: 100% !important;
            vertical-align: baseline !important;
            white-space: normal !important;
            overflow-wrap: anywhere !important;
            direction: rtl !important;
            unicode-bidi: isolate !important;
            text-align: right !important;
        }

        .urdu-nastaleeq-rtl {
            direction: rtl !important;
            text-align: right !important;
            unicode-bidi: plaintext !important;
        }

        span.urdu-nastaleeq {
            font-size: ${appliedFontSize} !important;
            line-height: ${appliedLineHeight} !important;
            font-family: ${selectedFont}, "Noto Nastaliq Urdu", serif !important;
            font-feature-settings: "kern" 1, "liga" 1, "clig" 1, "calt" 1, "ccmp" 1, "locl" 1 !important;
            display: inline !important;
            direction: inherit !important;
            unicode-bidi: normal !important;
            font-style: normal !important;
            text-rendering: optimizeLegibility !important;
            color: inherit !important;
        }

        /* ChatGPT / AI site overrides */
        [data-testid="conversation"] .urdu-nastaleeq-block,
        [data-testid="message-content"] .urdu-nastaleeq-block,
        [data-message-author-role].urdu-nastaleeq-block,
        [data-message-author-role] .urdu-nastaleeq-block,
        .prose.urdu-nastaleeq-block,
        .prose .urdu-nastaleeq-block,
        .markdown-body .urdu-nastaleeq-block,
        .text-prose .urdu-nastaleeq-block,
        .markdown.urdu-nastaleeq-block,
        .markdown .urdu-nastaleeq-block,
        [data-testid="conversation"] span.urdu-nastaleeq,
        [data-testid="message-content"] span.urdu-nastaleeq,
        [data-message-author-role] span.urdu-nastaleeq,
        .prose span.urdu-nastaleeq,
        .markdown-body span.urdu-nastaleeq,
        .text-prose span.urdu-nastaleeq,
        .markdown span.urdu-nastaleeq,
        span.urdu-nastaleeq {
            font-family: ${selectedFont}, "Noto Nastaliq Urdu", serif !important;
            font-size: ${appliedFontSize} !important;
            line-height: 1.8 !important;
        }

        .urdu-nastaleeq-block pre,
        .urdu-nastaleeq-block code,
        .urdu-nastaleeq-block kbd,
        .urdu-nastaleeq-block samp,
        .urdu-nastaleeq-block pre *,
        .urdu-nastaleeq-block code * {
            font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace !important;
            font-size: inherit !important;
            line-height: inherit !important;
            direction: ltr !important;
            text-align: left !important;
            unicode-bidi: normal !important;
        }

        .urdu-typing-detected, .urdu-typing-detected * {
            font-family: ${selectedFont}, "Noto Nastaliq Urdu", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif !important;
            font-feature-settings: "kern" 1, "liga" 1, "clig" 1, "calt" 1, "ccmp" 1, "locl" 1 !important;
            line-height: 1.5 !important;
            padding-bottom: 2px !important;
            overflow-y: visible !important;
            direction: rtl !important;
        }

        h1, h2, h3, h4, h5, h6 {
            overflow: visible !important;
        }
    `;

    if (styles !== lastAppliedStyles) {
        styleEl.textContent = styles;
        lastAppliedStyles = styles;
    }

    markExistingUrduBlocks(document.body);
    applyNastaleeq(document.body);
}

function markExistingUrduBlocks(root = document.body) {
    if (!root || !root.querySelectorAll) return;

    root.querySelectorAll(BROAD_URDU_WRAPPER_SELECTOR).forEach(el => {
        el.classList.remove('urdu-nastaleeq-block', 'urdu-nastaleeq-rtl');
    });

    root.querySelectorAll(URDU_CONTAINER_SELECTOR).forEach(el => {
        if (!isUrduContainerElement(el) || isProtectedElement(el)) return;
        const text = el.innerText || el.textContent || '';
        if (!/[\u0600-\u06FF]/.test(text)) return;
        el.classList.add('urdu-nastaleeq-block');
        unwrapUrduSpans(el);
        el.classList.toggle('urdu-nastaleeq-rtl', shouldUseRtlLayout(outerText(el)));
    });
}

function scheduleFullRescan() {
    [250, 1000, 2500, 5000].forEach(delay => {
        setTimeout(() => {
            if (document.body && extensionSettings.globalEnable && extensionSettings.isSiteEnabled) {
                markExistingUrduBlocks(document.body);
                applyNastaleeq(document.body);
            }
        }, delay);
    });
}

let lastSeenUrl = location.href;
setInterval(() => {
    if (location.href !== lastSeenUrl) {
        lastSeenUrl = location.href;
        scheduleFullRescan();
    }
}, 1500);

function init() {
    const host = window.location.hostname;
    chrome.storage.sync.get(['globalEnable', 'siteSettings', 'fontSize', 'fontFamily'], (result) => {
        extensionSettings = {
            globalEnable: result.globalEnable !== false,
            fontFamily: result.fontFamily || DEFAULT_FONT_FAMILY,
            fontSize: result.fontSize || 20,
            isSiteEnabled: result.siteSettings?.[host] !== false
        };

        if (extensionSettings.globalEnable && extensionSettings.isSiteEnabled) {
            updateStyles();
            scheduleFullRescan();
            document.addEventListener('input', handleInputDetection, true);
        }
    });
}

init();

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === "updateSettings") {
        extensionSettings = request.settings;
        extensionSettings.isSiteEnabled = request.isSiteEnabled;
        updateStyles();
        scheduleFullRescan();
    }
});

// ============================
// SHADOW DOM OBSERVER (v2 key fix)
// ============================
function observeShadowDOM(root) {
    const shadowObserver = new MutationObserver((mutations) => {
        for (const mutation of mutations) {
            if (mutation.type === 'characterData') {
                applyNastaleeq(mutation.target);
                continue;
            }

            for (const removed of mutation.removedNodes) {
                const previous = anchors.get(removed);
                if (previous && removed.parentNode !== previous.parent) removeOldQuoteParts(removed);
            }
            for (const addedNode of mutation.addedNodes) {
                if (addedNode.nodeType === Node.ELEMENT_NODE || addedNode.nodeType === Node.TEXT_NODE) {
                    applyNastaleeq(addedNode);
                }
                if (addedNode.nodeType === Node.ELEMENT_NODE && addedNode.shadowRoot) {
                    observeShadowDOM(addedNode.shadowRoot);
                }
            }
        }
    });

    shadowObserver.observe(root, { childList: true, characterData: true, subtree: true });
}

// ============================
// MUTATION OBSERVER (main + shadow)
// ============================
let mutationQueue = [];
let isProcessingMutations = false;
let throttleTimer = null;

function processQueue() {
    if (mutationQueue.length === 0) {
        isProcessingMutations = false;
        return;
    }
    const batch = mutationQueue.splice(0, 250);
    for (let i = 0; i < batch.length; i++) {
        applyNastaleeq(batch[i]);
    }
    if (mutationQueue.length > 0) {
        if (typeof window.requestIdleCallback === 'function') {
            window.requestIdleCallback(processQueue);
        } else {
            processQueue();
        }
    } else {
        isProcessingMutations = false;
    }
}

const observer = new MutationObserver((mutations) => {
    if (!extensionSettings.globalEnable || !extensionSettings.isSiteEnabled) return;

    for (const mutation of mutations) {
        if (mutation.type === 'characterData') {
            mutationQueue.push(mutation.target);
            continue;
        }

        for (const removed of mutation.removedNodes) {
            const previous = anchors.get(removed);
            if (previous && removed.parentNode !== previous.parent) removeOldQuoteParts(removed);
        }
        for (const node of mutation.addedNodes) {
            if (node.nodeType === Node.ELEMENT_NODE || node.nodeType === Node.TEXT_NODE) {
                mutationQueue.push(node);
            }
            // Watch for shadow roots being attached
            if (node.nodeType === Node.ELEMENT_NODE && node.shadowRoot) {
                observeShadowDOM(node.shadowRoot);
            }
        }
    }

    if (mutationQueue.length > 0 && !isProcessingMutations) {
        if (throttleTimer) clearTimeout(throttleTimer);
        throttleTimer = setTimeout(() => {
            isProcessingMutations = true;
            if (typeof window.requestIdleCallback === 'function') {
                window.requestIdleCallback(processQueue);
            } else {
                processQueue();
            }
        }, 100);
    }
});

function startObserver() {
    const body = document.body;
    if (body) {
        observer.observe(body, { childList: true, characterData: true, subtree: true });
        // Also observe any existing shadow roots
        body.querySelectorAll('*').forEach(el => {
            if (el.shadowRoot) {
                observeShadowDOM(el.shadowRoot);
            }
        });
        init();
    } else {
        document.addEventListener('DOMContentLoaded', startObserver);
    }
}

startObserver();
