# @zephyrex/auth-email-verification

Email verification in a Zephyrex app: a signed-in user asks for a link to their email address, and
opening it proves the address is theirs. It is the client half of the Zephyrex server's
`auth_email_verification` extension.

## Install

```bash
pnpm add @zephyrex/auth-email-verification
```

Peer dependencies: `zephyrex`, `@zephyrex/auth`, `@jgrieve/forms`, `react` and `zod`.

## Use

```typescript
import { authEmailVerificationExtension } from '@zephyrex/auth-email-verification';

const config: ZephyrexConfig = { extensions: [authEmailVerificationExtension] };
```

It adds an auth page and an account page section:

- `<authPath>/verify-email`: where the emailed link lands. It spends the link once and says whether
  the address is now verified. It needs no session, so the link works in any browser.
- **Email address** on the account page: whether the address is verified, and a button that sends
  the link when it is not.

Point the server's `EMAIL_VERIFICATION_BASE_URL` at `<app><authPath>/verify-email`. Left unset, the
server's link opens its own API route, which answers JSON.

## Exports

- Extension and pages: `authEmailVerificationExtension`, `VERIFY_EMAIL_PATH`, `VerifyEmail`, `EmailVerification`, and
  the messages they show (`LINK_INCOMPLETE`, `LINK_SPENT`, `EMAIL_CHANGED`, `TOO_MANY_LINKS`).
- Data: `sendVerification`, `redeemVerification`, `EMAIL_VERIFICATION_ENDPOINT`, and the types
  `SendAnswer` and `RedeemAnswer`.

## License

AGPL-3.0-or-later
