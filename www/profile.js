// Vista dedicada de perfil de usuario: cuenta (Email, Google, Apple OAuth),
// estado de sincronización Local-First, cierre seguro y eliminación de cuenta.
globalThis.FormaProfile = (() => {
  const byId = id => document.getElementById(id);
  const timeFmt = new Intl.DateTimeFormat('es-ES', { dateStyle: 'short', timeStyle: 'short' });
  const providerLabels = { google: 'Google', apple: 'Apple', email: 'Correo electrónico' };
  const sexLabels = { female: 'Mujer', male: 'Hombre', other: 'Otro' };
  const decimal = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1 });

  function localSummary({ routines, workouts, series }) {
    const parts = [
      routines + (routines === 1 ? ' rutina' : ' rutinas'),
      workouts + (workouts === 1 ? ' entreno' : ' entrenos'),
      series + (series === 1 ? ' serie' : ' series'),
    ];
    return parts.join(' · ') + ' en este dispositivo';
  }

  function initialsFor(name, email) {
    const source = (name || email || 'U').trim();
    const words = source.split(/\s+/).filter(Boolean);
    if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
    return source.slice(0, 2).toUpperCase();
  }

  function showAvatar(image, initials, photo, name, email) {
    initials.textContent = initialsFor(name, email);
    initials.hidden = Boolean(photo);
    image.hidden = !photo;
    if (photo && image.src !== photo) image.src = photo;
    if (!photo && image.src) image.removeAttribute('src');
  }

  function mountEditor(cloud) {
    const dialog = byId('profileEditor');
    const form = byId('profileForm');
    const fields = {
      displayName: byId('displayNameInput'),
      fullName: byId('profileFullName'),
      sex: byId('profileSex'),
      heightCm: byId('profileHeight'),
      weightKg: byId('profileWeight'),
    };
    const error = byId('profileEditError');
    const saved = byId('profileSaved');
    const save = byId('saveProfile');
    const camera = byId('takeProfilePhoto');
    const gallery = byId('pickProfilePhoto');
    const remove = byId('removeProfilePhoto');
    let draft = null;
    let feedbackTimer;

    function showError(message = '', field) {
      for (const input of Object.values(fields)) input.removeAttribute('aria-invalid');
      error.textContent = message;
      error.hidden = !message;
      if (!message) return;
      const input = fields[field];
      if (input) {
        input.setAttribute('aria-invalid', 'true');
        input.focus();
      }
      error.scrollIntoView({ block: 'nearest' });
    }

    function preview() {
      const { avatar, processing } = draft;
      showAvatar(byId('profilePreview'), byId('profileInitials'), avatar, fields.displayName.value.trim(), draft.email);
      remove.hidden = !avatar || processing;
      save.disabled = camera.disabled = gallery.disabled = processing;
      byId('profilePhotoLabel').textContent = processing ? 'Preparando foto…' : 'Foto de perfil';
    }

    byId('editProfileBtn').onclick = () => {
      const { session, sync } = cloud.getState();
      if (!session || dialog.open) return;
      const { profile } = sync;
      const initial = {};
      for (const [field, input] of Object.entries(fields)) {
        const value = profile[field];
        input.value = typeof value === 'number' ? decimal.format(value) : (value ?? '');
        initial[field] = input.value;
      }
      draft = { id: session.user.id, email: session.user.email, initial, photoBefore: profile.avatar, avatar: profile.avatar, processing: false };
      saved.hidden = true;
      showError();
      preview();
      dialog.showModal();
      form.querySelector('.profile-form-body').scrollTop = 0;
    };

    byId('cancelProfileEditor').onclick = byId('closeProfileEditor').onclick = () => dialog.close();
    dialog.onclose = () => {
      if (dialog.open) return;
      draft = null;
      form.reset();
      showAvatar(byId('profilePreview'), byId('profileInitials'), null, '', '');
    };
    fields.displayName.oninput = preview;
    form.oninput = () => { if (!error.hidden) showError(); };

    function bindPhoto(button, input) {
      button.onclick = () => input.click();
      input.onchange = async () => {
        const file = input.files?.[0];
        input.value = '';
        const current = draft;
        if (!file || !current || current.processing || !dialog.open) return;
        current.processing = true;
        showError();
        preview();
        try {
          const crop = await FormaPhotoCrop.edit(file, { owner: dialog, size: 320, round: true, maxLength: 160000 });
          if (crop && draft === current && dialog.open) current.avatar = crop;
        } catch (err) {
          if (draft === current && dialog.open) showError(err.message || 'No se pudo preparar la foto.');
        } finally {
          current.processing = false;
          if (draft === current && dialog.open) preview();
        }
      };
    }
    bindPhoto(camera, byId('profilePhotoCamera'));
    bindPhoto(gallery, byId('profilePhotoGallery'));
    remove.onclick = () => {
      draft.avatar = null;
      showError();
      preview();
    };

    form.onsubmit = event => {
      event.preventDefault();
      if (!draft || draft.processing || !dialog.open) return;
      if (cloud.getSession()?.user.id !== draft.id) return dialog.close();
      // Si hay una sincronización con el editor abierto, conserva los campos que el usuario no tocó.
      const patch = {};
      for (const [field, input] of Object.entries(fields)) {
        if (input.value !== draft.initial[field]) patch[field] = input.value;
      }
      if (!fields.displayName.value.trim()) patch.displayName = '';
      if (draft.avatar !== draft.photoBefore) patch.avatar = draft.avatar;
      const result = cloud.updateProfile(patch);
      if (!result.ok) return showError(result.error, result.field);
      dialog.close();
      if (result.changed) {
        saved.hidden = false;
        clearTimeout(feedbackTimer);
        feedbackTimer = setTimeout(() => { saved.hidden = true; }, 2500);
      }
    };

    return user => {
      if (dialog.open && draft?.id !== user?.id) dialog.close();
      if (!user) saved.hidden = true;
    };
  }

  function mount({ cloud }) {
    const guestPanel = byId('profileGuest');
    const accountPanel = byId('profileAccount');
    const setupNotice = byId('supabaseSetupNotice');
    const guestStats = byId('profileGuestStats');

    const oauthGoogle = byId('oauthGoogle');
    const oauthApple = byId('oauthApple');
    const modeSignIn = byId('authModeSignIn');
    const modeSignUp = byId('authModeSignUp');
    const authForm = byId('authForm');
    const nameRow = byId('authNameRow');
    const authName = byId('authName');
    const authEmail = byId('authEmail');
    const authPassword = byId('authPassword');
    const authFeedback = byId('authFeedback');
    const authSubmit = byId('authSubmit');

    const avatarEl = byId('accountAvatar');
    const viewPhoto = byId('viewProfilePhoto');
    const photoDialog = byId('profilePhotoDialog');
    const photoFull = byId('profilePhotoFull');
    const accountTitle = byId('accountTitle');
    const accountEmail = byId('accountEmail');
    const accountProvider = byId('accountProvider');
    const checkEditorSession = mountEditor(cloud);

    const syncDot = byId('syncDot');
    const syncStatusLabel = byId('syncStatusLabel');
    const syncLastAt = byId('syncLastAt');
    const syncPendingText = byId('syncPendingText');
    const accountLocalStats = byId('accountLocalStats');
    const syncErrorText = byId('syncErrorText');

    const signOutBtn = byId('signOutBtn');
    const deleteAccountBtn = byId('deleteAccountBtn');
    const confirmDialog = byId('accountConfirm');
    const confirmTitle = byId('accountConfirmTitle');
    const confirmText = byId('accountConfirmText');
    const confirmCancel = byId('accountConfirmCancel');
    const confirmAccept = byId('accountConfirmAccept');

    let authMode = 'signin';
    let busy = false;

    viewPhoto.onclick = () => {
      const { session, sync } = cloud.getState();
      if (!session || !sync.profile.avatar || photoDialog.open) return;
      photoFull.src = sync.profile.avatar;
      photoDialog.showModal();
    };
    byId('closeProfilePhoto').onclick = () => photoDialog.close();
    photoDialog.onclose = () => {
      if (!photoDialog.open) photoFull.removeAttribute('src');
    };

    function setFeedback(message = '', tone = 'info') {
      authFeedback.hidden = !message;
      authFeedback.textContent = message;
      authFeedback.dataset.tone = tone;
    }

    function setAuthMode(next) {
      authMode = next;
      const isSignUp = authMode === 'signup';
      modeSignIn.setAttribute('aria-selected', String(!isSignUp));
      modeSignUp.setAttribute('aria-selected', String(isSignUp));
      nameRow.hidden = !isSignUp;
      authPassword.autocomplete = isSignUp ? 'new-password' : 'current-password';
      authSubmit.textContent = isSignUp ? 'Crear cuenta' : 'Iniciar sesión';
      setFeedback('');
    }

    function setBusy(active) {
      busy = active;
      oauthGoogle.disabled = active;
      oauthApple.disabled = active;
      authSubmit.disabled = active;
      if (signOutBtn) signOutBtn.disabled = active;
      byId('editProfileBtn').disabled = active;
      if (deleteAccountBtn) deleteAccountBtn.disabled = active;
    }

    function openConfirm({ title, text, acceptLabel, danger = false, onAccept }) {
      confirmTitle.textContent = title;
      confirmText.textContent = text;
      confirmAccept.textContent = acceptLabel;
      confirmAccept.className = danger ? 'danger-action confirming' : 'primary';
      confirmAccept.onclick = async () => {
        confirmDialog.close();
        await onAccept();
      };
      confirmDialog.showModal();
    }

    function render(state = cloud.getState()) {
      const signedIn = Boolean(state.session);
      checkEditorSession(state.session?.user);
      const photo = signedIn ? state.sync.profile.avatar : null;
      viewPhoto.disabled = !photo;
      if (photoDialog.open) {
        if (!photo) photoDialog.close();
        else if (photoFull.src !== photo) photoFull.src = photo;
      }
      guestPanel.hidden = signedIn;
      accountPanel.hidden = !signedIn;
      setupNotice.hidden = state.configured;

      const summary = localSummary(state.localCounts);
      guestStats.textContent = summary;

      if (!signedIn) {
        showAvatar(avatarEl, byId('accountInitials'), null, '', '');
        for (const element of [accountTitle, accountEmail, accountProvider, byId('accountFullName'),
          byId('accountSex'), byId('accountHeight'), byId('accountWeight')]) element.textContent = '';
        if (state.error && authFeedback.hidden) setFeedback(state.error, 'error');
        return;
      }

      const { user } = state.session;
      const { profile } = state.sync;
      const shownName = profile.displayName || user.displayName || 'Tu cuenta';
      showAvatar(avatarEl, byId('accountInitials'), profile.avatar, shownName, user.email);
      accountTitle.textContent = shownName;
      byId('accountFullName').hidden = !profile.fullName;
      byId('accountFullName').textContent = profile.fullName;
      byId('accountSex').textContent = sexLabels[profile.sex] || '—';
      byId('accountHeight').textContent = profile.heightCm ? decimal.format(profile.heightCm) + ' cm' : '—';
      byId('accountWeight').textContent = profile.weightKg ? decimal.format(profile.weightKg) + ' kg' : '—';
      accountEmail.textContent = user.email || 'Cuenta vinculada';
      accountProvider.textContent = providerLabels[user.provider] || user.provider || 'Cuenta';

      const statusInfo = {
        syncing: ['Sincronizando…', 'syncing'],
        synced: ['Sincronizado', 'synced'],
        offline: ['Sin conexión · Guardado en local', 'offline'],
        error: ['Se reintentará automáticamente', 'error'],
        idle: [state.pendingCount ? 'Cambios guardados en el dispositivo' : 'Sincronización automática', 'pending'],
      }[state.status];

      syncStatusLabel.textContent = statusInfo[0];
      syncDot.dataset.state = statusInfo[1];
      syncLastAt.textContent = state.sync.lastSyncAt
        ? 'Última sincronización: ' + timeFmt.format(state.sync.lastSyncAt)
        : 'Aún no se ha completado la primera sincronización.';
      syncPendingText.textContent = state.pendingCount
        ? (state.pendingCount === 1 ? '1 cambio pendiente de subir' : state.pendingCount + ' cambios pendientes de subir')
        : state.status === 'offline' ? 'Se sincronizará al recuperar la conexión.' : '';
      syncPendingText.hidden = !syncPendingText.textContent;
      accountLocalStats.textContent = summary;
      syncErrorText.hidden = !state.error;
      syncErrorText.textContent = state.error;
    }

    modeSignIn.onclick = () => setAuthMode('signin');
    modeSignUp.onclick = () => setAuthMode('signup');
    confirmCancel.onclick = () => confirmDialog.close();

    async function handleOAuth(provider) {
      if (busy) return;
      setFeedback('');
      setBusy(true);
      try {
        const res = await cloud.startOAuth(provider);
        if (!res.ok && !res.cancelled) setFeedback(res.error, 'error');
      } catch (err) {
        setFeedback(err?.message || 'No se pudo iniciar sesión.', 'error');
      } finally {
        setBusy(false);
      }
    }

    oauthGoogle.onclick = () => handleOAuth('google');
    oauthApple.onclick = () => handleOAuth('apple');

    authForm.onsubmit = async event => {
      event.preventDefault();
      if (busy) return;
      setFeedback('');
      setBusy(true);
      const payload = {
        email: authEmail.value,
        password: authPassword.value,
        displayName: authName.value,
      };
      const res = authMode === 'signup'
        ? await cloud.signUpWithEmail(payload)
        : await cloud.signInWithEmail(payload);
      setBusy(false);
      if (!res.ok) {
        setFeedback(res.error, 'error');
        return;
      }
      authPassword.value = '';
      if (res.needsConfirmation) {
        setFeedback(res.message, 'success');
        setAuthMode('signin');
      } else {
        setFeedback('');
      }
    };

    signOutBtn.onclick = async () => {
      if (busy) return;
      setBusy(true);
      const res = await cloud.signOut({ force: false });
      setBusy(false);
      if (!res.ok && res.needsConfirmation) {
        openConfirm({
          title: 'Cambios sin sincronizar',
          text: res.error + ' Si cierras sesión ahora, esos cambios se perderán en este dispositivo.',
          acceptLabel: 'Cerrar sesión igualmente',
          danger: true,
          async onAccept() {
            setBusy(true);
            await cloud.signOut({ force: true });
            setBusy(false);
          },
        });
      }
    };

    deleteAccountBtn.onclick = () => {
      openConfirm({
        title: '¿Eliminar tu cuenta?',
        text: 'Se borrarán definitivamente tu perfil, tus rutinas y tu historial sincronizado en la nube, además de los datos locales de esta cuenta. Esta acción no se puede deshacer.',
        acceptLabel: 'Eliminar cuenta',
        danger: true,
        async onAccept() {
          setBusy(true);
          const res = await cloud.deleteAccount();
          setBusy(false);
          if (!res.ok) {
            syncErrorText.hidden = false;
            syncErrorText.textContent = res.error;
          }
        },
      });
    };

    setAuthMode('signin');
    cloud.subscribe(render);
    render();
    return { refresh: () => render() };
  }

  return { mount };
})();
