# Urdu Nastaliq for Chrome and Edge

Read Urdu in Nastaliq on the desktop web. This build adds right-to-left handling for Urdu paragraphs with mixed English text, including ChatGPT replies, while keeping code blocks in their normal layout.

**On mobile?** Use the [Urdu Nastaliq Tampermonkey userscript (raw script)](https://gist.githubusercontent.com/husain-zaidi/7a48586ebadb81edea7bea89ac45118e/raw/urdu_nastaliq_tampermonkey.js) in a browser that supports Tampermonkey or a compatible userscript manager. If importing by URL, copy the raw script link, not the Gist page URL. It changes the reading font to Noto Nastaliq Urdu and keeps inline Urdu quotes together when they fit on a full line, and wraps them right-to-left on narrower screens. The desktop extension keeps inline quotes together the same way, handles whole Urdu blocks, and adds toolbar settings. Tampermonkey uses a roomier 2.15 line height for Nastaliq.

## Install the desktop extension

1. Download this repository using **Code → Download ZIP**, then extract it.
2. Open `edge://extensions` in Edge or `chrome://extensions` in Chrome.
3. Turn on **Developer mode**, select **Load unpacked**, and choose the extracted folder that contains `manifest.json`.
4. Reload the page you want to read. Use the toolbar popup to change the font or size, or turn the extension off for a site.

Try it on BBC Urdu or on a ChatGPT reply with a phrase such as “⁧میں معلوم کر رہا ہوں کہ UK Global Talent visa کے لیے درخواست کیسے دی جاتی ہے۔⁩”. If you already use the userscript on desktop, disable it on that site so both tools are not styling the same text.

## Fonts and privacy

The desktop extension bundles Noto Nastaliq Urdu and Gulzar. Jameel Noori Nastaleeq is optional and uses a locally installed copy if present; otherwise it falls back to Noto. The desktop rendering code runs in your browser and loads its bundled fonts locally. The mobile userscript fetches Noto from Google Fonts.

## Credits and license

Based on [azibyaqoob/pak Urdu Nastaleeq](https://github.com/azibyaqoob/urdu-nastaleeq-extension-chrome). The extension code is [MIT-licensed](LICENSE). Bundled fonts are under the SIL Open Font License; see [Noto's license](fonts/OFL-Noto-Nastaliq-Urdu.txt) and [Gulzar's license](fonts/OFL-Gulzar.txt).
