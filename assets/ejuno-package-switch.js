/* Package switch without page reload (eJuno, 2026-11-16).
   ejuno-product-booking-v5.js calls window.ejunoSwitchPackage(id, url) when the Package select changes,
   instead of navigating. The URL is updated with history.replaceState BEFORE the existing
   document-level [name='id'] change listener (booking scripts) runs, so that listener re-fetches
   the product for the new variant and re-renders price, calendar, add-ons, package details and media. */
(function () {
  if (window.ejunoSwitchPackage) return;
  function setVal(el, v) { if (el && el.value !== String(v)) el.value = String(v); }
  window.ejunoSwitchPackage = function (variantId, url) {
    if (!variantId) return;
    try {
      var u = url || new URL(window.location.href);
      if (!(u instanceof URL)) u = new URL(String(u), window.location.href);
      u.searchParams.set('variant', String(variantId));
      window.history.replaceState(window.history.state, '', u.pathname + u.search + u.hash);
    } catch (e) {}
    setVal(document.getElementById('ejuno-product-variant-id'), variantId);
    setVal(document.getElementById('ejuno-commerce-variant-select'), variantId);
    var g = document.querySelector('.ejuno-pdp .pdp-gallery');
    if (g) g.setAttribute('data-ejuno-current-variant', String(variantId));
    /* The old package's dates and add-ons may not be valid for the new one (the reload used to clear them). */
    try {
      if (typeof window.ejunoClearBookingDates === 'function') window.ejunoClearBookingDates(false);
      else if (typeof window.resetVenueAddOnSelections === 'function') window.resetVenueAddOnSelections();
    } catch (e) {}
    try { document.dispatchEvent(new CustomEvent('ejuno:package-changed', { detail: { variantId: String(variantId) } })); } catch (e) {}
  };
})();
