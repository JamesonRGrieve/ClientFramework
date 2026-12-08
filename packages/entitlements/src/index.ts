// SPDX-License-Identifier: AGPL-3.0-or-later
// The client half of the server's entitlements extension: the plan, its limits and the seats it
// shares, for whoever is signed in. Reading the plan itself (useEntitlement, RequireFeature) is zephyrex's.
export { entitlementsExtension } from './extension';
export { type Checkout, limitText, PlanSeats } from './PlanSeats';
export {
  giveSeat,
  type PlanProduct,
  PRODUCTS_PATH,
  ProductSchema,
  priceOf,
  type Seat,
  SEATS_PATH,
  SeatSchema,
  takeBackSeat,
  useProducts,
  useSeats,
} from './entitlementsApi';
