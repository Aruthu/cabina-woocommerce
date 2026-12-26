=== Cabina — Virtual Try-On for WooCommerce ===
Contributors: actry
Tags: virtual try-on, try on, fitting room, size recommendation, woocommerce
Requires at least: 6.5
Requires Plugins: woocommerce
Tested up to: 7.2
Requires PHP: 7.4
Stable tag: 1.3.15
License: GPLv2 or later
License URI: https://www.gnu.org/licenses/gpl-2.0.html

AI virtual try-on for WooCommerce: shoppers see your clothes on their own photo and get their size from your size chart. Free plan.

== Description ==

Cabina is an AI virtual try-on and size recommendation plugin for WooCommerce. It adds a "Try it on" button to your product pages and turns your store into a virtual fitting room: shoppers see your garment on their own body before they buy, and get the size to order from your own size chart.

With the virtual try-on, your customers can:

* **Try on your garments virtually** using their own photo, or on one of 50 preset models
* **See themselves wearing the garment** in a photorealistic AI-generated image
* **Try up to three garments together** — a full outfit in one image
* **Get a size recommendation** based on their measurements and on your size chart, with a fit preference (fitted, regular, relaxed) that the shopper chooses before the try-on: fitted is one size down, relaxed one size up
* **Rotate and zoom** to see every detail

**Zero code required.** Install, paste your API key, and the virtual try-on button appears automatically on your WooCommerce product pages.

= Virtual try-on and size recommendation, together =

The virtual try-on shows how the garment looks on the shopper; the size recommendation tells them which size to order. Cabina reads the size chart you enter in the Cabina Dashboard, in centimetres, and compares it with the shopper's measurements: a customer who is between two sizes gets the answer before adding to cart, and a measurement up to 2 cm outside a size still counts as inside it. The size recommendation also works without a photo, from height and weight.

= How it works =

1. **Sign up on Cabina** — Create a free account at https://cabina.io
2. **Generate your API key** — In the Cabina Dashboard → Installation → Your API key. It is shown only once: copy it right away
3. **Install this plugin** — From the WordPress Plugin Directory or by uploading the ZIP
4. **Paste your API key** — In Settings → Cabina
5. **Authorise your store address** — In the Cabina Dashboard → Widget & Branding → Authorised domains (Settings → Cabina shows the exact address to add)
6. **Done!** — The widget appears on your WooCommerce product pages

= Why Cabina =

* **Increase conversion** — Customers who try on virtually buy more
* **Reduce returns** — Size recommendations cut returns caused by wrong sizes
* **Nothing for shoppers to install** — The virtual fitting room runs directly in the customer's browser, mobile included
* **Free plan** — Start free, with no credit card; then buy extra try-ons when you need them ($0.29 each, at least 18 per purchase, no subscription, they never expire) or choose a monthly plan
* **7 languages** — The widget speaks Italian, English, French, Spanish, German, Brazilian Portuguese and Indonesian
* **No external code** — The widget script ships inside the plugin and is served from your own site; the try-on, the widget configuration, its translations and the model photos come from Cabina's API
* **Privacy and consent** — Nothing leaves the customer's device without explicit, revocable consent. With consent, the photo is sent to external AI providers to estimate measurements and generate the try-on image; the estimated measurements are not stored, and the generated image is kept for at most 7 days

= Privacy and security =

The customer's photo is sent to external processing providers only after explicit and revocable consent: one service estimates body measurements from the photo for the size recommendation (the numbers are shown to the customer, can be corrected, and are not stored on our servers), another generates the try-on image. Customers who prefer not to send their own photo can try the garment on one of Cabina's models. The resulting image is stored in a private archive for at most 7 days and then removed. Full details in Cabina's privacy policy.

== External Services ==

