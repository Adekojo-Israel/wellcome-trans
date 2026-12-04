(() => {
  'use strict';
  // Where email links should send people back to: the configured live site, else this page.
  function redirectBase() {
    const configured = String(window.WELLCOME_CONFIG?.siteUrl || '').trim();
    return configured ? configured : window.location.href.split('#')[0];
  }


  const config = window.WELLCOME_CONFIG || {};
  const configured =
    /^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(config.supabaseUrl || '') &&
    /^(sb_publishable_|eyJ)/.test(config.supabasePublishableKey || '');

  const shell = document.querySelector('.app-shell');
  if (!shell) return;

  // Fresh sign-ins open Overview; registration (and the signup confirmation link) also shows the one-time intro.
  const arrivalParams = [new URLSearchParams(window.location.search || ''), new URLSearchParams(window.location.hash.replace(/^#/, ''))];
  const arrivedFromSignupLink = arrivalParams.some(params => params.get('type') === 'signup');
  const arrivedFromRecoveryLink = arrivalParams.some(params => params.get('type') === 'recovery');
  const INTRO_FLAG = 'wellcome-intro-pending';
  let freshSignIn = arrivedFromSignupLink || arrivedFromRecoveryLink;

  const gate = document.createElement('main');
  gate.id = 'authGate';
  gate.className = 'auth-gate';
  gate.innerHTML = `
    <section class="auth-card" aria-labelledby="authTitle">
      <div class="auth-brand"><span class="brand-mark">W</span><span>WELLCOME</span></div>
      <p class="eyebrow">AN OPEN PLATFORM. CONNECTED POSSIBILITIES.</p>
      <h1 id="authTitle">Welcome back</h1>
      <p class="auth-intro" id="authIntro">Sign in to access your business workspace.</p>
      <div id="authMessage" class="auth-message" role="status" aria-live="polite"></div>
      <form id="authForm" class="auth-form" novalidate>
        <label id="nameField" hidden>Full name
          <input name="fullName" autocomplete="name" maxlength="100" placeholder="Your name">
        </label>
        <label>Email address
          <input name="email" type="email" autocomplete="email" required placeholder="you@example.com">
        </label>
        <label class="password-field">Password
          <span class="password-control"><input name="password" id="authPassword" type="password" autocomplete="current-password" required minlength="8" placeholder="At least 8 characters"><button class="password-toggle" id="passwordToggle" type="button" aria-label="Show password" aria-pressed="false">Show</button></span>
        </label>
        <button class="primary-button" id="authSubmit" type="submit">Sign in</button>
      </form>
      <button class="auth-code-button" id="forgotPasswordButton" type="button">Forgot password?</button>
      <button class="auth-switch" id="authSwitch" type="button">New to WELLCOME? Create an account</button>
      <button class="auth-resend" id="authResend" type="button">Resend confirmation email</button>
      <p class="auth-footnote">Your account is managed securely by Supabase. Your business workspace is private to its authorised members.</p>
    </section>`;
  document.body.append(gate);
  shell.hidden = true;
  gate.hidden = true;
  const startupSkeleton = document.getElementById("startupSkeleton");
  const startupStartedAt = performance.now();
  const startupElapsed = document.getElementById('startupElapsed');
  const startupClock = window.setInterval(() => {
    if (startupElapsed) startupElapsed.textContent = `${Math.round(performance.now() - startupStartedAt)} ms`;
  }, 80);
  const finishStartup = () => {
    window.clearInterval(startupClock);
    if (startupSkeleton?.isConnected) {
      const elapsedMs = Math.round(performance.now() - startupStartedAt);
      console.info(`[WELLCOME] Startup gate resolved in ${elapsedMs} ms`);
      startupSkeleton.remove();
    }
    document.body.classList.remove("auth-pending");
  };
  const showLoginGate = () => { finishStartup(); gate.hidden = false; shell.hidden = true; shell.style.display = "none"; };

  const title = gate.querySelector('#authTitle');
  const intro = gate.querySelector('#authIntro');
  const messageBox = gate.querySelector('#authMessage');
  const form = gate.querySelector('#authForm');
  const nameField = gate.querySelector('#nameField');
  const submit = gate.querySelector('#authSubmit');
  const switchButton = gate.querySelector('#authSwitch');
  const resendButton = gate.querySelector('#authResend');
  const passwordInput = form.elements.password;
  const passwordToggle = gate.querySelector('#passwordToggle');
  const forgotPasswordButton = gate.querySelector('#forgotPasswordButton');
  const emailField = form.elements.email.closest('label');
  const passwordField = gate.querySelector('.password-field');
  function resetEmailCodeMode() { form.elements.email.readOnly = false; emailField.hidden = false; passwordField.hidden = false; passwordInput.required = true; submit.textContent = mode === 'signup' ? 'Create account' : 'Sign in'; forgotPasswordButton.hidden = mode !== 'login'; resendButton.textContent = 'Resend confirmation email'; }
  passwordToggle.addEventListener('click', () => {
    const reveal = passwordInput.type === 'password';
    passwordInput.type = reveal ? 'text' : 'password';
    passwordToggle.textContent = reveal ? 'Hide' : 'Show';
    passwordToggle.setAttribute('aria-label', reveal ? 'Hide password' : 'Show password');
    passwordToggle.setAttribute('aria-pressed', String(reveal));
  });

  let pendingConfirmationEmail = '';
  let resendCooldownTimer = null;

  function showMessage(text, kind = '') {
    messageBox.textContent = text;
    messageBox.className = `auth-message ${kind}`;
  }

  let mode = 'login';
  function setMode(nextMode) {
    mode = nextMode;
    const signingUp = mode === 'signup';
    title.textContent = signingUp ? 'Create your account' : 'Welcome back';
    intro.textContent = signingUp
      ? 'Create your WELLCOME account to set up your business workspace.'
      : 'Sign in to access your business workspace.';
    nameField.hidden = !signingUp;
    form.elements.email.required = true;
    switchButton.hidden = false;
    form.elements.password.autocomplete = signingUp ? 'new-password' : 'current-password';
    submit.textContent = signingUp ? 'Create account' : 'Sign in';
    switchButton.textContent = signingUp
      ? 'Already have an account? Sign in'
      : 'New to WELLCOME? Create an account';
    // Keep resend available on the login screen, even after a page refresh.
    // The user can enter their email and request another confirmation link.
    resendButton.hidden = signingUp;
    showMessage('');
    resetEmailCodeMode();
    passwordInput.type = 'password'; passwordToggle.textContent = 'Show'; passwordToggle.setAttribute('aria-pressed','false'); passwordToggle.setAttribute('aria-label','Show password');
  }

  switchButton.addEventListener('click', () => {
    setMode(mode === 'login' ? 'signup' : 'login');
    if (typeof title.scrollIntoView === 'function') {
      title.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  });

  resendButton.addEventListener('click', async () => {
    const emailInput = form.elements.email;
    const email = String(emailInput.value || pendingConfirmationEmail || '').trim();

    if (!email) {
      showMessage('Enter the email address you used to register, then request a new confirmation link.', 'warning');
      emailInput.focus();
      return;
    }
    emailInput.value = email;
    if (!emailInput.checkValidity()) {
      showMessage('Enter a valid email address before requesting a confirmation link.', 'warning');
      emailInput.focus();
      return;
    }

    pendingConfirmationEmail = email;
    resendButton.disabled = true;
    resendButton.textContent = 'Sending confirmation email…';
    try {
      const { error } = await client.auth.resend({
        type: 'signup',
        email,
        options: { emailRedirectTo: redirectBase() }
      });
      if (error) throw error;
      showMessage(`If this account still needs confirmation, a new link has been requested for ${email}. Please check both your inbox and your spam/junk folder. If it is in spam, mark it as “Not spam” so future WELLCOME emails reach your inbox.`, 'success');
      let seconds = 30;
      resendButton.textContent = `Try again in ${seconds}s`;
      resendCooldownTimer = window.setInterval(() => {
        seconds -= 1;
        if (seconds <= 0) {
          window.clearInterval(resendCooldownTimer);
          resendCooldownTimer = null;
          resendButton.disabled = false;
          resendButton.textContent = 'Resend confirmation email';
        } else {
          resendButton.textContent = `Try again in ${seconds}s`;
        }
      }, 1000);
    } catch (error) {
      const code = String(error.code || '').toLowerCase();
      const message = String(error.message || '').toLowerCase();
      if (code === 'over_email_send_rate_limit' || message.includes('rate limit')) {
        showMessage('Supabase is temporarily limiting confirmation emails. Please wait before requesting another link.', 'warning');
      } else {
        showMessage(error.message || 'We could not request a new confirmation email. Please try again later.', 'error');
      }
      resendButton.disabled = false;
      resendButton.textContent = 'Resend confirmation email';
    }
  });

  if (!configured) {
    showLoginGate();
    title.textContent = 'Connect WELLCOME to Supabase';
    intro.textContent = 'The Supabase connection details are missing or incomplete.';
    form.hidden = true;
    switchButton.hidden = true;
    resendButton.hidden = true;
    showMessage('Open scripts/supabase-config.js and enter your Project URL and Publishable key. Save the file and reload. Do not use a secret or service-role key.', 'warning');
    return;
  }

  if (!window.supabase || typeof window.supabase.createClient !== 'function') {
    showLoginGate();
    title.textContent = 'Supabase could not load';
    intro.textContent = 'WELLCOME cannot reach the Supabase JavaScript library.';
    form.hidden = true;
    switchButton.hidden = true;
    resendButton.hidden = true;
    showMessage('Check your internet connection and make sure the Supabase CDN script is allowed to load in your preview. Then reload.', 'error');
    return;
  }

  const client = window.supabase.createClient(config.supabaseUrl, config.supabasePublishableKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
  });
  window.wellcomeSupabase = client;

  function requestBusinessName() {
    return new Promise(resolve => {
      const dialog = document.createElement('dialog');
      dialog.className = 'app-dialog auth-business-dialog';
      dialog.innerHTML = `<form method="dialog" class="dialog-form"><div class="dialog-heading"><div><p class="eyebrow">SET UP YOUR WORKSPACE</p><h2>Name your business</h2></div></div><p class="muted">This name appears across your WELLCOME workspace and can be changed later in Settings.</p><label>Business name<input name="businessName" maxlength="120" required placeholder="e.g. Adekojo Stores"></label><div class="dialog-actions"><button class="primary-button" type="submit">Continue</button></div></form>`;
      document.body.append(dialog);
      const form = dialog.querySelector('form');
      form.addEventListener('submit', event => {
        event.preventDefault();
        const value = String(new FormData(form).get('businessName') || '').trim();
        if (!value) { form.elements.businessName.focus(); return; }
        dialog.close(); dialog.remove(); resolve(value);
      });
      dialog.addEventListener('cancel', event => { event.preventDefault(); dialog.remove(); resolve(null); }, { once: true });
      dialog.showModal();
      form.elements.businessName.focus();
    });
  }

  // Password recovery is email-link based. The link returns to this exact app URL.
  forgotPasswordButton.addEventListener('click', async () => {
    const email = String(form.elements.email.value || '').trim();
    if (!email || !form.elements.email.checkValidity()) {
      showMessage('Enter the email address on your WELLCOME account first.', 'warning');
      form.elements.email.focus();
      return;
    }
    forgotPasswordButton.disabled = true;
    forgotPasswordButton.textContent = 'Sending reset link…';
    try {
      const redirectTo = redirectBase();
      const { error } = await client.auth.resetPasswordForEmail(email, { redirectTo });
      if (error) throw error;
      showMessage(`If an account exists for ${email}, a password-reset link has been sent. Please check both your inbox and your spam/junk folder (mark it “Not spam” if it lands there). Open the link on this device to return to WELLCOME and choose a new password.`, 'success');
    } catch (error) {
      showMessage(error.message || 'Could not send the password-reset email.', 'error');
    } finally {
      forgotPasswordButton.disabled = false;
      forgotPasswordButton.textContent = 'Forgot password?';
    }
  });


  // Asks "Do you really want to sign out?" before ending the session.
  function confirmSignOut() {
    return new Promise(resolve => {
      document.getElementById('signOutConfirmDialog')?.remove();
      const dialog = document.createElement('dialog');
      dialog.id = 'signOutConfirmDialog';
      dialog.className = 'app-dialog signout-dialog';
      dialog.setAttribute('aria-labelledby', 'signOutConfirmTitle');
      dialog.innerHTML = '<div class="dialog-form signout-form"><div class="signout-icon" aria-hidden="true">⎋</div><h2 id="signOutConfirmTitle">Sign out of WELLCOME?</h2><p class="muted">Do you really want to log out? Your records stay safely in your workspace and will be here when you sign back in.</p><div class="dialog-actions signout-actions"><button type="button" class="outline-button" data-signout-cancel>Stay signed in</button><button type="button" class="primary-button danger-solid" data-signout-confirm>Yes, sign out</button></div></div>';
      let answer = false;
      dialog.addEventListener('click', e => {
        if (e.target === dialog || e.target.closest('[data-signout-cancel]')) dialog.close();
        else if (e.target.closest('[data-signout-confirm]')) { answer = true; dialog.close(); }
      });
      dialog.addEventListener('close', () => { dialog.remove(); resolve(answer); }, { once: true });
      document.body.append(dialog);
      dialog.showModal();
      dialog.querySelector('[data-signout-cancel]')?.focus();
    });
  }

  document.addEventListener('click', async event => {
    const signOut = event.target.closest('[data-auth-signout]');
    if (!signOut || signOut.disabled) return;
    event.preventDefault();
    if (!(await confirmSignOut())) return;
    const originalMarkup = signOut.innerHTML;
    signOut.disabled = true;
    signOut.textContent = 'Signing out…';
    try {
      const { error: signOutError } = await client.auth.signOut();
      if (signOutError) throw signOutError;
    } catch (signOutError) {
      // Keep errors inside the app's consistent, accessible notification UI.
      const notice = document.getElementById('toast');
      if (notice) {
        notice.textContent = 'We could not sign you out. Check your connection and try again.';
        notice.classList.add('show');
        window.clearTimeout(notice._wellcomeTimer);
        notice._wellcomeTimer = window.setTimeout(() => notice.classList.remove('show'), 3800);
      } else {
        showMessage('We could not sign you out. Check your connection and try again.', 'error');
      }
      signOut.disabled = false;
      signOut.innerHTML = originalMarkup;
    }
  });

  let entering = false;
  async function enterWorkspace(session) {
    if (!session?.user || entering) return;
    entering = true;
    showMessage('Signed in. Loading your business workspace…');

    try {
      const { data: businesses, error } = await client
        .from('businesses')
        .select('id,name,currency')
        .order('created_at', { ascending: true });
      if (error) throw new Error(`Your account is signed in, but the business workspace could not be loaded: ${error.message}`);

      let business = businesses?.[0];
      if (!business) {
        const businessName = await requestBusinessName();
        if (!businessName || !businessName.trim()) {
          await client.auth.signOut();
          showMessage('A business name is required to create your workspace.', 'warning');
          return;
        }
        // Use a database-side function for workspace creation. It assigns the
        // authenticated user as owner and avoids direct client INSERT RLS failures.
        const { data: created, error: createError } = await client.rpc(
          'create_business_for_current_user',
          { business_name: businessName.trim(), business_currency: 'NGN' }
        );
        if (createError) {
          throw new Error(
            `Your account is signed in, but workspace creation failed: ${createError.message}. ` +
            `Run the one-time SQL in supabase/fix-business-rls.sql, then sign in again.`
          );
        }
        business = Array.isArray(created) ? created[0] : created;
        if (!business?.id) {
          throw new Error(
            'Your account is signed in, but the database did not return the new business workspace. ' +
            'Check that supabase/fix-business-rls.sql has been run successfully.'
          );
        }
      }

      const pendingIntroEmail = (() => { try { return localStorage.getItem(INTRO_FLAG) || ''; } catch (_) { return ''; } })();
      const justRegistered = arrivedFromSignupLink || (pendingIntroEmail !== '' && pendingIntroEmail === String(session.user.email || '').toLowerCase());
      try { if (justRegistered || pendingIntroEmail) localStorage.removeItem(INTRO_FLAG); } catch (_) {}
      const fresh = freshSignIn;
      freshSignIn = false;
      try {
        localStorage.setItem('wellcome-auth-business', JSON.stringify(business));
        localStorage.setItem('wellcome-auth-user', JSON.stringify({ id: session.user.id, email: session.user.email }));
      } catch (storageError) {
        console.warn('WELLCOME could not persist local session metadata:', storageError);
      }

      const profile = document.querySelector('.profile');
      if (profile) {
        const safe = value => String(value || '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
        profile.innerHTML = `<div class="avatar">${safe((session.user.email || 'W').slice(0, 2).toUpperCase())}</div><div><strong>${safe(business.name)}</strong><small>${safe(session.user.email)}</small></div>`;
      }
      const label = document.querySelector('.local-label');
      if (label) label.textContent = 'SIGNED IN';



      gate.remove();
      finishStartup();
      shell.hidden = false;
      shell.style.display = '';
      document.body.classList.remove('auth-pending');
      window.dispatchEvent(new CustomEvent('wellcome:authenticated', { detail: { user: session.user, business, fresh, justRegistered } }));
    } catch (error) {
      showLoginGate();
      showMessage(error.message || 'Could not open your workspace. Please try again.', 'error');
      entering = false;
    }
  }

  form.addEventListener('submit', async event => {
    event.preventDefault();
    const formData = new FormData(form);
    const email = String(formData.get('email') || '').trim();
    const emailInput = form.elements.email;
    const password = String(formData.get('password') || '');
    const fullName = String(formData.get('fullName') || '').trim();

    if (mode !== 'recovery' && (!email || !password)) {
      showMessage('Enter your email address and password.', 'warning');
      return;
    }
    if (mode !== 'recovery' && !emailInput.checkValidity()) {
      showMessage('Enter a valid email address.', 'warning');
      emailInput.focus();
      return;
    }
    if (password.length < 8) {
      showMessage('Your password must contain at least 8 characters.', 'warning');
      return;
    }
    if (mode === 'signup' && !fullName) {
      showMessage('Enter your full name to create an account.', 'warning');
      return;
    }

    submit.disabled = true;
    switchButton.disabled = true;
    showMessage(mode === 'signup' ? 'Creating your account…' : 'Signing in…');
    try {
      if (mode === 'recovery') {
        const { data, error } = await client.auth.updateUser({ password });
        if (error) throw error;
        showMessage('Password updated. Opening your workspace…', 'success');
        await enterWorkspace(data.session || (await client.auth.getSession()).data.session);
      } else if (mode === 'signup') {
        const { data, error } = await client.auth.signUp({
          email,
          password,
          options: {
            data: { full_name: fullName },
            // Return the user to the same origin where they started signup.
            // That origin must also be allowed in Supabase URL Configuration.
            emailRedirectTo: redirectBase()
          }
        });
        if (error) throw error;
        try { localStorage.setItem(INTRO_FLAG, email.toLowerCase()); } catch (_) {}
        if (data.session) {
          freshSignIn = true;
          showMessage('Account created. Opening your workspace…', 'success');
          await enterWorkspace(data.session);
        } else {
          pendingConfirmationEmail = email;
          setMode('login');
          form.elements.email.value = email;
          resendButton.hidden = false;
          showMessage(`Your account has been created. We sent a confirmation link to ${email}. Open that email to verify your address. Please check both your inbox and your spam/junk folder, and mark it “Not spam” if it is there. If it doesn't arrive, use the resend button below.`, 'success');
        }
      } else {
        const { data, error } = await client.auth.signInWithPassword({ email, password });
        if (error) {
          const code = String(error.code || '').toLowerCase();
          const message = String(error.message || '').toLowerCase();
          if (code === 'email_not_confirmed' || message.includes('email not confirmed')) {
            pendingConfirmationEmail = email;
            resendButton.hidden = false;
            showMessage('Your email address has not been confirmed yet. Check your inbox and spam/junk folder, or use the button below to send a new confirmation link.', 'warning');
            return;
          }
          throw error;
        }
        freshSignIn = true;
        await enterWorkspace(data.session);
      }
    } catch (error) {
      showMessage(error.message || 'Authentication failed. Check your details and try again.', 'error');
    } finally {
      submit.disabled = false;
      switchButton.disabled = false;
    }
  });

  function showPasswordRecoveryForm() {
    mode = 'recovery';
    showLoginGate();
    title.textContent = 'Choose a new password';
    intro.textContent = 'Your email link has been verified. Set a new password to continue.';
    emailField.hidden = true;
    form.elements.email.required = false;
    nameField.hidden = true;
    passwordField.hidden = false;
    passwordInput.required = true;
    passwordInput.value = '';
    passwordInput.autocomplete = 'new-password';
    passwordInput.placeholder = 'At least 8 characters';
    submit.textContent = 'Update password';
    switchButton.hidden = true;
    resendButton.hidden = true;
    forgotPasswordButton.hidden = true;
    showMessage('Email verified. Enter your new password.', 'success');
  }

  const recoveryHash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  if (recoveryHash.get('type') === 'recovery') mode = 'recovery';

  client.auth.onAuthStateChange((event, session) => {
    if (event === 'PASSWORD_RECOVERY') showPasswordRecoveryForm();
    if (event === 'SIGNED_IN' && session && mode !== 'recovery') setTimeout(() => enterWorkspace(session), 0);
    if (event === 'SIGNED_OUT') {
      entering = false;
      shell.hidden = true;
      shell.style.display = 'none';
      if (!document.body.contains(gate)) document.body.append(gate);
      showLoginGate();
      setMode('login');
    }
  });

  const callbackParams = new URLSearchParams(window.location.search || '');
  const callbackHash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  const callbackError = callbackParams.get('error_description') || callbackHash.get('error_description');
  if (callbackError) {
    showMessage(`Email verification could not be completed: ${callbackError}. Request a fresh confirmation link and try again.`, 'error');
  }

  client.auth.getSession().then(({ data, error }) => {
    if (error) { showLoginGate(); showMessage(error.message, 'error'); return; }
    if (data?.session && mode === 'recovery') { showPasswordRecoveryForm(); return; }
    if (data?.session) { enterWorkspace(data.session); return; }
    showLoginGate();
  }).catch(error => { showLoginGate(); showMessage(error.message || 'Could not check your sign-in session.', 'error'); });
})();
