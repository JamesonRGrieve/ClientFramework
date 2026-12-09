# @zephyrex/x509-provider

Client certificates from a Zephyrex server acting as an internal certificate authority. It is the
client half of the server's `x509_provider` extension.

## Install

```bash
pnpm add @zephyrex/x509-provider
```

Peer dependencies: `zephyrex`, `@jgrieve/forms`, `next`, `react`, `swr` and `zod`.

## Use

```typescript
import { x509ProviderExtension } from '@zephyrex/x509-provider';

const config: ZephyrexConfig = { extensions: [x509ProviderExtension] };
```

It adds two tabs to the account page.

**Client certificates** (every user):

- Paste a certificate signing request (PEM) made on your own device, and optionally how many days the
  certificate should last (at most the server's policy). The key never leaves your device.
- The server issues a limited number of certificates a day (10 by default). Past that, the refusal says so.
- The new certificate is shown with the CA's certificate to chain it to, each with a copy button.
- Each certificate is listed as valid, expired or revoked. One still in force can be revoked, with a
  reason. Certificates are never edited or deleted.
- A revocation names the certificate as it was loaded (`If-Match`). If it changed in another tab, the
  revocation is refused and the certificate is shown as it is now.

**Certificate authorities** (ROOT only):

- The CAs, the issuing one first, each with links to its certificate (DER) and its revocation list.
- Generate a CA on the server (name, common name, key type, days valid), or import an existing one from
  its certificate and private key (PEM), with the key's passphrase if it is encrypted.
- A CA's key is never shown. The server refuses anyone but ROOT a change.

## Exports

- Extension and tabs: `x509ProviderExtension`, `ClientCertificates`, `Authorities`, and the notice `CHANGED`.
- Data:
  - `useCertificates`, `issueCertificate`, `revokeCertificate`;
  - `useAuthorities`, `generateAuthority`, `importAuthority`, `authorityLinks`;
  - `pemProblem` (checks a PEM before it is sent), `x509Problem` (refusals in words), `dateOf`;
  - the server's caps and vocabularies (`KEY_TYPES`, `REVOCATION_REASONS` and their labels), and the zod
    schemas and types.

## License

AGPL-3.0-or-later
