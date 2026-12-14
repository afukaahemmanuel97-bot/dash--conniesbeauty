(function () {
  "use strict";

  var cfg = window.CB_CONFIG || {};
  var $ = function (id) { return document.getElementById(id); };
  var items = [];
  var pin = "";
  var timer;
  var toastTimer;

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function toast(msg, err) {
    var t = $("dash-toast");
    t.textContent = msg;
    t.classList.toggle("error", !!err);
    t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove("show"); }, 3000);
  }
  function fmtDate(iso) {
    if (!iso) return "-";
    var d = new Date(iso);
    if (isNaN(d)) return iso;
    return d.toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
  }
  function fmtDob(v) {
    if (!v) return "-";
    var d = new Date(v + "T00:00:00");
    return isNaN(d) ? v : d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  }
  function waNumber(n) {
    var d = String(n || "").replace(/\D/g, "");
    if (!d) return "";
    if (d.indexOf("233") === 0) return d;
    if (d.charAt(0) === "0") return "233" + d.slice(1);
    return d;
  }

  /* ---------- login ---------- */
  function showApp() {
    $("dash-gate").hidden = true;
    $("dash-app").hidden = false;
    $("dash-modeLine").textContent = CB.cloudEnabled()
      ? "Live from the online database · same list on every device · updates every 20 seconds"
      : "Showing applications saved on this device only (online storage is not connected — see SETUP.md)";
    load();
    clearInterval(timer);
    timer = setInterval(load, 20000);
  }

  function tryLogin(p, silent) {
    $("dash-gateErr").textContent = "";
    if (CB.cloudEnabled()) {
      return CB.fetchCloud(p).then(function () {
        pin = p; sessionStorage.setItem("cb-pin", p); showApp();
      }).catch(function (e) {
        if (silent) return;
        var m = (e && e.message) || "";
        var box = $("dash-gateErr");
        if (m === "unauthorized") { box.textContent = "Wrong PIN."; return; }
        if (m === "storage-not-configured") { box.textContent = "The database is not connected to this site yet."; }
        else if (/^http-404/.test(m)) { box.textContent = "The storage file (api/submissions.js) was not found on your site."; }
        else { box.textContent = "Storage problem: " + (m || "no connection") + "."; }
        // ask the site what exactly is wrong and show it on screen
        fetch(cfg.CLOUD_URL + "?check=1&t=" + Date.now()).then(function (r) { return r.json(); }).then(function (c) {
          var lines = [];
          lines.push(c.databaseUrlFound && c.databaseTokenFound ? "Database settings: found" : "Database settings: NOT found (connect the database to this project, then redeploy)");
          lines.push("Database status: " + c.databaseStatus);
          if (c.hint) lines.push("HINT: " + c.hint);
          lines.push("PIN setting in Vercel: " + (c.pinSet ? "set" : "not set (PIN is 1234)"));
          box.innerHTML = esc(box.textContent) + "<br><small>" + lines.map(esc).join("<br>") + "</small>";
        }).catch(function () {});
      });
    }
    if (p === String(cfg.DASHBOARD_PIN)) {
      pin = p; sessionStorage.setItem("cb-pin", p); showApp();
    } else if (!silent) {
      $("dash-gateErr").textContent = "Wrong PIN.";
    }
    return Promise.resolve();
  }

  $("dash-gateForm").addEventListener("submit", function (e) {
    e.preventDefault();
    tryLogin($("dash-pinInput").value.trim());
  });
  $("dash-lockBtn").addEventListener("click", function () {
    sessionStorage.removeItem("cb-pin");
    clearInterval(timer);
    pin = "";
    $("dash-app").hidden = true;
    $("dash-gate").hidden = false;
    $("dash-pinInput").value = "";
    $("dash-pinInput").focus();
  });
  var saved = sessionStorage.getItem("cb-pin");
  if (saved) tryLogin(saved, true);

  /* ---------- data ---------- */
  function merge(local, cloud) {
    var map = {};
    cloud.forEach(function (c) { map[c.formno] = c; });
    local.forEach(function (l) {
      var c = map[l.formno];
      if (!c) { map[l.formno] = l; return; }
      var newer = (l.updatedAt || l.submittedAt || "") > (c.updatedAt || c.submittedAt || "") ? l : c;
      var merged = Object.assign({}, c, newer);
      if (l.thumb) merged.thumb = l.thumb;
      map[l.formno] = merged;
    });
    return Object.keys(map).map(function (k) { return map[k]; })
      .sort(function (a, b) { return (b.submittedAt || "") > (a.submittedAt || "") ? 1 : -1; });
  }

  function load() {
    var local = CB.listLocal();
    if (!CB.cloudEnabled()) { items = merge(local, []); render(); return; }
    CB.fetchCloud(pin).then(function (cloud) {
      items = merge(local, cloud); render();
      CB.syncLocal(cloud).then(function (n) { if (n) { toast(n + " application(s) from this device were sent to the shared database."); } });
    }).catch(function () {
      items = merge(local, []); render();
      toast("Couldn't reach the online database – showing the copy saved on this device.", true);
    });
  }
  $("dash-refreshBtn").addEventListener("click", function () { load(); toast("Refreshed."); });
  window.addEventListener("storage", function (e) { if (e.key === "connies-submissions-v1" && pin) load(); });

  /* ---------- render ---------- */
  function counts(list, getter) {
    var m = {};
    list.forEach(function (x) { [].concat(getter(x) || []).forEach(function (k) { if (k) m[k] = (m[k] || 0) + 1; }); });
    return Object.keys(m).map(function (k) { return [k, m[k]]; }).sort(function (a, b) { return b[1] - a[1]; });
  }
  function bars(el, data) {
    if (!data.length) { el.innerHTML = '<p class="muted">No data yet.</p>'; return; }
    var max = data[0][1];
    el.innerHTML = data.map(function (d) {
      return '<div class="bar-row"><span>' + esc(d[0]) + '</span><div class="bar-track"><div class="bar-fill" style="width:' +
        Math.max(4, d[1] / max * 100) + '%"></div></div><em>' + d[1] + "</em></div>";
    }).join("");
  }

  var COURSES = ["Makeup", "Braidal Hair Styling", "Frontal installations", "Wig Making", "Drawsring Ponytail", "Wig Revamping", "Hair Bleaching", "Hair Coloring"];
  (function () {
    var sel = $("dash-courseFilter");
    COURSES.forEach(function (c) { var o = document.createElement("option"); o.textContent = c; sel.appendChild(o); });
  })();

  function filtered() {
    var q = $("dash-search").value.trim().toLowerCase();
    var st = $("dash-statusFilter").value;
    var co = $("dash-courseFilter").value;
    return items.filter(function (x) {
      if (st && (x.status || "Pending") !== st) return false;
      if (co && (x.courses || []).indexOf(co) < 0) return false;
      if (!q) return true;
      return [x.name, x.mobile, x.tel, x.formno, x.email].join(" ").toLowerCase().indexOf(q) >= 0;
    });
  }

  function render() {
    var now = new Date();
    var startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    var startWeek = startToday - 6 * 86400000;
    var today = 0, week = 0, pending = 0, signed = 0;
    items.forEach(function (x) {
      var t = new Date(x.submittedAt).getTime();
      if (t >= startToday) today++;
      if (t >= startWeek) week++;
      if ((x.status || "Pending") === "Pending") pending++; else signed++;
    });
    $("dash-stats").innerHTML =
      '<div class="stat"><b>' + items.length + "</b><span>Total applications</span></div>" +
      '<div class="stat"><b>' + today + "</b><span>Today · " + week + " in last 7 days</span></div>" +
      '<div class="stat warn"><b>' + pending + "</b><span>Waiting for CEO signature</span></div>" +
      '<div class="stat ok"><b>' + signed + "</b><span>Signed by CEO</span></div>";

    bars($("dash-chartCourses"), counts(items, function (x) { return x.courses; }));
    bars($("dash-chartShift"), counts(items, function (x) { return x.shift; }));
    bars($("dash-chartDuration"), counts(items, function (x) { return x.duration; }));

    var rows = filtered();
    $("dash-empty").hidden = rows.length > 0;
    if (!rows.length && items.length) $("dash-empty").textContent = "No applications match your search.";
    else if (!items.length) $("dash-empty").textContent = "No applications yet. They will appear here as soon as someone submits the form.";
    $("dash-rows").innerHTML = rows.map(function (x) {
      var status = x.status || "Pending";
      var initial = esc((x.name || "?").trim().charAt(0).toUpperCase());
      return '<tr data-id="' + esc(x.formno) + '">' +
        '<td class="fn">' + esc(x.formno) + "</td>" +
        '<td><div class="who"><span class="avatar">' + (x.thumb ? '<img alt="" src="' + esc(x.thumb) + '">' : initial) + "</span>" + esc(x.name || "-") + "</div></td>" +
        "<td>" + esc(x.mobile || "-") + "</td>" +
        '<td><div class="chips">' + (x.courses || []).map(function (c) { return '<span class="chip">' + esc(c) + "</span>"; }).join("") + "</div></td>" +
        "<td>" + esc(x.shift || "-") + "</td>" +
        "<td>" + esc(x.duration || "-") + "</td>" +
        "<td>" + esc(fmtDate(x.submittedAt)) + "</td>" +
        '<td><span class="badge ' + (status === "Pending" ? "pending" : "signed") + '">' + esc(status) + "</span></td></tr>";
    }).join("");
  }
  ["dash-search", "dash-statusFilter", "dash-courseFilter"].forEach(function (id) { $(id).addEventListener("input", render); });

  /* ---------- detail dialog ---------- */
  var dlg = $("dash-detail");
  $("dash-rows").addEventListener("click", function (e) {
    var tr = e.target.closest("tr");
    if (tr) openDetail(tr.getAttribute("data-id"));
  });

  function openDetail(id) {
    var x = items.filter(function (i) { return i.formno === id; })[0];
    if (!x) return;
    var status = x.status || "Pending";
    var wa = waNumber(x.mobile);
    $("dash-dlgBody").innerHTML =
      '<div class="dlg-head">' +
        (x.thumb ? '<img class="dlg-photo" alt="" src="' + esc(x.thumb) + '">' : '<div class="dlg-photo">No photo</div>') +
        "<div><h3>" + esc(x.name || "-") + '</h3><div class="fno">Form No: ' + esc(x.formno) + " · " + esc(fmtDate(x.submittedAt)) + "</div>" +
        '<span class="badge ' + (status === "Pending" ? "pending" : "signed") + '">' + esc(status) + "</span></div></div>" +
      "<h4>Applicant</h4><dl class=\"kv\">" +
        "<dt>Date of birth</dt><dd>" + esc(fmtDob(x.dob)) + "</dd>" +
        "<dt>Address</dt><dd>" + esc(x.address || "-") + "</dd>" +
        "<dt>Mobile</dt><dd>" + esc(x.mobile || "-") + "</dd>" +
        "<dt>Tel</dt><dd>" + esc(x.tel || "-") + "</dd>" +
        "<dt>Email</dt><dd>" + esc(x.email || "-") + "</dd></dl>" +
      "<h4>Course</h4><dl class=\"kv\">" +
        "<dt>Courses</dt><dd>" + esc((x.courses || []).join(", ") || "-") + "</dd>" +
        "<dt>Shift</dt><dd>" + esc(x.shift || "-") + "</dd>" +
        "<dt>Duration</dt><dd>" + esc(x.duration || "-") + "</dd></dl>" +
      "<h4>Emergency contact</h4><dl class=\"kv\">" +
        "<dt>Name</dt><dd>" + esc(x.emName || "-") + "</dd>" +
        "<dt>Relationship</dt><dd>" + esc(x.emRel || "-") + "</dd>" +
        "<dt>Address</dt><dd>" + esc(x.emAddress || "-") + "</dd>" +
        "<dt>Telephone</dt><dd>" + esc(x.emTel || "-") + "</dd></dl>" +
      '<div class="dlg-actions">' +
        '<button class="btn primary" id="dash-dToggle" type="button">' + (status === "Pending" ? "Mark as signed by CEO" : "Mark as pending") + "</button>" +
        (wa ? '<a class="btn ghost" target="_blank" rel="noopener" href="https://wa.me/' + wa + '">WhatsApp applicant</a>' : "") +
        '<span class="spacer"></span>' +
        '<button class="btn danger" id="dash-dDelete" type="button">Delete</button>' +
        '<button class="btn ghost" id="dash-dClose" type="button">Close</button></div>';
    dlg.showModal();

    $("dash-dClose").onclick = function () { dlg.close(); };
    $("dash-dToggle").onclick = function () {
      var next = status === "Pending" ? "Signed by CEO" : "Pending";
      CB.setStatus(id, next, pin);
      x.status = next; x.updatedAt = new Date().toISOString();
      dlg.close(); render(); toast("Marked as " + next + ".");
    };
    $("dash-dDelete").onclick = function () {
      if (!confirm("Delete the application of " + (x.name || id) + "? This cannot be undone.")) return;
      CB.remove(id, pin);
      items = items.filter(function (i) { return i.formno !== id; });
      dlg.close(); render(); toast("Deleted.");
    };
  }
  dlg.addEventListener("click", function (e) { if (e.target === dlg) dlg.close(); });

  /* ---------- export / print ---------- */
  $("dash-printBtn").addEventListener("click", function () { window.print(); });
  $("dash-csvBtn").addEventListener("click", function () {
    var cols = [["formno", "Form No"], ["submittedAt", "Submitted"], ["status", "Status"], ["name", "Name"], ["dob", "Date of Birth"], ["address", "Address"],
      ["mobile", "Mobile"], ["tel", "Tel"], ["email", "Email"], ["shift", "Shift"], ["courses", "Courses"], ["duration", "Duration"],
      ["emName", "Emergency Name"], ["emRel", "Relationship"], ["emAddress", "Emergency Address"], ["emTel", "Emergency Tel"]];
    var q = function (v) { return '"' + String(v == null ? "" : v).replace(/"/g, '""') + '"'; };
    var lines = [cols.map(function (c) { return q(c[1]); }).join(",")];
    filtered().forEach(function (x) {
      lines.push(cols.map(function (c) {
        var v = x[c[0]];
        if (c[0] === "courses") v = (v || []).join(" | ");
        if (c[0] === "status") v = v || "Pending";
        return q(v);
      }).join(","));
    });
    var blob = new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "applications.csv";
    document.body.appendChild(a); a.click(); a.remove();
  });
  window.CBDash = { refresh: function () { if (pin) load(); else { var p = $("dash-pinInput"); if (p) p.focus(); } } };
})();
