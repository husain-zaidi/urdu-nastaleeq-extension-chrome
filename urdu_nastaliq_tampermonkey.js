// ==UserScript==
// @name         Urdu Nastaliq
// @namespace    husain-urdu-nastaliq
// @version      1.1.0
// @description  Render Urdu in Noto Nastaliq and preserve the order of inline Urdu quotes
// @match        *://*/*
// @run-at       document-start
// @updateURL    https://gist.githubusercontent.com/husain-zaidi/7a48586ebadb81edea7bea89ac45118e/raw/urdu_nastaliq_tampermonkey.js
// @downloadURL  https://gist.githubusercontent.com/husain-zaidi/7a48586ebadb81edea7bea89ac45118e/raw/urdu_nastaliq_tampermonkey.js
// ==/UserScript==

(function () {
    const URDU_RE = /[\u0600-\u06FF]/;

    // Direction controls are equivalent to an inline dir="rtl" isolate. Keep the
    // original Text node in place so streamed updates can replace it normally.
    function isolateInlineUrduQuotes(text) {
        if (!/[\u0600-\u06FF]/u.test(text)) return text;
        const quotes = /“([^”\n]+)”|«([^»\n]+)»|"([^"\n]+)"|‘([^’\n]+)’/gu;
        return text.replace(quotes, (quote, curly, guillemet, straight, single, offset) => {
            const inner = curly ?? guillemet ?? straight ?? single;
            if (/[\u202A-\u202E\u2066-\u2069]/u.test(inner)) return quote;
            // Require an Urdu/Arabic-script opening and surrounding Latin prose.
            // An Urdu paragraph and a Latin quote that only mentions Urdu stay as-is.
            const firstLetter = inner.match(/\p{Letter}/u)?.[0];
            if (!firstLetter || !/\p{Script=Arabic}/u.test(firstLetter)) return quote;
            const before = text.slice(0, offset);
            const after = text.slice(offset + quote.length);
            if (!/\p{Script=Latin}/u.test(before + after)) return quote;
            return quote[0] + '\u2067' + inner + '\u2069' + quote.at(-1);
        });
    }

    function injectStyle() {
    if (document.getElementById("mobile-urdu-nastaliq-style")) return;

    const style = document.createElement("style");
    style.id = "mobile-urdu-nastaliq-style";
    style.textContent = `
        @import url('https://fonts.googleapis.com/css2?family=Noto+Nastaliq+Urdu:wght@400;700&display=swap');

        .mobile-urdu-nastaliq,
        .mobile-urdu-nastaliq *:not(code):not(pre):not(input):not(textarea):not(button) {
        font-family: "Noto Nastaliq Urdu", serif !important;
        line-height: 1.8 !important;
        text-rendering: optimizeLegibility !important;
        }
    `;

    document.documentElement.appendChild(style);
    }

    function markUrdu(root = document.body) {
    if (!root) return;

    const walker = document.createTreeWalker(
        root,
        NodeFilter.SHOW_TEXT,
        {
        acceptNode(node) {
            if (!URDU_RE.test(node.textContent || "")) {
            return NodeFilter.FILTER_REJECT;
            }

            const parent = node.parentElement;
            if (!parent) return NodeFilter.FILTER_REJECT;

            if (
            parent.closest(
                "script, style, code, pre, input, textarea, button, select, option, kbd, samp, [contenteditable]:not([contenteditable=false])"
            )
            ) {
            return NodeFilter.FILTER_REJECT;
            }

            return NodeFilter.FILTER_ACCEPT;
        },
        }
    );

    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);

    for (const node of nodes) {
        const isolated = isolateInlineUrduQuotes(node.data);
        if (isolated !== node.data) node.data = isolated;
        const parent = node.parentElement;
        const block =
        parent.closest(
            'p, li, blockquote, h1, h2, h3, h4, h5, h6, [data-message-author-role], .markdown, .prose'
        ) || parent;

        block.classList.add("mobile-urdu-nastaliq");
    }
    }

    function start() {
    injectStyle();
    markUrdu();

    const observer = new MutationObserver((mutations) => {
        for (const mutation of mutations) {
        if (mutation.type === "characterData") {
            markUrdu(mutation.target.parentElement || document.body);
        }

        for (const node of mutation.addedNodes) {
            if (node.nodeType === Node.ELEMENT_NODE) {
            markUrdu(node);
            } else if (node.nodeType === Node.TEXT_NODE) {
            markUrdu(node.parentElement || document.body);
            }
        }
        }
    });

    observer.observe(document.body, {
        childList: true,
        characterData: true,
        subtree: true,
    });

    setTimeout(markUrdu, 1000);
    setTimeout(markUrdu, 3000);
    }

    if (document.body) start();
    else document.addEventListener("DOMContentLoaded", start);
})();
