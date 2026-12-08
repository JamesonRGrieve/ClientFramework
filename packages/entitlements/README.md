# @zephyrex/entitlements

The plan and its seats in a Zephyrex app, for whoever is signed in: what the plan unlocks, its limits, who the
plan is shared with, and the plans for sale. It is the client half of the Zephyrex server's
`entitlements` extension. Reading the plan to gate a feature (`useEntitlement`, `RequireFeature`)
is zephyrex's own.

## Install

```bash
pnpm add @zephyrex/entitlements
```

Peer dependencies: `zephyrex`, `@jgrieve/forms`, `react`, `swr` and `zod`.

## Use

```typescript
import { entitlementsExtension } from '@zephyrex/entitlements';
import { SquareCheckout } from '@zephyrex/payment';

const config: ZephyrexConfig = {
  extensions: [
    entitlementsExtension({
      checkout: (product, done) => <SquareCheckout {...square} productId={product.id} onPurchased={done} />,
    }),
  ],
};
```

It adds the **Plan and seats** section to the account page, for everyone signed in: the server
answers each caller with their own seats, and a refusal (403) reads as none. Without `checkout`, the
plans for sale are listed with their prices and no Buy button.

## Exports

- Extension and section: `entitlementsExtension`, `PlanSeats`, the type `Checkout`, `limitText`.
- Seats: `useSeats`, `giveSeat`, `takeBackSeat`, `SeatSchema`, the type `Seat`, `SEATS_PATH`.
- Products: `useProducts`, `priceOf`, `ProductSchema`, the type `PlanProduct`, `PRODUCTS_PATH`.
