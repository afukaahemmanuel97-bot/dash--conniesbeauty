(function () {
  "use strict";

  var sheet = document.getElementById("sheet");
  var pdfBtn = document.getElementById("pdfBtn");
  var printBtn = document.getElementById("printBtn");
  var resetBtn = document.getElementById("resetBtn");
  var photoBox = document.getElementById("photoBox");
  var photoInput = document.getElementById("photoInput");
  var photoImg = document.getElementById("photoImg");
  var toastEl = document.getElementById("toast");
  var STORE_KEY = "connies-admission-form-v1";
  var toastTimer;

  function toast(msg, isError) {
    toastEl.textContent = msg;
    toastEl.classList.toggle("error", !!isError);
    toastEl.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove("show"); }, 3200);
  }

  /* ---------- photo upload ---------- */
  photoBox.addEventListener("click", function () { photoInput.click(); });
  photoInput.addEventListener("change", function () {
    var file = photoInput.files && photoInput.files[0];
    if (!file) return;
    if (!/^image\//.test(file.type)) { toast("Please choose an image file.", true); return; }
    var reader = new FileReader();
    reader.onload = function (e) {
      // downscale so the saved draft and PDF stay small
      var img = new Image();
      img.onload = function () {
        var max = 500, ratio = Math.min(1, max / Math.max(img.width, img.height));
        var c = document.createElement("canvas");
        c.width = Math.round(img.width * ratio);
        c.height = Math.round(img.height * ratio);
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        setPhoto(c.toDataURL("image/jpeg", 0.85));
        saveDraft();
      };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  });

  function setPhoto(src) {
    if (src) {
      photoImg.src = src;
      photoImg.hidden = false;
      photoBox.classList.add("has-image");
    } else {
      photoImg.removeAttribute("src");
      photoImg.hidden = true;
      photoBox.classList.remove("has-image");
    }
  }

  /* ---------- draft auto-save (so a refresh doesn't lose work) ---------- */
  function collect() {
    var data = { fields: {}, radios: {}, courses: [], photo: photoImg.hidden ? "" : photoImg.src };
    sheet.querySelectorAll("input.line").forEach(function (el) { data.fields[el.name] = el.value; });
    ["shift", "duration"].forEach(function (n) {
      var c = sheet.querySelector('input[name="' + n + '"]:checked');
      data.radios[n] = c ? c.value : "";
    });
    sheet.querySelectorAll('input[name="course"]:checked').forEach(function (c) { data.courses.push(c.value); });
    return data;
  }

  function saveDraft() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(collect())); } catch (e) { /* storage unavailable */ }
  }

  function loadDraft() {
    var raw;
    try { raw = localStorage.getItem(STORE_KEY); } catch (e) { return; }
    if (!raw) return;
    try {
      var d = JSON.parse(raw);
      sheet.querySelectorAll("input.line").forEach(function (el) {
        if (d.fields && d.fields[el.name] != null) el.value = d.fields[el.name];
      });
      Object.keys(d.radios || {}).forEach(function (n) {
        var el = sheet.querySelector('input[name="' + n + '"][value="' + d.radios[n] + '"]');
        if (el) el.checked = true;
      });
      sheet.querySelectorAll('input[name="course"]').forEach(function (el) {
        el.checked = (d.courses || []).indexOf(el.value) !== -1;
      });
      if (d.photo) setPhoto(d.photo);
    } catch (e) { /* ignore corrupted draft */ }
  }

  sheet.addEventListener("input", saveDraft);
  sheet.addEventListener("change", saveDraft);
  loadDraft();

  /* ---------- automatic form number (new one for every applicant) ---------- */
  var formNoEl = document.getElementById("formNo");
  function newFormNo() {
    var d = new Date();
    var pad = function (n) { return (n < 10 ? "0" : "") + n; };
    var chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no look-alike characters (0/O, 1/I)
    var rnd = "";
    var buf = new Uint8Array(4);
    (window.crypto || window.msCrypto).getRandomValues(buf);
    for (var i = 0; i < 4; i++) rnd += chars[buf[i] % chars.length];
    return "CB-" + String(d.getFullYear()).slice(2) + pad(d.getMonth() + 1) + pad(d.getDate()) + "-" + rnd;
  }
  if (!formNoEl.value) { formNoEl.value = newFormNo(); saveDraft(); }

  // allow un-ticking a radio by clicking it again (paper-form behaviour)
  sheet.querySelectorAll('input[type="radio"]').forEach(function (r) {
    r.addEventListener("click", function () {
      if (r.dataset.was === "1") { r.checked = false; r.dataset.was = ""; saveDraft(); }
      else {
        sheet.querySelectorAll('input[name="' + r.name + '"]').forEach(function (o) { o.dataset.was = ""; });
        r.dataset.was = "1";
      }
    });
  });

  /* ---------- reset ---------- */
  resetBtn.addEventListener("click", function () {
    if (!confirm("Clear everything you have typed in this form?")) return;
    sheet.querySelectorAll("input.line").forEach(function (el) { el.value = ""; });
    sheet.querySelectorAll('input[type="radio"], input[type="checkbox"]').forEach(function (el) { el.checked = false; });
    photoInput.value = "";
    setPhoto("");
    try { localStorage.removeItem(STORE_KEY); } catch (e) {}
    formNoEl.value = newFormNo();
    saveDraft();
    toast("Form cleared. New form number: " + formNoEl.value);
  });

  /* ---------- validation ---------- */
  function validate() {
    var missing = [];
    var need = [["name", "Name"], ["dob", "Date of Birth"], ["address", "Address"], ["mobile", "Mobile No"]];
    need.forEach(function (p) {
      var el = sheet.querySelector('[name="' + p[0] + '"]');
      if (!el.value.trim()) missing.push(p[1]);
    });
    if (!sheet.querySelector('input[name="shift"]:checked')) missing.push("Shift");
    if (!sheet.querySelector('input[name="course"]:checked')) missing.push("Course");
    if (!sheet.querySelector('input[name="duration"]:checked')) missing.push("Duration");
    var email = sheet.querySelector('[name="email"]');
    if (email.value && !email.checkValidity()) missing.push("a valid Email");
    return missing;
  }

  /* ---------- PDF ---------- */
  function formatDate(v) {
    if (!v) return "";
    var p = v.split("-");
    if (p.length !== 3) return v;
    var months = ["January","February","March","April","May","June","July","August","September","October","November","December"];
    return parseInt(p[2], 10) + " " + months[parseInt(p[1], 10) - 1] + " " + p[0];
  }

  // html2canvas draws date inputs and checkbox boxes poorly, so swap them for plain text briefly
  function prepareForCapture() {
    var restore = [];
    sheet.classList.add("pdf-mode");
    var dob = sheet.querySelector('input[name="dob"]');
    var original = dob.value;
    dob.type = "text";
    dob.value = formatDate(original);
    restore.push(function () { dob.type = "date"; dob.value = original; });
    return function () { restore.forEach(function (f) { f(); }); sheet.classList.remove("pdf-mode"); };
  }

  function fileName() {
    var n = (sheet.querySelector('[name="name"]').value || "Applicant").trim().replace(/[^A-Za-z0-9 _-]/g, "").replace(/\s+/g, "_");
    return "Admission_Form_" + (n || "Applicant") + "_" + (sheet.querySelector('[name="formno"]').value || "") + ".pdf";
  }

  // Builds the PDF. Resolves with a Blob; optionally downloads it.
  function buildPdf(download) {
    return new Promise(function (resolve, reject) {
      if (typeof html2pdf === "undefined") { reject(new Error("pdf-lib-missing")); return; }
      window.scrollTo(0, 0);
      var undo = prepareForCapture();
      requestAnimationFrame(function () {
        var worker = html2pdf().set({
          margin: 0,
          filename: fileName(),
          image: { type: "jpeg", quality: 0.98 },
          html2canvas: { scale: 2, useCORS: true, backgroundColor: "#ffffff", scrollY: 0, windowWidth: 794 },
          jsPDF: { unit: "mm", format: "a4", orientation: "portrait" },
          pagebreak: { mode: ["avoid-all"] }
        }).from(sheet);
        var p = download ? worker.save().then(function () { return worker.outputPdf("blob"); })
                         : worker.outputPdf("blob");
        p.then(function (blob) { undo(); resolve(blob); })
         .catch(function (err) { undo(); reject(err); });
      });
    });
  }

  function confirmMissing() {
    var missing = validate();
    return !missing.length || confirm("Some details are still empty:\n\n• " + missing.join("\n• ") + "\n\nContinue anyway?");
  }

  function withButton(btn, busyText, fn) {
    var label = btn.textContent;
    btn.disabled = true;
    btn.textContent = busyText;
    return Promise.resolve().then(fn).catch(function (err) {
      console.error(err);
      toast("Something went wrong. Try the Print button instead.", true);
    }).then(function () { btn.disabled = false; btn.textContent = label; });
  }

  pdfBtn.addEventListener("click", function () {
    if (!confirmMissing()) return;
    recordSubmission();
    withButton(pdfBtn, "Creating PDF…", function () {
      return buildPdf(true).then(function () { toast("PDF saved. Print it for the CEO to sign."); });
    });
  });

  /* ---------- send to CEO ---------- */
  var CEO_PHONE = "233551472654";            // 0551 472 654 in international format (Ghana)
  var CEO_EMAIL = "ekuadarkwaa1@gmail.com";

  function summary() {
    var v = function (n) { return (sheet.querySelector('[name="' + n + '"]').value || "-").trim(); };
    var shift = sheet.querySelector('input[name="shift"]:checked');
    var dur = sheet.querySelector('input[name="duration"]:checked');
    var courses = [].map.call(sheet.querySelectorAll('input[name="course"]:checked'), function (c) { return c.value; });
    return {
      subject: "New admission form submitted - " + v("name"),
      body:
        "Hello, a new admission form has been submitted at Connie's Beauty_Gh.\n\n" +
        "Form No: " + v("formno") + "\n" +
        "Name: " + v("name") + "\n" +
        "Mobile: " + v("mobile") + "\n" +
        "Course(s): " + (courses.join(", ") || "-") + "\n" +
        "Shift: " + (shift ? shift.value : "-") + "\n" +
        "Duration: " + (dur ? dur.value : "-") + "\n\n" +
        "The filled form (PDF) is attached for your signature."
    };
  }

  function pdfFile(blob) { return new File([blob], fileName(), { type: "application/pdf" }); }

  function canShareFile(file) {
    return navigator.canShare && navigator.canShare({ files: [file] });
  }

  // Sends: PDF is shared directly on phones; otherwise PDF is downloaded and the chat/mail app opens.
  function sendTo(channel, btn) {
    if (!confirmMissing()) return;
    recordSubmission();
    withButton(btn, "Preparing…", function () {
      var s = summary();
      return buildPdf(false).then(function (blob) {
        var file = pdfFile(blob);
        if (channel === "share" || (canShareFile(file) && /Android|iPhone|iPad/i.test(navigator.userAgent))) {
          if (canShareFile(file)) {
            return navigator.share({ files: [file], title: s.subject, text: s.body })
              .then(function () { toast("Shared. Thank you!"); })
              .catch(function (e) { if (e && e.name !== "AbortError") throw e; });
          }
          toast("Sharing files isn't supported on this device. Use WhatsApp or Email instead.", true);
          return;
        }
        // desktop fallback: save the PDF, then open WhatsApp / mail with the message ready
        var a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = fileName();
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000);
        var url = channel === "whatsapp"
          ? "https://wa.me/" + CEO_PHONE + "?text=" + encodeURIComponent(s.body)
          : "mailto:" + CEO_EMAIL + "?subject=" + encodeURIComponent(s.subject) + "&body=" + encodeURIComponent(s.body);
        toast("PDF saved. Attach it in " + (channel === "whatsapp" ? "WhatsApp" : "your email") + " and press send.");
        setTimeout(function () { window.open(url, channel === "whatsapp" ? "_blank" : "_self"); }, 900);
      });
    });
  }

  document.getElementById("waBtn").addEventListener("click", function () { sendTo("whatsapp", this); });
  document.getElementById("mailBtn").addEventListener("click", function () { sendTo("email", this); });
  document.getElementById("shareBtn").addEventListener("click", function () { sendTo("share", this); });

  /* ---------- record the application for the dashboard ---------- */
  function makeThumb() {
    try {
      if (photoImg.hidden || !photoImg.src) return "";
      var c = document.createElement("canvas");
      var w = 96, h = Math.round(96 * (photoImg.naturalHeight || 1) / (photoImg.naturalWidth || 1));
      c.width = w; c.height = h;
      c.getContext("2d").drawImage(photoImg, 0, 0, w, h);
      return c.toDataURL("image/jpeg", 0.7);
    } catch (e) { return ""; }
  }

  function buildRecord() {
    var f = function (n) { var el = sheet.querySelector('[name="' + n + '"]'); return el ? el.value.trim() : ""; };
    var shift = sheet.querySelector('input[name="shift"]:checked');
    var dur = sheet.querySelector('input[name="duration"]:checked');
    return {
      formno: f("formno"), name: f("name"), dob: f("dob"), address: f("address"),
      mobile: f("mobile"), tel: f("tel"), email: f("email"),
      shift: shift ? shift.value : "",
      courses: [].map.call(sheet.querySelectorAll('input[name="course"]:checked'), function (c) { return c.value; }),
      duration: dur ? dur.value : "",
      emName: f("em_name"), emRel: f("em_rel"), emAddress: f("em_address"), emTel: f("em_tel"),
      submittedAt: new Date().toISOString(), status: "Pending", thumb: makeThumb()
    };
  }

  function recordSubmission() {
    if (!window.CB) return Promise.resolve(null);
    return CB.save(buildRecord());
  }

  document.getElementById("submitBtn").addEventListener("click", function () {
    if (!confirmMissing()) return;
    withButton(this, "Submitting…", function () {
      return recordSubmission().then(function (r) {
        if (r && r.cloud) { toast("Submitted. It is now on the dashboard on every device."); return; }
        if (r && r.local) { toast("Saved on THIS device only. The online database could not be reached, so other devices cannot see it yet. Check the setup, then press Submit again.", true); return; }
        toast("Could not save the application. Please try again.", true);
      });
    });
  });

  /* ---------- switch between Form and Dashboard ---------- */
  var formView = document.getElementById("formView");
  var dashView = document.getElementById("dashView");
  var tabForm = document.getElementById("tabForm");
  var tabDash = document.getElementById("tabDash");
  var topActions = document.querySelector(".topbar .actions");
  function showView(name) {
    var dash = name === "dash";
    formView.hidden = dash;
    dashView.hidden = !dash;
    topActions.hidden = dash;
    tabForm.classList.toggle("active", !dash);
    tabDash.classList.toggle("active", dash);
    window.scrollTo(0, 0);
    if (dash && window.CBDash) window.CBDash.refresh();
    try { history.replaceState(null, "", dash ? "#dashboard" : location.pathname + location.search); } catch (e) {}
  }
  tabForm.addEventListener("click", function () { showView("form"); });
  tabDash.addEventListener("click", function () { showView("dash"); });
  if (location.hash === "#dashboard") showView("dash");

  /* ---------- print ---------- */
  printBtn.addEventListener("click", function () { window.print(); });
})();
