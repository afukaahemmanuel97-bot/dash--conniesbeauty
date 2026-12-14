/* Shared storage layer used by the form (index.html) and the dashboard (dashboard.html). */
window.CB = (function () {
  "use strict";
  var KEY = "connies-submissions-v1";
  var cfg = window.CB_CONFIG || {};
  // Use the shared online database by default (works even if an old config.js is still on the site)
  if (!cfg.CLOUD_URL || !String(cfg.CLOUD_URL).trim()) cfg.CLOUD_URL = "/api/submissions";

  function listLocal() {
    try { return JSON.parse(localStorage.getItem(KEY) || "[]"); } catch (e) { return []; }
  }
  function writeLocal(list) {
    try { localStorage.setItem(KEY, JSON.stringify(list)); return true; } catch (e) { return false; }
  }
  function cloudEnabled() { return !!(cfg.CLOUD_URL && cfg.CLOUD_URL.trim()); }

  function post(payload) {
    if (!cloudEnabled()) return Promise.resolve(false);
    var url = cfg.CLOUD_URL.trim();
    var body = JSON.stringify(payload);
    var headers = { "Content-Type": "text/plain;charset=utf-8" };
    if (url.charAt(0) === "/") {
      // our own Vercel site: read the real answer so we know if it was stored
      return fetch(url, { method: "POST", headers: headers, body: body })
        .then(function (r) { return r.json(); })
        .then(function (j) { return !!(j && j.ok); })
        .catch(function () { return false; });
    }
    // Google Apps Script (other site): the answer can't be read from the browser
    return fetch(url, { method: "POST", mode: "no-cors", headers: headers, body: body })
      .then(function () { return true; }, function () { return false; });
  }

  /* Save (or update) an application. Keeps the original submit time and status if it already exists. */
  function save(rec) {
    var list = listLocal();
    var i = list.findIndex(function (x) { return x.formno === rec.formno; });
    if (i >= 0) {
      rec.submittedAt = list[i].submittedAt;
      rec.status = list[i].status || "Pending";
      list[i] = rec;
    } else {
      list.unshift(rec);
    }
    var okLocal = writeLocal(list);
    return post({ action: "save", record: rec }).then(function (okCloud) {
      return { local: okLocal, cloud: okCloud, isNew: i < 0 };
    });
  }

  function setStatus(formno, status, pin) {
    var list = listLocal();
    list.forEach(function (x) { if (x.formno === formno) { x.status = status; x.updatedAt = new Date().toISOString(); } });
    writeLocal(list);
    return post({ action: "status", formno: formno, status: status, pin: pin || "" });
  }

  function remove(formno, pin) {
    writeLocal(listLocal().filter(function (x) { return x.formno !== formno; }));
    return post({ action: "delete", formno: formno, pin: pin || "" });
  }

  function fetchCloud(pin) {
    if (!cloudEnabled()) return Promise.resolve([]);
    var url = cfg.CLOUD_URL + (cfg.CLOUD_URL.indexOf("?") >= 0 ? "&" : "?") + "pin=" + encodeURIComponent(pin || "") + "&t=" + Date.now();
    return fetch(url).then(function (r) {
      return r.text().then(function (t) {
        var j;
        try { j = JSON.parse(t); } catch (e) { throw new Error("http-" + r.status); }
        if (!j.ok) throw new Error((j.error || "failed") + (j.detail ? ": " + j.detail : ""));
        return j.items || [];
      });
    });
  }

  // Sends records that exist only on this device (not yet in the shared database).
  function syncLocal(cloudItems) {
    if (!cloudEnabled()) return Promise.resolve(0);
    var have = {};
    (cloudItems || []).forEach(function (c) { have[c.formno] = true; });
    var missing = listLocal().filter(function (x) { return !have[x.formno]; });
    return Promise.all(missing.map(function (x) { return post({ action: "save", record: x }); }))
      .then(function (r) { return r.filter(Boolean).length; });
  }

  return {
    config: cfg,
    syncLocal: syncLocal,
    cloudEnabled: cloudEnabled,
    listLocal: listLocal,
    save: save,
    setStatus: setStatus,
    remove: remove,
    fetchCloud: fetchCloud
  };
})();
