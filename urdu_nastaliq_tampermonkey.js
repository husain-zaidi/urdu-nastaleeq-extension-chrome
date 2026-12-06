// ==UserScript==
// @name         Urdu Nastaliq
// @namespace    husain-urdu-nastaliq
// @version      1.2.1
// @description  Render Urdu in Noto Nastaliq and keep inline Urdu quotes readable when they wrap
// @match        *://*/*
// @run-at       document-start
// @updateURL    https://gist.githubusercontent.com/husain-zaidi/7a48586ebadb81edea7bea89ac45118e/raw/urdu_nastaliq_tampermonkey.js
// @downloadURL  https://gist.githubusercontent.com/husain-zaidi/7a48586ebadb81edea7bea89ac45118e/raw/urdu_nastaliq_tampermonkey.js
// ==/UserScript==

(function () {
    const URDU_RE = /[\u0600-\u06FF]/u;
    const QUOTES = /“([^”\n]+)”|«([^»\n]+)»|"([^"\n]+)"|‘([^’\n]+)’/gu;
    const PROTECTED = 'script, style, code, pre, input, textarea, button, select, option, kbd, samp, [contenteditable]:not([contenteditable=false])';
    const BLOCK = 'p, li, blockquote, h1, h2, h3, h4, h5, h6, td, th, figcaption, [data-message-author-role], .markdown, .prose';
    const anchors = new WeakMap();
    const generated = new WeakSet();

    function injectStyle() {
        if (document.getElementById('mobile-urdu-nastaliq-style')) return;
        const style = document.createElement('style');
        style.id = 'mobile-urdu-nastaliq-style';
        style.textContent = `
            @import url('https://fonts.googleapis.com/css2?family=Noto+Nastaliq+Urdu:wght@400;700&display=swap');

            .mobile-urdu-nastaliq,
            .mobile-urdu-nastaliq *:not(code):not(pre):not(input):not(textarea):not(button) {
                font-family: "Noto Nastaliq Urdu", serif !important;
                line-height: 2.15 !important;
                text-rendering: optimizeLegibility !important;
            }

            bdi.mobile-urdu-quote {
                display: inline-block !important;
                max-inline-size: 100% !important;
                vertical-align: baseline !important;
                white-space: normal !important;
                overflow-wrap: anywhere !important;
                direction: rtl !important;
                unicode-bidi: isolate !important;
                text-align: right !important;
            }
        `;
        (document.head || document.documentElement).appendChild(style);
    }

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
            isolate.className = 'mobile-urdu-quote';
            isolate.textContent = quote;
            add(isolate);
            cursor = end;
        }
        if (cursor < text.length) add(document.createTextNode(text.slice(cursor)));

        // Keep the page's original Text node anchored. If a live UI updates
        // or removes it, the observer drops our generated siblings first.
        anchors.set(node, {prefix, parent, parts});
        node.data = prefix;
        parent.insertBefore(fragment, node.nextSibling);
    }

    function markUrdu(root = document.body) {
        if (!root || ![Node.ELEMENT_NODE, Node.TEXT_NODE].includes(root.nodeType)) return;
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        const nodes = root.nodeType === Node.TEXT_NODE ? [root] : [];
        while (walker.nextNode()) nodes.push(walker.currentNode);

        for (const node of nodes) {
            if (generated.has(node) || !URDU_RE.test(node.data)) continue;
            const parent = node.parentElement;
            if (!parent || parent.closest(`${PROTECTED}, bdi, .mobile-urdu-quote`)) continue;
            (parent.closest(BLOCK) || parent).classList.add('mobile-urdu-nastaliq');
            formatQuotes(node);
        }
    }

    function start() {
        injectStyle();
        markUrdu();
        const observer = new MutationObserver(mutations => {
            for (const mutation of mutations) {
                if (mutation.type === 'characterData') {
                    const node = mutation.target;
                    const previous = anchors.get(node);
                    if (previous && node.data !== previous.prefix) removeOldQuoteParts(node);
                    markUrdu(node);
                    continue;
                }
                for (const node of mutation.removedNodes) {
                    const previous = anchors.get(node);
                    if (previous && node.parentNode !== previous.parent) removeOldQuoteParts(node);
                }
                for (const node of mutation.addedNodes) markUrdu(node);
            }
        });
        observer.observe(document.body, {childList:true, characterData:true, subtree:true});
        setTimeout(markUrdu, 1000);
        setTimeout(markUrdu, 3000);
    }

    if (document.body) start();
    else document.addEventListener('DOMContentLoaded', start, {once:true});
})();
