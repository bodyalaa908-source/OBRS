// Small vanilla-JS helpers: confirmation dialogs, loading state on submit, Bootstrap validation, password meter, photo preview.
(function () {
  // 1) Confirmation dialog for destructive actions: <form data-confirm="Cancel this order?">
  var modalEl = document.getElementById('confirmModal');
  var pendingForm = null;
  if (modalEl && window.bootstrap) {
    var modal = new bootstrap.Modal(modalEl);
    document.addEventListener('submit', function (e) {
      var form = e.target;
      if (form.dataset && form.dataset.confirm && !form.dataset.confirmed) {
        e.preventDefault();
        pendingForm = form;
        document.getElementById('confirmBody').textContent = form.dataset.confirm;
        modal.show();
      }
    }, true);
    document.getElementById('confirmYes').addEventListener('click', function () {
      if (pendingForm) { pendingForm.dataset.confirmed = '1'; modal.hide(); pendingForm.requestSubmit ? pendingForm.requestSubmit() : pendingForm.submit(); }
    });
  }

  // 2) Bootstrap client-side validation (the server validates again) + loading indicator on submit buttons.
  document.querySelectorAll('form.needs-validation').forEach(function (form) {
    form.addEventListener('submit', function (e) {
      if (!form.checkValidity()) { e.preventDefault(); e.stopPropagation(); }
      form.classList.add('was-validated');
    });
  });
  document.addEventListener('submit', function (e) {
    var form = e.target;
    if (e.defaultPrevented || (form.dataset && form.dataset.confirm && !form.dataset.confirmed)) return;
    var btn = form.querySelector('button[type=submit][data-loading]');
    if (btn && form.checkValidity()) {
      // Disable AFTER the browser has collected the form data: a disabled submit button's name/value is not sent.
      setTimeout(function () {
        btn.disabled = true;
        btn.innerHTML = '<span class="spinner-border spinner-border-sm me-2" role="status" aria-hidden="true"></span>' + (btn.dataset.loading || 'Please wait...');
      }, 0);
    }
  });

  // 3) Password strength meter on the registration form.
  var pw = document.getElementById('password');
  var meter = document.querySelector('.pw-meter > div');
  if (pw && meter) {
    pw.addEventListener('input', function () {
      var v = pw.value, score = 0;
      if (v.length >= 8) score++; if (/[A-Za-z]/.test(v) && /[0-9]/.test(v)) score++; if (v.length >= 12) score++; if (/[^A-Za-z0-9]/.test(v)) score++;
      meter.style.width = (score * 25) + '%';
      meter.style.background = ['#dc3545', '#dc3545', '#ffc107', '#198754', '#198754'][score];
    });
  }

  // 4) Photo preview and size check on the listing form.
  var photo = document.getElementById('photo');
  var preview = document.getElementById('photoPreview');
  if (photo) {
    photo.addEventListener('change', function () {
      var f = photo.files[0];
      if (!f) { if (preview) preview.classList.add('d-none'); return; }
      if (f.size > 2 * 1024 * 1024) { photo.value = ''; alert('Photo must be 2 MB or smaller.'); return; }
      if (preview) { preview.src = URL.createObjectURL(f); preview.classList.remove('d-none'); }
    });
  }

  // 5) Checkout: show the new-address fields only when "new address" is selected.
  var addrSel = document.getElementById('addressId');
  var newAddr = document.getElementById('newAddress');
  if (addrSel && newAddr) {
    var toggle = function () {
      var isNew = addrSel.value === 'new';
      newAddr.classList.toggle('d-none', !isNew);
      newAddr.querySelectorAll('input').forEach(function (i) { i.required = isNew; });
    };
    addrSel.addEventListener('change', toggle); toggle();
  }
})();
