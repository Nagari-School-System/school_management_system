import { Link } from "react-router-dom";
import { ThemeToggle } from "../../components/ThemeToggle";

export function AccessPage() {
  return <main className="access-page">
    <header className="auth-header"><Link className="auth-wordmark" to="/login">Nagari<span className="wordmark-rule" aria-hidden="true" /></Link><div className="auth-header-actions"><ThemeToggle /><Link to="/login">Sign in</Link></div></header>
    <div className="access-content">
      <span className="section-kicker">GET ACCESS</span>
      <h1>Start with your school.</h1>
      <p>School accounts are created by an administrator so student and staff records stay connected to the right school.</p>
      <div className="access-options">
        <section><span>01</span><h2>Already part of a school?</h2><p>Ask your school administrator to create your account, then return to sign in.</p><Link to="/login">Go to sign in ↗</Link></section>
        <section><span>02</span><h2>Setting up a school?</h2><p>Tell the Nagari team about your school and we’ll help you get started.</p><a href="https://nagari-schools.vercel.app/contact">Contact Nagari ↗</a></section>
      </div>
    </div>
  </main>;
}
