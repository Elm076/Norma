// Vista dedicada de perfil de usuario: cuenta (Email, Google, Apple OAuth),
// estado de sincronización Local-First, cierre seguro y eliminación de cuenta.
globalThis.FormaProfile = (() => {
  const byId = id => document.getElementById(id);
  const timeFmt = new Intl.DateTimeFormat('es-ES', { dateStyle: 'short', timeStyle: 'short' });
  const providerLabels = { google: 'Google', apple: 'Apple', email: 'Correo electrónico' };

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
    const accountTitle = byId('accountTitle');
    const accountEmail = byId('accountEmail');
    const accountProvider = byId('accountProvider');
    const displayNameForm = byId('displayNameForm');
    const displayNameInput = byId('displayNameInput');
    const displayNameFeedback = byId('displayNameFeedback');

    const syncDot = byId('syncDot');
    const syncStatusLabel = byId('syncStatusLabel');
    const syncLastAt = byId('syncLastAt');
    const syncPendingText = byId('syncPendingText');
    const accountLocalStats = byId('accountLocalStats');
    const syncErrorText = byId('syncErrorText');
    const syncNowBtn = byId('syncNowBtn');

    const signOutBtn = byId('signOutBtn');
    const deleteAccountBtn = byId('deleteAccountBtn');
    const confirmDialog = byId('accountConfirm');
    const confirmTitle = byId('accountConfirmTitle');
    const confirmText = byId('accountConfirmText');
    const confirmCancel = byId('accountConfirmCancel');
    const confirmAccept = byId('accountConfirmAccept');

    let authMode = 'signin';
    let busy = false;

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
      if (syncNowBtn) syncNowBtn.disabled = active || !cloud.getState().online;
      if (signOutBtn) signOutBtn.disabled = active;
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
      guestPanel.hidden = signedIn;
      accountPanel.hidden = !signedIn;
      setupNotice.hidden = state.configured;

      const summary = localSummary(state.localCounts);
      guestStats.textContent = summary;

      if (!signedIn) {
        if (state.error && authFeedback.hidden) setFeedback(state.error, 'error');
        return;
      }

      const { user } = state.session;
      const shownName = state.sync.profile.displayName || user.displayName || 'Tu cuenta';
      avatarEl.textContent = initialsFor(shownName, user.email);
      accountTitle.textContent = shownName;
      accountEmail.textContent = user.email || 'Cuenta vinculada';
      accountProvider.textContent = providerLabels[user.provider] || user.provider || 'Cuenta';
      if (document.activeElement !== displayNameInput) {
        displayNameInput.value = state.sync.profile.displayName || user.displayName || '';
      }

      const statusInfo = {
        syncing: ['Sincronizando…', 'syncing'],
        synced: ['Sincronizado', 'synced'],
        offline: ['Sin conexión · Guardado en local', 'offline'],
        error: ['Error de sincronización', 'error'],
        idle: [state.pendingCount ? 'Cambios pendientes' : 'Listo para sincronizar', state.pendingCount ? 'pending' : 'synced'],
      }[state.status] || ['Listo', 'synced'];

      syncStatusLabel.textContent = statusInfo[0];
      syncDot.dataset.state = statusInfo[1];
      syncLastAt.textContent = state.sync.lastSyncAt
        ? 'Última sincronización: ' + timeFmt.format(state.sync.lastSyncAt)
        : 'Aún no se ha completado la primera sincronización.';
      syncPendingText.textContent = state.pendingCount === 0
        ? 'Todo al día en la nube'
        : state.pendingCount === 1
          ? '1 cambio pendiente de subir'
          : state.pendingCount + ' cambios pendientes de subir';
      accountLocalStats.textContent = summary;
      syncErrorText.hidden = !state.error;
      syncErrorText.textContent = state.error;
      syncNowBtn.disabled = busy || state.status === 'syncing' || !state.online;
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

    displayNameForm.onsubmit = event => {
      event.preventDefault();
      cloud.updateDisplayName(displayNameInput.value);
      displayNameFeedback.hidden = false;
      displayNameFeedback.textContent = 'Nombre actualizado.';
      setTimeout(() => { displayNameFeedback.hidden = true; }, 2200);
    };

    syncNowBtn.onclick = async () => {
      if (busy) return;
      setBusy(true);
      await cloud.sync({ reason: 'manual' });
      setBusy(false);
    };

    signOutBtn.onclick = async () => {
      if (busy) return;
      setBusy(true);
      const res = await cloud.signOut({ force: false });
      setBusy(false);
      if (!res.ok && res.needsConfirmation) {
        openConfirm({
          title: 'Cambios sin sincronizar',
          text: res.error + ' Si cierras sesión ahora sin conexión, esos cambios se perderán en este dispositivo.',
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
