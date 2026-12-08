# @zephyrex/auth-recovery-questions

Account recovery questions in a Zephyrex app: the user sets, changes and removes their own questions
from account security. It is the client half of the Zephyrex server's `auth_recovery_questions`
extension. Answers are write-only: the server keeps only a hash and never sends one back, so
changing a question always takes its answer again.

## Install

```bash
pnpm add @zephyrex/auth-recovery-questions
```

Peer dependencies: `zephyrex`, `@jgrieve/forms`, `react`, `swr` and `zod`.

## Use

```typescript
import { authRecoveryQuestionsExtension } from '@zephyrex/auth-recovery-questions';

const config: ZephyrexConfig = { extensions: [authRecoveryQuestionsExtension] };
```

It adds the **Recovery questions** section to account security, after the sign-in sections.

## Exports

- Extension and section: `authRecoveryQuestionsExtension`, `RecoveryQuestions`.
- Data: `useRecoveryQuestions`, `recoveryQuestionsApi`, `RecoveryQuestionSchema`, the types
  `RecoveryQuestion` and `NewRecoveryQuestion`, and `RECOVERY_QUESTIONS_ENDPOINT`.
