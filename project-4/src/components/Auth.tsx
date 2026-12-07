import { useState, type FormEvent } from 'react'
import './Auth.css'
import { supabase } from '../supabase-client'

function Auth() {
  const [isSignup, setIsSignup] = useState(false)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')

  function switchMode(signUp: boolean) {
    setIsSignup(signUp)
    setPassword('')
    setConfirmPassword('')
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    // UI only for now: no sign-in or sign-up request is sent.
    if (isSignup) {
      const { error: signUpError } = await supabase.auth.signUp({ email, password })
      if (signUpError) {
        console.log("sign up error", signUpError);
        return;
      }
    } else {
      const { error: signInError } = await supabase.auth.signInWithPassword({ email, password })
      if (signInError) {
        console.log("sign in error", signInError);
        return;
      }
    }
  }

  return (
    <section className="auth">
      <div className="auth-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={!isSignup}
          className={!isSignup ? 'auth-tab active' : 'auth-tab'}
          onClick={() => switchMode(false)}
        >
          Sign In
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={isSignup}
          className={isSignup ? 'auth-tab active' : 'auth-tab'}
          onClick={() => switchMode(true)}
        >
          Sign Up
        </button>
      </div>

      <form className="auth-form" onSubmit={handleSubmit}>
        <label>
          Email
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
            required
          />
        </label>
        <label>
          Password
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete={isSignup ? 'new-password' : 'current-password'}
            required
          />
        </label>
        {isSignup && (
          <label>
            Confirm password
            <input
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              autoComplete="new-password"
              required
            />
          </label>
        )}
        <button type="submit" className="btn primary">
          {isSignup ? 'Sign Up' : 'Sign In'}
        </button>
      </form>
    </section>
  )
}

export default Auth
