(function () {
  'use strict'

  const CONFIG_URL = '/assets/castalia-auth-config.json'
  const SUPABASE_CDN = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.min.js'

  let configPromise = null
  let supabasePromise = null
  let modalEl = null
  let pendingReturnPath = null

  function $(sel, root) {
    return (root || document).querySelector(sel)
  }

  async function loadConfig() {
    if (!configPromise) {
      configPromise = fetch(CONFIG_URL, { cache: 'no-store' })
        .then((r) => {
          if (!r.ok) throw new Error('Could not load auth config')
          return r.json()
        })
        .catch((err) => {
          console.warn('[castalia-auth]', err)
          return {
            castaliaOrigin: 'https://castalia.institute',
            signInPath: '/auth/signin/',
            membershipPath: '/membership/',
            defaultReturnPath: '/Inquirer/4/',
            modalTitle: 'Join Castalia',
            modalLead: 'Sign in to preview member galleys and continue to membership.',
            emailMagicLinkEnabled: false
          }
        })
    }
    return configPromise
  }

  async function loadSupabase(config) {
    if (!config.emailMagicLinkEnabled) return null
    if (!supabasePromise) {
      supabasePromise = new Promise((resolve, reject) => {
        if (window.supabase?.createClient) {
          resolve(window.supabase.createClient(config.supabaseUrl, config.supabaseAnonKey))
          return
        }
        const script = document.createElement('script')
        script.src = SUPABASE_CDN
        script.async = true
        script.onload = () => {
          if (!window.supabase?.createClient) {
            reject(new Error('Supabase SDK failed to load'))
            return
          }
          resolve(window.supabase.createClient(config.supabaseUrl, config.supabaseAnonKey))
        }
        script.onerror = () => reject(new Error('Supabase SDK failed to load'))
        document.head.appendChild(script)
      })
    }
    return supabasePromise
  }

  function absoluteCastaliaUrl(config, path) {
    const origin = (config.castaliaOrigin || 'https://castalia.institute').replace(/\/+$/, '')
    const p = path.startsWith('/') ? path : `/${path}`
    return `${origin}${p}`
  }

  function membershipRedirectUrl(config) {
    const returnPath = pendingReturnPath || config.defaultReturnPath || '/Inquirer/4/'
    const membership = absoluteCastaliaUrl(config, config.membershipPath || '/membership/')
    const next = returnPath.startsWith('http')
      ? returnPath
      : `${window.location.origin}${returnPath.startsWith('/') ? returnPath : `/${returnPath}`}`
    return `${membership}?from=inquirer&next=${encodeURIComponent(next)}`
  }

  function signInPopupUrl(config, provider) {
    const redirect = encodeURIComponent(membershipRedirectUrl(config))
    let url = absoluteCastaliaUrl(config, config.signInPath || '/auth/signin/')
    const joiner = url.includes('?') ? '&' : '?'
    url += `${joiner}redirect=${redirect}`
    if (provider === 'google') url += '&provider=google'
    return url
  }

  function openAuthPopup(url) {
    const w = Math.min(520, window.outerWidth - 40)
    const h = Math.min(720, window.outerHeight - 40)
    const left = window.screenX + Math.max(0, (window.outerWidth - w) / 2)
    const top = window.screenY + Math.max(0, (window.outerHeight - h) / 2)
    const features = `popup=yes,width=${w},height=${h},left=${left},top=${top},noopener,noreferrer`
    const popup = window.open(url, 'castalia-auth', features)
    if (!popup) {
      window.location.href = url
      return null
    }
    popup.focus()
    return popup
  }

  function ensureModal(config) {
    if (modalEl) return modalEl

    modalEl = document.createElement('div')
    modalEl.className = 'castalia-auth-modal'
    modalEl.hidden = true
    modalEl.innerHTML = `
      <div class="castalia-auth-modal__backdrop" data-castalia-auth-close aria-hidden="true"></div>
      <div class="castalia-auth-modal__panel" role="dialog" aria-modal="true" aria-labelledby="castalia-auth-title">
        <button type="button" class="castalia-auth-modal__close" data-castalia-auth-close aria-label="Close">&times;</button>
        <p class="castalia-auth-modal__kicker">Castalia Institute</p>
        <h2 class="castalia-auth-modal__title" id="castalia-auth-title"></h2>
        <p class="castalia-auth-modal__lead"></p>
        <div class="castalia-auth-modal__message" hidden></div>
        <button type="button" class="castalia-auth-modal__google" data-castalia-auth-google>
          <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/><path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/><path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/><path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/></svg>
          Continue with Google
        </button>
        <div class="castalia-auth-modal__divider">or use email</div>
        <label class="castalia-auth-modal__label" for="castalia-auth-email">Email</label>
        <input id="castalia-auth-email" class="castalia-auth-modal__email" type="email" autocomplete="email" placeholder="you@example.com" />
        <button type="button" class="castalia-auth-modal__submit" data-castalia-auth-email>Email me a sign-in link</button>
        <p class="castalia-auth-modal__footer">
          Already a member? <a href="#" data-castalia-auth-membership>View membership</a>.
          New accounts are free; paid membership unlocks full galleys and institute programs.
        </p>
      </div>`

    document.body.appendChild(modalEl)

    $('.castalia-auth-modal__title', modalEl).textContent = config.modalTitle || 'Join Castalia'
    $('.castalia-auth-modal__lead', modalEl).textContent =
      config.modalLead ||
      'Sign in with Google or a magic link, then choose a membership plan on Castalia.'

    modalEl.querySelectorAll('[data-castalia-auth-close]').forEach((el) => {
      el.addEventListener('click', closeModal)
    })

    modalEl.querySelector('[data-castalia-auth-google]').addEventListener('click', () => {
      void handleGoogle(config)
    })

    modalEl.querySelector('[data-castalia-auth-email]').addEventListener('click', () => {
      void handleEmail(config)
    })

    modalEl.querySelector('[data-castalia-auth-membership]').addEventListener('click', (e) => {
      e.preventDefault()
      window.open(membershipRedirectUrl(config), '_blank', 'noopener,noreferrer')
    })

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && modalEl && !modalEl.hidden) closeModal()
    })

    return modalEl
  }

  function setMessage(kind, text) {
    const box = $('.castalia-auth-modal__message', modalEl)
    if (!box) return
    box.hidden = !text
    box.className = `castalia-auth-modal__message castalia-auth-modal__${kind}`
    box.textContent = text || ''
  }

  function setBusy(busy) {
    modalEl.querySelectorAll('button, input').forEach((el) => {
      el.disabled = busy
    })
  }

  function openModal(returnPath) {
    loadConfig().then((config) => {
      pendingReturnPath = returnPath || config.defaultReturnPath || '/Inquirer/4/'
      ensureModal(config)
      setMessage('', '')
      modalEl.hidden = false
      document.body.style.overflow = 'hidden'
      const emailInput = $('#castalia-auth-email', modalEl)
      if (emailInput) emailInput.focus()
    })
  }

  function closeModal() {
    if (!modalEl) return
    modalEl.hidden = true
    document.body.style.overflow = ''
  }

  async function handleGoogle(config) {
    setMessage('', '')
    setBusy(true)
    try {
      openAuthPopup(signInPopupUrl(config, 'google'))
      setMessage(
        'success',
        'Complete sign-in in the popup window. When you are done, you can choose a membership plan on Castalia.'
      )
    } finally {
      setBusy(false)
    }
  }

  async function handleEmail(config) {
    const emailInput = $('#castalia-auth-email', modalEl)
    const email = (emailInput?.value || '').trim()
    if (!email) {
      setMessage('error', 'Enter your email address.')
      emailInput?.focus()
      return
    }

    setMessage('', '')
    setBusy(true)
    try {
      if (config.emailMagicLinkEnabled) {
        const supabase = await loadSupabase(config)
        const callback = absoluteCastaliaUrl(
          config,
          `/auth/callback/?redirect=${encodeURIComponent(membershipRedirectUrl(config))}`
        )
        const { error } = await supabase.auth.signInWithOtp({
          email,
          options: { emailRedirectTo: callback }
        })
        if (error) throw error
        setMessage(
          'success',
          `Check ${email} for a sign-in link. After you click it, you will land on Castalia to finish joining.`
        )
      } else {
        openAuthPopup(signInPopupUrl(config))
        setMessage(
          'success',
          'Continue in the popup to sign in with your email on Castalia.'
        )
      }
    } catch (err) {
      setMessage('error', err?.message || 'Could not send sign-in link.')
    } finally {
      setBusy(false)
    }
  }

  function bindTriggers() {
    document.addEventListener('click', (e) => {
      const trigger = e.target.closest('[data-castalia-join]')
      if (!trigger) return
      e.preventDefault()
      openModal(trigger.getAttribute('data-castalia-return') || '')
    })
  }

  function maybeAutoOpen() {
    const params = new URLSearchParams(window.location.search)
    if (params.get('join') === '1' || params.get('welcome') === '1') {
      openModal(window.location.pathname)
    }
  }

  window.CastaliaMemberAuth = { open: openModal, close: closeModal }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      bindTriggers()
      maybeAutoOpen()
    })
  } else {
    bindTriggers()
    maybeAutoOpen()
  }
})()
