# Portal authentication

The Django API owns accounts, roles, and student/staff profile links. The portal signs in through `/api/token/`; protected routes send signed-out visitors to `/login` and preserve the requested path for after sign-in. Accounts are provisioned by a school administrator. `/signup` is an access guide, not a public account creation endpoint.

## Google sign-in later

Google sign-in should exchange a Google identity token with the Django API, verify the token's issuer, audience and signature server-side, then resolve it to an existing, administrator-approved account. A Google email alone must never create a staff role or grant school access. Keep role and profile assignment in Django admin, and issue the same portal session shape used by password sign-in. Plan account linking, disabled users, and recovery before enabling the provider.
