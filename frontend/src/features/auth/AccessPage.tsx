import { Link } from "react-router-dom";
import { Campus } from "./Campus";

export function AccessPage() {
  return (
    <main className="ng-signin">
      <Campus />
      <section className="ng-access">
        <h1>Request access</h1>
        <div>
          <h2>Joining your school?</h2>
          <p>
            Ask the school office for your account. Parents and guardians can
            also ask the registrar to link a child. Keep your password and
            recovery code private.
          </p>
          <Link to="/login">Return to sign in</Link>
        </div>
        <div>
          <h2>Setting up a school?</h2>
          <p>Talk to the Nagari team about adding your school.</p>
          <a href="https://nagari-schools.vercel.app/contact">Contact Nagari</a>
        </div>
      </section>
    </main>
  );
}
