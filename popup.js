const globalEnable = document.getElementById('globalEnable');
const siteEnable = document.getElementById('siteEnable');
const fontSelect = document.getElementById('fontSelect');
const fontSizeInput = document.getElementById('fontSize');
const sizeVal = document.getElementById('sizeVal');
const resetBtn = document.getElementById('resetBtn');

let currentHost = "";

// Get current tab info
chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    if (tabs[0] && tabs[0].url) {
        try {
            const url = new URL(tabs[0].url);
            currentHost = url.hostname;
        } catch (e) {
            console.error("Invalid URL", tabs[0].url);
        }
    }

    chrome.storage.sync.get(['globalEnable', 'siteSettings', 'fontSize', 'fontFamily'], (result) => {
        globalEnable.checked = result.globalEnable !== false;

        const siteSettings = result.siteSettings || {};
        siteEnable.checked = siteSettings[currentHost] !== false;

        // NEW SMART DEFAULTS: Noto Nastaliq + 20px if not set
        fontSelect.value = result.fontFamily || "Noto Nastaliq Urdu";
        fontSizeInput.value = result.fontSize || 20;
        sizeVal.textContent = (result.fontSize || 20) + "px";
    });
});

function saveSettings() {
    const settings = {
        globalEnable: globalEnable.checked,
        fontFamily: fontSelect.value,
        fontSize: fontSizeInput.value
    };

    chrome.storage.sync.get(['siteSettings'], (result) => {
        const siteSettings = result.siteSettings || {};
        siteSettings[currentHost] = siteEnable.checked;
        settings.siteSettings = siteSettings;

        // Force update active tab immediately so user feels the power
        chrome.storage.sync.set(settings, () => {
            chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
                if (tabs[0]) {
                    chrome.tabs.sendMessage(tabs[0].id, {
                        action: "updateSettings",
                        settings: settings,
                        isSiteEnabled: siteEnable.checked
                    }, () => {
                        // Silence errors if the content script isn't loaded (e.g. system pages)
                        if (chrome.runtime.lastError) { /* ignore */ }
                    });
                }
            });
        });
    });
}

// Event Listeners
globalEnable.addEventListener('change', saveSettings);
siteEnable.addEventListener('change', saveSettings);
fontSelect.addEventListener('change', saveSettings);
fontSizeInput.addEventListener('input', (e) => {
    sizeVal.textContent = e.target.value + "px";
    saveSettings();
});

resetBtn.addEventListener('click', () => {
    // Reset to the new smart defaults
    const defaultSettings = {
        globalEnable: true,
        fontFamily: "Noto Nastaliq Urdu",
        fontSize: 20
    };

    globalEnable.checked = defaultSettings.globalEnable;
    fontSelect.value = defaultSettings.fontFamily;
    fontSizeInput.value = defaultSettings.fontSize;
    sizeVal.textContent = defaultSettings.fontSize + "px";
    siteEnable.checked = true;

    saveSettings();
});