This plugin connects your store to Cabina, a third-party service operated by Cabina (https://cabina.io). It is required for the virtual try-on functionality: without it the plugin does nothing.

* The widget script itself is bundled with the plugin (`assets/widget.iife.js`, unminified) and served from your own site. No code is loaded from Cabina's servers.
* On product pages the widget requests from the Cabina API (`https://www.cabina.io`) the store's widget configuration, its translations (JSON) and the photos of Cabina's models, using the store's API key.
* When a customer uses the widget, it sends to the Cabina API (`https://www.cabina.io`) the store's API key, the product page URL and the product image URL, plus the data needed to run the try-on. The customer's photo is uploaded only after their explicit, revocable consent, and is used to estimate body measurements for the size recommendation and to generate the try-on image; both happen on external AI providers listed in Cabina's privacy policy.
* **Order statistics (optional, off by default).** Only if you enter your Cabina Admin API key and check "Order statistics" in Settings → Cabina, the plugin sends to the Cabina API (`https://www.cabina.io/api/v1/orders`), when an order becomes processing, on hold or completed and when it is refunded: your site address, the order ID, the line item IDs, their quantity and line total (after discounts, before tax), the order currency and date, and the ID of the try-on made in the widget (a random code, only for garments that were tried on). No customer data is sent: no names, emails, addresses, phone numbers or IP addresses. Checking or unchecking the box, and uninstalling the plugin, also notifies Cabina. The data is used to show your store's order and refund statistics, with and without a try-on, in the Cabina Dashboard.

Service provided by Cabina — [Privacy policy](https://cabina.io/privacy) · [Terms of service](https://cabina.io/termini)

== Source code ==

`assets/widget.iife.js` is compiled (TypeScript, bundled with Vite, not minified). Its full source code, together with this plugin, is public:

https://github.com/Aruthu/cabina-woocommerce

To rebuild the file from source (Node.js 20 or later):

`npm install`
`npm run build:plugin`

The build writes `apps/plugins/woocommerce/assets/widget.iife.js`, byte-identical to the file shipped with the plugin.

== Installation ==

1. Upload the `cabina` folder to the `/wp-content/plugins/` directory, or install directly from the WordPress Plugin Directory
2. Activate the plugin from the WordPress 'Plugins' menu
3. Go to Settings → Cabina
4. Enter your Cabina API key (generate it in the Cabina Dashboard → Installation → Your API key)
5. Click "Save changes"
6. Visit a product page: the try-on button will appear automatically

== Frequently Asked Questions ==

= Is WooCommerce required? =

Yes. Cabina integrates with WooCommerce product page hooks. If WooCommerce is not active, the plugin shows a notice and the widget is not injected.

= Is the virtual try-on free? =

The plugin is free, and Cabina has a free plan you can start without a credit card. When you need more try-ons, you can buy extra try-ons at $0.29 each (at least 18 per purchase), with no subscription and no expiry, or choose a monthly plan. Prices are listed at https://cabina.io.

= Can I customize the widget's appearance? =

Yes! Log in to the Cabina Dashboard (https://www.cabina.io/dashboard): colors, button text and language are in Widget & Branding, and the garments customers can try on are in Garment Views.

= Do I need to update the plugin when new features are released? =

Yes. The widget ships inside the plugin, so new widget versions arrive as plugin updates through the regular WordPress update mechanism. Widget settings (colors, texts, categories) are managed in the Cabina Dashboard and do not require a plugin update.

= What happens if I uninstall the plugin? =

All settings (API keys included) are removed from the database. If order statistics were on, Cabina is told they are off. The try-on ID saved on order lines (a hidden `_cabina` field) stays in your orders, like any other order data.

= What are order statistics? =

An optional section of the Cabina Dashboard (Metrics → Orders and returns, on every plan): how many orders include a garment the shopper tried on, what they are worth and how many are refunded, compared with orders without a try-on. It is off until you add the Admin API key and check "Order statistics" in Settings → Cabina. WooCommerce does not record returns, so refunds are counted and the "size" return reason is not available.

= Does it work with any WooCommerce theme? =

Yes. The plugin uses standard WooCommerce hooks. If your theme does not support the primary hook, the widget is injected in a fallback position below the product description.

== Screenshots ==

1. The try-on button on a product page
2. Shoppers try garments on their own photo or on one of 50 preset models (8 shown, the others by age and body type)
3. The result, with a before/after slider and a size recommendation
4. The Cabina Dashboard, where you customize the widget

== Changelog ==

= 1.3.15 =

* Fixed: when the product photo is worn by a model, the try-on starts from that photo. Before, it could skip it and use another one from the gallery, such as the back view
* Fixed: the garment for sale is recognized more reliably in photos that also show other clothes, such as a top worn with trousers. The name in the product page address is used as a hint
* Fixed: "Choose M" now also appears when the size attribute is called "Dimensione", "Tamanho" or "Ukuran"

= 1.3.14 =

* Fixed: on products with several photos, the try-on now appears on the photo the shopper is looking at, and stays in view when they switch photo
* Fixed: on small screens the page scrolls back up to the try-on, which could stay hidden above the visible area
* Fixed: when the theme redraws the gallery or the purchase box, the try-on, "Add to cart" and the recommended size stay in place and keep working
* Fixed: after confirming the recommended size, the "selected" label no longer stays on if the shopper then picks another size on the page

= 1.3.13 =

* Photo consent updated: shoppers who upload a photo now also confirm that they have the right to use it and, if it shows a minor, that they are the parent or legal guardian
* Widget: a "Loading your photo…" message appears while the chosen photo is being prepared
* Widget: when the photo does not show a person, the shopper is told so and asked for another photo, instead of seeing a generic error
* Fixed: the WooCommerce gallery magnifier no longer covers the button that closes the try-on

= 1.3.12 =

* Widget: on phones, a "Take a photo with the self-timer" button. The shopper props the phone upright and steps back: the photo is taken automatically after 15 seconds, hands free
* Widget: on computers with a webcam, a "Take a photo with the webcam" button with the same countdown
* Widget: mirror effect. While the try-on is generated, the shopper sees their photo with the recommended size above it, then the result fades in over the photo in the same frame

= 1.3.11 =

* Widget: the "Browse other items" row (your Mix & Match catalog) now appears from the first try-on. It pauses while a try-on is running and says so when one fails
* Widget: after the shopper tries another item from that row, the add-to-cart button and the size of the page are hidden (they belong to the product on the page) and a "View this item" link opens the page of the item just tried
* Widget: the check that discards folded-garment photos also runs after the shopper changes color

= 1.3.10 =

* Widget: on phones, the try-on panel no longer spills past the right edge of the screen when an element of the store page is wider than the screen

= 1.3.9 =

* Widget: HEIC photos from phone cameras (Samsung, iPhone) that the browser cannot open are now converted to JPEG by Cabina, instead of showing "HEIC not supported". The photo is sent only after the shopper's consent and is not stored
* Widget: on Android, HEIC photos now appear in the photo picker (before, the picker hid them)

= 1.3.8 =

* Widget: until the shopper chooses a fit, a bold line above the three buttons asks them to choose one to start the try-on, and screen readers announce it on the buttons
* Widget: the line explaining how the fit changes the recommended size is now in bold

= 1.3.7 =

* Widget: shoppers now choose the fit (Fitted, Regular or Relaxed) before the try-on; nothing is preselected, and a line under the choice explains that it changes the recommended size
* Size recommendation: Fitted is always one size down and Relaxed one size up from the size given by the measurements (before, only near the boundary between two sizes)
* Size recommendation: a measurement up to 2 cm outside a size in your chart still counts as inside it, so the shopper gets one size instead of "between two sizes" (shoes excluded)

= 1.3.6 =

* Settings → Cabina: the link to the Cabina Dashboard works again, step 1 links to account creation and login, and a new step shows the exact store address to add to "Authorised domains" (without it the button does not appear)
* Widget: if the "Add to cart" block appears after the page has loaded, the try-on button moves right under it instead of staying at the bottom of the page

= 1.3.5 =

* Measurements form: a line under the weight field says when the weight is not used for the estimate, or when it looks like pounds instead of kilograms
* Wording fixes in French, German, Spanish and Indonesian

= 1.3.4 =

* The try-on uses the full-size product photo (the largest image in the gallery), not the 600 px copy: garment details such as necklines come out cleaner
* With variable products, the try-on uses the photo of the variation the shopper selected, not the main product photo
* Photos that show the garment folded are skipped: the try-on uses the first gallery photo that shows the whole garment

= 1.3.3 =

* Order statistics are now available on every Cabina plan, Freemium included: the settings page no longer says "Starter plan or higher"

= 1.3.2 =

* Widget updated to the current release: on themes that lay a zoom button over the product photo, the try-on now stays on top, so dragging the comparison bar no longer opens the theme's zoom

= 1.3.1 =

* Settings → Cabina: a "Remove the saved key" box removes the Admin API key (and turns order statistics off, telling Cabina)
* Turning on order statistics uses the key just entered, and waits at most 5 seconds for Cabina instead of 10
* Uninstall unschedules pending order statistics deliveries by the plugin's own action name
* Widget updated to the current release: the try-on ID is also written into the PrestaShop product form (no change for WooCommerce stores)

= 1.3.0 =

* Optional order statistics (off by default): with the Admin API key and the "Order statistics" box in Settings → Cabina, the Cabina Dashboard shows orders and refunds with and without a try-on. Only order and line IDs, quantity, line total, currency, date and the try-on ID are sent; no customer data
* The try-on ID is carried from the product form to the order line (hidden `_cabina` field), with classic and block checkout
* Declared compatible with WooCommerce High-Performance Order Storage (HPOS) and the block checkout
* `CABINA_API_URL` can be overridden in `wp-config.php`
* Widget updated to the current release: when zoomed in, a tap on the photo brings the before/after slider there; after a completed try-on the widget marks the product form so the order can be linked to the try-on

= 1.2.5 =

* Widget updated to the current release: dragging the before/after slider no longer pans the zoomed result; the mouse wheel scrolls the page and zooms only with Ctrl (or a trackpad pinch); on phones a finger on the result scrolls the page until the photo is zoomed; the "Drag to compare" hint moved to the bottom left so it no longer covers the face; the size recommendation uses only the measurements the shopper gave, respects the adult/child answer and ignores out-of-range values

= 1.2.4 =

* Widget updated to the current release: in stores that sell to both adults and children, when a garment matches an adult and a children's size chart the fitting room first asks "Who will wear it?" and sends under-16s to the preset models; the under-16 model groups have their own headings in all 8 languages; a double-tap to zoom on the result no longer moves the before/after slider

= 1.2.3 =

* Widget updated to the current release: size charts carry a "Who it is for" field (adults, or children and teens up to 15); on garments covered only by children's charts the fitting room shows 18 under-16 preset models and never asks the shopper for a photo

= 1.2.2 =

* Widget updated to the current release: the try-on button and the body-type labels follow the language of the product page, the gallery labels are complete in Italian, and the desktop window no longer gets cut off at the top on short screens

= 1.2.1 =

* Widget updated to the current release: the shopper picks the size and "Add to cart" confirms the outcome, the try-on follows the selected variant, the action bar sits below the result, the recommended size is shown in green, zoom towards the tapped point with panning inside the photo, the close button also closes an enlarged try-on, and a smaller photo upload box
* Try-on photos are brought to 2048 px on the long side when the browser allows it
* Photo consent updated: the external provider that estimates measurements has changed, so shoppers who had already accepted are asked once more

= 1.2.0 =

* Widget updated: three garments can be tried on together, fit preference (fitted, regular, relaxed), size recommendation from height and weight, and 40 preset models instead of 8
* Widget interface available in 7 languages: Italian, English, French, Spanish, German, Brazilian Portuguese and Indonesian
* Generated images are kept for 7 days (was 30)
* The API key is now rejected with a message if it does not start with `cab_live_`, instead of being saved silently
* Requires WordPress 6.5 or later, the version that introduced the `Requires Plugins` header this plugin uses

= 1.1.0 =

* The widget is now bundled with the plugin and served from your site, instead of being loaded from Cabina's CDN
* Only API calls to the Cabina service leave the store

= 1.0.0 =

* First stable release
* Try-on button on WooCommerce product pages
* API key configuration in Settings → Cabina
* Fallback for non-standard themes
* Clean uninstall with no leftovers
