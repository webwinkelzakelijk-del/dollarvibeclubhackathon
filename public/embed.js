/*! Vibe Tribe room embed — <script src="https://<host>/embed.js" data-room="<slug>" async></script>
 *  Optional: data-width="420" (max width, px), data-radius="18". Inserts an auto-resizing iframe. MIT. */
(function () {
  var MSG = "vibetribe:embed-size";
  var frames = (window.__vibetribeEmbeds = window.__vibetribeEmbeds || []);

  function originOf(script) {
    try {
      return new URL(script.src, location.href).origin;
    } catch (e) {
      return "";
    }
  }

  function mount(script) {
    if (script.__vtMounted) return;
    var slug = script.getAttribute("data-room");
    if (!slug) return;
    script.__vtMounted = true;
    var origin = originOf(script);
    var iframe = document.createElement("iframe");
    iframe.src = origin + "/embed/" + encodeURIComponent(slug);
    iframe.title = "Vibe Tribe room: " + slug;
    iframe.loading = "lazy";
    iframe.setAttribute("scrolling", "no");
    iframe.setAttribute("allowtransparency", "true");
    var maxW = parseInt(script.getAttribute("data-width") || "560", 10);
    var radius = parseInt(script.getAttribute("data-radius") || "18", 10);
    iframe.style.cssText =
      "display:block;width:100%;max-width:" + maxW + "px;height:220px;border:0;border-radius:" + radius + "px;overflow:hidden;background:transparent;color-scheme:normal;transition:height .2s ease";
    script.parentNode.insertBefore(iframe, script.nextSibling);
    frames.push({ el: iframe, origin: origin });
  }

  if (!window.__vibetribeListening) {
    window.__vibetribeListening = true;
    window.addEventListener("message", function (e) {
      var d = e.data;
      if (!d || d.type !== MSG || typeof d.height !== "number") return;
      for (var i = 0; i < frames.length; i++) {
        var f = frames[i];
        if (f.el.contentWindow === e.source && e.origin === f.origin) {
          f.el.style.height = Math.max(100, Math.min(1200, Math.ceil(d.height))) + "px";
        }
      }
    });
  }

  var list = document.querySelectorAll("script[data-room]");
  for (var i = 0; i < list.length; i++) if (/\/embed\.js(\?|$)/.test(list[i].src)) mount(list[i]);
})();
