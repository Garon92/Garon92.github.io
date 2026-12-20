// Appka tu už není (zrušená 20. 12. 2026). Tenhle service worker nahradí starý
// offline režim: smaže jen soubory uložené pro tuhle appku, odregistruje se
// a otevřená okna načte znovu, takže je zástupná stránka pošle na náhradu.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (udalost) => {
  udalost.waitUntil((async () => {
    const rozsah = self.registration.scope;
    for (const klic of await caches.keys()) if (klic.includes(rozsah)) await caches.delete(klic);
    await self.registration.unregister();
    for (const okno of await self.clients.matchAll({ type: "window" })) okno.navigate(okno.url).catch(() => {});
  })());
});
